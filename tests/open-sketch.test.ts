import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { feature, empty, readProject, removeFeature, swapFeatures, type Feature } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const p = (x: number, y: number, z = 0) => ({ x, y, z })
const anchor = (x: number, y: number, z = 0) => feature({ datum: 3, x, y, z })
const arc = feature({ datum: 40, rail: [p(20, 0), p(-20, 0), p(0, -20)] })
const line = feature({ datum: 39, rail: [p(2, 3), p(22, 3)] })
const chain = feature({ datum: 39, rail: [...line.rail, p(22, 13)] })
const spline = feature({ datum: 41, rail: [p(0, 0), p(5, 20), p(15, 20), p(20, 0)] })
const doc = (features: Feature[]) => readProject(JSON.stringify({ ...empty(), features }))
const dxf = (fs: Feature[]) => new TextDecoder().decode(cad.curveDxf(fs, fs.length - 1))
const plane = (reference: number, edge_fraction: number) => feature({ datum: 36, reference, edge_fraction })
const near = (a: number[], b: number[]) =>
  assert(a.length === b.length && Math.hypot(...a.map((x, i) => x - b[i])) < 1e-7, a + ' vs ' + b)

test('open sketches preserve line, chain, arc and cubic DXF geometry independently of guide samples', () => {
  for (const [profile, entity] of [
    [line, 'LINE'],
    [chain, 'POLYLINE'],
    [arc, 'ARC'],
    [spline, 'SPLINE'],
  ] as const) {
    const rows = doc([profile]).features
    assert.equal(cad.build(rows), null)
    const text = dxf(rows)
    assert(text.includes('0\n' + entity + '\n'))
    assert.doesNotMatch(text, /NaN|Infinity/)
    const frame = cad.frames.get(0)!
    assert.equal(frame.error, 0)
    const reversed = cad.curvePaths([{ ...profile, reverse: true }])[0].vertices
    const original = cad.curvePaths(rows)[0].vertices
    for (let j = 0; j < original.length; j += 3) {
      const k = original.length - j - 3
      near(original.slice(j, j + 3), reversed.slice(k, k + 3))
    }
  }
  assert.equal(dxf([chain]).match(/0\nVERTEX\n/g)?.length, 3)
  assert.match(dxf([spline]), /71\n3\n72\n8\n73\n4\n/)
})

test('major arc on a translated Front plane preserves tangents and exact angular fractions', () => {
  const fs = [feature({ datum: 1, support: 1, z: 7 }), { ...arc, reference: 1 }]
  for (const t of [0, 1 / 3, 0.53, 2 / 3, 1]) {
    const rows = doc([...fs, plane(2, t)]).features
    assert.equal(cad.build(rows), null)
    const frame = cad.frames.get(2)!
    const a = t * 1.5 * Math.PI
    near(frame.origin, [20 * Math.cos(a), -7, 20 * Math.sin(a)])
    near(frame.normal, [-Math.sin(a), 0, Math.cos(a)])
  }
  const step = cad.sheetStep([...fs, feature({ datum: 27, profiles: [2], dir_y: 1, dir_z: 0 })], 2)
  assert.match(new TextDecoder().decode(step), /RATIONAL_B_SPLINE_SURFACE/)
  const path = cad.curvePaths(fs)[0].vertices
  near(path.slice(-3), [0, -7, -20])
  assert.match(dxf(fs), /AcDbArc\n50\n0\.0\n51\n270\.0/)
})

test('linked point edits rebuild the open profile, remap references, suppress and restore the sweep', () => {
  const part = doc([
    anchor(0, 0),
    anchor(20, 0),
    anchor(20, 10),
    feature({ datum: 39, profiles: [1, 2, 3] }),
    plane(4, 0.75),
    feature({ sketch: true, reference: 4, width: 2, length: 3 }),
    feature({ form: 4, profile: 6, reference_c: 4 }),
  ])
  const rows = part.features
  const first = cad.build(rows)!
  assert(Math.abs(first.volume - 180) < 1e-7)
  near(first.frames.get(4)!.origin, [20, 2.5, 0])
  assert.throws(() => removeFeature(part, 1), /open sketch/)
  assert.throws(() => removeFeature(part, 3))
  swapFeatures(rows, 1, 2)
  assert.deepEqual(rows[3].profiles, [1, 3, 2])
  rows[1].y = 25
  const edited = cad.build(rows)!
  assert(Math.abs(edited.volume - 270) < 1e-7)
  assert.equal(edited.topology.euler, 2)
  assert.match(new TextDecoder().decode(cad.step(edited)), /=CLOSED_SHELL\(/)
  rows[1].hidden = true
  assert.equal(cad.build(rows), null)
  assert.deepEqual(cad.curvePaths(rows), [])
  assert.throws(() => cad.curveDxf(rows, 3))
  rows[1].hidden = false
  assert.equal(cad.build(doc(rows).features)!.volume, edited.volume)
})

test('open profiles reject bad references, out-of-plane edits, duplicate points, loops and collapses', () => {
  const refs = [anchor(0, 0), anchor(20, 0), feature({ datum: 1 })]
  for (const broken of [
    { ...line, reference: 1 },
    { ...line, profiles: [1, 2] },
    { ...arc, rail: line.rail },
    { ...line, rail: [p(0, 0), p(1, 1, 1)] },
    { ...line, rail: [], profiles: [1, 3] },
    { ...line, rail: [], profiles: [1, 4], hidden: true },
    { ...line, rail: [], profiles: [1, 1] },
  ]) {
    assert.throws(() => doc([...refs, broken]))
    assert.throws(() => cad.build([...refs, broken]))
  }
  for (const bad of [
    { ...arc, rail: [p(1, 2), p(1, 4), p(1, 7)] },
    { ...line, rail: [p(0, 0), p(0, 0)] },
    { ...line, rail: [p(0, 0), p(5, 5), p(5, 0), p(0, 5)] },
    { ...line, rail: [p(0, 0), p(5, 5), p(0, 0)] },
    { ...spline, rail: [p(0, 0), p(40, 15), p(-20, 15), p(20, 0)] },
    { ...spline, rail: [p(0, 0), p(0, 0), p(10, 5), p(20, 0)] },
  ]) {
    assert.throws(() => cad.build([bad]))
    assert.throws(() => dxf([bad]))
  }
  assert.throws(() => cad.build([anchor(0, 0), anchor(20, 0, 2), feature({ datum: 39, profiles: [1, 2] })]))
})

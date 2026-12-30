import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature, swapFeatures, type Feature } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const p = (x: number, y: number) => ({ x, y, z: 0 })
const line = feature({ datum: 39, rail: [p(0, 0), p(20, 0)] })
const chain = feature({ ...line, rail: [...line.rail, p(20, 20)] })
const arc = feature({ datum: 40, rail: [p(20, 0), p(-20, 0), p(0, -20)] })
const arch = feature({ datum: 41, rail: [p(0, 0), p(10, 20), p(20, 20), p(30, 0)] })
const offset = (z = 2, reference = 1) => feature({ datum: 52, z, reference })
const project = (features: Feature[]) => readProject(JSON.stringify({ ...empty(), features }))
const path = (rows: Feature[]) => cad.curvePaths(rows).at(-1)!.vertices
const near = (a: number[], b: number[]) => {
  assert.equal(a.length, b.length)
  assert(Math.hypot(...a.map((x, i) => x - b[i])) < 1e-7, a + ' vs ' + b)
}

test('offsets remap after a swap and track parameter changes, nested offsets and suppression', () => {
  const doc = project([
    line,
    feature({ datum: 3 }),
    { ...offset(), parameters: 'let clearance = 6\nz = clearance / 2' },
    offset(-2, 3),
    feature({ datum: 36, reference: 4, edge_fraction: 0.2 }),
  ])
  const rows = doc.features
  swapFeatures(rows, 0, 1)
  assert.equal(rows[2].reference, 2)
  assert.throws(() => removeFeature(doc, 1))
  cad.build(rows)
  near(cad.frames.get(4)!.origin, [4, 1, 0])
  rows[2].parameters = 'z = 8'
  rows[1].rail[1].x = 40
  cad.build(rows)
  near(cad.frames.get(4)!.origin, [8, 6, 0])
  rows[1].hidden = true
  assert.equal(cad.build(rows), null)
  assert.deepEqual(cad.curvePaths(rows), [])
  assert.throws(() => cad.curveDxf(rows, 3))
  rows[1].hidden = false
  removeFeature(doc, 0)
  assert.equal(rows[1].reference, 1)
  near(path(project(rows).features), [0, 6, 0, 40, 6, 0])
})

test('a reversed path pattern on an inset chain follows the departing miter leg', () => {
  const stamps = feature({ width: 6, length: 2, depth: 3, nx: 3, pattern_guide: 2, pattern_follow: true })
  const rows = project([chain, offset(2)]).features
  near(path(rows), [0, 2, 0, 18, 2, 0, 18, 20, 0])
  const forward = cad.build([...rows, stamps])!
  const back = cad.build([...rows, { ...stamps, pattern_start: 100, pattern_span: -100 }])!
  near([forward.volume, forward.box.max[0], back.box.max[0]], [108, 19, 21])
})

test('offset DXF retains line, chain, major arc and fitted spline on an oblique support', () => {
  const plane = feature({ datum: 5, dir_x: 1, dir_y: 2, dir_z: -3, x: 4, y: -3, z: 7 })
  for (const [source, entity] of [
    [line, 'LINE'],
    [chain, 'POLYLINE'],
    [arc, 'ARC'],
    [arch, 'POLYLINE'],
  ] as const) {
    for (const reverse of [false, true]) {
      const rows = project([plane, { ...source, reference: 1, reverse }, offset(3, 2)]).features
      const bytes = cad.curveDxf(rows, 2)
      assert(new TextDecoder().decode(bytes).includes('0\n' + entity + '\n'))
      const copy = readProject(cad.importDxf(bytes)).features
      near(path(rows), path(copy))
      if (source === arc) {
        assert.equal(copy.at(-1)?.datum, 40)
        const sheet = cad.sheetStep(
          [...rows, feature({ datum: 27, profiles: [3], depth: 6, dir_x: 1, dir_y: 2, dir_z: -3 })],
          3,
        )
        assert.match(new TextDecoder().decode(sheet), /RATIONAL_B_SPLINE_SURFACE/)
        const r = reverse ? 23 : 17
        const samples = path(rows)
        for (let i = 0; i < samples.length; i += 3)
          near([Math.hypot(samples[i] - 4, samples[i + 1] + 3, samples[i + 2] - 7)], [r])
      }
    }
  }
})

test('offset refuses collapsed legs, reversing cusps, crossings, invalid links and mixed sketch data', () => {
  const spiral = { ...chain, rail: [p(0, 0), p(30, 0), p(30, 20), p(5, 20), p(5, 3)] }
  assert.doesNotThrow(() => cad.build([spiral, offset(2)]))
  for (const [source, d] of [
    [chain, 20],
    [chain, 25],
    [arc, 20],
    [arc, 21],
    [arch, -7.5],
    [arch, -8],
    [spiral, 4],
    [line, 0],
    [line, 10001],
  ] as const) {
    assert.throws(() => cad.build([source, offset(d)]), /offset/)
    assert.throws(() => cad.curveDxf([source, offset(d)], 1))
  }
  for (const row of [
    { reference: 0 },
    { reference: 2 },
    { reference: 3 },
    { rail: line.rail },
    { support: 2 },
    { profiles: [1] },
  ]) {
    const input = [line, feature({ datum: 1 }), { ...offset(), ...row, hidden: true }]
    assert.throws(() => project(input))
    assert.throws(() => cad.build(input))
  }
})

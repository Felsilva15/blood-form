import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import {
  empty,
  feature,
  componentPart,
  readProject,
  removeFeature,
  swapFeatures,
  type Feature,
} from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-7, a + ' differs from ' + b)
const stock = feature({ name: 'Stock', width: 40, length: 30, depth: 20 })
const shell = (...codes: number[]) =>
  feature({
    name: 'Sleeve',
    shell_kind: 2,
    thickness: 2,
    opening_faces: codes.map((face) => ({ reference: 0, face })),
  })
const saved = (features: Feature[]) => readProject(JSON.stringify({ ...empty(), features }))

test('editable shell face subsets reproduce the standalone operation, STEP, STL and sections', () => {
  for (let bits = 1; bits < 64; bits++) {
    const codes = [1, 2, 3, 4, 5, 6].filter((id) => bits & (1 << (id - 1)))
    if (codes.length < 2) continue
    const rows = saved([stock, shell(...codes)]).features
    if ([15, 51, 60, 63].includes(bits)) {
      assert.throws(() => cad.build(rows), /disconnects/)
      continue
    }
    const a = cad.openShell([stock], 2, codes)
    const b = cad.build(rows)!
    near(a.volume, b.volume)
    near(a.area, b.area)
    assert.equal(a.topology.euler, b.topology.euler)
    assert.equal(b.topology.shells, 1)
    assert.equal(b.analytic, null)
    assert.ok(b.mesh.source.includes(1))
    assert.match(new TextDecoder().decode(cad.step(b)), /CLOSED_SHELL/)
    assert.ok(cad.stl(b).length > 84)
  }
  const rows = [stock, shell(1, 2)]
  const sleeve = cad.build(rows)!
  assert.equal(cad.boundary(sleeve).shells[0].faces.filter((f) => f.loops.length === 2).length, 2)
  near(cad.sectionCurves(rows, { axis: 2, percent: 50 }).area, 264)
  const inside = [...sleeve.frames.values()].find((f) => f.face?.owner === 1)!.face!
  const sketch = feature({ sketch: true, reference: 2, face: inside.code })
  assert.equal(cad.build([...rows, sketch])!.frames.get(2)?.error, 0)
  near(cad.build([...rows, feature({ transform: 1, x: 25 })])!.centroid[0], 25)
})

test('a selected local face follows rotation, reordering and owner removal guards', () => {
  const target = feature({
    shell_kind: 2,
    thickness: 2,
    opening_faces: [
      { reference: 1, face: 14 },
      { reference: 0, face: 1 },
    ],
  })
  const original = saved([stock, target])
  const rows = original.features
  near(cad.build(rows)!.volume, 6216)
  rows[0].angle = 38
  near(cad.build(rows)!.volume, 6216)
  rows.push(feature({ sketch: true, name: 'Extra' }))
  swapFeatures(rows, 1, 2)
  swapFeatures(rows, 0, 1)
  assert.equal(rows[2].opening_faces![0].reference, 2)
  near(cad.build(rows)!.volume, 6216)
  assert.throws(() => removeFeature(original, 1), /shell/)
  removeFeature(original, 0)
  assert.equal(rows[1].opening_faces![0].reference, 1)
  near(cad.build(rows)!.volume, 6216)
  const part = componentPart(original)
  assert.ok(Object.isFrozen(part.features[1].opening_faces![0]))
  near(cad.build(original.features, [{ x: 10, y: 0, z: 0, angle: 0, component: 1 }], [part])!.volume, 6216)
})

test('multi-face shells can follow Combine and be used as independent tools', () => {
  const tool = componentPart({ ...empty(), features: [{ ...stock, width: 20, x: 10 }] })
  const combine = feature({ name: 'Join', shell_kind: 24, operand: tool })
  const rows = [{ ...stock, width: 20, x: -10 }, combine, shell(1, 2)]
  const savedRows = saved(rows).features
  near(cad.build(savedRows)!.volume, 5280)
  const half = [...cad.build(rows.slice(0, 2))!.frames.values()].find(
    (f) => f.face?.owner === 1 && f.normal[2] === 1,
  )!.face!
  savedRows[2].opening_faces![0] = { reference: 2, face: half.code }
  near(cad.build(saved(savedRows).features)!.volume, 5280)
  const sleeve = componentPart({ ...empty(), features: savedRows })
  const base = feature({ name: 'Foot', width: 48, length: 38, z: -3, depth: 4 })
  const loaded = saved([base, feature({ shell_kind: 24, operand: sleeve })])
  near(cad.build(loaded.features)!.volume, 48 * 38 * 4 + 19 * 264)
})

test('invalid stored opening data fails closed including suppressed references', () => {
  const top = { reference: 1, face: 1 }
  const base = { reference: 1, face: 2 }
  const valid = { ...shell(1, 2), hidden: true }
  const keys = [top, base]
  for (const openings of [
    [],
    [base],
    [top, top],
    [top, { reference: 2, face: 2 }],
    [top, { reference: -1, face: 2 }],
    [top, { reference: 1, face: 64000 }],
    [top, { reference: 0, face: 7 }],
    [top, { reference: 0, face: 0 }],
    [top, { reference: 0, face: 2.5 }],
    Array.from({ length: 65 }, (_, i) => ({ reference: 1, face: i + 1 })),
  ]) {
    const bad = { ...valid, opening_faces: openings }
    assert.throws(() => saved([stock, bad]))
    assert.throws(() => cad.build([stock, bad]))
  }
  for (const patch of [{ open_face: 2 }, { shell_kind: 1 }, { shell_kind: 0 }]) {
    const bad = { ...valid, opening_faces: keys, ...patch }
    assert.throws(() => saved([stock, bad]))
    assert.throws(() => cad.build([stock, bad]))
  }
  assert.throws(() => cad.build([stock, shell(1, 1)]))
  assert.throws(() => cad.build([stock, { ...shell(1, 2), thickness: 16 }]))
  assert.throws(() => cad.build([{ ...stock, shape: 1 }, shell(1, 2)]))
  const old = saved([stock, feature({ shell_kind: 2, open_face: 1, thickness: 2 })])
  assert.equal(JSON.stringify(old).includes('opening_faces'), false)
  near(cad.build(old.features)!.volume, 7152)
})

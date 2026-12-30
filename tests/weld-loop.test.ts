import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { feature, empty, readProject, removeFeature } from '../src/project.ts'
const e = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const near = (a: number, b: number, delta = 1e-7) => assert.ok(Math.abs(a - b) < delta, a + ' vs ' + b)
const outline = feature({ name: 'Frame path', sketch: true, width: 80, length: 60 })
const tube = feature({ name: 'Perimeter', shell_kind: 37, width: 12, length: 8, thickness: 1, reference: 1 })
test('seam closes both the outside and the air space and saw stock covers every joint', () => {
  const fs = [outline, tube]
  const p = e.build(fs)!
  near(p.volume, 10080)
  assert.equal(p.topology.euler, 0)
  assert.equal(p.topology.shells, 2)
  assert.match(new TextDecoder().decode(e.step(p)), /BREP_WITH_VOIDS/)
  const list = e.weldment(fs, 1)
  assert.equal(list.rows.length, 4)
  near(list.stock, 328)
})

const rail = [
  [0, 0, 0],
  [80, 0, 0],
  [80, 60, 0],
  [0, 60, 0],
].map(([x, y, z]) => ({ x, y, z }))
const spatial = [
  [0, 0, 0],
  [80, 0, 0],
  [80, 60, 0],
  [80, 60, 45],
  [0, 60, 45],
  [0, 0, 45],
].map(([x, y, z]) => ({ x, y, z }))
const stationLoop = { ...tube, reference: 0, rail }
const poly = { ...outline, shape: 4, path: rail.map(({ x, y }) => ({ x, y })) }
const save = (features: (typeof tube)[]) => readProject(JSON.stringify({ ...empty(), features }))

test('each stock has the right signed corner wedge for asymmetric and hollow sections', () => {
  const areas = [36, 30, 19, 30, 19, 96]
  const firstMoment = [0, -33, -38.5, 0, 0, 0]
  for (const [open_face, area] of areas.entries())
    for (const path of [rail, rail.toReversed()]) {
      const fs = [{ ...stationLoop, open_face, rail: path }]
      const model = e.build(fs)!
      const w = e.weldment(fs, 0, 'Steel')
      const nominal = 280 * area - 8 * firstMoment[open_face]
      near(model.volume, nominal)
      near(
        w.rows.reduce((s, x) => s + x.volume, 0),
        nominal,
      )
      near(w.mass, (nominal * 7.85) / 1000)
      near(w.area, area)
      assert.equal(model.topology.shells, open_face === 0 ? 2 : 1)
      near(model.topology.euler, 0)
      for (const [i, row] of w.rows.entries()) {
        near(row.start_angle, 45)
        near(row.end_angle, 45)
        near(row.length, i % 2 ? 60 : 80)
        near(row.stock, row.length + 12)
        near(row.volume, row.length * area - 2 * firstMoment[open_face])
        assert.match(new TextDecoder().decode(e.weldmentStep(fs, 0, i + 1)), /MANIFOLD_SOLID_BREP/)
      }
    }
  const rolled = [{ ...stationLoop, open_face: 2, angle: 90 }]
  near(e.build(rolled)!.volume, 280 * 19 - 8 * 38.5)
  near(e.weldment(rolled, 0).stock, 280 + 8 * 4)
})

test('a linked offset on a tilted sketch uses its solved and resized path for STEP and CSV', () => {
  const source = { ...poly, support: 1, z: 22, angle: 27, parameters: 'let span = 100\nwidth = span' }
  const offset = feature({
    name: 'Offset',
    sketch: true,
    shape: 4,
    reference: 1,
    sketch_op: 1,
    sketch_offset: 4,
  })
  const member = { ...tube, reference: 2, parameters: 'width = span / 10' }
  const fs = save([source, offset, member]).features
  for (const span of [100, 120]) {
    fs[0].parameters = 'let span = ' + span + '\nwidth = span'
    const model = e.build(fs)!
    const w = e.weldment(fs, 2)
    const perimeter = 2 * (span + 8 + 68)
    near(w.length, perimeter)
    near(w.area, 2 * (span / 10 + 8 - 2))
    near(model.volume, w.area * perimeter)
    near(w.stock, perimeter + (4 * span) / 10)
    const csv = w.csv
      .trim()
      .split('\r\n')
      .slice(1)
      .map((text) => text.split(','))
    assert.equal(csv.length, 4)
    for (const [i, cells] of csv.entries()) {
      assert.equal(+cells[1], i + 1)
      const next = csv[(i + 1) % 4]
      for (let j = 0; j < 3; j++) near(+cells[22 + j], +next[19 + j])
      near(+cells[9], w.rows[i].length)
    }
    assert.match(new TextDecoder().decode(e.weldmentStep(fs, 2, 4)), /CLOSED_SHELL/)
  }
  fs[0].hidden = true
  assert.throws(() => e.weldment(fs, 2))
  fs[0].hidden = false
  assert.ok(e.build(fs))
})

test('a spatial closed guard returns to its start after six independent miters', () => {
  const pts = spatial.map((p) => feature({ datum: 3, ...p }))
  const doc = save([
    feature({ datum: 3, x: -50 }),
    ...pts,
    { ...tube, reference: 0, profiles: [2, 3, 4, 5, 6, 7], angle: 23 },
  ])
  assert.throws(() => removeFeature(doc, 1), /structural/)
  removeFeature(doc, 0)
  const fs = doc.features
  assert.deepEqual(fs[6].profiles, [1, 2, 3, 4, 5, 6])
  const model = e.build(fs)!
  const list = e.weldment(fs, 6)
  near(list.length, 370)
  near(model.volume, 370 * 36)
  near(list.mass, (370 * 36 * 2.7) / 1000)
  assert.equal(list.rows.length, 6)
  for (const row of list.rows) {
    near(row.start_angle, 45)
    near(row.end_angle, 45)
  }
  assert.match(new TextDecoder().decode(e.step(model)), /BREP_WITH_VOIDS/)
  assert.equal(e.stl(model).length, 84 + (50 * model.mesh.triVerts.length) / 3)
  fs[4].hidden = true
  assert.throws(() => e.weldmentStep(fs, 6, 1))
  fs[4].hidden = false
  fs[5].z = 35
  assert.throws(() => e.build(fs))
  fs[6].hidden = true
  assert.doesNotThrow(() => e.build(fs))
})

test('construction point rectangle on an oblique frame stays linked after save and source changes', () => {
  const points = [
    [0, 0, 0],
    [80, 0, 0],
    [0, 36, 48],
  ].map(([x, y, z]) => feature({ datum: 3, x, y, z }))
  const source = feature({
    sketch: true,
    shape: 0,
    sketch_op: 13,
    reference: 1,
    reference_b: 2,
    reference_c: 3,
  })
  const doc = save([...points, source, { ...tube, reference: 4 }])
  assert.throws(() => removeFeature(doc, 3), /structural/)
  const fs = doc.features
  near(e.weldment(fs, 4).length, 280)
  fs[1].x = 125
  near(e.build(fs)!.volume, 370 * 36)
  const list = e.weldment(fs, 4)
  near(list.length, 370)
  near(list.rows[3].length, 60)
})

test('a 64-sided sketch retains the final stock and tolerates a straight splice on the closing leg', () => {
  const fs = [{ ...outline, shape: 3, width: 240, sides: 64 }, tube]
  const w = e.weldment(fs, 1)
  assert.equal(w.rows.length, 64)
  near(w.length, 240 * 64 * Math.sin(Math.PI / 64))
  near(w.stock, w.length + 64 * 12 * Math.tan(Math.PI / 64))
  near(e.build(fs)!.volume, w.length * 36)
  assert.match(new TextDecoder().decode(e.weldmentStep(fs, 1, 64)), /CLOSED_SHELL/)
  assert.throws(() => e.weldmentStep(fs, 1, 65))
  const split = [{ ...stationLoop, rail: [...rail, { x: 0, y: 30, z: 0 }] }]
  near(e.build(split)!.volume, 280 * 36)
  const last = e.weldment(split, 0).rows.at(-1)!
  near(last.start_angle, 0)
  near(last.end_angle, 45)
})

test('reject ambiguous sources, curved guides, mixed links, twist and collisions across closure', () => {
  for (const bad of [
    { ...outline, shape: 1 },
    { ...outline, radius: 5 },
    { ...outline, nx: 2, dx: 125 },
    { ...outline, sketch: false },
    feature({ datum: 39, rail: rail.slice(0, 3) }),
  ]) {
    assert.throws(() => e.build([bad, tube]))
    assert.throws(() => e.weldment([bad, tube], 1))
  }
  const arc = feature({
    name: 'Curved side',
    sketch: true,
    shape: 4,
    reference: 1,
    sketch_op: 5,
    guide_edge: 1,
    arc_height: 2,
  })
  assert.throws(() => e.build([poly, arc, { ...tube, reference: 2 }]))
  assert.throws(() => save([poly, arc, { ...tube, reference: 2 }]))
  for (const path of [
    rail.slice(0, 2),
    [...rail, rail[0]],
    [rail[0], rail[1], rail[3], rail[2]],
    [rail[0], rail[1], { ...rail[2], z: 15 }, rail[3]],
    [rail[0], rail[1], rail[2], rail[3], { x: 76, y: 30, z: 0 }],
    [rail[0], rail[1], rail[2], { x: 5, y: 4, z: 0 }],
    [rail[0], rail[1], rail[0], rail[3]],
    rail.map((p) => ({ ...p, y: p.y / 5 })),
  ]) {
    assert.throws(() => e.build([{ ...stationLoop, rail: path }]), JSON.stringify(path))
  }
  for (const fs of [
    [stationLoop, { ...tube, rail }],
    [{ ...stationLoop, profiles: [1, 2, 3] }],
    [{ ...tube, reference: 2 }],
    [{ ...stationLoop, rail: rail.slice(0, 2) }],
  ]) {
    assert.throws(() => save(fs))
    assert.throws(() => e.build(fs))
  }
})

test('drilling a through opening vents the cavity and leaves the nominal saw list intact', () => {
  const cut = feature({ name: 'Drain', cut: true, through: true, x: 40, width: 3, length: 3 })
  const fs = [outline, tube, cut]
  const model = e.build(fs)!
  near(model.volume, 10080 - 18)
  assert.equal(model.topology.shells, 1)
  assert.doesNotMatch(new TextDecoder().decode(e.step(model)), /BREP_WITH_VOIDS/)
  near(e.weldment(fs, 1).stock, 328)
  near(e.weldment(fs, 1).mass, (10080 * 2.7) / 1000)
})

test('paired tilted loop components retain independent cavities and material in the assembly', () => {
  const source = { name: 'Guard', material: 'Steel' as const, features: [outline, tube] }
  const pose = { component: 1, x: 20, y: 30, z: 40, angle: 10, angle_x: 53, angle_y: -12 }
  const model = e.build([], [pose, { ...pose, x: 240 }], [source])!
  near(model.volume, 20160)
  near(model.weighed!.mass, (20160 * 7.85) / 1000)
  assert.equal(model.topology.shells, 4)
  assert.equal(new TextDecoder().decode(e.step(model)).match(/BREP_WITH_VOIDS/g)?.length, 2)
})

test('constrained polygon uses the same solved path in replay and cut list', () => {
  const sketch = {
    ...poly,
    path: [
      { x: 0, y: 0 },
      { x: 74, y: 2 },
      { x: 81, y: 63 },
      { x: -1, y: 59 },
    ],
    constraints: [
      { kind: 5, a: 0 },
      { kind: 1, a: 0, b: 1 },
      { kind: 2, a: 1, b: 2 },
      { kind: 1, a: 2, b: 3 },
      { kind: 2, a: 3, b: 0 },
      { kind: 3, a: 0, b: 1, value: 100 },
      { kind: 3, a: 1, b: 2, value: 72 },
    ],
  }
  const fs = save([sketch, tube]).features
  near(e.build(fs)!.volume, 36 * 344, 1e-5)
  near(e.weldment(fs, 1).length, 344, 1e-6)
  fs[0].constraints![6].value = 91
  near(e.weldment(fs, 1).length, 382, 1e-6)
  near(e.build(fs)!.volume, 36 * 382, 1e-5)
})

test('near-planar round-off at the closing corner still yields a valid sealed export', () => {
  for (const length of [6000, 8000]) {
    const rail = [
      { x: 0, y: 0, z: 0 },
      { x: 8000, y: 0, z: 0 },
      { x: 8000, y: length, z: 1e-8 },
      { x: 0, y: length, z: 0 },
    ]
    const fs = [{ ...stationLoop, width: 3200, length: 2800, thickness: 50, rail }]
    const model = e.build(fs)!
    assert.match(new TextDecoder().decode(e.step(model)), /BREP_WITH_VOIDS/)
    near(e.weldment(fs, 0).length, 2 * (8000 + length))
  }
})

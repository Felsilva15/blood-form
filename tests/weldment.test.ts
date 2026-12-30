import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { feature, empty, readProject, removeFeature } from '../src/project.ts'
const e = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const rail = [
  { x: 0, y: 0, z: 0 },
  { x: 0, y: 0, z: 40 },
  { x: 30, y: 0, z: 40 },
]
const member = feature({ shell_kind: 36, width: 12, length: 8, thickness: 1, rail })
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-7, a + ' vs ' + b)
test('two leg tube is a connected hollow solid, saw lengths include miter overhang', () => {
  const part = e.build([member])!
  near(part.volume, 2520)
  assert.equal(part.topology.euler, 0)
  assert.equal(part.topology.shells, 1)
  const report = e.weldment([member], 0)
  assert.equal(report.rows.length, 2)
  near(report.rows[0].stock, 46)
  near(report.rows[1].stock, 36)
  near(report.rows[1].start_angle, 45)
  assert.equal(readProject(JSON.stringify({ ...empty(), features: [member] })).features[0].rail.length, 3)
})

test('compound miters keep the solid and individual cut masses consistent across every section', () => {
  const oblique = [
    { x: -7, y: 15, z: 17 },
    { x: 0, y: 0, z: 60 },
    { x: 80, y: 6, z: 68 },
    { x: 94, y: 50, z: 96 },
  ]
  for (const [open_face, area] of [36, 30, 19, 30, 19, 96].entries()) {
    const fs = [{ ...member, open_face, angle: 31, rail: oblique }]
    const model = e.build(fs)!
    const list = e.weldment(fs, 0, 'Steel')
    near(list.area, area)
    assert.equal(model.topology.euler, open_face ? 2 : 0)
    near(list.mass, (model.volume * 7.85) / 1000)
    near(
      list.rows.reduce((v, p) => v + p.volume, 0),
      model.volume,
    )
    const rows = list.csv.trim().split('\r\n')
    assert.equal(rows.length, 4)
    for (let i = 0; i < 3; i++) {
      const cells = rows[i + 1].split(',')
      assert.equal(cells.length, rows[0].split(',').length)
      const p = oblique[i],
        q = oblique[i + 1]
      near(list.rows[i].length, Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z))
      near(list.rows[i].start_angle, (Math.atan(Math.hypot(+cells[13], +cells[14])) * 180) / Math.PI)
      assert.match(new TextDecoder().decode(e.weldmentStep(fs, 0, i + 1)), /CLOSED_SHELL/)
    }
    near(list.rows[1].start_angle, list.rows[0].end_angle)
    assert.throws(() => e.weldmentStep(fs, 0, 4))
    assert.throws(() => e.weldment(fs, 0, '=1+2'))
  }
})

test('associative point route follows edits, expressions, link remapping and suppression', () => {
  const doc = empty()
  doc.features = [
    feature({ datum: 3, x: 33 }),
    ...rail.map((p) => feature({ ...p, datum: 3 })),
    { ...member, rail: [], profiles: [2, 3, 4], parameters: 'let wall = 1\nwidth = 14\nthickness = wall' },
  ]
  const saved = readProject(JSON.stringify(doc))
  near(e.build(saved.features)!.volume, 2800)
  assert.throws(() => removeFeature(saved, 1))
  removeFeature(saved, 0)
  const fs = saved.features
  assert.deepEqual(fs[3].profiles, [1, 2, 3])
  fs[2].x = 65
  near(e.weldment(fs, 3).length, 105)
  near(e.build(fs)!.volume, 4200)
  fs[2].hidden = true
  assert.throws(() => e.weldment(fs, 3))
  fs[2].hidden = false
  fs[2].x = 1
  fs[3].hidden = true
  assert.doesNotThrow(() => e.build(fs))
})

test('open polylines rebuild the centerline and preserve net material after downstream cuts', () => {
  const spine = feature({
    datum: 39,
    rail: [
      { x: 0, y: 0, z: 0 },
      { x: 0, y: 60, z: 0 },
      { x: 80, y: 60, z: 0 },
    ],
  })
  const fs = [spine, { ...member, rail: [], reference: 1 }]
  near(e.build(fs)!.volume, 5040)
  spine.rail[2].x = 100
  near(e.weldment(fs, 1).length, 160)
  near(e.build(fs)!.volume, 5760)
  const straight = {
    ...member,
    rail: [
      { x: 0, y: 0, z: 60 },
      { x: 0, y: 0, z: 100 },
    ],
  }
  const machined = [straight, feature({ width: 4, length: 4, x: 5, cut: true, through: true })]
  near(e.build(machined)!.volume, 1280)
  near(e.weldment(machined, 0).rows[0].volume, 1440)
})

test('reject ambiguous sources, stale IDs, impossible miters and self-contact', () => {
  const points = rail.map((p) => feature({ ...p, datum: 3 }))
  for (const bad of [
    { reference: 1 },
    { rail: [], reference: 2 },
    { rail: [], profiles: [1, 4] },
    { rail: [], profiles: [1, 2, 1] },
    { rail: [{ ...rail[0], scale: 2 }, rail[1]] },
  ]) {
    const features = [...points, { ...member, ...bad }]
    assert.throws(() => e.build(features))
    assert.throws(() => readProject(JSON.stringify({ ...empty(), features })))
  }
  for (const bad of [
    { thickness: 4 },
    { thickness: 0 },
    { open_face: 6 },
    { rail: rail.slice(0, 1) },
    { rail: [rail[0], rail[1], rail[0]] },
    { rail: [...rail, { x: 30, y: 0, z: 0 }, rail[0]] },
  ]) {
    assert.throws(() => e.build([{ ...member, ...bad }]))
  }
})

test('saved section variants honor the same shape range as the inspector', () => {
  const project = {
    ...empty(),
    features: [member],
    configurations: [
      {
        name: 'Flat stock',
        overrides: [
          {
            feature: 1,
            hidden: false,
            parameters: '',
            dimensions: { open_face: 5, width: 5, length: 8, angle: 90 },
          },
        ],
      },
    ],
  }
  assert.doesNotThrow(() => readProject(JSON.stringify(project)))
  project.configurations[0].overrides[0].dimensions.open_face = 6
  assert.throws(() => readProject(JSON.stringify(project)))
})

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const base = feature({ width: 80, length: 36, depth: 2 })
const convert = feature({ shell_kind: 33, reference: 1, radius: 3, edge_fraction: 0.4 })
const rail = [
  { x: 0, y: 28, z: 0 },
  { x: 20, y: 28, z: 0 },
  { x: 20, y: 10, z: 0 },
]
const bend = feature({ name: 'Path flange', shell_kind: 41, reference: 2, rail })
const flat = feature({ shell_kind: 31, reference: 2 })
const near = (x: number, y: number) => assert(Math.abs(x - y) < 1e-6, x + ' vs ' + y)
const project = (features: ReturnType<typeof feature>[]) =>
  readProject(JSON.stringify({ ...empty(), features }))

test('signed turns remove setbacks on both sides of a corner, independent of K', () => {
  for (const angle of [30, 45, 78, 90, 122, -30, -90, -122]) {
    const a = (angle * Math.PI) / 180
    const line = { x: 32 * Math.cos(a), y: 32 * Math.sin(a), z: 0 }
    const straight = 80 + 32 - 10 * Math.tan(Math.abs(a) / 2)
    const volumes = []
    for (const k of [0, 0.2, 0.5]) {
      const fs = project([base, { ...convert, edge_fraction: k }, { ...bend, rail: [line] }]).features
      const stock = cad.sheetStock(fs, 2)
      near(stock.bends[0].angle, angle)
      near(stock.straight_length, straight)
      near(stock.folded_volume, (straight + 4 * Math.abs(a)) * 72)
      near(stock.blank_width, straight + (3 + 2 * k) * Math.abs(a))
      const shape = cad.build(fs)!
      assert.equal(shape.topology.euler, 2)
      assert.match(new TextDecoder().decode(cad.step(shape)), /CLOSED_SHELL/)
      assert(cad.stl(shape).length > 84)
      volumes.push(shape.volume)
      near(cad.build([...fs, flat])!.volume, stock.blank_volume)
    }
    near(volumes[0], volumes[1])
    near(volumes[0], volumes[2])
  }
})

test('development, bend table and far leg windows survive edits, order changes and suppression', () => {
  const fs = [
    base,
    convert,
    { ...bend, open_face: 2 },
    flat,
    feature({ width: 5, length: 8, nx: 2, dx: 174, cut: true, through: true }),
    feature({ shell_kind: 32, reference: 4 }),
  ]
  const doc = project(fs)
  assert.throws(() => removeFeature(doc, 1))
  const stock = cad.sheetStock(doc.features, 5)
  assert.equal(stock.opening_count, 2)
  assert.deepEqual(
    stock.bends.map((b) => Math.round(b.angle)),
    [-90, -90, 90, 90, -90, -90],
  )
  const csv = () => new TextDecoder().decode(cad.bendCsv(doc.features, 5))
  const dxf = () => new TextDecoder().decode(cad.developedDxf(doc.features))
  assert.equal(csv().trim().split('\r\n').length, 7)
  assert.equal(dxf().match(/\nLINE\n/g)?.length, 6)
  assert.equal(dxf().match(/\nLWPOLYLINE\n/g)?.length, 3)
  const before = [csv(), dxf()]
  const finished = cad.build(doc.features)!
  near(finished.volume, cad.build(fs.slice(0, 3))!.volume - 160)
  assert.equal(finished.topology.euler, -2)
  doc.features[2].rail[2].y = 9
  assert.notEqual(dxf(), before[1])
  assert.notEqual(csv(), before[0])
  doc.features[2].rail[2].y = 10
  assert.deepEqual([csv(), dxf()], before)
  doc.features[4].dx = 76
  assert.throws(() => cad.build(doc.features))
  assert.throws(dxf)
  near(cad.build([base, convert, { ...bend, hidden: true }])!.volume, 5760)
})

test('linked profile uses relative sketch coordinates and refuses malformed or conflicting paths', () => {
  const guide = feature({ datum: 39, support: 1, rail: [{ x: 0, y: 0, z: 0 }, ...rail] })
  const linked = { ...bend, reference: 3, reference_b: 1, rail: [] }
  const fs = [guide, base, { ...convert, reference: 2 }, linked]
  const doc = project(fs)
  near(cad.build(doc.features)!.volume, cad.build([base, convert, bend])!.volume)
  assert.throws(() => removeFeature(doc, 0))
  doc.features[0].rail[2].x = 22
  assert.notEqual(cad.build(doc.features)!.volume, cad.build(fs)!.volume)
  doc.features[0].hidden = true
  const stock = cad.build(doc.features)!
  near(stock.volume, 5760)
  assert(stock.inactive.has(3))
  for (const malformed of [
    { rail: [] },
    { reference_b: 1 },
    { rail: [{ x: 0, y: 11, z: 2 }] },
    { rail: Array(17).fill(rail[0]) },
  ]) {
    assert.throws(() => project([base, convert, { ...bend, ...malformed }]))
    assert.throws(() => cad.build([base, convert, { ...bend, ...malformed }]))
  }
  for (const p of [
    { x: 30, y: 0, z: 0 },
    { x: 0, y: 3, z: 0 },
    { x: -5, y: 0, z: 0 },
  ])
    assert.throws(() => cad.build([base, convert, { ...bend, rail: [p] }]), /Path flange/)
  assert.throws(() =>
    cad.build([
      base,
      feature({ width: 4, length: 8, x: 37, cut: true, through: true }),
      { ...convert, reference: 2 },
      { ...bend, reference: 3 },
    ]),
  )
})

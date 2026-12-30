import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { sectionEntities } from './section-dxf.ts'
import { startEngine } from '../src/engine.ts'
import { feature, type Instance, type ComponentPart } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const base = feature({ name: 'Hub', width: 20, length: 12, depth: 8 })
const hole = feature({ name: 'Socket', width: 10, length: 6, cut: true, through: true })
const origin = { x: 0, y: 0, z: 0, angle: 0 }
const pin: ComponentPart = {
  name: 'Pin',
  material: 'Steel',
  features: [feature({ width: 8, length: 4, depth: 8 })],
}
const shaft = { ...origin, component: 1 }
const cut = (
  items: Instance[],
  features = [base],
  components: ComponentPart[] = [],
  axis = 2,
  percent = 50,
  scale = 1,
) =>
  new TextDecoder().decode(cad.drawingDxf(features, scale, true, false, items, components, { axis, percent }))
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, a + ' expected ' + b)
function inspect(file: string) {
  const { kind } = sectionEntities(file)
  const outlines = kind('LWPOLYLINE')
  return kind('HATCH').map((hatch) => {
    const id = hatch.get(5)![0]
    const paths = outlines.filter((o) => o.get(330)![0] === id)
    assert.deepEqual(
      hatch.get(330)?.slice(1),
      paths.map((p) => p.get(5)![0]),
    )
    assert.equal(paths.length, Number(hatch.get(91)?.[0]))
    const angle = Number(hatch.get(53)?.[0])
    const x = Number(hatch.get(45)?.[0]),
      y = Number(hatch.get(46)?.[0])
    near(Math.cos((angle * Math.PI) / 180) * x + Math.sin((angle * Math.PI) / 180) * y, 0)
    const rings = paths.map((p) => {
      const xs = p.get(10)!.map(Number),
        ys = p.get(20)!.map(Number)
      const area =
        xs.reduce((sum, u, i) => sum + u * ys[(i + 1) % xs.length] - ys[i] * xs[(i + 1) % xs.length], 0) / 2
      return { area, bottom: Math.min(...ys) }
    })
    return { angle, paths: rings, area: rings.reduce((sum, p) => sum + p.area, 0) }
  })
}

test('a shaft in a socket has separate material and reciprocal associative boundaries', () => {
  const fs = [base, hole]
  for (const scale of [0.5, 1, 2]) {
    const file = cut([origin, shaft], fs, [pin], 2, 50, scale)
    const rows = inspect(file)
    assert.deepEqual(
      rows.map((r) => r.angle),
      [45, 135],
    )
    assert.deepEqual(
      rows[0].paths.map((p) => p.area).sort((a, b) => a - b),
      [-60 * scale ** 2, 240 * scale ** 2],
    )
    near(rows[1].area, 32 * scale ** 2)
    assert(!file.includes('8\nSECTION_BEYOND\n'))
  }
})
test('nested occurrences rotate and translate before sectioning, suppressed mates do not set bounds', () => {
  const group: ComponentPart = {
    name: 'Pair',
    material: 'Aluminum',
    features: [],
    components: [pin],
    instances: [shaft, { ...shaft, x: 14, parent: 1 }, { ...shaft, z: 500, suppressed: true }],
  }
  const file = cut([{ ...shaft, x: 10, angle: 90, z: -15 }], [], [group], 2, 25)
  assert(file.includes('Z = -13 mm'))
  const rows = inspect(file)
  assert.equal(rows.length, 2)
  for (const r of rows) near(r.area, 32)
  const bottom = rows.map((r) => r.paths[0].bottom)
  near(bottom[1] - bottom[0], 14)
  const oblique = cut([{ ...origin, angle_y: 30 }], [base])
  near(inspect(oblique)[0].area, 16 * 12)
})
test('a retained member is visible behind a section only where the cut does not cover it', () => {
  const smaller = { ...pin, features: [feature({ width: 3, length: 2, depth: 1 })] }
  const back = { ...shaft, z: -2 }
  const front = { ...shaft, z: 9 }
  const file = cut([origin, back, { ...back, x: 15 }, { ...front, x: -14 }], [base], [smaller])
  assert.equal(inspect(file).length, 1)
  assert.equal(file.split('8\nSECTION_BEYOND\n').length - 1, 4)
  const open = cut([origin, back], [base, hole], [smaller])
  assert.equal(open.split('8\nSECTION_BEYOND\n').length - 1, 4)
})
test('all world section axes follow assembly bounds and accept members sharing a face', () => {
  for (const axis of [0, 1, 2]) {
    const file = cut([origin, { ...origin, ...(axis === 0 ? { y: 12 } : { x: 20 }) }], [base], [], axis, 25)
    const rows = inspect(file)
    assert.equal(rows.length, 2)
    for (const r of rows) near(r.area, [96, 160, 240][axis])
    assert(file.includes(['X = -5 mm', 'Y = -3 mm', 'Z = 2 mm'][axis]))
  }
})
test('gaps, overlapping profiles, invalid references and empty assemblies reject before export', () => {
  for (const next of [origin, { ...origin, angle: 32 }, { ...origin, x: 19.99 }])
    assert.throws(() => cut([origin, next]), /overlap/i)
  assert.throws(() => cut([origin, { ...shaft, x: 3 }], [base, hole], [pin]), /overlap/i)
  assert.throws(() => cut([origin, shaft], [base], [pin]), /overlap/i)
  assert.throws(() => cut([origin, { ...origin, z: 18 }]))
  assert.throws(() => cut([origin, { ...origin, z: 8 }]))
  assert.throws(() => cut([shaft]))
  assert.throws(() => cut([{ ...origin, suppressed: true }]))
  assert.throws(() => cut([origin], [base], [], 3))
  assert.throws(() => cut([origin], [base], [], 1, 100))
  assert.equal(inspect(cut([origin])).length, 1)
})

test('retained components in a gap keep their edges without gaining a hatch', () => {
  const pair = [
    { ...base, z: -6, depth: 2 },
    { ...base, z: 4, depth: 2 },
  ]
  const bridge = { ...pin, features: [feature({ width: 6, length: 4, depth: 6, z: -3 })] }
  const file = cut([origin, { ...shaft, x: 27 }], pair, [bridge])
  const rows = inspect(file)
  assert.equal(rows.length, 1)
  near(rows[0].area, 24)
  assert.equal(sectionEntities(file).layer('SECTION_BEYOND').length, 4)
})
test('the member limit and an oblique cut through existing vertices use closed, finite loops', () => {
  const cube = [{ ...base, width: 10, length: 10, depth: 10 }]
  const diagonal = inspect(cut([{ ...origin, angle: 45 }], cube, [], 0))
  near(diagonal[0].area, 100 * Math.SQRT2)
  const row = Array.from({ length: 32 }, (_, i) => ({ ...origin, y: 11 * i }))
  const members = inspect(cut(row, cube, [], 0))
  assert.equal(members.length, 32)
  for (const m of members) near(m.area, 100)
  assert.throws(() => cut([...row, { ...origin, y: 400 }], cube, [], 0))
})

test('a small member keeps visible hatch spacing when placements are far apart', () => {
  const file = cut([origin, { ...shaft, x: 120 }], [base], [pin], 2, 50, 0.25)
  const hs = sectionEntities(file).kind('HATCH')
  assert.equal(hs.length, 2)
  const pitch = (i: number) => Math.hypot(...[45, 46].map((tag) => Number(hs[i].get(tag)![0])))
  near(pitch(0), (20 * 0.25) / 4)
  near(pitch(1), (8 * 0.25) / 4)
})

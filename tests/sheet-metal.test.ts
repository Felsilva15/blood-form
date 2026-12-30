import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const channel = feature({
  shell_kind: 22,
  width: 60,
  length: 100,
  depth: 25,
  second: 18,
  angle: 90,
  draft: 90,
  radius: 3,
  thickness: 2,
  edge_fraction: 0.4,
})
const near = (a: number, b: number, tolerance = 1e-7) => assert(Math.abs(a - b) < tolerance, a + ' vs ' + b)

test('sheet metal preserves web, inner and outer bend radius and tangent flange extents', () => {
  const part = cad.build([channel])!
  assert.equal(part.topology.euler, 2)
  assert.equal(part.topology.shells, 1)
  assert.equal(part.topology.voids, 0)
  const vertices = part.mesh.vertProperties
  for (const [x, z] of [
    [30, 0],
    [30, 2],
    [33, 5],
    [35, 5],
    [33, 30],
    [35, 30],
    [-33, 23],
    [-35, 23],
  ]) {
    let found = false
    for (let i = 0; i < vertices.length; i += 3) {
      if (
        Math.abs(vertices[i] - x) < 1e-7 &&
        Math.abs(vertices[i + 1] + 50) < 1e-7 &&
        Math.abs(vertices[i + 2] - z) < 1e-7
      )
        found = true
    }
    assert(found, 'missing a tangent or flange corner at ' + x + ',' + z)
  }
  const exact = 200 * (60 + 25 + 18 + 4 * Math.PI)
  near(part.volume / exact, 1, 2e-5)
  assert.equal(cad.boundary(part).shells.length, 1)
  assert.match(new TextDecoder().decode(cad.step(part)), /MANIFOLD_SOLID_BREP/)
})

test('flat blank length uses the neutral axis, with one line through each bend midpoint', () => {
  const text = new TextDecoder().decode(cad.dxf(channel))
  assert.match(text, /\n8\nCUT\n/)
  const outline = [...text.matchAll(/\n10\n([^\n]+)\n20\n([^\n]+)/g)].slice(0, 4)
  const allowance = (Math.PI / 2) * (3 + 2 * 0.4)
  near(Number(outline[1][1]), 60 + 25 + 18 + 2 * allowance)
  const bends = [...text.matchAll(/\n8\nBEND_UP\n100\nAcDbLine\n10\n([^\n]+)\n/g)]
  assert.equal(bends.length, 2)
  near(Number(bends[0][1]), 18 + allowance / 2)
  near(Number(bends[1][1]), 18 + allowance + 60 + allowance / 2)
})

test('opposing return flanges reject touching or overlapping tips, but accept a measurable gap', () => {
  const limit = 30 * Math.sqrt(2) + 3
  const pair = (depth: number) => ({ ...channel, angle: 135, draft: 135, depth, second: depth })
  assert(cad.build([pair(limit - 0.01)]))
  for (const depth of [limit, limit + 0.01, limit + 30]) {
    assert.throws(() => cad.build([pair(depth)]))
    assert.throws(() => cad.dxf(pair(depth)))
  }
  assert(cad.build([{ ...pair(2 * limit), draft: -135 }]))
})

test('a negative one-sided bracket unfolds once, independent of translation and bend direction', () => {
  const single = { ...channel, second: 0, draft: 0, angle: -90 }
  const moved = { ...single, x: 21, y: -7, z: 13 }
  const bytes = cad.dxf(moved)
  assert.deepEqual(bytes, cad.dxf(single))
  const text = new TextDecoder().decode(bytes)
  assert(!text.includes('BEND_UP'))
  assert.equal(text.match(/\nLINE\n/g)?.length, 1)
  const bend = text.match(
    /\n8\nBEND_DOWN\n100\nAcDbLine\n10\n([^\n]+)\n20\n0\n30\n0\n11\n([^\n]+)\n21\n([^\n]+)/,
  )!
  near(Number(bend[1]), 60 + (3.8 * Math.PI) / 4)
  near(Number(bend[2]), Number(bend[1]))
  near(Number(bend[3]), 100)
  const part = cad.build([moved])!
  near(part.box.min[0], -9)
  near(part.box.min[2], -15)
  near(part.box.max[0], 56)
  near(part.box.max[2], 15)
  const up = cad.build([{ ...single, angle: 90 }])!
  near(part.volume, up.volume)
  near(part.area, up.area)
})

test('stored K factor changes the blank only, and signed flange sketches replay on edit', () => {
  const sheet = { ...channel, angle: 45, draft: -75 }
  const doc = readProject(JSON.stringify({ ...empty(), features: [sheet] }))
  assert.equal(doc.features[0].edge_fraction, 0.4)
  const before = cad.build(doc.features)!
  const after = cad.build([{ ...sheet, edge_fraction: 0 }])!
  assert.deepEqual(before.mesh.vertProperties, after.mesh.vertProperties)
  const flat = (k: number) => new TextDecoder().decode(cad.dxf({ ...sheet, edge_fraction: k }))
  const width = (text: string) => Number(text.match(/\n20\n0\n10\n([^\n]+)/)![1])
  near(width(flat(0.5)) - width(flat(0)), ((45 + 75) * Math.PI) / 180)
  assert.match(flat(0.4), /BEND_DOWN[\s\S]*BEND_UP/)
  const sketch = feature({ sketch: true, reference: 1, face: 11, width: 8, length: 6 })
  const boss = feature({ profile: 2, depth: 4 })
  for (const angle of [45, 90, 135, -90]) {
    const source = { ...sheet, angle }
    const part = cad.build([source, sketch, boss])!
    const frame = part.frames.get(1)!
    near(frame.normal[0], -Math.sin((angle * Math.PI) / 180))
    near(frame.normal[2], Math.cos((angle * Math.PI) / 180))
    near(part.volume - cad.build([source])!.volume, 8 * 6 * 4)
  }
})

test('disabling a flange leaves its saved supports inactive instead of moving them to the bare web', () => {
  const single = { ...channel, second: 0, draft: 0 }
  for (const face of [13, 14, 15]) {
    const sketch = feature({ sketch: true, width: 1, length: 1, reference: 1, face })
    assert.equal(cad.build([channel, sketch])!.frames.get(1)!.error, 0)
    const disabled = cad.build([single, sketch])!
    assert(disabled.inactive.has(1), 'reference ' + face)
    assert.equal(disabled.frames.get(1)!.error, 25)
  }
})

test('sheet metal rejects inconsistent bends, stale links, collapsed stock and incompatible operations', () => {
  for (const bad of [
    { width: 0 },
    { length: -1 },
    { depth: 0 },
    { second: -1 },
    { angle: 0 },
    { angle: 170.1 },
    { draft: -0.99 },
    { draft: 0 },
    { second: 0 },
    { radius: 0 },
    { thickness: 0 },
    { edge_fraction: 0.51 },
    { edge_fraction: -0.01 },
    { shape: 1 },
    { sketch: true },
    { cut: true },
    { intersect: true },
    { reverse: true },
    { reference: 1 },
    { reference_c: 1 },
    { profile: 1 },
    { form: 1 },
    { transform: 1 },
    { datum: 1 },
    { pattern_guide: 1 },
    { nx: 2 },
    { through: true },
    { offset_y: 1 },
    { open_face: 1 },
    { face: 1 },
    { polar: true },
    { bevel: 1 },
    { symmetric: true },
  ]) {
    const f = { ...channel, ...bad }
    assert.throws(() => cad.build([f]), JSON.stringify(bad))
    assert.throws(() => cad.dxf(f), JSON.stringify(bad))
  }
  assert.equal(cad.build([{ ...channel, hidden: true }]), null)
  assert.throws(() => cad.dxf({ ...channel, hidden: true }))
  assert.throws(() => cad.build([feature({}), channel]))
  assert.throws(() => cad.build([channel, feature({ dress: 1, edge: 300, reference: 1, radius: 1 })]))
})

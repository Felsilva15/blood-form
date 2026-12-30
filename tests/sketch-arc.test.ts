import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { feature, empty, readProject } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const seed = feature({
  name: 'Pad',
  sketch: true,
  shape: 4,
  width: 20,
  length: 10,
  path: [
    { x: 0, y: 0 },
    { x: 20, y: 0 },
    { x: 20, y: 10 },
    { x: 0, y: 10 },
  ],
})
const arc = feature({
  name: 'Arc',
  sketch: true,
  shape: 4,
  sketch_op: 5,
  reference: 1,
  guide_edge: 1,
  arc_height: -10,
})
const extrude = feature({ name: 'Raise', profile: 2, depth: 4 })
const near = (x: number, y: number) => assert.ok(Math.abs(x - y) < 1e-6, x + ' differs from ' + y)
const dxf = (rows: (typeof seed)[]) => new TextDecoder().decode(cad.dxf(cad.resolveSketches(rows)[1]))

test('a three-point arc preserves both endpoints and sagitta, with exact DXF bulge and closed export', () => {
  const rows = [seed, arc, extrude]
  const before = JSON.stringify(rows)
  const part = cad.build(rows)!
  near(part.volume, (20 * 10 + 32 * 100 * Math.sin(Math.PI / 64)) * 4)
  assert.equal(part.topology.euler, 2)
  near(part.box.min[1], -15)
  near(part.box.max[1], 5)
  const outline = cad.outline(cad.resolveSketches(rows)[1], 0)
  assert.equal(outline.length, 67 * 3)
  for (let i = 0; i <= 64; i++) {
    near(Math.hypot(outline[3 * i], outline[3 * i + 1] + 5), 10)
  }
  near(outline[0], -10)
  near(outline[32 * 3 + 1], -15)
  near(outline[64 * 3], 10)
  const drawing = dxf(rows)
  assert.match(drawing, /\n90\n4\n70\n1\n/)
  assert.equal(drawing.match(/\n10\n/g)?.length, 4)
  near(Number(drawing.match(/\n42\n([^\n]+)/)?.[1]), 1)
  assert.match(new TextDecoder().decode(cad.step(part)), /CLOSED_SHELL/)
  assert.equal(cad.boundary(part).shells.length, 1)
  assert.ok(cad.stl(part).length > 84)
  assert.equal(JSON.stringify(rows), before)
  const doc = readProject(JSON.stringify({ ...empty(), features: rows }))
  near(doc.features[1].arc_height, -10)
})

test('an inward segment on a closing edge follows source rotation, resize and suppression', () => {
  const src = { ...seed, x: 4, y: 8, angle: 90, support: 1, z: 3 }
  const rows = [src, { ...arc, guide_edge: 4, arc_height: 2 }, extrude]
  const part = cad.build(rows)!
  assert.ok(part.volume < 20 * 10 * 4)
  assert.deepEqual(part.frames.get(1), part.frames.get(0))
  const outline = cad.outline(cad.resolveSketches(rows)[1], 0)
  const mid = (3 + (outline.length / 3 - 3) / 2) * 3
  near(outline[mid], 4)
  near(outline[mid + 1], 0)
  const drawing = dxf(rows)
  near(Number(drawing.match(/\n42\n([^\n]+)/)?.[1]), -0.4)
  assert.match(drawing, /\n42\n[^\n]+\n0\nENDSEC/)
  src.length = 20
  near(Number(dxf(rows).match(/\n42\n([^\n]+)/)?.[1]), -0.2)
  src.hidden = true
  assert.equal(cad.build(rows), null)
})

test('arcs reject degenerate and crossing geometry, even if contact occurs between display chords', () => {
  for (const patch of [
    { arc_height: 0 },
    { arc_height: 10.1 },
    { arc_height: 10 },
    { guide_edge: 0 },
    { guide_edge: 5 },
    { sketch_offset: 1 },
    { nx: 2 },
  ]) {
    assert.throws(() => cad.build([seed, { ...arc, ...patch }, extrude]), /Arc/)
  }
  const notch = {
    ...seed,
    length: 15,
    path: [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 15 },
      { x: 10.253, y: 15 },
      { x: 10.253, y: 9.995 },
      { x: 10.247, y: 9.995 },
      { x: 10.247, y: 15 },
      { x: 0, y: 15 },
    ],
  }
  assert.equal(cad.build([notch]), null)
  assert.throws(() => cad.build([notch, { ...arc, arc_height: 10 }, extrude]), /arc/i)
  assert.throws(() => cad.build([seed, arc, { ...arc, reference: 2 }]), /arc/i)
  assert.throws(() => cad.build([seed, { ...arc, sketch_op: 0 }]), /arc/i)
  assert.ok(cad.build([seed, arc, extrude])!.volume > 800)
})

test('exact DXF survives angles at chord-count boundaries and rejects tampered arc samples', () => {
  for (let n = 2; n <= 32; n++) {
    const bulge = Math.tan((n * Math.PI) / 128)
    const src = { ...seed, width: 10, length: 15, angle: 17, x: 17, y: 19 }
    const rows = [src, { ...arc, arc_height: -5 * bulge }]
    const drawing = dxf(rows)
    near(Number(drawing.match(/\n42\n([^\n]+)/)?.[1]), bulge)
  }
  const altered = cad.resolveSketches([seed, arc])[1]
  altered.path[4].y += 0.03
  assert.throws(() => cad.dxf(altered), /geometry/)
})

test('a semicircle fills the 96-point budget exactly and refuses one additional source corner', () => {
  for (const count of [33, 34]) {
    const path = Array.from({ length: count }, (_, i) => ({
      x: 20 * Math.cos((2 * Math.PI * i) / count),
      y: 20 * Math.sin((2 * Math.PI * i) / count),
    }))
    const xs = path.map((p) => p.x),
      ys = path.map((p) => p.y)
    const src = {
      ...seed,
      path,
      width: Math.max(...xs) - Math.min(...xs),
      length: Math.max(...ys) - Math.min(...ys),
    }
    const round = { ...arc, arc_height: -20 * Math.sin(Math.PI / count) }
    const rows = [src, round, extrude]
    if (count === 33) {
      assert.equal(cad.resolveSketches(rows)[1].path.length, 96)
      assert.equal(cad.build(rows)!.topology.euler, 2)
      assert.match(dxf(rows), /\n90\n33\n/)
    } else {
      assert.throws(() => cad.build(rows), /96 points/)
    }
  }
})

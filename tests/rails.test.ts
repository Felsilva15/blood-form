import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine, type Part } from '../src/engine.ts'
import { feature, empty, readProject } from '../src/project.ts'

const engine = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const section = feature({ sketch: true, width: 4, length: 2 })
const elbow = feature({
  profile: 1,
  form: 4,
  rail: [
    { x: 0, y: 0, z: 12 },
    { x: 15, y: 0, z: 12 },
    { x: 15, y: 9, z: 12 },
  ],
})
const loft = feature({
  profile: 1,
  form: 5,
  rail: [
    { x: 3, y: 0, z: 10, scale: 2 },
    { x: 7, y: 2, z: 18, scale: 0.5 },
  ],
})
const screw = feature({ profile: 1, form: 6, pitch: 6, turns: 2 })
const near = (value: number, expected: number, tolerance = 1e-6) =>
  assert(Math.abs(value - expected) <= tolerance, `${value} vs ${expected}`)

function closed(p: Part, euler = 2) {
  assert.equal(p.analytic, null)
  assert.equal(p.topology.shells, 1)
  assert.equal(p.topology.euler, euler)
  const step = new TextDecoder().decode(engine.step(p))
  assert.equal(step.match(/=CLOSED_SHELL\(/g)?.length, 1)
  const edges = new Map<string, string[]>()
  for (const [, id] of step.matchAll(/(#\d+)=EDGE_CURVE\(/g)) edges.set(id, [])
  for (const [, id, orientation] of step.matchAll(/ORIENTED_EDGE\('',\*,\*,(#\d+),\.([TF])\.\)/g))
    edges.get(id)!.push(orientation)
  assert(edges.size > 0)
  for (const signs of edges.values()) assert.deepEqual(signs.sort(), ['F', 'T'])
  assert.equal(engine.stl(p).length, 84 + (50 * p.mesh.triVerts.length) / 3)
}

test('miters preserve the area of the normal section along a three-dimensional path', () => {
  const p = engine.build([section, elbow])!
  near(p.volume, 8 * (12 + 15 + 9))
  near(p.box.max[2], 14)
  near(p.box.max[1], 9)
  closed(p)
  const q = engine.build([
    { ...section, support: 1 },
    { ...elbow, reverse: true },
  ])!
  near(q.volume, p.volume)
  near(q.box.max[1], 14)
  closed(q)
})

test('a loft joins successive scaled and shifted sections in sketch coordinates', () => {
  const p = engine.build([section, loft])!
  near(p.volume, (8 * (10 * (1 + 2 + 4) + 8 * (4 + 1 + 0.25))) / 3)
  near(p.box.max[0], 8)
  near(p.box.max[2], 18)
  closed(p)
})

test('a screw lifts a closed thread by signed pitch while turning around a local offset axis', () => {
  for (const reverse of [false, true])
    for (const pitch of [6, -6]) {
      const p = engine.build([
        { ...section, x: 12 },
        { ...screw, pitch, reverse, axis_x: 2 },
      ])!
      near(p.volume, 2 * 64 * Math.sin(Math.PI / 32) * 8 * 10)
      near(p.box.min[0], -10)
      near(p.box.max[0], 14)
      near(p.box.min[1], Math.min(0, pitch * 2) - 1)
      near(p.box.max[1], Math.max(0, pitch * 2) + 1)
      closed(p)
    }
})

test('a circular coil retains a single closed shell through the full turn', () => {
  const p = engine.build([
    { ...section, x: 12, shape: 1 },
    { ...screw, turns: 1 },
  ])!
  near(p.volume, 32 * Math.sin(Math.PI / 16) * 12 * (64 * 4 * Math.sin(Math.PI / 64)), 1e-5)
  closed(p)
})

test('mitered and twisted bodies support join, cut and intersection in history', () => {
  const base = feature({ width: 40, length: 40, depth: 8 })
  for (const op of [elbow, { ...loft, rail: loft.rail.map((a, i) => ({ ...a, angle: 15 * (i + 1) })) }]) {
    const add = engine.build([base, { ...section, z: 6 }, { ...op, profile: 2 }])!
    assert(add.volume > 12800)
    closed(add)
    const cut = engine.build([base, { ...section, z: -2 }, { ...op, profile: 2, cut: true }])!
    closed(cut, 0)
    const common = engine.build([base, { ...section, z: -2 }, { ...op, profile: 2, intersect: true }])!
    closed(common)
    near(cut.volume + common.volume, 12800)
    if (op.form === 4) near(common.volume, 8 * 8)
  }
})

test('a triangular thread joins and cuts a cylinder on the Front sketch plane', () => {
  const shaft = feature({ shape: 1, width: 20, depth: 20 })
  const tooth = { ...section, shape: 3, sides: 3, x: 10, y: 4, support: 1 }
  const plain = engine.build([shaft])!
  const added = engine.build([shaft, tooth, { ...screw, profile: 2 }])!
  const cut = engine.build([shaft, tooth, { ...screw, profile: 2, cut: true }])!
  assert(added.volume > plain.volume && cut.volume < plain.volume)
  const thread = engine.build([tooth, screw])!
  near(added.volume - cut.volume, thread.volume)
  closed(added)
  closed(cut)
})

test('stations replay from a document, including an oblique first segment and a fractional thread', () => {
  const tilted = { ...elbow, rail: [{ x: 3, y: 4, z: 0 }] }
  const doc = readProject(JSON.stringify({ ...empty(), features: [section, tilted] }))
  const p = engine.build(doc.features)!
  near(p.volume, 8 * 5)
  near(p.centroid[0], 1.5)
  near(p.centroid[1], 2)
  closed(p)
  const q = engine.build([
    { ...section, x: 10 },
    { ...screw, turns: 1.25 },
  ])!
  near(q.box.max[1], 1 + 6 * 1.25)
  closed(q)
})

test('rails reject zero spans, tight and self-crossing miters, and malformed stations', () => {
  const origin = { x: 0, y: 0, z: 0 }
  const up = { x: 0, y: 0, z: 12 }
  for (const rail of [
    [origin],
    [up, origin],
    [
      { ...up, z: 1 },
      { ...up, x: 16, z: 1 },
    ],
    [up, { ...up, x: 10 }, { ...origin, x: 10 }, origin],
    [{ ...up, scale: 2 }],
    [{ ...up, angle: 2 }],
  ]) {
    assert.throws(() => engine.build([section, { ...elbow, rail }]), /path sweep/i)
  }
  for (const rail of [
    [origin],
    [up, up],
    [up, { ...up, z: 11 }],
    [{ ...up, scale: 0 }],
    [{ ...up, scale: 1e6 }],
  ]) {
    assert.throws(() => engine.build([section, { ...loft, rail }]), /multi-section loft/i)
  }
  for (const props of [{ pitch: 0 }, { pitch: 2 }, { turns: 0 }, { turns: 33 }, { axis_x: 8 }]) {
    assert.throws(
      () =>
        engine.build([
          { ...section, x: 10 },
          { ...screw, ...props },
        ]),
      /screw sweep/i,
    )
  }
  near(engine.build([section, elbow])!.volume, 288)
})

test('opposite loft twists produce mirrored solids with equal volume', () => {
  const twist = (sign: number) =>
    engine.build([
      section,
      { ...loft, rail: loft.rail.map((s, i) => ({ ...s, y: s.y * sign, angle: (i + 1) * sign * 30 })) },
    ])!
  const left = twist(-1),
    right = twist(1)
  near(left.volume, right.volume)
  near(left.area, right.area)
  near(left.centroid[1], -right.centroid[1])
  closed(left)
  closed(right)
})

test('the path end datum follows transported axes and drives a later extrusion', () => {
  const leg = engine.build([
    section,
    elbow,
    feature({ sketch: true, reference: 2, width: 2, length: 1 }),
    feature({ profile: 3, depth: 4 }),
  ])!
  near(leg.volume, 288 + 8)
  near(leg.box.max[1], 13)
  closed(leg)
  const down = engine.build([
    section,
    { ...loft, reverse: true },
    feature({ sketch: true, reference: 2, width: 1, length: 0.5 }),
    feature({ profile: 3, depth: 2 }),
  ])!
  near(down.box.min[2], -20)
  closed(down)
})

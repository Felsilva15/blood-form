import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature, swapFeatures } from '../src/project.ts'

const engine = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const plate = feature({ name: 'Plate', width: 60, length: 32, depth: 6 })
const mark = feature({ name: 'Mark', sketch: true, reference: 1, face: 1, width: 10, length: 4, x: -8 })
const post = feature({ ...mark, name: 'Post', width: 4, length: 14, x: 6 })
const emboss = feature({ name: 'Raised relief', shell_kind: 10, profiles: [2], depth: 2 })
const deboss = feature({ ...emboss, name: 'Recessed relief', cut: true })
const near = (actual: number, expected: number) =>
  assert(Math.abs(actual - expected) < 1e-7, actual + ' vs ' + expected)

test('raised and recessed relief follow the linked profile and preserve a usable cap or floor', () => {
  for (const op of [emboss, deboss]) {
    const sign = op.cut ? -1 : 1
    const plan = [plate, mark, op, feature({ sketch: true, reference: 3, face: 1 })]
    const part = engine.build(plan)!
    near(part.volume, 11520 + 80 * sign)
    near(part.frames.get(3)!.origin[2], 6 + 2 * sign)
    near(part.frames.get(3)!.normal[2], 1)
    near(part.centroid[0], (-8 * 80 * sign) / part.volume)
    assert.equal(part.topology.shells, 1)
    assert.equal(part.topology.euler, 2)
    assert.equal(new TextDecoder().decode(engine.step(part)).match(/CLOSED_SHELL/g)?.length, 1)
    assert(engine.stl(part).length > 84)
    const doc = readProject(JSON.stringify({ ...empty(), features: plan }))
    Object.assign(doc.features[1], { width: 14, angle: 32, y: 5 })
    doc.features[2].depth = 3
    const changed = engine.build(doc.features)!
    near(changed.volume, 11520 + 168 * sign)
    near(changed.frames.get(3)!.origin[1], 5)
  }
})

test('two separate profiles share the same height and keep their own persistent face keys', () => {
  for (const op of [emboss, deboss]) {
    const sign = op.cut ? -1 : 1
    const plan = [
      plate,
      mark,
      post,
      { ...op, profiles: [2, 3] },
      feature({ sketch: true, reference: 4, face: 1001 }),
    ]
    const part = engine.build(plan)!
    near(part.volume, 11520 + (40 + 56) * 2 * sign)
    near(part.frames.get(4)!.origin[0], 6)
    const doc = readProject(JSON.stringify({ ...empty(), features: plan }))
    assert.deepEqual(doc.features[3].profiles, [2, 3])
    swapFeatures(doc.features, 1, 2)
    assert.deepEqual(doc.features[3].profiles, [3, 2])
    near(engine.build(doc.features)!.frames.get(4)!.origin[0], 6)
    assert.throws(() => removeFeature(doc, 2), /relief/)
    doc.features[1].hidden = true
    const inactive = engine.build(doc.features)!
    near(inactive.volume, 11520)
    assert(inactive.inactive.has(3))
  }
})

test('side faces, a transformed support, and a concave sketch each preserve their local relief', () => {
  const side = engine.build([plate, { ...mark, face: 11 }, emboss])!
  near(side.box.max[1], 18)
  near(side.volume, 11600)
  const tilt = feature({ transform: 1, dir_x: 1, dir_z: 0, angle: 27 })
  near(engine.build([plate, tilt, mark, { ...deboss, profiles: [3] }])!.volume, 11440)
  const path = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 2 },
    { x: 2, y: 2 },
    { x: 2, y: 4 },
    { x: 0, y: 4 },
  ]
  const ell = feature({ ...mark, shape: 4, path, angle: 27 })
  near(engine.build([plate, ell, emboss])!.volume, 11520 + 48)
  near(engine.build([plate, ell, deboss])!.volume, 11520 - 48)
})

test('relief requires a fully supported footprint and Deboss must keep a floor', () => {
  const hole = feature({ shape: 1, width: 1, x: -5, cut: true, through: true })
  for (const op of [emboss, deboss]) {
    assert.throws(() => engine.build([plate, mark, hole, op]), /relief/)
    assert.throws(() => engine.build([plate, { ...mark, x: 28 }, op]), /relief/)
  }
  assert.throws(() => engine.build([plate, mark, { ...deboss, depth: 6 }]), /relief/)
  assert.throws(() => engine.build([plate, mark, { ...deboss, depth: 8 }]), /relief/)
})

test('unlinked, mixed, overlapping, duplicate, shifted or malformed relief profiles fail safely', () => {
  for (const input of [
    [plate, mark, { ...emboss, profiles: [] }],
    [plate, mark, { ...emboss, profiles: [1] }],
    [plate, mark, { ...emboss, profiles: [3] }],
    [plate, mark, { ...emboss, profiles: [2, 2] }],
    [plate, { ...mark, z: 0.2 }, emboss],
    [plate, { ...mark, face: 0 }, emboss],
    [plate, mark, { ...post, face: 2 }, { ...emboss, profiles: [2, 3] }],
    [plate, mark, { ...post, x: -7 }, { ...emboss, profiles: [2, 3] }],
    [plate, mark, { ...emboss, through: true }],
    [plate, mark, { ...emboss, depth: 0 }],
  ])
    assert.throws(() => engine.build(input), /relief/)
  for (const profiles of [[0], [2, 2], [2.5], [], [129]]) {
    assert.throws(() =>
      readProject(JSON.stringify({ ...empty(), features: [plate, mark, { ...emboss, profiles }] })),
    )
  }
  near(engine.build([plate, mark, emboss])!.volume, 11600)
})

test('a suppressed source profile deactivates downstream face-linked ribs and nested relief', () => {
  const nested = feature({ ...mark, name: 'Small', reference: 3, width: 2, length: 1, x: 0 })
  const rib = feature({
    name: 'Rib',
    shell_kind: 9,
    reference: 3,
    face: 1,
    length: 5,
    depth: 4,
    thickness: 2,
  })
  for (const extra of [[rib], [nested, { ...deboss, profiles: [4], depth: 1 }]]) {
    const plan = [plate, mark, emboss, ...extra]
    near(engine.build(plan)!.volume, extra.length === 1 ? 11620 : 11598)
    const suppressed = engine.build([plate, { ...mark, hidden: true }, emboss, ...extra])!
    near(suppressed.volume, 11520)
    assert(suppressed.inactive.has(plan.length - 1))
  }
})

test('a circular mark and a slot preserve matching bulge and recess volumes on a tilted cap', () => {
  const tilt = feature({ transform: 1, dir_x: 1, dir_z: 0, angle: 27 })
  const disk = { ...mark, shape: 1, width: 8 }
  const slot = { ...post, shape: 2, width: 10, length: 4, angle: 31 }
  const build = (op: typeof emboss) => engine.build([plate, tilt, disk, slot, { ...op, profiles: [3, 4] }])!
  const a = build(emboss),
    b = build(deboss)
  near(a.volume + b.volume, 23040)
  assert(a.volume > 11680 && b.volume < 11360)
  assert.equal(a.topology.euler, 2)
  assert.equal(b.topology.euler, 2)
})

test('an unrelated row may be removed without changing the linked sketches', () => {
  const guide = feature({ name: 'Guide', datum: 1, z: 2 })
  const doc = { ...empty(), features: [plate, guide, mark, post, { ...emboss, profiles: [3, 4] }] }
  removeFeature(doc, 1)
  assert.deepEqual(doc.features[3].profiles, [2, 3])
  near(engine.build(doc.features)!.volume, 11712)
})

test('crossing, nested and self-crossing footprints cannot consume a mark twice', () => {
  const crossing = { ...post, x: mark.x, length: 12, width: 2 }
  const enclosed = { ...crossing, length: 2 }
  const bow = {
    ...mark,
    shape: 4,
    path: [
      { x: 0, y: 0 },
      { x: 8, y: 4 },
      { x: 8, y: 0 },
      { x: 0, y: 4 },
    ],
  }
  for (const op of [emboss, deboss]) {
    for (const second of [crossing, enclosed, { ...mark }]) {
      assert.throws(() => engine.build([plate, mark, second, { ...op, profiles: [2, 3] }]), /relief/)
      assert.throws(() => engine.build([plate, mark, second, { ...op, profiles: [3, 2] }]), /relief/)
    }
    assert.throws(() => engine.build([plate, bow, op]), /Mark/)
  }
})

test('a cylinder cap accepts a relief but its curved wall and a spherical surface do not', () => {
  const cylinder = { ...plate, shape: 1 }
  for (const op of [emboss, deboss]) {
    assert.throws(() => engine.build([cylinder, { ...mark, face: 11 }, op]), /relief/)
    assert.throws(() => engine.build([{ ...plate, shape: 7 }, mark, op]), /relief/)
    const part = engine.build([cylinder, mark, op])!
    near(part.volume, engine.build([cylinder])!.volume + (op.cut ? -80 : 80))
  }
})

test('an internal cavity and a suspended body invalidate partial-depth travel', () => {
  const obstruction = feature({ width: 2, length: 2, depth: 0.5, x: -8, z: 6.5 })
  const cavity = feature({ ...obstruction, z: 5, cut: true })
  assert.throws(() => engine.build([plate, mark, obstruction, emboss]), /relief/)
  assert.throws(() => engine.build([plate, mark, cavity, deboss]), /relief/)
})

const blank = feature({
  ...mark,
  shape: 4,
  path: [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 4 },
    { x: 0, y: 4 },
  ],
})
const offset = feature({ sketch: true, shape: 4, reference: 2, sketch_op: 1, sketch_offset: 1 })
const bend = feature({
  sketch: true,
  shape: 4,
  reference: 3,
  sketch_op: 6,
  guide_edge: 1,
  spline_start: -4,
  spline_end: -2,
})

test('face-linked sketch chains use the derived geometry and the original face for relief', () => {
  for (const op of [emboss, deboss]) {
    const sign = op.cut ? -1 : 1
    const rows = [plate, blank, offset, bend, post, { ...op, profiles: [4, 5] }]
    const doc = readProject(JSON.stringify({ ...empty(), features: rows }))
    const expected = (width: number) => 11520 + sign * 2 * (56 + width * (6 + 1.5 * (1 - 1 / 2304)))
    const part = engine.build(doc.features)!
    near(part.volume, expected(12))
    assert.equal(part.topology.euler, 2)
    assert.equal(engine.boundary(part).shells.length, 1)
    assert.equal(new TextDecoder().decode(engine.step(part)).match(/CLOSED_SHELL/g)?.length, 1)
    assert.equal(doc.features[3].reference, 3)
    assert.equal(doc.features[3].face, 0)
    doc.features[1].width = 12
    near(engine.build(doc.features)!.volume, expected(14))
    doc.features[1].hidden = true
    const suppressed = engine.build(doc.features)!
    near(suppressed.volume, 11520)
    assert(suppressed.inactive.has(5))
  }
})

test('linked relief still requires one direct, fully supported planar face', () => {
  for (const op of [emboss, deboss]) {
    const apply = (source: typeof blank, second = post) =>
      engine.build([plate, source, offset, bend, second, { ...op, profiles: [4, 5] }])
    assert.throws(() => apply({ ...blank, face: 0, reference: 0 }), /relief/)
    assert.throws(() => apply({ ...blank, z: 1 }), /relief/)
    assert.throws(() => apply({ ...blank, x: -25 }), /relief/)
    assert.throws(() => apply(blank, { ...post, face: 2 }), /relief/)
    assert.throws(() => apply(blank, { ...post, x: -8 }), /relief/)
    const datum = feature({ datum: 1, z: 6 })
    const projection = feature({ sketch: true, shape: 4, sketch_op: 3, reference: 2, reference_b: 3 })
    assert.throws(() => engine.build([plate, blank, datum, projection, { ...op, profiles: [4] }]), /relief/)
  }
})

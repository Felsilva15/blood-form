import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine, type Part } from '../src/engine.ts'
import { empty, feature, readProject } from '../src/project.ts'

const engine = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const sketch = feature({ name: 'Section', sketch: true, width: 8, length: 6, x: 10 })
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-6, `${a} differs from ${b}`)

function verifySolid(p: Part) {
  const step = new TextDecoder().decode(engine.step(p))
  assert.equal(step.match(/=CLOSED_SHELL\(/g)?.length, 1)
  const edges = new Map<string, Set<string>>()
  for (const [, edge, direction] of step.matchAll(/=ORIENTED_EDGE\('[^']*',\*,\*,#(\d+),\.([TF])\.\)/g)) {
    const uses = edges.get(edge) ?? new Set<string>()
    assert(!uses.has(direction))
    uses.add(direction)
    edges.set(edge, uses)
  }
  assert(edges.size > 0)
  assert.equal(edges.size, step.match(/=EDGE_CURVE\(/g)?.length)
  for (const uses of edges.values()) assert.equal(uses.size, 2)
}

test('full and partial turns close the seam, preserve the bore and handle the axis', () => {
  const turn = feature({ profile: 1, form: 1, turn_degrees: 360 })
  // Sum the oriented wedge volumes for a 128-sided annulus of radii 14 and 6 mm.
  const full = 64 * Math.sin(Math.PI / 64) * (14 ** 2 - 6 ** 2) * 6
  const p = engine.build([sketch, turn])!
  near(p.volume, full)
  near(p.box.min[0], -14)
  near(p.box.max[2], 14)
  verifySolid(p)
  for (const reverse of [false, true]) {
    const q = engine.build([sketch, { ...turn, turn_degrees: 90, reverse }])!
    near(q.volume, full / 4)
    near(q.box.min[2], reverse ? -14 : 0)
    near(q.box.max[2], reverse ? 0 : 14)
    verifySolid(q)
  }
  const hub = engine.build([sketch, { ...turn, axis_x: 6 }])!
  near(hub.volume, 64 * Math.sin(Math.PI / 64) * 8 ** 2 * 6)
  verifySolid(hub)
})

test('straight sweep follows its linked sketch in the local plane and cuts across stock', () => {
  const sweep = feature({ profile: 1, form: 2, offset_x: 9, offset_y: -4, depth: 12 })
  const p = engine.build([{ ...sketch, support: 1 }, sweep])!
  near(p.volume, 8 * 6 * 12)
  near(p.centroid[0], 14.5)
  near(p.centroid[1], -6)
  near(p.centroid[2], -2)
  verifySolid(p)
  const stock = feature({ width: 60, length: 40, depth: 12 })
  const hole = engine.build([stock, { ...sketch, z: 12 }, { ...sweep, profile: 2, cut: true }])!
  near(hole.volume, (60 * 40 - 8 * 6) * 12)
  verifySolid(hole)
})

test('loft rebuilds the translated end section after sketch edits and project reload', () => {
  const loft = feature({ profile: 1, form: 3, offset_x: 6, offset_y: -2, depth: 15, end_scale: 0.5 })
  const project = readProject(JSON.stringify({ ...empty(), features: [sketch, loft] }))
  for (const width of [8, 12]) {
    project.features[0].width = width
    const p = engine.build(project.features)!
    near(p.volume, (width * 6 * 15 * (1 + 0.5 + 0.25)) / 3)
    near(p.box.max[0], 16 + width / 4)
    verifySolid(p)
  }
})

test('unsupported and degenerate forms produce diagnostics and leave subsequent builds usable', () => {
  for (const props of [
    { form: 1, axis_x: 7 },
    { form: 1, turn_degrees: 0 },
    { form: 1, turn_degrees: 361 },
    { form: 1, symmetric: true },
    { form: 2, offset_x: 10001 },
    { form: 2, through: true, cut: true },
    { form: 3, end_scale: 0 },
    { form: 3, end_scale: -1 },
    { form: 4 },
  ])
    assert.throws(() => engine.build([sketch, feature({ profile: 1, ...props })]), /revolve|sweep|loft/i)
  assert.throws(() => engine.build([feature({ form: 1 })]), /revolve/i)
  near(engine.build([sketch, feature({ profile: 1, depth: 5 })])!.volume, 240)
})

test('the proposed axis works for a centered sketch and the full round sweep exports a torus', () => {
  const circle = feature({ sketch: true, shape: 1, width: 8, x: 16 })
  const turn = feature({ profile: 1, form: 1 })
  const p = engine.build([circle, turn])!
  const area = 64 * 4 ** 2 * Math.sin(Math.PI / 64)
  near(p.volume, 64 * Math.sin(Math.PI / 32) * 16 * area)
  verifySolid(p)
  assert.throws(() => engine.build([circle, { ...turn, axis_x: 12 }]), /Revolve/)
  assert.throws(() => engine.build([circle, { ...turn, turn_degrees: 359.999999999 }]), /Revolve/)
  const centered = { ...sketch, x: 0 }
  const axis_x = engine.turnAxis(centered)
  assert(axis_x < -4)
  assert(engine.build([centered, { ...turn, axis_x }])!.volume > 0)
  near(engine.turnAxis(sketch), 0)
})

test('an L profile retains both cap contours through reversal, oblique translation and loft scaling', () => {
  const path = [
    { x: 0, y: 0 },
    { x: 8, y: 0 },
    { x: 8, y: 2 },
    { x: 3, y: 2 },
    { x: 3, y: 6 },
    { x: 0, y: 6 },
  ]
  const section = { ...sketch, shape: 4, path }
  const sweep = feature({ profile: 1, form: 2, depth: 9, reverse: true, offset_x: -3, offset_y: 6 })
  const p = engine.build([section, sweep])!
  near(p.volume, 28 * 9)
  verifySolid(p)
  const q = engine.build([section, { ...sweep, form: 3, end_scale: 2 }])!
  near(q.volume, (28 * 9 * 7) / 3)
  verifySolid(q)
  const turn = feature({ profile: 1, form: 1, turn_degrees: 180, reverse: true })
  const lathed = engine.build([section, turn])!
  near(lathed.volume, 64 * Math.sin(Math.PI / 64) * (16 * 10 + 12 * 7.5))
  verifySolid(lathed)
})

test('axisymmetric forms constructed from the first section retain analytic geometry in STEP', () => {
  const turn = feature({ profile: 1, form: 1, axis_x: 2, z: 4 })
  const p = engine.build([{ ...sketch, y: 5 }, turn])!
  assert(p.analytic)
  near(p.analytic.volume, Math.PI * (12 ** 2 - 4 ** 2) * 6)
  assert.deepEqual(p.analytic.centroid, [2, 5, 4])
  assert.match(new TextDecoder().decode(engine.step(p)), /=CYLINDRICAL_SURFACE\(/)
  verifySolid(p)

  const circle = { ...sketch, shape: 1, support: 1 }
  const cylinder = engine.build([circle, feature({ profile: 1, form: 2, depth: 9 })])!
  near(cylinder.analytic!.volume, Math.PI * 16 * 9)
  assert.deepEqual(cylinder.analytic!.centroid, [10, -4.5, 0])
  for (const reverse of [false, true]) {
    const frustum = engine.build([
      circle,
      feature({ profile: 1, form: 3, depth: 12, end_scale: 0.5, reverse }),
    ])!
    near(frustum.analytic!.volume, Math.PI * (16 + 8 + 4) * 4)
    near(frustum.analytic!.centroid[1], ((reverse ? 1 : -1) * 12 * 11) / 28)
    assert.match(new TextDecoder().decode(engine.step(frustum)), /=CONICAL_SURFACE\(/)
    verifySolid(frustum)
  }
  assert.equal(engine.build([sketch, { ...turn, turn_degrees: 180 }])!.analytic, null)
  assert.equal(engine.build([circle, feature({ profile: 1, form: 2, offset_x: 1 })])!.analytic, null)
  assert.equal(
    engine.build([circle, feature({ profile: 1, form: 3, offset_y: 1, end_scale: 0.9 })])!.analytic,
    null,
  )
  assert.equal(engine.build([sketch, turn, { ...turn, z: 40 }])!.analytic, null)
})

test('rotating a circular section stores an analytic ring torus with two periodic seams', () => {
  const circle = { ...sketch, shape: 1, y: 2, support: 1 }
  const turn = feature({ profile: 1, form: 1, axis_x: 2, z: 4 })
  const p = engine.build([circle, turn])!
  assert(p.analytic)
  near(p.analytic.volume, 2 * Math.PI ** 2 * 8 * 4 ** 2)
  near(p.analytic.area, 4 * Math.PI ** 2 * 8 * 4)
  assert.deepEqual(p.analytic.centroid, [2, -4, 2])
  verifySolid(p)
  const step = new TextDecoder().decode(engine.step(p))
  for (const [kind, count] of [
    ['TOROIDAL_SURFACE', 1],
    ['ADVANCED_FACE', 4],
    ['CIRCLE', 4],
    ['EDGE_CURVE', 8],
    ['VERTEX_POINT', 4],
  ] as const) {
    assert.equal(step.split('=' + kind + '(').length - 1, count)
  }
  // Rotating the discretization must not permit a spindle or pinched torus.
  assert.throws(
    () =>
      engine.build([
        { ...circle, angle: 1.2 },
        { ...turn, axis_x: 6.00001 },
      ]),
    /Revolve/,
  )
  assert.equal(engine.build([circle, turn, feature({ shape: 1, width: 1, depth: 1, x: 50 })])!.analytic, null)
})

test('slender circular turns preserve sections and Boolean membership at sector boundaries', () => {
  const major = 21.086
  const minor = 1.124818
  const circle = feature({ shape: 1, width: 2 * minor, x: 1 + major, y: 3, sketch: true, support: 1 })
  const half = feature({ width: 25, length: 50, depth: 20, x: 13.5, y: 5, z: -7 })
  const halfVolume = 25 * 50 * 20
  for (const reverse of [false, true]) {
    const turn = feature({ form: 1, profile: 1, axis_x: 1, z: -5, reverse })
    const rows = [circle, turn]
    const original = engine.build(rows)!
    const volume = 2 * Math.PI ** 2 * major * minor ** 2
    near(original.analytic!.volume, volume)
    const recovered = readProject(engine.importStep(engine.step(original)))
    near(engine.build(recovered.features)!.analytic!.volume, volume)
    for (const axis of [0, 1, 2]) {
      const section = engine.section(rows, axis, 50)!
      near(section.volume, original.volume / 2)
      assert.equal(section.topology.shells, 1)
    }
    const cut = engine.build([half, circle, { ...turn, profile: 2, cut: true }])!
    near(cut.volume, halfVolume - original.volume / 2)
    const keep = engine.build([half, circle, { ...turn, profile: 2, intersect: true }])!
    near(keep.volume, original.volume / 2)
    near(engine.combine([half], rows, 'cut').volume, cut.volume)
    assert.equal(cut.topology.voids, 0)
    assert.equal(keep.topology.voids, 0)
  }
})

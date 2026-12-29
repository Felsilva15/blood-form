import { startQueries } from '../src/queries.ts'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { startEngine } from '../src/engine.ts'
import { feature, type Feature } from '../src/project.ts'

const engine = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const block = { name: 'Stock', width: 40, length: 30, depth: 20 }
const drum = { ...block, shape: 1 }
const op = (shell_kind: number, thickness = 2, open_face = 0) => ({
  name: 'Walls',
  shell_kind,
  thickness,
  open_face,
})
const build = (...rows: Partial<Feature>[]) => engine.build(rows.map(feature))!
function near(v: number, target: number) {
  assert.ok(Math.abs(v - target) < 1e-6, 'Expected ' + target + ' got ' + v)
}
test('all-face offset recomputes convex supports before a downstream bore', () => {
  const out = build(block, op(1))
  near(out.volume, 44 * 34 * 24)
  assert.deepEqual(out.box, { min: [-22, -17, -2], max: [22, 17, 22] })
  near(build({ ...block, angle: 32 }, op(1, -2)).volume, 36 * 26 * 16)
  near(build(block, op(1), { cut: true, width: 4, length: 3, through: true }).volume, (44 * 34 - 12) * 24)
  near(build(block, { ...op(1), hidden: true }).volume, 24000)
})
test('open shells leave a floor, selectable opening axis and one connected skin', () => {
  for (const face of [1, 2, 3, 4, 5, 6]) {
    const result = build(block, op(2, 2, face))
    const cavity = face <= 2 ? 36 * 26 * 18 : face <= 4 ? 38 * 26 * 16 : 36 * 28 * 16
    near(result.volume, 24000 - cavity)
    assert.equal(result.topology.shells, 1)
    assert.equal(result.topology.euler, 2)
    assert.ok(engine.stl(result).length > 84)
    assert.match(new TextDecoder().decode(engine.step(result)), /CLOSED_SHELL/)
  }
})
test('thickening one face leaves the other five bounding planes fixed', () => {
  near(build(block, op(3, 5, 3)).volume, 45 * 30 * 20)
  const bottom = build(block, op(3, 5, 2))
  near(bottom.box.min[2], -5)
  near(bottom.box.max[2], 20)
})
test('a sealed hollow has an oppositely wound void in STEP and a closed STL boundary', () => {
  const out = build(block, op(4))
  near(out.volume, 24000 - 36 * 26 * 16)
  assert.equal(out.topology.euler, 4)
  assert.equal(out.topology.voids, 1)
  assert.equal(out.topology.shells, 2)
  const step = new TextDecoder().decode(engine.step(out))
  assert.match(step, /BREP_WITH_VOIDS/)
  assert.equal(step.match(/=CLOSED_SHELL\(/g)?.length, 2)
  assert.ok(engine.stl(out).length > 84)
})
test('round offset, cup and face growth retain analytic cylindrical boundaries', () => {
  const cup = build(drum, op(2, 2, 1))
  near(cup.analytic!.volume, Math.PI * (400 * 20 - 324 * 18))
  near(build(drum, op(2, 2, 2)).analytic!.volume, cup.analytic!.volume)
  near(build(drum, op(1, 2)).analytic!.volume, Math.PI * 484 * 24)
  near(build(drum, op(3, 4, 2)).analytic!.volume, Math.PI * 400 * 24)
  assert.match(new TextDecoder().decode(engine.step(cup)), /CYLINDRICAL_SURFACE/)
})
test('offsetting a sphere changes its radius without moving its center', () => {
  const result = build({ ...drum, shape: 7, x: 12, z: -10 }, op(1, -5))
  near(result.analytic!.volume, 4500 * Math.PI)
  near(result.analytic!.centroid[0], 12)
  near(result.analytic!.centroid[2], 10)
})
test('thin walls, missing faces, incompatible flags and unsupported offsets fail before export', () => {
  for (const row of [
    op(2, 0, 1),
    op(2, 25, 1),
    op(2, 1, 7),
    op(4, 10),
    op(1, -10),
    op(3, -1, 2),
    { ...op(1), through: true, cut: true },
  ]) {
    assert.throws(() => build(block, row), /Walls/)
  }
  assert.throws(() => build(op(1)), /Walls/)
  assert.throws(() => build(drum, op(2, 2, 3)), /Walls/)
  assert.throws(() => build({ ...block, angle: 30 }, op(3, 2, 3)), /Walls/)
})

const elbow = {
  name: 'Bracket',
  shape: 4,
  width: 40,
  length: 30,
  depth: 12,
  path: [
    { x: 0, y: 0 },
    { x: 40, y: 0 },
    { x: 40, y: 10 },
    { x: 10, y: 10 },
    { x: 10, y: 30 },
    { x: 0, y: 30 },
  ],
}
test('a single concave prismatic rim supports offsets, axial openings and sealed hollows', () => {
  const tray = build(elbow, op(2, 2, 1))
  near(tray.volume, 7200 - (36 * 6 + 20 * 6) * 10)
  near(build({ ...elbow, angle: 16 }, op(1, 2)).volume, (44 * 14 + 20 * 14) * 16)
  const hollow = build(elbow, op(4, 2))
  near(hollow.volume, 7200 - (36 * 6 + 20 * 6) * 8)
  assert.equal(hollow.topology.voids, 1)
  assert.throws(() => build(elbow, op(2, 5, 1)), /Walls/)
  assert.match(new TextDecoder().decode(engine.step(tray)), /CLOSED_SHELL/)
  assert.ok(engine.stl(tray).length > 84)
})
test('angled taper and slot shells retain a single outward boundary', () => {
  const base = { sketch: true, width: 40, length: 30 }
  for (const model of [
    [base, { profile: 1, draft: 9, depth: 20 }],
    [{ shape: 2, width: 40, length: 20, depth: 20 }],
    [{ shape: 3, width: 40, sides: 6, depth: 20 }],
    [
      { ...base, shape: 0, radius: 4 },
      { profile: 1, depth: 20 },
    ],
  ]) {
    const result = build(...model, op(2, 2, 1))
    assert.equal(result.topology.euler, 2)
    assert.ok(result.volume > 1000 && result.volume < 12000)
    assert.ok(engine.stl(result).length > 84)
    assert.match(new TextDecoder().decode(engine.step(result)), /CLOSED_SHELL/)
  }
})
test('a one-band tube keeps both cylindrical walls during inward and outward offsets', () => {
  const tube = { shape: 8, width: 40, length: 14, depth: 15 }
  near(build(tube, op(1, 2)).analytic!.volume, Math.PI * (484 - 25) * 19)
  near(build(tube, op(1, -2)).analytic!.volume, Math.PI * (324 - 81) * 11)
  assert.throws(() => build(tube, op(1, 7)), /Walls/)
})

test('analytic frustum offsets measure perpendicular to the sloped wall', () => {
  const cone = { shape: 6, width: 36, length: 12, depth: 16 }
  // The slant is 20 mm for the 12 mm radial change over 16 mm height.
  // An outward 2 mm shift gives radii 22 mm at z=-2 and 7 mm at z=18.
  const out = build(cone, op(1, 2))
  near(out.analytic!.volume, (Math.PI * 20 * (484 + 154 + 49)) / 3)
  assert.match(new TextDecoder().decode(engine.step(out)), /CONICAL_SURFACE/)
  const extended = build(cone, op(3, 4, 1))
  near(extended.analytic!.volume, (Math.PI * 20 * (324 + 54 + 9)) / 3)
  assert.throws(() => build({ ...cone, length: 0 }, op(2, 1, 1)), /Walls/)
})

test('a narrow rotated cup keeps one continuous rim instead of crossing display chords', () => {
  const part = build({ shape: 1, width: 1000, angle: 1, depth: 100 }, op(2, 0.05, 1))
  assert.equal(part.topology.euler, 2)
  assert.equal(part.topology.shells, 1)
  near(part.volume, 64 * Math.sin(Math.PI / 64) * (500 ** 2 * 100 - 499.95 ** 2 * 99.95))
  assert.ok(engine.stl(part).length > 84)
})

test('hollow ball creates two exact spherical STEP boundaries on one solid', () => {
  const part = build({ shape: 7, width: 30 }, op(4, 3))
  near(part.analytic!.volume, 2196 * Math.PI)
  near(part.analytic!.area, 1476 * Math.PI)
  const step = new TextDecoder().decode(engine.step(part))
  assert.equal(step.match(/=SPHERICAL_SURFACE\(/g)?.length, 2)
  assert.equal(step.match(/=CLOSED_SHELL\(/g)?.length, 2)
  assert.match(step, /ORIENTED_CLOSED_SHELL\('',\*,#\d+,\.F\.\)/)
  assert.equal(part.topology.euler, 4)
  assert.equal(part.topology.voids, 1)
  assert.match(step, /BREP_WITH_VOIDS/)
  assert.ok(engine.stl(part).length > 84)
})

const queries = await startQueries(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const tube = { shape: 8, width: 40, length: 14, depth: 20 }
const frustum = { shape: 6, width: 36, length: 12, depth: 16 }
test('enclosed cylindrical and annular cavities have separate analytic STEP shells', () => {
  for (const [shape, volume, area, sides] of [
    [1, 2816, 2824, 4],
    [8, 3132, 3132, 8],
  ]) {
    const source = [{ ...tube, shape }, op(4)].map(feature)
    const part = engine.build(source)!
    near(part.analytic!.volume, volume * Math.PI)
    near(part.analytic!.area, area * Math.PI)
    near(part.analytic!.centroid[2], 10)
    assert.equal(part.topology.voids, 1)
    const step = new TextDecoder().decode(engine.step(part))
    assert.equal(step.match(/=CYLINDRICAL_SURFACE\(/g)?.length, sides / 2)
    assert.equal(step.match(/=CLOSED_SHELL\(/g)?.length, 2)
    assert.match(step, /ORIENTED_CLOSED_SHELL\('',\*,#\d+,.F.\)/)
    assert.match(step, /BREP_WITH_VOIDS/)
    const hit = queries.solidPoint(source, { x: 9.6, y: 12.8, z: 10 })
    assert.equal(hit.analytic, true)
    near(hit.signedDistance, 2)
    near(hit.closest.x, 10.8)
    near(hit.closest.y, 14.4)
    near(queries.solidPoint(source, { x: 0, y: 0, z: 10 }).signedDistance, shape === 1 ? 8 : 7)
  }
})

test('annular openings on either end preserve both lips, the floor and the bore', () => {
  for (const face of [1, 2]) {
    const source = [tube, op(2, 2, face)].map(feature)
    const part = engine.build(source)!
    near(part.analytic!.volume, 2646 * Math.PI)
    near(part.analytic!.area, 2754 * Math.PI)
    near(part.analytic!.centroid[2], 10 + ((face === 1 ? -1 : 1) * 4374) / 2646)
    const step = new TextDecoder().decode(engine.step(part))
    assert.equal(step.match(/=CLOSED_SHELL\(/g)?.length, 1)
    assert.equal(step.match(/=CYLINDRICAL_SURFACE\(/g)?.length, 4)
    assert.equal(step.match(/=PLANE\(/g)?.length, 4)
    const opening = face === 1 ? 20 : 0
    const hit = queries.solidPoint(source, { x: 13.5, y: 0, z: opening })
    assert.equal(hit.analytic, true)
    near(hit.signedDistance, 4.5)
    near(queries.solidPoint(source, { x: 8, y: 0, z: 10 }).signedDistance, -1)
    near(queries.solidPoint(source, { x: 13, y: 0, z: 20 - opening }).signedDistance, 0)
  }
})

test('analytic cavity STEP edges have two opposite uses across caps and side walls', () => {
  for (const cases of [
    [tube, op(2, 2, 1)],
    [tube, op(2, 2, 2)],
    [tube, op(4)],
    [drum, op(4)],
    [frustum, op(2, 2, 1)],
    [frustum, op(2, 2, 2)],
    [frustum, op(4)],
  ]) {
    const step = new TextDecoder().decode(engine.step(build(...cases)))
    const edges = new Map([...step.matchAll(/(#\d+)=EDGE_CURVE\(/g)].map((match) => [match[1], '']))
    for (const [, id, direction] of step.matchAll(/=ORIENTED_EDGE\('',\*,\*,(#\d+),\.([TF])\.\)/g)) {
      assert.ok(edges.has(id))
      edges.set(id, edges.get(id)! + direction)
    }
    assert.ok(edges.size >= 12)
    for (const uses of edges.values()) assert.match(uses, /^(TF|FT)$/)
  }
})

test('round offsets and sealed shells survive transforms and abandon exact data after a non-round cut', () => {
  const grown = [drum, op(1)].map(feature)
  const hit = queries.solidPoint(grown, { x: 15, y: 20, z: 10 })
  assert.equal(hit.analytic, true)
  near(hit.signedDistance, 3)
  const body = build(drum, op(4), { transform: 3, factor: 2 })
  near(body.analytic!.volume, 2816 * Math.PI * 8)
  near(body.analytic!.area, 2824 * Math.PI * 4)
  near(body.analytic!.centroid[2], 20)
  assert.match(new TextDecoder().decode(engine.step(body)), /BREP_WITH_VOIDS/)
  const withCut = build(drum, op(4), { cut: true, width: 4, length: 5, through: true })
  assert.equal(withCut.analytic, null)
  assert.match(new TextDecoder().decode(engine.step(withCut)), /CLOSED_SHELL/)
})

const globe = { shape: 7, width: 30, x: 2, y: -3, z: -14 }
test('scaled and mirrored hollow sphere returns exact air, wall and exterior distances', () => {
  const source = [
    globe,
    op(4, 3),
    { transform: 3, factor: 2 },
    { transform: 1, angle: 90, x: -2, y: 1, z: 3 },
    { transform: 2, dir_x: 1, dir_z: 0 },
  ].map(feature)
  const body = engine.build(source)!
  near(body.analytic!.volume, 17568 * Math.PI)
  near(body.analytic!.area, 5904 * Math.PI)
  body.analytic!.centroid.forEach((v, i) => near(v, [-4, 5, 5][i]))
  const hits = queries.solidPoints(source, [
    { x: -4, y: 5, z: 5 },
    { x: 8, y: 21, z: 5 },
    { x: -4, y: 5, z: 29 },
    { x: -4, y: 5, z: 31 },
    { x: -4, y: 5, z: 34 },
    { x: -4, y: 5, z: 35 },
    { x: -4, y: 5, z: 38 },
  ])
  hits.forEach((h, i) => {
    assert.equal(h.analytic, true)
    near(h.signedDistance, [24, 4, 0, -2, -1, 0, 3][i])
  })
  near(hits[1].closest.x, 10.4)
  near(hits[1].closest.y, 24.2)
  near(hits[1].closest.z, 5)
  const step = new TextDecoder().decode(engine.step(body))
  const radii = [...step.matchAll(/=SPHERICAL_SURFACE\('',#\d+,([\d.+Ee-]+)\)/g)].map((m) => Number(m[1]))
  assert.deepEqual(radii, [30, 24])
})

test('a spherical void cannot collapse, open a plane or be hollowed twice', () => {
  for (const invalid of [op(4, 15), op(4, 16), op(2, 1, 1), op(3, 2, 6), op(4, -1)])
    assert.throws(() => build(globe, invalid), /Walls/)
  assert.throws(() => build(globe, op(4, 3), op(4, 1)), /Walls/)
  near(build(globe, { ...op(4, 3), hidden: true }).analytic!.volume, 4500 * Math.PI)
})

test('frustum shells have tilted interior generators, true area and a shifted centroid', () => {
  // r(z)=18-3z/4 and the bore follows r(z)-5/2. The radius squared
  // and its first moment integrate exactly with three Simpson samples.
  for (const [face, volume, area, centroid] of [
    [1, 2591 / 2, 1330, 24083 / 5182],
    [2, 1793 / 2, 1967 / 2, 24573 / 3586],
    [0, 1332, 1346, 547 / 111],
  ]) {
    const rows = [frustum, op(face === 0 ? 4 : 2, 2, face)].map(feature)
    const result = engine.build(rows)!
    near(result.analytic!.volume, volume * Math.PI)
    near(result.analytic!.area, area * Math.PI)
    near(result.analytic!.centroid[2], centroid)
    const step = new TextDecoder().decode(engine.step(result))
    assert.equal(step.match(/=CONICAL_SURFACE\(/g)?.length, 2)
    assert.equal(step.match(/=CLOSED_SHELL\(/g)?.length, face === 0 ? 2 : 1)
    assert.equal(step.includes('=BREP_WITH_VOIDS('), face === 0)
    assert.equal(step.match(/=PLANE\(/g)?.length, face === 0 ? 4 : 3)
    const [inside, wall, air, top] = queries.solidPoints(rows, [
      { x: 8.25, y: 0, z: 8 },
      { x: 10.75, y: 0, z: 8 },
      { x: 13.25, y: 0, z: 8 },
      { x: 0, y: 0, z: 16 },
    ])
    assert.equal(inside.analytic, true)
    near(inside.signedDistance, 1)
    near(inside.closest.x, 9.05)
    near(inside.closest.z, 8.6)
    near(wall.signedDistance, -1)
    near(air.signedDistance, 1)
    near(top.signedDistance, face === 1 ? 3.5 : 0)
    assert.ok(engine.stl(result).length > 84)
  }
})

test('a flared cup reverses the taper and keeps its transformed analytic axis', () => {
  const shape = { ...frustum, width: 12, length: 36 }
  const result = build(shape, op(2, 2, 2), { transform: 3, factor: 2 })
  near(result.analytic!.volume, 2591 * 4 * Math.PI)
  near(result.analytic!.area, 1330 * 4 * Math.PI)
  near(result.analytic!.centroid[2], 2 * (16 - 24083 / 5182))
  assert.match(new TextDecoder().decode(engine.step(result)), /CONICAL_SURFACE/)
})

test('refuse a collapsed frustum rim and keep a pointed cavity on the faceted path', () => {
  assert.throws(() => build(frustum, op(2, 5, 1)), /Walls/)
  assert.throws(() => build(frustum, op(4, 8)), /Walls/)
  const pointed = build({ ...frustum, length: 0 }, op(4, 2))
  assert.equal(pointed.analytic, null)
  assert.match(new TextDecoder().decode(engine.step(pointed)), /BREP_WITH_VOIDS/)
})

test('a draft on the Front plane opens at the true axial end and accepts the same sloped-wall probe', () => {
  const shape = { shape: 1, sketch: true, width: 36, support: 1 }
  const draft = { profile: 1, draft: (Math.atan(0.75) * 180) / Math.PI, depth: 16 }
  const rows = [shape, draft, op(2, 2, 6)].map(feature)
  const result = engine.build(rows)!
  near(result.analytic!.volume, (2591 / 2) * Math.PI)
  near(result.analytic!.centroid[1], -24083 / 5182)
  const hit = queries.solidPoint(rows, { x: 8.25, y: -8, z: 0 })
  near(hit.signedDistance, 1)
  near(hit.closest.x, 9.05)
  near(hit.closest.y, -8.6)
  assert.match(new TextDecoder().decode(engine.step(result)), /CONICAL_SURFACE/)
  assert.throws(() => build(shape, draft, op(2, 2, 1)), /Walls/)
})

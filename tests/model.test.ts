import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature, swapFeatures, finishRefs } from '../src/project.ts'
import { extrusion, housing, planeProject } from './fixtures.ts'

const engine = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const base = feature({ width: 60, length: 30, depth: 10 })
const hole = feature({ shape: 1, width: 6, reference: 1, cut: true, through: true })
const near = (a: number, b: number, tolerance = 1e-7) =>
  assert.ok(Math.abs(a - b) < tolerance, `${a} differs from ${b}`)

test('Boolean operations follow reference planes after edits', () => {
  const boss = feature({ width: 20, length: 10, depth: 5, reference: 1 })
  const doc = [base, boss, hole]
  for (const h of [10, 7, 28]) {
    doc[0] = feature({ ...base, depth: h })
    const p = engine.build(doc)!
    assert.equal(p.box.max[2], h + 5)
    assert.deepEqual(p.planes.slice(0, 3), [0, h, h + 5])
    // The inscribed 128-gon has 128 isosceles triangles.
    const bore = 64 * 9 * Math.sin(Math.PI / 64)
    near(p.volume, 60 * 30 * h + 1000 - bore * (h + 5))
    assert.equal(p.inactive.size, 0)
  }
})

test('invalid input rolls back without poisoning subsequent rebuilds', () => {
  assert.throws(() => engine.build([feature({ depth: 0 })]), /0.01 mm/)
  assert.throws(() => engine.build([feature({ nx: 2.5 })]), /integers/)
  assert.throws(() => engine.build([feature({ reference: 2 })]), /earlier/)
  assert.throws(() => engine.build([base, feature({ ...hole, width: 1000 })]), /entire/)
  const outside = feature({ ...hole, x: 500 })
  assert.ok(engine.build([base, outside])!.inactive.has(1))
  near(engine.build([base])!.volume, 18000)
  assert.equal(engine.build([]), null)
})

test('rotated polygon and slot cuts, rectangular and circular patterns', () => {
  const slot = feature({ shape: 2, width: 18, length: 4, angle: 90, cut: true, through: true, nx: 2, dx: 32 })
  const slots = engine.build([base, slot])!
  near(slots.volume, 18000 - 20 * (14 * 4 + 64 * 4 * Math.sin(Math.PI / 64)))
  const hex = feature({ shape: 3, sides: 6, width: 4, reference: 1, depth: 2, polar: true, nx: 6, dx: 10 })
  near(engine.build([base, hex])!.volume, 18000 + 6 * 2 * 6 * Math.sqrt(3))
})

test('portable project is lossless and rejects malformed references and values', () => {
  const doc = housing()
  assert.deepEqual(readProject(JSON.stringify(doc)), doc)
  assert.throws(() => readProject('{"version":1}'))
  const bad = structuredClone(doc)
  bad.features[0].width = Infinity
  assert.throws(() => readProject(JSON.stringify(bad)))
  removeFeature(doc, 1)
  assert.equal(doc.features[1].reference, 1)
  assert.equal(doc.features[2].reference, 2)
  assert.ok(engine.build(doc.features))
})

test('housing STL has paired, oppositely oriented edges and positive signed volume', () => {
  const p = engine.build(housing().features)!
  assert.deepEqual(p.box, { min: [-60, -40, 0], max: [60, 40, 35] })
  assert.equal(p.inactive.size, 0)
  checkStl(p)
})

function checkStl(p: NonNullable<ReturnType<typeof engine.build>>) {
  const bytes = engine.stl(p)
  const data = new DataView(bytes.buffer)
  const count = data.getUint32(80, true)
  assert.equal(bytes.length, 84 + count * 50)
  const edges = new Map<string, number>()
  const floats = (offset: number) => [0, 4, 8].map((n) => data.getFloat32(offset + n, true))
  let volume = 0
  for (let i = 0; i < count; i++) {
    const off = 84 + i * 50
    near(Math.hypot(...floats(off)), 1, 0.000001)
    const tri = [floats(off + 12), floats(off + 24), floats(off + 36)]
    const [a, b, c] = tri
    volume +=
      a[0] * (b[1] * c[2] - b[2] * c[1]) +
      a[1] * (b[2] * c[0] - b[0] * c[2]) +
      a[2] * (b[0] * c[1] - b[1] * c[0])
    tri.forEach((point, k) => {
      const edge = point.join(',') + '|' + tri[(k + 1) % 3].join(',')
      edges.set(edge, (edges.get(edge) ?? 0) + 1)
    })
  }
  near(volume / 6, p.volume, 0.005)
  for (const [edge, n] of edges) {
    assert.equal(n, 1)
    assert.equal(edges.get(edge.split('|').reverse().join('|')), 1)
  }
}

test('DXF encodes nominal pre-chamfer dimensions and closes profiles', () => {
  const { features } = housing()
  const dxf = (i: number) => new TextDecoder().decode(engine.dxf(features[i]))
  assert.match(dxf(0), /AcDbPolyline\n90\n8\n70\n1/)
  assert.equal(dxf(7).split('AcDbCircle').length, 5)
  assert.match(dxf(7), /40\n8\.0\n/)
})

test('a through hole passes its sketch plane to later features, omitting the tool overtravel', () => {
  const p = engine.build([base, hole, feature({ shape: 1, width: 15, x: 18, reference: 2, depth: 2 })])!
  assert.deepEqual(p.planes, [0, 10, 10, 12])
  assert.equal(p.box.max[2], 12)
})
test('a sketch has no volume, drives an editable extrusion, and cannot depend on later geometry', () => {
  const s = feature({ sketch: true, width: 64, length: 42, x: 6, y: 2 })
  const e = feature({ profile: 1, depth: 25.4 })
  assert.equal(engine.build([s]), null)
  const p = engine.build([s, e])!
  near(p.volume, 64 * 42 * 25.4)
  assert.deepEqual(p.box.min, [-26, -19, 0])
  const q = engine.build([
    { ...s, width: 40 },
    { ...e, depth: 50.8, reverse: true },
  ])!
  near(q.volume, 40 * 42 * 50.8)
  near(q.box.min[2], -50.8)
  assert.throws(() => engine.build([e, s]), /sketch/)
  assert.equal(engine.build([{ ...s, hidden: true }, e]), null)
})
test('assembly instances stay distinct and follow source edits', () => {
  const items = [
    { x: 0, y: 0, z: 0, angle: 0 },
    { x: 80, y: 10, z: 2, angle: 90 },
  ]
  const p = engine.build([base], items)!
  near(p.volume, 36000)
  near(p.box.max[0], 95)
  assert.deepEqual(new Set(p.mesh.source), new Set([0, 1]))
  near(engine.build([{ ...base, depth: 20 }], items)!.box.max[2], 22)
  assert.equal(engine.build([base], []), null)
})
test('picking, authored profile and inch dimensions round trip through Blood', () => {
  const rect = engine.draw(0, [
    { x: 30, y: 40 },
    { x: -10, y: -20 },
  ])
  assert.deepEqual([rect.width, rect.length, rect.x, rect.y], [40, 60, 10, 10])
  assert.equal(engine.outline(feature(rect), 0).length, 12)
  near(engine.units(2, true), 50.8)
  near(engine.units(50.8, false), 2)
  assert.throws(() =>
    engine.draw(1, [
      { x: 0, y: 0 },
      { x: 0, y: 0 },
    ]),
  )
})
test('round solids have closed facets, analytic volumes and reject inverted bores', () => {
  const cone = feature({ shape: 6, width: 40, length: 0, depth: 30 })
  const sphere = feature({ shape: 7, width: 40 })
  const tube = feature({ shape: 8, width: 40, length: 30, depth: 30 })
  const pi128 = 64 * Math.sin(Math.PI / 64)
  for (const [f, expected] of [
    [cone, 4000 * pi128],
    [{ ...cone, length: 20 }, 7000 * pi128],
    [tube, 5250 * pi128],
    [sphere, (4 * Math.PI * 8000) / 3],
  ] as const) {
    const p = engine.build([f])!
    near(p.volume, expected, f.shape === 7 ? expected * 0.005 : 0.0001)
    near(p.box.max[2], f.shape === 7 ? 40 : 30)
    const edges = new Set<string>()
    const t = p.mesh.triVerts
    for (let j = 0; j < t.length; j++) {
      const a = t[j],
        b = t[j - (j % 3) + ((j + 1) % 3)]
      const edge = a + ',' + b
      assert(!edges.has(edge))
      edges.add(edge)
    }
    for (const edge of edges) assert(edges.has(edge.split(',').reverse().join(',')))
  }
  assert.throws(() => engine.build([{ ...tube, length: 45 }]), /inner diameter/i)
})
test('signed tetrahedral moments account for through cuts and translated instances', () => {
  const doc = [base, feature({ ...hole, x: 12 })]
  const p = engine.build(doc)!
  near(p.centroid[0], (-12 * (18000 - p.volume)) / p.volume)
  near(p.centroid[1], 0)
  near(p.centroid[2], 5)
  near(engine.mass(p.volume, 2.7), p.volume * 0.0027)
  near(engine.build([base], [{ x: 12, y: 3, z: 2, angle: 45 }])!.centroid[2], 7)
})
test('section planes crop the displayed mesh only and keep a bore open', () => {
  const source = [base, hole]
  const p = engine.build(source)!
  for (const axis of [0, 1, 2]) {
    const q = engine.section(source, axis, 50)!
    near(q.volume, p.volume / 2, 1e-5)
    near(q.box.max[axis], axis === 2 ? 5 : 0)
  }
  near(engine.build(source)!.volume, p.volume)
  assert.throws(() => engine.section(source, 0, 0))
})

function closedMesh(p: NonNullable<ReturnType<typeof engine.build>>) {
  const indices = p.mesh.triVerts
  const pairs = new Set<string>()
  for (let i = 0; i < indices.length; i++) {
    const a = indices[i],
      b = indices[i - (i % 3) + ((i + 1) % 3)]
    assert.notEqual(a, b)
    assert(!pairs.has(a + ',' + b), 'repeated half edge')
    pairs.add(a + ',' + b)
  }
  for (const key of pairs) assert(pairs.has(key.split(',').reverse().join(',')), 'unpaired edge ' + key)
}
test('one chamfer follows the chosen edge of a linked extrusion', () => {
  const s = feature({ sketch: true, width: 80, length: 40 })
  const e = feature({ profile: 1, depth: 50.8 })
  const c = feature({ dress: 2, reference: 2, edge: 1, bevel: 3 })
  const result = engine.build([s, e, c])!
  near(result.volume, 80 * 40 * 50.8 - (80 * 3 * 3) / 2)
  assert(result.mesh.source.includes(2))
  const edges = engine.build([s, e])!.edges
  assert.equal(edges.length, 12)
  assert.deepEqual(edges.find((e) => e.code === 1)!.segments, [-40, 20, 50.8, 40, 20, 50.8])
  assert.equal(result.edges.filter((edge) => edge.owner === 1).length, 11)
  assert(!result.edges.some((line) => line.code === 1))
  closedMesh(result)
  const wider = engine.build([{ ...s, width: 90, angle: 27 }, e, c])!
  near(wider.volume, 90 * 40 * 50.8 - (90 * 3 * 3) / 2)
  near(engine.build([s, e, { ...c, hidden: true }])!.volume, 80 * 40 * 50.8)
  assert.throws(() => engine.build([s, e, { ...c, bevel: 51 }]), /smaller/)
  assert.throws(() => engine.build([s, e, c, c]), /edge/i)
})
test('individual top, bottom and vertical edge rounds remove a quarter-circle corner', () => {
  for (const [edge, span] of [
    [1, 60],
    [102, 30],
    [201, 10],
  ]) {
    const f = feature({ dress: 1, edge, reference: 1, radius: 2 })
    const p = engine.build([base, f])!
    near(p.volume, 18000 - span * 4 * (1 - Math.PI / 4), span * 0.002)
    closedMesh(p)
    assert.equal(p.edges.filter((edge) => edge.owner === 0).length, 11)
    assert(p.mesh.source.filter((v) => v === 1).length > 30)
    assert.throws(() => engine.build([base, { ...f, radius: 0 }]), /positive|0.01/)
  }
})
test('adjacent fillet and chamfer keep a closed boundary and update assembly', () => {
  const f = feature({ dress: 1, reference: 1, edge: 201, radius: 3 })
  const c = feature({ dress: 2, reference: 1, edge: 1, bevel: 1 })
  const p = engine.build([base, f, c])!
  closedMesh(p)
  assert.equal(p.edges.filter((edge) => edge.owner === 0).length, 10)
  assert(p.volume < engine.build([base, f])!.volume)
  near(engine.build([base, f, c], [{ x: 4, y: 1, z: 0, angle: 35 }])!.volume, p.volume)
  assert.throws(() => engine.build([base, { ...f, edge: 98 }]), /edge/i)
})
test('round rim selection affects just the selected end of a cylinder', () => {
  const cylinder = feature({ shape: 1, width: 40, depth: 15 })
  const c = feature({ dress: 2, reference: 1, edge: 301, bevel: 2 })
  const p = engine.build([cylinder, c])!
  const pi128 = 64 * Math.sin(Math.PI / 64)
  near(p.volume, pi128 * (400 * 13 + (2 * (400 + 360 + 324)) / 3))
  closedMesh(p)
  assert.equal(p.edges.filter((edge) => edge.owner === 0).length, 1)
  const q = engine.build([cylinder, { ...c, dress: 1, radius: 2, bevel: 0 }])!
  assert(q.volume > p.volume && q.volume < pi128 * 400 * 15)
  closedMesh(q)
})
test('a rim feature may replace just the upper profile bevel while preserving the lower bevel', () => {
  const cylinder = feature({ shape: 1, width: 40, depth: 15, bevel: 1 })
  const c = feature({ dress: 2, reference: 1, edge: 301, bevel: 2 })
  const p = engine.build([cylinder, c])!
  const pi128 = 64 * Math.sin(Math.PI / 64)
  near(p.volume, pi128 * (400 * 12 + (400 + 380 + 361) / 3 + (2 * (400 + 360 + 324)) / 3))
  closedMesh(p)
  assert.deepEqual(
    p.edges.filter((edge) => edge.owner === 0).map((e) => e.code),
    [302],
  )
  const { edges } = engine.build(housing().features)!
  assert(edges.some((e) => e.owner === 0 && e.code === 301))
  assert(edges.some((e) => e.owner === 2 && e.code === 301))
})

test('edge finishes reload and export a closed STL of the same volume as the assembly', () => {
  const source = extrusion()
  source.features.push(
    feature({ name: 'Fillet 1', dress: 1, edge: 3, reference: 2, radius: 6 }),
    feature({ name: 'Chamfer 1', dress: 2, edge: 204, reference: 2, bevel: 4 }),
  )
  const doc = readProject(JSON.stringify(source))
  const p = engine.build(doc.features)!
  assert.equal(p.edges.filter((edge) => edge.owner === 1).length, 10)
  checkStl(p)
  near(engine.build(doc.features, doc.instances)!.volume, p.volume)
  assert.throws(() => removeFeature(doc, 1), /fillets/)
  removeFeature(doc, 2)
  assert.equal(doc.features[2].reference, 2)
  near(engine.build(doc.features)!.volume, 80 * 40 * 50.8 - (50.8 * 4 * 4) / 2)
})
test('a changed source cannot silently retarget a fillet to a different type of edge', () => {
  const s = feature({ sketch: true, width: 80, length: 40 })
  const e = feature({ profile: 1, depth: 50.8 })
  const f = feature({ dress: 1, reference: 2, edge: 3, radius: 6 })
  assert.throws(() => engine.build([{ ...s, radius: 8 }, e, f]), /edge/)
  assert.throws(() => engine.build([s, { ...e, nx: 2 }, f]), /edge/)
  assert.throws(() => engine.build([s, { ...e, depth: 5 }, f]), /smaller/)
})
test('selectable polygon corners and slot rims have stable references after rotation', () => {
  const hex = feature({ shape: 3, sides: 6, angle: 21, width: 30, depth: 6 })
  const corner = feature({ dress: 2, edge: 202, reference: 1, bevel: 2 })
  const p = engine.build([hex, corner])!
  assert.equal(p.edges.filter((edge) => edge.owner === 0).length, 17)
  near(engine.build([hex])!.volume - p.volume, (6 * 2 * 2 * Math.sin((Math.PI * 2) / 3)) / 2)
  closedMesh(p)
  const slot = feature({ shape: 2, width: 48, length: 16, depth: 10, angle: 12 })
  const onRim = feature({ dress: 1, edge: 302, reference: 1, radius: 3 })
  const q = engine.build([slot, onRim])!
  closedMesh(q)
  assert.deepEqual(
    q.edges.filter((edge) => edge.owner === 0).map((e) => e.code),
    [301],
  )
  assert.throws(() => engine.build([slot, onRim, { ...onRim, edge: 301, radius: 7 }]), /smaller/)
})

test('missing rotation axis is a repairable datum diagnostic, not a lost solid', () => {
  const plane = feature({ name: 'Plane 1', datum: 2, reference: 1, angle: 0 })
  const p = engine.build([base, plane])!
  near(p.volume, 18000)
  assert.equal(p.frames.get(1)?.error, 24)
  assert(p.inactive.has(1))
  const fixed = engine.build([base, { ...plane, edge: 3, angle: 90 }])!
  const frame = fixed.frames.get(1)!
  assert.equal(frame.error, 0)
  near(frame.origin[1], -15)
  near(frame.origin[2], 10)
  near(frame.normal[2], 0)
  near(Math.abs(frame.normal[1]), 1)
  const resized = engine.build([
    { ...base, depth: 30, length: 50 },
    { ...plane, edge: 3, angle: 30 },
  ])!
  near(resized.frames.get(1)!.origin[1], -25)
  near(resized.frames.get(1)!.origin[2], 30)
  near(resized.frames.get(1)!.normal[2], Math.cos(Math.PI / 6))
  assert.equal(engine.build([base, { ...plane, edge: 203 }])!.frames.get(1)!.error, 24)
})
test('datum and orthogonal sketch supports drive extrusion geometry, including flipped normals', () => {
  const plane = feature({ datum: 1, z: 12 })
  const s = feature({ sketch: true, reference: 1, width: 12, length: 6 })
  const e = feature({ profile: 2, depth: 8 })
  const p = engine.build([plane, s, e])!
  assert.deepEqual(p.box, { min: [-6, -3, 12], max: [6, 3, 20] })
  near(engine.build([{ ...plane, reverse: true }, s, e])!.box.min[2], 4)
  const front = engine.build([
    { ...s, reference: 0, support: 1 },
    { ...e, profile: 1 },
  ])!
  assert.deepEqual(front.box, { min: [-6, -8, -3], max: [6, 0, 3] })
  const right = engine.build([
    { ...s, reference: 0, support: 2 },
    { ...e, profile: 1 },
  ])!
  assert.deepEqual(right.box, { min: [0, -6, -3], max: [8, 6, 3] })
  checkStl(front)
  assert.equal(engine.build([plane]), null)
  assert.equal(engine.frames.get(0)?.origin[2], 12)
})
test('symmetric depth, starting offset and second end follow a sketch', () => {
  const s = feature({ sketch: true, width: 10, length: 15 })
  const e = feature({ profile: 1, depth: 8, z: 2, symmetric: true })
  const p = engine.build([s, e])!
  near(p.box.min[2], -2)
  near(p.box.max[2], 6)
  near(p.volume, 1200)
  const q = engine.build([s, { ...e, symmetric: false, second: 3, reverse: true }])!
  near(q.box.min[2], -6)
  near(q.box.max[2], 5)
  near(q.volume, 1650)
  assert.throws(() => engine.build([s, { ...e, second: 2 }]), /symmetric/i)
  assert.throws(() => engine.build([s, { ...e, symmetric: false, second: -1 }]), /second/i)
})
test('signed draft follows extrusion direction and rejects collapsed or incompatible profiles', () => {
  const sketch = feature({ sketch: true, width: 20, length: 20 })
  const e = feature({ profile: 1, depth: 5, draft: 45 })
  const p = engine.build([sketch, e])!
  near(p.volume, (5 * (400 + 200 + 100)) / 3)
  checkStl(p)
  const q = engine.build([sketch, { ...e, draft: -45, reverse: true }])!
  near(q.volume, (5 * (400 + 600 + 900)) / 3)
  near(q.box.max[0], 15)
  near(q.box.min[2], -5)
  assert.throws(() => engine.build([sketch, { ...e, depth: 10 }]), /draft/i)
  assert.throws(() => engine.build([sketch, { ...e, second: 2 }]), /draft/i)
  assert.throws(() => engine.build([sketch, { ...e, draft: 90 }]), /draft/i)
})
test('construction plane, linked assembly and repaired plane survive a native project round trip', () => {
  const file = readProject(JSON.stringify(planeProject()))
  const p = engine.build(file.features)!
  near(p.box.max[0], 27)
  near(p.box.min[1], -18)
  near(p.box.max[2], 50.8)
  near(p.volume, 54 * 36 * 50.8)
  assert.equal(p.frames.get(2)!.error, 24)
  const top = p.edges.find((edge) => edge.code === 3)!
  near(engine.units(engine.edgeLength(top.segments), false), 54 / 25.4)
  const fixed = readProject(JSON.stringify(planeProject(true)))
  const q = engine.build(fixed.features, fixed.instances)!
  assert.equal(q.frames.get(2)!.error, 0)
  near(q.volume, p.volume)
  checkStl(q)
  const boss = feature({ sketch: true, reference: 3, width: 10, length: 8, y: 13 })
  const ext = feature({ profile: 4, depth: 4 })
  const full = engine.build([...fixed.features, boss, ext])!
  near(full.volume, p.volume + 320)
  closedMesh(full)
  checkStl(full)
  near(full.frames.get(4)!.normal[2], Math.cos((35 * Math.PI) / 180))
  assert.throws(() => removeFeature(fixed, 1), /planes/)
})

test('suppression omits an occurrence from mass and STL while preserving original owner IDs', () => {
  const a = { x: 0, y: 0, z: 0, angle: 0, suppressed: true }
  const b = { ...a, x: 80, suppressed: false }
  const active = engine.build([base], [a, b])!
  near(active.volume, 18000)
  near(active.box.min[0], 50)
  near(active.centroid[0], 80)
  assert.ok(active.mesh.source.every((owner) => owner === 1))
  checkStl(active)
  assert.equal(engine.build([base], [a]), null)
  near(engine.build([base], [{ ...a, suppressed: false }, b])!.volume, 36000)
})

test('fastened origins compose locally and can be reattached without a jump', () => {
  const root = { x: 100, y: 20, z: 3, angle: 90 }
  const child = { x: 70, y: 0, z: 10, angle: 0, parent: 1 }
  const chain = [root, child, { ...child, parent: 2 }]
  const set = engine.build([base], chain)!
  near(set.centroid[0], 100)
  near(set.centroid[1], 90)
  near(set.centroid[2], 18)
  near(set.box.max[1], 190)
  checkStl(set)
  const local = engine.rebase(chain, 2, 0)
  near(local.x, 100)
  near(local.y, 160)
  near(local.z, 23)
  near(local.angle, 90)
  const relative = engine.rebase([...chain.slice(0, 2), local], 2, 1)
  near(relative.x, 140)
  near(relative.y, 0)
  near(relative.z, 20)
  near(relative.angle, 0)
  assert.throws(() => engine.build([base], [root, { ...child, parent: 2 }]), /earlier instance/)
  assert.throws(() => engine.build([base], [root, { ...child, fixed: true }]), /earlier instance/)
  assert.throws(() => engine.rebase(chain, 1, 3), /earlier instance/)
})

test('center rectangle and persistent equal side lengths drive the linked extrusion', () => {
  const rect = engine.draw(9, [
    { x: 5, y: 3 },
    { x: 7, y: -5 },
  ])
  assert.deepEqual([rect.x, rect.y, rect.width, rect.length, rect.shape], [5, 3, 4, 16, 0])
  const square = feature({ ...rect, sketch: true, equal: true })
  const tool = feature({ profile: 1, depth: 6 })
  const built = engine.build([square, tool])!
  near(built.volume, 96)
  near(built.box.max[1], 5)
  const wider = engine.build([{ ...square, width: 8 }, tool])!
  near(wider.volume, 384)
  checkStl(wider)
  assert.throws(() => engine.build([{ ...square, shape: 1 }]), /rectangle/)
  assert.throws(
    () =>
      engine.draw(9, [
        { x: 0, y: 0 },
        { x: 0, y: 4 },
      ]),
    /distinct/,
  )
})

test('grouped finishes cut every referenced edge with a single shared dimension', () => {
  const c = feature({ dress: 2, reference: 1, edge: 1, extra_edges: [{ reference: 1, edge: 3 }], bevel: 3 })
  const p = engine.build([base, c])!
  near(p.volume, 18000 - (2 * 60 * 3 * 3) / 2)
  assert.equal(p.edges.filter((edge) => edge.owner === 0).length, 10)
  closedMesh(p)
  const f = feature({ ...c, dress: 1, bevel: 0, radius: 2 })
  const q = engine.build([base, f])!
  near(q.volume, 18000 - 2 * 60 * 4 * (1 - Math.PI / 4), 0.25)
  closedMesh(q)
  near(engine.build([base, { ...c, hidden: true }])!.volume, 18000)
  near(engine.build([base, c], [{ x: 0, y: 0, z: 0, angle: 0 }])!.volume, p.volume)
  for (const edge of [1, 3])
    assert.throws(
      () => engine.build([base, c, feature({ dress: 2, reference: 1, edge, bevel: 1 })]),
      /already uses/,
    )
  assert.throws(
    () => engine.build([base, { ...c, extra_edges: [{ reference: 1, edge: 1 }] }]),
    /already uses/,
  )
  assert.throws(() => engine.build([base, { ...c, extra_edges: [{ reference: 2, edge: 1 }] }]), /edge/)
  assert.throws(() => engine.build([base, { ...c, extra_edges: [{ reference: 1, edge: 301 }] }]), /edge/)
  assert.throws(() => engine.build([base, { ...c, bevel: 11 }]), /smaller/)
})

test('adjacent edges and both circular rims rebuild as one feature', () => {
  for (const dress of [1, 2]) {
    const f = feature({
      dress,
      reference: 1,
      edge: 1,
      radius: 2,
      bevel: 2,
      extra_edges: [2, 3, 4].map((edge) => ({ reference: 1, edge })),
    })
    const p = engine.build([base, f])!
    closedMesh(p)
    assert.equal(p.edges.filter((edge) => edge.owner === 0).length, 8)
    const single = [1, 2, 3, 4].map((edge) => feature({ dress, reference: 1, edge, radius: 2, bevel: 2 }))
    near(p.volume, engine.build([base, ...single])!.volume)
    const cylinder = feature({ shape: 1, width: 24, depth: 10 })
    const ends = feature({
      dress,
      reference: 1,
      edge: 301,
      extra_edges: [{ reference: 1, edge: 302 }],
      radius: 2,
      bevel: 2,
    })
    const q = engine.build([cylinder, ends])!
    closedMesh(q)
    assert.equal(q.edges.filter((edge) => edge.owner === 0).length, 0)
    assert.throws(() => engine.build([cylinder, { ...ends, radius: 5, bevel: 5 }]), /smaller/)
  }
})

test('one finish holds references to multiple sources through reload, reorder and removal', () => {
  const spacer = feature({ name: 'Unused sketch', sketch: true })
  const boss = feature({ name: 'Boss', reference: 2, width: 20, length: 10, depth: 6 })
  const bevel = feature({
    name: 'Group',
    dress: 2,
    bevel: 1,
    reference: 2,
    edge: 1,
    extra_edges: [{ reference: 3, edge: 1 }],
  })
  const text = JSON.stringify({ ...empty(), features: [spacer, base, boss, bevel] })
  const doc = readProject(text)
  const volume = 18000 + 1200 - (60 + 20) / 2
  const part = engine.build(doc.features)!
  near(part.volume, volume)
  closedMesh(part)
  assert.throws(() => removeFeature(doc, 2), /fillets/)
  swapFeatures(doc.features, 0, 1)
  near(engine.build(doc.features)!.volume, volume)
  removeFeature(doc, 1)
  assert.deepEqual(finishRefs(doc.features[2]), [
    { reference: 1, edge: 1 },
    { reference: 2, edge: 1 },
  ])
  near(engine.build(doc.features)!.volume, volume)
  swapFeatures(doc.features, 1, 2)
  assert.throws(() => engine.build(doc.features), /edge/)
  for (const ref of [
    null,
    { reference: 3, edge: 1.5 },
    { reference: -1, edge: 1 },
    { reference: 3, edge: 303 },
  ]) {
    const invalid = JSON.parse(text)
    invalid.features[3].extra_edges = [ref]
    assert.throws(() => readProject(JSON.stringify(invalid)), /valid/)
  }
})

test('finishing all twelve box edges preserves a closed mesh regardless of pick order', () => {
  const picked = engine.build([base])!.edges.map(({ code }) => ({ reference: 1, edge: code }))
  assert.equal(picked.length, 12)
  for (const dress of [1, 2]) {
    const build = (refs: typeof picked) => {
      const [first, ...extra_edges] = refs
      return engine.build([base, feature({ dress, ...first, extra_edges, radius: 2, bevel: 2 })])!
    }
    const p = build(picked)
    const reversed = build(picked.toReversed())
    closedMesh(p)
    closedMesh(reversed)
    assert.equal(p.edges.filter((edge) => edge.owner === 0).length, 0)
    near(p.volume, reversed.volume)
    const mesh = engine.stl(p)
    assert.equal(new DataView(mesh.buffer, mesh.byteOffset).getUint32(80, true), p.mesh.triVerts.length / 3)
  }
})

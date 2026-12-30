import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature, type Feature } from '../src/project.ts'

const e = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const base = feature({ width: 64, length: 44, depth: 8 })
const rule = feature({ shell_kind: 28, name: 'Housing rule', thickness: 1.5, draft: 1, second: 0.2 })
const featureOn = (k: number, props: Partial<Feature> = {}) =>
  feature({
    shell_kind: 27,
    reference: 1,
    face: 1,
    open_face: k,
    cut: k === 2,
    width: 12,
    length: k === 3 ? 2 : 10,
    thickness: k === 4 ? 0 : 1,
    depth: 3,
    second: k === 3 ? 1.5 : 0,
    ...props,
  })
const near = (a: number, b: number, epsilon = 1e-6) => assert(Math.abs(a - b) < epsilon, a + ' vs ' + b)
const read = (fs: Feature[]) => readProject(JSON.stringify({ ...empty(), features: fs }))
const volume = (fs: Feature[]) => e.build(fs)!.volume
const initial = volume([base])

test('drafted boss, registration lip, groove, cantilever and rest preserve independent section integrals', () => {
  for (const face of [1, 2, 11, 12, 13, 14])
    for (const k of [0, 1, 2, 3, 4]) {
      const row = featureOn(k, {
        width: k === 0 ? 2 : 5,
        length: k === 3 ? 2 : 4,
        face,
        draft: 3,
        angle: k === 0 ? 0 : 13,
      })
      const d = row.depth * Math.tan((row.draft * Math.PI) / 180)
      const arc = 64 * Math.sin(Math.PI / 64)
      const prism = (w: number, l: number) => row.depth * (w * l - (w + l) * d + (4 * d * d) / 3)
      const additions = [
        arc * 3 * row.depth * (1 - d),
        (5 * 4 - 3 * 2) * row.depth * (1 - d),
        -(5 * 4 - 3 * 2) * row.depth * (1 - d),
        5 * (3 * (1 - d / 2) + (2 * 1.5) / 2),
        prism(5, 4),
      ]
      const p = e.build(read([base, row]).features)!
      near(p.volume, initial + additions[k])
      assert.equal(p.topology.shells, 1)
      assert.equal(p.topology.euler, 2)
      assert.ok(e.step(p).length > 200)
      assert.ok(e.stl(p).length > 200)
    }
})

test('molding uses a named rule or local dimensions, survives renumbering and recomputes expressions', () => {
  const r = { ...rule, parameters: 'let wall = 1.5\nthickness = wall\ndraft = wall / 2' }
  const post = featureOn(0, { width: 3, depth: 9, reference_b: 3, parameters: 'width = 2 * wall' })
  const doc = read([base, feature({ sketch: true }), r, post])
  const built = volume(doc.features)
  near(built, volume([base, { ...post, parameters: '', reference_b: 0, thickness: 1.5, draft: 0.75 }]))
  assert.throws(() => removeFeature(doc, 2), /dependent/)
  assert.throws(() => removeFeature(doc, 0), /dependent/)
  removeFeature(doc, 1)
  assert.equal(doc.features[2].reference_b, 2)
  near(volume(doc.features), built)
  doc.features[1].hidden = true
  near(volume(doc.features), initial)
  doc.features[1].hidden = false
  doc.features[1].parameters = 'let wall = 2\nthickness = wall\ndraft = wall / 2'
  assert.ok(volume(doc.features) > built)
  doc.features[2].parameters = 'thickness = 1'
  assert.throws(() => volume(doc.features))
})

test('a rounded groove has clearance on both walls and an unaffected island', () => {
  const slot = featureOn(2, { width: 46, length: 32, radius: 6, thickness: 2, second: 0.25, depth: 1.25 })
  const k = 4 - 64 * Math.sin(Math.PI / 64)
  const expected = (46.5 * 32.5 - k * 6.25 ** 2 - (41.5 * 27.5 - k * 3.75 ** 2)) * 1.25
  near(volume([base, slot]), initial - expected)
  const pad = featureOn(4, { width: 16, length: 18, angle: 9 })
  near(volume([base, slot, pad]), initial - expected + 16 * 18 * 3)
  assert.throws(() => volume([base, slot, { ...slot, depth: 2 }]))
  assert.throws(() => volume([base, slot, { ...pad, offset_x: 18 }]))
})

test('molding refuses invalid rules, collapsed tips, broken supports and mismatched feature fields', () => {
  const bad = [
    featureOn(0, { width: 0 }),
    featureOn(1, { length: 2 }),
    featureOn(1, { radius: 0.2 }),
    featureOn(2, { depth: 10 }),
    featureOn(3, { second: 4 }),
    featureOn(3, { draft: 48 }),
    featureOn(4, { draft: 70 }),
    featureOn(0, { offset_y: 21 }),
    featureOn(4, { nx: 3 }),
    featureOn(1, { hidden: true, face: 0 }),
    featureOn(4, { reference_b: 1 }),
    featureOn(3, { reference_b: 2 }),
    featureOn(2, { cut: false }),
    { ...rule, thickness: -1 },
    { ...rule, cut: true },
  ]
  for (const row of bad) assert.throws(() => volume([base, row]), row.name + ' ' + JSON.stringify(row))
  for (const row of [
    featureOn(2, { cut: false }),
    featureOn(0, { reference_b: 1 }),
    featureOn(0, { face: 0 }),
    featureOn(0, { reference: 2 }),
    { ...rule, cut: true },
  ])
    assert.throws(() => read([base, row]))
})

test('hollow bosses on plate and disk stock retain analytic walls, volumes and signed distances', async () => {
  const { startQueries } = await import('../src/queries.ts')
  const q = await startQueries(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
  for (const face of [1, 2])
    for (const shape of [0, 1])
      for (const draft of [0, 4]) {
        const stock = { ...base, shape }
        const post = featureOn(0, { width: 4, face, thickness: 2, depth: 7, offset_x: 7, draft })
        const fs = [stock, post]
        const body = e.build(fs)!
        const a = body.analytic!
        assert.ok(a)
        const taper = Math.tan((draft * Math.PI) / 180)
        const inset = 7 * taper
        const added = Math.PI * 6 * 7 * (2 - inset)
        const blank = (shape === 0 ? 64 * 44 : Math.PI * 32 * 32) * 8
        const area =
          (shape === 0 ? 64 * 44 * 2 + (64 + 44) * 2 * 8 : 2 * Math.PI * 32 * 40) +
          2 * Math.PI * 6 * (Math.hypot(7, inset) - inset)
        near(a.volume, blank + added)
        near(a.area, area)
        const z = (7 * (1 - (2 * inset) / 3)) / (2 - inset)
        near(a.centroid[2], (blank * 4 + added * (face === 1 ? 8 + z : -z)) / a.volume)
        const step = new TextDecoder().decode(e.step(body))
        assert.equal(step.match(/=CONICAL_SURFACE\(/g)?.length ?? 0, draft ? 2 : 0)
        const restored = readProject(e.importStep(e.step(body))).features
        const recovered = restored.filter((f) => f.shell_kind === 27)
        assert.equal(recovered.length, 1)
        near(recovered[0].draft, draft)
        near(recovered[0].width, 4)
        near(recovered[0].thickness, 2)
        near(recovered[0].depth, 7)
        const after = e.build(restored)!.analytic!
        near(after.volume, a.volume)
        near(after.area, a.area)
        a.centroid.forEach((v, i) => near(after.centroid[i], v))
        const origin = face === 1 ? 8 : 0,
          sign = face === 1 ? 1 : -1
        for (const [r, h, dist] of [
          [0, 1, 1],
          [3, 3, -(1 - 3 * taper) / Math.hypot(1, taper)],
          [3, 8, 1],
          [3, 0, -1 / Math.hypot(1, taper)],
          [0, -2, -2],
        ]) {
          const hit = q.solidPoint(fs, { x: (face === 1 ? 7 : -7) + r, y: 0, z: origin + sign * h })
          assert(hit.analytic)
          near(hit.signedDistance, dist)
        }
      }
})
test('a drafted boss exposes the two actual end diameters in DXF and follows rule changes', () => {
  const post = featureOn(0, { width: 3, depth: 6, reference_b: 2, offset_x: 7 })
  const d = 6 * Math.tan(Math.PI / 180)
  for (const [rim, value] of [
    [1, 3 + 2 * d],
    [2, 6 - 2 * d],
  ]) {
    const file = new TextDecoder().decode(
      e.drawingDxf([base, rule, post], 1, true, true, undefined, undefined, undefined, undefined, {
        axis: 3,
        from: 3,
        to: 0,
        rim,
        lower: 0,
        upper: 0,
      }),
    )
    const dim = file.split('\n0\nDIMENSION\n')[1]
    const tag = (k: number) => Number(dim.split('\n' + k + '\n')[1].split('\n')[0])
    near(Math.hypot(tag(10) - tag(15), tag(20) - tag(25)), value)
  }
})

test('bosses on a rotated sketch extrusion keep the exact support for mass and STEP without fitting curved stock to facets', () => {
  for (const shape of [0, 1])
    for (const support of [0, 1, 2]) {
      const fs = [
        feature({ sketch: true, shape, support, angle: 34, x: 19, y: -35, width: 42, length: 30 }),
        feature({ profile: 1, depth: 8, reverse: true }),
        featureOn(0, { reference: 2, width: 6, thickness: 1.6, depth: 10, draft: 2, offset_x: 5 }),
      ]
      const p = e.build(fs)!
      const d = 10 * Math.tan((2 * Math.PI) / 180)
      assert(p.analytic)
      near(
        p.analytic.volume,
        (shape === 0 ? 42 * 30 : 21 * 21 * Math.PI) * 8 + Math.PI * 7.6 * (1.6 - d) * 10,
      )
      assert.equal(new TextDecoder().decode(e.step(p)).match(/=CONICAL_SURFACE\(/g)?.length, 2)
    }
})

test('a tilted carrier with a cable port and opposed posts retains editable local dimensions in either STEP face order', () => {
  const fs = [
    base,
    feature({ shape: 1, width: 6, cut: true, through: true }),
    featureOn(0, { width: 3, thickness: 2, depth: 6, offset_x: 14, draft: 2 }),
    featureOn(0, { width: 2, face: 2, thickness: 1.5, depth: 5, offset_x: 10, offset_y: 12 }),
    feature({ transform: 1, dir_x: 1, dir_y: 2, dir_z: -3, x: 10, y: 204, z: 31, angle: 123 }),
  ]
  const body = e.build(fs)!
  const original = body.analytic!
  const file = new TextDecoder().decode(e.step(body))
  const reverse = file.replace(
    /(CLOSED_SHELL\('',\()([#\d,]+)\)/,
    (_, head, ids) => head + ids.split(',').reverse().join(',') + ')',
  )
  assert.notEqual(file, reverse)
  for (const text of [file, reverse]) {
    const doc = readProject(e.importStep(new TextEncoder().encode(text)))
    const posts = doc.features.filter((f) => f.shell_kind === 27)
    assert.equal(posts.length, 2)
    assert.notEqual(posts[0].face, posts[1].face)
    const part = e.build(doc.features)!.analytic!
    original.centroid.forEach((v, i) => near(part.centroid[i], v))
    near(part.volume, original.volume)
    near(part.area, original.area)
    const straight = posts.find((f) => !f.draft)!
    straight.depth += 1
    near(e.build(doc.features)!.analytic!.volume, original.volume + 5.25 * Math.PI)
  }
  for (const invalid of [
    file.replace(/(CONICAL_SURFACE\('',#\d+,[^,]+,)[^)]+/, '$10.04'),
    file.replace(/(ADVANCED_FACE\('',\(#[\d,]+\),#\d+,)\.F\./, '$1.T.'),
    file.replace('FACE_OUTER_BOUND(', 'FACE_BOUND('),
  ]) {
    assert.notEqual(file, invalid)
    assert.throws(() => e.importStep(new TextEncoder().encode(invalid)), /STEP/)
  }
})

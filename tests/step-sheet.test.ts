import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { startQueries, type Surface } from '../src/queries.ts'
import { feature, readProject, removeFeature } from '../src/project.ts'

const wasm = await readFile(new URL('../src/bloodform.wasm', import.meta.url))
const e = await startEngine(wasm)
const q = await startQueries(wasm)
const p = (x: number, y: number, z = 0) => ({ x, y, z })
const quadratic = { degree: 2, knots: [0, 0, 0, 1, 1, 1] }
const net: Surface = {
  u: quadratic,
  v: quadratic,
  points: Array.from({ length: 9 }, (_, i) => p((i % 3) * 8, Math.floor(i / 3) * 6)),
}
const stock = () => q.surfaceStep(net)!
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes)
const importSheet = (bytes: Uint8Array) => readProject(e.importStep(bytes))
const load = (s: string) => importSheet(new TextEncoder().encode(s))
const uv = (u: number, v: number) => ({ u, v })
const boundary = [uv(0, 0), uv(1, 0), uv(1, 1), uv(0, 1)]
const hole = [uv(0.1, 0.1), uv(0.3, 0.5), uv(0.5, 0.1)]
function near(a: number, b: number) {
  assert.ok(Math.abs(a - b) < 1e-7, a + ' vs ' + b)
}

test('STEP preserves a nonuniform rational spline, parameter directions and millimeters through edits', () => {
  const cylinder: Surface = {
    u: { degree: 2, knots: [2, 2, 2, 8, 8, 8] },
    v: { degree: 1, knots: [-3, -3, -2, 1, 1] },
    points: [0, 5, 23].flatMap((z) => [p(10, 0, z), p(10, 10, z), p(0, 10, z)]),
    weights: Array.from({ length: 3 }, () => [1, Math.SQRT1_2, 1]).flat(),
  }
  const source = text(q.surfaceStep(cylinder)!)
  for (const cm of [false, true]) {
    const raw = cm ? source.replace('.MILLI.', '.CENTI.') : source
    const doc = load(raw)
    const row = doc.features[0]
    assert.equal(row.datum, 54)
    assert.equal(row.control_net?.points.length, 9)
    assert.deepEqual(row.control_net?.v.knots, [0, 0, 0.25, 1, 1])
    row.parameters = 'x = 15\ny = -2\nz = 5'
    const rows = readProject(JSON.stringify(doc)).features
    assert.equal(e.build(rows), null)
    const second = importSheet(e.sheetStep(rows, 0)).features
    const scale = cm ? 10 : 1
    for (const input of [rows, second])
      for (const v of [0, 0.25, 0.75, 1])
        for (const u of [0, 0.2, 0.4, 0.8, 1]) {
          const { point, mean } = e.curvature(input, 0, u, v)
          near(Math.hypot(point.x - 15, point.y + 2), 10 * scale)
          near(Math.abs(mean), 0.05 / scale)
          near(point.z, 5 + scale * (v <= 0.25 ? 20 * v : 5 + 24 * (v - 0.25)))
          if (u === 0) near(point.x, 15 + 10 * scale)
        }
  }
  const reversed = source
    .replace(/(ADVANCED_FACE.*),\.T\.\)/, '$1,.F.)')
    .replace(/(FACE_OUTER_BOUND.*),\.T\.\)/, '$1,.F.)')
  const flipped = load(reversed)
  const sample = e.curvature(flipped.features, 0, 0, 1)
  near(sample.point.y, 10)
  near(sample.point.z, 23)
  near(sample.mean, -e.curvature(load(source).features, 0, 1, 1).mean)
})

test('edit one control point, scale its weight, rebuild from source, re-export and reject singular nets', () => {
  const doc = importSheet(stock())
  const rows = doc.features
  rows.push(feature({ datum: 55, name: 'Crown', profiles: [1], pole_u: 2, pole_v: 2, tension: 2, z: 10 }))
  assert.equal(e.build(rows), null)
  assert.throws(() => removeFeature(doc, 0))
  const round = readProject(JSON.stringify(doc))
  const again = importSheet(e.sheetStep(round.features, 1))
  for (const [r, id] of [
    [round, 1],
    [again, 0],
  ] as const) {
    for (const v of [0, 0.3, 0.5, 0.8, 1])
      for (const u of [0, 0.25, 0.5, 0.95, 1]) {
        const b = 4 * u * (1 - u) * v * (1 - v)
        near(e.curvature(r.features, id, u, v).point.z, (20 * b) / (1 + b))
      }
  }
  assert.deepEqual(rows[0].control_net?.points, net.points)
  assert.equal(again.features[0].control_net?.weights?.[4], 2)
  const [initial, edit] = rows
  for (const patch of [
    { pole_u: 0 },
    { pole_v: 4 },
    { tension: 0 },
    { tension: 1, z: 0 },
    { pole_u: 1, pole_v: 1, x: 16, z: 0, tension: 1 },
  ])
    assert.throws(() => e.build([initial, { ...edit, ...patch }]))
  const points = net.points.slice()
  points[0] = points[2]
  for (const bad of [
    undefined,
    { ...net, points },
    { ...net, weights: [2] },
    { ...net, u: { degree: 2, knots: [-2, -2, -2, 1, 1, 1] } },
  ])
    assert.throws(() => e.build([{ ...initial, control_net: bad }]))
  assert.throws(() => e.build([feature({ control_net: net })]))
  assert.throws(() => readProject(JSON.stringify({ ...doc, features: [{ ...initial, control_net: {} }] })))
})

test('STEP trim loops retain holes through translation, reversal, reload and untrim', () => {
  const s = { ...net, points: net.points.map((point) => ({ ...point, z: (point.x * point.y) / 60 })) }
  const doc = importSheet(q.trimmedStep(s, [boundary, hole]))
  assert.equal(doc.features[0].trim_wires?.length, 2)
  doc.features[0].z = 4
  doc.features.push(feature({ name: 'Reverse', datum: 38, profiles: [1] }))
  const saved = readProject(JSON.stringify(doc))
  assert.equal(e.build(saved.features), null)
  const reloaded = importSheet(e.sheetStep(saved.features, 1))
  assert.equal(reloaded.features[0].trim_wires?.[1].length, 3)
  const full = feature({ name: 'Full', datum: 49, profiles: [1] })
  const step = text(e.sheetStep([...reloaded.features, full], 1))
  assert.doesNotMatch(step, /=FACE_BOUND\(/)
  const restored = importSheet(new TextEncoder().encode(step))
  near(e.curvature(restored.features, 0, 0.5, 0.5).point.z, 4.8)
  assert.throws(() => e.build([...reloaded.features, feature({ datum: 55, profiles: [1], z: 1 })]))
  assert.throws(() => e.build([{ ...doc.features[0], trim_wires: [boundary, boundary] }]))
})

test('reject ambiguous roots, corrupted knots, altered interior boundary poles and partial shells', () => {
  const good = text(stock())
  const cases = [
    good.replace('OPEN_SHELL(', 'CLOSED_SHELL('),
    good.replace('SHAPE_DEFINITION_REPRESENTATION(#8,#16)', 'SHAPE_DEFINITION_REPRESENTATION(#8,#18)'),
    good.replace('SHAPE_DEFINITION_REPRESENTATION(#8,#16)', 'SHAPE_DEFINITION_REPRESENTATION(#8,#999)'),
    good.replace(
      'ENDSEC;\nEND-ISO',
      "#900=EDGE_BASED_WIREFRAME_SHAPE_REPRESENTATION('',(#18),#13);\nENDSEC;\nEND-ISO",
    ),
    good.replace('ENDSEC;\nEND-ISO', "#998=OPEN_SHELL('',(#42));\nENDSEC;\nEND-ISO"),
    good.replace(/(B_SPLINE_SURFACE_WITH_KNOTS.*)\(3,3\)/, '$1(2,3)'),
    good.replace(/(B_SPLINE_CURVE_WITH_KNOTS.*?\(#\d+,)#\d+/, '$1#21'),
    good.replace(/(B_SPLINE_SURFACE_WITH_KNOTS.*?\(#\d+,)(#\d+,#\d+\),\()#\d+,/, '$1#17,$2'),
    good.replace(/(B_SPLINE_SURFACE_WITH_KNOTS.*?\.UNSPECIFIED\.,)\.F\./, '$1.T.'),
    good.replace(/(ORIENTED_EDGE.*?),\.T\.\)/, '$1,.F.)'),
    good.replace(/(ADVANCED_FACE.*?),\.T\.\)/, '$1,.F.)'),
    good.replace(/(EDGE_CURVE.*?),\.T\.\)/, '$1,.F.)'),
    good.replace('MANIFOLD_SURFACE_SHAPE_REPRESENTATION', 'SHAPE_REPRESENTATION'),
    good.replace(/(EDGE_LOOP.*?\()#\d+/, '$1#9999'),
  ]
  for (const bad of cases) {
    assert.notEqual(bad, good)
    assert.throws(() => load(bad), /STEP/)
  }
  assert.equal(importSheet(stock()).features.length, 1)
})

test('planar sheets reopen as a sketch and linked surface in their own frame', () => {
  const support = feature({ datum: 5, x: 12, y: -11, dir_x: 3, dir_y: 4, dir_z: 2 })
  const plane = feature({ datum: 21, reference: 2, z: 3 })
  for (const outline of [
    { shape: 0 },
    { shape: 0, radius: 2 },
    { shape: 1 },
    { shape: 2 },
    { shape: 5 },
    { shape: 3, sides: 7 },
    {
      shape: 4,
      path: [
        { x: 0, y: 0 },
        { x: 18, y: 0 },
        { x: 18, y: 6 },
        { x: 6, y: 6 },
        { x: 6, y: 12 },
        { x: 0, y: 12 },
      ],
    },
  ]) {
    const sketch = feature({
      sketch: true,
      width: 18,
      length: 12,
      reference: 1,
      x: 2,
      y: 3,
      angle: 34,
      ...outline,
    })
    const source = [support, sketch, plane]
    const original = e.planarSheets(source)[0]
    const payload = e.sheetStep(source, 2)
    const restored = importSheet(payload)
    assert.equal(restored.features[1].sketch, true)
    assert.equal(restored.features[2].datum, 21)
    const a = e.planarSheets(restored.features)[0]
    near(original.area, a.area)
    const again = importSheet(e.sheetStep(restored.features, 2))
    near(original.area, e.planarSheets(again.features)[0].area)
    if (outline.shape === 5 || outline.shape === 1) {
      const reverse = text(payload)
        .replace(/(EDGE_CURVE\('',)(#\d+),(#\d+),(#\d+),\.T\.\)/, '$1$3,$2,$4,.F.)')
        .replace(/(ORIENTED_EDGE\('',\*,\*,#\d+,)\.T\.\)/, '$1.F.)')
      assert.notEqual(reverse, text(payload))
      near(e.planarSheets(load(reverse).features)[0].area, original.area)
    }
    if (outline.shape === 5) assert.throws(() => load(text(payload).replace('ELLIPSE', 'CIRCLE')), /STEP/)
    if (outline.shape === 0 && outline.radius)
      assert.throws(() => load(text(payload).replace(/(CIRCLE\('',#\d+,)[^)]+/, '$1' + '4.')), /STEP/)
  }
})

test('plane conic reads the relative senses of curve, edge, loop, bound and face', () => {
  for (const shape of [1, 5]) {
    const original = [
      feature({ sketch: true, shape, width: 24, length: 16 }),
      feature({ datum: 21, reference: 1 }),
    ]
    const area = e.planarSheets(original)[0].area
    const source = text(e.sheetStep(original, 1))
    const opposite = source.replace(/(DIRECTION\('',\(0\.0,0\.0,)1\.0/, '$1-1.0')
    assert.notEqual(opposite, source)
    const turn = (text: string) =>
      text
        .replace(/(ORIENTED_EDGE\([^\n]+,)\.T\.\)/g, '$1.F.)')
        .replace(/(EDGE_LOOP\('',\()(#\d+),(#\d+)/, '$1$3,$2')
    const variants = [
      opposite.replace(/(EDGE_CURVE\([^\n]+,)\.T\.\)/g, '$1.F.)'),
      turn(opposite),
      turn(source).replace(/(FACE_OUTER_BOUND\([^\n]+,)\.T\.\)/, '$1.F.)'),
      turn(source).replace(/(ADVANCED_FACE\([^\n]+,)\.T\.\)/, '$1.F.)'),
    ]
    for (const variant of variants) near(e.planarSheets(load(variant).features)[0].area, area)
    assert.throws(() => load(opposite), /STEP/)
    assert.throws(() => load(turn(source)), /STEP/)
  }
})

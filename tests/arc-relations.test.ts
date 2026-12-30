import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { feature, readProject, empty, componentPart } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const layout = feature({
  name: 'Layout',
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
  constraints: [
    { kind: 5, a: 0 },
    { kind: 1, a: 0, b: 1 },
    { kind: 2, a: 1, b: 2 },
    { kind: 1, a: 2, b: 3 },
    { kind: 2, a: 3, b: 0 },
    { kind: 3, a: 1, b: 2, value: 10 },
  ],
})
const nose = feature({
  name: 'Nose',
  shape: 4,
  sketch: true,
  reference: 1,
  sketch_op: 5,
  guide_edge: 1,
  radius: 12,
  arc_tangent: 3,
  arc_height: -2,
})
const plate = feature({ profile: 2, depth: 3 })
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-7, a + ' differs from ' + b)
const text = (data: Uint8Array) => new TextDecoder().decode(data)
const bulges = (data: Uint8Array) => [...text(data).matchAll(/\n42\n([^\n]+)/g)].map((m) => Number(m[1]))
test('radius and tangent drive line endpoints through expression changes, DXF, SVG, solid, and v1 save', () => {
  for (const radius of [9, 12, 14.5]) {
    const doc = {
      ...empty(),
      features: [
        { ...layout, parameters: 'let nose = ' + radius },
        { ...nose, parameters: 'radius = nose' },
        plate,
      ],
    }
    const raw = JSON.stringify(doc)
    const input = readProject(raw)
    const rows = componentPart(input).features
    assert.equal(rows[1].arc_tangent, 3)
    assert.deepEqual(cad.analyzeArc(rows, 1), {
      degrees: 0,
      rigid: 0,
      internal: 0,
      rank: 9,
      equations: 10,
      redundant: [8],
      partial: [],
    })
    const profile = cad.resolveSketches(rows)[1]
    const out = cad.outline(profile, 0)
    for (let i = 0; i <= 64; i++) near(Math.hypot(out[3 * i] - radius + 10, out[3 * i + 1] + 5), radius)
    near(out[0], -10)
    near(out[64 * 3], 2 * radius - 10)
    near(bulges(cad.dxf(profile))[0], 1)
    const match = text(cad.svg(profile)).match(/ A ([^ ]+) /)
    assert.ok(match)
    near(Number(match[1]), radius)
    const part = cad.build(rows)!
    near(part.volume, 3 * (20 * radius + 32 * radius * radius * Math.sin(Math.PI / 64)))
    assert.equal(part.topology.euler, 2)
    assert.match(text(cad.step(part)), /CLOSED_SHELL/)
    assert.ok(cad.stl(part).length > 84)
    assert.equal(rows[1].radius, 12)
    assert.equal(JSON.stringify(doc), raw)
  }
})
test('a closing arc on sloped lines maintains directed tangency in both windings', () => {
  const path = [
    { x: 18, y: 0 },
    { x: 24, y: 8 },
    { x: -6, y: 8 },
    { x: 0, y: 0 },
  ]
  for (const side of [-1, 1]) {
    const base = {
      ...layout,
      path: side < 0 ? path : [...path].reverse(),
      constraints: path.map((_, a) => ({ kind: 5, a })),
    }
    for (const arc_tangent of [1, 2, 3]) {
      const arc = { ...nose, guide_edge: 4, arc_tangent, radius: 0, arc_height: side }
      const profile = cad.resolveSketches([base, arc])[1]
      near(profile.length, 12.5)
      near(bulges(cad.dxf(profile))[0], -side * 0.5)
      const report = cad.analyzeArc([base, arc], 1)
      assert.equal(report.degrees, 0)
      assert.equal(report.redundant.length, arc_tangent === 3 ? 1 : 0)
      assert.throws(() => cad.build([base, { ...arc, arc_height: -side }, plate]))
    }
  }
})
test('multiple driven arcs share one chord system, including mixed cubic profiles', () => {
  const other = { ...nose, guide_edge: 3, reference: 2 }
  const rows = [layout, nose, other, { ...plate, profile: 3 }]
  const profile = cad.resolveSketches(rows)[2]
  const values = bulges(cad.dxf(profile))
  assert.equal(values.length, 2)
  for (const b of values) near(b, 1)
  assert.equal(cad.analyzeArc(rows, 2).rank, 10)
  assert.equal(cad.build(rows)!.topology.euler, 2)
  const rounded = {
    ...other,
    sketch_op: 6,
    arc_tangent: undefined,
    arc_height: 0,
    radius: 0,
    spline_start: -2,
    spline_end: -3,
  }
  const mixed = [layout, nose, rounded, rows[3]]
  const drawing = text(cad.svg(cad.resolveSketches(mixed)[2]))
  assert.match(drawing, / A /)
  assert.match(drawing, / C /)
  assert.equal(cad.build(mixed)!.topology.euler, 2)
  assert.throws(() => cad.build([layout, nose, { ...rounded, guide_edge: 2 }, rows[3]]), /constraint/)
  assert.throws(() => cad.build([layout, nose, { ...other, radius: 17 }, rows[3]]), /constraint/)
})
test('invalid masks, impossible radii and out-of-bounds private equations fail closed', () => {
  const fixed = { ...layout, constraints: [...layout.constraints!, { kind: 3, a: 0, b: 1, value: 20 }] }
  for (const arc_tangent of [-1, 3.5, 4, null]) {
    assert.throws(() =>
      readProject(JSON.stringify({ ...empty(), features: [layout, { ...nose, arc_tangent }] })),
    )
  }
  for (const radius of [-1, 0.001, 9, 10001]) {
    const rows = [fixed, { ...nose, radius, arc_tangent: 0 }, plate]
    assert.throws(() => cad.build(rows), /constraint/)
    assert.throws(() => cad.analyzeArc(rows, 1), /constraint/)
  }
  assert.throws(() => cad.solveSketch(layout.path, [{ kind: 18, a: 0, b: 1, c: 99 }]))
  assert.throws(() => cad.analyzeArc([layout], -1))
  assert.throws(() => cad.analyzeArc([layout], 0))
  const free = { ...nose, arc_tangent: undefined, radius: 0 }
  assert.equal(cad.analyzeArc([layout, free], 1).degrees, 1)
  assert.equal(cad.analyzeArc([{ ...layout, constraints: undefined }, nose], 1).rigid, 3)
  near(cad.resolveSketches([layout, free])[1].length, 12)
})

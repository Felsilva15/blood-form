import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { componentPart, empty, feature, readProject } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const layout = feature({
  name: 'Cam',
  sketch: true,
  shape: 4,
  width: 24,
  length: 18,
  path: [
    { x: 0, y: 0 },
    { x: 24, y: 0 },
    { x: 24, y: 18 },
    { x: 0, y: 18 },
  ],
  constraints: [0, 1, 2, 3].map((a) => ({ kind: 5, a })),
})
const lower = feature({
  name: 'Lower',
  shape: 4,
  sketch: true,
  sketch_op: 5,
  guide_edge: 1,
  reference: 1,
  arc_height: -4,
})
const right = feature({
  name: 'Right',
  shape: 4,
  sketch: true,
  sketch_op: 5,
  guide_edge: 2,
  reference: 2,
  arc_height: -1,
  curve_tangent: 1,
})
const upper = feature({
  name: 'Upper',
  shape: 4,
  sketch: true,
  sketch_op: 6,
  guide_edge: 3,
  reference: 3,
  spline_start: -1,
  spline_end: -6,
  curve_tangent: 1,
})
const closing = feature({
  name: 'Closing',
  shape: 4,
  sketch: true,
  sketch_op: 6,
  guide_edge: 4,
  reference: 4,
  spline_start: -1,
  spline_end: -1,
  curve_tangent: 3,
})
const stock = feature({ name: 'Blank', profile: 5, depth: 4 })
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes)
const near = (a: number, b: number, tol = 1e-7) => assert.ok(Math.abs(a - b) < tol, a + ' differs from ' + b)

// Positive rational weights affect speed but preserve the endpoint
// directions of each Bézier span at a knot of multiplicity three.
function checkJoins(drawing: string, indices: number[]) {
  const controls = [...drawing.matchAll(/^10\n([^\n]+)\n20\n([^\n]+)\n30\n/gm)].map((m) => [+m[1], +m[2]])
  assert.equal(controls.length, 13)
  near(controls[0][0], controls[12][0])
  near(controls[0][1], controls[12][1])
  for (const i of indices) {
    const [x, y] = controls[i]
    const [a, b] = controls[(i + 11) % 12]
    const [c, d] = controls[i + 1]
    const scale = Math.hypot(x - a, y - b) * Math.hypot(c - x, d - y)
    near(((x - a) * (d - y) - (y - b) * (c - x)) / scale, 0, 1e-9)
    near(((x - a) * (c - x) + (y - b) * (d - y)) / scale, 1, 1e-9)
  }
}
test('four linked joins remain tangent through parameter edits, v1, exact DXF, SVG and extrusion', () => {
  for (const rise of [2, 3.99, 4, 4.01, 7]) {
    const fs = [
      { ...layout, parameters: 'let drop = ' + rise },
      { ...lower, parameters: 'arc_height = -drop' },
      right,
      upper,
      closing,
      stock,
    ]
    const doc = readProject(JSON.stringify({ ...empty(), features: cad.resolveParameters(fs) }))
    const rows = componentPart(doc).features
    const before = JSON.stringify(rows)
    assert.deepEqual(cad.analyzeSpline(rows, 4), {
      rank: 12,
      equations: 12,
      degrees: 0,
      rigid: 0,
      internal: 0,
      partial: [],
      redundant: [],
    })
    const profiles = cad.resolveSketches(rows)
    const drawing = text(cad.dxf(profiles[4]))
    assert.match(drawing, /0\nSPLINE\n/)
    checkJoins(drawing, [0, 3, 6, 9])
    const svg = text(cad.svg(profiles[4]))
    assert.equal(svg.match(/ A /g)?.length, 2)
    assert.equal(svg.match(/ C /g)?.length, 2)
    const second = (9 * (12 - rise)) / (12 + rise)
    const bulges = [...text(cad.dxf(profiles[2])).matchAll(/^42\n([^\n]+)/gm)].map((m) => +m[1])
    near(bulges[0], rise / 12)
    near(bulges[1], second / 9)
    const part = cad.build(rows)!
    assert.equal(part.topology.euler, 2)
    assert.match(text(cad.step(part)), /CLOSED_SHELL/)
    assert.ok(cad.stl(part).length > 84)
    if (rise === 4) near(part.volume, 2789.527870143135)
    assert.equal(JSON.stringify(rows), before)
    const repeated = [...rows.slice(0, 5), { ...stock, nx: 2, dx: 90 }]
    assert.equal(text(cad.patternDxf(repeated)).match(/0\nSPLINE\n/g)?.length, 2)
    assert.equal(text(cad.patternSvg(repeated)).match(/ C /g)?.length, 4)
  }
})
test('both windings allow an arc to match the cubic on either side, including a closing join', () => {
  for (const sign of [1, -1]) {
    const seed = {
      ...layout,
      angle: 37,
      x: 17,
      y: -8,
      path: layout.path.map((p) => ({ x: p.x, y: p.y * sign })),
    }
    const anchor = {
      ...upper,
      reference: 1,
      guide_edge: 1,
      curve_tangent: undefined,
      spline_start: -6 * sign,
      spline_end: -6 * sign,
    }
    for (const arc of [
      { ...right, arc_height: -sign },
      { ...right, guide_edge: 4, curve_tangent: 2, arc_height: -sign },
    ]) {
      const rows = [seed, anchor, arc, { ...stock, profile: 3 }]
      const resolved = cad.resolveSketches(rows)[2]
      checkJoins(text(cad.dxf(resolved)), [arc.guide_edge === 2 ? 3 : 0])
      const radius = text(cad.svg(resolved)).match(/ A ([^ ]+) /)
      assert.ok(radius)
      near(Number(radius[1]), 11.25)
      assert.equal(cad.build(rows)!.topology.euler, 2)
    }
  }
})
test('curve joins remain separate from straight-line constraints, fail closed and retain redundant diagnostics', () => {
  const rows = [layout, lower, { ...right, radius: 11.25 }]
  assert.deepEqual(cad.analyzeArc(rows, 2).redundant, [5])
  for (const patch of [
    { radius: 12 },
    { curve_tangent: 2 },
    { arc_tangent: 1 },
    { arc_height: 1 },
    { curve_tangent: 4 },
  ]) {
    const bad = [layout, lower, { ...right, ...patch }]
    assert.throws(() => cad.build(bad), /constraint/)
    assert.throws(() => cad.resolveSketches(bad), /constraint/)
    assert.throws(() => cad.analyzeArc(bad, 2), /constraint/)
  }
  const one = {
    ...upper,
    reference: 1,
    guide_edge: 1,
    curve_tangent: undefined,
    spline_start: 1,
    spline_end: 6,
  }
  const cusp = {
    ...upper,
    reference: 2,
    guide_edge: 2,
    spline_start: 8,
    spline_end: 1,
    slope_start: 53.13010235415598,
  }
  assert.throws(() => cad.build([layout, one, cusp]), /conflict/)
  for (const curve_tangent of [-1, 0.5, 4, null]) {
    assert.throws(() =>
      readProject(JSON.stringify({ ...empty(), features: [layout, lower, { ...right, curve_tangent }] })),
    )
  }
  assert.throws(() =>
    readProject(JSON.stringify({ ...empty(), features: [layout, { ...lower, curve_tangent: 1 }] })),
  )
  assert.throws(() =>
    readProject(JSON.stringify({ ...empty(), features: [layout, lower, { ...right, arc_tangent: 1 }] })),
  )
  assert.throws(() => cad.solveSketch(layout.path, [{ kind: 22, a: 0 }]))
  assert.equal(cad.analyzeArc(rows, 2).degrees, 0)
})

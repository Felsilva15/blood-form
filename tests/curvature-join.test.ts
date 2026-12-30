import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { componentPart, empty, feature, readProject } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const layout = feature({
  name: 'Stations',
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
const nose = feature({
  name: 'Nose',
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
  sketch_op: 6,
  guide_edge: 2,
  reference: 2,
  spline_start: -2,
  spline_end: -2,
  curve_tangent: 1,
  curve_curvature: 1,
})
const left = { ...right, name: 'Left', reference: 3, guide_edge: 4, curve_tangent: 2, curve_curvature: 2 }
const text = (data: Uint8Array) => new TextDecoder().decode(data)
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, a + ' differs from ' + b)

// Each DXF knot has two rational cubic spans. At a start, curvature is
// 2/3 times the oriented parallelogram on the first three controls,
// divided by the first leg cubed and scaled by w0*w2/w1². At an end
// use the reversed controls and negate the oriented result.
function curvature(dxf: string, index: number) {
  const pts = [...dxf.matchAll(/^10\n([^\n]+)\n20\n([^\n]+)\n30\n/gm)].map((m) => [+m[1], +m[2]])
  const weights = [...dxf.matchAll(/^41\n([^\n]+)\n/gm)].map((m) => +m[1])
  assert.equal(pts.length, 13)
  const w = (i: number) => weights[i] ?? 1
  const endpoint = (step: number) => {
    const i = index === 0 && step === -1 ? 12 : index
    const [x, y] = pts[i],
      [u, v] = pts[i + step],
      [a, b] = pts[i + 2 * step]
    const dx = u - x,
      dy = v - y,
      l = Math.hypot(dx, dy)
    const k =
      (((((step * 2) / 3) * w(i) * w(i + 2 * step)) / w(i + step) ** 2) * (dx * (b - y) - dy * (a - x))) /
      l ** 3
    return [(step * dx) / l, (step * dy) / l, k]
  }
  const incoming = endpoint(-1)
  const outgoing = endpoint(1)
  incoming.forEach((v, i) => near(v, outgoing[i]))
  return incoming[2]
}
test('curvature joins preserve analytic DXF derivatives on both windings through v1, parameter edits and extrusion', () => {
  for (const sign of [-1, 1]) {
    for (const h of [2, 3.99, 4, 4.01, 8]) {
      const fs = [
        {
          ...layout,
          angle: 31,
          x: -33,
          y: 7,
          path: layout.path.map((p) => ({ ...p, y: p.y * sign })),
          parameters: 'let drop = ' + sign * h,
        },
        { ...nose, parameters: 'arc_height = -drop' },
        right,
        left,
        feature({ profile: 4, depth: 3 }),
      ]
      const doc = readProject(JSON.stringify({ ...empty(), features: cad.resolveParameters(fs) }))
      const rows = componentPart(doc).features
      const saved = JSON.stringify(rows)
      const resolved = cad.resolveSketches(rows)
      const dxf = text(cad.dxf(resolved[3]))
      for (const knot of [0, 3]) near(curvature(dxf, knot), (sign * 2 * h) / (144 + h * h))
      const svg = text(cad.svg(resolved[3]))
      assert.equal(svg.match(/ C /g)?.length, 2)
      assert.equal(svg.match(/ A /g)?.length, 1)
      const report = cad.analyzeSpline(rows, 3)
      assert.equal(report.degrees, 0)
      assert.equal(report.rank, 12)
      const rib = cad.build(rows)!
      assert.equal(rib.topology.euler, 2)
      assert.match(text(cad.step(rib)), /CLOSED_SHELL/)
      assert.ok(cad.stl(rib).length > 84)
      if (h === 4) near(rib.volume, 1801.928918070555)
      assert.equal(JSON.stringify(rows), saved)
    }
  }
})
test('cubic curvature is signed and includes the opposite handle even when it is not at the join', () => {
  const cubic = { ...nose, sketch_op: 6, arc_height: 0, spline_start: -6, spline_end: -6 }
  for (const [far, k] of [
    [-6, 0.032],
    [-12, 0],
    [-18, -0.032],
  ]) {
    const rows = [layout, { ...cubic, spline_start: far }, right]
    near(curvature(text(cad.dxf(cad.resolveSketches(rows)[2])), 3), k)
  }
  const arc = { ...nose, guide_edge: 2, reference: 2, curve_tangent: 1, curve_curvature: 1 }
  const compatible = { ...cubic, spline_start: -2.625 }
  // 24*6*(12-2.625)/30³ is 0.05, matching a 32 mm chord with an 8 mm rise.
  const tall = { ...layout, length: 32, path: layout.path.map((p) => ({ ...p, y: p.y ? 32 : 0 })) }
  const rows = [tall, compatible, arc]
  near(curvature(text(cad.dxf(cad.resolveSketches(rows)[2])), 3), 0.05)
  assert.deepEqual(cad.analyzeArc(rows, 2).redundant, [5])
  assert.throws(() => cad.build([tall, cubic, arc]), /conflict/)
})
test('the curvature mask is a subset of tangent endpoints on curves only', () => {
  for (const patch of [{ curve_curvature: 2 }, { curve_curvature: 4 }, { curve_tangent: 0 }]) {
    const rows = [layout, nose, { ...right, ...patch }]
    assert.throws(() => readProject(JSON.stringify({ ...empty(), features: rows })))
    assert.throws(() => cad.resolveSketches(rows), /constraint/)
  }
  for (const curve_curvature of [-1, 0.5, null])
    assert.throws(() =>
      readProject(JSON.stringify({ ...empty(), features: [layout, nose, { ...right, curve_curvature }] })),
    )
  assert.throws(() => cad.solveSketch(layout.path, [{ kind: 23, a: 0 }]))
  assert.throws(() => cad.build([layout, nose, { ...right, slope_end: 0 }]), /conflict/)
  const legacy = [layout, nose, { ...right, curve_curvature: undefined }]
  const parsed = readProject(JSON.stringify({ ...empty(), features: legacy }))
  assert.equal(cad.analyzeSpline(parsed.features, 2).rank, 9)
  assert.doesNotMatch(JSON.stringify(parsed), /curve_curvature/)
})

test('a cubic can satisfy two compatible curvature matches and reports an incompatible second end', () => {
  const top = { ...nose, name: 'Top', guide_edge: 3, reference: 2 }
  const both = { ...right, reference: 3, curve_tangent: 3, curve_curvature: 3 }
  // Symmetric handles of -5.12 give both ends a turning radius of 20 mm.
  const fit = { ...layout, length: 11.52, path: layout.path.map((p) => ({ ...p, y: p.y ? 11.52 : 0 })) }
  const rows = [fit, nose, top, both]
  const dxf = text(cad.dxf(cad.resolveSketches(rows)[3]))
  near(curvature(dxf, 3), 0.05)
  near(curvature(dxf, 6), 0.05)
  const rank = cad.analyzeSpline(rows, 3)
  assert.equal(rank.rank, 10)
  assert.equal(rank.equations, 12)
  assert.throws(() => cad.build([layout, nose, top, both]), /conflict/)
  const tangent = { ...both, curve_curvature: 0 }
  assert.equal(cad.analyzeSpline([layout, nose, top, tangent], 3).rank, 10)
})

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
  width: 30,
  length: 8,
  path: [
    { x: 0, y: 0 },
    { x: 18, y: 0 },
    { x: 24, y: 8 },
    { x: -6, y: 8 },
  ],
  constraints: [
    { kind: 5, a: 0 },
    { kind: 5, a: 1 },
    { kind: 1, a: 2, b: 3 },
    { kind: 11, a: 1, b: 2, value: 8 },
  ],
})
const spline = feature({
  name: 'Flare',
  sketch: true,
  shape: 4,
  sketch_op: 6,
  reference: 1,
  guide_edge: 1,
  spline_tangent: 3,
  spline_start: -2,
  spline_end: -1,
})
const solid = feature({ name: 'Casting', profile: 2, depth: 3 })
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-7, a + ' differs from ' + b)
const text = (data: Uint8Array) => new TextDecoder().decode(data)

test('spline slope expressions jointly drive endpoints, solid and exact exports on v1 reload', () => {
  for (const angle of [25, 45, 60]) {
    const source = { ...layout, parameters: 'let flank = ' + angle }
    const shoe = { ...spline, parameters: 'slope_start = -flank\nslope_end = flank' }
    const fs = cad.resolveParameters([source, shoe, solid])
    const doc = readProject(JSON.stringify({ ...empty(), features: fs }))
    const rows = componentPart(doc).features
    assert.equal(rows[1].spline_tangent, 3)
    near(rows[1].slope_start!, -angle)
    near(rows[1].slope_end!, angle)
    assert.deepEqual(cad.analyzeSpline(rows, 1), {
      rank: 10,
      equations: 10,
      internal: 0,
      degrees: 0,
      rigid: 0,
      partial: [],
      redundant: [],
    })
    const profile = cad.resolveSketches(rows)[1]
    const t = Math.tan((angle * Math.PI) / 180)
    const width = 18 + 16 / t
    near(profile.width, width)
    near(profile.length, 8 + 4.5 * t)
    const y = cad.outline(profile, 0)
    for (let k = 0; k <= 48; k++) {
      const u = k / 48
      near(y[k * 3], -9 + 18 * u)
      near(y[k * 3 + 1], -4 - 18 * t * u * (1 - u))
    }
    const body = cad.build(rows)!
    assert.equal(body.topology.euler, 2)
    near(body.volume, 3 * (4 * (width + 18) + 54 * t * (1 - 1 / 2304)))
    assert.match(text(cad.step(body)), /CLOSED_SHELL/)
    assert.ok(cad.stl(body).length > 84)
    assert.match(text(cad.svg(profile)), / C /)
    assert.match(text(cad.dxf(profile)), /0\nSPLINE\n/)
    const copies = [source, shoe, { ...solid, nx: 2, dx: 80 }]
    assert.equal(text(cad.patternSvg(copies)).match(/ C /g)?.length, 2)
    assert.equal(text(cad.patternDxf(copies)).match(/0\nSPLINE\n/g)?.length, 2)
    assert.equal(rows[1].spline_start, -2)
    assert.deepEqual(rows[0].path, layout.path)
  }
})
test('one endpoint can follow a line while the other keeps a handle or a zero slope', () => {
  const one = { ...spline, spline_tangent: 1 }
  const a = cad.resolveSketches([layout, one])[1]
  near(cad.outline(a, 0)[3 * 24 + 1], -4 - 3.375)
  const b = cad.resolveSketches([layout, { ...one, slope_end: 0 }])[1]
  const mid = cad.outline(b, 0)
  near(mid[3 * 24 + 1], -7)
  assert.equal(cad.analyzeSpline([layout, one], 1).degrees, 2)
  const opposite = { ...spline, spline_tangent: 2 }
  const c = cad.outline(cad.resolveSketches([layout, opposite])[1], 0)
  near(c[3 * 24 + 1], -4 - 3.75)
  const closed = { ...layout, path: [...layout.path.slice(1), layout.path[0]], constraints: undefined }
  const last = cad.resolveSketches([closed, { ...spline, guide_edge: 4 }])[1]
  near(last.length, 14)
})
test('mixed arc and spline constraints survive closure, reject tangency to curves and flag conflicts', () => {
  const arc = feature({
    sketch: true,
    shape: 4,
    sketch_op: 5,
    reference: 2,
    guide_edge: 3,
    arc_height: -1,
    radius: 24,
  })
  const rows = [layout, spline, arc, { ...solid, profile: 3 }]
  const profile = cad.resolveSketches(rows)[2]
  const file = text(cad.svg(profile))
  assert.match(file, / C /)
  assert.match(file, / A /)
  assert.equal(cad.build(rows)!.topology.euler, 2)
  assert.throws(() => cad.build([layout, spline, { ...arc, guide_edge: 2 }]), /constraint/)
  const fixed = { ...layout, constraints: layout.path.map((_, a) => ({ kind: 5, a })) }
  assert.throws(() => cad.build([fixed, { ...spline, slope_start: -45 }, solid]), /constraint/)
  for (const patch of [
    { spline_tangent: -1 },
    { spline_tangent: 3.5 },
    { spline_tangent: 4 },
    { slope_start: 90 },
    { slope_end: -90 },
    { slope_end: null },
  ]) {
    const fs = [layout, { ...spline, ...patch }]
    assert.throws(() => readProject(JSON.stringify({ ...empty(), features: fs })))
  }
  assert.throws(() => cad.analyzeSpline([layout], 0))
  assert.throws(() => cad.analyzeSpline([layout, spline], -1))
  assert.throws(() => cad.analyzeArc([layout, spline], 1))
})

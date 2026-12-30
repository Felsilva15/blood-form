import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { startQueries } from '../src/queries.ts'
import { empty, feature, readProject, removeFeature, swapFeatures, type Feature } from '../src/project.ts'

const wasm = readFileSync(new URL('../src/bloodform.wasm', import.meta.url))
const cad = await startEngine(wasm)
const query = await startQueries(wasm)
const p = (x: number, y: number, z = 0) => ({ x, y, z })
const line = feature({ name: 'Route', datum: 39, rail: [p(1, 2), p(16, 22)] })
const elbow = { ...line, rail: [...line.rail, p(0, 34)] }
const helix = feature({ datum: 22, width: 32, pitch: 12, turns: 1.5 })
const pipe = feature({ name: 'Pipe', shell_kind: 45, reference: 1, width: 6, thickness: 1 })
const area = (n: number, outer: number, inner: number) =>
  0.5 * n * Math.sin((2 * Math.PI) / n) * (outer * outer - inner * inner)
const doc = (features: Feature[]) => readProject(JSON.stringify({ ...empty(), features }))
const near = (a: number, b: number, tol = 1e-7) => assert.ok(Math.abs(a - b) < tol, a + ' differs from ' + b)
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes)

test('a straight tube is analytic in its tilted frame with an open bore and two annular ends', () => {
  const fs = doc([line, pipe]).features
  const part = cad.build(fs)!
  assert.equal(part.topology.euler, 0)
  assert.equal(part.topology.shells, 1)
  near(part.analytic!.volume, Math.PI * 5 * 25)
  near(part.analytic!.area, Math.PI * (2 * 5 + 2 * 5 * 25))
  part.analytic!.centroid.forEach((v, i) => near(v, [8.5, 12, 0][i]))
  near(part.volume, area(128, 3, 2) * 25)
  const step = text(cad.step(part))
  assert.match(step, /CYLINDRICAL_SURFACE/)
  assert.match(step, /CLOSED_SHELL/)
  assert.equal((step.match(/CYLINDRICAL_SURFACE/g) ?? []).length, 2)
  for (const [z, d] of [
    [0, 2],
    [2, 0],
    [2.5, -0.5],
    [3, 0],
    [4, 1],
  ]) {
    const q = query.solidPoint(fs, p(8.5, 12, z))
    assert.equal(q.analytic, true)
    near(q.signedDistance, d)
  }
  const moved = cad.build([...fs, feature({ transform: 1, x: 10, angle: 90 })])!
  near(moved.analytic!.volume, part.analytic!.volume)
  near(moved.analytic!.centroid[0], -2)
  near(moved.analytic!.centroid[1], 8.5)
})

test('miters, sampled 3D guides and reversed arcs preserve a single manifold skin and the specified bore', () => {
  const arc = feature({ datum: 40, rail: [p(15, 0), p(0, 15), p(-15, 0)], reverse: true })
  const spline = feature({ datum: 23, rail: [p(0, 0, 30), p(20, 30, 50), p(60, 0, 55)] })
  for (const g of [elbow, helix, spline, arc]) {
    const vertices = cad.curvePaths([g])[0].vertices
    let length = 0
    for (let i = 3; i < vertices.length; i += 3)
      length += Math.hypot(
        vertices[i] - vertices[i - 3],
        vertices[i + 1] - vertices[i - 2],
        vertices[i + 2] - vertices[i - 1],
      )
    for (const thickness of [0, 1]) {
      const part = cad.build(doc([g, { ...pipe, thickness }]).features)!
      assert.ok(!part.analytic)
      assert.equal(part.topology.euler, thickness ? 0 : 2)
      assert.equal(part.topology.shells, 1)
      near(part.volume, length * area(64, 3, thickness ? 2 : 0), 1e-6)
      const step = text(cad.step(part))
      assert.match(step, /CLOSED_SHELL/)
      assert.doesNotMatch(step, /OPEN_SHELL/)
      const stl = cad.stl(part)
      assert.equal(stl.length, 84 + 50 * new DataView(stl.buffer, stl.byteOffset).getUint32(80, true))
    }
  }
})

test('a centerline through stock drives join, cut and common operations with no phantom cylinder recognition', () => {
  const plate = feature({ width: 30, length: 24, depth: 12 })
  const level = feature({ datum: 1, z: 6 })
  const across = { ...line, rail: [p(-30, 0), p(30, 0)], reference: 2 }
  const body = [plate, level, across]
  for (const thickness of [0, 1]) {
    const cutter = { ...pipe, reference: 3, thickness }
    const removed = 30 * area(128, 3, thickness ? 2 : 0)
    for (const [mode, amount] of [
      [{ cut: true }, 8640 - removed],
      [{ intersect: true }, removed],
      [{}, 8640 + removed],
    ] as const) {
      const part = cad.build(doc([...body, { ...cutter, ...mode }]).features)!
      near(part.volume, amount)
      assert.ok(!part.analytic)
      assert.match(text(cad.step(part)), /CLOSED_SHELL/)
    }
  }
  const stock = feature({ shape: 1, width: 40, depth: 20 })
  const skipped = cad.build([stock, { ...line, hidden: true }, { ...pipe, reference: 2 }])!
  near(skipped.analytic!.volume, 8000 * Math.PI)
  const pair = cad.build([stock, { ...line, rail: [p(40, 0), p(50, 0)] }, { ...pipe, reference: 2 }])!
  assert.ok(!pair.analytic)
  assert.equal(pair.topology.shells, 2)
})

test('editing the guide, formulas and suppression follows the original reference across reorder and v1 save', () => {
  const project = doc([line, elbow, { ...pipe, parameters: 'width = 10\nthickness = 1' }])
  const fs = project.features
  swapFeatures(fs, 0, 1)
  assert.equal(fs[2].reference, 2)
  assert.throws(() => removeFeature(project, 1), /pipes/)
  removeFeature(project, 0)
  assert.equal(fs[1].reference, 1)
  near(cad.build(fs)!.analytic!.volume, Math.PI * 9 * 25)
  fs[0].rail[1] = p(31, 42)
  near(cad.build(doc(fs).features)!.analytic!.volume, Math.PI * 9 * 50)
  for (const row of fs) {
    row.hidden = true
    assert.equal(cad.build(fs), null)
    row.hidden = false
  }
  fs[1].parameters = 'width = 10\nthickness = 0'
  near(cad.build(fs)!.analytic!.volume, Math.PI * 25 * 50)
  const configured = {
    ...project,
    configurations: [
      {
        name: 'Narrow',
        overrides: [{ feature: 2, hidden: false, parameters: '', dimensions: { width: 5, thickness: 0.5 } }],
      },
    ],
  }
  assert.deepEqual(readProject(JSON.stringify(configured)).configurations, configured.configurations)
})

test('reject invalid references, collapsed miters, self-contact, tight coils and invalid dimensions', () => {
  for (const bad of [
    { reference: 0 },
    { reference: 2 },
    { reference_b: 1 },
    { cut: true, intersect: true },
    { through: true },
    { rail: line.rail },
    { support: 2 },
  ]) {
    assert.throws(() => doc([line, { ...pipe, ...bad }]))
    assert.throws(() => cad.build([line, { ...pipe, ...bad }]))
  }
  assert.throws(() => cad.build([line, { ...pipe, cut: true }]))
  assert.throws(() => cad.build([feature({ sketch: true }), pipe]))
  assert.throws(() => cad.build([feature({ datum: 3 }), { ...pipe, hidden: true }]))
  for (const bad of [
    { width: 0 },
    { width: -1 },
    { thickness: -1 },
    { thickness: 0.001 },
    { thickness: 3 },
    { thickness: 4 },
    { thickness: 2.9999 },
  ]) {
    assert.throws(() => cad.build([line, { ...pipe, ...bad }]), /open guide/)
  }
  for (const pitch of [1, 5.999, 6]) {
    assert.throws(() => cad.build([{ ...helix, pitch }, pipe]), /open guide/)
  }
  for (const gap of [3, 5.99, 6, 6.001]) {
    const route = { ...line, rail: [p(-10, 0), p(10, 0), p(10, gap), p(-10, gap)] }
    assert.throws(() => cad.build([route, pipe]), /open guide/)
  }
  const narrow = cad.build([line, { ...pipe, width: 0.03, thickness: 0.01 }])!
  near(narrow.analytic!.volume, Math.PI * (0.015 ** 2 - 0.005 ** 2) * 25)
})

test('an oblique run keeps its guide orientation and a later transverse bore exports without slivers', () => {
  for (const thickness of [0, 1]) {
    const fs = [
      line,
      { ...pipe, thickness },
      feature({ shape: 1, width: 2, x: 8.5, y: 12, cut: true, through: true }),
    ]
    const part = cad.build(fs)!
    assert.ok(!part.analytic)
    assert.match(text(cad.step(part)), /CLOSED_SHELL/)
    assert.ok(cad.stl(part).length > 84)
  }
})

test('a sheet intersection and a bridge use their actual endpoints and suppress with their inputs', () => {
  const first = feature({ sketch: true, width: 30, length: 10 })
  const second = feature({ sketch: true, width: 24, length: 20, support: 1, x: 6 })
  const a = feature({ datum: 21, reference: 1 })
  const b = feature({ datum: 21, reference: 2 })
  const section = feature({ datum: 25, reference: 3, reference_b: 4 })
  const path = doc([first, second, a, b, section, { ...pipe, reference: 5 }]).features
  near(cad.build(path)!.analytic!.volume, Math.PI * 5 * 21)
  path[1].x = 10
  near(cad.build(path)!.analytic!.volume, Math.PI * 5 * 17)
  path[0].hidden = true
  assert.equal(cad.build(path), null)
  const start = feature({ datum: 3, x: 10, y: 2, z: 1 })
  const end = feature({ datum: 5, x: 30, y: 12, z: 41, dir_x: 1, dir_z: 0 })
  const bridge = feature({ datum: 24, reference: 1, reference_b: 2, width: 10, length: 10 })
  const rows = doc([start, end, bridge, { ...pipe, reference: 3 }]).features
  const body = cad.build(rows)!
  assert.equal(body.topology.euler, 0)
  body.frames.get(3)!.origin.forEach((v, i) => near(v, [30, 12, 41][i]))
  rows[1].hidden = true
  assert.equal(cad.build(rows), null)
})

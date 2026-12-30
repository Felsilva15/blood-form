import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, type Feature } from '../src/project.ts'

const engine = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
function contour(vertices: number[][]) {
  const path = vertices.map(([x, y]) => ({ x, y }))
  const span = (xs: number[]) => Math.max(...xs) - Math.min(...xs)
  return feature({
    name: 'Angle',
    sketch: true,
    shape: 4,
    path,
    width: span(path.map((p) => p.x)),
    length: span(path.map((p) => p.y)),
  })
}
const base = contour([
  [0, 0],
  [39.9, 0.1],
  [40, 20],
  [0.1, 19.9],
])
const body = feature({ profile: 1, depth: 6 })
function near(a: number, b: number) {
  assert.ok(Math.abs(a - b) < 1e-7, a + ' != ' + b)
}
function apply(f: Feature, groups = 7) {
  const result = engine.autoConstrain([f], 0, { groups })
  return { ...f, path: result.path, constraints: [...(f.constraints ?? []), ...result.additions] }
}

test('inference supports v1 editing, translated solids, export and a second run with no duplicates', () => {
  const sketch = { ...base, x: 100, y: 6 }
  const original = structuredClone(sketch)
  const query = engine.autoConstrain([sketch, body], 0)
  assert.deepEqual(sketch, original)
  assert.deepEqual(
    query.additions.map((r) => r.kind),
    [1, 2, 1, 2],
  )
  near(query.max_shift, Math.hypot(0.05, 0.05))
  const doc = readProject(JSON.stringify({ ...empty(), features: [apply(sketch), body] }))
  assert.deepEqual(engine.autoConstrain(doc.features, 0).additions, [])
  const part = engine.build(doc.features)!
  near(part.volume, 39.9 * 19.9 * 6)
  near(part.centroid[0], 100)
  near(part.centroid[1], 6)
  const text = new TextDecoder().decode(engine.dxf(doc.features[0]))
  const xy = [...text.matchAll(/\n10\n([^\n]+)\n20\n([^\n]+)/g)]
  assert.equal(xy.length, 4)
  near(Number(xy[1][1]) - Number(xy[0][1]), 39.9)
  near(Number(xy[2][2]) - Number(xy[1][2]), 19.9)
  assert.match(new TextDecoder().decode(engine.step(part)), /CLOSED_SHELL/)
  const stl = engine.stl(part)
  assert.equal(stl.length, 84 + 50 * new DataView(stl.buffer, stl.byteOffset).getUint32(80, true))
  doc.features[0].constraints!.push({ kind: 3, a: 0, b: 1, value: 25 })
  near(engine.build(doc.features)!.volume, 25 * 19.9 * 6)
})

test('a rotated rough square gains three relative directions and one independent equality', () => {
  const sketch = contour([
    [0, 0],
    [16, 8.02],
    [8.01, 23.95],
    [-8, 16],
  ])
  const proposal = engine.autoConstrain([sketch], 0)
  assert.deepEqual(
    proposal.additions.map((r) => r.kind),
    [8, 7, 8, 9],
  )
  assert.equal(proposal.report.internal, 1)
  assert.deepEqual(proposal.report.redundant, [])
  const solved = engine.solveSketch(proposal.path, proposal.additions)
  const edges = solved.map((p, i) => [p.x - solved[(i + 1) % 4].x, p.y - solved[(i + 1) % 4].y])
  for (const [i, [x, y]] of edges.entries()) {
    const [u, v] = edges[(i + 1) % 4]
    near(x * u + y * v, 0)
    near(Math.hypot(x, y), Math.hypot(u, v))
  }
  assert.equal(engine.autoConstrain([sketch], 0, { distance: 0, angle: 0 }).additions.length, 0)
  assert.equal(engine.autoConstrain([sketch], 0, { groups: 1 }).additions.length, 0)
  assert.equal(engine.autoConstrain([sketch], 0, { groups: 2 }).additions.length, 3)
  const lengths = engine.autoConstrain([sketch], 0, { groups: 4 })
  assert.ok(lengths.additions.length > 0 && lengths.additions.every((r) => r.kind === 9))
})

test('a narrow notch stays noncollinear when making both edges horizontal would destroy it', () => {
  const notch = contour([
    [0, 0],
    [2, 0.001],
    [4, 0],
    [4, 3],
    [0, 3],
  ])
  const result = apply(notch, 1)
  assert.equal(result.constraints.filter((r) => r.a < 2).length, 1)
  const [a, b, c] = engine.solveSketch(result.path, result.constraints)
  assert.ok((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y) < 0)
  assert.ok(engine.build([result, body])!.volume > 0)
})

test('existing pins, exclusions, inconsistent sketches and parameter expressions remain authoritative', () => {
  const pinned = {
    ...base,
    constraints: [
      { kind: 5, a: 0 },
      { kind: 5, a: 1 },
    ],
  }
  const inferred = apply(pinned)
  assert.deepEqual(inferred.path, base.path)
  assert.equal(inferred.constraints.length, 5)
  assert.deepEqual(engine.solveSketch(inferred.path, inferred.constraints).slice(0, 2), base.path.slice(0, 2))
  const linked = { ...base, parameters: 'dy_1_2 = rise', constraints: [{ kind: 11, a: 0, b: 1, value: 0 }] }
  const datum = feature({ datum: 1, parameters: 'let rise = 0.1' })
  const proposal = engine.autoConstrain([datum, linked], 1)
  assert.equal(proposal.additions.length, 3)
  assert.ok(!proposal.additions.some((r) => r.a === 0))
  assert.throws(() => engine.autoConstrain([{ ...base, parameters: 'width=41' }], 0), /parameter/i)
  assert.throws(() =>
    engine.autoConstrain([{ ...pinned, constraints: [...pinned.constraints, { kind: 1, a: 0, b: 1 }] }], 0),
  )
  for (const f of [
    { ...base, hidden: true },
    { ...base, sketch_op: 1 },
    body,
    contour([
      [0, 0],
      [2, 2],
      [0, 2],
      [2, 0],
    ]),
  ])
    assert.throws(() => engine.autoConstrain([f], 0))
  for (const invalid of [
    { groups: 0 },
    { groups: 8 },
    { distance: -1 },
    { distance: 6 },
    { angle: 11 },
    { angle: NaN },
  ])
    assert.throws(() => engine.autoConstrain([base], 0, invalid))
  assert.throws(() => engine.autoConstrain([base], 1))
})

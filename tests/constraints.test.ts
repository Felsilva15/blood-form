import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject } from '../src/project.ts'

const wasm = readFileSync(new URL('../src/bloodform.wasm', import.meta.url))
const engine = await startEngine(wasm)
const path = [
  { x: 0, y: 0 },
  { x: 17, y: 1 },
  { x: 19, y: 13 },
  { x: 1, y: 11 },
]
const constraints = [
  { kind: 5, a: 0 },
  { kind: 1, a: 0, b: 1 },
  { kind: 2, a: 1, b: 2 },
  { kind: 1, a: 2, b: 3 },
  { kind: 2, a: 3, b: 0 },
  { kind: 3, a: 0, b: 1, value: 20 },
  { kind: 3, a: 1, b: 2, value: 12 },
]
const plate = { ...feature({ name: 'Plate sketch', sketch: true, shape: 4, path, x: 10, y: 6 }), constraints }
const extrude = feature({ profile: 1, depth: 5 })

function near(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 1e-6, 'Expected ' + expected + ', got ' + actual)
}

test('replay uses solved metric dimensions on linked polyline extrusion', () => {
  const solid = engine.build([plate, extrude])!
  near(solid.volume, 1200)
  near(solid.area, 800)
  near(solid.centroid[0], 10)
  near(solid.centroid[1], 6)
  const changed = {
    ...plate,
    constraints: constraints.map((row, i) => (i === 5 ? { ...row, value: 28 } : row)),
  }
  near(engine.build([changed, extrude])!.volume, 1680)
  near(engine.section([plate, extrude], 2, 50)!.volume, 600)
  near(engine.build([plate, extrude], [{ x: 100, y: 0, z: 1, angle: 90 }])!.volume, 1200)
})

test('constraints drive outline, DXF, STL and STEP export', () => {
  const points = engine.outline(plate, 0)
  assert.equal(points.length, 12)
  ;[0, 0, 0, 20, 0, 0, 20, 12, 0, 0, 12, 0].forEach((value, i) => near(points[i], value))
  const dxf = new TextDecoder().decode(engine.dxf(plate))
  const pairs = [...dxf.matchAll(/\n10\n([^\n]+)\n20\n([^\n]+)/g)]
  assert.equal(pairs.length, 4)
  near(Number(pairs[1][1]), 20)
  near(Number(pairs[2][2]), 12)
  const solid = engine.build([plate, extrude])!
  const step = new TextDecoder().decode(engine.step(solid))
  assert.match(step, /CLOSED_SHELL/)
  const stl = engine.stl(solid)
  const count = new DataView(stl.buffer, stl.byteOffset).getUint32(80, true)
  assert.equal(stl.byteLength, 84 + count * 50)
  assert.ok(count >= 12)
})

test('an inconsistent solved sketch cannot become geometry or an exported drawing', () => {
  const invalid = { ...plate, constraints: [...constraints, { kind: 3, a: 0, b: 1, value: 21 }] }
  assert.throws(() => engine.build([invalid, extrude]), /Plate sketch/)
  assert.throws(() => engine.outline(invalid, 0))
  assert.throws(() => engine.dxf(invalid))
})

// Direct ABI tests also cover open sketches which are not extrusion profiles.
const { instance } = await WebAssembly.instantiate(wasm, { env: { cad_receive() {} } })
const abi = instance.exports as unknown as {
  memory: WebAssembly.Memory
  __wasm_call_ctors(): void
  blood_alloc(size: number, alignment: number): number
  blood_free(p: number, size: number): void
  cad_analyze_sketch(p: number, n: number, out: number, size: number): number
  cad_solve_sketch(p: number, n: number, out: number, size: number): number
}
abi.__wasm_call_ctors()
type Relation = { kind: number; a: number; b?: number; c?: number; d?: number; value?: number }
function solve(points: typeof path, relations: Relation[], code = 0, size = 2 * points.length) {
  const raw = new TextEncoder().encode(JSON.stringify({ path: points, constraints: relations }))
  const p = abi.blood_alloc(raw.length, 16)
  const out = abi.blood_alloc(size * 8, 16)
  try {
    new Uint8Array(abi.memory.buffer, p, raw.length).set(raw)
    new Float64Array(abi.memory.buffer, out, size).fill(-123)
    assert.equal(abi.cad_solve_sketch(p, raw.length, out, size), code)
    const result = Array.from(new Float64Array(abi.memory.buffer, out, size))
    if (code) assert.ok(result.every((n) => n === -123))
    return result
  } finally {
    abi.blood_free(out, size * 8)
    abi.blood_free(p, raw.length)
  }
}
test('simultaneous lengths and directions preserve pins and tolerate redundant equations', () => {
  const p = [
    { x: 9, y: 1 },
    { x: 15, y: 11 },
    { x: 4, y: 9 },
    { x: 3, y: 1 },
  ]
  const rows = [
    { kind: 5, a: 0 },
    { kind: 3, a: 0, b: 1, value: 10 },
    { kind: 4, a: 0, b: 1, value: 90 },
    { kind: 8, a: 0, b: 1, c: 1, d: 2 },
    { kind: 9, a: 0, b: 1, c: 1, d: 2 },
    { kind: 7, a: 0, b: 1, c: 2, d: 3 },
    { kind: 1, a: 3, b: 0 },
    { kind: 1, a: 0, b: 3 },
  ]
  const actual = solve(p, rows)
  ;[9, 1, 9, 11, -1, 11, -1, 1].forEach((n, i) => near(actual[i], n))
  assert.deepEqual(actual, solve(p, rows))
})
test('coincidence, midpoint and signed offsets support open sketches', () => {
  const p = [...path, { x: 4, y: 4 }]
  const rows = [
    { kind: 5, a: 0 },
    { kind: 10, a: 0, b: 1, value: -4 },
    { kind: 11, a: 0, b: 1, value: 6 },
    { kind: 12, a: 2, b: 0, c: 1 },
    { kind: 6, a: 2, b: 3 },
    { kind: 6, a: 0, b: 4 },
  ]
  const actual = solve(p, rows)
  ;[0, 0, -4, 6, -2, 3, -2, 3, 0, 0].forEach((n, i) => near(actual[i], n))
})
test('free translations remain unconstrained and a 3-4-5 dimension is solved symmetrically', () => {
  const actual = solve(
    [
      { x: 0, y: 0 },
      { x: 3, y: 4 },
    ],
    [{ kind: 3, a: 0, b: 1, value: 15 }],
  )
  ;[-3, -4, 6, 8].forEach((n, i) => near(actual[i], n))
})
test('invalid references, missing dimensions, collapsed lines, and conflicts fail without partial points', () => {
  solve(path, [{ kind: 1, a: 0, b: 4 }], 35)
  solve(path, [{ kind: 3, a: 0, b: 2 }], 35)
  solve(path, [{ kind: 4, a: 0, b: 2 }], 35)
  solve(path, [{ kind: 3, a: 0, b: 1, value: 0 }], 35)
  solve(path, [{ kind: 8, a: 0, b: 1, c: 2, d: 2 }], 35)
  solve(path, [{ kind: 4, a: 0, b: 1, value: 3 }], 35, 2)
  solve(
    path,
    Array.from({ length: 193 }, () => ({ kind: 5, a: 0 })),
    35,
  )
  solve(path, [{ kind: 13, a: 0, b: 1 }], 35)
  solve([path[0], path[0]], [{ kind: 3, a: 0, b: 1, value: 3 }], 36)
  solve(
    path,
    [
      { kind: 5, a: 0 },
      { kind: 5, a: 1 },
      { kind: 1, a: 0, b: 1 },
    ],
    37,
  )
  solve(
    path,
    [
      { kind: 3, a: 0, b: 1, value: 4 },
      { kind: 3, a: 0, b: 1, value: 5 },
    ],
    37,
  )
})

test('the editor seed and outline preserve clockwise vertex IDs after resizing a polyline', () => {
  const f = feature({
    sketch: true,
    shape: 4,
    width: 40,
    length: 20,
    path: [
      { x: 1, y: 1 },
      { x: 1, y: 2 },
      { x: 4, y: 2 },
      { x: 4, y: 1 },
    ],
  })
  const pts = engine.outline(f, 0)
  ;[-20, -10, 0, -20, 10, 0, 20, 10, 0, 20, -10, 0].forEach((v, i) => near(pts[i], v))
  assert.deepEqual(engine.constraintSeed(f), [
    { x: -20, y: -10 },
    { x: -20, y: 10 },
    { x: 20, y: 10 },
    { x: 20, y: -10 },
  ])
  assert.deepEqual(engine.constraintSeed(plate), path)
})

test('saved turns, offsets and length ratios replay as a closed trapezoidal prism', () => {
  const sketch = feature({
    name: 'Taper',
    sketch: true,
    shape: 4,
    path: [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 18, y: 10 },
      { x: 1, y: 11 },
    ],
    constraints: [
      { kind: 5, a: 0 },
      { kind: 5, a: 1 },
      { kind: 13, a: 0, b: 1, c: 1, d: 2, value: -270 },
      { kind: 16, a: 2, b: 0, c: 1, value: 12 },
      { kind: 7, a: 0, b: 1, c: 2, d: 3 },
      { kind: 17, a: 0, b: 1, c: 2, d: 3, value: 1.25 },
    ],
  })
  const project = readProject(JSON.stringify({ ...empty(), features: [sketch, extrude] }))
  const part = engine.build(project.features)!
  near(part.volume, 1080)
  near(part.area, 432 + 5 * (20 + 12 + 16 + Math.sqrt(160)))
  assert.equal(part.topology.euler, 2)
  const { shells } = engine.boundary(part)
  assert.equal(shells.length, 1)
  assert.equal(shells[0].faces.length, 6)
  const edges = new Set<string>()
  for (const face of shells[0].faces) {
    assert.equal(face.loops.length, 1)
    const ring = face.loops[0]
    assert.equal(new Set(ring).size, 4)
    ring.forEach((a, i) => edges.add(a + ' ' + ring[(i + 1) % ring.length]))
  }
  assert.equal(edges.size, 24)
  for (const edge of edges) assert.ok(edges.has(edge.split(' ').reverse().join(' ')))
  assert.match(new TextDecoder().decode(engine.step(part)), /CLOSED_SHELL/)
  assert.ok(engine.stl(part).length > 84)
  project.features[0].constraints![3].value = 10
  near(engine.build(project.features)!.volume, 900)
})

test('reflection and collinearity work with oblique lines, reversed guides and free endpoints', () => {
  const points = [
    { x: 0, y: 1 },
    { x: 2, y: 3 },
    { x: 1, y: 6 },
    { x: 4, y: 3 },
    { x: 7, y: 9 },
    { x: 4, y: 6 },
  ]
  const refs = [
    { kind: 5, a: 0 },
    { kind: 5, a: 1 },
    { kind: 5, a: 2 },
    { kind: 15, a: 2, b: 3, c: 1, d: 0 },
    { kind: 14, a: 4, b: 5, c: 0, d: 1 },
    { kind: 10, a: 0, b: 4, value: 8 },
    { kind: 10, a: 0, b: 5, value: 3 },
  ]
  const actual = solve(points, refs)
  ;[0, 1, 2, 3, 1, 6, 5, 2, 8, 9, 3, 4].forEach((n, i) => near(actual[i], n))
  assert.deepEqual(actual, solve(points, refs))
})

test('line distance changes sign when the line reverses, with zero meaning on the line', () => {
  const refs = [
    { kind: 5, a: 0 },
    { kind: 5, a: 1 },
  ]
  const points = [
    { x: 2, y: 0 },
    { x: 2, y: 1 },
    { x: 5, y: 7 },
  ]
  for (const [b, c, value, expected] of [
    [0, 1, -7, 9],
    [1, 0, 7, 9],
    [0, 1, 0, 2],
  ]) {
    const actual = solve(points, [...refs, { kind: 16, a: 2, b, c, value }])
    near(actual[4], expected)
    near(actual[5], 7)
  }
})

test('malformed, degenerate and impossible advanced relations leave ABI output untouched', () => {
  const pair = { a: 0, b: 1, c: 2, d: 3 }
  solve(path, [{ kind: 13, ...pair, value: 361 }], 35)
  solve(path, [{ kind: 13, ...pair }], 35)
  solve(path, [{ kind: 14, ...pair, d: 4 }], 35)
  solve(path, [{ kind: 15, ...pair, c: 0 }], 35)
  solve(path, [{ kind: 16, a: 0, b: 1, c: 1, value: 0 }], 35)
  solve(path, [{ kind: 16, a: 0, b: 1, c: 2, value: -40001 }], 35)
  solve(path, [{ kind: 17, ...pair }], 35)
  solve(path, [{ kind: 17, ...pair, value: -1 }], 35)
  solve(path, [{ kind: 18, ...pair }], 35)
  for (const kind of [13, 14, 15, 17]) {
    const relation = { kind, ...pair, value: 1 }
    solve([path[0], ...path.slice(0, 3)], [relation], 36)
    solve([...path.slice(0, 3), path[2]], [relation], 36)
    solve(path, [...path.map((_, a) => ({ kind: 5, a })), relation], 37)
  }
})

test('a solved collinear pair cannot flatten a corner of a closed profile', () => {
  const sketch = feature({
    name: 'Edge turn',
    shape: 4,
    sketch: true,
    path: [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 8, y: 0.2 },
      { x: 7, y: 5 },
      { x: 0, y: 5 },
    ],
    constraints: [
      { kind: 5, a: 0 },
      { kind: 5, a: 1 },
      { kind: 14, a: 0, b: 1, c: 1, d: 2 },
    ],
  })
  near(engine.solveSketch(sketch.path, sketch.constraints)[2].y, 0)
  assert.throws(() => engine.build([sketch, extrude]), /Edge turn/)
  assert.throws(() => engine.outline(sketch, 0))
  assert.throws(() => engine.dxf(sketch))
})

test('sketch diagnostics distinguish shape changes from whole-sketch motions', () => {
  const triangle = [
    { x: 10000, y: -10000 },
    { x: 10003, y: -10000 },
    { x: 10003, y: -9996 },
  ]
  const bars = [
    { kind: 3, a: 0, b: 1, value: 3 },
    { kind: 3, a: 1, b: 2, value: 4 },
    { kind: 3, a: 2, b: 0, value: 5 },
  ]
  const pinned = { kind: 5, a: 0 }
  const level = { kind: 1, a: 0, b: 1 }
  for (const [rules, rigid, internal] of [
    [[], 3, 3],
    [bars.slice(0, 2), 3, 1],
    [bars, 3, 0],
    [[...bars, pinned], 1, 0],
    [[...bars, level], 2, 0],
    [[...bars, pinned, level], 0, 0],
  ] as const) {
    const report = engine.analyzeSketch(triangle, [...rules])
    assert.equal(report.rigid, rigid)
    assert.equal(report.internal, internal)
    assert.equal(report.degrees, rigid + internal)
    assert.equal(report.rank, 6 - rigid - internal)
    assert.equal(report.equations, report.rank)
    assert.deepEqual(report.redundant, [])
    assert.deepEqual(report.partial, [])
  }
  const single = engine.analyzeSketch([triangle[0]])
  assert.equal(single.rigid, 2)
  assert.equal(single.internal, 0)
  const coincident = engine.analyzeSketch(triangle.slice(0, 2), [{ kind: 6, a: 0, b: 1 }])
  assert.equal(coincident.rigid, 2)
  assert.equal(coincident.internal, 0)
})

test('rank counts independent equations in order, including partially dependent pins', () => {
  const points = [
    { x: 0, y: 0 },
    { x: 8, y: 0 },
  ]
  const rules = [
    { kind: 5, a: 0 },
    { kind: 1, a: 0, b: 1 },
    { kind: 5, a: 1 },
    { kind: 5, a: 0 },
    { kind: 4, a: 0, b: 1, value: 0 },
  ]
  assert.deepEqual(engine.analyzeSketch(points, rules), {
    degrees: 0,
    rigid: 0,
    internal: 0,
    rank: 4,
    equations: 8,
    redundant: [3, 4],
    partial: [2],
  })
  assert.throws(() => engine.analyzeSketch(points, [...rules, { kind: 2, a: 0, b: 1 }]), /conflict/)
  assert.throws(() => engine.analyzeSketch(points, [{ kind: 5, a: 2 }]), /Invalid/)
  assert.throws(() => engine.analyzeSketch([points[0], points[0]], [rules[1]]), /degenerate/)
})

test('a short diagnostic buffer gets the required length without a partial report', () => {
  const raw = new TextEncoder().encode(JSON.stringify({ path, constraints }))
  const p = abi.blood_alloc(raw.length, 16)
  const out = abi.blood_alloc(16, 16)
  try {
    new Uint8Array(abi.memory.buffer, p, raw.length).set(raw)
    new Uint8Array(abi.memory.buffer, out, 16).fill(255)
    const count = abi.cad_analyze_sketch(p, raw.length, out, 16)
    assert.ok(count > 16)
    assert.equal(abi.cad_analyze_sketch(p, raw.length - 1, out, 16), -13)
    assert.ok(new Uint8Array(abi.memory.buffer, out, 16).every((byte) => byte === 255))
  } finally {
    abi.blood_free(out, 16)
    abi.blood_free(p, raw.length)
  }
})

test('dimensions address a constraint by type and numbered vertices, surviving unrelated row removal', () => {
  const driven = { ...plate, parameters: 'let span = 28\nlength_1_2 = span\nlength_2_3 = span / 2' }
  const fs = [driven, { ...extrude, parameters: 'depth = span / 7' }]
  near(engine.build(fs)!.volume, 28 * 14 * 4)
  near(engine.build(fs, [{ x: 0, y: 0, z: 0, angle: 0 }])!.volume, 28 * 14 * 4)
  const [cache] = engine.resolveParameters(fs)
  assert.equal(cache.constraints?.[5].value, 28)
  assert.equal(cache.constraints?.[6].value, 14)
  assert.equal(plate.constraints[5].value, 20)
  assert.equal(Object.hasOwn(cache, 'length_1_2'), false)
  const doc = readProject(JSON.stringify({ ...empty(), features: engine.resolveParameters(fs) }))
  near(engine.build(doc.features)!.volume, 1568)
  const solved = engine.resolveSketches(fs)[0]
  const points = engine.outline(solved, 0)
  near(points[3] - points[0], 28)
  near(points[7] - points[4], 14)
  const reordered = { ...driven, constraints: constraints.slice().reverse() }
  near(engine.build([reordered, fs[1]])!.volume, 1568)
  for (const rows of [constraints.slice(0, 6), [...constraints, constraints[5]]]) {
    assert.throws(() => engine.build([{ ...driven, constraints: rows }, extrude]), /parameter/i)
  }
  for (const parameters of [
    'length_1_2 = 0',
    'length_0_1 = 8',
    'length_2_1 = 8',
    'length_1_2 = 3\nlength_1_2 = 4',
  ]) {
    assert.throws(() => engine.build([{ ...plate, parameters }, extrude]))
  }
})

test('orientation, projection, angle, distance and ratio formulas only change existing relation values', () => {
  for (const [kind, key] of [
    [4, 'angle_1_2'],
    [10, 'dx_1_2'],
    [11, 'dy_1_2'],
    [13, 'angle_1_2_3_4'],
    [16, 'distance_1_2_3'],
    [17, 'ratio_1_2_3_4'],
  ] as const) {
    const rule = { kind, a: 0, b: 1, c: 2, d: 3, value: 10 }
    const [row] = engine.resolveParameters([{ ...plate, constraints: [rule], parameters: key + ' = 4 / 2' }])
    assert.deepEqual(row.constraints, [{ ...rule, value: 2 }])
    assert.equal(rule.value, 10)
  }
})

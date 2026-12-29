import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { startEngine } from '../src/engine.ts'
import { feature } from '../src/project.ts'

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

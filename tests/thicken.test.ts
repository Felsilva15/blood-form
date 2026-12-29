import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { startEngine, type Part } from '../src/engine.ts'
import { startQueries, type Surface } from '../src/queries.ts'

const wasm = readFileSync(new URL('../src/bloodform.wasm', import.meta.url))
const engine = await startEngine(wasm)
const queries = await startQueries(wasm)
const p = (x: number, y: number, z = 0) => ({ x, y, z })
const line = { degree: 1, knots: [0, 0, 1, 1] }
const quad = { degree: 2, knots: [0, 0, 0, 1, 1, 1] }
const plane: Surface = { u: line, v: line, points: [p(0, 0), p(12, 0), p(0, 8), p(12, 8)] }
const barrel: Surface = {
  u: quad,
  v: line,
  weights: [1, Math.SQRT1_2, 1, 1, Math.SQRT1_2, 1],
  points: [p(10, 0), p(10, 10), p(0, 10), p(10, 0, 12), p(10, 10, 12), p(0, 10, 12)],
}
const saddle: Surface = {
  u: line,
  v: line,
  points: [p(-10, -10, 3), p(10, -10, -3), p(-10, 10, -3), p(10, 10, 3)],
}
function near(a: number, b: number, tol = 1e-8) {
  assert.ok(Math.abs(a - b) < tol, 'Expected ' + b + ' got ' + a)
}
function verify(part: Part) {
  assert.equal(part.assembly, false)
  assert.equal(part.analytic, null)
  assert.equal(part.topology.euler, 2)
  assert.equal(part.topology.voids, 0)
  assert.equal(part.topology.shells, 1)
  assert.equal(engine.boundary(part).shells.length, 1)
  const text = new TextDecoder().decode(engine.step(part))
  assert.equal(text.match(/=CLOSED_SHELL\(/g)?.length, 1)
  assert.equal(text.match(/=MANIFOLD_SOLID_BREP\(/g)?.length, 1)
  const stl = engine.stl(part)
  assert.equal(stl.byteLength, 84 + 50 * part.mesh.source.length)
  const count = new DataView(stl.buffer, stl.byteOffset, stl.byteLength).getUint32(80, true)
  assert.equal(count, part.mesh.source.length)
}
test('positive, negative and centered sheet thickness have the same volume and different positions', () => {
  for (const [amount, sym, z] of [
    [2, false, 0],
    [-2, false, -2],
    [2, true, -1],
    [-2, true, -1],
  ] as const) {
    const part = engine.thicken(plane, amount, 3, 2, sym)
    verify(part)
    near(part.box.min[2], z)
    near(part.box.max[2], z + 2)
    near(part.volume, 192)
    near(part.area, 272)
    near(part.centroid[2], z + 1)
    assert.equal(part.topology.patches, 6)
    assert.equal(part.mesh.source.length, 44)
  }
})
test('displacement follows the oriented normal in world space on a non-unit parameter domain', () => {
  const sheet = {
    u: { degree: 1, knots: [2, 2, 7, 7] },
    v: { degree: 1, knots: [-3, -3, 5, 5] },
    points: [p(1, 2, 3), p(13, 2, 3), p(1, 6, 6), p(13, 6, 6)],
  }
  const part = engine.thicken(sheet, 5, 1, 1)
  verify(part)
  near(part.volume, 300)
  near(part.centroid[0], 7)
  near(part.centroid[1], 2.5)
  near(part.centroid[2], 6.5)
})
test('a rational cylinder keeps the requested wall distance and converges under refinement', () => {
  const coarse = engine.thicken(barrel, 2, 2, 1)
  near(coarse.volume, 44 * 12 * Math.SQRT1_2)
  verify(coarse)
  const fine = engine.thicken(barrel, 2, 24, 4)
  const target = (44 * 12 * Math.PI) / 4
  assert.ok(Math.abs(fine.volume - target) < 0.001 * target)
  verify(fine)
  near(engine.thicken(barrel, -2, 2, 1).volume, 36 * 12 * Math.SQRT1_2)
  near(engine.thicken(barrel, 2, 2, 1, true).volume, 40 * 12 * Math.SQRT1_2)
})
test('the two skins of a saddle follow the evaluated normal at every grid vertex', () => {
  const part = engine.thicken(saddle, 1.5, 6, 8, true)
  verify(part)
  const xyz = part.mesh.vertProperties
  for (let j = 0; j <= 8; j++)
    for (let i = 0; i <= 6; i++) {
      const at = queries.surface(saddle, i / 6, j / 8)
      for (const [layer, d] of [
        [0, -0.75],
        [1, 0.75],
      ]) {
        const k = (layer * 63 + j * 7 + i) * 3
        near(xyz[k], at.point.x + d * at.normal.x)
        near(xyz[k + 1], at.point.y + d * at.normal.y)
        near(xyz[k + 2], at.point.z + d * at.normal.z)
      }
    }
})
test('refuse a collapsed or inverted offset even when the generated triangles would close', () => {
  for (const d of [-10, -11]) assert.throws(() => engine.thicken(barrel, d, 8, 3), /fold|collapse/i)
  assert.throws(() => engine.thicken(barrel, 20, 8, 3, true), /fold|collapse/i)
})
test('reject invalid control nets, sampling, singular tangents and a corner crease', () => {
  assert.throws(() => engine.thicken(plane, 0), /thickness/i)
  assert.throws(() => engine.thicken(plane, 1, 0, 2), /sampling/i)
  assert.throws(() => engine.thicken(plane, 1, 128, 128), /sampling/i)
  assert.throws(() => engine.thicken({ ...plane, weights: [1, 1, -1, 1] }, 1), /surface/i)
  const pinched = { ...plane, points: [p(0, 0), p(1, 0), p(0, 0), p(1, 1)] }
  assert.throws(() => engine.thicken(pinched, 1), /singular/i)
  const crease = {
    u: { degree: 1, knots: [0, 0, 0.41, 1, 1] },
    v: line,
    points: [p(0, 0), p(10, 0), p(10, 0, 8), p(0, 9), p(10, 9), p(10, 9, 8)],
  }
  assert.throws(() => engine.thicken(crease, 1, 5, 4), /crease/i)
})
test('reject crossed sheets globally and leave the next build independent', () => {
  const crossing = {
    u: { degree: 3, knots: [0, 0, 0, 0, 1, 1, 1, 1] },
    v: line,
    points: [
      p(-20, 0),
      p(40, 35),
      p(-40, 35),
      p(20, 0),
      p(-20, 0, 8),
      p(40, 35, 8),
      p(-40, 35, 8),
      p(20, 0, 8),
    ],
  }
  assert.throws(() => engine.thicken(crossing, 0.1, 36, 3), /intersect/i)
  near(engine.thicken(plane, 1).volume, 96)
})

test('an offset that closes a narrow mouth is rejected even when the source patch is regular', () => {
  const mouth = {
    u: { degree: 3, knots: [0, 0, 0, 0, 1, 1, 1, 1] },
    v: line,
    points: [p(-1, 0), p(-30, 25), p(30, 25), p(1, 0), p(-1, 0, 8), p(-30, 25, 8), p(30, 25, 8), p(1, 0, 8)],
  }
  verify(engine.thicken(mouth, 0.5, 32, 3))
  assert.throws(() => engine.thicken(mouth, 2, 32, 3), /intersect/i)
})
test('a focal point between coarse mesh nodes still invalidates the offset', () => {
  const bowl = {
    u: quad,
    v: line,
    points: [p(-10, 0, 10), p(0, 0, -10), p(10, 0, 10), p(-10, 10, 10), p(0, 10, -10), p(10, 10, 10)],
  }
  assert.throws(() => engine.thicken(bowl, 6, 1, 1), /fold/i)
})
test('a smooth rational join with a repeated knot inserts a shared seam station', () => {
  const w = Math.SQRT1_2
  const arc = {
    u: { degree: 2, knots: [0, 0, 0, 0.5, 0.5, 1, 1, 1] },
    v: line,
    points: [
      p(10, 0),
      p(10, 10),
      p(0, 10),
      p(-10, 10),
      p(-10, 0),
      p(10, 0, 12),
      p(10, 10, 12),
      p(0, 10, 12),
      p(-10, 10, 12),
      p(-10, 0, 12),
    ],
    weights: [1, w, 1, w, 1, 1, w, 1, w, 1],
  }
  const part = engine.thicken(arc, 2, 9, 2)
  verify(part)
  assert.equal(part.mesh.vertProperties.length, 2 * 11 * 3 * 3)
})
test('a coarse grid must not hide a loop in the source surface', () => {
  const hidden = {
    u: { degree: 3, knots: [0, 0, 0, 0, 1, 1, 1, 1] },
    v: line,
    points: [
      p(-20, 0),
      p(40, 35),
      p(-40, 35),
      p(20, 0),
      p(-20, 0, 8),
      p(40, 35, 8),
      p(-40, 35, 8),
      p(20, 0, 8),
    ],
  }
  assert.throws(() => engine.thicken(hidden, 0.1, 1, 1), /intersect|fold/i)
})

test('a sample coincident with an interior knot to machine precision has one vertex', () => {
  const sheet = {
    u: { degree: 1, knots: [0, 0, 0.1 + 0.2, 1, 1] },
    v: line,
    points: [p(0, 0), p(3, 0), p(10, 0), p(0, 8), p(3, 8), p(10, 8)],
  }
  const result = engine.thicken(sheet, 2, 10, 2)
  near(result.volume, 160)
  assert.equal(result.mesh.vertProperties.length, 2 * 11 * 3 * 3)
})

const uv = (u: number, v: number) => ({ u, v })
const boundary = [uv(0, 0), uv(1, 0), uv(1, 1), uv(0, 1)]
const opening = [uv(0.25, 0.25), uv(0.75, 0.25), uv(0.75, 0.75), uv(0.25, 0.75)]
test('a trimmed sheet keeps its through opening and exact planar perimeter for both winding orders', () => {
  for (const loops of [
    [boundary, opening],
    [[...boundary].reverse(), [...opening].reverse()],
  ]) {
    const result = engine.thicken(plane, 2, 6, 4, true, loops)
    near(result.volume, 144)
    near(result.area, 264)
    near(result.centroid[2], 0)
    assert.equal(result.topology.shells, 1)
    assert.equal(result.topology.euler, 0)
    assert.equal(result.topology.voids, 0)
    const patches = engine.boundary(result).shells[0].faces
    assert.equal(patches.filter((face) => face.loops.length === 2).length, 2)
    const step = new TextDecoder().decode(engine.step(result))
    assert.equal(step.match(/=FACE_BOUND\(/g)?.length, 2)
    assert.ok(engine.stl(result).length > 84)
  }
})
test('two holes in a symmetric sheet increase the genus without enclosing additional solids', () => {
  const left = [uv(0.1, 0.2), uv(0.4, 0.2), uv(0.4, 0.8), uv(0.1, 0.8)]
  const right = [uv(0.6, 0.2), uv(0.9, 0.2), uv(0.9, 0.8), uv(0.6, 0.8)]
  const result = engine.thicken(plane, -3, 10, 5, true, [boundary, left, right])
  near(result.volume, 96 * 0.64 * 3)
  near(result.area, 96 * 0.64 * 2 + 3 * (40 + 2 * 2 * (3.6 + 4.8)))
  assert.equal(result.topology.euler, -2)
  assert.equal(result.topology.shells, 1)
  assert.equal(engine.boundary(result).shells[0].faces.filter((f) => f.loops.length === 3).length, 2)
})
test('trimmed cylindrical skins reuse the UV tessellation and the original rational normals', () => {
  const loops = [boundary, opening]
  const original = queries.trimSurface(barrel, loops, 8)
  const part = engine.thicken(barrel, -2, 8, 8, false, loops)
  assert.equal(part.topology.euler, 0)
  assert.equal(part.mesh.vertProperties.length, 2 * original.vertProperties.length)
  const vertices = part.mesh.vertProperties
  const offset = original.vertProperties.length
  for (let i = 0; i < offset; i += 3) {
    near(Math.hypot(vertices[i], vertices[i + 1]), 8)
    near(Math.hypot(vertices[i + offset], vertices[i + 1 + offset]), 10)
    for (let j = 0; j < 3; j++) near(vertices[offset + i + j], original.vertProperties[i + j])
  }
  assert.match(new TextDecoder().decode(engine.step(part)), /CLOSED_SHELL/)
  assert.ok(engine.stl(part).length > 84)
})
test('invalid UV wires and offsets fail without filling the requested opening', () => {
  for (const loops of [
    [],
    [boundary, [uv(0, 0.3), uv(0.1, 0.3), uv(0.1, 0.4)]],
    [opening, boundary],
    [boundary, opening, opening],
  ]) {
    assert.throws(() => engine.thicken(plane, 2, 4, 4, false, loops), /trim|surface/i)
  }
  assert.throws(() => engine.thicken(barrel, -10, 8, 8, false, [boundary, opening]), /fold|collapse/i)
})

test('a nonrectangular outer trim and triangular hole use the true knot domain', () => {
  const sheet = { ...plane, u: { degree: 1, knots: [-1, -1, 9, 9] }, v: { degree: 1, knots: [2, 2, 12, 12] } }
  const rim = [uv(-1, 2), uv(9, 2), uv(9, 6), uv(3, 6), uv(3, 12), uv(-1, 12)]
  const bore = [uv(0, 3), uv(2, 3), uv(0, 5)]
  const part = engine.thicken(sheet, -2, 10, 10, false, [rim, bore])
  near(part.volume, 2 * 96 * 0.62)
  near(part.centroid[2], -1)
  assert.equal(part.topology.euler, 0)
  const boundary = engine.boundary(part)
  assert.equal(boundary.shells.length, 1)
  assert.equal(boundary.shells[0].faces.filter((f) => f.loops.length === 2).length, 2)
  const step = new TextDecoder().decode(engine.step(part))
  const uses = new Map<string, string>()
  for (const [, id, flag] of step.matchAll(/=ORIENTED_EDGE\('',\*,\*,(#\d+),\.([TF])\.\)/g))
    uses.set(id, (uses.get(id) ?? '') + flag)
  assert.ok(uses.size > 0)
  for (const flags of uses.values()) assert.match(flags, /^(FT|TF)$/)
  assert.ok(engine.stl(part).length > 84)
})
test('a trim may exclude the focal region of an otherwise valid source', () => {
  const bowl = {
    u: quad,
    v: line,
    points: [p(-10, 0, 10), p(0, 0, -10), p(10, 0, 10), p(-10, 10, 10), p(0, 10, -10), p(10, 10, 10)],
  }
  const left = [uv(0, 0), uv(0.2, 0), uv(0.2, 1), uv(0, 1)]
  assert.throws(() => engine.thicken(bowl, 6, 8, 5, false, [boundary]), /fold/)
  verify(engine.thicken(bowl, 6, 8, 5, false, [left]))
})

test('trimmed mode rejects unresolved sampling and openings crossing the support boundary', () => {
  const beyond = [uv(0.6, 0.1), uv(0.6, 0.3), uv(1.1, 0.3), uv(1.1, 0.1)]
  assert.throws(() => engine.thicken(plane, 1, 8, 8, false, [boundary, beyond]), /surface|trim/i)
  assert.throws(() => engine.thicken(plane, 1, 41, 1, false, [boundary]), /sampling/i)
})

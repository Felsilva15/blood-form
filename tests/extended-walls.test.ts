import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { feature } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const plate = feature({ width: 40, length: 30, depth: 8 })
const opening = feature({ width: 10, length: 8, cut: true, reference: 1, through: true })
const elbow = feature({
  width: 40,
  length: 30,
  depth: 8,
  shape: 4,
  path: [
    [0, 0],
    [40, 0],
    [40, 10],
    [10, 10],
    [10, 30],
    [0, 30],
  ].map(([x, y]) => ({ x, y })),
})
const near = (actual: number, expected: number, eps = 1e-7) =>
  assert.ok(Math.abs(actual - expected) < eps, actual + ' vs ' + expected)

// Independent binary STL check. Work from the serialized float coordinates,
// pair oriented half-edges and integrate signed tetrahedra from the origin.
function checkFile(bytes: Uint8Array, expected: number, euler: number) {
  const file = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const triangles = file.getUint32(80, true)
  assert.equal(84 + 50 * triangles, bytes.length)
  const vertices = new Set<string>(),
    edges = new Set<string>()
  let volume = 0
  for (let k = 0; k < triangles; k++) {
    const [a, b, c] = [0, 1, 2].map((i) =>
      [0, 1, 2].map((j) => file.getFloat32(96 + 50 * k + 12 * i + 4 * j, true)),
    )
    for (const [p, q] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      const v = p.join(),
        w = q.join()
      vertices.add(v)
      assert.notEqual(v, w)
      assert(!edges.has(v + '|' + w))
      edges.add(v + '|' + w)
    }
    volume +=
      (a[0] * (b[1] * c[2] - b[2] * c[1]) +
        a[1] * (b[2] * c[0] - b[0] * c[2]) +
        a[2] * (b[0] * c[1] - b[1] * c[0])) /
      6
  }
  for (const edge of edges) assert(edges.has(edge.split('|').reverse().join('|')))
  assert.equal(vertices.size - edges.size / 2 + triangles, euler)
  near(volume, expected, 0.002)
}

test('unequal pocket bevels distinguish a lip that removes material from a floor that retains it', () => {
  const pocket = { ...opening, through: false, depth: 5 }
  for (const edge of [1, 101]) {
    const bevel = feature({ dress: 2, reference: 2, edge, bevel: 1, second_bevel: 2 })
    const part = cad.build([plate, pocket, bevel])!
    const expected = 9200 + (edge === 1 ? -10 : 10)
    near(part.volume, expected)
    checkFile(cad.stl(part), expected, 2)
    assert.throws(() => cad.build([plate, pocket, { ...bevel, second_bevel: 20 }]))
  }
})

test('a tapered through-cut corner uses the ends of the stock and refuses a tangent opposite wall', () => {
  const blend = feature({ dress: 1, reference: 2, edge: 201, radius: 1, end_radius: 3 })
  const part = cad.build([plate, opening, blend])!
  const expected = 8960 + ((1 - 16 * Math.sin(Math.PI / 64)) * 8 * 13) / 3
  near(part.volume, expected)
  checkFile(cad.stl(part), expected, 0)
  assert.throws(() => cad.build([plate, opening, { ...blend, end_radius: 8 }]))
  assert.throws(() => cad.build([plate, opening, { ...blend, edge: 101 }]))
})

test('an open or sealed thin shell leaves two internal sleeves and refuses touching offsets', () => {
  const pair = { ...opening, width: 8, length: 6, nx: 2, dx: 20 }
  for (const side of [0, 1, 2]) {
    const shell = feature({ shell_kind: side ? 2 : 4, open_face: side, thickness: 0.5 })
    const part = cad.build([plate, pair, shell])!
    const expected = 8832 - (39 * 29 - 2 * 9 * 7) * (side ? 7.5 : 7)
    near(part.volume, expected)
    assert.equal(part.topology.voids, side ? 0 : 1)
    checkFile(cad.stl(part), expected, side ? -2 : -4)
    const step = new TextDecoder().decode(cad.step(part))
    assert.equal(step.match(/=CLOSED_SHELL\(/g)?.length, side ? 1 : 2)
    assert.equal(step.includes('BREP_WITH_VOIDS'), !side)
    assert.throws(() => cad.build([plate, pair, { ...shell, thickness: 3 }]))
    assert.throws(() => cad.build([plate, { ...pair, dx: 9 }, shell]))
    assert.throws(() => cad.build([plate, { ...pair, shape: 1 }, shell]))
    near(cad.build([plate, pair, shell])!.volume, expected)
  }
})

test('an inside wall edit preserves neighboring faces for draft, sketch and cut', () => {
  const slide = feature({ shell_kind: 11, face: 14, reference: 1, thickness: 2 })
  const moved = cad.build([elbow, slide])!
  near(moved.volume, 5120)
  const taper = feature({ shell_kind: 46, angle: 45, opening_faces: [{ reference: 2, face: 1 }] })
  const part = cad.build([elbow, slide, taper])!
  near(part.volume, 4480)
  checkFile(cad.stl(part), 4480, 2)
  const sketch = feature({ sketch: true, reference: 3, face: 1, width: 2, length: 2 })
  const cut = feature({ profile: 4, cut: true, depth: 1 })
  near(cad.build([elbow, slide, taper, sketch, cut])!.volume, 4476)
  assert.throws(() => cad.build([elbow, { ...slide, thickness: -10 }]))
  assert.throws(() => cad.build([elbow, slide, { ...taper, angle: 60 }]))
})

test('inclined replacement of an L-shaped cap follows the datum and keeps the footprint', () => {
  const target = feature({ datum: 5, z: 12, dir_y: 1, dir_z: 4 })
  const seat = feature({ shell_kind: 12, reference: 1, face: 1, reference_b: 2 })
  const part = cad.build([elbow, target, seat])!
  near(part.volume, 7950)
  near(part.box.max[2], 15.75)
  checkFile(cad.stl(part), 7950, 2)
  near(cad.build([elbow, { ...target, z: 10 }, seat])!.volume, 6750)
  assert.throws(() => cad.build([elbow, { ...target, z: 3.75 }, seat]))
})

test('aligned sleeves carry distinct sketch origins through a pitch change', () => {
  const shell = feature({ shell_kind: 2, open_face: 1, thickness: 0.5 })
  const left = feature({ sketch: true, reference: 3, face: 15, width: 2, length: 2 })
  for (const dx of [20, 14]) {
    const pair = { ...opening, width: 8, length: 6, nx: 2, dx }
    const body = cad.build([plate, pair, shell, left, { ...left, face: 19 }])!
    near(body.frames.get(3)!.origin[0], -dx / 2)
    near(body.frames.get(4)!.origin[0], dx / 2)
    for (const slot of [3, 4]) near(body.frames.get(slot)!.origin[1], 3.5)
  }
})

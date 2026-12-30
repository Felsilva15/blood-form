import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { feature } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const cube = feature({ width: 20, length: 20, depth: 20 })
const plane = feature({ datum: 1, z: 8 })
const diagonal = feature({ datum: 5, dir_x: 1, dir_y: 1, dir_z: 0, z: 10 })
const trim = feature({ shell_kind: 23, reference: 2, open_face: 1 })
const large = feature({ width: 10000, length: 10000, depth: 10000 })
const scale = feature({ transform: 3, factor: 10000 })
const near = (a: number, b: number) =>
  assert(Math.abs(a - b) <= 1e-10 * Math.max(1, Math.abs(b)), a + ' differs from ' + b)

test('a trim cannot conceal a non-manifold source on the discarded side', () => {
  const touching = [cube, { ...cube, x: 20, y: 20, z: 10 }]
  assert.throws(() => cad.build(touching), /manifold/)
  assert.throws(() => cad.split(touching, { x: 0, y: 0, z: 8 }, { x: 0, y: 0, z: 1 }), /manifold/)
  assert.throws(() => cad.build([...touching, plane, { ...trim, reference: 3 }]), /manifold/)
})

test('scaling after a diagonal trim does not pull the cap away from the retained faces', () => {
  for (const open_face of [1, 2]) {
    const half = { ...trim, open_face }
    const after = cad.build([large, diagonal, half, scale])!
    const before = cad.build([large, scale, diagonal, { ...half, reference: 3 }])!
    for (const p of [after, before]) {
      near(p.volume, 5e23)
      assert.equal(p.topology.euler, 2)
      assert.equal(p.topology.patches, 5)
      assert(cad.step(p).length > 0)
    }
  }
})

test('a three-axis diagonal trim at the source scale bound and its split agree', () => {
  const rows = [large, scale]
  const datum = { ...diagonal, z: 0, dir_z: 1 }
  const p = cad.build([...rows, datum, { ...trim, reference: 3 }])!
  const { negative, positive } = cad.split(rows, { x: 0, y: 0, z: 0 }, { x: 1, y: 1, z: 1 })
  near(p.volume, 1e24 / 6)
  near(negative.volume, p.volume)
  near(positive.volume, (1e24 * 5) / 6)
  assert.equal(p.topology.euler, 2)
  assert(cad.step(p).length > 0)
})

test('a cap sketch follows the retained side and turns inactive with the plane', () => {
  const sketch = feature({ sketch: true, width: 5, length: 5, reference: 3, face: 1 })
  const boss = feature({ profile: 4, depth: 2 })
  for (const open_face of [1, 2]) {
    const p = cad.build([cube, diagonal, { ...trim, open_face }, sketch, boss])!
    const face = p.frames.get(3)!
    const sign = open_face === 1 ? 1 : -1
    near(face.normal[0], sign * Math.SQRT1_2)
    near(face.normal[1], sign * Math.SQRT1_2)
    near(p.volume, 4050)
    assert.equal(p.topology.euler, 2)
  }
  const inactive = cad.build([cube, { ...diagonal, hidden: true }, trim, sketch, boss])!
  assert.deepEqual([...inactive.inactive], [2, 3, 4])
  near(inactive.volume, 8000)
})

test('a through cut and rigid transform preserve a trimmed partition for later edits', () => {
  const hole = feature({ width: 4, length: 4, x: -5, y: -5, cut: true, through: true })
  const move = feature({ transform: 1, x: 20, y: 10, z: 2, angle: 90 })
  const p = cad.build([cube, diagonal, trim, hole, move])!
  near(p.volume, 3680)
  assert.equal(p.topology.euler, 0)
  const restored = cad.build([
    cube,
    diagonal,
    trim,
    hole,
    move,
    feature({ width: 4, length: 4, x: 25, y: 5, z: 2, depth: 20 }),
  ])!
  near(restored.volume, 4000)
  assert.equal(restored.topology.euler, 2)
})

test('trimming invalidates drilled, rounded and intersecting-cylinder recognition only while active', () => {
  const cylinder = feature({ shape: 1, width: 14, depth: 20 })
  for (const source of [
    [cube, feature({ shape: 1, width: 6, cut: true, through: true })],
    [cube, feature({ dress: 1, edge: 300, reference: 1, radius: 2 })],
    [cylinder, { ...cylinder, x: 5 }],
  ]) {
    const operation = { ...trim, reference: 3 }
    const lost = cad.build([...source, { ...plane, hidden: true }, operation])!
    assert(lost.analytic)
    const cut = cad.build([...source, plane, operation])!
    assert.equal(cut.analytic, null)
    assert.doesNotMatch(new TextDecoder().decode(cad.step(cut)), /CYLINDRICAL_SURFACE|SPHERICAL_SURFACE/)
  }
})

test('a grazing section at the coordinate limit has a closed cap and retains the shallow wedge', () => {
  const shallow = { ...diagonal, z: 0, dir_x: 4, dir_y: 2, dir_z: 10000 }
  const p = cad.build([large, scale, shallow, { ...trim, reference: 3 }])!
  // In unit coordinates, integrating max(0,-4x-2y) over a centered square gives 13/24.
  near(p.volume, (1e24 * 13) / 240000)
  assert.equal(p.topology.euler, 2)
  assert.equal(p.topology.patches, 5)
  assert(cad.step(p).length > 0)
})

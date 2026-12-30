import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature, type Feature } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-6, a + ' vs ' + b)
const block = feature({ width: 60, length: 40, depth: 20 })
const scale = feature({ transform: 5, dir_x: 1.5, dir_y: 0.25, dir_z: 2 })
const doc = (features: Feature[]) => readProject(JSON.stringify({ ...empty(), features }))

function build(features: Feature[]) {
  const part = cad.build(doc(features).features)!
  const text = new TextDecoder().decode(cad.step(part))
  assert.match(text, /CLOSED_SHELL/)
  assert.doesNotMatch(text, /NaN|Infinity/)
  assert.equal(cad.stl(part).length, 84 + (part.mesh.triVerts.length * 50) / 3)
  return part
}

test('signed rotations before axis scaling preserve the determinant and closed volume including through holes', () => {
  const holes = feature({ cut: true, through: true, width: 6, length: 8, nx: 2, dx: 30 })
  for (const angle of [0, 34, -60, 90, 180]) {
    const move = feature({ transform: 1, dir_x: 1, dir_y: 2, dir_z: 3, angle, x: 17, y: 29, z: -11 })
    const placement = feature({ datum: 3, x: 9, y: 6, z: -7 })
    const row = { ...scale, reference: 4, parameters: 'let sx = 1.8\ndir_x = sx\ndir_y = 0.8\ndir_z = 1.4' }
    const part = build([block, holes, move, placement, row])
    near(part.volume, (60 * 40 - 2 * 6 * 8) * 20 * 1.8 * 0.8 * 1.4)
    assert.equal(part.topology.euler, -2)
    // Rotate the original centroid at (0,0,10) before scaling about the linked point.
    const t = (angle * Math.PI) / 180
    const x = 17 + 10 * ((2 * Math.sin(t)) / Math.sqrt(14) + (3 * (1 - Math.cos(t))) / 14)
    near(part.centroid[0], 9 + 1.8 * (x - 9))
    const off = build([block, holes, move, { ...placement, hidden: true }, row])
    assert(off.inactive.has(4))
    near(off.volume, (60 * 40 - 2 * 6 * 8) * 20)
    assert.throws(() => removeFeature(doc([block, holes, move, placement, row]), 3), /dependent/)
  }
})

test('a scaled copy can be joined, intersected or cut, and stationary references remain usable', () => {
  const copy = { ...scale, keep: true, dir_x: 0.5, dir_z: 2 }
  for (const [op, fraction] of [
    [{}, 1.125],
    [{ intersect: true }, 0.125],
    [{ cut: true }, 0.875],
  ] as const) {
    const result = build([block, { ...copy, ...op }])
    near(result.volume, 48000 * fraction)
  }
})

test('elliptical bores drop circular recognition while equal factors preserve analytic dimensions', () => {
  const plate = [block, feature({ shape: 1, width: 8, cut: true, through: true })]
  const a = build([...plate, scale])
  assert.equal(a.analytic, null)
  assert.doesNotMatch(new TextDecoder().decode(cad.step(a)), /CYLINDRICAL_SURFACE/)
  near(a.volume, (2400 - 64 * 16 * Math.sin(Math.PI / 64)) * 20 * 0.75)
  const b = build([...plate, { ...scale, dir_x: 2, dir_y: 2 }])
  near(b.analytic!.volume, (2400 - Math.PI * 16) * 20 * 8)
  const bore = feature({ shape: 1, width: 14, depth: 8 })
  const first = build([bore, { ...scale, dir_x: 1, dir_y: 2 }])
  assert.equal(first.analytic, null)
})

test('axis scaling refuses collapsed scales and mixed commands', () => {
  for (const props of [
    { dir_x: 0 },
    { dir_y: -1 },
    { dir_z: 10001 },
    { reference: 1 },
    { angle: 30 },
    { x: 15 },
    { factor: 2 },
    { cut: true },
    { support: 1 },
  ]) {
    assert.throws(() => cad.build([block, { ...scale, ...props }]), /positive scale factors/)
  }
})

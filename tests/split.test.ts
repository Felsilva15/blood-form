import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { feature } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const box = feature({ width: 20, length: 20, depth: 20 })
const origin = { x: 0, y: 0, z: 10 }
const direction = { x: 1, y: 0, z: 0 }
const up = { x: 0, y: 0, z: 1 }
const close = (a: number, b: number) => assert(Math.abs(a - b) < 1e-7, a + ' vs ' + b)

test('a plane through two opposite edges gives two closed triangular prisms with opposite caps', () => {
  const result = cad.split([box], origin, { x: 2, y: 2, z: 0 })
  for (const [solid, sign] of [
    [result.negative, -1],
    [result.positive, 1],
  ] as const) {
    close(solid.volume, 4000)
    close(solid.centroid[0], (sign * 10) / 3)
    close(solid.centroid[1], (sign * 10) / 3)
    assert.equal(solid.topology.patches, 5)
    const skin = cad.boundary(solid).shells[0]
    const cap = skin.faces.find((f) => Math.abs(f.normal.x) > 0.5 && Math.abs(f.normal.y) > 0.5)!
    close(cap.normal.x, -sign * Math.SQRT1_2)
    assert.equal(cap.loops.length, 1)
    assert(cad.stl(solid).length > 84)
    assert(new TextDecoder().decode(cad.step(solid)).includes('=CLOSED_SHELL('))
  }
})

test('split caps preserve through holes and open a sealed void', () => {
  const hole = feature({ shape: 1, width: 8, cut: true, through: true })
  const block = cad.build([box, hole])!
  const { negative, positive } = cad.split([box, hole], { ...origin, z: 7 }, up)
  close(negative.volume, block.volume * 0.35)
  close(negative.volume + positive.volume, block.volume)
  for (const half of [negative, positive]) {
    assert.equal(half.topology.euler, 0)
    assert.equal(cad.boundary(half).shells[0].faces.filter((f) => f.loops.length === 2).length, 2)
  }
  const cavity = feature({ width: 10, length: 10, depth: 10, z: 15, cut: true })
  const halves = cad.split([box, cavity], origin, { x: 1, y: 2, z: -3 })
  for (const half of [halves.negative, halves.positive]) {
    close(half.volume, 3500)
    assert.equal(half.topology.voids, 0)
    assert.equal(half.topology.euler, 2)
    assert(cad.step(half).length > 0)
  }
})

test('plane split rejects a tangent, a gap between shells, a degenerate normal, and an invalid part', () => {
  for (const x of [10, 11])
    assert.throws(() => cad.split([box], { ...origin, x }, direction), /split|interior/i)
  assert.throws(
    () =>
      cad.split(
        [
          { ...box, x: -20 },
          { ...box, x: 20 },
        ],
        origin,
        direction,
      ),
    /split|interior/i,
  )
  assert.throws(() => cad.split([box], origin, { x: 0, y: 0, z: 0 }), /normal/i)
  assert.throws(() => cad.split([box], { ...origin, z: NaN }, up))
  assert.throws(() => cad.split([], origin, up))
  assert.throws(() => cad.split([box, { ...box, x: 20, y: 20 }], origin, direction), /manifold/)
})

test('fractional splits interpolate along the projected solid extent even off the origin', () => {
  const oblique = { x: 1, y: 1, z: 0 }
  const shifted = { ...box, x: 1700, y: -2100, z: -6 }
  const { negative, positive } = cad.splitAt([shifted], oblique, 25)
  close(negative.volume, 1000)
  close(positive.volume, 7000)
  assert.throws(() => cad.splitAt([shifted], oblique, 0), /percent/)
  assert.throws(() => cad.splitAt([shifted], oblique, 100), /percent/)
  assert.throws(() => cad.splitAt([shifted], oblique, NaN))
})

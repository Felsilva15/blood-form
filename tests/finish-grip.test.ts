import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { feature } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))

test('the round on a rotated top edge returns its contact point and outward 3D normal', () => {
  const stock = feature({ width: 60, length: 60, depth: 40, angle: 30 })
  const round = feature({ dress: 1, reference: 1, edge: 1, radius: 12 })
  const { mesh } = cad.build([stock, round])!
  // The original top/back edge has been rotated by 30 degrees about Z.
  const seed = [-15, 15 * Math.sqrt(3), 40]
  const grip = cad.finishGrip(mesh, 1, seed)
  assert.ok(grip)
  const c = 18 + 12 * Math.SQRT1_2
  const expected = [
    -c / 2,
    (c * Math.sqrt(3)) / 2,
    28 + 12 * Math.SQRT1_2,
    -Math.SQRT1_2 / 2,
    Math.sqrt(3 / 8),
    Math.SQRT1_2,
  ]
  for (const [i, value] of expected.entries()) assert.ok(Math.abs(grip[i] - value) < 1e-6, String(grip))
  assert.equal(cad.finishGrip(mesh, 2, seed), undefined)
})

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { feature } from '../src/project.ts'
import { startEngine } from '../src/engine.ts'
const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
test('a suppressed alignment target preserves the rounded block when Keep original is checked', () => {
  const body = [
    feature({ width: 20, length: 20, depth: 10 }),
    feature({ dress: 1, reference: 1, edge: 300, radius: 2 }),
  ]
  const source = feature({ datum: 1, z: 5 })
  const target = feature({ datum: 1, z: 60, support: 2 })
  const align = feature({ transform: 4, reference: 3, reference_b: 4, keep: true })
  const before = cad.build(body)!
  assert.ok(before.analytic)
  for (const index of [3, 2]) {
    const rows = [...body, source, target, align]
    rows[index] = { ...rows[index], hidden: true }
    const part = cad.build(rows)!
    assert.ok(part.inactive.has(4))
    assert.deepEqual(part.box, before.box)
    assert.deepEqual(part.analytic, before.analytic)
    assert.match(new TextDecoder().decode(cad.step(part)), /SPHERICAL_SURFACE/)
  }
  const copied = cad.build([...body, source, target, align])!
  assert.equal(copied.analytic, null)
  assert.equal(copied.topology.shells, 2)
})

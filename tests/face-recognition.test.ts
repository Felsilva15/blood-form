import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { feature } from '../src/project.ts'

const engine = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const stock = feature({ width: 40, length: 20, depth: 10 })
const drill = feature({ shape: 1, width: 8, cut: true, depth: 4, z: 10 })
const pull = feature({ shell_kind: 39, reference: 2, face: 1, thickness: -6 })
const transform = feature({ shell_kind: 40, reference: 3, face: 1, z: 1 })

test('pressing a blind floor through the opposite skin exports the open hole', () => {
  for (const shape of [0, 1]) {
    const base = { ...stock, shape }
    const open = engine.build([base, { ...drill, through: true }])!
    for (const thickness of [-6, -7]) {
      const part = engine.build([base, drill, { ...pull, thickness }])!
      assert.equal(part.frames.get(2)!.error, 25)
      assert.equal(part.inactive.size, 0)
      assert.equal(part.topology.euler, 0)
      assert.ok(Math.abs(part.volume - open.volume) < 1e-6)
      assert.equal(part.analytic, null)
      const step = new TextDecoder().decode(engine.step(part))
      assert.match(step, /=CLOSED_SHELL\(/)
      assert.doesNotMatch(step, /=CYLINDRICAL_SURFACE\(/)
    }
  }
})

test('inactive face edits leave exact holes and curved intersections intact', () => {
  const cylinder = { ...stock, shape: 1 }
  for (const rows of [
    [stock, drill],
    [cylinder, { ...cylinder, x: 12 }],
  ]) {
    const baseline = engine.build(rows)!
    assert.ok(baseline.analytic)
    for (const edit of [transform, { ...pull, reference: 3 }]) {
      const part = engine.build([...rows, { ...pull, hidden: true }, edit, { ...edit, reference: 4 }])!
      assert.deepEqual([...part.inactive], [3, 4])
      assert.deepEqual(part.analytic, baseline.analytic)
      assert.match(new TextDecoder().decode(engine.step(part)), /=CYLINDRICAL_SURFACE\(/)
    }
  }
})

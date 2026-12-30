import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { feature } from '../src/project.ts'

const engine = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const base = feature({ width: 20, length: 12, depth: 5 })
const window = feature({ width: 6, length: 4, cut: true, through: true })
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-7, a + ' vs ' + b)

test('comparison separates moved material from changes in total volume, even with equal totals', () => {
  const compare = engine.compareParts
  const moved = { ...base, x: 5 }
  assert.deepEqual(compare([base], [moved]), [1200, 1200, 900, 300, 300, 0, 0])
  assert.deepEqual(compare([base], [base]), [1200, 1200, 1200, 0, 0, 0, 0])
  for (const x of [20, 25])
    assert.deepEqual(compare([base], [{ ...base, x }]), [1200, 1200, 0, 1200, 1200, 0, 0])
  const old = [base, window]
  assert.deepEqual(compare(old, [base]), [1080, 1200, 1080, 0, 120, 120, 0])
  assert.deepEqual(compare([base], old), [1200, 1080, 1080, 120, 0, -120, 0])
})
test('parallel round stock and spheres compare using true volumes while mixed parts use one faceted basis', () => {
  const round = feature({ shape: 1, width: 10, depth: 5 })
  const second = { ...round, z: 2 }
  const [a, b, c, d, e, delta, exact] = engine.compareParts([round], [second])
  near(a, 125 * Math.PI)
  near(b, a)
  near(c, 75 * Math.PI)
  near(d, 50 * Math.PI)
  near(e, d)
  near(delta, 0)
  assert.equal(exact, 1)
  const ball = feature({ shape: 7, width: 10 })
  const spheres = engine.compareParts([ball], [{ ...ball, x: 5 }])
  near(spheres[2], (Math.PI * (20 + 5) * 25) / 12)
  assert.equal(spheres[6], 1)
  const mixed = engine.compareParts([base], [round])
  near(mixed[2], engine.build([round])!.volume)
  near(mixed[2], mixed[1])
  near(mixed[4], 0)
  assert.equal(mixed[6], 0)
})
test('malformed and empty comparisons fail without disturbing the current output', () => {
  const part = engine.build([base])!
  // File header timestamps change on every download.
  const data = () => new TextDecoder().decode(engine.step(part)).split('DATA;')[1]
  const original = data()
  assert.match(original, /BREP/)
  assert.throws(() => engine.compareParts([base], []), /closed solids/)
  assert.throws(() => engine.compareParts([{ ...base, width: -20 }], [base]))
  assert.throws(() => engine.compareParts([base], [{ ...base, hidden: true }]))
  assert.equal(engine.compareParts([base], [base, window])[3], 120)
  assert.equal(data(), original)
})

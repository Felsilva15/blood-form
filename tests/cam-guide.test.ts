import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
const engine = await startEngine(await readFile('src/bloodform.wasm'))
const guide = JSON.parse(await readFile('examples/cam/guide.json', 'utf8'))

test('independent forward samples stay inside the reported center error between head positions', () => {
  const report = engine.guideCam(JSON.stringify(guide))
  assert.equal(report.qualified, false)
  assert.ok(report.moves.length > 20)
  const rad = Math.PI / 180
  for (let n = 1; n < report.moves.length; n++) {
    const m = report.moves[n],
      prev = report.moves[n - 1]
    assert.ok(m.error <= guide.tolerance)
    for (let j = 1; j < 16; j++) {
      const lerp = (x: number, y: number) => x + ((y - x) * j) / 16
      const b = lerp(prev.b, m.b) * rad,
        c = lerp(prev.c, m.c) * rad
      const gauge = guide.reach + guide.length
      const d = [Math.sin(b) * Math.cos(c), Math.sin(b) * Math.sin(c), Math.cos(b)]
      const delta = (['x', 'y', 'z'] as const).map(
        (k, i) => lerp(prev.pivot[k], m.pivot[k]) - gauge * d[i] - lerp(prev.center[k], m.center[k]),
      )
      assert.ok(Math.hypot(...delta) <= m.error + 1e-7)
    }
  }
  assert.throws(
    () => engine.guideCam(JSON.stringify({ ...guide, curve: [guide.curve[0], guide.curve[2]] })),
    /branch/,
  )
})

test('wrapped development preserves the synchronized feed at the seam', async () => {
  const r = engine.guideCam(await readFile('examples/cam/wrap.json', 'utf8'))
  assert.ok(r.moves[1].c < 180 && r.moves[2].c > 180)
  assert.equal(r.moves[2].seconds, 2.5)
})

test('varying tilt pocket checks crest, floor, untouched perimeter and a protected rib', async () => {
  const request = JSON.parse(await readFile('examples/cam/guide-pocket.json', 'utf8'))
  const result = engine.guideCam(JSON.stringify(request))
  const [floor, crest, left, above] = result.sections
  const h = 2.5 - Math.sqrt(3 ** 2 - 0.75 ** 2)
  assert.ok(Math.abs(floor.height + 0.5) < 1e-8)
  assert.ok(Math.abs(crest.height - h) < 1e-8)
  assert.ok(crest.low <= h && h <= crest.high)
  assert.equal(left.low, 0)
  assert.equal(above.low, 0)
  assert.ok(result.moves.some((m) => m.b > 35) && result.moves.some((m) => m.b < 31))
  request.samples[0].floor = -0.4
  assert.throws(() => engine.guideCam(JSON.stringify(request)), /Protected/)
  delete request.samples[0].floor
  request.fixtures = [{ x: -2, y: 0, z: 7, width: 4, length: 2, height: 12 }]
  assert.throws(() => engine.guideCam(JSON.stringify(request)), /fixture/)
})

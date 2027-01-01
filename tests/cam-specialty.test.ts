import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'

const engine = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const sample = (name: string) => readFileSync(new URL('../examples/cam/' + name, import.meta.url), 'utf8')

test('sheet assignment preserves rotation, grain, stock bounds and nonoverlapping remnants', () => {
  const raw = sample('panels.json')
  const result = engine.nestCam(raw)
  assert.deepEqual(engine.nestCam(raw), result)
  assert.equal(result.placements.length, 3)
  const rotated = result.placements.find((p) => p.part === 2)!
  assert.equal(rotated.sheet, 2)
  assert.deepEqual(
    [rotated.x, rotated.y, rotated.width, rotated.length, rotated.rotated],
    [14, 8, 48, 24, true],
  )
  assert.equal(result.moves.filter((m) => m.kind === 'tab').length, 32)
  assert.equal(result.feed_minutes, result.cut_mm / 300)
  for (const p of result.placements) {
    if (p.part === 1) assert.equal(p.rotated, false)
    for (const a of result.remnants) {
      if (a.sheet !== p.sheet) continue
      assert.ok(
        p.x >= a.x + a.width + 10 ||
          p.y >= a.y + a.length + 10 ||
          a.x >= p.x + p.width + 10 ||
          a.y >= p.y + p.length + 10,
      )
    }
  }
  assert.equal(result.stock.length, 2)
  for (const g of result.stock) {
    assert.ok(g.removed > 0 && g.removed_min <= g.removed && g.removed <= g.removed_max)
    assert.equal(g.heights.length, g.columns * g.rows)
    assert.ok(g.heights.every((z) => z <= 0 && z >= (g.sheet === 1 ? -6 : -9)))
  }
  const locked = JSON.parse(raw)
  locked.parts[1].grain = true
  assert.throws(() => engine.nestCam(JSON.stringify(locked)), /fit/)
  assert.throws(() => engine.nestCam(raw.replace('"cutter"', '"unknown"')), /unsupported/)
})

test('beam profiles compensate kerf and retain full-thickness tabs', () => {
  const raw = sample('beam-panels.json')
  for (const process of ['laser', 'plasma']) {
    const plan = engine.nestCam(raw.replace('laser', process))
    assert.equal(plan.moves.filter((m) => m.kind === 'pierce').length, 10)
    assert.equal(plan.moves.filter((m) => m.kind === 'tab').length, 8)
    const stock = plan.stock[0]
    const cell = (x: number, y: number) =>
      stock.heights[Math.floor((y / 80) * stock.rows) * stock.columns + Math.floor((x / 120) * stock.columns)]
    assert.equal(cell(26, 5.5), 0)
    assert.equal(cell(12, 5.5), -6)
    assert.equal(cell(26, 15), 0)
  }
})

test('wire XY and UV interpolate the requested wall on both stock faces on every skim', () => {
  const raw = sample('taper-wire.json')
  const result = engine.wireCam(raw)
  assert.equal(result.passes.length, 3)
  assert.equal(result.feed_minutes, result.cut_mm / 4)
  for (const [pass, skim] of result.passes.entries()) {
    assert.ok(Math.abs(skim.offset - (skim.allowance + 0.155)) < 1e-10)
    const corners = result.moves.filter((m) => m.pass === pass && m.kind === 'cut' && m.x > 35 && m.y > 35)
    assert.equal(corners.length, 1)
    const { x, y, u, v } = corners[0]
    for (const [a, b] of [
      [x, u],
      [y, v],
    ]) {
      assert.ok(Math.abs(a + ((b - a) * 3) / 18 - (40 - skim.offset)) < 1e-8)
      assert.ok(Math.abs(a + ((b - a) * 13) / 18 - (39 - skim.offset)) < 1e-8)
    }
  }
  const shifted = JSON.parse(raw)
  shifted.top.push(...shifted.top.splice(0, 2))
  assert.throws(() => engine.wireCam(JSON.stringify(shifted)), /fold/)
  assert.throws(() => engine.wireCam(raw.replace('"tab": 3', '"tab": 0')), /tab/)
  assert.throws(() => engine.wireCam(raw.replace('"max_taper": 12', '"max_taper": 4')), /taper/)
})

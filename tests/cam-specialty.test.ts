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

test('each skim is open and the full tab width reaches the far side of the wire starter', () => {
  for (const sign of [1, -1]) {
    const job = JSON.parse(sample('taper-wire.json'))
    if (sign < 0) for (const p of [...job.bottom, ...job.top]) p.x = 50 - p.x
    const r = engine.wireCam(JSON.stringify(job))
    const inside = 25 - sign * 4.2
    // This independent route goes from solid stock outside the first
    // edge around the starter to a point deep inside the retained slug.
    const route = [
      [25, 8],
      [25, 22],
      [inside, 22],
      [inside, 30.4],
      [25, 30.4],
    ]
    let total = 0
    for (const [pass, skim] of r.passes.entries()) {
      const moves = r.moves.filter((m) => m.pass === pass)
      assert.deepEqual(
        moves.map((m) => m.kind),
        ['thread', 'lead_in', 'lead_in', 'cut', 'cut', 'cut', 'cut', 'cut', 'unthread'],
      )
      assert.deepEqual(moves.at(-1), { ...moves.at(-2), kind: 'unthread' })
      let length = 0
      for (let i = 1; i < moves.length; i++) {
        for (let z = 0; z <= 10; z += 0.25) {
          const t = (3 + z) / 18
          const points = moves.slice(i - 1, i + 1).map((m) => [m.x + (m.u - m.x) * t, m.y + (m.v - m.y) * t])
          if (z === 5) length += Math.hypot(points[1][0] - points[0][0], points[1][1] - points[0][1])
          for (let k = 1; k < route.length; k++) {
            // Distance between bounding rectangles is a conservative
            // lower bound for the distance between these segments.
            const gap = [0, 1].map((a) => {
              const p = points[0][a],
                q = points[1][a],
                u = route[k - 1][a],
                v = route[k][a]
              return Math.max(0, Math.min(p, q) - Math.max(u, v), Math.min(u, v) - Math.max(p, q))
            })
            assert.ok(Math.hypot(...gap) > job.tab / 2 + job.wire / 2 + job.gap)
          }
        }
      }
      assert.ok(Math.abs(length - skim.cut_mm) < 1e-8)
      total += length
    }
    assert.ok(Math.abs(total - r.cut_mm) < 1e-8)
  }
})

test('wire rejects a second entry through a skim kerf, unbacked tabs and a bridge cut only at intermediate depth', () => {
  const sampleWire = JSON.parse(sample('taper-wire.json'))
  const run = (job: unknown) => engine.wireCam(JSON.stringify(job))
  assert.throws(() => run({ ...sampleWire, thread: { x: 25, y: 38.5 } }), /kerf/)
  assert.throws(() => run({ ...sampleWire, stock: { width: 40, length: 60, depth: 10 } }), /backing stock/)
  const face = (x: number, y: number) => [
    { x, y },
    { x: x + 30, y },
    { x: x + 30, y: y + 30 },
    { x, y: y + 30 },
  ]
  const bottom = face(8, 15),
    top = face(10, 9.5)
  const shift = { ...sampleWire, max_taper: 45 }
  for (const corners of [bottom, top])
    assert.ok(run({ ...shift, bottom: corners, top: corners }).moves.length > 0)
  assert.throws(() => run({ ...shift, bottom, top }), /bridge/)
})

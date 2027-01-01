import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'

const engine = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const fixture = (name: string) =>
  readFileSync(new URL('../examples/cam/' + name + '.json', import.meta.url), 'utf8')
const wall = fixture('strategy')
const bore = fixture('strategy-backbore')
const run = (source: string, patch: object) =>
  engine.strategyCam(JSON.stringify({ ...JSON.parse(source), ...patch }))

test('inclined flank preserves normal stock across a complete open wall', () => {
  const p = engine.strategyCam(wall)
  assert.equal(p.qualified, false)
  assert.equal(p.width, 40)
  assert.ok(p.minimum > 0)
  const angle = Math.PI / 9
  const cut = p.moves[2]
  assert.equal(cut.kind, 'cut')
  assert.equal(cut.b, 20)
  assert.equal(cut.c, 90)
  assert.ok(cut.center.x > 20 && p.moves[1].center.x < -20)
  const normal = cut.pivot.y * Math.cos(angle) - cut.pivot.z * Math.sin(angle)
  assert.ok(Math.abs(normal - 3.2) < 1e-8)
  assert.ok(Math.abs(p.minimum - (5 - 6.2 * Math.sin(angle))) < 1e-8)
  assert.equal(p.sections[0].at, 0)
  assert.equal(p.sections.at(-1)?.at, 12)
  for (const s of p.sections) assert.ok(Math.abs(s.actual - 0.2) < 1e-8)
  assert.throws(() => run(wall, { floor: -2 }), /floor/)
  assert.throws(() => run(wall, { reach: 14 }), /holder/)
  assert.throws(() => run(wall, { tilt: 80 }), /tilt/)
  assert.throws(() => run(wall, { neck: 0.5 }))
  assert.throws(
    () => run(wall, { fixtures: [{ x: 0, y: 3, z: 2, width: 1, length: 1, height: 1 }] }),
    /fixture/,
  )
})

test('reduced neck cuts beneath a through bore and clears the top on axis', () => {
  const p = engine.strategyCam(bore)
  assert.equal(p.qualified, false)
  assert.equal(p.minimum, 0.5)
  assert.ok(p.maximum <= 0.01)
  assert.ok(Math.abs(p.width - (Math.sqrt(5) - 1.5)) < 1e-8)
  assert.equal(p.moves.at(-1)?.center.z, 8)
  assert.equal(p.moves.at(-1)?.center.x, 0)
  assert.equal(p.moves.at(-1)?.center.y, 0)
  let seconds = 0
  for (let i = 1; i < p.moves.length; i++) {
    const a = p.moves[i - 1].center
    const b = p.moves[i].center
    seconds += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / 2
    if (p.moves[i].kind !== 'cut') continue
    const width = Math.hypot((a.x + b.x) / 2, (a.y + b.y) / 2) + Math.sqrt(5) - 6
    assert.ok(width > 0 && width <= p.width)
    assert.ok(Math.abs(width - p.sections[i - 3].actual) < 1e-8)
  }
  assert.ok(Math.abs(p.seconds - seconds) < 1e-8)
  const fine = run(bore, { tolerance: 0.002 })
  assert.ok(fine.moves.length > p.moves.length && fine.maximum <= 0.002)
  assert.throws(() => run(bore, { neck: 1.5 }), /neck/)
  assert.throws(() => run(bore, { bore: 3 }), /entry/)
  assert.throws(() => run(bore, { web: 11.5 }), /web/)
  assert.throws(() => run(bore, { orbit: 3 }), /coverage/)
  assert.throws(() => run(bore, { feed: 1e-300 }))
  assert.throws(() => engine.strategyCam(bore.replace('"orbit": 4.5', '"orbit": 4.5, "orbit": 5')))
})

const edge = fixture('strategy-edge')

test('conical edge cuts agree with the swept cutter at fixed and tilted orientations', () => {
  for (const [tilt, halfAngle, width, tip] of [
    [0, 45, 1, 0.5],
    [15, 45, 1, 0.5],
    [25, 65, 1.3, 0],
    [0, 30, 0.3, 0.2],
  ]) {
    const p = run(edge, { tilt, half_angle: halfAngle, width, tip })
    assert.equal(p.qualified, false)
    assert.equal(p.kind, 'edge')
    assert.deepEqual(
      p.moves.map((m) => m.kind),
      ['approach', 'lower', 'cut', 'retract'],
    )
    assert.equal(p.width, width)
    assert.ok(p.maximum < 1e-8 && p.minimum > 0)
    const [start, from, to, finish] = p.moves
    assert.ok(from.pivot.x < -20 - 7 && to.pivot.x > 20 + 7)
    assert.equal(start.center.z, finish.center.z)
    assert.ok(start.center.z >= 5)
    const depth = width / Math.tan(((halfAngle - tilt) * Math.PI) / 180)
    assert.equal(p.sections[0].at, 0)
    assert.ok(Math.abs(p.sections.at(-1)!.at - depth) < 1e-8)
    assert.ok(p.sections.length >= 9)
    for (const s of p.sections) {
      const setback = width * (1 - s.at / depth)
      assert.ok(Math.abs(s.actual - setback) < 1e-8)
      assert.ok(Math.abs(s.target - setback) < 1e-8)
    }
    // Recover the cone from the emitted pivot rather than the nominal center.
    // The desired face is on its skin, stock behind it is outside the cone
    // and a point just in front of it is cut. Probe both ends and the middle.
    for (const x of [-20, -9, 0, 7, 20]) {
      const t = (x - from.pivot.x) / (to.pivot.x - from.pivot.x)
      const b = ((from.b + t * (to.b - from.b)) * Math.PI) / 180
      const c = ((from.c + t * (to.c - from.c)) * Math.PI) / 180
      const dy = Math.sin(b) * Math.sin(c)
      const dz = Math.cos(b)
      const py = from.pivot.y + t * (to.pivot.y - from.pivot.y)
      const pz = from.pivot.z + t * (to.pivot.z - from.pivot.z)
      for (let i = 0; i <= 17; i++) {
        const z = (-depth * i) / 17
        const gap = (y: number) => {
          const ax = 34 + (y - py) * dy + (z - pz) * dz
          const radius = tip + ax * Math.tan((halfAngle * Math.PI) / 180)
          assert.ok(radius > tip && radius < 4)
          return Math.abs((y - py) * dz - (z - pz) * dy) - radius
        }
        const y = -width * (1 - i / 17)
        assert.ok(Math.abs(gap(y)) < 1e-8)
        assert.ok(gap(y - 0.001) > 0 && gap(y + 0.001) < 0)
      }
    }
  }
})

test('edge finishing rejects partial cuts, degenerate settings, holder and fixture contact', () => {
  assert.throws(() => run(edge, { width: 0 }), /width/)
  assert.throws(() => run(edge, { span: 0 }), /span/)
  assert.throws(() => run(edge, { half_angle: 0 }), /angle/)
  assert.throws(() => run(edge, { tilt: 45 }), /angle|tilt/)
  assert.throws(() => run(edge, { tip: 4 }), /tip/)
  assert.throws(() => run(edge, { width: 2.5 }), /flute/)
  assert.throws(() => run(edge, { tilt: 0, width: 3.5 }), /flute/)
  assert.throws(() => run(edge, { web: 10.5 }), /web/)
  assert.throws(() => run(edge, { height: 3, web: 0.5 }), /support/)
  assert.throws(() => run(edge, { reach: 3 }), /reach/)
  assert.throws(() => run(edge, { reach: 4 }), /holder/)
  assert.throws(() => run(edge, { span: 200, clearance: 100 }), /travel/)
  assert.throws(() => run(edge, { floor: -8 }))
  const block = (x: number, y: number, z: number) => ({ x, y, z, width: 0.1, length: 0.1, height: 0.1 })
  assert.throws(() => run(edge, { fixtures: [block(0, 0, -1)] }), /cutter.*fixture/i)
  assert.throws(() => run(edge, { fixtures: [block(0, 7, 23)] }), /holder.*fixture/i)
  assert.throws(() => run(edge, { fixtures: [block(-32, 1.2, 2)] }), /cutter.*fixture/i)
  assert.equal(run(edge, { fixtures: [block(0, 35, 30)] }).kind, 'edge')
})

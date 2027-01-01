import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'

const engine = await startEngine(await readFile('src/bloodform.wasm'))
const request = JSON.parse(await readFile('examples/cam/tilt-pocket.json', 'utf8'))
const run = (change = {}) => engine.guideCam(JSON.stringify({ ...request, ...change }))
type Move = ReturnType<typeof run>['moves'][number]

// Independently recover the ball center from interpolated XYZBC machine coordinates.
function center(u: Move, v: Move, t: number) {
  const lerp = (a: number, b: number) => a + t * (b - a)
  const b = (lerp(u.b, v.b) * Math.PI) / 180
  const c = (lerp(u.c, v.c) * Math.PI) / 180
  const arm = request.reach + request.length
  return {
    x: lerp(u.pivot.x, v.pivot.x) - arm * Math.sin(b) * Math.cos(c),
    y: lerp(u.pivot.y, v.pivot.y) - arm * Math.sin(b) * Math.sin(c),
    z: lerp(u.pivot.z, v.pivot.z) - arm * Math.cos(b),
  }
}

test('changing axes cut a bounded pocket across the full inset core', () => {
  const { moves, pocket, qualified, sections } = run()
  const {
    radius: r,
    curve: [a, b],
    floor,
    scallop,
    pitch,
  } = request
  assert.equal(qualified, false)
  assert.ok(pocket)
  assert.equal(pocket.passes, 6)
  assert.ok(pocket.pitch <= pitch && pocket.low >= floor && pocket.crest <= scallop)
  assert.ok(pocket.inset > Math.sqrt(r * r - (r + a.z) ** 2) && pocket.inset < 1.68)
  assert.ok(Math.abs(pocket.width - (16 - 2 * pocket.inset)) < 1e-8)
  assert.ok(Math.abs(pocket.length - (10 - 2 * pocket.inset)) < 1e-8)
  assert.ok(sections[0].high <= a.z + pocket.crest + 1e-8)
  assert.equal(sections[1].low, 0)
  assert.equal(sections[2].low, 0)
  assert.ok(moves.some((m) => m.b > 36 && m.c > 89) && moves.some((m) => m.b < 31 && m.c < 1))
  const rows: number[] = []
  for (let n = 1; n < moves.length; n++) {
    const u = moves[n - 1],
      v = moves[n]
    if (v.kind === 'cut' && Math.abs(u.center.y - v.center.y) < 1e-8) rows.push(n)
    for (let k = 0; k <= 16; k++) {
      const p = center(u, v, k / 16)
      assert.ok(p.z - r >= pocket.low - 1e-8)
      if (p.z > r) continue
      const distance = Math.min(p.x - a.x, b.x - p.x, p.y - a.y, b.y - p.y)
      assert.ok(distance - Math.sqrt(r * r - p.z * p.z) >= pocket.margin - 1e-8)
    }
  }
  // Evaluate the actual sphere surface on each pass at the programmed X.
  // These points alone must suffice even without any removal from the connectors.
  for (let i = 0; i <= 40; i++)
    for (let j = 0; j <= 40; j++) {
      const x = a.x + pocket.inset + (pocket.width * i) / 40
      const y = a.y + pocket.inset + (pocket.length * j) / 40
      let z = 0
      for (const n of rows) {
        const u = moves[n - 1],
          v = moves[n]
        const t = (x - u.center.x) / (v.center.x - u.center.x)
        if (t < -1e-9 || t > 1 + 1e-9) continue
        const p = center(u, v, Math.max(0, Math.min(1, t)))
        const chord = r * r - (x - p.x) ** 2 - (y - p.y) ** 2
        if (chord >= 0) z = Math.min(z, p.z - Math.sqrt(chord))
      }
      assert.ok(z >= pocket.low - 1e-8 && z <= a.z + pocket.crest + 1e-8)
    }
})

test('row spacing responds to the crest limit and honors an offset boundary', () => {
  const report = run({
    scallop: 0.045,
    curve: request.curve.map((p: { x: number; y: number }) => ({ ...p, x: p.x + 17, y: p.y - 11 })),
    samples: [],
  })
  assert.ok(report.pocket && report.pocket.passes > 6 && report.pocket.crest <= 0.045)
  assert.ok(Math.abs(report.moves[1].center.x - 9 - report.pocket.inset) < 1e-8)
  assert.ok(Math.abs(report.moves[1].center.y + 16 - report.pocket.inset) < 1e-8)
})

test('changing-axis pocket rejects unprovable protection, degenerate geometry and swept collisions', () => {
  const [a, b] = request.curve
  assert.throws(() => run({ floor: -0.5 }), /floor/)
  assert.throws(() => run({ scallop: 0.004 }), /crest/)
  assert.throws(() => run({ pitch: 0.001 }), /budget/)
  assert.throws(() => run({ curve: [a, { ...b, x: -5 }] }), /core/)
  assert.throws(() => run({ curve: [a, { ...b, z: -0.49 }] }), /corners/)
  assert.throws(() => run({ curve: [a, { ...a, x: b.x, y: b.y }] }), /directions/)
  assert.throws(() => run({ curve: [a, { ...b, i: 1 }] }), /unit/)
  assert.throws(() => run({ rewind: true }), /rewind/)
  assert.throws(() => run({ fixtures: [{ x: -2, y: 0, z: 7, width: 4, length: 2, height: 12 }] }), /fixture/)
  assert.throws(() => run({ samples: [{ x: 0, y: 0, floor: 0 }] }), /Protected/)
  assert.throws(() => run({ mode: 'guide' }), /pocket/)
})

test('optional azimuth avoidance preserves the pocket core and protected surfaces', () => {
  const fixtures = [{ x: 14, y: 0, z: 18, width: 2, length: 2, height: 4 }]
  assert.throws(() => run({ fixtures }), /fixture/)
  const original = run()
  const adjusted = run({ fixtures, avoid: true })
  assert.equal(adjusted.azimuth, 45)
  assert.deepEqual(adjusted.pocket, original.pocket)
  assert.deepEqual(adjusted.sections, original.sections)
  assert.equal(adjusted.moves.length, original.moves.length)
  for (const [i, m] of adjusted.moves.entries()) {
    const reference = original.moves[i]
    assert.deepEqual(m.center, reference.center)
    assert.ok(Math.abs(m.c - reference.c - 45) < 1e-8)
  }
  const curve = request.curve.map((p: { z: number }) => ({ ...p, z: -1.2 }))
  assert.throws(() => run({ curve, floor: -1.3 }), /shank/)
})

test('a deeper independent floor constraint leaves the generated shallow pocket unchanged', () => {
  const report = run({ floor: -4 })
  assert.deepEqual(report.pocket, run().pocket)
})

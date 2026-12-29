import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { startEngine, errors } from '../src/engine.ts'
import { feature } from '../src/project.ts'

const engine = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const stock = [feature({ name: 'Stock', width: 40, length: 30, depth: 20 })]
const open = (openings: number[], t = 2, fs = stock) => engine.openShell(fs, t, openings)
function near(v: number, target: number) {
  assert.ok(Math.abs(v - target) < 1e-7, v + ' vs ' + target)
}

test('opposite end faces expose a continuous sleeve with a loop in each rim', () => {
  const sleeve = open([1, 2])
  near(sleeve.volume, 5280)
  near(sleeve.area, 5808)
  near(sleeve.centroid[2], 10)
  assert.equal(sleeve.topology.euler, 0)
  assert.equal(sleeve.topology.shells, 1)
  assert.equal(engine.boundary(sleeve).shells[0].faces.filter((f) => f.loops.length === 2).length, 2)
  assert.match(new TextDecoder().decode(engine.step(sleeve)), /CLOSED_SHELL/)
  assert.ok(engine.stl(sleeve).length > 84)
})

test('adjacent, channel and corner openings leave the expected wall volumes', () => {
  for (const [keys, volume] of [
    [[1, 3], 24000 - 38 * 26 * 18],
    [[1, 2, 3], 24000 - 38 * 26 * 20],
    [[1, 3, 5], 24000 - 38 * 28 * 18],
    [[3, 4, 5, 1, 2], 40 * 2 * 20],
  ] as const) {
    const body = open([...keys])
    near(body.volume, volume)
    assert.equal(body.topology.euler, 2)
    assert.equal(body.topology.shells, 1)
    assert.equal(body.topology.voids, 0)
    near(open([...keys].reverse()).volume, volume)
  }
})

test('an arbitrary support key identifies the rotated wall independently of a world face', () => {
  const fs = [feature({ ...stock[0], angle: 35 })]
  const part = engine.build(fs)!
  const side = [...part.frames].find(([, frame]) => frame.face?.code === 14)![0]
  assert.ok(part.mesh.faceKeys.includes(side))
  near(open([side, 1], 2, fs).volume, 24000 - 38 * 26 * 18)
  assert.throws(() => open([3, 1], 2, fs), { message: errors[63] })
})

test('dropped supports, aliases, curved stock, concave stock, collapsed bores and disconnected plates fail closed', () => {
  for (const ids of [[], [1, 1], [1, 130], [1, -2], [1, 1.5]])
    assert.throws(() => open(ids), { message: errors[62] })
  for (const thickness of [0, 0.009, -1, NaN, Infinity, 10001])
    assert.throws(() => open([1, 2], thickness), { message: errors[62] })
  for (const fs of [
    [feature({ ...stock[0], shape: 1 })],
    [...stock, feature({ name: 'Hole', width: 8, length: 8, cut: true, through: true })],
  ])
    assert.throws(() => open([1, 2], 2, fs), { message: errors[63] })
  assert.throws(() => open([1, 99999]), { message: errors[63] })
  for (const ids of [
    [1, 2, 3, 4],
    [1, 2, 3, 4, 5, 6],
  ])
    assert.throws(() => open(ids), { message: errors[64] })
  assert.throws(() => open([1, 2], 15), { message: errors[64] })
  near(open([1, 2], 14.99).volume, 24000 - 10.02 * 0.02 * 20)
})

test('all box selections leave one solid unless every wall or two opposing wall pairs are removed', () => {
  const faces = [1, 2, 3, 4, 5, 6]
  for (let mask = 1; mask < 64; mask++) {
    const ids = faces.filter((id) => mask & (1 << (id - 1)))
    if ([15, 51, 60, 63].includes(mask)) {
      assert.throws(() => open(ids), { message: errors[64] })
      continue
    }
    const cavity = (width: number, first: number) =>
      width - 4 + 2 * Number(ids.includes(first)) + 2 * Number(ids.includes(first + 1))
    const body = open(ids)
    near(body.volume, 24000 - cavity(40, 3) * cavity(30, 5) * cavity(20, 1))
    assert.equal(body.topology.shells, 1)
    assert.equal(body.topology.euler, [3, 12, 48].includes(mask) ? 0 : 2)
  }
})

test('drafted sides offset perpendicular to their planes and the top opening must survive', () => {
  const sketch = feature({ ...stock[0], sketch: true })
  const fs = [sketch, feature({ name: 'Taper', profile: 1, draft: 10, depth: 20 })]
  const angle = Math.PI / 18
  const shrink = 2 / Math.cos(angle)
  const atFloor = 4 * Math.tan(angle)
  // A linearly varying rectangle has quadratic cross-sectional area.
  const integral = (x: number, y: number, h: number) =>
    h * (x * y - (x + y) * h * Math.tan(angle) + (4 * (h * Math.tan(angle)) ** 2) / 3)
  const outer = integral(40, 30, 20)
  near(open([1, 2], 2, fs).volume, outer - integral(40 - 2 * shrink, 30 - 2 * shrink, 20))
  const side = [...engine.build(fs)!.frames].find(([, frame]) => frame.face?.code === 14)![0]
  const tray = open([1, side], 2, fs)
  near(tray.volume, outer - integral(40 - atFloor - shrink, 30 - atFloor - 2 * shrink, 18))
  assert.match(new TextDecoder().decode(engine.step(tray)), /CLOSED_SHELL/)
  const steep = [sketch, feature({ ...fs[1], draft: 27 })]
  assert.throws(() => open([1, 2], 5, steep), { message: errors[64] })
})

test('one selected cap fragment opens the whole coplanar support of a joined stock', () => {
  const fs = [feature({ ...stock[0], width: 20, x: 10 }), feature({ ...stock[0], width: 20, x: -10 })]
  const tops = [...engine.build(fs)!.frames].filter(([, frame]) => frame.face?.code === 1).map(([key]) => key)
  assert.equal(tops.length, 2)
  for (const key of tops) near(open([key, 2], 2, fs).volume, 5280)
  assert.throws(() => open(tops, 2, fs), { message: errors[62] })
})

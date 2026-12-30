import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { startEngine, type AccessReport } from '../src/engine.ts'
import { feature, type Feature } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const block = feature({ name: 'Base', width: 40, length: 30, depth: 4 })
const post = feature({ name: 'Post', width: 10, length: 10, z: 4, depth: 8 })
const roof = feature({ name: 'Roof', width: 24, length: 20, z: 12, depth: 3 })
const axis = feature({ name: 'Approach', datum: 4, dir_x: 1, dir_y: 2, dir_z: 2 })

function near(a: number, b: number) {
  assert(Math.abs(a - b) < 1e-6, a + ' expected ' + b)
}
function partition(fs: Feature[], r: AccessReport) {
  near(r.total, cad.build(fs)!.area)
  near(r.clear + r.blocked + r.side + r.side_blocked + r.back, r.total)
  near(Math.hypot(r.direction.x, r.direction.y, r.direction.z), 1)
  for (const n of [r.clear, r.blocked, r.side, r.side_blocked, r.back]) assert(n >= 0)
}

test('tool access finds both hidden surface and wall samples without changing solid geometry', () => {
  const fs = [block, post, roof]
  const before = cad.stl(cad.build(fs)!)
  const r = cad.accessibility(fs)
  partition(fs, r)
  near(r.clear, 1200)
  near(r.footprint, 1200)
  near(r.blocked, 380)
  near(r.side, 824)
  near(r.side_blocked, 320)
  near(r.back, 1580)
  assert(r.shadow && r.wall)
  assert.equal(r.shadow.owner, 1)
  assert.equal(r.shadow.blocker, 3)
  near(r.shadow.gap, 8)
  assert.equal(r.wall.owner, 2)
  assert.equal(r.wall.blocker, 3)
  near(r.wall.gap + r.wall.point.z, 12)
  assert.deepEqual(cad.stl(cad.build(fs)!), before)
  // A cap with precisely the footprint of the post allows a tool to graze the side.
  for (const cap of [
    { ...roof, hidden: true },
    { ...roof, width: 10, length: 10 },
  ]) {
    const open = cad.accessibility([block, post, cap])
    near(open.blocked, 0)
    near(open.side_blocked, 0)
    assert(!open.shadow && !open.wall)
  }
})

test('a cavity, restricted throat and open pocket have three different access reports', () => {
  const stock = { ...block, width: 48, length: 32, depth: 16 }
  const pocket = feature({ cut: true, width: 30, length: 16, z: 11, depth: 6 })
  const throat = feature({ cut: true, width: 12, length: 8, z: 16, depth: 5 })
  const closed = cad.accessibility([stock, pocket])
  near(closed.clear, 1536)
  near(closed.blocked, 480)
  near(closed.side_blocked, 552)
  const rows = [stock, pocket, throat]
  const r = cad.accessibility(rows)
  partition(rows, r)
  near(r.clear, 1536)
  near(r.blocked, 384)
  near(r.side, 2760)
  near(r.side_blocked, 552)
  near(r.back, 1920)
  near(r.shadow!.gap, 6)
  const flip = cad.accessibility(rows, { reverse: true })
  near(flip.side_blocked, 752)
  near(flip.blocked, 384)
  const milled = cad.accessibility([stock, { ...pocket, z: 16, depth: 11 }])
  near(milled.clear, 1536)
  near(milled.blocked, 0)
  near(milled.side_blocked, 0)
  near(milled.side, 3572)
})

test('rotating the part and its tool together preserves occlusion and world-space area', () => {
  for (const degrees of [7, 35, 90, 143]) {
    const tilt = feature({ transform: 1, angle: degrees, dir_x: 1, dir_z: 0, x: 9, y: -4, z: 7 })
    const theta = (degrees * Math.PI) / 180
    const direction = { x: 0, y: -Math.sin(theta) * 6, z: Math.cos(theta) * 6 }
    const fs = [block, post, roof, tilt, { ...axis, dir_x: 0, dir_y: direction.y, dir_z: direction.z }]
    for (const option of [{ direction }, { reference: 5 }]) {
      const r = cad.accessibility(fs, option)
      partition(fs, r)
      near(r.footprint, 1200)
      near(r.blocked, 380)
      near(r.side_blocked, 320)
      near(r.shadow!.gap, 8)
    }
  }
})

test('surface area and projected footprint account for slope and bore faceting separately', () => {
  const stock = { ...block, width: 30, length: 20, depth: 10 }
  const fs = [stock, axis]
  const r = cad.accessibility(fs, { reference: 2 })
  partition(fs, r)
  near(r.clear, 1100)
  near(r.back, 1100)
  near(r.footprint, 2000 / 3)
  near(r.side, 0)
  near(r.blocked, 0)
  near(cad.accessibility(fs, { axis: 0 }).clear, 200)
  near(cad.accessibility(fs, { axis: 1 }).clear, 300)
  const parts = [stock, feature({ shape: 1, width: 8, cut: true, through: true })]
  const bore = cad.accessibility(parts)
  partition(parts, bore)
  near(bore.clear, 600 - 16 * 64 * Math.sin(Math.PI / 64))
  near(bore.side, 1000 + 128 * 80 * Math.sin(Math.PI / 128))
  near(bore.side_blocked, 0)
  near(bore.blocked, 0)
})

test('narrow shadows from overlapping disconnected solids are subtracted once', () => {
  const nearBar = feature({ width: 1, length: 10, x: 19.7, z: 10, depth: 2 })
  const farBar = feature({ width: 3, length: 8, x: 19.7, z: 18, depth: 2 })
  for (const fs of [
    [block, farBar, nearBar],
    [block, nearBar, farBar],
  ]) {
    const r = cad.accessibility(fs)
    partition(fs, r)
    near(r.clear, 1210)
    near(r.blocked, 24)
    near(r.side_blocked, 72)
  }
})

test('unsupported directions, invalid history and missing bodies do not yield a report', () => {
  const direction = { x: 1, y: 0, z: 0 }
  for (const options of [
    { axis: 3 },
    { axis: 0.3 },
    { axis: NaN },
    { reference: 0 },
    { reference: 1 },
    { reference: 3 },
    { axis: 1, reference: 2 },
    { direction, reference: 2 },
    { direction, axis: 2 },
    { direction: { ...direction, x: 0 } },
    { direction: { ...direction, y: Infinity } },
    { direction: { ...direction, x: 1e-14 } },
  ])
    assert.throws(() => cad.accessibility([block, axis], options))
  assert.throws(() => cad.accessibility([block, { ...axis, hidden: true }], { reference: 2 }))
  assert.throws(() => cad.accessibility([{ ...block, width: -1 }]))
  assert.throws(() => cad.accessibility([{ ...block, hidden: true }]))
  assert.throws(() => cad.accessibility([feature({ sketch: true })]))
  assert.throws(() => cad.accessibility([]))
  near(cad.accessibility([block]).total, 2960)
})

test('separated curved components can be checked together without testing every triangle pair', () => {
  const ball = feature({ shape: 7, width: 40, length: 20, depth: 18 })
  const fs = [ball, { ...ball, x: 60 }]
  const r = cad.accessibility(fs)
  near(r.footprint, 2 * cad.accessibility([ball]).footprint)
  near(r.blocked, 0)
  near(r.side_blocked, 0)
})

test('an oblique approach projects both the bottom and side of an overhanging bar onto the deck', () => {
  const fs = [block, feature({ width: 10, length: 8, z: 10, depth: 2 })]
  for (const x of [-1, 1]) {
    const r = cad.accessibility(fs, { direction: { x, y: 0, z: 1 } })
    partition(fs, r)
    // At 45° the 10 mm bar casts a 12 mm shadow because it is 2 mm tall.
    near(r.blocked, 12 * 8)
    near(r.clear, 1200 + 30 * 4)
    near(r.footprint, r.clear / Math.SQRT2)
    near(r.side_blocked, 0)
  }
})

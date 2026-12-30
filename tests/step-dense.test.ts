import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { feature, readProject, type Feature } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const plate = feature({ width: 90, length: 74, depth: 55, x: -17, y: 12, z: -20 })
const cells = feature({
  shell_kind: 38,
  reference: 1,
  face: 1,
  cut: true,
  through: true,
  width: 3,
  depth: 3,
  thickness: 1.5,
  radius: 1.6,
  nx: 8,
  ny: 8,
})
const near = (x: number, y: number) => assert.ok(Math.abs(x - y) < 1e-6, x + ' differs from ' + y)

function recover(fs: Feature[], n: number) {
  const before = cad.build(fs)!
  const rows = readProject(cad.importStep(cad.step(before))).features
  const cuts = rows.filter((f) => f.cut)
  assert.equal(
    cuts.reduce((sum, c) => sum + c.nx * c.ny, 0),
    n,
  )
  assert.ok(cuts.every((c) => rows[c.profile - 1].sketch))
  const after = cad.build(rows)!
  near(after.volume, before.volume)
  near(after.area, before.area)
  before.centroid.forEach((x, i) => near(x, after.centroid[i]))
  assert.equal(after.topology.euler, before.topology.euler)
  assert.equal(after.topology.shells, 1)
  const again = readProject(cad.importStep(cad.step(after))).features
  near(cad.build(again)!.volume, before.volume)
  return rows
}

test('dense STEP restores staggered, alternating and square arrays even after rigid placement', () => {
  const placement = feature({ transform: 1, angle: 41, dir_x: 3, dir_y: -2, dir_z: 1 })
  for (const open_face of [0, 1, 2]) {
    for (const through of [true, false]) {
      const rows = recover(
        [plate, { ...cells, open_face, through, angle: 45, offset_x: 1.7, offset_y: -1 }, placement],
        64,
      )
      assert.equal(rows.filter((f) => f.cut).length, [2, 1, 4][open_face])
      assert.ok(rows.filter((f) => f.cut).every((f) => f.through === through))
    }
  }
})

test('ordinary rectangular pockets retain their sketch, depths, opposite supports and editable pitch', () => {
  const slots = feature({
    width: 3,
    length: 2,
    nx: 5,
    ny: 5,
    dx: 12,
    dy: 8,
    x: -17,
    y: 12,
    cut: true,
    reference: 1,
    depth: 10,
  })
  const rows = recover([plate, slots, { ...slots, depth: 5, reference: 0, z: -20, reverse: true }], 50)
  const cuts = rows.filter((f) => f.cut)
  assert.deepEqual(
    cuts.map((c) => [c.depth, c.reverse, c.nx, c.ny, c.dx, c.dy]),
    [
      [10, false, 5, 5, 12, 8],
      [5, true, 5, 5, 12, 8],
    ],
  )
  assert.equal(rows[cuts[0].profile - 1].reference, 2)
  const original = cad.build(rows)!
  cuts[0].nx = 3
  cuts[0].dx = 10
  cuts[1].depth = 4
  rows[1].depth += 1
  near(cad.build(rows)!.volume, original.volume + 90 * 74 + 10 * 6 * 10 + 25 * 6)
})

test('missing stations stay empty and distinct pocket depths stay independent', () => {
  const opening = feature({ width: 5, length: 5, through: true, cut: true, x: -17, y: 12 })
  const rows = recover([plate, opening, { ...cells, nx: 7, ny: 7, open_face: 4 }], 41)
  assert.ok(rows.filter((f) => f.cut).length > 2)
  const slots = feature({
    width: 3,
    length: 2,
    nx: 5,
    ny: 3,
    dx: 12,
    dy: 8,
    x: -17,
    cut: true,
    reference: 1,
    depth: 10,
  })
  const mixed = recover([plate, slots, { ...slots, y: 24, depth: 8 }], 30)
  assert.deepEqual(
    mixed.filter((f) => f.cut).map((f) => f.depth),
    [10, 8],
  )
})

test('dense STEP still requires every face, inner bound, edge, and a bounded input graph', () => {
  const text = new TextDecoder().decode(cad.step(cad.build([plate, { ...cells, open_face: 1 }])!))
  const reject = (s: string) => {
    assert.notEqual(s, text)
    assert.throws(() => cad.importStep(new TextEncoder().encode(s)), /STEP/)
  }
  // Delete or duplicate one wall in an otherwise valid shell.
  reject(text.replace(/(CLOSED_SHELL\('',\()#\d+,/, '$1'))
  reject(text.replace(/(CLOSED_SHELL\('',\()#\d+,(#\d+),/, '$1$2,$2,'))
  // Duplicate an opening, alter the winding of a wall or invalidate one edge.
  reject(text.replace(/(ADVANCED_FACE\('',\(#\d+,)#\d+,(#\d+),/, '$1$2,$2,'))
  reject(text.replace(/(ADVANCED_FACE\('',\(#\d+\),#\d+,)\.T\./, '$1.F.'))
  reject(text.replace(/(ORIENTED_EDGE\('',\*,\*,)#\d+/, '$1#999999'))
  reject(text.replace(/CLOSED_SHELL\('',\(/, "CLOSED_SHELL('',(" + '#1,'.repeat(512)))
  const padded = (source: string, n: number) =>
    source.replace(
      'DATA;',
      'DATA;' + Array.from({ length: n }, (_, i) => '#' + (100000 + i) + '=POINT();').join(''),
    )
  const simple = new TextDecoder().decode(cad.step(cad.build([plate])!))
  // The extended record budget only applies to dense planar inputs.
  reject(padded(simple, 10000))
  reject(padded(text, 20000))
})

test('terraced STEP pockets retain separate editable depths on either stock end', () => {
  const placement = feature({ transform: 1, angle: 41, dir_x: 3, dir_y: -2, dir_z: 1 })
  const stock = feature({ width: 48, length: 32, depth: 8, z: -6 })
  for (const reverse of [false, true]) {
    const bottom = { cut: true, reverse, z: reverse ? -6 : 2 }
    const socket = feature({ ...bottom, width: 26, length: 18, depth: 4 })
    const key = feature({ ...bottom, width: 6, length: 4, depth: 3, x: 16, y: 5 })
    const tab = { ...key, x: -16, y: -5, depth: 5 }
    const rows = recover([stock, socket, key, tab, placement], 3)
    const cuts = rows.filter((f) => f.cut)
    assert.deepEqual(cuts.map((f) => Math.round(f.depth)).sort(), [3, 4, 5])
    assert.ok(cuts.every((f) => f.reverse === reverse))
    const keyway = cuts.find((f) => Math.abs(f.depth - 3) < 1e-6)!
    keyway.depth = 2
    near(cad.build(rows)!.volume, 48 * 32 * 8 - 26 * 18 * 4 - 6 * 4 * 7)
    const text = new TextDecoder().decode(cad.step(cad.build([stock, socket, key])!))
    const shell = text.match(/CLOSED_SHELL\('',\(([^)]+)\)\)/)![1]
    const ids = shell.split(',')
    for (const id of ids) {
      const damaged = text.replace(shell, ids.filter((t) => t !== id).join(','))
      assert.throws(() => cad.importStep(new TextEncoder().encode(damaged)), /STEP/)
    }
  }
})

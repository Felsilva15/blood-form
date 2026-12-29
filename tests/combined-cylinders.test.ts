import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine, type Part } from '../src/engine.ts'
import { feature } from '../src/project.ts'
const e = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const cylinder = feature({ shape: 1, width: 20, depth: 12, x: 3, y: -4, z: 7 })
const other = { ...cylinder, x: 9, y: 4 }
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-7, `${a} vs ${b}`)
const lens = (200 * Math.PI) / 3 - 50 * Math.sqrt(3)
const step = (p: Part) => new TextDecoder().decode(e.step(p))
function checkBoundary(p: Part) {
  const text = step(p)
  assert.equal(text.match(/=CLOSED_SHELL\(/g)?.length, 1)
  assert.equal(text.match(/=CYLINDRICAL_SURFACE\(/g)?.length, 2)
  assert.equal(text.match(/=CIRCLE\(/g)?.length, 4)
  const edges = new Map<string, string[]>()
  for (const [, id] of text.matchAll(/(#\d+)=EDGE_CURVE\(/g)) edges.set(id, [])
  for (const [, id, sense] of text.matchAll(/ORIENTED_EDGE\('',\*,\*,(#\d+),\.([TF])\.\)/g))
    edges.get(id)!.push(sense)
  assert.equal(edges.size, 6)
  for (const pair of edges.values()) assert.deepEqual(pair.sort(), ['F', 'T'])
}
test('independent cylinder histories retain trimmed analytic arcs in all three Boolean operations', () => {
  const disk = 100 * Math.PI
  for (const [op, area, perimeter] of [
    ['union', 2 * disk - lens, (80 * Math.PI) / 3],
    ['cut', disk - lens, 20 * Math.PI],
    ['intersection', lens, (40 * Math.PI) / 3],
  ] as const) {
    const p = e.combine([cylinder], [other], op)
    assert(p.analytic)
    near(p.analytic.volume, 12 * area)
    near(p.analytic.area, 2 * area + 12 * perimeter)
    const fraction = op === 'cut' ? -lens / (2 * area) : 0.5
    near(p.analytic.centroid[0], 3 + 6 * fraction)
    near(p.analytic.centroid[1], -4 + 8 * fraction)
    near(p.analytic.centroid[2], 13)
    checkBoundary(p)
  }
})
test('a coaxial compound bore is one analytic annular solid', () => {
  const p = e.combine([cylinder], [{ ...cylinder, width: 8 }], 'cut')
  assert(p.analytic)
  near(p.analytic.volume, Math.PI * 84 * 12)
  near(p.analytic.area, Math.PI * (2 * 84 + 28 * 12))
  assert.equal(p.topology.euler, 0)
  assert.equal(step(p).match(/=CYLINDRICAL_SURFACE\(/g)?.length, 2)
})
test('combination STEP follows the exact evaluated byte snapshot and survives unrelated builds', () => {
  let calls = 0
  const first = [
    {
      ...cylinder,
      toJSON() {
        calls++
        return calls === 1 ? cylinder : { ...cylinder, width: 1 }
      },
    },
  ]
  const second = [{ ...other }]
  const p = e.combine(first, second, 'intersection')
  near(p.analytic!.volume, lens * 12)
  second[0].x = 500
  second[0].width = 2
  first.length = 0
  const unrelated = e.build([feature({ shape: 7 })])!
  assert.match(step(unrelated), /=SPHERICAL_SURFACE/)
  checkBoundary(p)
  assert.equal(calls, 1)
  assert.throws(() => e.step({ ...p }), /source|original/)
})

test('opposite normals, arbitrary rotated axes and linked sections use world-space cylinder endpoints', () => {
  const turn = feature({ transform: 1, angle: 90, dir_x: 1, dir_z: 0 })
  const profile = { ...cylinder, sketch: true }
  const a = [profile, feature({ profile: 1, depth: 12 }), turn]
  const b = [{ ...other, z: -19 }, feature({ transform: 2 }), turn]
  const p = e.combine(a, b, 'intersection')
  assert(p.analytic)
  near(p.analytic.volume, 12 * lens)
  near(p.analytic.centroid[0], 6)
  near(p.analytic.centroid[1], -13)
  near(p.analytic.centroid[2], 0)
  checkBoundary(p)
})

test('nested unequal cylinders retain the surviving wall or an eccentric bore', () => {
  const tiny = { ...cylinder, width: 6, x: 6 }
  for (const op of ['intersection', 'cut', 'union'] as const) {
    const p = e.combine([cylinder], [tiny], op)
    assert(p.analytic)
    const area = op === 'intersection' ? 9 : op === 'union' ? 100 : 91
    near(p.analytic.volume, 12 * Math.PI * area)
    near(p.analytic.centroid[0], op === 'intersection' ? 6 : op === 'union' ? 3 : 3 - 27 / 91)
    assert.equal(step(p).match(/=CYLINDRICAL_SURFACE\(/g)?.length, op === 'cut' ? 2 : 1)
  }
})

test('unequal height, fillets and tubes retain the faceted STEP path', () => {
  for (const rows of [
    [{ ...other, depth: 7 }],
    [{ ...other, shape: 8, length: 4 }],
    [other, feature({ dress: 2, reference: 1, edge: 301, bevel: 1 })],
  ]) {
    const p = e.combine([cylinder], rows, 'intersection')
    assert.equal(p.analytic, null)
    assert.doesNotMatch(step(p), /=CYLINDRICAL_SURFACE/)
  }
  assert.throws(() => e.combine([cylinder], [cylinder], 'cut'), /empty/)
})

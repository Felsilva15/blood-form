import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine, type Part } from '../src/engine.ts'
import { feature } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const cylinder = feature({ shape: 1, width: 20, depth: 20, x: 3, y: -6, z: 2 })
const check = (n: number, target: number) =>
  assert(Math.abs(n - target) < Math.max(1e-9, Math.abs(target) * 1e-12), n + ' vs ' + target)
function inspect(part: Part, surface: string) {
  const text = new TextDecoder().decode(cad.step(part))
  assert(text.includes('=' + surface + '('))
  const uses = new Map<string, string[]>()
  for (const [, id] of text.matchAll(/(#\d+)=EDGE_CURVE\(/g)) uses.set(id, [])
  for (const [, id, flag] of text.matchAll(/ORIENTED_EDGE\('',\*,\*,(#\d+),\.([TF])\.\)/g))
    uses.get(id)!.push(flag)
  assert(uses.size > 0)
  for (const list of uses.values()) assert.deepEqual(list.sort(), ['F', 'T'])
  return text
}

test('analytic sidewalls survive STEP export and give exact measures independent of display chords', () => {
  for (const [shape, length, volume, area, cz, surface] of [
    [1, 0, 2000, 600, 12, 'CYLINDRICAL_SURFACE'],
    [8, 12, 1280, 768, 12, 'CYLINDRICAL_SURFACE'],
    [6, 0, 2000 / 3, 100 + 10 * Math.sqrt(500), 7, 'CONICAL_SURFACE'],
    [6, 10, 3500 / 3, 125 + 15 * Math.sqrt(425), 2 + (20 * 11) / 28, 'CONICAL_SURFACE'],
    [7, 0, 4000 / 3, 400, 12, 'SPHERICAL_SURFACE'],
  ] as const) {
    const p = cad.build([{ ...cylinder, shape, length: shape === 1 || shape === 7 ? 20 : length }])!
    inspect(p, surface)
    assert(p.analytic)
    check(p.analytic.volume, volume * Math.PI)
    check(p.analytic.area, area * Math.PI)
    check(p.analytic.centroid[2], cz)
    check(p.analytic.centroid[0], 3)
    check(p.analytic.centroid[1], -6)
  }
})

test('coaxial join, counterbore, through cut and intersection retain trimmed circles', () => {
  const boss = { ...cylinder, z: 0, reference: 1, depth: 5, width: 12 }
  const bore = { ...boss, reference: 2, width: 4, cut: true, through: true }
  const seat = { ...bore, width: 8, through: false, depth: 3 }
  const stack = [cylinder, boss, bore, seat]
  const p = cad.build(stack)!
  check(p.analytic!.volume, Math.PI * (2000 + 180 - 100 - 36))
  check(p.analytic!.area, Math.PI * (400 + 60 + 88 + 24 + 96 + 64 + 20 + 12))
  const text = inspect(p, 'CYLINDRICAL_SURFACE')
  assert(text.includes('=CIRCLE('))
  const clipped = cad.build([...stack, { ...cylinder, width: 16, depth: 30, intersect: true }])!
  check(clipped.analytic!.volume, Math.PI * (1280 + 180 - 100 - 36))
  inspect(clipped, 'CYLINDRICAL_SURFACE')
  const offset = cad.build([cylinder, { ...bore, reference: 1, x: 4 }])!
  check(offset.analytic!.volume, Math.PI * 1920)
  inspect(offset, 'CYLINDRICAL_SURFACE')
  inspect(cad.build([cylinder, { ...bore, reference: 1, x: 12 }])!, 'CYLINDRICAL_SURFACE')
  assert.equal(cad.build([cylinder, { ...bore, reference: 1, x: 12, through: false }])!.analytic, null)
  assert.equal(cad.section(stack, 0, 50)!.analytic, null)
})

test('a linked circular sketch on Front exports a world-space cylinder and does not track later host edits', () => {
  const sketch = { ...cylinder, sketch: true, support: 1, z: 0 }
  const fs = [sketch, feature({ profile: 1, depth: 10 })]
  const p = cad.build(fs)!
  fs[0].width = 1
  assert.deepEqual(p.analytic!.centroid, [3, -5, -6])
  assert.match(inspect(p, 'CYLINDRICAL_SURFACE'), /DIRECTION\('',\(0\.0*,-1\.0*,0\.0*\)\)/)
})

test('STEP refuses a detached analytical result without the source history', () => {
  const p = cad.build([cylinder])!
  assert.throws(() => cad.step({ ...p }), /original|source/i)
})

test('rotating circular stock or its coaxial tool cannot turn a tube into slivers', () => {
  const blank = feature({ shape: 1, width: 2000, depth: 10 })
  const hole = feature({ shape: 1, width: 1999.8, through: true, cut: true, angle: 1 })
  for (const angle of [0, 1.40625, 90, 343.2]) {
    const p = cad.build([{ ...blank, angle }, hole])!
    assert.equal(p.topology.shells, 1)
    assert.equal(p.topology.euler, 0)
    check(p.analytic!.volume, 10 * Math.PI * 0.1 * 1999.9)
    assert(Math.abs(p.volume / p.analytic!.volume - 1) < 0.001)
    assert.equal(inspect(p, 'CYLINDRICAL_SURFACE').match(/=CLOSED_SHELL\(/g)?.length, 1)
    assert.throws(
      () =>
        cad.build([
          { ...blank, angle },
          { ...hole, width: 2000 },
        ]),
      /entire part/,
    )
    const tube = cad.build([{ ...blank, shape: 8, length: 1000, angle }, hole])!
    assert.equal(tube.topology.shells, 1)
  }
})
test('two intersecting cylinder walls share their true generators, clipped circular edges and cap wires', async () => {
  const q = await (
    await import('../src/queries.ts')
  ).startQueries(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
  const a = feature({ shape: 1, width: 20, depth: 30 })
  const b = { ...a, x: 10 }
  const lens = 100 * ((2 * Math.PI) / 3 - Math.sqrt(3) / 2)
  for (const op of ['union', 'cut', 'intersection']) {
    const doc = [a, { ...b, cut: op === 'cut', through: op === 'cut', intersect: op === 'intersection' }]
    const p = cad.build(doc)!
    const area = op === 'union' ? 200 * Math.PI - lens : op === 'cut' ? 100 * Math.PI - lens : lens
    const perimeter = 20 * Math.PI * (op === 'union' ? 4 / 3 : op === 'cut' ? 1 : 2 / 3)
    assert(p.analytic, op)
    check(p.analytic.volume, 30 * area)
    check(p.analytic.area, 2 * area + 30 * perimeter)
    check(p.analytic.centroid[0], op === 'cut' ? (-5 * lens) / area : 5)
    const step = inspect(p, 'CYLINDRICAL_SURFACE')
    assert.equal(step.match(/=EDGE_CURVE\(/g)?.length, 6)
    assert.equal(step.match(/=CIRCLE\(/g)?.length, 4)
    assert.equal(step.match(/=CYLINDRICAL_SURFACE\(/g)?.length, 2)
    const h = q.solidPoints(doc, [
      { x: 5, y: 0, z: 15 },
      { x: 5, y: Math.sqrt(75), z: 15 },
      { x: 5, y: 12, z: 15 },
    ])
    assert(h.every((x) => x.analytic))
    check(h[0].signedDistance, op === 'union' ? -Math.sqrt(75) : op === 'cut' ? 5 : -5)
    check(h[1].signedDistance, 0)
    check(h[2].signedDistance, op === 'intersection' ? 12 - Math.sqrt(75) : 3)
  }
})
test('unequal parallel cylinders use the common chord and retain axial orientation through transforms', () => {
  const a = feature({ shape: 1, width: 10, depth: 6 })
  const b = { ...a, width: 6, x: 0, y: 4, intersect: true }
  const p = cad.build([
    a,
    b,
    feature({ transform: 1, dir_y: 1, dir_z: 0, angle: 90 }),
    feature({ transform: 3, factor: 2 }),
  ])!
  const half = 4.5 * Math.PI
  const area = 25 * Math.atan2(3, 4) - 12 + half
  check(p.analytic!.volume, 48 * area)
  check(p.analytic!.centroid[0], 6)
  check(p.analytic!.centroid[1], (8 * half) / area)
  inspect(p, 'CYLINDRICAL_SURFACE')
  assert.equal(cad.build([a, { ...b, depth: 3 }])!.analytic, null)
  assert.equal(cad.build([a, b, feature({ width: 1, length: 1, depth: 2 })])!.analytic, null)
})

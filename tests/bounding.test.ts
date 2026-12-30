import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject } from '../src/project.ts'

const engine = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const source = feature({ name: 'Source', x: 7, y: -8, z: 1, width: 6, length: 8, depth: 10 })
const bound = (shell_kind: number, thickness = 0) => feature({ name: 'Stock', shell_kind, thickness })
const near = (actual: number, expected: number) =>
  assert(Math.abs(actual - expected) < 1e-7, actual + ' vs ' + expected)
const vector = (actual: number[], expected: number[]) => {
  assert.equal(actual.length, expected.length)
  actual.forEach((n, i) => near(n, expected[i]))
}

test('bounding box follows source edits, rotations, suppression, and clearance on each side', () => {
  const plan = [source, bound(5, 1)]
  const part = engine.build(plan)!
  near(part.volume, 960)
  vector(part.box.min, [3, -13, 0])
  vector(part.box.max, [11, -3, 12])
  near(engine.build([{ ...source, angle: 45 }, bound(5)])!.volume, 980)
  near(engine.build([source, { ...bound(5, 1), hidden: true }])!.volume, 480)
  const opened = readProject(JSON.stringify({ ...empty(), features: plan }))
  opened.features[0].width = 12
  near(engine.build(opened.features)!.volume, 1680)
  near(
    engine.build([...plan, feature({ width: 2, length: 2, through: true, cut: true, x: 7, y: -8 })])!.volume,
    912,
  )
  assert.equal(part.topology.shells, 1)
  assert.equal(part.topology.voids, 0)
  assert.match(new TextDecoder().decode(engine.step(part)), /CLOSED_SHELL/)
})

test('X, Y and Z cylindrical blanks retain axis, center, circular STEP walls and overhangs', () => {
  for (const [kind, radialSquare, span] of [
    [6, 41, 6],
    [7, 34, 8],
    [8, 25, 10],
  ]) {
    const plan = [source, bound(kind, 1)]
    const doc = readProject(JSON.stringify({ ...empty(), features: plan }))
    const part = engine.build(doc.features)!
    assert(part.analytic)
    vector(part.analytic.centroid, [7, -8, 6])
    const radius = Math.sqrt(radialSquare) + 1
    near(part.analytic.volume, Math.PI * radius ** 2 * (span + 2))
    const sizes = part.box.max.map((max, i) => max - part.box.min[i])
    sizes.forEach((v, i) => near(v, i === kind - 6 ? span + 2 : 2 * radius))
    const step = new TextDecoder().decode(engine.step(part))
    assert.match(step, /CYLINDRICAL_SURFACE/)
    assert.equal(step.match(/CLOSED_SHELL/g)?.length, 1)
    assert(engine.stl(part).length > 84)
  }
})

test('cylinder solves a three-point support circle and a two-point obtuse case', () => {
  for (const y of [4, 1]) {
    const path = [
      { x: 0, y: 0 },
      { x: 6, y: 0 },
      { x: 2, y },
    ]
    const part = engine.build([{ ...source, shape: 4, width: 6, length: y, path }, bound(8)])!
    assert(part.analytic)
    vector(part.analytic.centroid, [7, y === 4 ? -9 : -8.5, 6])
    near(part.analytic.volume, (y === 4 ? 10 : 9) * 10 * Math.PI)
  }
})

test('tilted cylinders and balls use true outer supports beyond inscribed display facets', () => {
  const turn = feature({ transform: 1, dir_x: 1, dir_z: 0, angle: 30 })
  const shaft = feature({ shape: 1, width: 6, depth: 8, z: -4 })
  const box = engine.build([shaft, turn, bound(5)])!
  const y = 2 + (3 * Math.sqrt(3)) / 2,
    z = 2 * Math.sqrt(3) + 1.5
  vector(box.box.max, [3, y, z])
  vector(box.box.min, [-3, -y, -z])
  const around = engine.build([shaft, turn, bound(8)])!
  near(around.analytic!.volume, Math.PI * y * y * 2 * z)
  const ball = feature({ shape: 7, width: 10, z: -5 })
  near(engine.build([ball, turn, bound(5)])!.volume, 1000)
  near(engine.build([ball, turn, bound(6)])!.analytic!.volume, 250 * Math.PI)
})

test('bounding features reject missing stock, invalid kinds, and incompatible settings', () => {
  assert.throws(() => engine.build([bound(5)]), /Stock/)
  for (const f of [
    bound(9),
    bound(5, -1),
    bound(6, 10001),
    { ...bound(7), open_face: 1 },
    { ...bound(8), cut: true },
  ])
    assert.throws(() => engine.build([source, f]), /Stock/)
  assert.throws(() => readProject(JSON.stringify({ ...empty(), features: [source, bound(9)] })))
  near(engine.build([source, bound(5)])!.volume, 480)
})

test('rounded blocks use the supported core plus the original blend radius', () => {
  const turn = feature({ transform: 1, angle: 21 })
  const blend = feature({ dress: 1, reference: 1, edge: 300, radius: 1 })
  const model = engine.build([source, blend, turn, bound(8)])!
  near(model.analytic!.volume, Math.PI * (Math.sqrt(13) + 1) ** 2 * 10)
})

test('stock sizing reports clearance errors and cannot disguise invalid source topology', () => {
  assert.throws(() => engine.build([source, bound(5, -0.1)]), /clearance/)
  const corner = feature({ ...source, x: source.x + 6, y: source.y + 8 })
  assert.throws(() => engine.build([source, corner, bound(6)]), /closed manifold/)
})

test('an off-axis bore keeps exact outer supports after rotating the cylinder seam', () => {
  const disk = feature({ shape: 1, width: 10, depth: 8 })
  const bore = feature({ shape: 1, width: 2, cut: true, through: true, x: 2 })
  const twist = feature({ transform: 1, angle: 1.4 })
  const box = engine.build([disk, bore, twist, bound(5)])!
  vector(box.box.max, [5, 5, 8])
  vector(box.box.min, [-5, -5, 0])
  const cross = engine.build([disk, bore, twist, bound(7)])!
  near(cross.analytic!.volume, 410 * Math.PI)
})

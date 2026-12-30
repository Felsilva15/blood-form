import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { feature, empty } from '../src/project.ts'
const engine = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const blank = feature({ width: 40, length: 20, depth: 10 })
const doc = { ...empty(), features: [blank] }
const near = (a: number, b: number) =>
  assert(Math.abs(a - b) < 1e-7 * Math.max(1, Math.abs(b)), a + ' vs ' + b)
const h = { x: 0, y: 0, z: 0, angle: 0, fixed: true }
test('centroidal inertia of a rotated block gives physical units and principal directions', () => {
  const turn = feature({ transform: 1, angle: 30, dir_z: 1, x: 2000, y: -5000, z: 5 })
  const report = engine.principalInertia({ ...doc, features: [blank, turn] })
  near(report.grams, 21.6)
  near(report.center[0], 2000)
  near(report.center[1], -5000)
  near(report.center[2], 10)
  const [a, b, c] = report.axes
  near(a.moment, (21.6 * 500) / 12)
  near(b.moment, (21.6 * 1700) / 12)
  near(c.moment, (21.6 * 2000) / 12)
  near(a.radius, Math.sqrt(500 / 12))
  near(Math.abs(a.direction[0]), Math.cos(Math.PI / 6))
  near(Math.abs(a.direction[1]), 0.5)
  near(report.tensor[3], ((a.moment - b.moment) * Math.sqrt(3)) / 4)
  for (const axis of report.axes) assert(axis.unique)
})
test('nested assemblies rotate tensors and use per-source densities and active mate positions', () => {
  const grain = feature({ width: 10, length: 10, depth: 10 })
  const outer = {
    ...empty(),
    features: [grain],
    instances: [h, { ...h, component: 1, x: 20 }, { ...h, component: 1, x: 150, suppressed: true }],
    components: [
      {
        name: 'Carrier',
        material: 'Brass' as const,
        features: [grain],
        instances: [{ ...h, x: 10 }],
        components: [],
      },
    ],
  }
  const report = engine.principalInertia(outer, true)
  near(report.grams, 11.2)
  const x = (30 * 8.5) / 11.2
  near(report.center[0], x)
  const self = (11.2 * 200) / 12
  near(report.axes[0].moment, self)
  near(report.axes[1].moment, self + 2.7 * x * x + 8.5 * (30 - x) ** 2)
  near(report.axes[2].moment, report.axes[1].moment)
  assert.deepEqual(
    report.axes.map((a) => a.unique),
    [true, false, false],
  )
  near(engine.principalInertia(outer, false).grams, 2.7)
})
test('without a preferred direction report repeated values, omit suppressed placements and reject empty input', () => {
  const cube = feature({ width: 5, length: 5, depth: 5 })
  const report = engine.principalInertia({ ...doc, features: [cube] })
  assert(report.axes.every((a) => !a.unique))
  assert.throws(() => engine.principalInertia(empty()))
  assert.throws(() => engine.principalInertia({ ...doc, instances: [{ ...h, suppressed: true }] }, true))
  assert.throws(() => engine.principalInertia({ ...doc, material: 'invalid' }))
})
test('principal moments remain sorted for oblique members with a repeated eigenvalue', () => {
  const part = feature({ width: 12, length: 8, depth: 8 })
  const { axes } = engine.principalInertia(
    { ...empty(), features: [part], instances: [{ ...h, angle: 10 }] },
    true,
  )
  assert(axes[0].moment <= axes[1].moment && axes[1].moment <= axes[2].moment)
  assert.deepEqual(
    axes.map((axis) => axis.unique),
    [true, false, false],
  )
})

test('a slender tilted component retains its axial mass moment', () => {
  const rod = feature({ width: 10000, length: 0.01, depth: 0.01 })
  const tilted = { ...h, angle: 35, angle_x: 50, angle_y: 40 }
  const { axes } = engine.principalInertia({ ...empty(), features: [rod], instances: [tilted] }, true)
  const expected = (0.0027 * 2 * 0.01 ** 2) / 12
  near(axes[0].moment / expected, 1)
})

test('slender geometry retains mass and axial moment through feature and assembly rotations', () => {
  const rod = feature({ width: 10000, length: 0.01, depth: 0.01 })
  const pose = { ...h, angle: -40, angle_x: 32, angle_y: 127, x: -21, z: 70 }
  const mass = 0.0027
  const axial = (mass * (0.01 ** 2 + 0.01 ** 2)) / 12
  const transverse = (mass * (10000 ** 2 + 0.01 ** 2)) / 12
  for (const angle of [54, -25, 143, 179]) {
    const turn = feature({ transform: 1, angle, dir_x: 1, dir_y: 3, dir_z: 2 })
    for (const assembly of [false, true]) {
      const report = engine.principalInertia(
        { ...empty(), features: [rod, turn], instances: [pose] },
        assembly,
      )
      near(report.grams / mass, 1)
      near(report.axes[0].moment / axial, 1)
      near(report.axes[1].moment / transverse, 1)
      near(report.axes[2].moment / transverse, 1)
      near(report.axes[0].radius / Math.sqrt(axial / mass), 1)
      assert(report.axes[0].unique)
    }
  }
})

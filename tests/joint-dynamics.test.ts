import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { feature, empty, readProject, type Instance, type Project } from '../src/project.ts'
const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const base = { x: 0, y: 0, z: 0, angle: 0 }
const block = feature({ width: 100, length: 100, depth: 100 })
const fixture = (edit: Partial<Instance> = {}): Project => ({
  ...empty(),
  features: [block],
  instances: [
    { ...base, fixed: true },
    { ...base, x: 200, parent: 1, mate: 2, ...edit },
  ],
})
const near = (a: number, b: number, tol = 1e-8) => assert(Math.abs(a - b) < tol, a + ' vs ' + b)
const last = <T>(rows: T[]) => rows[rows.length - 1]

test('run without mutation and export a complete SI slide trace with force and speed saturation', () => {
  const doc = fixture({ travel_max: 40, dynamics: [{ axis: 1, effort: 0.54, velocity: 0.1 }] })
  const saved = JSON.stringify(doc)
  const report = cad.jointDynamics(doc, 1, 1, { force: 5, gravity: false, samples: 201 })
  near(report.mass, 2.7)
  near(report.applied, 0.54)
  near(report.rows[100].position, 25)
  near(report.rows[100].energy, 0.0135)
  near(report.peak, 0.1)
  assert.equal(last(report.rows).stop, 2)
  assert.equal(last(report.rows).speed, 0)
  const csv = report.csv.trimEnd().split('\r\n')
  assert.equal(csv.length, 202)
  assert.match(csv[0], /Travel mm,Velocity m\/s,Applied N,Gravity N,Kinetic energy J,Stop/)
  assert.match(last(csv), /,Upper$/)
  assert.equal(JSON.stringify(doc), saved)
})

test('compare viscous response against the continuous solution and handle reversal under friction', () => {
  const doc = fixture({ travel_min: -2000, travel_max: 2000 })
  const speed = 0.3,
    load = -0.7,
    mass = 2.7
  for (const damping of [0.05, 0.4, 1, 8, 1e4]) {
    const result = cad.jointDynamics(doc, 1, 1, { settings: { damping }, gravity: false, speed, force: load })
    for (const row of result.rows) {
      const terminal = load / damping
      const decay = Math.exp((-damping * row.time) / mass)
      near(row.speed, terminal + (speed - terminal) * decay)
      near(row.position, 1000 * (terminal * row.time + (((speed - terminal) * mass) / damping) * (1 - decay)))
    }
  }
  const q = cad.jointDynamics(doc, 1, 1, {
    gravity: false,
    speed: 0.3,
    force: -1.35,
    settings: { friction: 0.27 },
  })
  near(q.rows[25].position, 75)
  near(last(q.rows).speed, -0.2)
  near(last(q.rows).position, 25)
})

test('coupled loads are rejected, while saving and editing independent settings stays possible', () => {
  const doc = fixture({
    mate: 5,
    dynamics: [
      { axis: 0, damping: 0.1 },
      { axis: 2, friction: 0 },
    ],
  })
  doc.instances.push({
    ...base,
    x: 400,
    parent: 1,
    mate: 2,
    driver: 2,
    ratio: 1,
    link_source: 2,
    link_target: 2,
  })
  assert.throws(() => cad.jointDynamics(doc, 1, 1), /coupled follower/)
  const settings = { effort: 1, velocity: 2 }
  const changed = cad.jointDynamics(doc, 1, 1, { settings, study: false })
  assert.deepEqual(changed.dynamics, [...doc.instances[1].dynamics!, { axis: 1, ...settings }])
  assert.deepEqual(changed.rows, [])
  const original = structuredClone(doc.instances)
  doc.instances[1].dynamics = changed.dynamics
  doc.assembly_configurations = [
    { name: 'Original', material: doc.material, materials: [], instances: original },
  ]
  const loaded = readProject(JSON.stringify(doc))
  assert.deepEqual(loaded.instances, doc.instances)
  assert.deepEqual(loaded.assembly_configurations, doc.assembly_configurations)
  const cleared = cad.jointDynamics(loaded, 1, 1, { settings: {}, study: false })
  assert.deepEqual(cleared.dynamics, original[1].dynamics)
  assert.throws(() => cad.jointDynamics(loaded, 2, 1))
  assert.equal(cad.rebase(original.slice(0, 2), 1, 1, 1).dynamics, undefined)
  assert.deepEqual(cad.rebase(original.slice(0, 2), 1, 1, 5).dynamics, original[1].dynamics)
})

test('nested rigid payloads use leaf materials, omit hidden leaves and project helical virtual work', () => {
  const doc = fixture({ mate: 4, lead: 20, component: 1, angle_x: 60 })
  doc.components = [
    {
      name: 'Weights',
      features: [block],
      material: 'Brass',
      instances: [base, { ...base, x: 300, suppressed: true }],
      components: [],
    },
  ]
  const q = cad.jointDynamics(doc, 1, 0, { duration: 0.025 })
  const lead = 0.02 / (2 * Math.PI)
  near(q.mass, 8.5)
  near(q.effective, 8.5 * (0.1 ** 2 / 6 + lead ** 2))
  near(q.rows[0].gravity, (-8.5 * 9.80665 * lead) / 2)
  near(last(q.rows).speed, (0.025 * q.rows[0].gravity) / q.effective)
  assert.match(q.csv, /Spin deg,Velocity rad\/s,Applied N m,Gravity N m/)
})

test('invalid settings and drive requests cannot be applied or silently retained', () => {
  for (const dynamics of [
    [{ axis: 1, velocity: 0 }],
    [{ axis: 1, damping: -1 }],
    [{ axis: 1, effort: 1e10 }],
    [{ axis: 1, friction: -0.1 }],
    [
      { axis: 1, damping: 1 },
      { axis: 1, friction: 1 },
    ],
    [{ axis: 0, damping: 0 }],
    [{ axis: 1 }],
  ]) {
    const doc = fixture({ dynamics })
    assert.throws(() => readProject(JSON.stringify(doc)))
    assert.throws(() => cad.jointDynamics(doc, 1, 1))
  }
  const doc = fixture()
  for (const options of [
    { duration: 0 },
    { samples: 1 },
    { samples: 202 },
    { duration: 11 },
    { speed: 0.2, settings: { velocity: 0.1 } },
    { force: NaN },
    { settings: { friction: Infinity } },
  ]) {
    assert.throws(() => cad.jointDynamics(doc, 1, 1, options))
  }
  assert.throws(() => cad.jointDynamics(doc, 0, 1))
  assert.throws(() => cad.jointDynamics(doc, 1, 0))
  assert.throws(() => cad.jointDynamics(fixture({ suppressed: true }), 1, 1))
  assert.throws(() => cad.jointDynamics(doc, 1, 1, { study: false, settings: { effort: -1 } }))
})

// Compare gravity with the slope of potential energy obtained by solving
// nearby mate poses. This also exercises arbitrary as-built connector frames.
test('joint gravity agrees with virtual work on all independent coordinates', () => {
  for (const [mate, axes] of [
    [1, [0]],
    [2, [1]],
    [3, [0, 1]],
    [4, [0]],
    [5, [0, 1, 2]],
    [6, [0, 1]],
  ] as const) {
    for (const axis of axes) {
      const doc = fixture({
        mate,
        angle: 42,
        angle_x: -13,
        angle_y: 66,
        joint_x: 14,
        joint_y: -28,
        joint_z: 6,
        joint_rx: 54,
        joint_ry: -17,
        joint_rz: 8,
        spin: mate === 2 ? 0 : 47,
        travel: mate === 1 || mate === 4 ? 0 : -42,
        cross_travel: mate === 5 ? 18 : 0,
        lead: mate === 4 ? -40 : 1,
      })
      Object.assign(doc.instances[0], { angle: 14, angle_x: 31, angle_y: 27 })
      doc.instances.push({ ...base, x: 55, y: 15, z: 120, parent: 2 })
      const key = (['spin', 'travel', 'cross_travel'] as const)[axis]
      const energy = (delta: number) => {
        const trial = structuredClone(doc)
        trial.instances[1][key] = doc.instances[1][key]! + delta * (axis === 0 ? 180 / Math.PI : 1000)
        const report = cad.principalInertia(trial, true)
        return 9.80665 * report.grams * report.center[2] * 1e-6
      }
      const h = 1e-5
      const sample = cad.jointDynamics(doc, 1, axis, { duration: 0.01, samples: 2 }).rows[0]
      near(sample.gravity, (energy(-h) - energy(h)) / (2 * h), 1e-7)
    }
  }
})

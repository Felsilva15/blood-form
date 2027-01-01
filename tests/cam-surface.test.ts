import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { readProject } from '../src/project.ts'

const engine = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const sample = (name: string) => readFileSync(new URL('../examples/cam/' + name, import.meta.url), 'utf8')

test('cleanup follows verified residual corners on the compiled mill grid', () => {
  const request = JSON.parse(sample('cleanup.json'))
  const rest = engine.planCam(request)
  assert.equal(rest.checkpoints[0].heights[24 * 160 + 24], 0)
  assert.equal(rest.checkpoints[1].heights[24 * 160 + 24], -4)
  assert.equal(rest.max_overcut, 0)
  const [trace] = rest.engagement!
  assert.ok(trace.skipped_mm > trace.cut_mm)
  request.operations[1].kind = 'pocket'
  const repeated = engine.planCam(request)
  assert.ok(rest.cut_mm < repeated.cut_mm / 2)
  assert.ok(Math.abs(rest.removed - repeated.removed) < 1)
  request.operations[1].kind = 'adaptive'
  request.operations[1].engagement = 95
  const adaptive = engine.planCam(request)
  assert.equal(adaptive.max_overcut, 0)
  assert.ok(adaptive.engagement![0].peak_degrees <= 180)
})

test('compiled ball sweep agrees with direct spherical samples along the motion', () => {
  const plan = engine.planCam(sample('ball-ramp.json'))
  const event = plan.changes[0]
  assert.equal(event.depths!.length, event.cells.length)
  assert.equal(plan.comparison, 'unchecked')
  for (const row of [25, 32, 37]) {
    const dy = (row + 0.5) / 4 - 8
    for (const column of [18, 32, 60, 97, 104]) {
      const x = (column + 0.5) / 4
      let expected = 0
      for (let i = 0; i <= 10000; i++) {
        const t = i / 10000
        const dx = x - (5 + 20 * t)
        const q = 4 - dx * dx - dy * dy
        if (q >= 0) expected = Math.min(expected, 2 - 5 * t - Math.sqrt(q))
      }
      assert.ok(Math.abs(expected - plan.heights[row * 120 + column]) < 1e-5)
    }
  }
})

test('shallow and steep drafted molds stay above independent analytic sections', () => {
  const project = readProject(sample('mold.bloodform'))
  const raw = sample('mold.json')
  const spec = JSON.parse(raw)
  for (const angle of [15, 30, 45]) {
    project.features[1].draft = angle
    assert.equal(engine.build(project.features)!.topology.shells, 1)
    const report = engine.planCam(raw, project.features)
    assert.equal(report.comparison, 'relief tiles')
    assert.equal(report.unknown_cells, 0)
    assert.ok(report.max_overcut < 1e-7)
    assert.ok(report.surface!.cusp <= spec.operations[0].scallop)
    assert.ok(report.removed_min <= report.removed && report.removed <= report.removed_max)
    let excess = 0
    for (let row = 0; row < report.rows; row++) {
      const y = (row + 0.5) / 4
      for (let column = 0; column < report.columns; column++) {
        const x = (column + 0.5) / 4
        const inset = Math.max(0, Math.min(x - 1, y - 1, 21 - x, 13 - y))
        const nominal = -7 + Math.min(5, inset / Math.tan((Math.PI * angle) / 180))
        const residual = report.heights[row * report.columns + column] - nominal
        assert.ok(residual > -1e-7)
        excess = Math.max(excess, residual)
      }
    }
    assert.ok(excess > 0 && excess < 4)
    assert.ok(report.path.moves.some((m, i, all) => m.kind === 'cut' && m.z !== all[i - 1].z))
  }
  spec.operations[0].heights = [-1]
  assert.throws(() => engine.planCam(spec, project.features), /competing heights/)
})

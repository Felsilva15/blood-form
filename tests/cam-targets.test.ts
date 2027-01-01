import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { feature, readProject } from '../src/project.ts'

const engine = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const example = (file: string) => readFileSync(new URL('../examples/cam/' + file, import.meta.url), 'utf8')
const raw = example('linked-plate.json')
const plate = () => readProject(example('linked-plate.bloodform'))
const drillJob = (target: string) =>
  JSON.stringify({
    machine: 'mill',
    stock: { width: 64, length: 40, depth: 14 },
    clearance: 6,
    tool: { diameter: 4, flute: 16, feed: 320, plunge: 60 },
    operations: [{ kind: 'drill', target, step_down: 3 }],
  })

test('saved linked plate and external job regenerate the same cuts after reopen', () => {
  const part = plate()
  const stored = JSON.parse(example('linked-plate.bloodform')).manufacturing
  assert.equal(stored.part, true)
  assert.deepEqual(JSON.parse(stored.job), JSON.parse(raw))
  const report = engine.planCam(raw, part.features)
  const reopened = readProject(JSON.stringify(part))
  assert.deepEqual(engine.planCam(stored.job, reopened.features), report)
  assert.deepEqual(
    report.tooling.map((event) => event.tool_id),
    [1, 2],
  )
  const volume = (600 - (4 - Math.PI) * 4) * 5 + 160 * Math.PI
  assert.ok(report.removed_min <= volume && volume <= report.removed_max)
  assert.ok(Math.abs(report.removed - volume) < 0.01 * volume)
  assert.equal(report.heights[80 * 240 + 120], -5)
  assert.equal(report.heights[24 * 240 + 24], -10)
  assert.ok(
    report.preview
      .trim()
      .split('\n')
      .every((line) => /^\(.*\)$/.test(line)),
  )
  const [blank, tray, holes] = reopened.features
  assert.deepEqual(engine.planCam(raw, [blank, holes, tray]), report)
  tray.parameters = 'depth = 3'
  holes.dx = 44
  const changed = engine.planCam(raw, reopened.features)
  assert.equal(changed.heights[80 * 240 + 120], -3)
  assert.equal(changed.heights[24 * 240 + 32], -10)
  assert.equal(changed.heights[24 * 240 + 22], 0)
})

test('named operations reject duplicates, suppression, disappearance, role mismatches and conflicting geometry', () => {
  const { features } = plate()
  const [blank, tray, holes] = features
  assert.throws(() => engine.planCam(raw), /part/)
  assert.throws(() => engine.planCam(raw, [blank, tray]), /target missing/)
  assert.throws(() => engine.planCam(raw, [{ ...blank, name: tray.name }, tray, holes]), /Ambiguous/)
  assert.throws(() => engine.planCam(raw, [blank, tray, { ...holes, hidden: true }]), /suppressed/)
  assert.throws(
    () => engine.planCam(raw, [blank, { ...tray, name: holes.name }, { ...holes, name: tray.name }]),
    /match/,
  )
  const mixed = JSON.parse(raw)
  mixed.operations[0].depth = 2
  assert.throws(() => engine.planCam(mixed, features), /explicit/)
  const obstructed = JSON.parse(raw)
  obstructed.fixtures[0].x = 30
  assert.throws(() => engine.planCam(obstructed, features), /fixture/)
})

test('STEP recovery keeps blind and through holes distinct in the stock-local frame', () => {
  const block = feature({ width: 64, length: 40, depth: 14 })
  const hole = feature({ shape: 1, x: 15, width: 4, through: true, cut: true })
  const blind = feature({ shape: 1, x: -8, y: 5, width: 4, reference: 1, depth: 7, cut: true })
  const original = engine.build([block, hole, blind])!
  const recovered = readProject(engine.importStep(engine.step(original)))
  const restored = engine.build(recovered.features)!
  assert.equal(restored.topology.shells, 1)
  assert.ok(Math.abs(restored.analytic!.volume - original.analytic!.volume) < 1e-6)
  const cuts = recovered.features.filter((f) => f.cut)
  assert.equal(cuts.length, 2)
  for (const f of cuts) {
    const report = engine.planCam(drillJob(f.name), recovered.features)
    const steps = report.path.moves.filter((m) => m.kind === 'plunge')
    assert.equal(steps[0].x, f.through ? 47 : 24)
    assert.equal(steps[0].y, f.through ? 20 : 25)
    assert.equal(steps.at(-1)!.z, f.through ? -14 : -7)
  }
})

test('DXF closed outline drives a pocket through a referenced extrusion', () => {
  const block = feature({ width: 64, length: 40, depth: 14 })
  const drawing = feature({
    sketch: true,
    shape: 4,
    width: 30,
    length: 16,
    path: [
      { x: 0, y: 0 },
      { x: 30, y: 0 },
      { x: 24, y: 16 },
      { x: 0, y: 16 },
    ],
  })
  const [profile] = readProject(engine.importDxf(engine.dxf(drawing))).features
  const rows = [
    block,
    { ...profile, reference: 1 },
    feature({ name: 'Tray', profile: 2, cut: true, depth: 5 }),
  ]
  assert.equal(engine.build(rows)!.topology.shells, 1)
  const job = JSON.parse(drillJob('Tray'))
  job.operations[0].kind = 'pocket'
  job.operations[0].step_over = 1
  const result = engine.planCam(job, rows)
  assert.ok(result.removed > 0)
  assert.equal(Math.min(...result.path.moves.map((m) => m.z)), -5)
})

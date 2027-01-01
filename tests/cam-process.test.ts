import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { readProject } from '../src/project.ts'

const engine = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const example = (name: string) => readFileSync(new URL('../examples/cam/' + name, import.meta.url), 'utf8')
const raw = example('process.json')

test('saved tools resolve CAD pockets and a four-hole pattern before explicit review', () => {
  const part = readProject(example('linked-plate.bloodform'))
  const request = JSON.parse(raw)
  const preview = engine.processCam(raw)
  assert.equal(preview.approved, false)
  assert.deepEqual(
    preview.operations.map((op) => [op.target, op.tool, op.tool_id]),
    [
      ['Tray', 'End mill 4', 1],
      ['Mounts', 'Drill 4', 2],
    ],
  )
  assert.equal(preview.report.checkpoints.length, 2)
  assert.equal(preview.report.unknown_cells, 0)
  assert.equal(preview.report.heights[80 * 240 + 120], -5)
  assert.equal(preview.report.heights[24 * 240 + 24], -10)
  assert.deepEqual(engine.planCam(preview.job, part.features), preview.report)
  request.features = part.features
  request.approval = preview.revision
  const approved = engine.processCam(JSON.stringify(request))
  assert.equal(approved.approved, true)
  assert.equal(approved.revision, preview.revision)
  assert.deepEqual(approved.report, preview.report)
  request.approval += 'x'
  assert.throws(() => engine.processCam(JSON.stringify(request)), /stale/)
})

test('edits invalidate approval and the next preview uses fresh geometry and tool settings', () => {
  const request = JSON.parse(raw)
  request.approval = engine.processCam(raw).revision
  request.tools[0].tool.feed += 10
  assert.throws(() => engine.processCam(JSON.stringify(request)), /stale/)
  request.tools[0].tool.feed -= 10
  request.features[1].depth = 3
  request.features[2].dx = 44
  assert.throws(() => engine.processCam(JSON.stringify(request)), /stale/)
  const previous = request.approval
  delete request.approval
  const revised = engine.processCam(JSON.stringify(request))
  assert.equal(revised.approved, false)
  assert.notEqual(revised.revision, previous)
  assert.equal(revised.report.heights[80 * 240 + 120], -3)
  assert.equal(revised.report.heights[24 * 240 + 32], -10)
  assert.equal(revised.report.heights[24 * 240 + 22], 0)
  assert.deepEqual(engine.planCam(revised.job, request.features), revised.report)
})

test('ambiguous or stale names and unrecognized fields fail before issuing a preview', () => {
  const request = JSON.parse(raw)
  request.tools[1].name = request.tools[0].name
  assert.throws(() => engine.processCam(JSON.stringify(request)), /Ambiguous tool/)
  request.tools[1].name = 'Other'
  assert.throws(() => engine.processCam(JSON.stringify(request)), /unknown tool/)
  assert.throws(() => engine.processCam(raw.replace('"mm"', '"in"')), /mm/)
  assert.throws(() => engine.processCam(raw.replace('"width": 30', '"width": 31, "width": 30')), /duplicate/)
  assert.throws(() => engine.processCam(raw.replace('"radius": 2', '"unverified": 2')), /unsupported/)
  assert.throws(() => engine.processCam(raw.replace('"Blank"', '"Mounts"')), /Ambiguous/)
  assert.throws(() => engine.processCam(raw.replace('"x": 59', '"x": 30')), /fixture/)
})

test('recipe resolves cutting data against material and preserves round workholding identity', () => {
  const recipe = JSON.parse(raw)
  recipe.material = '6082-T6'
  recipe.operations[0].operation.cutting = { material: '6082-T6', feed: 260 }
  Object.assign(recipe.fixtures[0], { id: 51, role: 'support', shape: 'cylinder', length: 8 })
  const simulate = () => engine.processCam(JSON.stringify(recipe))
  const initial = simulate()
  const resolved = JSON.parse(initial.job)
  assert.equal(resolved.material, recipe.material)
  assert.equal(initial.report.path.moves.find((m) => m.kind === 'cut')?.feed, 260)
  assert.deepEqual(resolved.fixtures, recipe.fixtures)
  assert.deepEqual(initial.report, engine.planCam(resolved, recipe.features))
  recipe.material = '7075-T6'
  assert.throws(simulate, /material/)
  recipe.material = '6082-T6'
  recipe.approval = initial.revision
  recipe.fixtures[0].id += 1
  assert.throws(simulate, /stale/)
})

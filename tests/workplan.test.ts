import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readProject, feature } from '../src/project.ts'
import { startEngine, type CamJob } from '../src/engine.ts'
const e = await startEngine(readFileSync('src/bloodform.wasm'))
const plate = () => readProject(readFileSync('examples/cam/linked-plate.bloodform', 'utf8'))
const job = (): CamJob => ({ ...JSON.parse(plate().manufacturing!.job), review: true })
const uid = 'c530c223-e506-4c35-8a73-75324413a2b0'
test('reusing a name cannot redirect a pinned operation', () => {
  const p = plate(),
    j = job()
  p.features[1].cam_id = uid
  j.operations[0].source_id = uid
  assert.equal(e.planCam(j, p.features).checkpoints.length, 2)
  p.features[1].name = 'Original Tray'
  p.features.push(feature({ name: 'Tray', reference: 1, cut: true, width: 8, length: 8, x: -22, depth: 3 }))
  assert.throws(() => e.planCam(j, p.features), /rebind/i)
  p.features[3].cam_id = uid
  assert.throws(() => readProject(JSON.stringify(p)))
})
test('setup frames and linked bounds use model coordinates', () => {
  const p = plate(),
    j = job()
  const a = e.camLayout(j, p.features, true)
  assert.deepEqual(a.origin, { x: -30, y: -20, z: 10 })
  assert.ok(a.contours.some((c) => c.row === 1 && c.points.length >= 4))
  const side = e.camLayout(j, [], false, 'right')
  assert.deepEqual(side.n, { x: 1, y: 0, z: 0 })
  assert.throws(() => e.camLayout(j, p.features, true, 'right'))
  assert.throws(() => e.camLayout(j, [], false, 'invalid'))
})
test('a later tool edit preserves the preceding dependency key', () => {
  const p = plate(),
    j = job()
  const a = e.camLayout(j, p.features, true).keys
  j.tools![1].feed += 1
  const b = e.camLayout(j, p.features, true).keys
  assert.equal(a[0], b[0])
  assert.notEqual(a[1], b[1])
  j.operations.reverse()
  assert.notEqual(e.camLayout(j, p.features, true).keys[0], a[0])
})
test('failed contact returns a location without exposing executable motion', () => {
  const p = plate(),
    j = job()
  j.fixtures![0].x = 30
  assert.throws(
    () => e.planCam(j, p.features),
    (err: any) => err.event?.at === 3 && err.event.op === 0 && Number.isFinite(err.event.x) && !err.path,
  )
})

test('directed finishing loops preserve closure and reject an unavailable start', () => {
  const p = plate(),
    j = job()
  const op = j.operations[0]
  op.kind = 'finish'
  op.step_over = 0
  j.operations = [op]
  const baseline = e.planCam(j, p.features).path.moves
  op.chain = { start: 1, reverse: true }
  const reversed = e.planCam(j, p.features).path.moves
  assert.equal(reversed[1].x, baseline[3].x)
  assert.equal(reversed[3].x, baseline[1].x)
  assert.equal(reversed[6].x, reversed[1].x)
  assert.equal(reversed[6].y, reversed[1].y)
  op.chain.start = 4
  assert.throws(() => e.planCam(j, p.features), /start/i)
  op.kind = 'drill'
  assert.throws(() => e.planCam(j, p.features))
})

test('process planning checks pinned identity before resolving the target name', () => {
  const request = JSON.parse(readFileSync('examples/cam/process.json', 'utf8'))
  request.operations[0].operation.source_id = uid
  assert.throws(() => e.processCam(JSON.stringify(request)), /rebind/i)
})
test('a lone setup cannot inherit from an absent source', () => {
  const p = plate(),
    j = job()
  p.manufacturing!.id = uid
  p.manufacturing!.lastValid = e.camRevision(j, p.features, true)
  p.manufacturing!.parent = { id: crypto.randomUUID(), key: 'a'.repeat(64), count: 1 }
  assert.throws(() => readProject(JSON.stringify(p)))
})

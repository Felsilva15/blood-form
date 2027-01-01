import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { empty, feature, readProject } from '../src/project.ts'
import { startEngine } from '../src/engine.ts'

const engine = await startEngine(await readFile('src/bloodform.wasm'))
const source = await readFile('examples/cam/plate.json', 'utf8')
const job = engine.readCamJob(source)
const part = [feature({ name: 'Blank', width: 60, length: 40, depth: 10 })]

test('setup revision tracks authored geometry, tools, work offsets, order and attachment', () => {
  const original = engine.camRevision(job, part, false)
  assert.match(original.inputs, /^[0-9a-f]{64}$/)
  assert.match(original.design, /^[0-9a-f]{64}$/)
  const moved = [{ ...part[0], folder: 'Display only' }]
  assert.deepEqual(engine.camRevision(job, moved, false), original)
  const changed = engine.camRevision(job, [{ ...part[0], depth: 11 }], false)
  assert.notEqual(changed.design, original.design)
  assert.equal(changed.inputs, original.inputs)
  assert.notDeepEqual(engine.camRevision(job, part, true), original)
  for (const edit of [
    { tool: { ...job.tool, feed: job.tool.feed + 1 } },
    { origin: { x: 0, y: 3, z: 0 } },
    { operations: job.operations.toReversed() },
    { fixtures: [] },
    { resolution: 0.123 },
  ]) {
    const current = engine.camRevision({ ...job, ...edit }, part, false)
    assert.notEqual(current.inputs, original.inputs)
    assert.equal(current.design, original.design)
  }
  assert.throws(() => engine.camRevision({ ...job, future: true } as typeof job, part, false))
})

test('setup metadata is optional for legacy files and checked strictly when present', () => {
  const legacy = { version: 1, job: source, part: false }
  const parse = (fields: object) =>
    readProject(JSON.stringify({ ...empty(), manufacturing: { ...legacy, ...fields } })).manufacturing
  assert.deepEqual(parse({}), legacy)
  assert.throws(() => parse({ unsupported: 1 }), /manufacturing/i)
  const id = '0758e3d9-c9ff-4ce8-9f55-7b2d77d0bc46'
  const lastValid = engine.camRevision(job, part, false)
  assert.deepEqual(parse({ id, lastValid }), { ...legacy, id, lastValid })
  for (const update of [
    { id },
    { lastValid },
    { id: 'bad', lastValid },
    { id, lastValid: null },
    { id, lastValid, part: true },
    { id, lastValid: { ...lastValid, inputs: 23 } },
    { id, lastValid: { ...lastValid, algorithm: '<b>injected</b>' } },
    { id, lastValid: { ...lastValid, report: {} } },
  ])
    assert.throws(() => parse(update), /manufacturing/i)
})

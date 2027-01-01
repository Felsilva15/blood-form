import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { execFile } from 'node:child_process'
import { empty, readProject } from '../src/project.ts'
import { startEngine } from '../src/engine.ts'

const engine = await startEngine(await readFile('src/bloodform.wasm'))
const plate = await readFile('examples/cam/plate.json', 'utf8')

test('a legacy plate keeps its shape across migration, tool changes, persistence and headless replay', async () => {
  const reference = engine.planCam(plate)
  const job = engine.readCamJob(plate)
  assert.equal(job.version, 1)
  assert.deepEqual(
    job.operations.map((o) => o.id),
    [1, 2],
  )
  assert.deepEqual(engine.planCam(job).path, reference.path)
  job.tools = [{ ...job.tool, id: 6, plunge: 44 }]
  job.operations[1].tool_id = 6
  const plan = engine.planCam(job)
  assert.deepEqual(plan.heights, reference.heights)
  assert.equal(plan.tooling[1].tool_id, 6)
  assert.equal(plan.path.moves[plan.tooling[1].at].z, job.clearance)
  assert.ok(plan.path.moves.some((m) => m.op === 1 && m.feed === 44))
  const saved = JSON.stringify({
    ...empty(),
    manufacturing: { version: 1, part: false, job: JSON.stringify(job) },
  })
  const restored = readProject(saved)
  assert.deepEqual(engine.planCam(restored.manufacturing!.job), plan)
  const temp = await mkdtemp(join(tmpdir(), 'cam-roundtrip-'))
  try {
    const file = join(temp, 'plate.bloodform')
    await writeFile(file, saved)
    const { stdout } = await promisify(execFile)(
      process.execPath,
      ['--experimental-strip-types', 'scripts/cam.ts', '--project', file],
      { maxBuffer: 16 * 1024 * 1024 + 1 },
    )
    assert.deepEqual(JSON.parse(stdout), plan)
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
})

test('a setup cannot silently substitute missing tooling or discard unknown fields', () => {
  const job = engine.readCamJob(plate)
  job.operations[1].tool_id = 2
  assert.throws(() => engine.planCam(job), /missing tool/i)
  job.tools = [{ ...job.tool, id: 2 }]
  const encoded = JSON.stringify(job)
  assert.throws(() => engine.readCamJob(encoded.replace('"id":2', '"id":1,"id":2')))
  assert.throws(() => engine.readCamJob(encoded.replace('"id":2', '"speed":100,"id":2')))
  assert.throws(() =>
    readProject(JSON.stringify({ ...empty(), manufacturing: { version: 2, job: encoded, part: false } })),
  )
})

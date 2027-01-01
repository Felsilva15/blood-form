import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { readFile } from 'node:fs/promises'
import { readProject } from '../src/project.ts'
import { startEngine } from '../src/engine.ts'

const engine = await startEngine(await readFile('src/bloodform.wasm'))
const cli = (...args: string[]) =>
  promisify(execFile)(process.execPath, ['--experimental-strip-types', 'scripts/cam.ts', ...args], {
    maxBuffer: 16 * 1024 * 1024 + 1,
  })

for (const name of ['plate', 'shaft', 'sheet', 'relief', 'model']) {
  test(`saved ${name} job matches the offline kernel and CLI`, async () => {
    const input = `examples/cam/${name}.json`
    const part = 'examples/cam/raised-land.bloodform'
    const features = name === 'model' ? readProject(await readFile(part, 'utf8')).features : undefined
    const text = await readFile(input, 'utf8')
    const plan = engine.planCam(text, features)
    const { stdout } = await cli(input, ...(features ? [part] : []))
    assert.deepEqual(JSON.parse(stdout), plan)
    assert.deepEqual(plan, engine.planCam(JSON.parse(text), features))
    assert.equal(plan.path.moves.at(-1)?.z, JSON.parse(text).clearance)
    assert.ok(
      plan.preview
        .trim()
        .split('\n')
        .every((line) => /^\(.*\)$/.test(line)),
    )
    assert.ok(plan.removed_min <= plan.removed && plan.removed <= plan.removed_max)
  })
}

test('a mismatched part and operation never produces a partial report', async () => {
  await assert.rejects(
    cli('examples/cam/plate.json', 'examples/cam/raised-land.bloodform'),
    (e: any) => e.code === 1 && e.stdout === '' && e.stderr.length > 0,
  )
})

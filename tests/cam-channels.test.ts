import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'

const engine = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const raw = readFileSync(new URL('../examples/cam/channel-cell.json', import.meta.url), 'utf8')
const run = (cell: unknown) => engine.camChannels(JSON.stringify(cell))

test('sliding bar, supported transfer and controlled cross drilling preserve body ownership and volume', () => {
  const report = engine.camChannels(raw)
  assert.equal(report.parts, 1)
  assert.equal(report.seconds, 104)
  const [advance, turn, cross, pick, cut, release] = report.trace
  assert.equal(advance.support, 25)
  assert.equal(advance.exposed, 30)
  assert.equal(pick.main, pick.sub)
  assert.equal(cut.sub, 2)
  assert.equal(cut.main, 1)
  assert.equal(cut.remaining, 99)
  assert.equal(cut.support, 4)
  assert.equal(release.sub, 0)
  assert.equal(release.body, 2)
  const [part, bar] = report.bodies
  assert.equal(part.owner, 'receiver')
  assert.equal(bar.owner, 'main')
  assert.equal(part.bands[0].length, 5)
  assert.equal(part.bands[1].length, 15)
  assert.equal(part.bands[1].outer, 8)
  const reference = Math.PI * 100 * 120
  assert.ok(
    Math.abs(part.volume_max + bar.volume_max + turn.removed + cross.removed + cut.removed - reference) <
      1e-7,
  )
  assert.ok(
    Math.abs(part.volume_min + bar.volume_min + turn.removed + cross.removed_max + cut.removed - reference) <
      1e-7,
  )
  assert.equal(report.holes[0].body, part.id)
  assert.equal(report.holes[0].x, 11)
  assert.equal(report.holes[0].angle, 90)
  const inputs = JSON.parse(raw)
  assert.equal(turn.moves, engine.planCam(inputs.programs[0].job).path.moves.length)
  assert.equal(cross.moves, engine.planCam(inputs.programs[1].job).path.moves.length)
  const job = JSON.parse(inputs.programs[0].job)
  job.operations[0].x = 9
  inputs.programs[0].job = JSON.stringify(job)
  const edited = run(inputs)
  assert.notEqual(turn.revision, edited.trace[1].revision)
  assert.ok(cross.removed_max < edited.trace[2].removed)
})

test('a schedule never substitutes unchecked paths, dimensions, stations or handoffs', () => {
  assert.throws(() => engine.camChannels(raw.replace('"grip": 5', '"grip": 4, "grip": 5')), /duplicate/)
  const check = (event: number, patch: object, issue: RegExp) => {
    const cell = JSON.parse(raw)
    Object.assign(cell.events[event], patch)
    assert.throws(() => run(cell), issue)
  }
  check(0, { wait: 4 }, /deadlock/)
  check(0, { value: 14 }, /guide/)
  check(1, { program: 9 }, /program/)
  check(2, { duration: 1 }, /duration/)
  check(3, { wait: 33 }, /wait/)
  check(4, { value: 24 }, /support/)
  check(4, { value: 9 }, /kerf/)
  check(3, { start: 100, wait: 0 }, /occupied/)
  check(1, { station: 0 }, /event/)
  check(1, { path: [] }, /unsupported/)
  const stale = JSON.parse(raw)
  stale.programs[0].job = stale.programs[0].job.replace('"depth":120', '"depth":121')
  assert.throws(() => run(stale), /stock/)
})

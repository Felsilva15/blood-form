import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { readProject } from '../src/project.ts'

const engine = await startEngine(await readFile('src/bloodform.wasm'))
const project = readProject(await readFile('examples/cam/reference-plate.bloodform', 'utf8'))
const { job } = project.manufacturing!
const { features } = project

test('reference machine reconstructs the complete plate and rejects altered records', () => {
  const packet = engine.pilotCam(job, features)
  assert.equal(packet.qualified, false)
  assert.equal(packet.loads, 2)
  assert.ok(packet.drift <= 1e-7)
  assert.ok(
    packet.file
      .trimEnd()
      .split('\n')
      .every((line) => /^\([^()]+\)$/.test(line)),
  )
  assert.deepEqual(engine.pilotCam(job, features, packet.file), packet)
  for (const file of [
    packet.file.replace('ABS', 'INC'),
    packet.file.replace('LOAD 1', 'LOAD 3'),
    packet.file.replace(/\(MOTION [^\n]+\n/, ''),
    packet.file.replace('END', 'END)\n(END'),
    packet.file.replace('MIN', 'SEC'),
    packet.file.replace('ORIGIN', 'ORIGIN 1'),
    packet.file + '\n',
    '',
  ]) {
    assert.notEqual(file, packet.file)
    assert.throws(() => engine.pilotCam(job, features, file))
  }
  assert.throws(() => engine.pilotCam(job, features, undefined, 'generic'), /Unknown machine/)
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { startQueries } from '../src/queries.ts'
import { empty, feature, readProject } from '../src/project.ts'
const wasm = readFileSync(new URL('../src/bloodform.wasm', import.meta.url))
const e = await startEngine(wasm)
const q = await startQueries(wasm)
const shaft = feature({ shape: 1, width: 20, depth: 15 })
const tube = feature({ shape: 8, width: 30, length: 20, depth: 15 })
const tool = feature({ shell_kind: 29, cut: true, pitch: 2, turns: 3, thickness: 0.9, second: 0.25, z: 2 })

test('thread cuts follow the requested lead and hand on a shaft or in a bore', () => {
  for (const internal of [false, true])
    for (const reverse of [false, true]) {
      const stock = internal ? tube : shaft
      const fs = [stock, { ...tool, open_face: internal ? 1 : 0, reverse }]
      const part = e.build(fs)!
      assert(!part.analytic)
      assert(e.step(part).length > 2000)
      assert(e.stl(part).length > 1000)
      assert.equal(readProject(JSON.stringify({ ...empty(), features: fs })).features[1].turns, 3)
      const r = internal ? 10.45 : 9.55
      const y = reverse ? -r : r
      const first = 2 + 0.125 + 0.9 / Math.sqrt(3)
      const dist = (y: number, z: number) => q.solidPoint(fs, { x: 0, y, z }).signedDistance
      assert(dist(y, first + 2.5) > 0.12)
      assert(dist(-y, first + 2.5) < -0.12)
      assert(dist(y, first + 0.5) > 0.12)
      assert(dist(y, first + 6.5) < -0.12)
      assert(dist(y, 1) < -0.12)
    }
})

test('thread tooling rejects a missing bore, a crossing shoulder, inadequate stock or an overlap between turns', () => {
  const shoulder = feature({ shape: 1, width: 18, depth: 10, reference: 1 })
  for (const broken of [
    [shaft, { ...tool, open_face: 1 }],
    [feature({ shape: 8, width: 30, length: 28.18, depth: 15 }), tool],
    [tube, { ...tool, open_face: 1, thickness: 5, pitch: 7, turns: 1 }],
    [shaft, shoulder, { ...tool, z: 12 }],
    [shaft, { ...tool, pitch: 1.1 }],
    [shaft, { ...tool, second: 0 }],
    [shaft, { ...tool, turns: 7 }],
    [shaft, { ...tool, z: -1 }],
    [shaft, { ...tool, thickness: 0.001 }],
    [feature({ width: 20, depth: 30 }), tool],
  ])
    assert.throws(() => e.build(broken), /Thread/)
  assert.equal(
    e.build([shaft, { ...tool, hidden: true }])!.analytic!.volume,
    e.build([shaft])!.analytic!.volume,
  )
})
test('pitch expressions, a rotated spindle and a fractional turn keep the same cut', () => {
  const tilt = feature({ transform: 1, angle: 51, dir_x: 2, dir_y: 1, dir_z: 3, x: 17, y: 84, z: -2 })
  const row = { ...tool, turns: 2.75 }
  const param = { ...row, pitch: 4, second: 0.6, parameters: 'let lead = 2\npitch = lead\nsecond = lead / 8' }
  const full = e.build([shaft, row])!
  for (const fs of [
    [shaft, tilt, param],
    [shaft, param, tilt],
    [shaft, param],
  ]) {
    const b = e.build(fs)!
    assert(Math.abs(full.volume - b.volume) < 1e-6)
    assert(Math.abs(full.area - b.area) < 1e-6)
  }
})

test('the tool clearance must miss adjacent shoulders on entry and exit', () => {
  const boss = feature({ shape: 1, width: 30, depth: 5 })
  const journal = { ...shaft, z: 5 }
  const end = { ...boss, z: 20 }
  const finish = 20 - tool.pitch * tool.turns - tool.second - (2 * tool.thickness) / Math.sqrt(3)
  const cut = (z: number) => e.build([boss, journal, end, { ...tool, z }])
  for (const z of [5, finish]) assert.throws(() => cut(z), /Thread/)
  for (const z of [5.02, finish - 0.02]) assert(cut(z))
})

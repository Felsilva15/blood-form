// Run after building the kernel. Only the STEP files generated for this
// independent test are written. No source projects are modified.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { feature, readProject } from '../src/project.ts'
import { startEngine } from '../src/engine.ts'
import { stepSummary } from '../src/step-summary.ts'
const e = await startEngine(readFileSync('src/bloodform.wasm'))
const out = '.tools/fidelity'
mkdirSync(out, { recursive: true })
function measure(name: string, features: Parameters<typeof e.build>[0]) {
  const part = e.build(features)!
  assert.equal(part.topology.shells, 1)
  const file = e.step(part)
  writeFileSync(join(out, name + '.step'), file)
  console.log(name, part.box, part.volume, stepSummary(file))
  return part
}
for (const order of [0, 1, 2, 3]) {
  const rows = [feature({ shape: 1, width: 20, depth: 12 })]
  if (order) rows.push(feature({ dress: 1, edge: 301, reference: 1, radius: 2, fillet_continuity: order }))
  measure('rim-' + order, rows)
}
if (process.argv[2]) {
  const model = readProject(readFileSync(process.argv[2], 'utf8'))
  assert.equal(model.features.length, 45)
  const hole = model.features.find((f) => f.name === 'Seat 1 L1')!
  assert.deepEqual(
    [hole.width, hole.depth, hole.length, hole.thickness, hole.offset_x, hole.offset_y],
    [5, 9, 9, 3, -13, -13],
  )
  const part = measure('meridian', model.features)
  assert.equal(hole.reference, 31)
  assert.equal(hole.face, 13)
  assert.equal(model.features[30].name, 'Mounting flange 1')
  const frame = [...part.frames.values()].find((f) => f.face?.owner === 30 && f.face.code === 13)!
  const actual = [...frame.origin, ...frame.u, ...frame.v, ...frame.normal]
  const expected = [-183, -22, 23, 1, 0, 0, 0, 0, 1, 0, -1, 0]
  assert.ok(actual.every((v, i) => Math.abs(v - expected[i]) < 1e-7))
  assert.ok(Math.abs(part.volume - 754838.433214) < 0.001)
  assert.deepEqual(part.box, { min: [-216, -62, 0], max: [215, 58, 46] })
  console.log('Meridian regression only. No toolpath or machine output.')
}

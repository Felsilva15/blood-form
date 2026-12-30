import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { feature, readProject } from '../src/project.ts'
import { referenceStep } from './step-occurrence-fixture.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const bytes = (text: string) => new TextEncoder().encode(text)
const load = (text: string) => readProject(cad.importStep(bytes(text)))
const tree = (text: string) => readProject(cad.importStepAssembly(bytes(text)))
const step = (...rows: ReturnType<typeof feature>[]) => new TextDecoder().decode(cad.step(cad.build(rows)!))
const block = feature({ width: 64, length: 40, depth: 14 })
const hole = feature({ shape: 1, cut: true, x: 15, width: 7, through: true })
const seat = feature({ ...hole, width: 13, reference: 1, depth: 5, through: false })

for (const [kind, text] of [
  ['turned annulus', step(feature({ shape: 8, width: 40, length: 10, depth: 14 }))],
  ['drilled plate and shoulder', step(block, hole, seat, { ...hole, x: -10 })],
  ['drilled disk', step(feature({ shape: 1, width: 70, depth: 14 }), hole)],
]) {
  test(kind + ' identifies the outer FACE bound independently of set order', () => {
    const reversed = text.replace(
      /(ADVANCED_FACE\('',\()(#\d+(?:,#\d+)+)/g,
      (_, prefix, ids) => prefix + ids.split(',').reverse().join(','),
    )
    assert.notEqual(reversed, text)
    assert.deepEqual(load(reversed), load(text))
    for (const broken of [
      reversed.replace('FACE_BOUND(', 'FACE_OUTER_BOUND('),
      reversed.replaceAll('FACE_OUTER_BOUND(', 'FACE_BOUND('),
    ])
      assert.throws(() => load(broken), /STEP/)
  })
}

test('STEP installations project a nonparallel reference direction onto the local XY plane', () => {
  const raw = referenceStep(step(block))
  const withRef = (v: string) =>
    raw.replace("#7802=DIRECTION('',(0.,1.,0.))", "#7802=DIRECTION('',(" + v + '))')
  for (const read of [load, tree]) {
    const inclined = withRef('0.,1.,1.')
    assert.notEqual(inclined, raw)
    assert.deepEqual(read(inclined), read(raw))
    for (const bad of ['0.,0.,0.', '0.,0.,-1.', '0.,0.,1.']) assert.throws(() => read(withRef(bad)), /STEP/)
  }
})

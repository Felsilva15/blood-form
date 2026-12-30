import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { feature, readProject } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const base = feature({ width: 30, length: 18, depth: 6 })
const legs = feature({ width: 5, length: 6, z: 6, depth: 10, nx: 2, dx: 17 })
const roof = feature({ width: 29, length: 17, depth: 2, z: 16 })
const near = (x: number, y: number) => assert.ok(Math.abs(x - y) < 1e-6, x + ' vs ' + y)
test('paired sections retain the full bridge after rigid placement, storage and another exchange', () => {
  for (const angle of [0, 90, 179, 180, -41]) {
    const part = cad.build([
      base,
      legs,
      roof,
      feature({ transform: 1, angle, dir_x: 1, dir_y: 0, dir_z: 0 }),
    ])!
    const doc = readProject(cad.importStep(cad.step(part)))
    const saved = readProject(JSON.stringify(doc))
    assert.deepEqual(saved, doc)
    for (const model of [doc, readProject(cad.importStep(cad.step(cad.build(saved.features)!)))]) {
      const m = cad.build(model.features)!
      near(m.volume, 30 * 18 * 6 + 5 * 6 * 10 * 2 + 29 * 17 * 2)
      near(m.area, part.area)
      m.centroid.forEach((x, i) => near(x, part.centroid[i]))
      assert.equal(m.topology.euler, 0)
      assert.equal(m.topology.shells, 1)
    }
  }
})
test('standalone prisms, through cuts and stacked parts require a consistent oriented shell', () => {
  const cut = feature({ cut: true, through: true, width: 12, length: 8 })
  for (const fs of [[base], [base, cut], [base, legs, roof]]) {
    const bytes = cad.step(cad.build(fs)!)
    const text = new TextDecoder().decode(bytes)
    const faces = Array.from(text.matchAll(/^#\d+=ADVANCED_FACE\('',\(([^)]+)\),#\d+,\.[TF]\.\);/gm))
    assert.ok(faces.length >= 6)
    const flip = (line: string) => line.replace(/\.[TF]\.\);$/, (v) => (v === '.T.);' ? '.F.);' : '.T.);'))
    for (const [line, bounds] of faces) {
      let damaged = text.replace(line, flip(line))
      for (const id of bounds.split(',')) {
        const b = text.split('\n').find((l) => l.startsWith(id + '=FACE_'))!
        damaged = damaged.replace(b, flip(b))
      }
      assert.notEqual(damaged, text)
      assert.throws(() => cad.importStep(new TextEncoder().encode(damaged)), /STEP/)
    }
  }
})

test('faceted indicator with a drilled slot retains its facets through repeated STEP recovery', () => {
  const original = cad.build([
    feature({ shape: 2, width: 18, length: 6, depth: 4, x: 3 }),
    feature({ shape: 1, width: 3, cut: true, through: true }),
    feature({ transform: 1, angle: 180, dir_x: 1, dir_y: 0, dir_z: 0, x: -7, y: 31, z: 86 }),
  ])!
  let bytes = cad.step(original)
  const text = new TextDecoder().decode(bytes)
  const ids = text.match(/CLOSED_SHELL\('',\(([^)]+)\)\)/)![1]
  bytes = new TextEncoder().encode(text.replace(ids, ids.split(',').reverse().join(',')))
  for (let i = 0; i < 4; i++) {
    const saved = readProject(cad.importStep(bytes))
    assert.deepEqual(
      saved.features.filter((f) => f.sketch).map((f) => f.path.length),
      [130, 128],
    )
    const m = cad.build(saved.features)!
    near(m.volume, original.volume)
    near(m.area, original.area)
    bytes = cad.step(m)
  }
})

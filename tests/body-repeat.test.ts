import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { componentPart, empty, readProject, removeFeature } from '../src/project.ts'

const wasm = readFileSync(new URL('../src/bloodform.wasm', import.meta.url))
const engine = await startEngine(wasm)
const gallery = await galleryKernel(wasm)
const project = () => readProject(new TextDecoder().decode(gallery.read(460, 3)))

test('body IDs and holes follow changed mirror stock through component, drawing and STEP replay', () => {
  const doc = project()
  assert.equal(doc.name, 'Mirrored locator set')
  for (const d of [6, 9]) {
    doc.features[0].parameters = 'depth = ' + d
    const rows = engine.resolveParameters(doc.features)
    const instance = { component: 1, x: 24, y: 0, z: 0, angle: 0 }
    const part = componentPart({ ...doc, features: rows })
    const asm = readProject(JSON.stringify({ ...empty(), components: [part], instances: [instance] }))
    const model = engine.build([], asm.instances, asm.components)!
    assert.ok(Math.abs(model.volume - 260 * d) < 1e-7)
    assert.equal(model.topology.shells, 3)
    const step = engine.step(engine.build(rows)!)
    const loaded = readProject(engine.importStep(step))
    assert.deepEqual(engine.bodyReport(loaded.features).map((x) => [x.id, Math.round(x.volume)]), [
      [15, 88 * d], [28, 84 * d], [52, 88 * d],
    ])
    const lines = new TextDecoder().decode(engine.drawingDxf(rows)).split('\n0\nLINE\n')
    for (const layer of ['FRONT_HIDDEN', 'FRONT_VISIBLE']) {
      const heights = lines.filter((l) => l.includes('\n8\n' + layer)).flatMap((l) =>
        [20, 21].map((k) => Number(l.split('\n' + k + '\n')[1].split('\n')[0])),
      )
      assert.deepEqual(Array.from(new Set(heights)).sort((a, b) => a - b), [0, d])
    }
  }
})

test('a mirror cannot lose its parent, reference itself or change to an in-place transform', () => {
  const doc = project()
  assert.throws(() => removeFeature(doc, 2))
  for (const patch of [{ target_body: 28 }, { target_body: 52 }, { keep: false }, { transform: 0 }]) {
    const bad = project()
    Object.assign(bad.features[2], patch)
    assert.throws(() => readProject(JSON.stringify(bad)))
    assert.throws(() => engine.build(bad.features))
  }
})

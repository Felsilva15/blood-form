import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const decode = (s: string) => readProject(cad.importStep(new TextEncoder().encode(s)))
const facets = (s: string) => s.replaceAll('MANIFOLD_SOLID_BREP(', 'FACETED_BREP(')
const representation = (s: string) =>
  s.replaceAll('ADVANCED_BREP_SHAPE_REPRESENTATION(', 'FACETED_BREP_SHAPE_REPRESENTATION(')
const instances = [0, 45].map((x) => ({ x, y: 0, z: 0, angle: 0 }))

test('flat and structured faceted representations resolve only planar faceted members', () => {
  for (const shape of [0, 1]) {
    const features = [feature({ shape, width: 14, length: 9, depth: 4 })]
    const project = { ...empty(), start_in_assembly: true, features, instances }
    const flat = cad.step(cad.build(features, instances)!)
    const tree = cad.assemblyStep(project)
    for (const bytes of [flat, tree]) {
      const src = new TextDecoder().decode(bytes)
      const all = representation(facets(src))
      assert.equal(decode(src).instances.length, 2)
      assert.throws(() => decode(representation(src)), /STEP/)
      if (shape === 1) {
        assert.throws(() => decode(facets(src)), /STEP/)
        assert.throws(() => decode(all), /STEP/)
      } else {
        const p = decode(all)
        const rebuilt = cad.build(p.features, p.instances, p.components, p.material)!
        assert.equal(rebuilt.topology.shells, 2)
        assert.ok(Math.abs(rebuilt.volume - 1008) < 1e-6)
      }
    }
  }
})

test('per-shell faceting leaves a second analytic component editable and rejects a mislabeled cylinder', () => {
  const block = [feature({ width: 18, length: 9, depth: 4 })]
  const shaft = {
    name: 'Shaft',
    material: 'Steel' as const,
    features: [feature({ shape: 1, width: 10, depth: 7 })],
  }
  const pair = cad.build(block, [instances[0], { ...instances[1], component: 1 }], [shaft])!
  const src = new TextDecoder().decode(cad.step(pair))
  const mixed = src.replace('MANIFOLD_SOLID_BREP(', 'FACETED_BREP(')
  assert.notEqual(mixed, src)
  const doc = decode(mixed)
  assert(doc.components![0].features[0].sketch)
  assert.deepEqual(doc.components, decode(src).components)
  assert.equal(doc.components![1].features.find((f) => f.sketch && f.shape === 1)?.width, 10)
  assert.throws(() => decode(facets(mixed)), /STEP/)
})

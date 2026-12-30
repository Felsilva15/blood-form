import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, type Project } from '../src/project.ts'
import { referenceStep, stackedStep } from './step-occurrence-fixture.ts'

const e = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const decoder = new TextDecoder()
const structured = (s: string) => readProject(e.importStepAssembly(new TextEncoder().encode(s)))
const p = { x: 0, y: 0, z: 0, angle: 0 }
const fixture = () =>
  referenceStep(decoder.decode(e.step(e.build([feature({ width: 8, length: 4, depth: 6, x: 4, y: 2 })])!)))
const doc: Project = {
  ...empty(),
  name: "Indexer 'B' Ø45",
  start_in_assembly: true,
  features: [feature({ width: 110, length: 30, depth: 5 })],
  components: [
    {
      name: 'Pawl #2; 右',
      material: 'Brass',
      features: [feature({ width: 12, length: 15, depth: 4 })],
      components: [
        {
          name: "Pin's Ø",
          material: 'Steel',
          features: [feature({ shape: 8, width: 10, length: 5, depth: 10 })],
        },
      ],
      instances: [
        p,
        { ...p, x: 20, component: 1, angle_x: 90, parent: 1, mate: 1, spin: 20 },
        { ...p, x: -20, component: 1, angle_y: 23 },
      ],
    },
    { name: 'Suppressed', material: 'Steel', features: [feature({ shape: 3 })] },
  ],
  instances: [
    { ...p, y: 12, angle: 24 },
    { ...p, x: -28, parent: 1, component: 1, angle_x: 17 },
    { ...p, x: 45, z: 10, component: 1, angle: 90 },
    { ...p, component: 2, suppressed: true },
  ],
}
function build(d: Project) {
  return e.build(d.features, d.instances, d.components, d.material)!
}
function near(a: number, b: number) {
  assert(Math.abs(a - b) < 1e-6, a + ' vs ' + b)
}
function same(a: Project, b: Project) {
  const orig = build(a),
    reopened = build(b)
  assert.equal(reopened.topology.shells, orig.topology.shells)
  const m = orig.analytic ?? orig,
    r = reopened.analytic ?? reopened
  near(m.volume, r.volume)
  near(m.area, r.area)
  for (let i = 0; i < 3; i++) {
    near(m.centroid[i], r.centroid[i])
    near(orig.box.min[i], reopened.box.min[i])
    near(orig.box.max[i], reopened.box.max[i])
  }
}
test('structured STEP preserves shared rigid subassemblies, local parts, names and solved poses', () => {
  const bytes = e.assemblyStep(doc)
  const text = decoder.decode(bytes)
  assert.doesNotMatch(text, /Suppressed/)
  assert.equal(text.match(/=MANIFOLD_SOLID_BREP\(/g)?.length, 3)
  assert.equal(text.match(/=NEXT_ASSEMBLY_USAGE_OCCURRENCE\(/g)?.length, 6)
  assert.equal(text.match(/=PRODUCT\(/g)?.length, 5)
  assert.match(text, /CYLINDRICAL_SURFACE\(/)
  const recovered = structured(text)
  assert.equal(recovered.name, doc.name)
  assert.equal(recovered.components?.length, 2)
  assert.deepEqual(
    recovered.instances.map((m) => m.component),
    [1, 2, 2],
  )
  const pawl = recovered.components![1]
  assert.equal(pawl.name, doc.components![0].name)
  assert.equal(pawl.components![1].name, "Pin's Ø")
  assert.deepEqual(
    pawl.instances!.map((m) => m.component),
    [1, 2, 2],
  )
  assert.deepEqual(readProject(JSON.stringify(recovered)), recovered)
  same(doc, recovered)
  same(doc, readProject(e.importStep(bytes)))
  same(doc, structured(decoder.decode(e.assemblyStep(recovered))))
})
test('structured STEP keeps the parent frame in product graphs while ordinary STEP remains flat', () => {
  const raw = stackedStep(fixture())
  const model = structured(raw)
  assert.equal(model.instances.length, 2)
  assert.equal(model.components!.length, 1)
  const child = model.components![0]
  assert.equal(child.components!.length, 1)
  assert.equal(child.instances!.length, 2)
  near(child.instances![0].x, 18)
  near(child.instances![0].y, 9)
  near(child.instances![0].z, 3)
  near(model.instances[0].z, 5)
  const flat = readProject(e.importStep(new TextEncoder().encode(raw)))
  assert.equal(flat.instances.length, 4)
  same(model, flat)
})
test('a nonidentity child datum is inverted before installation', () => {
  const raw = fixture()
    .replace("#7804=CARTESIAN_POINT('',(0.,0.,0.))", "#7804=CARTESIAN_POINT('',(1.,2.,3.))")
    .replace(
      "#7805=AXIS2_PLACEMENT_3D('',#7804,#7803,#7801)",
      "#7805=AXIS2_PLACEMENT_3D('',#7804,#7803,#7802)",
    )
  const doc = structured(raw)
  const flat = readProject(e.importStep(new TextEncoder().encode(raw)))
  same(doc, flat)
  const [a, b] = doc.instances
  near(a.x, 23)
  near(a.y, 5)
  near(a.z, 0)
  near(a.angle, 0)
  near(b.x, 0)
  near(b.y, 35)
  near(b.z, -3)
})
test('structured STEP rejects a broken chain, degenerate basis, over-expansion, stand-alone parts and empty installs', () => {
  const text = fixture()
  const source = decoder.decode(e.step(e.build([feature({})])!))
  for (const bad of [
    source,
    referenceStep(source, 33),
    stackedStep(referenceStep(source, 17)),
    text.replace('#8103,#8101', '#8103,#8106'),
    text.replace('#7804,#7803,#7801', '#7804,#7801,#7801'),
    text.replace('#16,#8005', '#8005,#16'),
  ]) {
    assert.throws(() => structured(bad), /STEP/)
  }
  for (const instances of [[], [{ ...p, suppressed: true }], [{ ...p, component: 3 }]]) {
    assert.throws(() => e.assemblyStep({ ...doc, instances }), /STEP/)
  }
})

test('keyed tooling nests retain touching blind cuts and shared definitions through structured STEP', async () => {
  const gallery = await galleryKernel(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
  const nests = readProject(decoder.decode(gallery.read(435, 3)))
  assert.equal(nests.name, 'Keyed tooling nests')
  const step = e.assemblyStep(nests)
  const reopened = readProject(e.importStepAssembly(step))
  same(nests, reopened)
  same(nests, readProject(e.importStep(step)))
  assert.equal(reopened.components!.length, 3)
  assert.deepEqual(
    reopened.instances.map((i) => i.component),
    [1, 1, 2, 3],
  )
  for (const source of reopened.components!) {
    const cuts = source.features.filter((f) => f.cut)
    assert.deepEqual(cuts.map((f) => f.depth).sort(), [3, 4])
  }
  same(nests, readProject(e.importStepAssembly(e.assemblyStep(reopened))))
})

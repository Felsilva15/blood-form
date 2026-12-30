import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { feature, readProject, type Project } from '../src/project.ts'
import { referenceProduct, referenceStep, stackedStep } from './step-occurrence-fixture.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const decode = (text: string) => readProject(cad.importStep(new TextEncoder().encode(text)))
const body = (shape = 0) =>
  new TextDecoder().decode(
    cad.step(cad.build([feature({ shape, width: 8, length: 4, depth: 6, x: 4, y: 2 })])!),
  )
const build = (doc: Project) => cad.build(doc.features, doc.instances, doc.components, doc.material)!
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-7, String(a) + ' vs ' + b)
const position = (doc: Project, i: number, x: number, y: number, z: number) => {
  const p = doc.instances[i]
  near(p.x, x)
  near(p.y, y)
  near(p.z, z)
}
test('one STEP product reused by two nontrivial rotations stays one editable component', () => {
  for (const shape of [0, 1, 8]) {
    const doc = decode(referenceStep(body(shape)))
    assert.ok(doc.start_in_assembly)
    assert.deepEqual(
      doc.instances.map((m) => m.component),
      [1, 1],
    )
    assert.equal(doc.components?.length, 1)
    position(doc, 0, 18, 9, 3)
    position(doc, 1, 4, 32, 2)
    near(doc.instances[0].angle, 90)
    near(doc.instances[1].angle_x!, 90)
    const before = build(doc),
      center = before.analytic?.centroid ?? before.centroid
    assert.equal(before.topology.shells, 2)
    near(center[0], 11)
    near(center[1], 20.5)
    near(center[2], 2.5)
    const offline = readProject(JSON.stringify(doc))
    assert.deepEqual(offline, doc)
    const result = build(offline)
    assert.equal(new TextDecoder().decode(cad.step(result)).match(/MANIFOLD_SOLID_BREP\(/g)?.length, 2)
  }
})
test('wrapped shape representations, same-scale SI contexts and nested product occurrences compose in parent order', () => {
  const wrapper = referenceStep(body())
    .replace(
      '#15=SHAPE_DEFINITION_REPRESENTATION(#8,#16);',
      `#15=SHAPE_DEFINITION_REPRESENTATION(#8,#910);
 #910=SHAPE_REPRESENTATION('',(#7805),#13);
 #911=SHAPE_REPRESENTATION_RELATIONSHIP('','',#910,#16);`,
    )
    .replaceAll('#16,#8005', '#910,#8005')
    .replace(
      "#16=ADVANCED_BREP_SHAPE_REPRESENTATION('',(#7805,",
      "#16=ADVANCED_BREP_SHAPE_REPRESENTATION('',(",
    )
  const repeated = stackedStep(wrapper)
  const doc = decode(repeated)
  assert.equal(doc.components?.length, 1)
  assert.equal(doc.instances.length, 4)
  position(doc, 0, 3, 9, -13)
  position(doc, 1, 2, 32, 1)
  position(doc, 2, 138, 9, 3)
  position(doc, 3, 124, 32, 2)
  const model = build(doc)
  near(model.volume, 768)
  near(model.box.min[2], -15)
  near(model.box.max[0], 140)
  const mixed = repeated.replace('#7810),#13);', '#7810),#976);').replace(
    'DATA;',
    `DATA;
 #975=(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.));
 #976=(GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNIT_ASSIGNED_CONTEXT((#975,#10,#11)) REPRESENTATION_CONTEXT('','3D'));`,
  )
  assert.deepEqual(decode(mixed), doc)
  assert.throws(
    () =>
      decode(
        mixed.replace(
          '#975=(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.',
          '#975=(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.CENTI.',
        ),
      ),
    /STEP/,
  )
  const metric = decode(referenceStep(body()).replace('.MILLI.', '.CENTI.'))
  position(metric, 0, 180, 90, 30)
  near(build(metric).volume, 384000)
})
test('distinct products keep independent identities in the same installation', () => {
  const origin = { x: 0, y: 0, z: 0, angle: 0 }
  const first = [feature({ width: 8, length: 4, depth: 6, x: 4, y: 2 })]
  const second = {
    name: 'Ring',
    features: [feature({ shape: 8, width: 20, length: 10, depth: 4 })],
    material: 'Steel' as const,
  }
  const raw = new TextDecoder().decode(
    cad.step(cad.build(first, [origin, { ...origin, component: 1 }], [second])!),
  )
  const paired = referenceStep(raw)
    .replace(
      /(#16=ADVANCED_BREP_SHAPE_REPRESENTATION\('',\(#7805,#\d+),(#\d+)\),#13\);/,
      "$1),#13);\n#9200=ADVANCED_BREP_SHAPE_REPRESENTATION('',(#7805,$2),#13);",
    )
    .replace('DATA;', 'DATA;' + referenceProduct(9300, 9200))
    .replace(
      "#8105=NEXT_ASSEMBLY_USAGE_OCCURRENCE('8105','fixture','',#8002,#7,$);",
      "#8105=NEXT_ASSEMBLY_USAGE_OCCURRENCE('8105','fixture','',#8002,#9302,$);",
    )
    .replace(
      "#8108=(REPRESENTATION_RELATIONSHIP('','',#16,#8005)",
      "#8108=(REPRESENTATION_RELATIONSHIP('','',#9200,#8005)",
    )
  const doc = decode(paired)
  assert.equal(doc.components?.length, 2)
  assert.notEqual(doc.instances[0].component, doc.instances[1].component)
  position(doc, 0, 18, 9, 3)
  position(doc, 1, 0, 33, 0)
  const model = build(doc)
  near(model.analytic!.volume, 192 + 300 * Math.PI)
})
test('an offset source datum moves the two flattened instances in different world directions', () => {
  const shifted = referenceStep(body())
    .replace("#7804=CARTESIAN_POINT('',(0.,0.,0.))", "#7804=CARTESIAN_POINT('',(1.,0.,0.))")
    .replace("PRODUCT('BloodForm','BloodForm'", "PRODUCT('P01','Wheel''s hub'")
  const result = decode(shifted)
  assert.equal(result.name, 'fixture')
  assert.equal(result.components?.[0].name, "Wheel's hub")
  position(result, 0, 18, 8, 3)
  position(result, 1, 3, 32, 2)
  const again = decode(new TextDecoder().decode(cad.assemblyStep(result)))
  assert.equal(again.components?.[0].name, "Wheel's hub")
  position(again, 0, 18, 8, 3)
  position(again, 1, 3, 32, 2)
})
test('invalid relationship ownership, unsupported transforms, stale geometry and expansion limits reject the entire file', () => {
  const source = body()
  const step = referenceStep(source)
  assert.equal(decode(referenceStep(source, 1)).instances.length, 1)
  assert.equal(decode(referenceStep(source, 32)).instances.length, 32)
  const append = (entry: string) => step.replace('DATA;', 'DATA;' + entry)
  for (const bad of [
    referenceStep(source, 33),
    stackedStep(referenceStep(source, 17)),
    step.replace('#8103,#8101', '#8103,#8106'),
    step.replace('#8103,#8101', '#8108,#8101'),
    step.replace('#7805,#7807);', '#7805,#7804);'),
    step.replace("DIRECTION('',(0.,1.,0.))", "DIRECTION('',(0.,0.,1.))"),
    step.replace('#7804,#7803,#7801', '#7804,#7803,#7803'),
    step.replace('#7807,#7810', '#7807,#7805'),
    step.replace('#8002,#7', '#7,#8002'),
    step.replace('#8002,#7', '#8002,#8002'),
    step.replace('REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION', 'MAPPED_ITEM'),
    step.replace('ITEM_DEFINED_TRANSFORMATION', 'CARTESIAN_TRANSFORMATION_OPERATOR_3D'),
    step.replace('#16,#8005', '#8005,#16'),
    step.replace('PRODUCT_DEFINITION_FORMATION', 'UNKNOWN'),
    step.replace('AXIS2_PLACEMENT_3D', 'INVALID'),
    append("#975=ITEM_DEFINED_TRANSFORMATION('','',#7805,#7807);"),
    append("#975=FACE('',(#1));"),
    append("#975=SHAPE_REPRESENTATION('',(#7805),#13);"),
    append("#975=PRODUCT_DEFINITION('','',#5,#6);"),
    append("#975=NEXT_ASSEMBLY_USAGE_OCCURRENCE('3','C','',#8002,#7,$);"),
    append('#975=CONTEXT_DEPENDENT_SHAPE_REPRESENTATION(#8103,#8101);'),
  ]) {
    assert.notEqual(bad, step)
    assert.throws(() => decode(bad), /STEP/)
  }
  assert.equal(decode(source).instances.length, 0)
})

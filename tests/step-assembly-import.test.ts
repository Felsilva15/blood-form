import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine, type Part } from '../src/engine.ts'
import { feature, readProject, type Project } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const write = (p: Part) => new TextDecoder().decode(cad.step(p))
const load = (text: string) => readProject(cad.importStep(new TextEncoder().encode(text)))
const assembly = (p: Project) => cad.build(p.features, p.instances, p.components, p.material)!
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, a + ' differs from ' + b)
const base = { x: 0, y: 0, z: 0, angle: 0 }
const stock = [feature({ width: 40, length: 18, depth: 5 })]
const source = {
  name: 'Bushing',
  material: 'Steel' as const,
  features: [feature({ shape: 8, width: 12, length: 6, depth: 8 })],
}
const measures = (p: Part) => p.analytic ?? p
function compare(a: Part, b: Part) {
  assert.equal(b.topology.shells, a.topology.shells)
  assert.equal(b.topology.euler, a.topology.euler)
  near(measures(a).volume, measures(b).volume)
  near(measures(a).area, measures(b).area)
  measures(a).centroid.forEach((n, i) => near(n, measures(b).centroid[i]))
}

test('mixed tilted parts become independently editable components at their own centers', () => {
  for (const tilt of [0, 32]) {
    const blank = [
      ...stock,
      feature({ width: 7, length: 9, x: -8, cut: true, through: true, reference: 1 }),
      feature({ width: 6, length: 4, x: 12, cut: true, depth: 2, reference: 1 }),
    ]
    const rows = [
      { ...base, x: -12, y: 7, z: 4, angle: 17, angle_x: tilt },
      { ...base, component: 1, x: 55, z: 5, parent: 1, angle_y: 61 },
      { ...base, component: 1, x: 24, z: 8, parent: 2, angle_x: -52 },
    ]
    const original = cad.build(blank, rows, [source])!
    const doc = load(write(original))
    assert.equal(doc.name, 'Imported assembly')
    assert.equal(doc.start_in_assembly, true)
    assert.equal(doc.features.length, 0)
    assert.deepEqual(
      doc.components!.map((c) => c.name),
      ['Component 1', 'Component 2', 'Component 3'],
    )
    assert.deepEqual(
      doc.instances.map((i) => i.component),
      [1, 2, 3],
    )
    assert.equal(doc.components![0].features.filter((f) => f.cut).length, 2)
    for (const [i, part] of doc.components!.entries()) {
      const local = cad.build(part.features)!
      measures(local).centroid.forEach((n) => near(n, 0))
      const one = cad.build(
        blank,
        rows.map((r, j) => ({ ...r, suppressed: i !== j })),
        [source],
      )!
      const pose = doc.instances[i]
      measures(one).centroid.forEach((n, k) => near(n, [pose.x, pose.y, pose.z][k]))
      compare(one, cad.build([], [pose], doc.components)!)
    }
    const saved = assembly(readProject(JSON.stringify(doc)))
    compare(original, saved)
    compare(original, assembly(load(write(saved))))
    const edit = structuredClone(doc)
    edit.components![0].features.find((f) => f.profile && !f.cut)!.depth += 2
    near(measures(assembly(edit)).volume, measures(original).volume + 2 * (40 * 18 - 7 * 9))
    assert.deepEqual(edit.components![1], doc.components![1])
    edit.instances[2].x += 11
    const moved = assembly(edit)
    near(
      measures(moved).centroid[0] - measures(assembly({ ...edit, instances: doc.instances })).centroid[0],
      (11 * Math.PI * (36 - 9) * 8) / measures(moved).volume,
    )
  }
})

test('disjoint or coincident planar solids follow representation order, forward references and the shared SI unit', () => {
  const before = cad.build([...stock, { ...stock[0], x: 100 }])!
  const text = write(before)
  const swapped = text.replace(/(ADVANCED_BREP_SHAPE_REPRESENTATION\('',\()(#\d+),(#\d+)/, '$1$3,$2')
  assert.notEqual(swapped, text)
  const rows = load(text).instances
  assert.deepEqual(
    load(swapped).instances.map((i) => i.x),
    rows.map((i) => i.x).reverse(),
  )
  compare(before, assembly(load(swapped)))
  const metric = load(text.replace('.MILLI.', '.CENTI.'))
  near(assembly(metric).volume, before.volume * 1000)
  assert.equal(Math.max(...metric.instances.map((i) => i.x)), 1000)
  const aligned = cad.build(stock, [base, base])!
  compare(aligned, assembly(load(write(aligned))))
  const repeated = cad.build(
    stock,
    Array.from({ length: 32 }, (_, i) => ({ ...base, x: i * 50 })),
  )!
  compare(repeated, assembly(load(write(repeated))))
})

test('unsupported members, ambiguous shape ownership and missing shared units refuse the whole assembly', () => {
  const text = write(cad.build(stock, [base, { ...base, x: 90, component: 1 }], [source])!)
  const roots = [...text.matchAll(/(#\d+)=MANIFOLD_SOLID_BREP\('[^']*',(#\d+)\)/g)]
  assert.equal(roots.length, 2)
  const [first, last] = roots
  const body = first[1] + ',' + last[1]
  const add = (entity: string) => text.replace('DATA;', 'DATA;#98001=' + entity + ';')
  for (const bad of [
    text.replace(body, first[1]),
    text.replace(body, first[1] + ',' + first[1]),
    text.replace(last[0], last[0].replace(last[2], first[2])),
    text.replace(last[0], last[0].replace('MANIFOLD_SOLID_BREP', 'CSG_SOLID')),
    text.replace('CYLINDRICAL_SURFACE', 'SPHERICAL_SURFACE'),
    text.replace('ADVANCED_BREP_SHAPE_REPRESENTATION', 'UNKNOWN'),
    text.replace('#9,#10,#11', '#10,#10,#11'),
    text.replace('GEOMETRIC_REPRESENTATION_CONTEXT(3)', 'GEOMETRIC_REPRESENTATION_CONTEXT(2)'),
    text.replace('EDGE_CURVE', 'BROKEN'),
    text.replace(/(ADVANCED_BREP_SHAPE_REPRESENTATION[^;]+,)#13/, '$1#12345'),
    add("MAPPED_ITEM('',#4,#5)"),
    add("ADVANCED_BREP_SHAPE_REPRESENTATION('',(" + body + '),#13)'),
    add("FACE('',(#1))"),
    add("CLOSED_SHELL('',(#1))"),
    add("REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION('','',#16,#16,#1)"),
    add("ITEM_DEFINED_TRANSFORMATION('','',#16,#16)"),
    add("MANIFOLD_SOLID_BREP('',#12345)"),
    write(
      cad.build(
        stock,
        [base, { ...base, component: 1, x: 50 }],
        [{ ...source, features: [feature({ shape: 7, width: 20 })] }],
      )!,
    ).replace(/(SPHERICAL_SURFACE\('',#\d+,)[^)]+/, '$1 11.'),
  ]) {
    assert.notEqual(bad, text)
    assert.throws(() => load(bad), /STEP/)
  }
})

// Independent, forward-referenced polygon-loop input, without any geometry
// produced by the STEP writer. Coordinates are in centimeters.
function wedges(n: number) {
  const rows = Array.from({ length: n }, (_, i) => {
    const id = (offset: number) => '#' + (i * 32 + offset + 10)
    const ids = (v: number[]) => v.map(id).join(',')
    const points = [
      [0, 0, 0],
      [0.4, 0, 0],
      [0, 0.3, 0],
      [0, 0, 1],
      [0.4, 0, 1],
      [0, 0.3, 1],
    ]
    const loops = [
      [1, 3, 2],
      [4, 5, 6],
      [1, 2, 5, 4],
      [2, 3, 6, 5],
      [3, 1, 4, 6],
    ]
    return {
      root: id(28),
      data: [
        id(28) + "=FACETED_BREP('S;#0'," + id(27) + ');',
        id(27) + "=CLOSED_SHELL('',(" + ids([21, 22, 23, 24, 25]) + '));',
        ...points.map(
          ([x, y, z], j) => id(1 + j) + "=CARTESIAN_POINT('',(" + [x + i, y, z].join(',') + '));',
        ),
        ...loops.flatMap((v, j) => [
          id(7 + j) + "=POLY_LOOP('',(" + ids(v) + '));',
          id(13 + j) + "=FACE_OUTER_BOUND(''," + id(7 + j) + ',.T.);',
          id(21 + j) + "=FACE('',(" + id(13 + j) + '));',
        ]),
      ].join('\n'),
    }
  })
  return [
    "ISO-10303-21; HEADER; FILE_SCHEMA(('CONFIG_CONTROL_DESIGN')); ENDSEC; DATA;",
    '#1=(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.CENTI.,.METRE.));',
    "#2=(GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNIT_ASSIGNED_CONTEXT((#1)) REPRESENTATION_CONTEXT('',''));",
    "#3=FACETED_BREP_SHAPE_REPRESENTATION('',(" + rows.map((r) => r.root).join(',') + '),#2);',
    ...rows.map((r) => r.data),
    'ENDSEC; END-ISO-10303-21;',
  ].join('\n')
}

test('flat faceted assemblies recover each forward-referenced wedge and reject a hidden or excess member', () => {
  const text = wedges(2)
  const project = load(text)
  const model = assembly(project)
  assert.equal(model.topology.shells, 2)
  near(model.volume, 120)
  near(model.centroid[0], 5 + 4 / 3)
  near(model.centroid[1], 1)
  near(model.centroid[2], 5)
  const removed = text.replace(/#70=FACETED_BREP.*\n#69=CLOSED_SHELL.*\n/, '')
  assert.notEqual(removed, text)
  assert.throws(() => load(removed), /STEP/)
  assert.throws(() => load(wedges(33)), /STEP/)
})

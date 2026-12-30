import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { feature, readProject } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, a + ' differs from ' + b)
const prism = feature({
  shape: 4,
  width: 24,
  length: 18,
  depth: 5,
  x: 12,
  y: -9,
  z: 2,
  angle: 28,
  path: [
    { x: 0, y: 0 },
    { x: 24, y: 0 },
    { x: 24, y: 6 },
    { x: 10, y: 6 },
    { x: 10, y: 18 },
    { x: 0, y: 18 },
  ],
})
const file = (rows = [prism]) => new TextDecoder().decode(cad.step(cad.build(rows)!))
const load = (text: string) => readProject(cad.importStep(new TextEncoder().encode(text)))
test('read planar STEP as a sketch and an editable extrusion in model coordinates', () => {
  for (const rows of [
    [prism],
    [prism, feature({ transform: 1, angle: -37, dir_x: 1, dir_z: 0, x: 7 })],
    [feature({ width: 40, length: 20, depth: 3 })],
  ]) {
    const before = cad.build(rows)!
    const project = load(file(rows))
    assert.ok(project.features.at(-2)?.sketch)
    const extrusion = project.features.at(-1)!
    assert.equal(extrusion.profile, project.features.length - 1)
    const after = cad.build(project.features)!
    near(after.volume, before.volume)
    near(after.area, before.area)
    before.centroid.forEach((x, i) => near(after.centroid[i], x))
    before.box.min.forEach((x, i) => near(after.box.min[i], x))
    before.box.max.forEach((x, i) => near(after.box.max[i], x))
    near(cad.build(load(file(project.features)).features)!.volume, before.volume)
    extrusion.depth *= 2
    near(cad.build(project.features)!.volume, before.volume * 2)
  }
})
test('parse face loops, forward references, comments, quoted names and SI lengths', () => {
  const faceted = `ISO-10303-21;
  HEADER;FILE_DESCRIPTION(('Example'),'2;1');FILE_NAME('wedge','',(''),(''),'','','');FILE_SCHEMA(('CONFIG_CONTROL_DESIGN'));ENDSEC;
  DATA;
  #28=FACETED_BREP('It''s a prism; #500',#27);
  #27=CLOSED_SHELL('',(#21,#22,#23,#24,#25));
  #35=(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.CENTI.,.METRE.));
  /* a real comment with #1=';'; */
  #1=CARTESIAN_POINT('',(0.,0.,0.));
  #2=CARTESIAN_POINT('',(4.E-1,0.,0.));
  #3=CARTESIAN_POINT('',(0.,.3,0.));
  #4=CARTESIAN_POINT('',(0.,0.,1.));
  #5=CARTESIAN_POINT('',(0.4,0.,1.));
  #6=CARTESIAN_POINT('',(0.,.3,1.));
  ${['1,3,2', '4,5,6', '1,2,5,4', '2,3,6,5', '3,1,4,6']
    .map(
      (a, i) => `#${7 + i}=POLY_LOOP('',(#${a.replaceAll(',', ',#')}));
   #${13 + i}=FACE_OUTER_BOUND('',#${7 + i},.T.);
   #${21 + i}=FACE('',(#${13 + i}));`,
    )
    .join('\n')}
   ENDSEC;END-ISO-10303-21;`
  const p = cad.build(load(faceted).features)!
  near(p.volume, 60)
  near(p.centroid[0], 4 / 3)
  near(p.centroid[1], 1)
  near(p.centroid[2], 5)
  for (const bad of [
    faceted.replace('#24,#25', '#24'),
    faceted.replace('#7=', "#7=FACE('',(#7));#7="),
    faceted.replace('#1,#3,#2', '#1,#3,#4'),
    faceted.replace('.CENTI.', '.BOGUS.'),
    faceted.replace('0.,0.,0.', '?,?,?'),
  ])
    assert.throws(() => load(bad), /STEP/)
})
test('reject incomplete, incorrectly trimmed, misplaced, mixed or broken STEP instead of importing a partial solid', () => {
  const src = file()
  for (const text of [
    '',
    src.slice(0, -30),
    src.replace('EDGE_CURVE', 'BROKEN'),
    src.replace('PLANE(', 'CYLINDRICAL_SURFACE('),
    src.replace('CLOSED_SHELL', 'OPEN_SHELL'),
    src.replace('MANIFOLD_SOLID_BREP', 'BREP_WITH_VOIDS'),
    src.replace('DATA;', "DATA;#900=MAPPED_ITEM('',#5,#6);"),
    file([feature({ sketch: true }), feature({ profile: 1, draft: 3 })]).replace(
      /(CLOSED_SHELL\('',\()#\d+,/,
      '$1',
    ),
    file([feature({ shape: 7 })]).replace(/(SPHERICAL_SURFACE\('',#\d+,)[^)]+/, '$1-1.'),
    src.replace('DATA;', "DATA;#900=MANIFOLD_SOLID_BREP('',#901);"),
  ])
    assert.throws(() => load(text), /STEP/)
})

test('through windows and blind pockets on opposite ends keep their own profiles and depths', () => {
  const plate = feature({ width: 60, length: 32, depth: 8 })
  const bore = feature({ width: 8, length: 9, cut: true, through: true, reference: 1, nx: 2, dx: 38 })
  const recess = feature({ width: 10, length: 12, cut: true, reference: 1, depth: 3 })
  const reverse = feature({ width: 6, length: 6, cut: true, depth: 2, reverse: true })
  const tilt = feature({ transform: 1, dir_y: 1, dir_z: 0, angle: 40, x: 8, y: 11, z: -5 })
  for (const rows of [
    [plate, bore],
    [plate, recess],
    [plate, bore, recess, reverse, tilt],
  ]) {
    const src = cad.build(rows)!
    const read = load(file(rows))
    const p = cad.build(read.features)!
    near(p.volume, src.volume)
    near(p.area, src.area)
    src.centroid.forEach((a, i) => near(p.centroid[i], a))
    assert.equal(p.topology.euler, src.topology.euler)
    assert.equal(
      read.features.filter((f) => f.cut).length,
      rows.reduce((sum, r) => sum + (r.cut ? r.nx : 0), 0),
    )
    const first = read.features.find((f) => f.cut)!
    assert.ok(read.features[first.profile - 1].sketch)
    near(cad.build(load(file(read.features)).features)!.volume, src.volume)
    first.hidden = true
    assert.ok(cad.build(read.features)!.volume > p.volume)
  }
})

test('imported blind pockets stay attached to the stock when its depth changes', () => {
  const plate = feature({ width: 60, length: 32, depth: 8 })
  const pocket = feature({ width: 10, length: 12, cut: true, reference: 1, depth: 3 })
  const doc = load(file([plate, pocket]))
  doc.features.find((f) => f.profile && !f.cut)!.depth = 11
  const p = cad.build(doc.features)!
  near(p.volume, 60 * 32 * 11 - 10 * 12 * 3)
  near(p.centroid[2], (60 * 32 * 11 * 5.5 - 10 * 12 * 3 * 9.5) / p.volume)
  assert.equal(p.topology.shells, 1)
})

test('coaxial half-cylinder faces recover analytic shoulders, tubes, blind or stepped bores and tilted axes', () => {
  const cylinder = feature({ shape: 1, width: 30, depth: 14 })
  const shoulder = feature({ shape: 1, width: 18, z: 14, depth: 6 })
  const bore = feature({ shape: 1, width: 8, cut: true, through: true })
  const blind = feature({ shape: 1, width: 12, cut: true, z: 20, depth: 4 })
  const tilt = feature({ transform: 1, dir_x: 1, dir_z: 0, angle: 121, x: 24, z: 8 })
  for (const rows of [
    [cylinder],
    [cylinder, shoulder],
    [cylinder, shoulder, blind],
    [cylinder, shoulder, bore, blind],
    [cylinder, bore, tilt],
    [cylinder, shoulder, bore, blind, tilt],
  ]) {
    const original = cad.build(rows)!.analytic!
    const doc = load(file(rows))
    assert.ok(doc.features.some((f) => f.sketch && f.shape === 1))
    const p = cad.build(doc.features)!
    near(p.analytic!.volume, original.volume)
    near(p.analytic!.area, original.area)
    original.centroid.forEach((x, i) => near(p.analytic!.centroid[i], x))
    assert.match(file(doc.features), /CYLINDRICAL_SURFACE/)
    near(cad.build(load(file(doc.features)).features)!.analytic!.volume, original.volume)
  }
})

test('reject mismatched radial walls, broken generators, partial arcs or duplicate uses of the same edge', () => {
  const file1 = file([feature({ shape: 1, width: 40, depth: 12 })])
  const variants = [
    file1.replace(/(CYLINDRICAL_SURFACE\('',#\d+,)20\./, '$119.'),
    file1.replace(/(CIRCLE\('',#\d+,)20\./, '$118.'),
    file1.replace(/(ORIENTED_EDGE\('',\*,\*,#\d+,)\.T\./, '$1.F.'),
    file1.replace('LINE(', 'ELLIPSE('),
    file1.replace('EDGE_CURVE', 'SURFACE_CURVE'),
  ]
  for (const text of variants) {
    assert.notEqual(text, file1)
    assert.throws(() => load(text), /STEP/)
  }
})

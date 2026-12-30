import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine, type Part } from '../src/engine.ts'
import { empty, feature, readProject, type Project } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const ball = [feature({ shape: 7, width: 16, x: 6, y: -8, z: -1 })]
const ring = [
  feature({ sketch: true, shape: 1, width: 6, support: 1, x: 21, y: 4 }),
  feature({ profile: 1, form: 1, axis_x: 2, z: 3 }),
]
const text = (p: Part) => new TextDecoder().decode(cad.step(p))
const load = (s: string) => readProject(cad.importStep(new TextEncoder().encode(s)))
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b)
function compare(a: Part, b: Part) {
  assert.equal(a.topology.euler, b.topology.euler)
  assert.equal(a.topology.shells, b.topology.shells)
  assert(a.analytic && b.analytic)
  near(a.analytic.volume, b.analytic.volume)
  near(a.analytic.area, b.analytic.area)
  a.analytic.centroid.forEach((x, i) => near(x, b.analytic!.centroid[i]))
  a.box.min.forEach((x, i) => near(x, b.box.min[i]))
  a.box.max.forEach((x, i) => near(x, b.box.max[i]))
}

test('inclined analytic spheres and ring tori reopen with editable dimensions in their original frames', () => {
  for (const [index, rows] of [ball, ring].entries()) {
    for (const angle of [0, 45, -90, 174]) {
      const move = feature({ transform: 1, dir_x: 2, dir_y: -3, dir_z: 4, angle, x: 13, y: 8, z: -6 })
      const p = cad.build([...rows, move])!
      const data = text(p)
      const doc = load(data)
      assert.equal(doc.features[0].datum, 5)
      assert.deepEqual(readProject(JSON.stringify(doc)), doc)
      const after = cad.build(doc.features)!
      compare(p, after)
      compare(p, cad.build(load(text(after)).features)!)
      if (index === 0) {
        assert.equal(doc.features[1].shape, 7)
        doc.features[1].width = 12
        near(cad.build(doc.features)!.analytic!.volume, (4 * Math.PI * 6 ** 3) / 3)
      } else {
        assert.equal(doc.features[1].shape, 1)
        assert.equal(doc.features[2].form, 1)
        assert.equal(doc.features[2].profile, 2)
        doc.features[1].width = 10
        doc.features[1].x = 27
        near(cad.build(doc.features)!.analytic!.volume, 2 * Math.PI ** 2 * 27 * 25)
      }
    }
  }
})

test('round components survive flat and structured STEP placements in an assembly', () => {
  const doc: Project = {
    ...empty(),
    start_in_assembly: true,
    features: ball,
    components: [{ name: 'Hoop', material: 'Steel', features: ring }],
    instances: [
      { x: 4, y: -17, z: 11, angle: 46, angle_y: 17 },
      { component: 1, x: 41, y: 17, z: -9, angle: 20, angle_x: 39 },
    ],
  }
  const build = (d: Project) => cad.build(d.features, d.instances, d.components, d.material)!
  const source = build(doc)
  compare(source, build(load(text(source))))
  compare(source, build(readProject(cad.importStepAssembly(cad.assemblyStep(doc)))))
})

// Independent single-seam sphere and torus in cm. The sphere has a
// non-equatorial split. The torus has a whole circle for each of its
// periodic seams, each used once in each direction by the same wire.
const header =
  'ISO-10303-21; HEADER; ENDSEC; DATA; #1=(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.CENTI.,.METRE.));'
const common =
  header +
  "#2=CARTESIAN_POINT('',(0.,0.,0.));#3=DIRECTION('',(0.,0.,1.));#4=DIRECTION('',(1.,0.,0.));" +
  "#5=AXIS2_PLACEMENT_3D('',#2,#3,#4);#6=MANIFOLD_SOLID_BREP('',#7);" +
  "#8=ADVANCED_FACE('',(#9),#10,.T.);#9=FACE_OUTER_BOUND('',#11,.T.);" +
  "#12=ORIENTED_EDGE('',*,*,#13,.T.);#14=ORIENTED_EDGE('',*,*,#13,.F.);" +
  "#13=EDGE_CURVE('',#15,#15,#16,.T.);#15=VERTEX_POINT('',#17);"
const end = 'ENDSEC;END-ISO-10303-21;'
const caps =
  common +
  "#7=CLOSED_SHELL('',(#18,#8));#10=SPHERICAL_SURFACE('',#5,5.);#11=EDGE_LOOP('',(#12));" +
  "#18=ADVANCED_FACE('',(#19),#10,.T.);#19=FACE_OUTER_BOUND('',#20,.T.);#20=EDGE_LOOP('',(#14));" +
  "#16=CIRCLE('',#21,4.);#21=AXIS2_PLACEMENT_3D('',#22,#3,#4);" +
  "#22=CARTESIAN_POINT('',(0.,0.,3.));#17=CARTESIAN_POINT('',(4.,0.,3.));" +
  end
const torus =
  common +
  "#7=CLOSED_SHELL('',(#8));#10=TOROIDAL_SURFACE('',#5,4.,1.);#11=EDGE_LOOP('',(#12,#20,#14,#21));" +
  "#16=CIRCLE('',#5,5.);#17=CARTESIAN_POINT('',(5.,0.,0.));#18=CARTESIAN_POINT('',(4.,0.,0.));" +
  "#19=DIRECTION('',(0.,-1.,0.));#20=ORIENTED_EDGE('',*,*,#22,.T.);#21=ORIENTED_EDGE('',*,*,#22,.F.);" +
  "#22=EDGE_CURVE('',#15,#15,#23,.T.);#23=CIRCLE('',#24,1.);#24=AXIS2_PLACEMENT_3D('',#18,#19,#4);" +
  end

test('forward references, non-equatorial spherical caps and single-patch tori use the declared SI scale', () => {
  const sphere = cad.build(load(caps).features)!
  near(sphere.analytic!.volume, (4 * Math.PI * 50 ** 3) / 3)
  const hoop = cad.build(load(torus).features)!
  near(hoop.analytic!.volume, 2 * Math.PI ** 2 * 40 * 10 ** 2)
  near(hoop.box.max[2], 10)
  compare(hoop, cad.build(load(text(hoop)).features)!)
})

test('periodic solids require complete wires on the declared supports with opposite shared edge uses', () => {
  const refuse = (raw: string, altered: string) => {
    assert.notEqual(raw, altered)
    assert.throws(() => load(altered), /STEP/)
  }
  for (const rows of [ball, ring]) {
    const raw = text(cad.build(rows)!)
    refuse(raw, raw.replace(/(CLOSED_SHELL\('',\()#\d+,/, '$1'))
    refuse(raw, raw.replace(/(ADVANCED_FACE[^;]+)\.T\./, '$1.F.'))
    refuse(raw, raw.replace(/(ORIENTED_EDGE[^;]+)\.T\./, '$1.F.'))
    refuse(raw, raw.replace(/(EDGE_CURVE[^;]+)\.T\./, '$1.F.'))
    refuse(raw, raw.replace(/(EDGE_CURVE\('',)#\d+,/, '$1#99999,'))
    refuse(raw, raw.replace(/(CIRCLE\('',#\d+,)[^)]+/, '$1 0.01'))
    refuse(raw, raw.replace(/(EDGE_LOOP\('',\()#\d+,/, '$1'))
  }
  refuse(caps, caps.replace('(0.,0.,3.)', '(0.1,0.,3.)').replace('(4.,0.,3.)', '(4.1,0.,3.)'))
  refuse(caps, caps.replace('#5,5.', '#5,6.'))
  refuse(caps, caps.replace('#18,#8', '#8,#8'))
  refuse(torus, torus.replace('#5,4.,1.', '#5,1.,1.'))
  refuse(torus, torus.replace('#5,4.,1.', '#5,4.,1.01'))
  refuse(torus, torus.replace('(0.,-1.,0.)', '(0.,1.,0.)'))
  refuse(torus, torus.replace('#12,#20,#14,#21', '#20,#12,#21,#14'))
  refuse(torus, torus.replace('#12,#20,#14,#21', '#12,#14,#20,#21'))
  // A reversed cutter must still use the same seam edges as the stock.
  const cut = text(cad.build([...ball, feature({ shape: 7, width: 16, x: 14, y: -8, z: 15, cut: true })])!)
  assert.match(cut, /SPHERICAL_SURFACE/)
  refuse(
    cut,
    cut
      .replace('#26=EDGE_CURVE', "#900=EDGE_CURVE('',#18,#20,#25,.T.);#26=EDGE_CURVE")
      .replace('#26,.F.', '#900,.F.'),
  )
})

test('hollow spheres preserve a concentric inner wall in placed STEP stock and repeated products', () => {
  const wall = feature({ shell_kind: 4, thickness: 2 })
  const pose = feature({ transform: 1, x: 20, y: -45, z: 73, dir_x: 2, dir_y: -4, dir_z: 9, angle: 83 })
  const original = cad.build([...ball, wall, pose])!
  const doc = load(text(original))
  const rows = readProject(JSON.stringify(doc)).features
  assert.equal(rows[2].shell_kind, 4)
  near(rows[2].thickness, 2)
  compare(original, cad.build(rows)!)
  rows[2].thickness = 1.25
  const changed = cad.build(rows)!
  assert.equal(changed.topology.voids, 1)
  compare(changed, cad.build([...ball, { ...wall, thickness: 1.25 }, pose])!)
  compare(changed, cad.build(load(text(changed)).features)!)
  doc.instances = [
    { x: 30, y: -8, z: 16, angle: 40, angle_y: 64 },
    { x: -80, y: 17, z: 23, angle: 15, angle_x: 73 },
  ]
  doc.start_in_assembly = true
  const build = (p: Project) => cad.build(p.features, p.instances, p.components, p.material)!
  const pair = build(doc)
  compare(pair, build(load(text(pair))))
  compare(pair, build(readProject(cad.importStepAssembly(cad.assemblyStep(doc)))))
})

test('a complete eccentric spherical void cannot be approximated by a constant wall', () => {
  const sphere = cad.build([...ball, feature({ shell_kind: 4, thickness: 2 })])!
  const src = text(sphere)
  const start = src.indexOf('SPHERICAL_SURFACE')
  assert.ok(start > 0)
  // Translate every point of the cavity, keeping both trims and their
  // supporting surfaces internally consistent and entirely inside the ball.
  let count = 0
  const offCenter =
    src.slice(0, start) +
    src.slice(start).replace(/CARTESIAN_POINT\('',\(([^,]+),/g, (_, x) => {
      count++
      return "CARTESIAN_POINT('',(" + (Number(x) + 1) + ','
    })
  assert.equal(count, 4)
  assert.throws(() => load(offCenter), /STEP/)
})

test('a single common circle with two distinct spherical centers selects the material by winding', () => {
  const lens = caps
    .replace('#19),#10,.T.', '#19),#23,.T.')
    .replace(
      end,
      "#23=SPHERICAL_SURFACE('',#24,5.);#24=AXIS2_PLACEMENT_3D('',#25,#3,#4);#25=CARTESIAN_POINT('',(0.,0.,6.));" +
        end,
    )
  const volume = 2 * Math.PI * 400 * (50 - 20 / 3)
  const full = (4 * Math.PI * 50 ** 3) / 3
  const sphere = (raw: string) => cad.build(load(raw).features)!.analytic!
  near(sphere(lens).volume, volume)
  near(sphere(lens).centroid[2], 30)
  const union = lens.replaceAll(/(FACE_OUTER_BOUND\('',#\d+,)\.T\./g, '$1.F.')
  near(sphere(union).volume, 2 * full - volume)
  near(sphere(union.replace('#19),#23,.T.', '#19),#23,.F.')).volume, full - volume)
  for (const bad of [
    lens.replace('#19),#23,.T.', '#19),#23,.F.'),
    lens.replace('(0.,0.,6.)', '(0.,0.01,6.)'),
    lens.replace('#24,5.', '#24,4.99'),
    lens.replace('#18,#8', '#8,#8'),
  ]) {
    assert.notEqual(lens, bad)
    assert.throws(() => load(bad), /STEP/)
  }
})

test('oblique unequal sphere Booleans preserve cut direction, mass, editable centers and reordered faces', () => {
  const other = feature({ shape: 7, width: 14, x: 12, y: -3, z: 4 })
  for (const op of ['union', 'intersection', 'cut'] as const) {
    const p = cad.combine(ball, [other], op)
    const src = text(p)
    const reversed = src.replace(/(CLOSED_SHELL\('',\()(#\d+),(#\d+)/, '$1$3,$2')
    assert.notEqual(src, reversed)
    for (const raw of [src, reversed]) {
      const doc = load(raw)
      const rows = readProject(JSON.stringify(doc)).features
      assert.equal(rows[1].cut, op === 'cut')
      assert.equal(rows[1].intersect, op === 'intersection')
      const again = cad.build(rows)!
      const check = (part: Part) => {
        near(part.analytic!.volume, p.analytic!.volume)
        near(part.analytic!.area, p.analytic!.area)
        part.analytic!.centroid.forEach((c, i) => near(c, p.analytic!.centroid[i]))
      }
      check(again)
      check(cad.build(load(text(again)).features)!)
      rows[1].x += 1
      const changed = cad.build(rows)!
      assert.notEqual(changed.analytic!.volume, p.analytic!.volume)
      near(cad.build(load(text(changed)).features)!.analytic!.volume, changed.analytic!.volume)
    }
  }
})
test('sphere pairs preserve source reuse after assembly transfer', () => {
  const doc = {
    ...empty(),
    start_in_assembly: true,
    features: [...ball, { ...ball[0], x: 14, intersect: true }],
    instances: [
      { x: 20, y: 40, z: 3, angle: 17, angle_y: 42 },
      { x: 47, y: 12, z: 0, angle: 32, angle_x: 19 },
    ],
  }
  const p = cad.build(doc.features, doc.instances)!
  const src = cad.assemblyStep(doc)
  const d = readProject(cad.importStepAssembly(src))
  assert.deepEqual(
    d.instances.map((i) => i.component),
    [1, 1],
  )
  for (const after of [d, load(text(p))]) {
    const q = cad.build(after.features, after.instances, after.components)!
    assert.equal(q.topology.shells, 2)
    near(q.analytic!.volume, p.analytic!.volume)
    near(q.analytic!.area, p.analytic!.area)
    p.analytic!.centroid.forEach((c, i) => near(c, q.analytic!.centroid[i]))
  }
})

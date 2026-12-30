import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { feature, readProject, empty, type Feature } from '../src/project.ts'

const engine = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const stock = feature({ shape: 6, width: 36, length: 12, depth: 16 })
const tilt = feature({ transform: 1, x: 37, y: 19, z: -14, dir_x: 3, dir_y: 2, dir_z: -2, angle: 117 })
const shell = (open_face: number) => feature({ shell_kind: 2, thickness: 2, open_face })
const parse = (s: string) => readProject(engine.importStep(new TextEncoder().encode(s))).features
const text = (fs: Feature[]) => new TextDecoder().decode(engine.step(engine.build(fs)!))
function same(actual: Feature[], expected: Feature[]) {
  const a = engine.build(actual)!.analytic!,
    b = engine.build(expected)!.analytic!
  assert(Math.abs(a.volume - b.volume) < 1e-7)
  assert(Math.abs(a.area - b.area) < 1e-7)
  a.centroid.forEach((v, i) => assert(Math.abs(v - b.centroid[i]) < 1e-7))
}
test('conical STEP preserves tilted and reversed stock and editable blind shells, including near the translation limit', () => {
  for (const base of [stock, { ...stock, length: 0 }, { ...stock, width: 12, length: 36 }])
    for (const side of base.length ? [0, 1, 2] : [0]) {
      for (const pose of [tilt, feature({ transform: 1, dir_y: 1, dir_z: 0, angle: 90, x: 9990 })]) {
        const source = [base, ...(side ? [shell(side)] : []), pose]
        const rows = parse(text(source))
        assert.equal(rows[0].shape, 6)
        same(rows, source)
        same(parse(text(rows)), source)
        if (side) {
          assert.equal(rows[1].shell_kind, 2)
          assert(Math.abs(rows[1].thickness - 2) < 1e-7)
          rows[1].thickness = 1
          same(rows, [base, { ...shell(side), thickness: 1 }, pose])
        }
      }
    }
})
test('the reference radius, signed angle and axis determine a cone independent of its file order and angular units', () => {
  for (const source of [[{ ...stock, length: 0 }], [stock], [stock, shell(1)], [stock, shell(2)]]) {
    const orig = text(source)
    const reversed = orig.replace(
      /CLOSED_SHELL\('',\(([^)]+)\)\)/,
      (_, ids) => "CLOSED_SHELL('',(" + ids.split(',').reverse().join(',') + '))',
    )
    same(parse(reversed), source)
    const scale = (s: string, k: number) =>
      s.replace(/(CONICAL_SURFACE\('',#\d+,[^,]+,)([^)]+)/g, (_, prefix, a) => prefix + Number(a) * k)
    const degrees = orig.replace(
      /#10=.*?;/,
      "#991=(NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.));\n#992=PLANE_ANGLE_MEASURE_WITH_UNIT(PLANE_ANGLE_MEASURE(0.0174532925199433),#991);\n#993=DIMENSIONAL_EXPONENTS(0.,0.,0.,0.,0.,0.,0.);\n#10=(CONVERSION_BASED_UNIT('DEGREE',#992) NAMED_UNIT(#993) PLANE_ANGLE_UNIT());",
    )
    same(parse(scale(degrees, 180 / Math.PI)), source)
    assert.throws(() => parse(degrees), /STEP/)
    assert.throws(() => parse(scale(orig, -1)), /STEP/)
    let opposite = scale(orig, -1)
    for (const [, ref] of orig.matchAll(/CONICAL_SURFACE\('',(#\d+),/g)) {
      const pos = orig.split(ref + "=AXIS2_PLACEMENT_3D('',")[1].split(',')[1]
      opposite = opposite.replace(
        pos + "=DIRECTION('',(-0.0,-0.0,-1.0));",
        pos + "=DIRECTION('',(0.,0.,1.));",
      )
    }
    same(parse(opposite), source)
  }
})
test('conical STEP rejects a split apex identity, mislabeled generator, flipped inner wall, or incomplete rim', () => {
  const apex = text([{ ...stock, length: 0 }])
  const cup = text([stock, shell(1)])
  for (const [file, broken] of [
    [
      apex,
      apex
        .replace("#39=VERTEX_POINT('',#38);", "#39=VERTEX_POINT('',#38);#990=VERTEX_POINT('',#38);")
        .replace('#18,#39,', '#18,#990,'),
    ],
    [apex, apex.replace("EDGE_CURVE('',#18,#39,#48,.T.", "EDGE_CURVE('',#18,#39,#48,.F.")],
    [cup, cup.replace(/(ADVANCED_FACE\('',\(#\d+\),#\d+,)\.F\./, '$1.T.')],
    [cup, cup.replace(/(ADVANCED_FACE\('',\(#\d+),#\d+/, '$1')],
  ]) {
    assert.notEqual(file, broken)
    assert.throws(() => parse(broken), /STEP/)
  }
})
test('assembly STEP preserves a shared tapered cup and independent apex with their solved placements', () => {
  const doc = {
    ...empty(),
    start_in_assembly: true,
    features: [stock, shell(2)],
    components: [{ name: 'Pin', material: 'Brass' as const, features: [{ ...stock, length: 0 }] }],
    instances: [
      { x: 12, y: 34, z: -10, angle: 53, angle_y: 11 },
      { x: -10, y: 9, z: 19, angle: -32, angle_x: 41 },
      { component: 1, x: 40, y: 0, z: 12, angle: 12 },
    ],
  }
  const step = engine.assemblyStep(doc)
  const orig = engine.build(doc.features, doc.instances, doc.components)!.analytic!
  for (const read of [engine.importStep, engine.importStepAssembly]) {
    const d = readProject(read(step))
    assert.deepEqual(
      d.instances.map((i) => i.component),
      [1, 1, 2],
    )
    const a = engine.build(d.features, d.instances, d.components)!.analytic!
    assert(Math.abs(a.volume - orig.volume) < 1e-7)
    assert(Math.abs(a.area - orig.area) < 1e-7)
    a.centroid.forEach((v, i) => assert(Math.abs(v - orig.centroid[i]) < 1e-7))
  }
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, type Feature } from '../src/project.ts'
const e = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const block = feature({ width: 64, length: 40, depth: 14 })
const ring = feature({ shape: 1, width: 70, depth: 14 })
const hole = feature({ shape: 1, cut: true, x: 15, width: 7, through: true })
const seat = feature({ shape: 1, cut: true, x: 15, width: 13, reference: 1, depth: 5 })
const blind = feature({ shape: 1, cut: true, x: -8, y: 5, width: 10, reference: 1, depth: 7 })
const back = feature({ shape: 1, cut: true, x: -18, y: -10, width: 8, reverse: true, depth: 8 })
const tilt = feature({ transform: 1, dir_x: 1, dir_y: 2, dir_z: -3, x: 10, y: 204, z: 31, angle: 123 })
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-6, a + ' vs ' + b)
const bytes = (fs: Feature[]) => e.step(e.build(fs)!)
const check = (fs: Feature[]) => {
  const built = e.build(fs)!
  const doc = readProject(e.importStep(e.step(built)))
  const restored = e.build(doc.features)!
  const a = built.analytic!,
    b = restored.analytic!
  assert.ok(a && b)
  near(a.volume, b.volume)
  near(a.area, b.area)
  for (let k = 0; k < 3; k++) {
    near(a.centroid[k], b.centroid[k])
    near(built.box.min[k], restored.box.min[k])
    near(built.box.max[k], restored.box.max[k])
  }
  return doc.features
}
for (const blank of [block, ring])
  test(
    'off-axis drilling recovers editable through bores, seats and blind holes on stock ' + blank.shape,
    () => {
      for (const transform of [[], [tilt]]) {
        const rows = check([blank, hole, seat, blind, back, ...transform])
        const drills = rows.filter((f) => f.cut)
        assert.equal(drills.length, 4)
        assert.equal(drills.filter((f) => f.through).length, 1)
        for (const [diameter, depth] of [
          [13, 5],
          [10, 7],
          [8, 8],
        ]) {
          const found = drills.find((f) => Math.abs(f.width - diameter) < 1e-6)!
          near(found.depth, depth)
        }
        const larger = rows.map((f) => (f.through ? { ...f, width: 8 } : f))
        near(
          e.build(rows)!.analytic!.volume - e.build(larger)!.analytic!.volume,
          ((Math.PI * (8 ** 2 - 7 ** 2)) / 4) * 9,
        )
        check(rows)
      }
    },
  )
test('a product or flat assembly keeps the displaced mass center of a tilted drilled part', () => {
  const fs = [block, hole, seat, blind, back, tilt]
  const instances = [
    { x: 0, y: 15, z: 0, angle: 45 },
    { x: 18, y: 4, z: 0, angle_x: 90, angle: 19 },
  ]
  const src = e.build(fs, instances)!
  for (const data of [e.step(src), e.assemblyStep({ ...empty(), features: fs, instances })]) {
    const doc = readProject(e.importStep(data))
    const out = e.build(doc.features, doc.instances, doc.components)!
    near(src.analytic!.volume, out.analytic!.volume)
    src.analytic!.centroid.forEach((x, i) => near(x, out.analytic!.centroid[i]))
    assert.equal(out.topology.shells, 2)
  }
})
test('reject inconsistent hole vertices, duplicate edges, detached bores, face reversals and false surface radii', () => {
  const file = new TextDecoder().decode(bytes([block, hole, seat]))
  const bad = [
    file.replace(/(CYLINDRICAL_SURFACE\('',#\d+,)[^)]+/, '$19.'),
    file.replace(/(CIRCLE\('',#\d+,)[^)]+/, '$110.'),
    file.replace(/(ORIENTED_EDGE\('',\*,\*,#\d+,)\.T\./, '$1.F.'),
    file.replace(/(ADVANCED_FACE\('',\(#[\d,]+\),#\d+,)\.F\./, '$1.T.'),
    file.replace('FACE_BOUND(', 'FACE_OUTER_BOUND('),
    file.replace(/(CARTESIAN_POINT\('',\()15\.0*,/g, '$150.,'),
  ]
  for (const text of bad) {
    assert.notEqual(text, file)
    assert.throws(() => e.importStep(new TextEncoder().encode(text)), /STEP/)
  }
})

test('inclined plates and disks recover true countersinks from both faces and preserve pilot depth', () => {
  for (const blank of [block, ring]) {
    const first = feature({
      shell_kind: 25,
      reference: 1,
      face: 1,
      cut: true,
      open_face: 2,
      width: 4,
      length: 9,
      depth: 10,
      angle: 82,
      offset_x: -11,
      offset_y: 3,
    })
    const second = feature({ ...first, face: 2, width: 5, length: 11, angle: 100, through: true })
    for (const extra of [[], [tilt]]) {
      const original = [blank, first, second, ...extra]
      const restored = check(original)
      const seats = restored.filter((f) => f.shell_kind === 25)
      assert.equal(seats.length, 2)
      const lower = seats.find((f) => f.through)!
      const upper = seats.find((f) => !f.through)!
      near(upper.depth, 10)
      near(upper.angle, 82)
      near(upper.length, 9)
      near(upper.width, 4)
      near(lower.angle, 100)
      near(lower.length, 11)
      near(lower.width, 5)
      assert.notEqual(lower.face, upper.face)
      check(restored)
      const changed = restored.map((f) => (f.open_face === 2 ? { ...f, angle: 90 } : f))
      assert.notEqual(e.build(changed)!.analytic!.volume, e.build(restored)!.analytic!.volume)
    }
    const file = new TextDecoder().decode(bytes([blank, first, second]))
    for (const broken of [
      file.replace(/(CONICAL_SURFACE\('',#\d+,[^,]+,)[^)]+/, '$10.15'),
      file.replace(/(CONICAL_SURFACE\('',#\d+,)[^,]+/, '$11.31'),
      file.replace('CONICAL_SURFACE', 'CYLINDRICAL_SURFACE'),
    ]) {
      assert(broken !== file)
      assert.throws(() => e.importStep(new TextEncoder().encode(broken)), /STEP/)
    }
  }
})

test('two equal counterbores cannot exchange their shoulder trim loops', () => {
  const centers = { x: 0, y: 0, nx: 2, dx: 30 }
  const text = new TextDecoder().decode(bytes([block, { ...hole, ...centers }, { ...seat, ...centers }]))
  assert.equal(
    readProject(e.importStep(new TextEncoder().encode(text))).features.filter((f) => f.cut).length,
    4,
  )
  const annuli = [...text.matchAll(/ADVANCED_FACE\('',\(#\d+,(#\d+)\),#\d+,\.T\.\)/g)]
  assert.equal(annuli.length, 2)
  const altered = text
    .replace(annuli[0][0], annuli[0][0].replace(annuli[0][1], annuli[1][1]))
    .replace(annuli[1][0], annuli[1][0].replace(annuli[1][1], annuli[0][1]))
  assert(altered !== text)
  assert.throws(() => e.importStep(new TextEncoder().encode(altered)), /STEP/)
})

test('conical supports use the angular unit assigned to the shape, including degree conversion', () => {
  const cutter = feature({
    shell_kind: 25,
    reference: 1,
    face: 1,
    cut: true,
    open_face: 2,
    width: 4,
    length: 9,
    depth: 10,
    angle: 82,
    offset_x: -11,
  })
  const text = new TextDecoder().decode(bytes([block, cutter]))
  const read = (data: string) =>
    readProject(e.importStep(new TextEncoder().encode(data))).features.find((f) => f.shell_kind === 25)!.angle
  const milli = text.replace('SI_UNIT($,.RADIAN.)', 'SI_UNIT(.MILLI.,.RADIAN.)')
  const degrees = text.replace(
    /#10=.*?;/,
    "#991=(NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.));\n#992=PLANE_ANGLE_MEASURE_WITH_UNIT(PLANE_ANGLE_MEASURE(0.0174532925199433),#991);\n#993=DIMENSIONAL_EXPONENTS(0.,0.,0.,0.,0.,0.,0.);\n#10=(CONVERSION_BASED_UNIT('DEGREE',#992) NAMED_UNIT(#993) PLANE_ANGLE_UNIT());",
  )
  const scaled = (file: string, scale: number) =>
    file.replace(
      /(CONICAL_SURFACE\('',#\d+,[^,]+,)([^)]+)/g,
      (_, start, angle) => start + Number(angle) * scale,
    )
  for (const wrong of [
    milli,
    degrees,
    text.replace('#9,#10,#11', '#9,#11'),
    degrees.replace('#9,#10,#11', '#9,#991,#10,#11'),
    degrees.replace('#991);', '#10);'),
    text.replace('SI_UNIT($,.RADIAN.)', 'SI_UNIT($,.METRE.)'),
  ]) {
    assert.notEqual(wrong, text)
    assert.throws(() => read(wrong), /STEP/)
  }
  near(read(scaled(milli, 1000)), 82)
  near(read(scaled(degrees, 180 / Math.PI)), 82)
  near(read(degrees.replace('#9,#10,#11', '#9,#991,#11')), 82)
})

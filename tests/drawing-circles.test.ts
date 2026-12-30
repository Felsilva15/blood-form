import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import {
  empty,
  feature,
  readProject,
  removeFeature,
  swapFeatures,
  type DrawingAnnotation,
  type Feature,
} from '../src/project.ts'
const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const stock = feature({ width: 40, length: 24, depth: 12 })
const bore = feature({ shape: 1, cut: true, through: true, width: 8, x: 4, y: -2 })
const diameter = { axis: 3, from: 2, to: 0, upper: 0.03, lower: 0.01 }
const radius = { ...diameter, axis: 4, lower: 0.03 }
const sheet = {
  name: 'Bore fit',
  paper: 'A4',
  revision: '',
  scale: 0.5,
  hidden: true,
  dimensions: true,
  assembly: false,
  annotation: diameter,
}
function draw(features: Feature[], annotation: DrawingAnnotation = diameter, scale = 0.5) {
  return new TextDecoder().decode(
    cad.drawingDxf(features, scale, true, true, undefined, undefined, undefined, sheet, annotation),
  )
}
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, a + ' versus ' + b)
function inspect(file: string, radial: boolean, x: number, y: number, size: number, scale: number) {
  const d = file.split('\n0\nDIMENSION\n')
  assert.equal(d.length, 2)
  const tag = (k: number) => Number(d[1].split('\n' + k + '\n')[1].split('\n')[0])
  assert(d[1].includes(radial ? 'AcDbRadialDimension' : 'AcDbDiametricDimension'))
  assert.equal(tag(70), radial ? 164 : 163)
  close(Math.hypot(tag(10) - tag(15), tag(20) - tag(25)), size * scale)
  close(radial ? tag(10) : (tag(10) + tag(15)) / 2, x)
  close(radial ? tag(20) : (tag(20) + tag(25)) / 2, y)
  assert(file.includes('\n5\n88\n330\n43\n'))
  assert(file.includes('\n5\n89\n330\n43\n'))
  close(Number(file.split('\n144\n')[1].split('\n')[0]), 1 / scale)
}
test('circular dimensions use model units, projected centers and live profile formulas at each sheet scale', () => {
  for (const s of [0.25, 0.5, 1, 2]) {
    const file = draw([stock, bore], diameter, s)
    inspect(file, false, 24 * s, 20 + 22 * s, 8, s)
    assert(file.includes('\n1\n%%c8 +0.03/-0.01\n'))
    const linked = [
      stock,
      feature({ sketch: true, shape: 1, parameters: 'width = 10\nx = -3' }),
      feature({ profile: 2, cut: true, through: true }),
    ]
    const r = draw(linked, { ...radius, from: 3 }, s)
    inspect(r, true, 17 * s, 20 + 24 * s, 5, s)
    assert(r.includes('\n1\nR5 %%p0.03\n'))
  }
})
test('circle links survive project reload and feature moves', () => {
  const read = (a: DrawingAnnotation, assembly = false) =>
    readProject(
      JSON.stringify({
        ...empty(),
        features: [stock, bore, feature({ datum: 3 })],
        drawing_sheets: [{ ...sheet, assembly, annotation: a }],
      }),
    )
  const doc = read(diameter)
  assert.deepEqual(doc.drawing_sheets, [sheet])
  swapFeatures(doc.features, 1, 2, doc.configurations, doc.drawing_sheets)
  assert.equal(doc.drawing_sheets?.[0].annotation?.from, 3)
  assert.throws(() => removeFeature(doc, 2), /drawing/)
  removeFeature(doc, 1)
  assert.equal(doc.drawing_sheets?.[0].annotation?.from, 2)
  assert.throws(() => read(diameter, true))
  for (const invalid of [
    { from: 0 },
    { from: 3 },
    { from: 4 },
    { to: 1 },
    { rim: -1 },
    { rim: 1.5 },
    { rim: 0 },
    { rim: 25 },
  ])
    assert.throws(() => read({ ...diameter, ...invalid }))
})
test('counterbore pilots and recesses follow face frames, including front and right', () => {
  for (const [face, x, y] of [
    [1, 20, 44],
    [13, 20, 6],
    [14, 72, 6],
  ]) {
    for (const open_face of [1, 2]) {
      const hole = feature({
        shell_kind: 25,
        reference: 1,
        face,
        cut: true,
        through: true,
        width: 4,
        length: 8,
        open_face,
        thickness: open_face === 1 ? 2 : 0,
        angle: open_face === 2 ? 90 : 0,
      })
      for (const rim of [1, 2]) {
        const text = draw([stock, hole], { ...diameter, rim }, 1)
        inspect(text, false, x, y, rim * 4, 1)
      }
    }
  }
})
test('a radius points at the selected sampled midpoint of a linked arc, slot or quarter round', () => {
  const lug = [
    feature({
      sketch: true,
      shape: 4,
      x: 25,
      y: 2,
      width: 24,
      length: 12,
      path: [
        { x: 13, y: -4 },
        { x: 37, y: -4 },
        { x: 37, y: 8 },
        { x: 13, y: 8 },
      ],
    }),
    feature({ sketch: true, shape: 4, sketch_op: 5, reference: 1, guide_edge: 2, arc_height: -6 }),
    feature({ sketch: true, shape: 4, sketch_op: 5, reference: 2, guide_edge: 4, arc_height: -6 }),
    feature({ profile: 3, depth: 5 }),
    feature({ shape: 1, cut: true, through: true, width: 6, x: 25, y: 2 }),
  ]
  for (const rim of [1, 2]) {
    inspect(draw(lug, { ...radius, from: 4, rim }, 1), true, rim === 1 ? 30 : 6, 31, 6, 1)
    inspect(
      draw([feature({ shape: 2, width: 34, length: 12, depth: 8 })], { ...radius, from: 1, rim }, 1),
      true,
      rim === 1 ? 28 : 6,
      34,
      6,
      1,
    )
  }
  for (const [i, [x, y]] of [
    [30, 36],
    [4, 36],
    [4, 32],
    [30, 32],
  ].entries()) {
    inspect(
      draw([feature({ width: 34, length: 12, radius: 4, depth: 8 })], { ...radius, from: 1, rim: i + 1 }, 1),
      true,
      x,
      y,
      4,
      1,
    )
  }
  assert.throws(() => draw(lug, { ...diameter, from: 4 }), /visible circle/)
  assert.throws(() => draw(lug, { ...radius, from: 4, rim: 3 }), /visible circle/)
})
test('a partially clipped, hidden or patterned source cannot leave a stale circle label', () => {
  const disk = feature({ width: 20, shape: 1, depth: 6 })
  const ann = { ...diameter, from: 1 }
  const notch = feature({ width: 10, length: 30, x: 10, through: true, cut: true })
  const cover = feature({ width: 35, length: 25, z: 6, depth: 2 })
  const hidden = feature({ ...bore, through: false, z: 4, depth: 4 })
  for (const features of [
    [disk, notch],
    [disk, cover],
    [stock, hidden],
    [stock, { ...bore, hidden: true }],
    [stock, feature({ shape: 1, width: 6, cut: true, through: true, nx: 2, dx: 20 })],
  ]) {
    const a = features[0] === disk ? ann : diameter
    for (const dashed of [false, true])
      assert.throws(
        () => cad.drawingDxf(features, 1, dashed, true, undefined, undefined, undefined, undefined, a),
        /visible circle/,
      )
  }
  for (const change of [{ from: 0 }, { to: 1 }, { from: 2 }, { rim: 0 }, { rim: 2 }])
    assert.throws(() => draw([disk], { ...ann, ...change }), /visible circle/)
  assert.throws(() => draw([disk], { ...ann, lower: 21 }), /tolerances/)
  assert.throws(() => draw([disk], { ...ann, upper: 0.000000001 }), /tolerances/)
  assert.throws(
    () =>
      cad.drawingDxf(
        [disk],
        1,
        true,
        true,
        [{ x: 0, y: 0, z: 0, angle: 0 }],
        undefined,
        undefined,
        undefined,
        ann,
      ),
    /visible circle/,
  )
})
test('a coincident visible front pocket cannot validate a hidden rear pocket with the same projected circle', () => {
  const back = { ...bore, through: false, z: 3, depth: 3 }
  const opposed = [stock, back, { ...back, z: 12 }]
  assert.throws(() => draw(opposed), /visible circle/)
  inspect(draw(opposed, { ...diameter, from: 3 }), false, 12, 31, 8, 0.5)
  const tilted = [
    feature({ datum: 5, dir_x: 1, dir_z: 1 }),
    feature({ sketch: true, reference: 1, shape: 1, width: 14 }),
    feature({ profile: 2, depth: 6 }),
  ]
  assert.throws(() => draw(tilted, { ...diameter, from: 3 }), /visible circle/)
  inspect(
    draw([{ ...tilted[0], dir_x: 0 }, ...tilted.slice(1)], { ...diameter, from: 3 }),
    false,
    3.5,
    26.5,
    14,
    0.5,
  )
})
test('radii preserve scaled end position after in-plane rotation and labels participate in paper fit', () => {
  const turned = feature({ shape: 2, width: 34, length: 12, depth: 8, angle: 90, x: 233, y: -184 })
  for (const rim of [1, 2])
    inspect(draw([turned], { ...radius, from: 1, rim }, 1), true, 6, rim === 1 ? 56 : 34, 6, 1)
  const disk = feature({ shape: 1, width: 8, depth: 5 })
  const large = feature({ width: 181, length: 48, depth: 10 })
  const endHole = feature({ ...bore, x: 75, y: 0 })
  const a = { ...diameter, upper: 1234.56789012, lower: 0.12345678 }
  assert(cad.drawingDxf([large, endHole], 1, true, false, undefined, undefined, undefined, sheet).length > 0)
  assert.throws(() => draw([large, endHole], a, 1), /fit/)
  assert.throws(() => draw([disk], { ...diameter, from: 1, rim: NaN }), /rim/)
})

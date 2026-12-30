import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, type DrawingView } from '../src/project.ts'
import { sectionEntities } from './section-dxf.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const fs = [feature({ width: 40, length: 20, depth: 10, x: 51, y: -78, z: 51 })]
const frame = { name: 'Inspection', paper: 'A4', revision: 'C' }
const views: DrawingView[] = [
  { view: 'Front', x: 45, y: 65, scale: 1.5 },
  { view: 'Top', x: 45, y: 120, scale: 2, note: 'Drill first' },
  { view: 'Right', x: 164, y: 75, scale: 0.5 },
]
function span(text: string, layer: string) {
  const all = sectionEntities(text).layer(layer)
  const coords = (k: number) => all.flatMap((e) => [...(e.get(k) ?? []), ...(e.get(k + 1) ?? [])].map(Number))
  const xs = coords(10),
    ys = coords(20)
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}
type Item = Map<number, string[]>
const val = (e: Item, k: number) => Number(e.get(k)?.[0])
const draw = (v?: DrawingView[], framed = false) =>
  new TextDecoder().decode(
    cad.drawingDxf(
      fs,
      1,
      true,
      true,
      undefined,
      undefined,
      undefined,
      framed ? frame : undefined,
      undefined,
      undefined,
      v,
    ),
  )
test('placed views are measured from the lower-left paper corner and regenerate independent scaled dimensions', () => {
  const text = draw(views, true)
  assert.deepEqual(span(text, 'FRONT_VISIBLE'), [45, 65, 105, 80])
  assert.deepEqual(span(text, 'TOP_VISIBLE'), [45, 120, 125, 160])
  assert.deepEqual(span(text, 'RIGHT_VISIBLE'), [164, 75, 174, 80])
  assert.match(text, /Drill first/)
  assert.match(text, /TOP   SCALE 2x/)
  assert.deepEqual(
    sectionEntities(text)
      .kind('DIMENSION')
      .map((e) => [val(e, 13), val(e, 23), val(e, 14), val(e, 24)]),
    [
      [45, 160, 125, 160],
      [164, 75, 174, 75],
      [45, 65, 45, 80],
    ],
  )
  assert.equal(draw([]), draw())
})
test('strict plate boundaries, duplicate names, invalid scales and labels and conflicting views fail cleanly', () => {
  for (const cases of [
    [views[0], views[0]],
    [{ view: 'Front', note: '%%P' }],
    [{ view: 'Top', x: 8 }],
    [{ view: 'Side', x: 0, y: 1 }],
    [{ view: 'Top', scale: 0 }],
    [{ view: 'Right', scale: 101 }],
    [{ view: 'Section', scale: 1 }],
  ])
    assert.throws(() => draw(cases as DrawingView[]))
  assert.throws(() => draw([views[0], { ...views[1], y: 80 }]), /overlap/)
  assert.throws(() => draw([{ view: 'Right', x: 180, y: 35 }], true), /fit/)
  assert.throws(() => draw([{ view: 'Front', x: 16, y: 65 }], true), /fit/)
})
test('v1 preserves sparse layout metadata and rejects duplicate, invalid or incomplete settings', () => {
  const project = (v: unknown) =>
    readProject(
      JSON.stringify({
        ...empty(),
        features: fs,
        drawing_sheets: [{ ...frame, assembly: false, scale: 1, hidden: true, dimensions: true, views: v }],
      }),
    )
  assert.deepEqual(project(views).drawing_sheets![0].views, views)
  for (const v of [
    [views[0], views[0]],
    [{ view: 'Front', x: 10 }],
    [{ view: 'Top', scale: 0 }],
    [{ view: 'Right', note: '%%p' }],
    [{ view: 'Section', x: 1, y: 2 }],
    [{ view: 'Front', y: 0, x: null }],
    42,
    [null],
  ])
    assert.throws(() => project(v))
})

test('parent marks, scaled sections and magnified detail keep separate coordinate systems on a shifted part', () => {
  const detail = { view: 'Top' as const, u: 50, v: 0, diameter: 6, magnification: 3 }
  const placed: DrawingView[] = [
    ...views,
    { view: 'Section', x: 240, y: 160, scale: 3 },
    { view: 'Detail', x: 320, y: 20 },
  ]
  const file = (axis: number) =>
    new TextDecoder().decode(
      cad.drawingDxf(
        fs,
        0.75,
        true,
        false,
        undefined,
        undefined,
        { axis, percent: 25 },
        undefined,
        undefined,
        detail,
        placed,
      ),
    )
  const sections = [
    [240, 160, 300, 190],
    [240, 160, 360, 190],
    [240, 160, 360, 220],
  ]
  const pointers = [
    [60, 60, 60, 85],
    [40, 130, 130, 130],
    [159, 76.25, 179, 76.25],
  ]
  for (const axis of [0, 1, 2]) {
    const text = file(axis)
    const { layer } = sectionEntities(text)
    const line = layer('SECTION_REFERENCE')[0]
    assert.deepEqual(
      [10, 20, 11, 21].map((i) => val(line, i)),
      pointers[axis],
    )
    assert.deepEqual(span(text, 'SECTION_OUTLINE'), sections[axis])
    assert.equal(layer('SECTION_HATCH').length, 1)
    assert.match(text, /SECTION A-A .*SCALE 3x/)
    const circle = layer('DETAIL_REFERENCE')[0]
    const crop = layer('DETAIL_OUTLINE')[0]
    assert.deepEqual(
      [10, 20, 40].map((i) => val(circle, i)),
      [85, 120, 6],
    )
    assert.deepEqual(
      [10, 20, 40].map((i) => val(crop, i)),
      [338, 38, 18],
    )
    assert.deepEqual(span(text, 'DETAIL_VISIBLE'), [320, 38, 356, 38])
    assert.match(text, /DETAIL B   Top   SCALE 6x/)
  }
})
test('point dimensions and diameter center marks use the printed scale of their own view only', () => {
  const base = feature({ width: 40, length: 20, depth: 10 })
  const bore = feature({ shape: 1, width: 6, cut: true, through: true, x: 4 })
  const point = feature({ datum: 3, x: 8, y: -2, z: 7 })
  const project = (axis: number, from: number) =>
    new TextDecoder().decode(
      cad.drawingDxf(
        [base, bore, point],
        0.5,
        true,
        true,
        undefined,
        undefined,
        undefined,
        undefined,
        { axis, from, to: 0, upper: 0.05, lower: 0.02 },
        undefined,
        views,
      ),
    )
  const linear = project(0, 3)
  const [witness] = sectionEntities(linear).kind('DIMENSION')
  assert.deepEqual(
    [13, 23, 14, 24].map((i) => val(witness, i)),
    [101, 136, 125, 160],
  )
  assert.match(linear, /12 \+0.05\/-0.02/)
  const circular = project(3, 2)
  const [rim] = sectionEntities(circular).kind('DIMENSION')
  assert.equal((val(rim, 10) + val(rim, 15)) / 2, 93)
  assert.equal((val(rim, 20) + val(rim, 25)) / 2, 140)
  assert.ok(Math.abs(Math.hypot(val(rim, 10) - val(rim, 15), val(rim, 20) - val(rim, 25)) - 12) < 1e-7)
  assert.match(circular, /%%c6 \+0.05\/-0.02/)
  for (const text of [linear, circular]) assert.match(text, /\n144\n0.5\n/)
})
test('mixed assembly members and suppressed instances drive visible spans and section positions', () => {
  const pose = { x: 10, y: 0, z: 0, angle: 0 }
  const plate = feature({ width: 20, length: 10, depth: 8 })
  const components = [
    { name: 'Tab', features: [feature({ width: 10, length: 20, depth: 6 })], material: empty().material },
  ]
  const instances = [
    pose,
    { ...pose, component: 1, y: 30, angle: 90 },
    { ...pose, x: 1000, suppressed: true },
  ]
  const text = new TextDecoder().decode(
    cad.drawingDxf(
      [plate],
      1,
      true,
      true,
      instances,
      components,
      { axis: 0, percent: 50 },
      undefined,
      undefined,
      undefined,
      [...views, { view: 'Section', x: 240, y: 80, scale: 3 }],
    ),
  )
  assert.deepEqual(span(text, 'TOP_VISIBLE'), [45, 120, 85, 200])
  assert.deepEqual(span(text, 'SECTION_OUTLINE'), [240, 80, 360, 104])
  assert.equal(sectionEntities(text).layer('SECTION_HATCH').length, 2)
})
test('a manually placed plan at the far right leaves the automatic elevation beside the front', () => {
  const text = draw([{ view: 'Top', x: 230, y: 130 }], true)
  assert.deepEqual(span(text, 'TOP_VISIBLE'), [230, 130, 270, 150])
  assert.ok(span(text, 'RIGHT_VISIBLE')[2] < 230)
})

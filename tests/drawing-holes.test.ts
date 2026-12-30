import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import {
  empty,
  feature,
  readProject,
  type DrawingHoleTable,
  type Feature,
  type DrawingView,
} from '../src/project.ts'
import { sectionEntities } from './section-dxf.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const table: DrawingHoleTable = { view: 'Top', datum: 'Lower left', sort: 'Rows', units: 'mm' }
const plate = feature({ width: 80, length: 50, depth: 12 })
const grid = feature({ shape: 1, width: 6, cut: true, through: true, nx: 2, ny: 2, dx: 48, dy: 26 })
const seat = feature({
  shell_kind: 25,
  reference: 1,
  face: 1,
  cut: true,
  open_face: 1,
  length: 10,
  width: 6,
  thickness: 3,
  depth: 9,
})
const paper = { name: 'Machining', revision: 'C', paper: 'A3' }
const draw = (
  rows: Feature[],
  spec: DrawingHoleTable = table,
  scale = 1,
  views?: DrawingView[],
  frame?: typeof paper,
) =>
  new TextDecoder().decode(
    cad.drawingDxf(
      rows,
      scale,
      true,
      false,
      undefined,
      undefined,
      undefined,
      frame,
      undefined,
      undefined,
      views,
      spec,
    ),
  )
function rows(text: string) {
  const cells = sectionEntities(text)
    .layer('HOLE_TABLE')
    .filter((e) => e.get(0)?.[0] === 'TEXT')
    .map((e) => e.get(1)![0])
  return cells.slice(7)
}
test('hole schedule links table, pilot leaders and seats across scales, edits and suppression', () => {
  const fs = [plate, grid, seat]
  const values = [
    'H01',
    '16',
    '12',
    '6',
    'THRU',
    '-',
    'H02',
    '64',
    '12',
    '6',
    'THRU',
    '-',
    'H03',
    '40',
    '25',
    '6',
    '9',
    'CB 10 x 3',
    'H04',
    '16',
    '38',
    '6',
    'THRU',
    '-',
    'H05',
    '64',
    '38',
    '6',
    'THRU',
    '-',
  ]
  for (const scale of [0.75, 1, 2]) {
    const data = draw(fs, table, scale)
    assert.deepEqual(rows(data), values)
    const { layer } = sectionEntities(data)
    assert.equal(layer('HOLE_LABELS').filter((e) => e.get(0)?.[0] === 'TEXT').length, 5)
    assert.equal(layer('HOLE_LEADERS').filter((e) => e.get(0)?.[0] === 'SOLID').length, 5)
  }
  assert.deepEqual(
    rows(draw([plate, { ...grid, hidden: true }, { ...seat, parameters: 'width = 5\noffset_x = 7' }])),
    ['H01', '47', '25', '5', '9', 'CB 10 x 3'],
  )
})
test('a sheet cannot silently emit hidden, partial or absent holes or overlap its own views', () => {
  for (const fs of [
    [plate],
    [plate, { ...grid, hidden: true }],
    [plate, { ...seat, face: 2 }],
    [plate, { ...grid, nx: 1, ny: 1, x: 39 }],
  ]) {
    assert.throws(() => draw(fs), /hole|drill/i)
  }
  assert.throws(() => draw([plate, grid], { ...table, x: 1, y: 1 }), /overlap/)
  assert.throws(() => draw([plate, grid], { ...table, x: 390, y: 220 }, 1, undefined, paper), /fit/)
})
test('part sheets round trip the settings and reject invalid units or partial coordinates', () => {
  const save = (hole_table: unknown, assembly = false) =>
    readProject(
      JSON.stringify({
        ...empty(),
        features: [plate, grid],
        drawing_sheets: [{ ...paper, assembly, scale: 1, hidden: true, dimensions: false, hole_table }],
      }),
    )
  assert.deepEqual(save(table).drawing_sheets![0].hole_table, table)
  for (const invalid of [
    { ...table, units: 'cm' },
    { ...table, x: 20 },
    { ...table, datum: 'wrong' },
    { ...table, view: 'Section' },
    { ...table, sort: 'none' },
    null,
  ])
    assert.throws(() => save(invalid))
  assert.throws(() => save(table, true))
})

test('independent coaxial blind holes report the near-side depth and keep the intervening web', () => {
  const near = { ...grid, nx: 1, ny: 1, through: false, reference: 1, depth: 4 }
  const far = { ...grid, nx: 1, ny: 1, through: false, reverse: true, width: 8, depth: 5 }
  for (const cuts of [
    [near, far],
    [far, near],
  ]) {
    assert.deepEqual(rows(draw([plate, ...cuts])), ['H01', '40', '25', '6', '4', '-'])
    assert.deepEqual(rows(draw([plate, ...cuts, feature({ transform: 2 })])), [
      'H01',
      '40',
      '25',
      '8',
      '5',
      '-',
    ])
  }
})
test('labels fit a twelve-hole pattern, with rejection for unreadably small printed mouths and excess counts', () => {
  const holes = { ...grid, nx: 4, ny: 3, width: 4, dx: 19, dy: 14 }
  assert.equal(rows(draw([plate, holes])).length, 72)
  assert.throws(() => draw([plate, grid], table, 0.05), /labels/)
  assert.throws(() => draw([plate, { ...grid, nx: 5, ny: 5, dx: 14, dy: 9, width: 3 }]), /24/)
})

test('countersink side, angle and orientation follow all six stock normals', () => {
  const stock = { ...plate, depth: 30 }
  const sink = { ...seat, open_face: 2, angle: 82, thickness: 0, through: true, offset_x: 2, offset_y: 1 }
  for (const [view, near, back, x, y] of [
    ['Top', 1, 2, 40, '26'],
    ['Front', 13, 11, 40, '16'],
    ['Right', 14, 12, 25, '16'],
  ] as const) {
    const setup = { ...table, view }
    assert.deepEqual(rows(draw([stock, { ...sink, face: near }], setup)), [
      'H01',
      String(x + 2),
      y,
      '6',
      'THRU',
      'CS 10 x 82 DEG',
    ])
    assert.deepEqual(rows(draw([stock, { ...sink, face: back }], setup)), [
      'H01',
      String(x - 2),
      y,
      '6',
      'THRU',
      'BACK CS 10 x 82 DEG',
    ])
  }
})
test('linked profile, rotated and scaled stock, and signed inch columns remain in model units', () => {
  const sketch = feature({ shape: 1, width: 8, sketch: true, x: 12, y: 4, face: 1, reference: 1 })
  const pocket = feature({ profile: 2, cut: true, depth: 6 })
  assert.deepEqual(rows(draw([plate, sketch, pocket], { ...table, datum: 'Upper left' })), [
    'H01',
    '52',
    '-21',
    '8',
    '6',
    '-',
  ])
  assert.deepEqual(
    rows(
      draw([plate, sketch, { ...pocket, through: true, nx: 2, dx: 32 }], { ...table, datum: 'Model origin' }),
    ),
    ['H01', '-4', '4', '8', 'THRU', '-', 'H02', '28', '4', '8', 'THRU', '-'],
  )
  const fs = [plate, grid, seat]
  assert.deepEqual(rows(draw([...fs, feature({ transform: 1, angle: 90 })])).slice(12, 18), [
    'H03',
    '25',
    '40',
    '6',
    '9',
    'CB 10 x 3',
  ])
  assert.deepEqual(rows(draw([...fs, feature({ transform: 3, factor: 2 })], table, 0.5)).slice(12, 18), [
    'H03',
    '80',
    '50',
    '12',
    '18',
    'CB 20 x 6',
  ])
  assert.deepEqual(rows(draw(fs, { ...table, datum: 'Center', units: 'in', sort: 'Columns' })).slice(6, 18), [
    'H02',
    '-0.9448819',
    '0.511811',
    '0.2362205',
    'THRU',
    '-',
    'H03',
    '0',
    '0',
    '0.2362205',
    '0.3543307',
    'CB 0.3937008 x 0.1181102',
  ])
})
test('a custom view maps arrow tips to the actual mouth after scaling, sorted by pilot diameter', () => {
  const { layer } = sectionEntities(
    draw([plate, grid, { ...seat, width: 4 }], { ...table, sort: 'Diameter' }, 1, [
      { view: 'Top', x: 45, y: 130, scale: 1.5 },
    ]),
  )
  const tips = layer('HOLE_LEADERS').filter((e) => e.get(0)?.[0] === 'SOLID')
  for (const [i, [x, y, r]] of [
    [40, 25, 5],
    [16, 12, 3],
    [64, 12, 3],
    [16, 38, 3],
    [64, 38, 3],
  ].entries()) {
    const d = Math.hypot(
      Number(tips[i].get(10)![0]) - 45 - x * 1.5,
      Number(tips[i].get(20)![0]) - 130 - y * 1.5,
    )
    assert.ok(Math.abs(d - r * 1.5) < 1e-8)
  }
})

test('a narrow plate leaves room for both section letters even if a hole label lands outside the outline', () => {
  const fs = [
    { ...plate, width: 15, length: 20, depth: 14 },
    { ...grid, nx: 1, ny: 1, width: 4, dx: 7, dy: 12 },
  ]
  const bytes = cad.drawingDxf(
    fs,
    1,
    true,
    false,
    undefined,
    undefined,
    { axis: 1, percent: 57 },
    undefined,
    undefined,
    undefined,
    undefined,
    table,
  )
  const { layer } = sectionEntities(new TextDecoder().decode(bytes))
  const y = Math.min(...layer('TOP_VISIBLE').flatMap((e) => [Number(e.get(20)![0]), Number(e.get(21)![0])]))
  const label = layer('HOLE_LABELS')[0]
  for (const x of [-5, 20]) {
    const u = Number(label.get(10)![0]) - x,
      v = Number(label.get(20)![0]) - y - 20 * 0.57 + 8
    assert.ok(Math.abs(u) > 7 || Math.abs(v) > 4)
  }
})

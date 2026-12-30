import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { empty, feature, readProject, type DrawingSheet } from '../src/project.ts'

const wasm = await readFile(new URL('../src/bloodform.wasm', import.meta.url))
const engine = await startEngine(wasm)
const gallery = await galleryKernel(wasm)
const text = (data: Uint8Array) => new TextDecoder().decode(data)
const demo = (number: number) => readProject(text(gallery.read(number - 1, 3)))
const sheet: DrawingSheet = {
  name: 'Frame & <Guide>',
  revision: '01',
  paper: 'A4',
  scale: 0.5,
  assembly: false,
  dimensions: true,
  hidden: true,
}
const part = { ...empty(), features: [feature({ width: 40, length: 24, depth: 12 })] }

test('drawing plots keep sheet order, exact point sizes and shared print geometry', () => {
  const doc = demo(317)
  const sheets = doc.drawing_sheets!
  assert.deepEqual(
    sheets.map((s) => s.name),
    ['Shop', 'Outline'],
  )
  const file = text(engine.drawingPlot(doc, false, { sheets }, 'pdf'))
  assert.match(file, /^%PDF-1.7/)
  assert.match(file, /\/PrintScaling \/None/)
  const boxes = [...file.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)]
  assert.equal(boxes.length, 2)
  assert(Math.abs((+boxes[0][1] * 25.4) / 72 - 420) < 1e-6)
  assert(Math.abs((+boxes[0][2] * 25.4) / 72 - 297) < 1e-6)
  assert.equal(+boxes[1][1], 792)
  assert.equal(+boxes[1][2], 612)
  assert.match(file, /\(Shop\)[\s\S]+\((Outline)\)/)
  const print = JSON.parse(text(engine.drawingPlot(doc, false, { sheets }, 'print')))
  assert.deepEqual(
    print,
    sheets.map((item) => text(engine.drawingPlot(doc, false, { sheets: [item] }, 'svg'))),
  )
  assert.throws(() => engine.drawingPlot(doc, false, { sheets }, 'svg'))
  assert.throws(
    () => engine.drawingPlot(doc, false, { sheets: [sheets[0], { ...sheets[1], scale: 99 }] }, 'pdf'),
    /fit/,
  )
  assert.throws(() => engine.drawingPlot(doc, true, { sheets }, 'pdf'))
})

test('a 40 mm projected edge spans 20 mm in PDF and SVG, and the raster requests six samples per millimeter', () => {
  const args = { sheets: [sheet] }
  const svg = text(engine.drawingPlot(part, false, args, 'svg'))
  assert(svg.includes('Frame &amp; &lt;Guide&gt;'))
  assert(svg.includes('rotate(-90)'))
  const lines = [
    ...svg.matchAll(/data-layer="TOP_VISIBLE" x1="([^"]+)" y1="([^"]+)" x2="([^"]+)" y2="([^"]+)"/g),
  ]
  assert.equal(lines.filter((m) => Math.abs(+m[1] - +m[3]) === 20 && +m[2] === +m[4]).length, 2)
  const pdf = text(engine.drawingPlot(part, false, args, 'pdf'))
  const segments = [...pdf.matchAll(/^([\d.]+) ([\d.]+) m ([\d.]+) ([\d.]+) l S$/gm)]
  assert(segments.filter((m) => Math.abs(+m[1] - +m[3]) === 20 && +m[2] === +m[4]).length >= 4)
  const raster = engine.drawingPlot(part, false, args, 'png')
  const view = new DataView(raster.buffer, raster.byteOffset)
  assert.equal(view.getUint32(0, true), 1782)
  assert.equal(view.getUint32(4, true), 1260)
  assert.equal(text(raster.subarray(8)), svg)
  assert.throws(() => engine.plotPng(2, 1, new Uint8Array(4)))
})

test('flat and auxiliary plot requests respect workspace, scale and geometry', () => {
  for (const [id, scale] of [
    [297, 1],
    [362, 0.5],
  ]) {
    const doc = demo(id)
    const svg = text(
      engine.drawingPlot(
        doc,
        false,
        { sheets: [{ ...sheet, scale, dimensions: false }], layout: 'flat' },
        'svg',
      ),
    )
    assert.match(svg, /data-layer="BEND_TABLE"/)
    assert.match(svg, /data-layer="CUT"/)
    assert.match(svg, /data-layer="BEND_(UP|DOWN)"/)
  }
  assert.throws(
    () =>
      engine.drawingPlot(part, false, { sheets: [{ ...sheet, dimensions: false }], layout: 'flat' }, 'svg'),
    /flat pattern/i,
  )
  const job = { layout: 'auxiliary', sheets: [sheet], normal: { x: 3, y: -4, z: 0 }, roll: 90 }
  assert.match(text(engine.drawingPlot(part, false, job, 'svg')), /rotate\(-90\).*?>46\.4<\/text>/)
  assert.throws(
    () => engine.drawingPlot(part, false, { ...job, normal: { x: 0, y: 0, z: 0 } }, 'pdf'),
    /normal/,
  )
})

test('scaled saved sheets retain holes, leaders, callouts, detail and section voids', () => {
  for (const [id, items] of [
    [341, ['Ø', '±']],
    [372, ['DETAIL_OUTLINE', 'VIEW_LABELS']],
    [382, ['HOLE_TABLE', 'HOLE_LEADERS', 'H01']],
    [333, ['SECTION_HATCH', 'SECTION_OUTLINE', 'SECTION_REFERENCE']],
  ] as const) {
    const doc = demo(id)
    const content = doc
      .drawing_sheets!.map((s) => text(engine.drawingPlot(doc, s.assembly, { sheets: [s] }, 'svg')))
      .join('')
    for (const item of items) assert(content.includes(item), item)
  }
})

// The independent coordinate systems are DXF millimeters from bottom left
// and SVG paper units from top left. Check the actual entities in both files.
test('development, bend table and drawing agree on each opening and signed bend', () => {
  const allowance = ((3 + 0.4 * 2) * Math.PI) / 2
  const width = 18 + 60 + 25 + 2 * allowance
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, String(a) + ' vs ' + b)
  for (const [id, scale] of [
    [297, 1],
    [362, 0.5],
  ]) {
    const doc = demo(id)
    const svg = text(
      engine.drawingPlot(
        doc,
        false,
        { sheets: [{ ...sheet, scale, dimensions: false }], layout: 'flat' },
        'svg',
      ),
    )
    const dxf = text(engine.developedDxf(doc.features))
    const entities = dxf.split(/^0\r?\n(?=LINE|LWPOLYLINE|CIRCLE|ENDSEC)/m).filter((s) => /^(LINE|LWPOLYLINE|CIRCLE)\r?\n/.test(s))
    const lines = [
      ...svg.matchAll(
        /<line data-layer="(CUT|BEND_UP|BEND_DOWN)" x1="([^"]+)" y1="([^"]+)" x2="([^"]+)" y2="([^"]+)"/g,
      ),
    ]
    const circles = [...svg.matchAll(/<circle data-layer="CUT" cx="([^"]+)" cy="([^"]+)" r="([^"]+)"/g)]
    const cuts = lines.filter((l) => l[1] === 'CUT')
    const x0 = Math.min(...cuts.map((l) => +l[2]))
    const y0 = Math.max(...cuts.map((l) => +l[3]))
    near((Math.max(...cuts.map((l) => +l[2])) - x0) / scale, width)
    near((y0 - Math.min(...cuts.map((l) => +l[3]))) / scale, 100)
    const bends = lines.filter((l) => l[1] !== 'CUT')
    assert.deepEqual(
      bends.map((l) => l[1]),
      [id === 297 ? 'BEND_DOWN' : 'BEND_UP', 'BEND_UP'],
    )
    near((+bends[0][2] - x0) / scale, 18 + allowance / 2)
    near((+bends[1][2] - x0) / scale, width - 25 - allowance / 2)
    assert.equal(svg.split('>' + allowance.toFixed(5) + '</text>').length - 1, 2)
    const points = cuts.flatMap((l) => [
      [+l[2], +l[3]],
      [+l[4], +l[5]],
    ])
    assert.equal(circles.length, id === 297 ? 1 : 2)
    assert.equal(entities.length, id === 297 ? 6 : 8)
    for (const entity of entities) {
      const pairs = entity.trim().split(/\r?\n/).slice(1)
      const tags = (n: number) =>
        pairs.flatMap((tag, i) => (i % 2 === 0 && Number(tag) === n ? [pairs[i + 1]] : []))
      const xs = tags(10).map((v) => x0 + Number(v) * scale)
      const ys = tags(20).map((v) => y0 - Number(v) * scale)
      if (entity.startsWith('LINE')) {
        const bend = bends.find((b) => Math.abs(+b[2] - xs[0]) < 1e-6)
        assert.ok(bend)
        assert.equal(bend[1], tags(8)[0])
        near(+bend[3], ys[0])
        near(+bend[5], y0 - Number(tags(21)[0]) * scale)
      } else if (entity.startsWith('CIRCLE')) {
        const circle = circles.find((c) => Math.hypot(+c[1] - xs[0], +c[2] - ys[0]) < 1e-6)
        assert.ok(circle)
        near(+circle[3], Number(tags(40)[0]) * scale)
      } else {
        assert.equal(xs.length, 4)
        for (const [i, x] of xs.entries())
          assert.ok(points.some(([a, b]) => Math.hypot(a - x, b - ys[i]) < 1e-6))
      }
    }
  }
})

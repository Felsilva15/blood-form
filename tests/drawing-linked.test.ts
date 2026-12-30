import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { readProject, type Project, type DrawingSheet } from '../src/project.ts'
import { sectionEntities } from './section-dxf.ts'

const wasm = await readFile(new URL('../src/bloodform.wasm', import.meta.url))
const cad = await startEngine(wasm)
const gallery = await galleryKernel(wasm)
const text = (data: Uint8Array) => new TextDecoder().decode(data)
const sample = (id: number) => readProject(text(gallery.read(id, 3)))
function drawing(project: Project, s: DrawingSheet) {
  const dxf = text(
    cad.drawingDxf(
      project.features,
      s.scale,
      s.hidden,
      s.dimensions,
      undefined,
      undefined,
      s.section,
      s,
      s.annotation,
      s.detail,
      s.views,
      s.hole_table,
    ),
  )
  const svg = text(cad.drawingPlot(project, false, { sheets: [s] }, 'svg'))
  const height = Number(svg.match(/height="([\d.]+)mm"/)![1])
  // Check the physical page coordinates. The title strip ends 26 mm
  // above the bottom edge. All drawing anchors need 5 mm more clearance.
  for (const line of svg.split('\n')) {
    if (!line.includes('data-layer') || line.includes('data-layer="FRAME"')) continue
    for (const point of line.matchAll(/(?:[c]?y[12]?="|translate\([-\d.]+ |,)([-\d.]+)/g)) {
      if (line.startsWith('<text') && !point[0].startsWith('translate')) continue
      assert.ok(height - Number(point[1]) >= 31 - 1e-7, line)
    }
  }
  return { dxf, svg, ...sectionEntities(dxf) }
}
function close(a: number, b: number) {
  assert.ok(Math.abs(a - b) < 1e-6, a + ' versus ' + b)
}
test('edited pivot bore and return arc regenerate the linked model values at two page scales', () => {
  const arm = sample(340)
  assert.equal(arm.name, 'Pivot arm callouts')
  arm.features[1].width = 7
  arm.features[0].length = 20
  for (const [i, nominal, drawingLabel, plotLabel] of [
    [0, 7, '%%c7 +0.02/-0', 'Ø7 +0.02/-0'],
    [1, 10, 'R10 %%p0.05', 'R10 ±0.05'],
  ] as const) {
    const s = arm.drawing_sheets![i]
    const { dxf, svg, kind } = drawing(arm, s)
    const dim = kind('DIMENSION')[0]
    const n = (tag: number) => Number(dim.get(tag)![0])
    close(Math.hypot(n(10) - n(15), n(20) - n(25)), nominal * s.scale)
    assert.ok(dxf.includes('\n1\n' + drawingLabel + '\n'))
    assert.ok(svg.includes('>' + plotLabel + '</text>'))
    assert.match(svg, /data-layer="FRONT_HIDDEN"[^>]*stroke-dasharray=/)
  }
})

test('changed bridge spacing updates both datum systems, hidden wall offsets and the station witness', () => {
  const bridge = sample(381)
  assert.equal(bridge.name, 'Bridge drill schedule')
  Object.assign(bridge.features[1], { dx: 86, dy: 36, width: 7 })
  const [drill, center, mount] = bridge.drawing_sheets!
  const rows = (s: DrawingSheet) =>
    drawing(bridge, s)
      .layer('HOLE_TABLE')
      .filter((e) => e.get(0)?.[0] === 'TEXT')
      .map((e) => e.get(1)![0])
      .slice(7)
  const mm = rows(drill)
  const inches = rows(center)
  for (const [i, [x, y]] of [
    [-43, -18],
    [43, -18],
    [-43, 18],
    [43, 18],
  ].entries()) {
    const k = [0, 1, 4, 5][i] * 6
    assert.deepEqual(mm.slice(k + 1, k + 5), [String(56 + x), String(32 + y), '7', 'THRU'])
    for (const [j, value] of [x, y, 7].entries()) close(Number(inches[(i + 1) * 6 + 1 + j]), value / 25.4)
  }
  assert.equal(mm[17], 'CB 15 x 4')
  assert.equal(mm[23], 'CS 12 x 82 DEG')
  const { kind, layer, svg } = drawing(bridge, mount)
  const dim = kind('DIMENSION')[0]
  const n = (tag: number) => Number(dim.get(tag)![0])
  close((n(10) + n(15)) / 2, 56 + 43)
  close((n(20) + n(25)) / 2, 14 + 20 + 32 + 18)
  assert.ok(svg.includes('>Ø7 +0.03/-0.01</text>'))
  const through = layer('FRONT_HIDDEN').filter(
    (e) => Math.abs(Number(e.get(21)![0]) - Number(e.get(20)![0])) === 14,
  )
  assert.equal(through.length, 4)
  const xs = through.map((e) => Number(e.get(10)![0])).sort((a, b) => a - b)
  for (const [i, x] of [9.5, 16.5, 95.5, 102.5].entries()) close(xs[i], x)
  const shifted = cad.arrangeDrawing(bridge, false, { ...mount, scale: 0.75 })
  const top = shifted.views!.find((v) => v.view === 'Top')!
  const linked = drawing(bridge, shifted).kind('DIMENSION')[0]
  const m = (tag: number) => Number(linked.get(tag)![0])
  close((m(10) + m(15)) / 2, top.x! + 99 * 0.75)
  close((m(20) + m(25)) / 2, top.y! + (32 + 18) * 0.75)
})

test('deeper blind register leaves both the mouth and pilot free of hatch strokes', () => {
  const bridge = sample(381)
  bridge.features[2].depth = 12
  const { kind, svg } = drawing(bridge, bridge.drawing_sheets![0])
  const loop = kind('LWPOLYLINE')[0]
  const xs = loop.get(10)!.map(Number)
  const ys = loop.get(20)!.map(Number)
  const area =
    xs.reduce((sum, x, i) => sum + x * ys[(i + 1) % xs.length] - ys[i] * xs[(i + 1) % xs.length], 0) / 2
  close(Math.abs(area), 64 * 14 - 15 * 4 - 8 * (12 - 4))
  const center = Math.min(...xs) + 32,
    top = Math.max(...ys)
  const hatch = [
    ...svg.matchAll(/data-layer="SECTION_HATCH" x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)"/g),
  ]
  assert.ok(hatch.length > 10)
  for (const [, a, b, c, d] of hatch) {
    // SVG Y points down. Each 45° section stroke obeys y=x+offset
    // on paper. Clip its X interval against each open rectangular void.
    const offset = 297 - Number(b) - Number(a)
    close(297 - Number(d) - Number(c), offset)
    for (const [radius, depth] of [
      [7.5, 4],
      [4, 12],
    ]) {
      const start = Math.max(Math.min(+a, +c), center - radius, top - depth - offset)
      const end = Math.min(Math.max(+a, +c), center + radius, top - offset)
      assert.ok(start + 1e-7 >= end, 'Hatch crosses a void')
    }
  }
})

test('a lost station or invalid pattern never silently redirects a callout', () => {
  const bridge = sample(381)
  const sheet = bridge.drawing_sheets![2]
  const a = sheet.annotation!
  bridge.features[1].nx = 1
  const reopened = readProject(JSON.stringify(bridge))
  assert.throws(() => drawing(reopened, reopened.drawing_sheets![2]), /visible circle/)
  for (const pattern of [
    null,
    { column: 0, row: 1, polar: false },
    { column: 2, row: 2, polar: true },
    { column: 1.5, row: 2, polar: false },
    { column: 4, row: 18, polar: false },
  ]) {
    assert.throws(() =>
      readProject(
        JSON.stringify({ ...bridge, drawing_sheets: [{ ...sheet, annotation: { ...a, pattern } }] }),
      ),
    )
  }
})

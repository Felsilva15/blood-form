import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { readProject, type DrawingSheet } from '../src/project.ts'
import { startQueries } from '../src/queries.ts'

const wasm = readFileSync(new URL('../src/bloodform.wasm', import.meta.url))
const gallery = await galleryKernel(wasm)
const cad = await startEngine(wasm)
const query = await startQueries(wasm)
const text = (data: Uint8Array) => new TextDecoder().decode(data)
const rail = () => readProject(text(gallery.read(450, 3)))
const allowance = 1.9 * Math.PI
const close = (x: number, y: number, tol = 1e-6) => assert.ok(Math.abs(x - y) < tol, x + ' vs ' + y)

test('hinge rail keeps two solid ligaments, constant thickness and one handle through STEP and STL', () => {
  const { features } = rail()
  const part = cad.build(features)!
  const straight = 80 * 80 - (12 - allowance) * 26
  close(part.volume, 2 * (straight + 4 * 64 * Math.sin(Math.PI / 128) * 54))
  assert.deepEqual([part.topology.shells, part.topology.voids, part.topology.euler], [1, 0, 0])
  const section = (r: number, y: number) => ({ x: 30 + r / Math.SQRT2, y, z: 5 - r / Math.SQRT2 })
  const samples = query.solidPoints(features, [
    section(4, 0),
    section(4, -20),
    section(4, 20),
    section(4, 38),
    section(2.9, 20),
    section(3.1, 20),
    section(4.9, 20),
    section(5.1, 20),
  ])
  assert.deepEqual(
    samples.map((s) => s.classification),
    ['outside', 'inside', 'inside', 'outside', 'outside', 'inside', 'inside', 'outside'],
  )
  for (const raw of [cad.importStep(cad.step(part)), cad.importStl(cad.stl(part))]) {
    const copy = cad.build(readProject(raw).features)!
    close(copy.volume, part.volume, 0.01)
    assert.deepEqual([copy.topology.shells, copy.topology.euler], [1, 0])
  }
  const net = cad.sheetStock(features, 4)
  close(net.folded_volume, 2 * (straight + 2 * Math.PI * 54))
  close(net.blank_volume, 2 * ((80 + allowance) * 80 - 312))
  close(net.blank_surface_area, cad.build(features.slice(0, 4))!.area)
  close(
    net.folded_area,
    2 * (80 + 2 * Math.PI) * 82 +
      320 -
      2 * 26 * (12 - allowance + 2 * Math.PI) +
      4 * (26 + 12 - allowance + 2 * Math.PI),
  )
  assert.equal(net.opening_area, 312)
  assert.equal(net.opening_count, 3)
})

test('one continuous notched perimeter and one window match the split bend lines, CSV and print after edits', () => {
  const doc = rail()
  const rows = doc.features
  const s: DrawingSheet = {
    name: 'Rail',
    revision: 'R',
    paper: 'A4',
    scale: 0.5,
    assembly: false,
    dimensions: false,
    hidden: false,
  }
  for (const length of [14, 22]) {
    rows[3].length = length
    rows[4].hidden = false
    const net = cad.sheetStock(rows, 4)
    const x = 60 + allowance / 2
    const run = 80 - 12 - length
    close(net.bends[0].flat_center, x)
    close(net.bends[0].run_length!, run)
    const [header, data] = text(cad.bendCsv(rows, 4))
      .trim()
      .split('\r\n')
      .map((r) => r.split(','))
    close(Number(data[header.indexOf('Net bend length mm')]), run)
    close(Number(data[header.indexOf('Allowance mm')]), allowance)
    const file = text(cad.developedDxf(rows))
    const loops = file
      .split('0\nLWPOLYLINE\n')
      .slice(1)
      .map((row) =>
        [...row.split('\n0\n')[0].matchAll(/\n10\n([^\n]+)\n20\n([^\n]+)/g)].map(([, a, b]) => [+a, +b]),
      )
    assert.deepEqual(
      loops.map((p) => p.length),
      [12, 4],
    )
    const area = (path: number[][]) =>
      path.reduce(
        (sum, [u, v], i) => sum + u * path[(i + 1) % path.length][1] - v * path[(i + 1) % path.length][0],
        0,
      ) / 2
    close(area(loops[0]) + area(loops[1]), net.blank_area)
    const spans = [
      ...file.matchAll(
        /8\nBEND_UP\n100\nAcDbLine\n10\n([^\n]+)\n20\n([^\n]+)\n30\n0\n11\n([^\n]+)\n21\n([^\n]+)/g,
      ),
    ]
    assert.deepEqual(
      spans.map(([, x1, y1, x2, y2]) => [+x1, +y1, +x2, +y2]),
      [
        [x, 6, x, 40 - length / 2],
        [x, 40 + length / 2, x, 74],
      ],
    )
    const plot = text(cad.drawingPlot(doc, false, { sheets: [s], layout: 'flat' }, 'svg'))
    assert.ok(plot.includes('>Right ' + run + '</text>'))
    const marks = [
      ...plot.matchAll(/data-layer="BEND_UP" x1="([^"]+)" y1="([^"]+)" x2="([^"]+)" y2="([^"]+)"/g),
    ]
    assert.equal(marks.length, 2)
    for (const [, a, b, c, d] of marks) {
      close(+a, +c)
      close(+b - +d, run * 0.25)
    }
    rows[4].hidden = true
    close(cad.build(rows)!.volume, net.blank_volume)
    assert.equal(text(cad.developedDxf(rows)), file)
    assert.equal(text(cad.drawingPlot(doc, false, { sheets: [s], layout: 'flat' }, 'svg')), plot)
  }
})

test('a negative left bend, uncovered right bend and invalid cuts retain independent outcomes', () => {
  const doc = rail()
  const rows = doc.features
  Object.assign(rows[0], { second: 19, draft: -90 })
  rows[2].x = rows[3].x = -33
  assert.deepEqual(
    cad.sheetStock(rows, 4).bends.map((b) => b.run_length),
    [54, 80],
  )
  const dxf = text(cad.developedDxf(rows))
  assert.equal(dxf.split('8\nBEND_DOWN\n').length, 3)
  assert.equal(dxf.split('8\nBEND_UP\n').length, 2)
  for (const changes of [{ width: 5 }, { shape: 1 }, { angle: 12 }, { x: -16 }]) {
    const invalid = structuredClone(doc)
    Object.assign(invalid.features[3], changes)
    assert.throws(() => cad.build(invalid.features), /complete bend/)
    assert.throws(() => cad.developedDxf(invalid.features))
    assert.throws(() => cad.sheetStock(invalid.features, 4))
  }
  rows[4].open_face = 0
  assert.throws(() => cad.build(rows), /straight wall/)
})

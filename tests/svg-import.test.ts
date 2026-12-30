import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { feature, readProject, type Feature } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const read = (svg: string | Uint8Array) =>
  readProject(cad.importSvg(typeof svg === 'string' ? Buffer.from(svg) : svg)).features
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes)
const near = (x: number, y: number, eps = 1e-7) => assert.ok(Math.abs(x - y) < eps, x + ' differs from ' + y)
const body = (rows: Feature[]) => cad.build([...rows, feature({ profile: rows.length, depth: 4 })])!
const mixed =
  '<svg width="26mm" height="15mm" viewBox="-2 0 26 15"><path d="M0 0h24v12c-8 4-16 4-24 0A10 10 0 0 1 0 0Z"/></svg>'

test('editable mixed cubic and closing arc survive SVG exchange, rebuild and STEP output', () => {
  const original = read(mixed)
  assert.deepEqual(
    original.map((f) => [f.name, f.reference, f.sketch_op, f.guide_edge]),
    [
      ['Profile chords', 0, 0, 0],
      ['Spline 1', 1, 6, 3],
      ['Imported sketch', 2, 5, 4],
    ],
  )
  const restored = structuredClone(original)
  for (const h of [0.15, 1, 2, 3, 4, 5.99, 6]) {
    restored[2].arc_height = h
    const contour = cad.resolveSketches(restored)[2]
    const bytes = cad.svg(contour)
    assert.match(text(bytes), / C .* A .* Z/)
    const reopened = read(bytes)
    near(reopened[2].arc_height, h)
    near(reopened[1].spline_start, 4)
    near(reopened[1].spline_end, 4)
    const a = body(restored),
      b = body(reopened)
    near(a.volume, b.volume, 1e-6)
    for (let j = 0; j < 3; j++) near(a.centroid[j], b.centroid[j])
    assert.equal(b.topology.euler, 2)
    assert.match(text(cad.step(b)), /CLOSED_SHELL/)
    assert.match(text(cad.dxf(cad.resolveSketches(reopened)[2])), /SPLINE/)
  }
  const angle = 4 * Math.atan(1 / 3)
  const area = 288 + 48 * (1 - 1 / 48 ** 2) + 50 * (28 * Math.sin(angle / 28) - 0.96)
  near(body(original).volume, 4 * area)
})

test('rotated synthetic profiles keep real geometry including negative centers and tiny dimensions', () => {
  for (const angle of [-179, -30, 0, 37, 90, 179]) {
    for (const shape of [0, 1, 2, 3, 5]) {
      const f = feature({
        shape,
        sketch: true,
        x: -32,
        y: 4,
        width: 26,
        length: 10,
        angle,
        radius: shape === 0 ? 2 : 0,
        sides: 7,
      })
      const copy = read(cad.svg(f))
      const a = body([f]),
        b = body(copy)
      near(a.volume, b.volume, 1e-6)
      for (let i = 0; i < 3; i++) near(a.centroid[i], b.centroid[i])
    }
  }
  const round = read('<svg><circle r="1mm" cx="-1in" cy="12pt"/></svg>')[0]
  near(round.width, 2)
  near(round.x, -25.4)
  near(round.y, -25.4 / 6)
  const scaled = read(
    '<svg width="3cm" height="1in" viewBox="-5 -2 10 10" preserveAspectRatio="none"><circle r="1" cx="2" cy="4"/></svg>',
  )[0]
  assert.equal(scaled.shape, 5)
  near(scaled.width, 6)
  near(scaled.length, 5.08)
  near(scaled.x, 6)
  near(scaled.y, -10.16)
})

test('SVG user axes, nested transformations, compact path numbers and open guides', () => {
  const start =
    '\ufeff<?xml version="1.0" encoding="utf-8"?>\r\n<!-- Sample --><svg width="96px" height="6pc" viewBox="0 0 25.4 25.4">'
  const path = (d: string) =>
    read(start + '<g transform="matrix(1 0 0 -1 0 10)"><path d="' + d + '"></path></g></svg>')
  const rows = path('m1e1 0 5-3 0 -4 h-8 v2')
  assert.equal(rows[0].datum, 39)
  const coords = rows[0].rail
  near(coords[4].x, 7)
  near(coords[4].y, -15)
  const arc = path('M0 0a10 10 0 1116 0')[0]
  assert.equal(arc.datum, 40)
  near(arc.rail[1].x, 8)
  near(arc.rail[1].y, -26)
  const q = path('M0 0q6 12 12 0')[0]
  assert.equal(q.datum, 41)
  near(q.rail[1].x, 4)
  near(q.rail[1].y, -2)
  const profile = read(start + '<polygon points="0,0 10,0 10,2 6,2 6,5 0,5"/></svg>')
  near(body(profile).volume, 152)
  const shear = read(start + '<rect x="1" width="6" height="10" transform="matrix(1 0 1 1 1 0)"/></svg>')
  assert.equal(shear[0].shape, 4)
  near(body(shear).volume, 240)
  const line = read(start + '<line x1=".25" x2="1.75" y2="3.0"/></svg>')
  assert.equal(line[0].datum, 39)
  near(line[0].rail[1].x, 1.75)
  near(line[0].rail[1].y, -3)
})

test('the SVG reader rejects unsupported files before returning any partial geometry', () => {
  const wrap = (inner: string) => '<svg>' + inner + '</svg>'
  for (const file of [
    Buffer.from([0xff, 0x00, 0x80]),
    Buffer.alloc(1_000_001),
    mixed.slice(0, -1),
    mixed.replace('width=', 'onload="go()" width='),
    '<!DOCTYPE svg [<!ENTITY x SYSTEM "file:///test">]>' + mixed,
    wrap('<svg><circle r="6"/></svg>'),
    wrap('<use href="#circle"/>'),
    wrap('<style>circle{display:none}</style><circle r="6"/>'),
    wrap('<g>'.repeat(16) + '<circle r="6"/>' + '</g>'.repeat(16)),
    wrap('<polyline points="' + Array.from({ length: 65 }, (_, i) => i + ',' + (i % 2)).join(' ') + '"/>'),
    wrap('<path d="M0 0 C10 0 0 0 3 0"/>'),
    wrap('<path d="M0 0 C4 5 8 3 12 0 L12 20 L0 20 Z"/>').replace('C4', 'C3'),
    wrap('<line x2="1.0e-999"/>'),
    wrap('<line transform="scale(1e-50)" x2="8"/>'),
    wrap('<ellipse transform="matrix(1 0 0.5 1 0 0)" rx="10" ry="4"/>'),
    wrap('<circle r="-2"/>'),
    wrap('<rect width="12mm" height="5mm" rx="2" ry="3"/>'),
    cad.svg(feature({ shape: 1, width: 10, nx: 2, dx: 20 })),
  ])
    assert.throws(() => read(file), /SVG/)
  const bytes = Buffer.from(mixed)
  for (let i = 0; i < bytes.length; i++) assert.throws(() => read(bytes.subarray(0, i)), /SVG/)
  assert.equal(read(mixed).length, 3)
})

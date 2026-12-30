import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { feature, type Feature } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const text = (data: Uint8Array) => new TextDecoder().decode(data)
const svg = (f: Feature) => text(cad.svg(f))
const near = (x: number, y: number) => assert(Math.abs(x - y) < 1e-8, x + ' differs from ' + y)
function bounds(file: string, x: number, y: number, width: number, height: number) {
  assert.match(file, /<svg xmlns="http:\/\/www.w3.org\/2000\/svg"/)
  assert.match(file, /<g [^>]*transform="scale\(1,-1\)"/)
  assert.match(file, /<\/svg>\s*$/)
  assert.doesNotMatch(file, /NaN|Inf|script|<!ENTITY/)
  const values = file
    .match(/viewBox="([^"]+)"/)![1]
    .split(' ')
    .map(Number)
  assert.equal(values.length, 4)
  for (const [i, target] of [x, y, width, height].entries()) near(values[i], target)
  near(Number(file.match(/width="([^"]+)mm"/)![1]), width)
  near(Number(file.match(/height="([^"]+)mm"/)![1]), height)
}
const seed = feature({
  shape: 4,
  sketch: true,
  width: 20,
  length: 10,
  path: [
    { x: 0, y: 0 },
    { x: 20, y: 0 },
    { x: 20, y: 10 },
    { x: 0, y: 10 },
  ],
})
const arc = feature({ shape: 4, sketch: true, sketch_op: 5, reference: 1, guide_edge: 1, arc_height: -10 })
const spline = feature({
  shape: 4,
  sketch: true,
  sketch_op: 6,
  reference: 1,
  guide_edge: 1,
  spline_start: -8,
  spline_end: -4,
})
const numbers = (s: string) => s.trim().split(/\s+/).map(Number)

test('SVG uses millimeters and Y-up coordinates at negative offsets, without embedding user text', () => {
  const f = feature({
    shape: 8,
    width: 25.4,
    length: 4,
    x: -45,
    y: -10,
    inch: true,
    name: '"><script>alert(1)</script>',
  })
  const file = svg(f)
  bounds(file, -57.7, -2.7, 25.4, 25.4)
  assert.equal(file.match(/<circle /g)?.length, 2)
  assert.match(file, /cx="-45(?:\.0)?" cy="-10(?:\.0)?" r="12.7"/)
  assert.match(file, /r="2(?:\.0)?"/)
  assert.equal(svg(f), file)
})

test('rotated ellipses, slots and rounded corners keep exact supports and axis-aligned bounds', () => {
  const oval = svg(feature({ shape: 5, width: 8, length: 20, x: 3, y: -7, angle: 30 }))
  const a = Math.sqrt(37),
    b = Math.sqrt(79)
  bounds(oval, 3 - a, 7 - b, 2 * a, 2 * b)
  assert.match(oval, /<ellipse [^>]*rx="4(?:\.0)?" ry="10(?:\.0)?"[^>]*rotate\(/)
  const slot = svg(feature({ shape: 2, width: 20, length: 6, x: -4, y: 7, angle: 90 }))
  bounds(slot, -7, -17, 6, 20)
  assert.match(slot, /<rect [^>]*rx="3(?:\.0)?" ry="3(?:\.0)?"/)
  const rounded = svg(feature({ width: 8, length: 18, radius: 4, angle: 45 }))
  const side = 8 + 5 * Math.SQRT2
  bounds(rounded, -side / 2, -side / 2, side, side)
  assert.match(rounded, /rx="4(?:\.0)?" ry="4(?:\.0)?"/)
  assert.match(svg(feature({ shape: 2, width: 6, length: 6 })), /<circle /)
})

test('straight contours close once, follow equal dimensions and preserve constraint-driven spans', () => {
  const poly = svg(feature({ shape: 3, width: 12, sides: 4, angle: 45 }))
  const size = 6 * Math.SQRT2
  bounds(poly, -size / 2, -size / 2, size, size)
  assert.equal(poly.match(/ L /g)?.length, 3)
  assert.match(poly, / Z"/)
  const constrained = { ...seed, width: 9, length: 8, constraints: [{ kind: 1, a: 0, b: 1 }] }
  bounds(svg(constrained), -10, -5, 20, 10)
  bounds(svg(feature({ sketch: true, width: 9, length: 6, equal: true })), -4.5, -4.5, 9, 9)
})

test('a semicircle, a reversed closing arc and a tangent corner are exact SVG arcs', () => {
  const round = svg(cad.resolveSketches([seed, arc])[1])
  bounds(round, -10, -5, 20, 20)
  assert.match(round, / A 10(?:\.0)? 10(?:\.0)? 0 0 1 10(?:\.0)? -5(?:\.0)? /)
  const end = cad.resolveSketches([
    { ...seed, x: 4, y: 8, angle: 90 },
    { ...arc, guide_edge: 4, arc_height: 2 },
  ])[1]
  const file = svg(end)
  bounds(file, -1, -18, 10, 20)
  const edge = numbers(file.match(/ A ([^Z]+) Z/)![1])
  near(edge[0], 7.25)
  near(edge[1], 7.25)
  assert.deepEqual(edge.slice(2, 5), [0, 0, 0])
  const corner = feature({ sketch: true, shape: 4, sketch_op: 9, reference: 1, guide_edge: 4, radius: 2 })
  const fillet = svg(cad.resolveSketches([seed, corner])[1])
  bounds(fillet, -10, -5, 20, 10)
  near(numbers(fillet.match(/ A ([^LZ]+) /)![1])[0], 2)
})

test('an asymmetric cubic uses its exact controls and derivative extrema, including a closing edge', () => {
  const f = cad.resolveSketches([{ ...seed, width: 24 }, spline])[1]
  const file = svg(f)
  bounds(file, -12, -5, 24, 10 + 8 / Math.sqrt(3))
  const c = numbers(file.match(/ C ([^LZ]+) /)![1])
  assert.equal(c.length, 6)
  ;[-4, -13, 4, -9, 12, -5].forEach((x, i) => near(c[i], x))
  const end = svg(
    cad.resolveSketches([seed, { ...spline, guide_edge: 4, spline_start: -4, spline_end: 4 }])[1],
  )
  assert.match(end, / C [^LZ]+ Z"/)
  assert.equal(end.match(/ L /g)?.length, 3)
})

test('grid, polar and tangent-following paths export each placement exactly once', () => {
  const grid = svg(feature({ shape: 1, width: 6, x: -5, y: 8, nx: 3, ny: 2, dx: 12, dy: 10 }))
  bounds(grid, -20, -16, 30, 16)
  assert.equal(grid.match(/<circle /g)?.length, 6)
  const source = feature({ sketch: true, width: 7, length: 3 })
  const repeated = feature({ sketch: true, sketch_op: 4, reference: 1, polar: true, nx: 4, dx: 13 })
  const radial = svg(cad.resolveSketches([source, repeated])[1])
  bounds(radial, -16.5, -16.5, 33, 33)
  assert.equal(radial.match(/<rect /g)?.length, 4)
  const guide = feature({ sketch: true, shape: 1, width: 32 })
  const slot = feature({ shape: 2, width: 12, length: 4, nx: 4, pattern_guide: 1, pattern_follow: true })
  const path = text(cad.patternSvg([guide, slot]))
  bounds(path, -18, -18, 36, 36)
  assert.equal(path.match(/<rect /g)?.length, 4)
  assert.throws(() => cad.svg(slot))
  assert.throws(() => cad.patternSvg([guide]))
})

test('path placement of a linked curved profile retains the original arc and cubic spans', () => {
  const guide = feature({ sketch: true, shape: 1, width: 90 })
  const tool = feature({ profile: 2, nx: 3, pattern_guide: 3, pattern_follow: true })
  for (const [profile, token] of [
    [arc, / A /g],
    [spline, / C /g],
  ] as const) {
    const file = text(cad.patternSvg([seed, profile, guide, tool]))
    assert.equal(file.match(token)?.length, 3)
    assert.equal(file.match(/<path /g)?.length, 3)
  }
})

test('malformed annotations, zero dimensions, self-intersection and unsupported solids fail closed', () => {
  const a = cad.resolveSketches([seed, arc])[1]
  const c = cad.resolveSketches([seed, spline])[1]
  for (const f of [
    { ...a, arc_spans: 62 },
    { ...a, arc_rise: 9 },
    { ...a, spline_edge: 1 },
    { ...c, spline_spans: 4 },
    { ...c, spline_a: -10 },
    arc,
    { ...seed, width: 0 },
    { ...seed, width: Number.NaN },
    { ...seed, path: [seed.path[0], seed.path[2], seed.path[1], seed.path[3]] },
    feature({ shape: 6 }),
    feature({ datum: 1 }),
    feature({ profile: 1 }),
    feature({ nx: 65 }),
  ])
    assert.throws(() => cad.svg(f))
  bounds(svg(seed), -10, -5, 20, 10)
})

test('opposite curved ends retain both exact arcs, including rotated cardinal extrema', () => {
  const end = { ...arc, reference: 2, guide_edge: 3 }
  const rows = [{ ...seed, x: -3, y: -6, angle: 30 }, arc, end]
  const profile = cad.resolveSketches(rows)[2]
  const file = svg(profile)
  const x = 10 + 5 * Math.sin(Math.PI / 6)
  const y = 10 + 5 * Math.cos(Math.PI / 6)
  bounds(file, -3 - x, 6 - y, 2 * x, 2 * y)
  assert.equal(file.match(/ A /g)?.length, 2)
  assert.equal(file.match(/ L /g)?.length, 1)
  const mixed = { ...profile, arc_edge: 1 }
  assert.throws(() => cad.svg(mixed))
  const tool = feature({ profile: 3, nx: 3, pattern_guide: 4, pattern_follow: true })
  const guide = feature({ sketch: true, shape: 1, width: 120 })
  assert.equal(text(cad.patternSvg([...rows, guide, tool])).match(/ A /g)?.length, 6)
})

test('linked pattern stations preserve equal sides and extrusion-owned grid or polar repeats', () => {
  const square = feature({ sketch: true, width: 9, length: 6, equal: true })
  const guide = feature({ sketch: true, shape: 1, width: 48 })
  const tool = feature({ profile: 1, nx: 4, pattern_guide: 2 })
  const file = text(cad.patternSvg([square, guide, tool]))
  bounds(file, -28.5, -28.5, 57, 57)
  assert.equal(file.match(/<rect /g)?.length, 4)
  const grid = feature({ profile: 1, nx: 2, ny: 3, dx: 24, dy: 12 })
  const gridFile = text(cad.patternSvg([square, grid]))
  bounds(gridFile, -16.5, -16.5, 33, 33)
  assert.equal(gridFile.match(/<rect /g)?.length, 6)
  const radial = feature({ profile: 2, polar: true, nx: 4, dx: 36 })
  const radialFile = text(cad.patternSvg([seed, arc, radial]))
  // The arc extends 10 mm below the original outline. The solved center moves to y = -5.
  bounds(radialFile, -46, -41, 92, 92)
  assert.equal(radialFile.match(/ A /g)?.length, 4)
  const param = { ...square, parameters: 'let side = 8\nwidth = side\nx = -side / 2' }
  const paramTool = { ...grid, parameters: 'depth = side / 2' }
  bounds(text(cad.patternSvg([param, paramTool])), -20, -16, 32, 32)
  assert.throws(() => cad.patternSvg([square, guide, tool, grid, square]))
  assert.throws(() => cad.patternSvg([seed, arc, { ...radial, hidden: true }]))
})

test('DXF and SVG share exact arc chains and cubic controls at every path and grid station', () => {
  const end = { ...arc, reference: 2, guide_edge: 3 }
  const guide = feature({ sketch: true, shape: 1, width: 120 })
  const rows = [seed, arc, end, guide]
  const tool = feature({ profile: 3, pattern_guide: 4, nx: 3, pattern_follow: true })
  const file = text(cad.patternDxf([...rows, tool]))
  assert.equal(file.match(/\nLWPOLYLINE\n/g)?.length, 3)
  assert.equal(file.match(/\n90\n4\n70\n1\n/g)?.length, 3)
  assert.equal(file.match(/\n42\n1(?:\.0)?\n/g)?.length, 6)
  const grid = feature({ profile: 3, nx: 2, dx: 30 })
  const array = text(cad.patternDxf([...rows, grid]))
  assert.equal(array.match(/\n42\n1(?:\.0)?\n/g)?.length, 4)
  assert.equal(text(cad.patternSvg([...rows, grid])).match(/ A /g)?.length, 4)
  const starts = [...array.matchAll(/\n70\n1\n10\n([^\n]+)\n20\n([^\n]+)/g)]
  assert.equal(starts.length, 2)
  near(Number(starts[0][1]), -25)
  near(Number(starts[1][1]), 5)
  near(Number(starts[0][2]), -5)
  for (const [f, count] of [
    [{ ...tool, profile: 2, pattern_guide: 3 }, 3],
    [{ ...grid, profile: 2 }, 2],
  ] as const) {
    const sketch = [seed, spline, guide, f]
    const splines = text(cad.patternDxf(sketch))
    assert.equal(splines.match(/\nSPLINE\n/g)?.length, count)
    assert.equal(splines.match(/\n73\n13\n/g)?.length, count)
    assert.equal(text(cad.patternSvg(sketch)).match(/ C /g)?.length, count)
  }
  for (const invalid of [
    [...rows, { ...tool, hidden: true }],
    [...rows, tool, seed],
  ]) {
    assert.throws(() => cad.patternDxf(invalid))
    assert.throws(() => cad.patternSvg(invalid))
  }
})

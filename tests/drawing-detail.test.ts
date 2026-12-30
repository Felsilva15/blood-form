import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, type Feature, type DrawingDetail } from '../src/project.ts'
import { sectionEntities } from './section-dxf.ts'
const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const plate = feature({ width: 40, length: 20, depth: 12, x: -515, y: 36, z: 8 })
const windowCut = feature({ width: 12, length: 8, through: true, cut: true, x: -515, y: 36 })
const spec: DrawingDetail = { view: 'Top', u: 50, v: 0, diameter: 12, magnification: 3 }
const frame = { name: 'Edge', revision: 'A', paper: 'A4' }
const draw = (fs: Feature[], detail = spec, scale = 0.5, hidden = true) =>
  new TextDecoder().decode(
    cad.drawingDxf(fs, scale, hidden, false, undefined, undefined, undefined, undefined, undefined, detail),
  )
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-7, a + ' vs ' + b)
type Entity = Map<number, string[]>
const number = (entry: Entity, key: number) => Number(entry.get(key)?.[0])
const length = (line: Entity) =>
  Math.hypot(number(line, 11) - number(line, 10), number(line, 21) - number(line, 20))
const directions = ['Top', 'Front', 'Right'] as const
test('a clipped diameter follows the chosen parent projection, magnification and model edits', () => {
  for (const scale of [0.25, 0.5, 1, 2])
    for (const view of directions) {
      const file = draw([plate], { ...spec, view }, scale)
      const { kind, layer } = sectionEntities(file)
      assert.equal(kind('CIRCLE').length, 2)
      const src = layer('DETAIL_REFERENCE').find((e) => e.get(0)?.[0] === 'CIRCLE')!
      const [dest] = layer('DETAIL_OUTLINE')
      near(number(src, 10), view === 'Right' ? 20 + 50 * scale : 20 * scale)
      near(number(src, 20), view === 'Top' ? 20 + 12 * scale : 0)
      near(number(src, 40), 6 * scale)
      near(number(dest, 40), 18 * scale)
      assert(number(dest, 10) - number(dest, 40) >= 20 + 60 * scale + 19.99)
      const detail = layer('DETAIL_VISIBLE')
      assert.equal(detail.length, 1)
      near(length(detail[0]), 36 * scale)
      near(number(detail[0], 20), number(dest, 20))
      assert(file.includes('DETAIL B') && file.includes('SCALE ' + scale * 3 + 'x'))
    }
  const changed = sectionEntities(draw([{ ...plate, width: 80, depth: 6 }])).kind('CIRCLE')
  near(number(changed[0], 10), 20)
  near(number(changed[0], 20), 23)
})
test('front detail preserves split hidden strokes and excludes both tangency and whitespace', () => {
  const fs = [plate, windowCut]
  const center: DrawingDetail = { ...spec, view: 'Front', u: 50, v: 50, diameter: 16 }
  const front = sectionEntities(draw(fs, center))
  assert.equal(front.layer('DETAIL_HIDDEN').length, 2)
  assert.equal(front.layer('DETAIL_VISIBLE').length, 2)
  for (const l of [...front.layer('DETAIL_HIDDEN'), ...front.layer('DETAIL_VISIBLE')])
    near(length(l), 3 * Math.sqrt(28))
  const clean = draw(fs, center, 0.5, false)
  assert(!clean.includes('DETAIL_HIDDEN'))
  assert.equal(sectionEntities(clean).layer('DETAIL_VISIBLE').length, 2)
  assert.throws(() => draw([plate], { ...spec, v: 50, diameter: 20 }), /edge/)
  assert.throws(() => draw([plate], { ...spec, v: 50, diameter: 18 }), /edge/)
})
test('validated settings persist without storing projected geometry', () => {
  const sheet = { ...frame, assembly: false, hidden: true, dimensions: false, scale: 0.5, detail: spec }
  const read = (detail: unknown) =>
    readProject(JSON.stringify({ ...empty(), features: [plate], drawing_sheets: [{ ...sheet, detail }] }))
  assert.deepEqual(read(spec).drawing_sheets, [sheet])
  for (const change of [
    { view: 'Left' },
    { u: -0.1 },
    { v: 101 },
    { diameter: 0 },
    { diameter: 10001 },
    { magnification: 1 },
    { magnification: 101 },
    { u: NaN },
  ]) {
    assert.throws(() => read({ ...spec, ...change }))
    assert.throws(() => draw([plate], { ...spec, ...change } as DrawingDetail))
  }
})
test('the detail preserves short intervals and trims both crossing lines and curved outlines to a true circle', () => {
  const detail = { ...spec, u: 35, v: 70, diameter: 8 }
  const zoom = sectionEntities(draw([plate, windowCut], detail, 1))
  const r = number(zoom.layer('DETAIL_OUTLINE')[0], 40)
  const lines = zoom.layer('DETAIL_VISIBLE')
  assert.equal(lines.length, 2)
  for (const line of lines) near(length(line), r)
  const round = sectionEntities(
    draw([plate, { ...windowCut, shape: 1, width: 10 }], { ...spec, u: 62.5, v: 50, diameter: 6 }, 1.25),
  )
  const [out] = round.layer('DETAIL_OUTLINE')
  const x = number(out, 10),
    y = number(out, 20)
  let touches = 0
  const segments = round.layer('DETAIL_VISIBLE')
  assert(segments.length > 2)
  for (const line of segments) {
    assert(length(line) > 1e-8)
    for (const k of [10, 11]) {
      const gap = number(out, 40) - Math.hypot(number(line, k) - x, number(line, k + 10) - y)
      assert(gap >= -1e-7)
      if (Math.abs(gap) < 1e-7) touches++
    }
  }
  assert.equal(touches, 2)
})
test('assembly detail retains occlusion of a rear member and follows suppression', () => {
  const origin = { x: 0, y: 0, z: 0, angle: 0 }
  const panel = feature({ width: 40, length: 20, depth: 8 })
  const gauge = {
    name: 'Gauge',
    material: 'Steel' as const,
    features: [feature({ width: 8, length: 4, depth: 5 })],
  }
  const source = { ...spec, v: 50 }
  const run = (z: number, hidden = true, suppressed = false) =>
    sectionEntities(
      new TextDecoder().decode(
        cad.drawingDxf(
          [panel],
          1,
          hidden,
          false,
          [origin, { ...origin, z, component: 1, angle: 32, suppressed }],
          [gauge],
          undefined,
          frame,
          undefined,
          source,
        ),
      ),
    )
  const rear = run(-8)
  assert.equal(rear.layer('DETAIL_HIDDEN').length, 4)
  assert.equal(rear.layer('DETAIL_VISIBLE').length, 0)
  assert.throws(() => run(-8, false), /no drawing edges/)
  assert.throws(() => run(10, true, true), /no drawing edges/)
  const front = run(10)
  assert.equal(front.layer('DETAIL_VISIBLE').length, 4)
  assert.equal(front.layer('DETAIL_HIDDEN').length, 0)
  near(
    front.layer('DETAIL_VISIBLE').reduce((n, l) => n + length(l), 0),
    72,
  )
})
test('paper fit reserves the detail frame, caption and all earlier annotations', () => {
  const detail = { ...spec, v: 50, diameter: 20, magnification: 4 }
  const bore = { ...windowCut, shape: 1, width: 10 }
  const frame3 = { ...frame, paper: 'A3' }
  const ann = { axis: 3, from: 2, to: 0, upper: 0.05, lower: 0.05 }
  const section = { axis: 2, percent: 50 }
  const run = (d: DrawingDetail, paper: string) =>
    new TextDecoder().decode(
      cad.drawingDxf(
        [plate, bore],
        1,
        true,
        true,
        undefined,
        undefined,
        section,
        { ...frame3, paper },
        ann,
        d,
      ),
    )
  const good = run(detail, 'A3')
  const { kind, layer } = sectionEntities(good)
  assert.equal(kind('DIMENSION').length, 1)
  assert.equal(kind('HATCH').length, 1)
  assert.match(good, /DETAIL B   Top   SCALE 4x/)
  assert.match(good, /%%c10 %%p0.05/)
  assert.equal(layer('DETAIL_VISIBLE').length, 128)
  assert.throws(() => run({ ...detail, magnification: 10 }, 'A4'), /fit/)
  assert.throws(() => draw([plate], { ...spec, diameter: 40 }, 1), /overlap/)
  assert.throws(() => draw([plate], { ...spec, view: 'Right', u: 0, diameter: 40 }, 1), /overlap/)
  const original = cad.drawingDxf([plate], 1, true, true, undefined, undefined, section, frame3)
  assert.deepEqual(
    original,
    cad.drawingDxf([plate], 1, true, true, undefined, undefined, section, frame3, undefined, undefined),
  )
  assert(!new TextDecoder().decode(original).includes('DETAIL_'))
})
test('the B tag stays inside the view gutter when an edge detail reaches fourteen millimeters into it', () => {
  for (const [view, v] of [
    ['Front', 100],
    ['Top', 0],
  ] as const) {
    const file = draw([plate], { view, u: 50, v, diameter: 28, magnification: 2 }, 1)
    const tag = sectionEntities(file)
      .layer('DETAIL_TEXT')
      .find((e) => e.get(1)?.[0] === 'B')!
    const y = number(tag, 20)
    assert(y >= 15 && y <= 29, view + ' tag at ' + y)
  }
})

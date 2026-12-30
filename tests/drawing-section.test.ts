import { test } from 'node:test'
import { sectionEntities } from './section-dxf.ts'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { feature, type Feature } from '../src/project.ts'
const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const block = feature({ width: 40, length: 24, depth: 12, x: -15, y: -6, z: -4 })
const cut = feature({ width: 12, length: 8, x: -15, y: -6, through: true, cut: true })
const text = (file: Uint8Array) => new TextDecoder().decode(file)
const drawing = (fs: Feature[], axis: number, percent = 50, scale = 1, dimensions = false, hidden = true) =>
  text(cad.drawingDxf(fs, scale, hidden, dimensions, undefined, undefined, { axis, percent }))
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-7, a + ' vs ' + b)
function inspect(file: string) {
  const { kind, layer } = sectionEntities(file)
  const outlines = kind('LWPOLYLINE')
  const [hatch] = kind('HATCH')
  assert.equal(kind('HATCH').length, 1)
  assert.equal(hatch.get(8)?.[0], 'SECTION_HATCH')
  assert.equal(hatch.get(71)?.[0], '1')
  assert.equal(Number(hatch.get(91)?.[0]), outlines.length)
  assert.equal(hatch.get(75)?.[0], '0')
  assert.equal(hatch.get(53)?.[0], '45')
  assert.equal(hatch.get(330)?.[0], '41')
  assert.deepEqual(
    hatch.get(330)?.slice(1),
    outlines.map((e) => e.get(5)?.[0]),
  )
  assert.deepEqual(
    hatch.get(97),
    outlines.map(() => '1'),
  )
  assert.deepEqual(
    hatch.get(10)?.slice(1),
    outlines.flatMap((e) => e.get(10) ?? []),
  )
  assert.deepEqual(
    hatch.get(20)?.slice(1),
    outlines.flatMap((e) => e.get(20) ?? []),
  )
  const areas = outlines.map((e, i) => {
    assert.equal(e.get(8)?.[0], 'SECTION_OUTLINE')
    assert.equal(e.get(70)?.[0], '1')
    assert.deepEqual(e.get(330), [hatch.get(5)?.[0], '41'])
    const x = e.get(10)!.map(Number),
      y = e.get(20)!.map(Number)
    assert.equal(x.length, Number(e.get(90)?.[0]))
    const area = x.reduce((a, u, j) => a + u * y[(j + 1) % x.length] - y[j] * x[(j + 1) % x.length], 0) / 2
    assert.equal(hatch.get(92)?.[i], area > 0 ? '3' : '2')
    return area
  })
  const ref = layer('SECTION_REFERENCE')
  assert.equal(ref.filter((e) => e.get(0)?.[0] === 'SOLID').length, 2)
  const labels = layer('SECTION_TEXT').map((e) => e.get(1)?.[0])
  assert.equal(labels.filter((s) => s === 'A').length, 2)
  const title = labels.find((s) => s?.startsWith('SECTION A-A'))
  assert.ok(title)
  const line = ref.find((e) => e.get(6)?.[0] === 'HIDDEN')!
  const plane = [10, 20, 11, 21].map((k) => Number(line.get(k)?.[0]))
  const beyond = layer('SECTION_BEYOND')
  return { areas: areas.sort((a, b) => b - a), plane, title, beyond, outlines, hatch }
}

test('section hatch remains associative across holes, uses real scale and keeps optional dimensions', () => {
  const fs = [block, cut]
  const legacy = cad.drawingDxf(fs)
  assert.deepEqual(legacy, cad.drawingDxf(fs, 1, true, false, undefined, undefined, undefined))
  assert.doesNotMatch(text(legacy), /SECTION_HATCH|LWPOLYLINE|SECTION A-A/)
  for (const scale of [0.5, 1, 2]) {
    const file = drawing(fs, 2, 50, scale, true, false)
    const { areas, title, plane, beyond, hatch } = inspect(file)
    assert.deepEqual(areas, [960 * scale * scale, -96 * scale * scale])
    assert.equal(beyond.length, 0)
    assert.match(title, /Z = 2 mm/)
    near(plane[1], 6 * scale)
    near(plane[3], 6 * scale)
    assert.equal(file.match(/\nDIMENSION\n/g)?.length, 3)
    assert.doesNotMatch(file, /_HIDDEN/)
    near(Math.hypot(Number(hatch.get(45)?.[0]), Number(hatch.get(46)?.[0])), 3.175)
  }
})
test('section markers follow positive X, Y and Z even when the Front view looks from negative Y', () => {
  const fs = [block, cut]
  const x = inspect(drawing(fs, 0))
  assert.deepEqual(x.areas, [96, 96])
  near(x.plane[0], 20)
  near(x.plane[2], 20)
  assert.match(x.title, /X = -15 mm/)
  const y = inspect(drawing(fs, 1, 25))
  assert.deepEqual(y.areas, [480])
  near(y.plane[1], 38)
  near(y.plane[3], 38)
  assert.match(y.title, /Y = -12 mm/)
  const z = inspect(drawing([{ ...block, depth: 20 }, cut], 2, 75))
  assert.match(z.title, /Z = 11 mm/)
  near(z.plane[1], 15)
})
test('geometry behind the cutting plane remains visible without duplicating the cut outline', () => {
  const base = feature({ width: 30, length: 20, depth: 12 })
  const boss = feature({ width: 10, length: 6, depth: 4, z: 12, y: 5 })
  const behind = inspect(drawing([base, boss], 1))
  assert.deepEqual(behind.areas, [360])
  assert.equal(behind.beyond.length, 3)
  const lengths = behind.beyond.map((e) =>
    Math.hypot(
      Number(e.get(11)?.[0]) - Number(e.get(10)?.[0]),
      Number(e.get(21)?.[0]) - Number(e.get(20)?.[0]),
    ),
  )
  assert.deepEqual(
    lengths.sort((a, b) => a - b),
    [4, 4, 10],
  )
  assert.equal(inspect(drawing([base, { ...boss, y: -5 }], 1)).beyond.length, 0)
})
test('section loops regenerate after bore edits, including a nested island and suppressed cuts', () => {
  const island = feature({ width: 4, length: 2, x: -15, y: -6, z: -4, depth: 12 })
  assert.deepEqual(inspect(drawing([block, cut, island], 2)).areas, [960, 8, -96])
  const drilled = inspect(drawing([block, { ...cut, shape: 1, width: 10 }], 2))
  near(drilled.areas[1], -64 * 25 * Math.sin(Math.PI / 64))
  assert.equal(drilled.outlines.find((e) => e.get(90)?.[0] === '128')?.get(70)?.[0], '1')
  assert.deepEqual(inspect(drawing([block, { ...cut, hidden: true }], 2)).areas, [960])
})
test('section failures never downgrade to an unsectioned or partially drawn sheet', () => {
  for (const [axis, percent] of [
    [3, 50],
    [2, 0],
    [2, 100],
    [-1, 50],
    [1, NaN],
    [2, Infinity],
  ])
    assert.throws(() => drawing([block], axis, percent))
  const pair = [
    { ...block, x: -50 },
    { ...block, x: 50 },
  ]
  assert.throws(() => drawing(pair, 0, 50))
  assert.throws(() =>
    cad.drawingDxf([block], 1, true, false, [{ x: 0, y: 0, z: 0, angle: 0, suppressed: true }], undefined, {
      axis: 0,
      percent: 50,
    }),
  )
  assert.equal(inspect(drawing([block], 2)).areas[0], 960)
})

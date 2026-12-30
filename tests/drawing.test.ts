import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { feature, type Feature, type ComponentPart, type Instance } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const plate = feature({ width: 40, length: 24, depth: 12 })
const pocket = feature({ width: 16, length: 8, z: 12, depth: 5, cut: true })
const stock = [plate, pocket]

// Read DXF group pairs independently from the kernel's layout and clipping.
function lines(
  fs: Feature[],
  scale = 1,
  hidden = true,
  instances?: Instance[],
  components?: ComponentPart[],
) {
  const file = new TextDecoder().decode(cad.drawingDxf(fs, scale, hidden, false, instances, components))
  assert.match(file, /\$INSUNITS\n70\n4\n/)
  assert.match(file, /0\nENDSEC\n0\nEOF\n$/)
  const records = file.split('2\nENTITIES\n')[1].split('0\nENDSEC\n')[0].trim().split('\n')
  const ids = new Set<string>()
  const segments = new Set<string>()
  const result = []
  for (let i = 0; i < records.length;) {
    assert.equal(records[i++], '0')
    assert.equal(records[i++], 'LINE')
    const row = new Map<string, string>()
    while (i < records.length && records[i] !== '0') {
      row.set(records[i], records[i + 1])
      i += 2
    }
    const handle = row.get('5')!
    assert.match(handle, /^[0-9A-F]+$/)
    assert(!ids.has(handle))
    ids.add(handle)
    const layer = row.get('8')!
    assert.match(layer, /^(FRONT|TOP|RIGHT)_(VISIBLE|HIDDEN)$/)
    assert.equal(row.get('6'), layer.endsWith('HIDDEN') ? 'HIDDEN' : 'CONTINUOUS')
    assert(file.includes('2\n' + layer + '\n70\n0\n'))
    assert.equal(row.get('30'), '0')
    assert.equal(row.get('31'), '0')
    const a = [Number(row.get('10')), Number(row.get('20'))]
    const b = [Number(row.get('11')), Number(row.get('21'))]
    assert(a.every(Number.isFinite) && b.every(Number.isFinite))
    assert(Math.hypot(a[0] - b[0], a[1] - b[1]) > 1e-10)
    const key = [a, b]
      .map((p) => p.map((v) => v.toFixed(8)).join(','))
      .sort()
      .join('/')
    assert(!segments.has(key), 'Duplicate edge ' + key)
    segments.add(key)
    result.push({
      layer,
      x1: Math.min(a[0], b[0]),
      x2: Math.max(a[0], b[0]),
      y1: Math.min(a[1], b[1]),
      y2: Math.max(a[1], b[1]),
    })
  }
  return result
}
test('third-angle projection scales aligned views while leaving the sheet gutters unchanged', () => {
  for (const scale of [0.001, 0.5, 1, 2, 100]) {
    const rows = lines([{ ...plate, x: 14, y: -18, z: 11 }], scale)
    assert.equal(rows.length, 12)
    const span = (layer: string) => {
      const subset = rows.filter((r) => r.layer === layer)
      assert.equal(subset.length, 4)
      return [
        Math.min(...subset.map((r) => r.x1)),
        Math.min(...subset.map((r) => r.y1)),
        Math.max(...subset.map((r) => r.x2)),
        Math.max(...subset.map((r) => r.y2)),
      ]
    }
    const w = 40 * scale,
      l = 24 * scale,
      h = 12 * scale
    assert.deepEqual(span('FRONT_VISIBLE'), [0, 0, w, h])
    assert.deepEqual(span('TOP_VISIBLE'), [0, h + 20, w, h + 20 + l])
    assert.deepEqual(span('RIGHT_VISIBLE'), [w + 20, 0, w + 20 + l, h])
  }
})

test('blind recess walls, floor and opening are separate layers with no hidden duplicate edges', () => {
  const rows = lines(stock)
  assert.equal(rows.length, 22)
  assert(
    rows.some((r) => r.layer === 'FRONT_HIDDEN' && r.y1 === 7 && r.y2 === 7 && r.x1 === 12 && r.x2 === 28),
  )
  assert(
    rows.some((r) => r.layer === 'RIGHT_HIDDEN' && r.y1 === 7 && r.y2 === 7 && r.x1 === 68 && r.x2 === 76),
  )
  assert(
    rows.some((r) => r.layer === 'TOP_VISIBLE' && r.y1 === 40 && r.y2 === 40 && r.x1 === 12 && r.x2 === 28),
  )
  assert.deepEqual(
    lines(stock, 1, false),
    rows.filter((r) => r.layer.endsWith('VISIBLE')),
  )
  assert.equal(lines([plate, { ...pocket, hidden: true }]).length, 12)
})

test('a detached foreground post hides only the middle of each crossing beam edge', () => {
  const beam = feature({ width: 30, length: 2, y: 4, z: 4, depth: 2 })
  const post = feature({ width: 4, length: 2, y: -4, depth: 10 })
  for (const fs of [
    [beam, post],
    [post, beam],
  ]) {
    const rows = lines(fs)
    for (const z of [4, 6]) {
      const edge = rows
        .filter((r) => r.layer.startsWith('FRONT') && r.y1 === z && r.y2 === z)
        .sort((a, b) => a.x1 - b.x1)
      assert.deepEqual(
        edge.map((r) => [r.x1, r.x2, r.layer]),
        [
          [0, 13, 'FRONT_VISIBLE'],
          [13, 17, 'FRONT_HIDDEN'],
          [17, 30, 'FRONT_VISIBLE'],
        ],
      )
    }
  }
})

test('a tube projects smooth walls with paired hidden bore lines and an open top view', () => {
  const rows = lines([feature({ shape: 8, width: 16, length: 12, depth: 12 })])
  const front = rows.filter((r) => r.layer === 'FRONT_HIDDEN')
  assert.deepEqual(
    front.map((r) => r.x1).sort((a, b) => a - b),
    [2, 14],
  )
  assert(front.every((r) => r.x1 === r.x2 && r.y1 === 0 && r.y2 === 12))
  assert.equal(rows.filter((r) => r.layer === 'FRONT_VISIBLE').length, 4)
  assert(!rows.some((r) => r.layer === 'TOP_HIDDEN'))
  assert(rows.filter((r) => r.layer === 'TOP_VISIBLE').length >= 128)
})

test('drawing export rejects invalid scale, empty geometry and broken feature histories', () => {
  for (const s of [-1, 0, 0.0005, 101, NaN, Infinity]) assert.throws(() => cad.drawingDxf(stock, s))
  assert.throws(() => cad.drawingDxf([]))
  assert.throws(() => cad.drawingDxf([feature({ sketch: true })]))
  assert.throws(() => cad.drawingDxf([feature({ width: 0 })]))
  assert.equal(lines([plate]).length, 12)
})

test('assembly views use mates, separate component boundaries and occlusion across instances', () => {
  const beam = feature({ width: 30, length: 2, depth: 2 })
  const post = feature({ width: 4, length: 2, depth: 10 })
  const parts: ComponentPart[] = [
    { name: 'Beam', material: 'Steel', features: [beam] },
    { name: 'Post', material: 'Brass', features: [post] },
  ]
  const placements = [
    { x: 0, y: -4, z: 0, angle: 0, component: 2 },
    { x: 0, y: 8, z: 4, angle: 0, parent: 1, component: 1 },
    { x: -100, y: -100, z: 0, angle: 0, component: 1, suppressed: true },
  ]
  const expected = [
    { ...post, y: -4 },
    { ...beam, y: 4, z: 4 },
  ]
  for (const hidden of [true, false]) {
    assert.deepEqual(lines([], 1, hidden, placements, parts), lines(expected, 1, hidden))
  }
  const origin = { x: 0, y: 0, z: 0, angle: 0 }
  // Touching and coincident occurrences must not weld opposing triangles.
  assert.equal(lines([plate], 1, true, [origin, origin]).length, 12)
  assert.equal(lines([plate], 1, true, [origin, { ...origin, x: 40 }]).length, 14)
  assert.throws(() => lines([plate], 1, true, []))
  assert.throws(() => lines([plate], 1, true, [{ ...origin, suppressed: true }]))
  assert.throws(() => lines([plate], 1, true, [{ ...origin, component: 3 }], parts))
  assert.throws(() => lines([plate], 1, true, [{ ...origin, parent: 1 }]))
})

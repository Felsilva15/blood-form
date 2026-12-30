import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { feature } from '../src/project.ts'

const engine = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const plate = feature({ width: 42.5, length: 19, depth: 7.125, x: 110.5, y: -31, z: 13.25 })
type Record = Map<number, string>
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-8, a + ' differs from ' + b)

// Parse code-value pairs so handles, ownership and block geometry can be
// checked independently of the exporter, including duplicated group tags.
function drawing(bytes: Uint8Array) {
  const lines = new TextDecoder().decode(bytes).trimEnd().split('\n')
  const rows: Record[] = []
  const handles = new Set<string>()
  for (let i = 0; i < lines.length; i += 2) {
    const tag = Number(lines[i])
    if (tag === 0) rows.push(new Map())
    const row = rows.at(-1)!
    row.set(tag, lines[i + 1])
    if ((tag === 5 || tag === 105) && row.get(0) !== 'SECTION') {
      assert.match(lines[i + 1], /^[0-9A-F]+$/)
      assert.ok(!handles.has(lines[i + 1]))
      handles.add(lines[i + 1])
    }
  }
  const section = (name: string) => {
    const start = rows.findIndex((r) => r.get(0) === 'SECTION' && r.get(2) === name)
    assert.ok(start >= 0)
    const end = rows.findIndex((r, i) => i > start && r.get(0) === 'ENDSEC')
    return rows.slice(start + 1, end)
  }
  const tables = section('TABLES')
  const blocks = section('BLOCKS')
  const style = tables.find((r) => r.get(0) === 'DIMSTYLE' && r.get(2) === 'BF_MM')!
  assert.ok(tables.some((r) => r.get(0) === 'STYLE' && r.get(5) === style.get(340)))
  assert.ok(tables.some((r) => r.get(0) === 'LAYER' && r.get(2) === 'DIMENSIONS'))
  const entities = section('ENTITIES')
  const dims = entities.filter((e) => e.get(0) === 'DIMENSION')
  assert.equal(dims.length, 3)
  assert.equal(new Set(dims.map((e) => e.get(2))).size, 3)
  return dims.map((dim) => {
    assert.equal(dim.get(3), style.get(2))
    assert.equal(dim.get(8), 'DIMENSIONS')
    assert.equal(dim.get(1), '<>')
    assert.equal(Number(dim.get(70)) & 63, 32)
    const record = tables.find((r) => r.get(0) === 'BLOCK_RECORD' && r.get(2) === dim.get(2))!
    const geometry = blocks.filter((r) => r.get(330) === record.get(5))
    assert.deepEqual(
      geometry.map((e) => e.get(0)),
      ['BLOCK', 'LINE', 'LINE', 'LINE', 'SOLID', 'SOLID', 'TEXT', 'ENDBLK'],
    )
    const [, left, right, base, first, second, text] = geometry
    const vertical = Number(dim.get(50)) === 90
    const along = vertical ? 20 : 10
    const across = vertical ? 10 : 20
    const start = Number(dim.get(along + 3))
    const end = Number(dim.get(along + 4))
    const length = end - start
    const actual = Number(text.get(1))
    close(length * Number(style.get(144)), actual)
    close(Number(text.get(50)), Number(dim.get(50)))
    close(Number(text.get(40)), 2.5)
    close(Number(text.get(along + 1)), (start + end) / 2)
    const origin = Number(dim.get(across + 3))
    close(Number(dim.get(across + 4)), origin)
    close(Math.abs(Number(base.get(across)) - origin), 10)
    close(Math.abs(Number(text.get(across + 1)) - origin), 14)
    for (const [ext, arrow, tip] of [
      [left, first, start],
      [right, second, end],
    ] as const) {
      close(Number(ext.get(along)), tip)
      close(Number(ext.get(along + 1)), tip)
      close(Math.abs(Number(ext.get(across)) - origin), 1)
      close(Math.abs(Number(ext.get(across + 1)) - origin), 11.5)
      close(Number(arrow.get(along)), tip)
      close(Number(arrow.get(across)), Number(base.get(across)))
      close(Math.abs(Number(arrow.get(along + 1)) - tip), 2.5)
      close(Math.abs(Number(arrow.get(across + 1)) - Number(arrow.get(across + 2))), 1)
    }
    assert.equal(Number(first.get(along + 1)) < start, length < 7)
    assert.equal(Number(second.get(along + 1)) > end, length < 7)
    return { actual, length, vertical }
  })
}

test('three independent dimension blocks retain true model lengths at every sheet scale', () => {
  for (const scale of [0.001, 0.5, 1, 2, 100]) {
    const dims = drawing(engine.drawingDxf([plate], scale, scale !== 2, true))
    assert.deepEqual(
      dims.map((d) => d.actual),
      [42.5, 19, 7.125],
    )
    assert.deepEqual(
      dims.map((d) => d.vertical),
      [false, false, true],
    )
    for (const d of dims) close(d.length, d.actual * scale)
  }
  assert.deepEqual(engine.drawingDxf([plate]), engine.drawingDxf([plate], 1, true, false))
})

test('the dimension span follows evaluated boundaries including rotations, offsets and suppressed features', () => {
  const features = [
    feature({ ...plate, angle: 90 }),
    feature({ width: 80, length: 90, depth: 100, hidden: true }),
  ]
  const dims = drawing(engine.drawingDxf(features, 0.25, false, true))
  assert.deepEqual(
    dims.map((d) => d.actual),
    [19, 42.5, 7.125],
  )
  const placements = [
    { x: 14, y: -6, z: 3, angle: 0 },
    { x: 94, y: -4, z: 5, angle: 0 },
    { x: 900, y: 0, z: 0, angle: 0, suppressed: true },
  ]
  const pair = drawing(engine.drawingDxf([plate], 2, true, true, placements))
  assert.deepEqual(
    pair.map((d) => d.actual),
    [122.5, 21, 9.125],
  )
})

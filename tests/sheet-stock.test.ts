import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { feature } from '../src/project.ts'

const wasm = await readFile(new URL('../src/bloodform.wasm', import.meta.url))
const cad = await startEngine(wasm)
const { instance } = await WebAssembly.instantiate(wasm, { env: { cad_receive() {} } })
type Write = (p: number, length: number, index: number, out: number, size: number) => number
const abi = instance.exports as unknown as {
  memory: WebAssembly.Memory
  __wasm_call_ctors(): void
  blood_alloc(size: number, alignment: number): number
  blood_free(p: number, size: number): void
  cad_sheet_stock: Write
  cad_bend_csv: Write
}
abi.__wasm_call_ctors()

// Call both exporters with a short buffer first, including invalid histories
// that a normal project reader would refuse before reaching the kernel.
function write(fn: Write, rows: unknown, index = 0) {
  const bytes = new TextEncoder().encode(JSON.stringify(rows))
  const n = bytes.length + 1
  const p = abi.blood_alloc(n, 16)
  try {
    const last = p + bytes.length
    const memory = new Uint8Array(abi.memory.buffer)
    memory.set(bytes, p)
    memory[last] = 123
    const size = fn(p, bytes.length, index, last, 1)
    assert.equal(new Uint8Array(abi.memory.buffer)[last], 123)
    if (size === 0) return ''
    const out = abi.blood_alloc(size, 16)
    try {
      assert.equal(fn(p, bytes.length, index, out, size), size)
      return new TextDecoder().decode(new Uint8Array(abi.memory.buffer, out, size))
    } finally {
      abi.blood_free(out, size)
    }
  } finally {
    abi.blood_free(p, n)
  }
}

const bracket = feature({
  shell_kind: 22,
  width: 60,
  length: 100,
  depth: 25,
  second: 18,
  angle: 90,
  draft: -75,
  radius: 3,
  thickness: 2,
  edge_fraction: 0.4,
  x: -7,
  y: 4,
  z: 12,
})
const near = (a: number, b: number, tolerance = 1e-7) => assert(Math.abs(a - b) < tolerance, a + ' vs ' + b)
const radians = (degrees: number) => (Math.abs(degrees) * Math.PI) / 180

test('bend rows match flat DXF stations and the neutral radius at each folded arc midpoint', () => {
  for (const [draft, angle] of [
    [-75, 90],
    [60, -75],
    [-110, -85],
    [0, -90],
  ]) {
    const part = { ...bracket, draft, angle, second: draft === 0 ? 0 : 18 }
    const report = JSON.parse(write(abi.cad_sheet_stock, [part]))
    const dxf = new TextDecoder().decode(cad.dxf(part))
    const lines = [...dxf.matchAll(/\n8\nBEND_(UP|DOWN)\n100\nAcDbLine\n10\n([^\n]+)/g)]
    const angles = draft === 0 ? [angle] : [draft, angle]
    assert.equal(report.bends.length, angles.length)
    assert.equal(lines.length, angles.length)
    near(report.neutral_radius, 3.8)
    near(report.blank_width, 60 + part.second + 25 + 3.8 * (radians(draft) + radians(angle)))
    for (const [i, degrees] of angles.entries()) {
      const bend = report.bends[i]
      const left = draft !== 0 && i === 0
      const t = radians(degrees)
      assert.equal(bend.side, left ? 'Left' : 'Right')
      assert.equal(bend.angle, degrees)
      assert.equal(lines[i][1], degrees > 0 ? 'UP' : 'DOWN')
      near(bend.flange, left ? 18 : 25)
      near(bend.inside_arc, 3 * t)
      near(bend.outside_arc, 5 * t)
      near(bend.allowance, 3.8 * t)
      near(bend.flat_center, Number(lines[i][2]))
      near(bend.flat_start, bend.flat_center - 1.9 * t)
      near(bend.flat_end, bend.flat_center + 1.9 * t)
      near(bend.mid_x, -7 + (left ? -1 : 1) * (30 + 3.8 * Math.sin(t / 2)))
      near(bend.mid_y, 4)
      near(bend.mid_z, 12 + (degrees > 0 ? 5 : -3) - Math.sign(degrees) * 3.8 * Math.cos(t / 2))
    }
  }
})

test('stock changes with K, while ideal folded area and volume match the uncut solid within faceting error', () => {
  const sweep = radians(165)
  const folded = 103 + 4 * sweep
  for (const k of [0, 0.4, 0.5]) {
    const rows = [{ ...bracket, edge_fraction: k }]
    const stock = JSON.parse(write(abi.cad_sheet_stock, rows))
    const width = 103 + (3 + k * 2) * sweep
    near(stock.k_factor, k)
    near(stock.blank_width, width)
    near(stock.blank_area, width * 100)
    near(stock.blank_surface_area, 204 * width + 400)
    near(stock.blank_volume, width * 200)
    near(stock.folded_length, folded)
    near(stock.folded_volume, folded * 200)
    near(stock.folded_area, 204 * folded + 400)
    const part = cad.build(rows)!
    near(part.volume / stock.folded_volume, 1, 2e-5)
    near(part.area / stock.folded_area, 1, 2e-5)
  }
})

test('bend CSV resolves upstream named dimensions and excludes later edits and user text', () => {
  const earlier = feature({ sketch: true, parameters: 'let web = 42' })
  const row = { ...bracket, name: '=1+1,\r\n', parameters: 'width = web\nangle = -30\nedge_fraction = 0' }
  const rows = [earlier, row]
  const csv = write(abi.cad_bend_csv, rows, 1)
  assert.equal(write(abi.cad_bend_csv, [...rows, feature({ cut: true, through: true })], 1), csv)
  assert(!csv.includes('=1+1'))
  const [header, left, right, end] = csv.split('\r\n')
  assert.equal(end, '')
  const keys = header.split(',')
  assert.equal(new Set(keys).size, keys.length)
  for (const [i, text] of [left, right].entries()) {
    const fields = text.split(',')
    assert.equal(fields.length, keys.length)
    assert.equal(fields[0], i ? 'Right' : 'Left')
    assert(fields.slice(1).every((v) => v !== '' && Number.isFinite(Number(v))))
    near(Number(fields[keys.indexOf('Angle deg')]), i ? -30 : -75)
    near(Number(fields[keys.indexOf('Web width mm')]), 42)
    near(Number(fields[keys.indexOf('Blank width mm')]), 42 + 18 + 25 + 3 * radians(105))
    near(Number(fields[keys.indexOf('K-factor')]), 0)
  }
})

test('sheet stock and bend rows refuse stale links, inactive and folded-intersecting channels', () => {
  for (const fn of [abi.cad_bend_csv, abi.cad_sheet_stock]) {
    assert.equal(write(fn, [bracket], 1), '')
    assert.equal(write(fn, [feature({}), bracket], 1), '')
    assert.equal(write(fn, [feature({})]), '')
    for (const bad of [
      { hidden: true },
      { reference: 1 },
      { nx: 2 },
      { radius: 0 },
      { thickness: 0 },
      { draft: 0 },
      { parameters: 'width = missing' },
      { parameters: 'edge_fraction = 0.51' },
      { depth: 100, second: 100, angle: 135, draft: 135 },
    ])
      assert.equal(write(fn, [{ ...bracket, ...bad }]), '', JSON.stringify(bad))
  }
})

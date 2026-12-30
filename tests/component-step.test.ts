import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { feature } from '../src/project.ts'
import { startEngine } from '../src/engine.ts'

// Exercise the native STEP writer directly, including inputs that the project
// reader and assembly builder would otherwise reject before export.
const wasm = await readFile(new URL('../src/bloodform.wasm', import.meta.url))
const { instance } = await WebAssembly.instantiate(wasm, { env: { cad_receive() {} } })
const abi = instance.exports as unknown as {
  memory: WebAssembly.Memory
  __wasm_call_ctors(): void
  blood_alloc(size: number, alignment: number): number
  blood_free(p: number, size: number): void
  cad_analytic_step(p: number, n: number, stamp: number, len: number, out: number, size: number): number
}
abi.__wasm_call_ctors()
function step(doc: unknown) {
  const input = new TextEncoder().encode(JSON.stringify(doc))
  const date = new TextEncoder().encode('2026-01-01T00:00:00.000Z')
  const n = input.length + date.length + 1
  const p = abi.blood_alloc(n, 16)
  try {
    const stamp = p + input.length
    const end = stamp + date.length
    new Uint8Array(abi.memory.buffer, p, n).set(input)
    new Uint8Array(abi.memory.buffer, stamp, date.length).set(date)
    new Uint8Array(abi.memory.buffer)[end] = 255
    const write = (out: number, size: number) =>
      abi.cad_analytic_step(p, input.length, stamp, date.length, out, size)
    const size = write(end, 1)
    assert.equal(new Uint8Array(abi.memory.buffer)[end], 255)
    if (!size) return ''
    const out = abi.blood_alloc(size, 16)
    try {
      assert.equal(write(out, size), size)
      return new TextDecoder().decode(new Uint8Array(abi.memory.buffer, out, size))
    } finally {
      abi.blood_free(out, size)
    }
  } finally {
    abi.blood_free(p, n)
  }
}

const base = { x: 0, y: 0, z: 0, angle: 0 }
const box = feature({ width: 10, length: 6, depth: 8 })
const cylinder = feature({ shape: 1, width: 4, depth: 6 })
const pin = { ...base, component: 1 }

test('mixed STEP includes a tilted cylindrical component attached to a faceted part through a suppressed pivot', () => {
  const instances = [
    { ...base, angle_x: 90, suppressed: true },
    { ...pin, x: 2, parent: 1, angle_y: 90, mate: 3, spin: 90, travel: 3 },
    { ...base, x: 7, parent: 2 },
  ]
  const text = step({ features: [box], components: [{ features: [cylinder] }], instances })
  assert.equal(text.match(/=CYLINDRICAL_SURFACE\(/g)?.length, 1)
  assert.equal(text.match(/=PLANE\(/g)?.length, 8)
  checkTopology(text, 2)
  const points = cartesianVertices(text)
  for (const [start, end, center] of [
    [0, 4, [8, 0, 0]],
    [4, 12, [9, 0, 7]],
  ] as const) {
    for (let j = 0; j < 3; j++) {
      const mid = points.slice(start, end).reduce((sum, point) => sum + point[j], 0) / (end - start)
      assert(Math.abs(mid - center[j]) < 1e-8)
    }
  }
})

test('mixed STEP preserves independent planar and spherical cavity shells even at coincident placements', () => {
  const sphere = feature({ shape: 7, width: 30 })
  const wall = feature({ shell_kind: 4, thickness: 3 })
  const pocket = feature({ width: 3, length: 2, depth: 2, cut: true, z: 4 })
  const text = step({
    features: [sphere, wall],
    components: [{ features: [box, pocket] }],
    instances: [base, pin, pin],
  })
  checkTopology(text, 3)
  assert.equal(text.match(/=SPHERICAL_SURFACE\(/g)?.length, 2)
  assert.equal(text.match(/=BREP_WITH_VOIDS\(/g)?.length, 3)
  assert.equal(text.match(/=ORIENTED_CLOSED_SHELL\('',\*,#\d+,\.F\.\)/g)?.length, 3)
  assert.equal(text.match(/=CLOSED_SHELL\(/g)?.length, 6)
  assert.equal(text.match(/=PLANE\(/g)?.length, 24)
})

test('component STEP refuses bad references and invalid active histories without exporting a partial model', () => {
  const doc = { features: [cylinder], components: [{ features: [box] }], instances: [base, pin] }
  for (const component of [2, -1, 0.5]) {
    assert.equal(step({ ...doc, instances: [base, { ...pin, component }] }).length, 0)
  }
  assert.equal(step({ ...doc, components: [] }).length, 0)
  assert.equal(step({ ...doc, components: [{ features: [] }] }).length, 0)
  assert.equal(step({ ...doc, components: Array(33).fill({ features: [box] }) }).length, 0)
  assert.equal(step({ ...doc, instances: [base, { ...pin, component: 2, suppressed: true }] }).length, 0)
  assert.equal(step({ ...doc, instances: [base, { ...pin, parent: 2 }] }).length, 0)
  assert.equal(step({ ...doc, components: [{ features: [feature({ width: 0 })] }] }).length, 0)
  assert.equal(step({ ...doc, instances: [{ ...pin, suppressed: true }] }).length, 0)
})

function cartesianVertices(text: string) {
  const points = new Map(
    [...text.matchAll(/(#\d+)=CARTESIAN_POINT\('',\(([^)]+)\)\)/g)].map(([, id, xyz]) => [
      id,
      xyz.split(',').map(Number),
    ]),
  )
  return [...text.matchAll(/=VERTEX_POINT\('',(#\d+)\)/g)].map(([, ref]) => points.get(ref)!)
}

test('an exact drilled plate after a rotated planar occurrence receives its own placement exactly once', () => {
  const bore = feature({ shape: 1, width: 2, reference: 1, cut: true, through: true })
  const text = step({
    features: [box],
    components: [{ features: [box, bore] }],
    instances: [
      { ...base, x: 200, angle_y: 45 },
      { ...pin, x: -20 },
    ],
  })
  assert.equal(text.match(/=CYLINDRICAL_SURFACE\(/g)?.length, 1)
  const points = cartesianVertices(text).filter(([x]) => x < 0)
  assert.equal(points.length, 12)
  assert(points.some(([x, y, z]) => x === -25 && y === -3 && z === 8))
  assert(points.some(([x, y, z]) => x === -15 && y === 3 && z === 0))
})

// A repeated boundary must not reference the prior occurrence's topology.
function checkTopology(text: string, solids: number) {
  const entries = [...text.matchAll(/^(#\d+)=(.+);$/gm)]
  const records = new Map(entries.map(([, key, value]) => [key, value]))
  assert.equal(entries.length, records.size)
  const refs = (value: string): string[] => value.match(/#\d+/g) ?? []
  const roots = refs(records.get('#16')!).slice(0, -1)
  assert.equal(roots.length, solids)
  assert.equal(new Set(roots).size, solids)
  const boundary = new Set<string>()
  for (const root of roots) {
    assert.match(records.get(root)!, /^(MANIFOLD_SOLID_BREP|BREP_WITH_VOIDS)\(/)
    const local = new Set<string>()
    const uses = new Map<string, string[]>()
    function visit(key: string) {
      if (local.has(key)) return
      assert(!boundary.has(key), 'shared occurrence entity ' + key)
      local.add(key)
      const row = records.get(key)
      assert(row, 'missing entity ' + key)
      if (row.startsWith('ORIENTED_EDGE(')) {
        const edge = refs(row)[0]
        uses.set(edge, [...(uses.get(edge) ?? []), row.endsWith('.T.)') ? '+' : '-'])
      }
      for (const id of refs(row)) visit(id)
    }
    visit(root)
    assert(uses.size > 0)
    for (const id of local) {
      boundary.add(id)
      if (records.get(id)!.startsWith('EDGE_CURVE(')) assert.deepEqual(uses.get(id)?.sort(), ['+', '-'])
    }
  }
  assert.equal(boundary.size, records.size - 16)
}

test('component STEP numbers all disjoint solids once, including repeated local indices and an unused root', () => {
  const components = [{ features: [{ ...box, nx: 2, dx: 20 }] }, { features: [cylinder] }]
  const instances = [pin, { ...base, component: 2, y: 40 }, { ...pin, y: 20, angle_y: 30 }]
  const text = step({ features: [], components, instances })
  checkTopology(text, 5)
  assert.equal(text.match(/=PLANE\(/g)?.length, 26)
  assert.equal(text.match(/=CYLINDRICAL_SURFACE\(/g)?.length, 1)
  assert.deepEqual(
    [...text.matchAll(/'Solid (\d+)'/g)].map((m) => Number(m[1])),
    [1, 2, 3, 4, 5],
  )
  assert.equal(step({ features: [], components, instances: [base, ...instances] }).length, 0)
})

test('entirely planar components and coincident copies remain independent solids', () => {
  const components = [{ features: [{ ...box, width: 12 }] }]
  const text = step({ features: [box], components, instances: [base, pin, base, pin] })
  checkTopology(text, 4)
  assert.equal(cartesianVertices(text).length, 32)
  assert.equal(text.match(/=PLANE\(/g)?.length, 24)
  assert.equal(text.match(/=EDGE_CURVE\(/g)?.length, 48)
})

test('workbench STEP keeps the analytic pin in a mixed assembly while explicit faceted export stays planar', async () => {
  const engine = await startEngine(wasm)
  const part = engine.build(
    [box],
    [base, { ...pin, x: 40 }],
    [{ name: 'Pin', material: 'Steel', features: [cylinder] }],
  )!
  assert(part.weighed?.mixed)
  assert(Math.abs(part.analytic!.volume - (480 + 24 * Math.PI)) < 1e-7)
  const text = new TextDecoder().decode(engine.step(part))
  checkTopology(text, 2)
  assert.match(text, /CYLINDRICAL_SURFACE/)
  assert.doesNotMatch(new TextDecoder().decode(engine.facetedStep(part)), /CYLINDRICAL_SURFACE/)
})

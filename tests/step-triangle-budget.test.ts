import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { feature, readProject } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const bytes = (text: string) => new TextEncoder().encode(text)
const near = (x: number, y: number) => assert.ok(Math.abs(x - y) < 1e-6, x + ' vs ' + y)

// A bipyramid exercises two high-valence poles and an independently
// known volume. Every face is a distinct plane and has exactly three edges.
function fan(n: number) {
  const vertices = [0, 0, 10, 0, 0, -10]
  const indices: number[] = []
  for (let i = 0; i < n; i++) {
    const angle = (2 * Math.PI * i) / n
    vertices.push(10 * Math.cos(angle), 10 * Math.sin(angle), 0)
    const a = i + 2
    const b = ((i + 1) % n) + 2
    indices.push(0, a, b, 1, b, a)
  }
  return feature({ shell_kind: 50, width: 20, length: 20, depth: 20, facets: { vertices, indices } })
}

test('a closed 3072-face bipyramid fits the imported stock limit without widening product budgets', () => {
  const original = cad.build([fan(1536)])!
  const data = cad.step(original)
  assert.ok(data.length > 2_000_000 && data.length <= 3_000_000)
  const doc = readProject(cad.importStep(data))
  assert.equal(doc.features[0].shell_kind, 50)
  assert.equal(doc.features[0].facets!.indices.length, 9216)
  const rebuilt = cad.build(readProject(JSON.stringify(doc)).features)!
  near(rebuilt.volume, (1000 * 1536 * Math.sin((2 * Math.PI) / 1536)) / 3)
  near(rebuilt.area, original.area)
  assert.deepEqual(rebuilt.topology, original.topology)
  const str = new TextDecoder().decode(data)
  const ids = str.match(/CLOSED_SHELL\('',\(([^)]+)\)\)/)![1]
  const [first, ...rest] = ids.split(',')
  assert.equal(rest.length, 3071)
  const reversed = str.replace(ids, [first, ...rest].reverse().join(','))
  near(cad.build(readProject(cad.importStep(bytes(reversed))).features)!.volume, original.volume)
  for (const text of [
    str.replace(ids, ids + ',' + first),
    str.replace(ids, [first, first, ...rest.slice(1)].join(',')),
    str.replace('DATA;', "DATA;#999999=MANIFOLD_SOLID_BREP('',#999998);"),
    str.replace('DATA;', "DATA;#999999=FACE('',(#1));"),
    str.replace(/(ORIENTED_EDGE\('',\*,\*,#\d+,\.)[TF]/, (_, p) => p + (_.endsWith('T') ? 'F' : 'T')),
    str.replace(/(EDGE_LOOP\('',\()#\d+,/, '$1#999999,'),
  ]) {
    assert.notEqual(text, str)
    assert.throws(() => cad.importStep(bytes(text)), /STEP/)
  }
})
test('large closed STEP fans retain every face and reject unrelated padding or open assemblies', () => {
  const original = cad.build([fan(2048)])!
  const data = cad.step(original)
  assert.ok(data.length > 3_000_000 && data.length < 4_000_000)
  const doc = readProject(cad.importStep(data))
  const restored = cad.build(readProject(JSON.stringify(doc)).features)!
  assert.deepEqual(restored.topology, original.topology)
  near(restored.volume, (1000 * 2048 * Math.sin((2 * Math.PI) / 2048)) / 3)
  const source = new TextDecoder().decode(data)
  assert.throws(() => cad.importStep(bytes(source.replace('CLOSED_SHELL', 'OPEN_SHELL'))), /STEP/)
  assert.throws(() => cad.importStepAssembly(data), /STEP/)
  assert.throws(() => cad.importStep(new Uint8Array(7_000_001)), /STEP/)
  const small = new TextDecoder().decode(cad.step(cad.build([feature({})])!))
  assert.throws(
    () => cad.importStep(bytes(small.replace('DATA;', 'DATA;/*' + ' '.repeat(3_000_000) + '*/'))),
    /STEP/,
  )
})
test('a sparse set of stock features must still fit in the native file after default fields return', () => {
  const keys = new Set(
    'name shape cut through hidden width length depth radius bevel sides angle x y z reference nx ny dx dy polar path shell_kind facets'.split(
      ' ',
    ),
  )
  const compact = Object.fromEntries(Object.entries(fan(540)).filter(([key]) => keys.has(key)))
  const small = { version: 1, name: 'Fixture', material: 'Aluminum', instances: [], features: [compact] }
  const f = readProject(JSON.stringify(small)).features[0]
  const features = Array.from({ length: 31 }, (_, i) => ({ ...compact, x: 25 * i }))
  const text = JSON.stringify({ ...small, features })
  assert.ok(text.length <= 1_000_000)
  assert.ok(
    JSON.stringify({ ...small, features: features.map((row) => ({ ...f, ...row })) }).length > 1_000_000,
  )
  assert.throws(() => readProject(text))
})

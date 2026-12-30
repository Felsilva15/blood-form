import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { feature, readProject } from '../src/project.ts'

const wasm = await readFile(new URL('../src/bloodform.wasm', import.meta.url))
const engine = await startEngine(wasm)
const gallery = await galleryKernel(wasm)
const download = (id: number) => readProject(new TextDecoder().decode(gallery.read(id, 3)))
const source = engine.build(download(0).features)!
const formats = [
  ['obj', engine.importObj],
  ['glb', engine.importGlb],
  ['3mf', engine.import3mf],
] as const

for (const [format, open] of formats) {
  test(
    format +
      ' stores all 44,062 triangles without reducing source precision or increasing the project budget',
    () => {
      const file = engine[format](source)
      const data = JSON.stringify(readProject(open(file)))
      assert.ok(Buffer.byteLength(data) <= 1_000_000)
      const doc = readProject(data)
      const actual = engine.build(doc.features)!
      assert.equal(actual.topology.euler, source.topology.euler)
      assert.equal(actual.mesh.triVerts.length, 3 * 44062)
      assert.equal(actual.mesh.vertProperties.length, source.mesh.vertProperties.length)
      const coords = (values: Float64Array) => Array.from(values).sort((a, b) => a - b)
      const a = coords(actual.mesh.vertProperties),
        b = coords(source.mesh.vertProperties)
      for (let i = 0; i < a.length; i++) {
        const expected = format === 'glb' ? Math.fround(b[i] / 1000) * 1000 : b[i]
        assert.ok(
          Math.abs(a[i] - expected) < 1e-11,
          format + ' coordinate ' + i + ' ' + a[i] + ' vs ' + expected,
        )
      }
      const feature = doc.features[0]
      feature.width *= 1.25
      assert.ok(Math.abs(engine.build(doc.features)!.volume / actual.volume - 1.25) < 1e-9)
    },
  )
}

test('GLB rejects a shared index and position view even without a target attribute', () => {
  const input = Buffer.from(engine.glb(engine.build(download(439).features)!))
  const end = 20 + input.readUInt32LE(12)
  const header = JSON.parse(input.toString('utf8', 20, end))
  const pos = header.bufferViews[0]
  const index = header.bufferViews[1]
  assert.equal(pos.byteOffset ?? 0, 0)
  pos.byteLength = header.buffers[0].byteLength
  delete pos.target
  header.accessors[1].bufferView = 0
  header.accessors[1].byteOffset = index.byteOffset
  header.bufferViews.pop()
  const json = Buffer.from(JSON.stringify(header))
  const meta = Buffer.alloc(Math.ceil(json.length / 4) * 4, 32)
  json.copy(meta)
  const bad = Buffer.concat([input.subarray(0, 20), meta, input.subarray(end)])
  bad.writeUInt32LE(bad.length, 8)
  bad.writeUInt32LE(meta.length, 12)
  assert.throws(() => engine.importGlb(bad), /GLB/)
})

test('precise stock rejects malformed streams, extra arrays and truncated absolute index records', () => {
  const doc = readProject(engine.importObj(engine.obj(source)))
  const f = doc.features[0].facets!
  const p = f.precise!
  const valid = p.triangles
  const load = () => readProject(JSON.stringify(doc))
  for (const invalid of ['', 'Z', valid.slice(1), '?' + valid.slice(1)]) {
    p.triangles = invalid
    assert.throws(load)
  }
  p.triangles = valid
  f.indices = [1, 2, 3]
  assert.throws(load)
  f.indices = []
  f.compact = { xyz_f32_le: 'A'.repeat(64), tri_u16_le: 'A'.repeat(32) }
  assert.throws(load)
  delete f.compact
  for (const invalid of ['AAAA' + valid.slice(4), valid + '////', valid + '////AAAA']) {
    p.triangles = invalid
    assert.throws(() => engine.build(load().features))
  }
})

test('all three exchange examples pass between formats with the same voids, openings and placements', () => {
  for (const [id, expectedVolume] of [
    [439, 10144],
    [440, 9048],
    [441, 76293.9453125],
  ] as const) {
    const project = download(id)
    const p = engine.build(
      project.features,
      project.start_in_assembly ? project.instances : undefined,
      project.components,
    )!
    for (const [format, open] of formats) {
      const doc = readProject(JSON.stringify(readProject(open(engine[format](p)))))
      const restored = engine.build(
        doc.features,
        doc.start_in_assembly ? doc.instances : undefined,
        doc.components,
      )!
      assert.equal(restored.topology.shells, p.topology.shells)
      assert.equal(restored.topology.voids, p.topology.voids)
      assert.equal(restored.topology.euler, p.topology.euler)
      assert.ok(
        Math.abs(restored.volume - expectedVolume) < (format === 'glb' ? 0.002 : 1e-7),
        format + ' ' + project.name + ' volume: ' + restored.volume,
      )
      assert.equal(doc.instances.length, id === 441 ? 2 : 0)
      if (id === 441) {
        const [a, b] = doc.instances
        assert.ok(Math.abs(Math.abs(a.x - b.x) - 125) < 1e-7)
        assert.ok(Math.abs(Math.abs(a.z - b.z) - 15.625) < 1e-7)
      }
    }
  }
})

test('a closed hollow body keeps its inner boundary and signed volume across all mesh formats', () => {
  const body = engine.build([
    feature({ width: 64, length: 48, depth: 20 }),
    feature({ shell_kind: 4, thickness: 3 }),
  ])!
  assert.equal(body.topology.voids, 1)
  for (const [format, open] of formats) {
    const project = readProject(open(engine[format](body)))
    const p = engine.build(project.features)!
    assert.equal(p.topology.voids, 1)
    assert.equal(p.topology.shells, 2)
    assert.ok(Math.abs(p.volume - body.volume) / body.volume < (format === 'glb' ? 1e-6 : 1e-12))
  }
})

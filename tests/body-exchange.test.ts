import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { componentPart, empty, feature, readProject } from '../src/project.ts'

const wasm = await readFile(new URL('../src/bloodform.wasm', import.meta.url))
const engine = await startEngine(wasm)
const gallery = await galleryKernel(wasm)
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes)
const plates = () => readProject(text(gallery.read(443, 3)))
const close = (a: number, b: number) => assert(Math.abs(a - b) < 1e-7, a + ' vs ' + b)

// Follow the exported STEP entities directly, without the kernel reader.
// Count edge uses and collect the actual vertices of each outer shell.
function inspect(bytes: Uint8Array) {
  const records = new Map(
    Array.from(text(bytes).matchAll(/^#(\d+)=(.+);$/gm), ([, id, fields]) => [id, fields]),
  )
  const refs = (entry: string) => Array.from(entry.matchAll(/#(\d+)/g), (m) => m[1])
  const solids = []
  for (const row of records.values()) {
    const solid = row.match(/^MANIFOLD_SOLID_BREP\('([^']+)',#(\d+)\)$/)
    if (!solid) continue
    const shell = records.get(solid[2])!
    const id = Number(shell.match(/^CLOSED_SHELL\('Body (\d+)'/)![1])
    const z = new Set<number>()
    const uses = new Map<string, number>()
    const visited = new Set<string>()
    let vertices = 0,
      faces = 0,
      loops = 0
    const pending = refs(shell)
    while (pending.length) {
      const key = pending.pop()!
      if (visited.has(key)) continue
      visited.add(key)
      const record = records.get(key)!
      assert(record, 'unresolved STEP entity #' + key)
      if (record.startsWith('ORIENTED_EDGE(')) {
        const edge = refs(record)[0]
        uses.set(edge, (uses.get(edge) ?? 0) + 1)
      }
      if (record.startsWith('ADVANCED_FACE(')) faces++
      if (record.startsWith('EDGE_LOOP(')) loops++
      if (record.startsWith('VERTEX_POINT(')) {
        vertices++
        const point = records.get(refs(record)[0])!
        const coords = point
          .match(/CARTESIAN_POINT\('',\((.+)\)\)/)![1]
          .split(',')
          .map(Number)
        assert(coords.length === 3 && coords.every(Number.isFinite))
        z.add(coords[2])
      }
      pending.push(...refs(record))
    }
    assert([...uses.values()].every((count) => count === 2))
    solids.push({
      id,
      name: solid[1],
      z: [...z].sort((a, b) => a - b),
      euler: vertices - uses.size + 2 * faces - loops,
    })
  }
  return solids
}

test('whole-part STEP keeps independent shells and recovers editable body IDs from the gallery and application', () => {
  const doc = plates()
  const part = engine.build(doc.features)!
  const expected = [
    { id: 30, name: 'Lower plate', z: [0, 6], euler: 2 },
    { id: 70, name: 'Upper plate', z: [10, 16], euler: 0 },
  ]
  for (const file of [gallery.read(443, 1), engine.step(part)]) {
    assert.deepEqual(inspect(file), expected)
    const imported = readProject(engine.importStep(file))
    assert.equal(imported.instances.length, 0)
    const first = imported.features.find((row) => row.body_id === 30)!
    first.depth = 8
    const report = engine.bodyReport(imported.features)
    assert.deepEqual(
      report.map((m) => m.id),
      [30, 70],
    )
    close(report[0].volume, 6400)
    close(report[1].volume, 4608)
    assert(imported.features.some((f) => f.cut && f.target_body === 70))
    assert.deepEqual(inspect(engine.step(engine.build(imported.features)!)), [
      { ...expected[0], z: [0, 8] },
      expected[1],
    ])
  }
})

test('six selected-body formats omit the lower plate and keep the offset and opening', () => {
  const doc = plates()
  const before = structuredClone(doc)
  const formats = {
    step: engine.importStep,
    stl: engine.importStl,
    obj: engine.importObj,
    glb: engine.importGlb,
    '3mf': engine.import3mf,
    iges: engine.importIges,
  }
  for (const [format, read] of Object.entries(formats)) {
    const bytes = engine.exportBody(doc, 70, format)
    const loaded = readProject(read(bytes))
    const part = engine.build(loaded.features)!
    assert.equal(part.topology.shells, 1)
    assert.equal(part.topology.euler, 0)
    assert(Math.abs(part.volume - 4608) < 0.001, format)
    assert(Math.abs(part.centroid[2] - 13) < 0.00001, format)
    if (format === 'step') {
      assert.deepEqual(inspect(bytes), [{ id: 70, name: 'Upper plate', z: [10, 16], euler: 0 }])
      assert.equal(loaded.name, doc.name)
    }
    if (format === 'stl') {
      const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      assert.equal(bytes.length, 84 + 50 * data.getUint32(80, true))
      const z = new Set<number>()
      let volume = 0
      for (let i = 84; i < bytes.length; i += 50) {
        const [a, b, c] = [12, 24, 36].map((offset) =>
          [0, 4, 8].map((k) => data.getFloat32(i + offset + k, true)),
        )
        for (const p of [a, b, c]) z.add(p[2])
        volume +=
          (a[0] * (b[1] * c[2] - b[2] * c[1]) +
            a[1] * (b[2] * c[0] - b[0] * c[2]) +
            a[2] * (b[0] * c[1] - b[1] * c[0])) /
          6
      }
      assert.deepEqual([Math.min(...z), Math.max(...z)], [10, 16])
      close(volume, 4608)
    }
  }
  assert.deepEqual(doc, before)
  assert.throws(() => engine.exportBody(doc, 5, 'step'))
  assert.throws(() => engine.exportBody(doc, Number.NaN, 'step'))
  assert.throws(() => engine.exportBody(doc, 30, 'bad'))
  doc.features[2].hidden = true
  assert.throws(() => engine.exportBody(doc, 70, 'stl'))
  assert.deepEqual(inspect(engine.exportBody(doc, 30, 'step')), [
    { id: 30, name: 'Lower plate', z: [0, 6], euler: 2 },
  ])
})

test('structured and flat assembly STEP keep a multi-body part together across placements', () => {
  const source = plates()
  source.features[2].name = "A '✳' \\ Ω"
  const components = [
    componentPart(source),
    componentPart({ ...empty(), name: 'Foot', features: [feature({ width: 8, length: 6, depth: 3 })] }),
  ]
  const instances = [
    { component: 1, x: 30, y: -12, z: 10, angle: 90 },
    { component: 2, x: -90, y: -30, z: 2, angle: 0 },
    { component: 1, x: 120, y: 50, z: 10, angle: 0, angle_x: 30 },
  ]
  const doc = { ...empty(), name: 'Three uses', instances, components }
  const original = engine.build(doc.features, instances, components)!
  const bytes = engine.assemblyStep(doc)
  for (const read of [engine.importStepAssembly, engine.importStep]) {
    const loaded = readProject(read(bytes))
    assert.equal(loaded.components!.length, 2)
    const [first, second, third] = loaded.instances
    assert.equal(first.component, third.component)
    assert.notEqual(first.component, second.component)
    const source = loaded.components![first.component! - 1]
    assert.equal(source.features.find((f) => f.body_id === 70)!.name, "A '✳' \\ Ω")
    assert.deepEqual(
      engine.bodyReport(source.features).map((m) => m.id),
      [30, 70],
    )
    const restored = engine.build(loaded.features, loaded.instances, loaded.components)!
    close(restored.volume, original.volume)
    close(restored.area, original.area)
    original.centroid.forEach((v, i) => close(v, restored.centroid[i]))
    assert.equal(restored.topology.shells, 5)
  }
})

test('patterned pieces share a stable ID and analytic bodies retain their surfaces', () => {
  const fs = [
    feature({ body_id: 49, width: 4, length: 5, depth: 3, nx: 3, dx: 12 }),
    feature({ body_id: 22, shape: 1, width: 10, depth: 4, z: 10 }),
    feature({ target_body: 22, cut: true, through: true, shape: 1, width: 3 }),
  ]
  const bytes = engine.step(engine.build(fs)!)
  assert.equal(text(bytes).match(/CYLINDRICAL_SURFACE\(/g)?.length, 2)
  const rebuilt = readProject(engine.importStep(bytes))
  const report = engine.bodyReport(rebuilt.features)
  assert.deepEqual(
    report.map((x) => x.id),
    [49, 22],
  )
  close(report[0].volume, 180)
  close(report[1].volume, engine.bodyReport(fs)[1].volume)
  assert.equal(engine.build(rebuilt.features)!.topology.shells, 4)
  const broken = text(bytes).replace("CLOSED_SHELL('Body 49'", "CLOSED_SHELL('Body -1'")
  assert.throws(() => engine.importStep(new TextEncoder().encode(broken)))
})

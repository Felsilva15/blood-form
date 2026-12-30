import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { galleryKernel } from '../src/gallery-bridge.ts'
import {
  componentPart,
  empty,
  feature,
  readProject,
  removeFeature,
  swapFeatures,
  type Feature,
} from '../src/project.ts'

const wasm = await readFile(new URL('../src/bloodform.wasm', import.meta.url))
const engine = await startEngine(wasm)
const gallery = await galleryKernel(wasm)
const plates = new TextDecoder().decode(gallery.read(443, 3))
const reopen = (doc: unknown) => readProject(JSON.stringify(doc))
const volumes = (features: Feature[]) =>
  engine.bodyReport(features).map(({ id, source, volume }) => [id, source, Number(volume.toFixed(8))])

test('selective plates keep body IDs and individual volumes through rollback, suppression, move and reload', () => {
  const doc = readProject(plates)
  assert.deepEqual(JSON.parse(plates), JSON.parse(JSON.stringify(doc)))
  assert.equal(doc.name, 'Selective tooling plates')
  const rows = doc.features
  assert.deepEqual(volumes(rows), [
    [30, 2, 4800],
    [70, 3, 4608],
  ])
  assert.deepEqual(volumes(rows.slice(0, 3)), [
    [30, 2, 4800],
    [70, 3, 4800],
  ])
  const part = engine.build(rows)!
  assert.equal(part.volume, 9408)
  assert.equal(part.topology.shells, 2)
  assert.equal(part.topology.euler, 2)
  assert.match(new TextDecoder().decode(engine.step(part)), /CLOSED_SHELL/)
  rows[2].hidden = true
  assert.deepEqual(volumes(rows), [[30, 2, 4800]])
  assert(engine.build(rows)!.inactive.has(3))
  rows[2].hidden = false
  rows[1].depth = 8
  const moved = reopen(engine.timeline(doc, [2], { after: 4 }).doc)
  assert.deepEqual(volumes(moved.features), [
    [70, 2, 4608],
    [30, 4, 6400],
  ])
  assert.equal(moved.features[2].target_body, 70)
  assert.equal(moved.features[3].profile, 1)
  assert(Math.abs(engine.build(moved.features)!.volume - 11008) < 1e-8)
  swapFeatures(rows, 1, 2)
  assert.deepEqual(volumes(reopen(doc).features), [
    [70, 2, 4608],
    [30, 3, 6400],
  ])
  assert.throws(() => removeFeature(doc, 1), /targeting this body/)
  assert.throws(() => engine.timeline(doc, [4], { after: 1 }), /after the creator/)
})

test('new, add, cut and intersect operate on a specific body and keep earlier unscoped stock intact', () => {
  const rows = [
    feature({ width: 20, length: 15, depth: 5 }),
    feature({ body_id: 32, width: 20, length: 15, z: 10, depth: 5 }),
    feature({ sketch: true, width: 10, length: 6 }),
  ]
  const apply = (params: Partial<Feature>) =>
    reopen({ ...empty(), features: rows.concat(feature({ target_body: 32, profile: 3, ...params })) })
      .features
  assert.deepEqual(volumes(apply({ z: 15, depth: 2 })), [
    [0, 0, 1500],
    [32, 2, 1620],
  ])
  assert.deepEqual(volumes(apply({ z: 15, depth: 2, cut: true })), [
    [0, 0, 1500],
    [32, 2, 1380],
  ])
  assert.deepEqual(volumes(apply({ through: true, cut: true })), [
    [0, 0, 1500],
    [32, 2, 1200],
  ])
  assert.deepEqual(volumes(apply({ depth: 20, intersect: true })), [
    [0, 0, 1500],
    [32, 2, 300],
  ])
  const legacy = { ...empty(), features: [rows[0]] }
  const reopened = reopen(legacy)
  assert.deepEqual(reopened, legacy)
  assert.equal(engine.build(reopened.features)!.volume, 1500)
  assert(!JSON.stringify(reopened).includes('body_id'))
})

test('body references cannot silently bind to an unrelated target on import, move or paste', () => {
  const doc = readProject(plates)
  for (const id of [0, -1, 2.5, 2 ** 32, 30, '4', null]) {
    const bad = JSON.parse(plates)
    bad.features[2].body_id = id
    assert.throws(() => reopen(bad))
  }
  for (const change of [
    { target_body: 5 },
    { body_id: 99, target_body: 70 },
    { body_id: 99, target_body: undefined },
  ]) {
    const bad = structuredClone(doc)
    Object.assign(bad.features[3], change)
    assert.throws(() => reopen(bad))
    assert.throws(() => engine.build(bad.features))
  }
  const clipboard = { features: doc.features, sameTab: false }
  assert.throws(() => engine.timeline(doc, [4], { clipboard }), /creator/)
  const pasted = reopen(engine.timeline(doc, [1, 3, 4], { clipboard, offset: { x: 60, y: 0, z: 0 } }).doc)
  const copy = pasted.features[5]
  assert(copy.body_id && ![30, 70].includes(copy.body_id))
  assert.equal(pasted.features[6].target_body, copy.body_id)
  assert.deepEqual(volumes(pasted.features), [
    [30, 2, 4800],
    [70, 3, 4608],
    [copy.body_id, 6, 4608],
  ])
  assert.equal(engine.build(pasted.features)!.topology.shells, 3)
  doc.features[1].depth = 10
  assert.throws(() => engine.build(doc.features), /touching/)
  assert.throws(() => engine.bodyReport(doc.features))
})

test('per-body reports can grow beyond the initial transport buffer without truncation', () => {
  const features = Array.from({ length: 32 }, (_, index) =>
    feature({ body_id: index + 1, x: index * 25, width: 10, length: 6, depth: 2 }),
  )
  const report = engine.bodyReport(features)
  assert.equal(report.length, 32)
  assert.deepEqual(report.at(-1), {
    id: 32,
    source: 32,
    volume: 120,
    area: 184,
    centroid: { x: 775, y: 0, z: 1 },
  })
})

test('an external Combine tool can reuse the same local ID without cutting both plates', () => {
  const doc = readProject(plates)
  const tool = componentPart({
    ...empty(),
    name: 'Punch',
    features: [feature({ width: 8, length: 4, depth: 20, body_id: 70 })],
  })
  doc.features[3] = feature({
    name: 'Punch upper',
    shell_kind: 24,
    operand: tool,
    cut: true,
    target_body: 70,
  })
  const rows = reopen(doc).features
  assert.deepEqual(volumes(rows), [
    [30, 2, 4800],
    [70, 3, 4608],
  ])
  assert.equal(engine.build(rows)!.topology.shells, 2)
  assert.throws(() => reopen({ ...doc, features: [{ ...rows[3], target_body: undefined, body_id: 1 }] }))
})

test('component creation, parameter changes and drawings preserve the two plate heights and upper opening', () => {
  const doc = readProject(plates)
  for (const depth of [6, 8]) {
    doc.features[1].parameters = 'depth = ' + depth
    const features = engine.resolveParameters(doc.features)
    const volume = 800 * depth + 4608
    const component = componentPart({ ...doc, features })
    const instances = [{ x: 50, y: 0, z: 0, angle: 0, component: 1 }]
    const saved = reopen({ ...empty(), components: [component], instances })
    const copied = saved.components![0]
    assert.deepEqual(volumes(copied.features), [
      [30, 2, 800 * depth],
      [70, 3, 4608],
    ])
    const asm = engine.build([], saved.instances, saved.components)!
    assert(Math.abs(asm.volume - volume) < 1e-7)
    assert.equal(asm.topology.shells, 2)
    const step = engine.step(engine.build(features)!)
    const data = new TextDecoder().decode(step)
    assert.equal(data.match(/MANIFOLD_SOLID_BREP\(/g)?.length, 2)
    assert.doesNotMatch(data, /NaN|Infinity/)
    const restored = readProject(engine.importStep(step))
    const back = engine.build(
      restored.features,
      restored.instances.length ? restored.instances : undefined,
      restored.components,
    )!
    assert.equal(back.topology.shells, 2)
    assert(Math.abs(back.volume - volume) < 1e-7)

    // Inspect the emitted DXF pairs, independently of the projection implementation.
    const front = new TextDecoder()
      .decode(engine.drawingDxf(features))
      .split('\n0\nLINE\n')
      .filter((line) => line.includes('\n8\nFRONT_'))
    const levels = (layer: string) =>
      [
        ...new Set(
          front
            .filter((line) => line.includes(layer))
            .flatMap((line) =>
              [20, 21].map((key) => Number(line.split('\n' + key + '\n')[1].split('\n')[0])),
            ),
        ),
      ].sort((a, b) => a - b)
    assert.deepEqual(levels('FRONT_VISIBLE'), [0, depth, 10, 16])
    assert.deepEqual(levels('FRONT_HIDDEN'), [10, 16])
  }
})

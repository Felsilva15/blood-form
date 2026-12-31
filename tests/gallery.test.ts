import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { readProject } from '../src/project.ts'

const wasm = await readFile(new URL('../src/bloodform.wasm', import.meta.url))
const kernel = await galleryKernel(wasm)
const engine = await startEngine(wasm)
const decoder = new TextDecoder()

test('compiled Blood runs the gallery and rejects an out-of-range case', () => {
  assert.equal(kernel.count, 468)
  assert.equal(JSON.parse(decoder.decode(kernel.read(1, 0))).title, reports[1].row.title)
  assert.throws(() => kernel.read(kernel.count, 0))
  assert.throws(() => kernel.read(0, 4))
})

// This is an ABI and file round-trip check. All case-specific geometry,
// including the expected failures, is exercised in kernel/gallery/.
const reports = [...kernel.batches()].flatMap(({ rows, views }) =>
  rows.map((row, i) => ({ row, view: views[i] })),
)
for (const [id, { row, view }] of reports.entries()) {
  test('Gallery / ' + row.title, () => {
    assert.notEqual(row.status, 'fail', row.note)
    assert.equal(!!view, row.preview)
    if (row.title === 'Wrapped inspection band') assert.equal(view?.sectionLines?.length, 1)
    if (row.solid) {
      assert.equal(row.centroid.length, 3)
      assert.ok(row.centroid.every(Number.isFinite))
      assert.ok(row.voids >= 0 && row.voids < row.shells)
    }
    assert.doesNotThrow(() => JSON.parse(row.recipe))
    if (row.editable) {
      const text = decoder.decode(kernel.read(id, 3))
      const doc = readProject(text)
      assert.equal(doc.name, row.title)
      assert.deepEqual(JSON.parse(JSON.stringify(doc)), JSON.parse(text))
      if (row.solid) {
        // Use the workbench entry point. The gallery runner may have a
        // different path for its source operands and its saved v1 project.
        assert.equal(!!doc.start_in_assembly, row.assembly)
        const part = engine.build(
          doc.features,
          doc.start_in_assembly ? doc.instances : undefined,
          doc.components,
          doc.material,
        )
        assert(part)
        const measured = part.analytic ?? part
        assert.equal(part.topology.shells, row.shells)
        assert.equal(part.topology.voids, row.voids)
        assert.equal(part.topology.euler, row.euler)
        assert.ok(Math.abs(measured.volume - row.volume) < 1e-6, 'volume changed on reopen')
        assert.ok(Math.abs(measured.area - row.area) < 1e-6, 'area changed on reopen')
        measured.centroid.forEach((p, i) =>
          assert.ok(Math.abs(p - row.centroid[i]) < 1e-6, 'centroid changed on reopen'),
        )
      }
    }
    if (row.sheet) {
      const file = kernel.read(id, 1)
      const text = decoder.decode(file)
      assert.match(text, /=OPEN_SHELL\(/)
      assert.doesNotMatch(text, /CLOSED_SHELL/)
      // A STEP-only example can still become an editable support. Check that
      // importing it and exporting the result preserves the trimmed topology.
      const { features } = readProject(engine.importStep(file))
      assert.equal(engine.build(features), null)
      const rebuilt = engine.sheetStep(features, features.length - 1)
      const round = decoder.decode(rebuilt)
      for (const entity of ['OPEN_SHELL', 'ADVANCED_FACE', 'EDGE_LOOP', 'ORIENTED_EDGE']) {
        assert.equal(round.split('=' + entity + '(').length, text.split('=' + entity + '(').length, entity)
      }
      assert.equal(engine.build(readProject(engine.importStep(rebuilt)).features), null)
    }
  })
}

test('compiled gallery exposes the complete catalog and only valid downloads', () => {
  const rows = reports.map((r) => r.row)
  assert.equal(new Set(rows.map((row) => row.title)).size, 468)
  assert.equal(rows.filter((row) => row.status === 'pass').length, 432)
  assert.equal(rows.filter((row) => row.status === 'refused').length, 36)
  assert.equal(rows.filter((row) => row.editable).length, 332)
  assert.equal(rows.filter((row) => row.solid).length, 360)
  assert.equal(rows.filter((row) => row.sheet).length, 62)
  assert.equal(rows.filter((row) => row.surface && !row.sheet).length, 10)
  const sheet = rows.findIndex((row) => row.sheet && !row.editable)
  assert.throws(() => kernel.read(sheet, 2))
  assert.throws(() => kernel.read(sheet, 3))
  const preview = rows.findIndex((row) => row.surface && !row.sheet)
  assert.throws(() => kernel.read(preview, 1))
  const refusal = rows.findIndex((row) => row.status === 'refused' && row.preview)
  for (const kind of [1, 2, 3]) assert.throws(() => kernel.read(refusal, kind))
})

test('only gallery sheets with a feature history also download a replayable project', () => {
  const sheets = reports.flatMap(({ row }, id) => (row.sheet && row.editable ? [id] : []))
  assert.equal(sheets.length, 29)
  for (const id of sheets) {
    const doc = readProject(decoder.decode(kernel.read(id, 3)))
    const last = doc.features.length - 1
    const source = engine.build(doc.features)
    if (doc.features[last].datum === 63) {
      assert(source)
      const previous = engine.build(doc.features.slice(0, last))!
      assert.equal(source.volume, previous.volume)
      assert.deepEqual(source.topology, previous.topology)
    } else assert.equal(source, null)
    const surfaces =
      doc.features[last].datum === 21 ? engine.planarSheets(doc.features) : engine.patchWires(doc.features)
    assert.equal(surfaces.at(-1)?.index, last)
    const step = decoder.decode(engine.sheetStep(doc.features, last))
    assert.match(step, /=OPEN_SHELL\(/)
    assert.doesNotMatch(step, /CLOSED_SHELL/)
    assert.throws(() => kernel.read(id, 2))
  }
})

// Every solid must reopen through the editable reader, including future
// examples. Structured exports also exercise their component graph.
const flatStep = reports.flatMap(({ row }, id) => (row.solid ? [id] : []))
const assemblyStep = flatStep.filter((id) => reports[id].row.assembly)

for (const [kind, ids] of [
  ['solid', flatStep],
  ['assembly', assemblyStep],
] as const) {
  test('round-trip every gallery STEP ' + kind + ' through the workbench reader', () => {
    assert.equal(ids.length, kind === 'assembly' ? 45 : 360)
    for (const id of ids) {
      const { row } = reports[id]
      const label = kind + ' ' + row.title
      assert.ok(row.solid, label)
      let text: string
      if (kind === 'assembly') {
        assert.ok(row.assembly, label)
        const doc = readProject(decoder.decode(kernel.read(id, 3)))
        text = engine.importStepAssembly(engine.assemblyStep(doc))
      } else {
        text = engine.importStep(kernel.read(id, 1))
      }
      for (let pass = 0; pass < 2; pass++) {
        const restored = readProject(JSON.stringify(readProject(text)))
        const part = engine.build(
          restored.features,
          restored.start_in_assembly ? restored.instances : undefined,
          restored.components,
          restored.material,
        )
        assert.ok(part, label)
        assert.equal(part.topology.shells, row.shells, label)
        assert.equal(part.topology.voids, row.voids, label)
        assert.equal(part.topology.euler, row.euler, label)
        const measures = part.analytic ?? part
        assert.ok(Math.abs(measures.volume - row.volume) <= 1e-8 * row.volume, label + ' volume')
        assert.ok(Math.abs(measures.area - row.area) <= 1e-8 * row.area, label + ' area')
        measures.centroid.forEach((value, i) =>
          assert.ok(Math.abs(value - row.centroid[i]) <= 1e-7, label + ' centroid'),
        )
        if (pass === 0) {
          text =
            kind === 'assembly'
              ? engine.importStepAssembly(engine.assemblyStep(restored))
              : engine.importStep(engine.step(part))
        }
      }
    }
  })
}
// These assemblies have positive material overlap in the stored binary
// coordinates. Two intended contacts cross after rounding to binary32.
const ambiguousMeshes = new Set(['Duplex valve station', 'Inclined drill jig', 'Slider interference'])

test('gallery STL files reopen without losing a shell, an internal void or a through opening', () => {
  let accepted = 0
  let skipped = 0
  for (const [id, { row }] of reports.entries()) {
    if (!row.solid) continue
    const bytes = kernel.read(id, 2)
    if (ambiguousMeshes.has(row.title)) {
      assert.throws(() => engine.importStl(bytes), /STL/, row.title)
      skipped++
      continue
    }
    const project = readProject(engine.importStl(bytes))
    const doc = readProject(JSON.stringify(project))
    const part = engine.build(
      doc.features,
      doc.start_in_assembly ? doc.instances : undefined,
      doc.components,
      doc.material,
    )
    assert.ok(part, row.title)
    assert.equal(part.topology.shells, row.shells, row.title)
    assert.equal(part.topology.voids, row.voids, row.title)
    assert.equal(part.topology.euler, row.euler, row.title)
    accepted++
  }
  assert.equal(accepted, 357)
  assert.equal(skipped, ambiguousMeshes.size)
})

// Use the original gallery mesh, including solids without a saved
// project. IGES writes planar supports, so curved analytic measures are
// not the expected measurements of the export.
test('every gallery solid exports to IGES and reopens with its original shell topology', () => {
  for (const id of flatStep) {
    const { row, view } = reports[id]
    assert.ok(view && 'mesh' in view, row.title)
    const data = engine.iges(view)
    const doc = readProject(JSON.stringify(readProject(engine.importIges(data))))
    const part = engine.build(
      doc.features,
      doc.start_in_assembly ? doc.instances : undefined,
      doc.components,
      doc.material,
    )
    assert.ok(part, row.title)
    assert.equal(part.topology.shells, row.shells, row.title)
    assert.equal(part.topology.voids, row.voids, row.title)
    assert.equal(part.topology.euler, row.euler, row.title)
    for (const side of ['min', 'max'] as const) {
      view.box[side].forEach((v, i) => assert.ok(Math.abs(part.box[side][i] - v) < 1e-7, row.title))
    }
  }
})

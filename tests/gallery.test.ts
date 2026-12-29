import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { readProject } from '../src/project.ts'

const wasm = await readFile(new URL('../src/bloodform.wasm', import.meta.url))
const kernel = await galleryKernel(wasm)
const decoder = new TextDecoder()

test('compiled Blood runs the gallery and rejects an out-of-range case', () => {
  assert.equal(kernel.count, 217)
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
    assert.doesNotThrow(() => JSON.parse(row.recipe))
    if (row.editable) {
      const text = decoder.decode(kernel.read(id, 3))
      const doc = readProject(text)
      assert.equal(doc.name, row.title)
      assert.deepEqual(JSON.parse(JSON.stringify(doc)), JSON.parse(text))
    }
    if (row.sheet) {
      const text = decoder.decode(kernel.read(id, 1))
      assert.match(text, /=OPEN_SHELL\(/)
      assert.doesNotMatch(text, /CLOSED_SHELL/)
    }
  })
}

test('compiled gallery exposes the complete catalog and only valid downloads', () => {
  const rows = reports.map((r) => r.row)
  assert.equal(new Set(rows.map((row) => row.title)).size, 217)
  assert.equal(rows.filter((row) => row.status === 'pass').length, 183)
  assert.equal(rows.filter((row) => row.status === 'refused').length, 34)
  assert.equal(rows.filter((row) => row.editable).length, 83)
  assert.equal(rows.filter((row) => row.solid).length, 140)
  assert.equal(rows.filter((row) => row.sheet).length, 33)
  assert.equal(rows.filter((row) => row.surface && !row.sheet).length, 10)
  const sheet = rows.findIndex((row) => row.sheet)
  assert.throws(() => kernel.read(sheet, 2))
  assert.throws(() => kernel.read(sheet, 3))
  const preview = rows.findIndex((row) => row.surface && !row.sheet)
  assert.throws(() => kernel.read(preview, 1))
  const refusal = rows.findIndex((row) => row.status === 'refused' && row.preview)
  for (const kind of [1, 2, 3]) assert.throws(() => kernel.read(refusal, kind))
})

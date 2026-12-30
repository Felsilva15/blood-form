import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const a = feature({ name: 'Foot', width: 70, length: 32, depth: 4 })
const b = feature({ name: 'Rim', sketch: true, width: 8, length: 12, x: -18, z: 4 })
const c = feature({ name: 'Jaw', profile: 2, depth: 8 })
const doc = { ...empty(), features: [a, b, c] }
const clipboard = { features: doc.features, sameTab: true }
const round = (d: unknown) => readProject(JSON.stringify(d))

test('history paste preserves the original and copies a translated sketch and its extrusion exactly once', () => {
  const before = structuredClone(doc)
  const result = cad.timeline(doc, [3, 2], { clipboard, offset: { x: 36, y: 0, z: 0 }, folder: 'Other jaw' })
  assert.deepEqual(doc, before)
  assert.equal(result.index, 4)
  const { features } = round(result.doc)
  assert.equal(features[3].x, 18)
  assert.equal(features[4].profile, 4)
  assert.equal(features[3].folder, 'Other jaw')
  const part = cad.build(features)!
  assert.equal(part.topology.euler, 2)
  assert(Math.abs(part.volume - (70 * 32 * 4 + 2 * 8 * 12 * 8)) < 1e-8)
  assert.match(new TextDecoder().decode(cad.step(part)), /CLOSED_SHELL/)
  features[3].width = 10
  assert(Math.abs(cad.build(features)!.volume - part.volume - 192) < 1e-8)
  assert.equal(features[1].width, 8)
})
test('pasting into a different part remaps internal links and rejects ambiguous external parents', () => {
  const copy = { ...clipboard, sameTab: false }
  const f = cad.timeline(empty(), [3, 2], { clipboard: copy })
  assert.equal(f.doc.features[1].profile, 1)
  assert(Math.abs(cad.build(round(f.doc).features)!.volume - 768) < 1e-8)
  assert.throws(() => cad.timeline(doc, [3], { clipboard: copy }), /earlier reference/)
  assert.equal(cad.timeline(doc, [3], { clipboard }).doc.features.at(-1)!.profile, 2)
  const changed = structuredClone(doc)
  changed.features[1].width++
  assert.throws(() => cad.timeline(changed, [3], { clipboard }), /earlier reference/)
  assert.throws(() => cad.timeline(doc, [3], { clipboard, offset: { x: 1, y: 0, z: 0 } }), /cannot move/)
})
test('stable move maps profile, drawing and named configuration links even with repeated labels', () => {
  const annotation = { axis: 0, from: 4, to: 5, upper: 0.03, lower: 0.01 }
  const drawing = {
    name: 'Dimensions',
    paper: 'A4',
    revision: 'A',
    scale: 0.5,
    dimensions: true,
    hidden: false,
    assembly: false,
    annotation,
  }
  const override = { feature: 3, hidden: false, parameters: '', dimensions: { depth: 6 } }
  const project = round({
    ...doc,
    features: [
      a,
      b,
      c,
      feature({ name: 'Datum', datum: 3, x: 1 }),
      feature({ name: 'Datum', datum: 3, x: 3 }),
    ],
    drawing_sheets: [drawing],
    configurations: [{ name: 'Low', overrides: [override] }],
  })
  const result = round(cad.timeline(project, [5, 4], { after: 1 }).doc)
  assert.deepEqual(result.drawing_sheets![0].annotation, { ...annotation, from: 2, to: 3 })
  assert.equal(result.configurations![0].overrides[0].feature, 5)
  assert.equal(result.features[4].profile, 4)
  assert.equal(result.features[1].x, 1)
  assert.equal(result.features[2].x, 3)
  assert.equal(cad.build(result.features)!.volume, cad.build(project.features)!.volume)
  assert.throws(() => cad.timeline(project, [2], { after: 3 }), /must stay after/)
  assert.throws(() => cad.timeline(project, [3], { after: 1 }), /must stay after/)
  assert.equal(project.features[2].profile, 2)
})
test('a copied placement cannot silently override the requested offset with a parameter', () => {
  const clip = { features: [feature({ parameters: 'x = 2', x: 2 })], sameTab: false }
  assert.throws(
    () => cad.timeline(empty(), [1], { clipboard: clip, offset: { x: 9, y: 0, z: 0 } }),
    /parameter/,
  )
})

test('repeated copies do not capture like-named variables or change assignment targets, units, exponents or t', () => {
  const base = feature({ parameters: 'let width = 7\nlet width_copy = 2\nlet mm = 4\nlet t = 5\nlet e = 3' })
  const wave = feature({
    datum: 62,
    equation_x: 'width*mm*t',
    equation_y: 't*1e-2+e',
    parameters: 'let width = 32\nlet e = 3\nlet mm = 8\nlet t = 9',
  })
  const source = [wave, feature({ x: 100, parameters: 'width = width + mm + e + t' })]
  const clip = { features: source, sameTab: false }
  const first = cad.timeline({ ...empty(), features: [base] }, [2, 1], { clipboard: clip }).doc
  assert.equal(first.features[1].equation_x, 'width_copy2*mm*t')
  assert.equal(first.features[1].equation_y, 't*1e-2+e_copy')
  assert.equal(first.features[2].parameters, 'width = width_copy2 + mm_copy + e_copy + t_copy')
  assert.equal(first.features[2].width, 52)
  const second = cad.timeline(round(first), [2, 1], { clipboard: clip }).doc
  assert.equal(second.features[3].equation_x, 'width_copy3*mm*t')
  assert.equal(second.features[4].width, 52)
  assert.doesNotThrow(() => cad.build(round(second).features))
  assert.throws(
    () => cad.timeline({ ...empty(), features: [base] }, [2], { clipboard: clip }),
    /parameter.*step 1/,
  )
})

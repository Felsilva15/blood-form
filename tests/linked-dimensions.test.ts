import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { empty, feature, readProject } from '../src/project.ts'

const wasm = await readFile(new URL('../src/bloodform.wasm', import.meta.url))
const gallery = await galleryKernel(wasm)
const cad = await startEngine(wasm)
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes)
const ramp = () => readProject(text(gallery.read(462, 3)))
const stop = () => readProject(text(gallery.read(463, 3)))
const near = (value: number, expected: number) =>
  assert(Math.abs(value - expected) < 1e-6, value + ' vs ' + expected)

test('Projected angle, offset and unit-bearing references survive source edits, history and STEP exchange', () => {
  const doc = ramp()
  const original = doc.features
  assert.equal(cad.analyzeSketchLink(original, 2).degrees, 1)
  const rank = cad.analyzeSketchLink(original, 3)
  assert.equal(rank.rank, 8)
  assert.equal(rank.degrees, 0)
  near(original[4].depth, 6.35)
  const full = cad.build(original)!
  near(full.volume, 20 * (12 + 10 / Math.sqrt(3)) * 6.35)
  near(cad.build(readProject(cad.importStep(cad.step(full))).features)!.volume, full.volume)
  const reordered = cad.timeline(doc, [2], { after: 0 }).doc
  const copy = readProject(JSON.stringify(reordered))
  near(cad.build(copy.features)!.volume, full.volume)
  assert.equal(copy.features[2].reference_b, 1)
  for (const angle of [-15, 0, 20, 30]) {
    const f = structuredClone(original)
    f[1].parameters = 'let rise = 0.2 cm\nwidth = 24 mm'
    f[1].y = 8
    f[3].parameters = 'angle = ' + angle + ' deg'
    const saved = readProject(JSON.stringify({ ...doc, features: cad.resolveParameters(f) }))
    const result = cad.resolveSketches(saved.features)
    const leg = 20 * Math.tan((angle * Math.PI) / 180)
    near(result[3].path[3].y, 9)
    near(result[3].path[2].y, 9 + leg)
    near(result[3].angle, 0)
    near(saved.features[2].sketch_offset, 2)
    near(saved.features[3].angle, angle)
    near(cad.build(saved.features)!.volume, 20 * (15 + leg / 2) * 6.35)
    assert.ok(cad.outline(result[2], 0).length === 12)
    assert.ok(cad.outline(result[3], 0).length === 12)
    assert.match(text(cad.dxf(result[3])), /LWPOLYLINE/)
  }
})

test('Tangencies choose the side of the directed target edge and enforce finite contacts on every solve', () => {
  const rows = stop().features
  for (const k of [11, 12]) {
    for (const x of [-10, 0, 9.8, 10]) {
      const fs = [
        rows[0],
        { ...rows[1], x, parameters: 'width = 1cm' },
        { ...rows[2], sketch_link: k },
        rows[3],
      ]
      const h = k === 11 ? 5 : -5
      const result = cad.resolveSketches(fs)[2]
      near(result.path[2].y, h)
      near(result.path[3].y, h)
      near(cad.build(fs)!.volume, 20 * (6 + h) * 5)
      assert.equal(cad.analyzeSketchLink(fs, 2).degrees, 0)
    }
  }
  for (const gauge of [
    { ...rows[1], x: 10.01 },
    { ...rows[1], support: 2 },
  ]) {
    const fs = [rows[0], gauge, rows[2], rows[3]]
    assert.throws(() => cad.build(fs))
    assert.throws(() => cad.resolveSketches(fs))
    assert.throws(() => cad.analyzeSketchLink(fs, 2))
  }
  assert.throws(() =>
    readProject(JSON.stringify({ ...stop(), features: [rows[0], rows[1], { ...rows[2], sketch_link: 13 }] })),
  )
})

test('Unit suffixes, declaration names and constraints retain distinct meanings when copied', () => {
  const base = feature({ parameters: 'let mm = 1' })
  const seed = feature({
    x: 50,
    parameters: 'let mm = 2\nwidth = mm * 10 mm\nlength = sqrt(0.04 m * 1 cm)\ndepth = 1 inch * cos(60deg)',
  })
  const clipboard = { features: [seed], sameTab: false }
  const copy = cad.timeline({ ...empty(), features: [base] }, [1], { clipboard }).doc.features[1]
  assert.match(copy.parameters!, /width = mm_copy \* 10 mm/)
  near(copy.width, 20)
  near(copy.length, 20)
  near(copy.depth, 12.7)
  const fs = stop().features
  const r = fs[0]
  const constraint = feature({
    ...r,
    parameters: 'length_1_2 = 2 cm\nangle_1_2 = 0 deg',
    constraints: [
      { kind: 5, a: 0 },
      { kind: 3, a: 0, b: 1, value: 10 },
      { kind: 4, a: 0, b: 1, value: 30 },
    ],
  })
  const resolved = cad.resolveParameters([constraint])[0]
  const rules = resolved.constraints!
  assert.equal(rules[1].value, 20)
  assert.equal(rules[2].value, 0)
  assert.throws(() => cad.resolveParameters([{ ...constraint, parameters: 'length_1_2 = 2rad' }]))
  assert.throws(() => cad.resolveParameters([{ ...constraint, parameters: 'angle_1_2 = 1 ft' }]))
  const quarter = feature({
    parameters: 'let mm = 20\nwidth = (1 / 4) in\nlength = (mm / 2) mm\ndepth = sin((pi / 6) rad)*2mm',
  })
  const fraction = cad.timeline({ ...empty(), features: [base] }, [1], {
    clipboard: { features: [quarter], sameTab: false },
  }).doc.features[1]
  assert.match(fraction.parameters!, /length = \(mm_copy \/ 2\) mm/)
  near(fraction.width, 6.35)
  near(fraction.length, 10)
  near(fraction.depth, 1)
  const pair = feature({ parameters: 'nx = 1 ft / 6 in' })
  assert.equal(cad.resolveParameters([pair])[0].nx, 2)
  assert.throws(() => cad.resolveParameters([{ ...pair, parameters: 'nx = 1 ft / 6.001 in' }]))
  const cube = feature({ parameters: 'width = 0.1 m\nlength = 10 in\ndepth = 1 ft / 12' })
  near(cad.build([cube])!.volume, 100 * 254 * 25.4)
})

test('A contradictory offset or angle, cyclic name or incompatible unit leaves the valid design unchanged', () => {
  const rows = ramp().features
  const good = JSON.stringify(rows)
  const before = cad.build(rows)!
  const conflict = structuredClone(rows)
  conflict[0].constraints!.push({ kind: 1, a: 2, b: 3 })
  assert.throws(() => cad.build(conflict), /conflict/)
  const second = rows[2]
  const redundant = [...rows.slice(0, 3), { ...second, reference: 3, parameters: 'sketch_offset = 2mm' }]
  assert.throws(() => cad.analyzeSketchLink(redundant, 3))
  for (const parameters of [
    'let a = b\nlet b = a\ndepth = a',
    'depth = 2mm + 1rad',
    'depth = min(3cm, 1deg)',
    'depth = 2mm * 2mm',
    'depth = sqrt(5 cm)',
    'depth = 4 mil',
    'depth = sin(1mm)',
  ]) {
    const fs = [...rows.slice(0, 4), { ...rows[4], parameters }]
    assert.throws(() => cad.resolveParameters(fs), /parameter/)
    assert.throws(() => cad.build(fs), /parameter/)
  }
  assert.equal(JSON.stringify(rows), good)
  near(cad.build(rows)!.volume, before.volume)
})

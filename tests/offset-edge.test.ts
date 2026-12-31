import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature, type Feature } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const stock = feature({ width: 40, length: 20, depth: 10 })
const offset = feature({ name: 'Offset Edge', shell_kind: 51, reference: 1, edge: 1, thickness: 3 })
const project = (features: Feature[]) => readProject(JSON.stringify({ ...empty(), features }))
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-6, a + ' vs ' + b)
const build = (...features: Feature[]) => cad.build(project(features).features)!

test('signed offset divides the chosen face, a symmetric edit preserves both seams and the solid', () => {
  const top = [7, 10]
  const wall = [10, 7]
  for (const [row, positions] of [
    [offset, [top]],
    [{ ...offset, thickness: -3 }, [wall]],
    [{ ...offset, symmetric: true }, [top, wall]],
    [{ ...offset, parameters: 'thickness = 4' }, [[6, 10]]],
  ] as const) {
    const part = build(stock, row)
    near(part.volume, 8000)
    near(part.area, 2800)
    assert.equal(part.topology.euler, 2)
    const seams = part.edges.filter((e) => e.owner === 1)
    assert.equal(seams.length, positions.length)
    for (const [i, [y, z]] of positions.entries()) {
      const line = seams.find((e) => e.code === i + 1)!.segments
      assert.equal(line.length, 6)
      near(Math.abs(line[0] - line[3]), 40)
      for (const j of [0, 3]) {
        near(line[j + 1], y)
        near(line[j + 2], z)
      }
    }
    const step = cad.step(part)
    const imported = cad.build(readProject(cad.importStep(step)).features)!
    near(imported.volume, 8000)
    assert.equal(imported.topology.shells, 1)
    assert.equal(cad.stl(part).length, 84 + (part.mesh.triVerts.length * 50) / 3)
  }
})

test('round, linear and natural joins enclose different editable bands around a through opening', () => {
  const hole = feature({ width: 10, length: 6, through: true, cut: true })
  const press = feature({ shell_kind: 39, reference: 3, face: 1, thickness: 1 })
  // A 2 mm band along the four straight legs adds 64 mm². The four corners
  // together make a 32-sided disk, four half-squares or four full squares.
  for (const [open_face, corners] of [64 * Math.sin(Math.PI / 16), 8, 16].entries()) {
    const row = {
      ...offset,
      reference: 2,
      thickness: 2,
      open_face,
      extra_edges: [2, 3, 4].map((edge) => ({ reference: 2, edge })),
    }
    const part = build(stock, hole, row, press)
    near(part.volume, 7400 + 64 + corners)
    assert.equal(part.topology.euler, 0)
    assert.doesNotMatch(new TextDecoder().decode(cad.step(part)), /NaN|Infinity/)
    assert.throws(() => removeFeature(project([stock, hole, row]), 1), /dependent/)
  }
})

test('offsetting both sides of a circular rim keeps the analytic cylinder and editable edges', () => {
  const cylinder = { ...stock, shape: 1 }
  const rim = { ...offset, edge: 301, symmetric: true }
  const part = build(cylinder, rim)
  near(part.analytic!.volume, Math.PI * 4000)
  near(part.analytic!.area, Math.PI * 1200)
  for (const [code, expectedRadius, z] of [
    [1, 17, 10],
    [2, 20, 7],
  ]) {
    const segments = part.edges.find((e) => e.owner === 1 && e.code === code)!.segments
    assert(segments.length >= 32 * 6)
    let radius = 0
    for (let i = 0; i < segments.length; i += 3) {
      radius = Math.max(radius, Math.hypot(segments[i], segments[i + 1]))
      near(segments[i + 2], z)
    }
    near(radius, expectedRadius)
  }
})

test('mixed picks on the stock and a bore preserve the same references in either order', () => {
  const bore = feature({ shape: 1, width: 4, through: true, cut: true })
  const outer = { reference: 1, edge: 1 }
  const inner = { reference: 2, edge: 301 }
  for (const [first, second] of [
    [outer, inner],
    [inner, outer],
  ]) {
    const row = { ...offset, ...first, extra_edges: [second], thickness: 2 }
    const part = build(stock, bore, row)
    const seams = part.edges.filter((e) => e.owner === 2)
    assert.equal(seams.length, 2)
    for (const code of [1, 2]) {
      const { segments } = seams.find((edge) => edge.code === code)!
      let radius = 0
      for (let i = 0; i < segments.length; i += 3) {
        if (code === 1) near(segments[i + 1], 8)
        radius = Math.max(radius, Math.hypot(segments[i], segments[i + 1]))
        near(segments[i + 2], 10)
      }
      near(radius, code === 1 ? Math.hypot(20, 8) : 4)
    }
    const suppressed = build(stock, { ...bore, hidden: true }, row)
    assert.deepEqual([...suppressed.inactive], [2])
    near(suppressed.volume, 8000)
    for (const i of [0, 1]) assert.throws(() => removeFeature(project([stock, bore, row]), i), /dependent/)
  }
})

test('bad project references, collapsed bands and unsupported combinations fail without changing stock', () => {
  for (const delta of [
    { reference: 2 },
    { edge: 0 },
    { thickness: 0 },
    { open_face: 3 },
    { cut: true },
    { extra_edges: [{ reference: 1, edge: 1 }] },
    { extra_edges: [{ reference: 2, edge: 1 }] },
  ]) {
    const row = { ...offset, ...delta }
    assert.throws(() => project([stock, row]))
    assert.throws(() => cad.build([stock, row]))
  }
  for (const thickness of [20, -10, -21]) {
    assert.throws(() => build(stock, { ...offset, thickness }), /Offset Edge/)
  }
  assert.throws(() => build({ ...stock, shape: 1, width: 6.01 }, { ...offset, edge: 301 }), /Offset Edge/)
  near(build(stock, offset).volume, 8000)
})

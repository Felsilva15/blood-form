import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, componentPart, type Feature } from '../src/project.ts'
const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const box = (width: number, length: number, depth = 6, z = 0) =>
  feature({ name: 'Block', width, length, depth, z })
const part = (...features: Feature[]) => componentPart({ ...empty(), name: 'Tool', features })
const point = (x: number, y = 0, z = 3) => ({ x, y, z })
const sheet = box(20, 10)
const divider = part(box(4, 16, 10, -2))
const fill = feature({ name: 'Fill', shell_kind: 42, operand: divider, rail: [point(-6)] })
const reopen = (features: Feature[]) => readProject(JSON.stringify({ ...empty(), features })).features
function measure(rows: Feature[], expected: number) {
  const built = cad.build(rows)!
  assert.ok(Math.abs(built.volume - expected) < 1e-6, `${built.volume} != ${expected}`)
  assert.ok(cad.stl(built).length > 84)
  assert.match(new TextDecoder().decode(cad.step(built)), /MANIFOLD_SOLID_BREP|BREP_WITH_VOIDS/)
  return built
}

test('boundary fill resolves connectivity, edited snapshots, saved transforms, update and suppression', () => {
  const top = part(box(24, 2, 10, -2))
  const cells = { ...fill, rail: [point(-6, 3), point(7, -3)], operand_b: top }
  const rows = reopen([sheet, cells])
  assert(Object.isFrozen(rows[1].operand_b!.features))
  assert(measure(rows, 2 * 8 * 4 * 6).mesh.source.every((owner) => owner === 1))
  measure([sheet, { ...cells, hidden: true }], 1200)
  measure([sheet, { ...cells, operand_b: part(box(24, 4, 10, -2)) }], 2 * 8 * 3 * 6)
  measure([sheet, { ...fill, parameters: 'let shift = 1\nx = shift' }], 540)
  measure([sheet, { ...fill, angle: 90, operand: part(box(4, 26, 10, -2)), rail: [point(0, 3)] }], 360)
  measure([sheet, fill, { ...box(2, 2), x: -5, through: true, cut: true }], 456)
  const nested = part(sheet, fill)
  measure(reopen([sheet, { ...fill, operand: nested, rail: [point(6)] }]), 720)
})
test('fill keeps voids and islands separate and can select sealed air', () => {
  const outer = box(20, 20, 20)
  const voided = { ...box(12, 12, 12, 16), cut: true }
  const seed = { ...fill, operand: part(box(4, 4, 4, 8)) }
  measure([outer, voided, { ...seed, rail: [point(-8, 0, 10)] }], 8000 - 1728)
  measure([outer, voided, { ...seed, rail: [point(4, 0, 10)] }], 1728 - 64)
  measure([outer, voided, { ...seed, rail: [point(0, 0, 10)] }], 64)
  assert.throws(
    () => cad.build([outer, { ...voided, z: 20, depth: 16 }, { ...seed, rail: [point(4, 0, 10)] }]),
    /bounded cell/,
  )
})
test('combine selected cells by joining, cutting, or intersecting the original solid', () => {
  measure([sheet, { ...fill, keep: true, rail: [point(0, 7)] }], 1600)
  measure([sheet, { ...fill, cut: true, rail: [point(-6), point(6)] }], 240)
  measure([sheet, { ...fill, intersect: true, rail: [point(-6), point(0), point(0, 7)] }], 720)
  assert.throws(() => cad.build([sheet, { ...fill, intersect: true, rail: [point(0, 7)] }]))
  assert.throws(() => cad.build([sheet, { ...fill, cut: true, rail: [point(-6), point(0), point(6)] }]))
})
test('boundary fill rejects ambiguous cells, malformed and nested tools, and mixed modes', () => {
  for (const rail of [[point(-2)], [point(1, 2, 6)], [point(-8), point(-4)], [point(21)]])
    assert.throws(() => cad.build([sheet, { ...fill, rail }]), /bounded cell/)
  for (const row of [
    { ...fill, operand: undefined },
    { ...fill, operand_b: { ...divider, features: [] } },
    { ...fill, shell_kind: 24, operand_b: divider },
    { ...fill, rail: [] },
    { ...fill, rail: [{ ...point(0), angle: 1 }] },
    { ...fill, rail: Array(9).fill(point(-3)) },
    { ...fill, keep: true, cut: true },
    { ...fill, form: 4 },
    { ...fill, reference: 1 },
  ]) {
    assert.throws(() => cad.build([sheet, row]))
    assert.throws(() => reopen([sheet, row]))
  }
  let last = fill
  for (let i = 0; i < 4; i++) last = { ...fill, operand_b: { ...divider, features: [sheet, last] } }
  assert.throws(() => cad.build([sheet, last]))
  assert.throws(() => reopen([sheet, last]))
})

test('a selected cell replaces prior shape recognition for point queries and later bosses', () => {
  const rows = [
    sheet,
    fill,
    feature({ name: 'Inside', datum: 3, ...point(-6) }),
    feature({ name: 'Discarded', datum: 3, ...point(6) }),
  ]
  const hits = cad.classifyPoints(rows, [2, 3])
  assert.equal(hits[1], -1)
  assert.equal(hits[7], 1)
  const boss = feature({ name: 'Boss', shape: 1, width: 4, depth: 5, x: -6, z: 6 })
  measure([sheet, fill, boss], 480 + 5 * 64 * 4 * Math.sin(Math.PI / 64))
})

test('all eight disconnected cells can be selected in either order', () => {
  const mask = part({ ...box(2, 16, 10, -2), nx: 7, dx: 10 })
  const rail = Array.from({ length: 8 }, (_, i) => point(10 * i - 35))
  for (const order of [rail, [...rail].reverse()]) {
    const result = measure([box(80, 10), { ...fill, operand: mask, rail: order }], (80 - 14) * 10 * 6)
    assert.equal(result.topology.shells, 8)
  }
})

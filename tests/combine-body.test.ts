import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, componentPart } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-6, a + ' differs from ' + b)
const base = feature({ name: 'Base', width: 20, length: 12, depth: 8 })
const tool = {
  ...empty(),
  name: 'Stamp',
  features: [
    feature({ name: 'Block', width: 12, length: 10, depth: 6, x: 6, z: 1 }),
    feature({ name: 'Port', width: 4, length: 4, cut: true, through: true, x: 4 }),
  ],
}
const combine = feature({ name: 'Combine', shell_kind: 24, operand: componentPart(tool) })
const drill = feature({ name: 'Drill', cut: true, through: true, width: 2, length: 2, x: 4 })
const project = (rows: (typeof base)[]) => readProject(JSON.stringify({ ...empty(), features: rows }))

test('Combine replays a separate voided tool, preserves owner IDs and exports each operation', () => {
  const operations = [
    ['union', {}, 1920 + 624 - 504],
    ['cut', { cut: true }, 1920 - 504],
    ['intersection', { intersect: true }, 504],
  ] as const
  for (const [kind, flags, volume] of operations) {
    const rows = [base, { ...combine, ...flags }]
    const part = cad.build(project(rows).features)!
    near(part.volume, volume)
    near(cad.combine([base], tool.features, kind).volume, volume)
    assert(part.mesh.source.includes(1))
    assert(part.mesh.source.every((i) => i === 0 || i === 1))
    assert.match(new TextDecoder().decode(cad.step(part)), /MANIFOLD_SOLID_BREP/)
    assert(cad.stl(part).length > 84)
    near(
      cad.build([...rows, { ...drill, x: 8 }])!.volume,
      volume - 4 * (kind === 'union' ? 8 : kind === 'cut' ? 2 : 6),
    )
    near(cad.build([...rows, drill])!.volume, volume - (kind === 'intersection' ? 0 : 32))
  }
})
test('Tool histories are local to their own project, including expressions, nested operations and suppression', () => {
  const local = componentPart({
    ...tool,
    features: [{ ...tool.features[0], parameters: 'let side = 10\nlength = side' }, tool.features[1]],
  })
  const nested = componentPart({
    ...empty(),
    features: [base, { ...combine, operand: local, intersect: true }],
  })
  const cut = { ...combine, operand: nested, cut: true }
  const first = { ...base, parameters: 'let side = 12\nlength = side' }
  const rows = project([first, cut]).features
  near(cad.build(rows)!.volume, 1416)
  near(cad.build([...rows, feature({ transform: 1, z: 12 }), drill])!.volume, 1416 - 32)
  near(cad.build([base, { ...cut, hidden: true }])!.volume, 1920)
  assert(Object.isFrozen(rows[1].operand?.features))
  assert.equal(rows[1].operand?.features[1].operand?.name, 'Stamp')
})
test('Combine rejects absent, invalid, nested beyond four levels, or empty sources and mixed controls', () => {
  for (const f of [
    { ...combine, operand: undefined },
    { ...combine, shell_kind: 0 },
    { ...combine, operand: { ...combine.operand!, features: [] } },
    { ...combine, cut: true, intersect: true },
    { ...combine, through: true },
    { ...combine, nx: 2 },
    { ...combine, datum: 1 },
  ]) {
    assert.throws(() => project([base, f]))
    assert.throws(() => cad.build([base, f]))
  }
  let f = combine
  for (let i = 0; i < 4; i++) f = { ...combine, operand: { ...combine.operand!, features: [base, f] } }
  assert.throws(() => project([base, f]))
  assert.throws(() => cad.build([base, f]))
  assert.throws(() => cad.build([combine]))
  const far = { ...combine, operand: componentPart({ ...tool, features: [{ ...base, x: 100 }] }) }
  assert.throws(() => cad.build([base, { ...far, intersect: true }]))
  assert(cad.build([base, { ...far, cut: true }])!.inactive.has(1))
  assert.throws(() =>
    cad.build([
      base,
      { ...combine, operand: componentPart({ ...tool, features: [{ ...base, sketch: true }] }) },
    ]),
  )
})

test('the placement of a tool is driven by the parent dimensions', () => {
  const translated = { ...combine, intersect: true, parameters: 'angle = 90\nx = 0\ny = -6\nz = 0' }
  near(cad.build([base, translated])!.volume, (12 * 10 - 4 * 4) * 6)
  assert.throws(() => cad.build([base, { ...translated, parameters: 'width = 9' }]))
})

test('transformed paired cylinders, bores and lens-shaped sphere intersections keep exact STEP supports', () => {
  const drill = feature({ shape: 1, width: 10, depth: 8 })
  for (const shape of [1, 7]) {
    const target = feature({ shape, width: 20, depth: 8 })
    const source = feature({ shape, width: 12, depth: 8, x: 2 })
    for (const op of ['cut', 'intersection', 'union'] as const) {
      const f = {
        ...combine,
        operand: componentPart({ ...tool, features: [source] }),
        cut: op === 'cut',
        intersect: op === 'intersection',
        x: 6,
        angle: 90,
      }
      const ref = cad.combine([target], [{ ...source, x: 6, y: 2 }], op)
      const rows = [target, f]
      const part = cad.build(rows)!
      assert(part.analytic)
      near(part.analytic.volume, ref.analytic!.volume)
      near(part.analytic.area, ref.analytic!.area)
      for (const k of [0, 1, 2]) near(part.analytic.centroid[k], ref.analytic!.centroid[k])
      const text = new TextDecoder().decode(cad.step(part))
      assert.match(text, shape === 1 ? /CYLINDRICAL_SURFACE/ : /SPHERICAL_SURFACE/)
      const next = cad.build([...rows, feature({ x: 35, width: 2, length: 2, depth: 1 })])!
      assert.equal(next.analytic, null)
      near(next.volume, part.volume + 4)
    }
  }
  for (const x of [0, 2]) {
    const bore = { ...combine, cut: true, x, operand: componentPart({ ...tool, features: [drill] }) }
    const rows = [feature({ shape: 1, width: 20, depth: 8 }), bore]
    const part = cad.build(rows)!
    near(part.analytic!.volume, 75 * Math.PI * 8)
    const asm = cad.build(rows, [
      { x: 1, y: 2, z: 3, angle: 12 },
      { x: 40, y: 0, z: 0, angle: 0 },
    ])!
    near(asm.analytic!.volume, 150 * Math.PI * 8)
    assert.match(new TextDecoder().decode(cad.step(asm)), /CYLINDRICAL_SURFACE/)
  }
})

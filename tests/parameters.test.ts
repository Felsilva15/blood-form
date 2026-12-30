import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { feature, empty, readProject } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const close = (a: number, b: number) => assert(Math.abs(a - b) < 1e-7, a + ' vs ' + b)

test('named dimensions flow down the history, override stale values and regenerate after a change', () => {
  const base = feature({
    name: 'Stock',
    parameters: 'let span = 60\nwidth = span\nlength = span / 2\ndepth = max(2, span / 10)',
  })
  const pocket = feature({
    name: 'Opening',
    through: true,
    cut: true,
    parameters: 'let opening = span / 4\nwidth = opening\nlength = opening - 5\nx = span / 8',
  })
  const fs = [base, pocket]
  const solid = cad.build(fs)!
  close(solid.volume, (60 * 30 - 15 * 10) * 6)
  assert.equal(solid.topology.euler, 0)
  const step = new TextDecoder().decode(cad.step(solid))
  assert.equal(step.match(/MANIFOLD_SOLID_BREP\(/g)?.length, 1)
  assert.doesNotMatch(step, /NaN|Infinity/)
  assert.equal(base.width, 30)
  base.parameters = base.parameters!.replace('60', '80')
  close(cad.build(fs)!.volume, (80 * 40 - 20 * 15) * 8)
  const cache = cad.resolveParameters(fs)
  assert.deepEqual(
    cache.map((f) => [f.width, f.length, f.x]),
    [
      [80, 40, 0],
      [20, 15, 10],
    ],
  )
  assert.equal(cache[0].parameters, base.parameters)
  assert.deepEqual(readProject(JSON.stringify({ ...empty(), features: cache })).features, cache)
})

test('sketch outline, linked extrusion and analytic assembly follow the same expressions', () => {
  const fs = [
    feature({
      name: 'Circle',
      shape: 1,
      sketch: true,
      parameters: 'let bore = 6\nwidth = bore * 2\nx = cos(60) * 10',
    }),
    feature({ name: 'Boss', profile: 1, parameters: 'depth = sqrt(16) + abs(-2)\nz = sin(30) * 2' }),
  ]
  const profile = cad.resolveSketches(fs)[0]
  close(profile.width, 12)
  close(profile.x, 5)
  const points = cad.outline(profile, 0)
  close(Math.max(...points.filter((_, i) => i % 3 === 0)), 11)
  const solid = cad.build(fs, [{ x: 7, y: 0, z: 1, angle: 0 }])!
  assert(solid.analytic)
  close(solid.analytic.volume, 216 * Math.PI)
  close(solid.analytic.centroid[0], 12)
  close(solid.analytic.centroid[2], 5)
  fs[0].parameters = 'width = 2'
  const step = new TextDecoder().decode(cad.step(solid))
  assert.match(step, /CYLINDRICAL_SURFACE/)
  assert.doesNotMatch(step, /NaN|Infinity/)
})

test('expressions reject undefined names, cycles, invalid functions, ambiguous bindings and unsafe inputs', () => {
  for (const parameters of [
    'width = unknown + 2',
    'let a = b\nlet b = a',
    'let value = 2\nlet value = 3',
    'width = 1 / 0',
    'width = sqrt(-1)',
    'length = 1e999',
    'width = 2+',
    'width = 1\nwidth = 2',
    'width = min(2)',
    'x = sin(1,2)',
    'width = max(1,2,3)',
    'shape = 4',
    'constructor = 3',
    'width = __proto__',
    'width = 1; alert(1)',
    'width = ' + '('.repeat(65) + '2' + ')'.repeat(65),
    'width = ' + '9 + '.repeat(150) + '1',
  ]) {
    const f = feature({ name: 'Bad', parameters })
    assert.throws(() => cad.build([f]), /Bad.*parameter|Bad.*expression/i, parameters)
    assert.throws(() => cad.resolveParameters([f]), /Bad.*parameter|Bad.*expression/i, parameters)
  }
  assert.throws(() => cad.build([feature({ parameters: 'depth = 0' })]), /0.01 mm/)
  assert.throws(() => cad.build([feature({ shape: 1, parameters: 'length = 2' })]), /parameter/i)
  assert.throws(() => cad.build([feature({ sketch: true, parameters: 'depth = 4' })]), /parameter/i)
  assert.throws(
    () => cad.build([feature({ sketch: true }), feature({ profile: 1, parameters: 'width = 4' })]),
    /parameter/i,
  )
  assert.throws(
    () => cad.build([feature({ parameters: 'let A=2' }), feature({ parameters: 'let A=4' })]),
    /parameter/i,
  )
  close(cad.build([feature({ width: 6, length: 5, depth: 4 })])!.volume, 120)
})

test('parameter grammar honors unary signs, scientific notation, precedence, constants and built-ins', () => {
  const f = feature({
    parameters:
      'let r = 1.5e1\nwidth = 2 * (r + 3)\nlength = 20 / 2 / 5 + 6\ndepth = -(-2) + 1\nx = sin(90)*pi\ny = -2 * 3 + 2',
  })
  const [row] = cad.resolveParameters([f])
  close(row.width, 36)
  close(row.length, 8)
  close(row.depth, 3)
  close(row.x, Math.PI)
  close(row.y, -4)
  close(cad.build([f])!.volume, 864)
})

test('bend dimensions resolve in the folded channel before flat pattern export', () => {
  const f = feature({
    name: 'Bracket',
    shell_kind: 22,
    width: 60,
    length: 100,
    depth: 25,
    second: 18,
    angle: 90,
    draft: 90,
    radius: 3,
    thickness: 2,
    edge_fraction: 0.4,
    parameters:
      'let stock = 2.5\nthickness = stock\nradius = stock * 2\nwidth = 25 * stock\nangle = 70\ndraft = -40\nsecond = 20\nedge_fraction = 0.33',
  })
  const [resolved] = cad.resolveParameters([f])
  assert.equal(resolved.thickness, 2.5)
  assert.equal(resolved.width, 62.5)
  assert.equal(resolved.angle, 70)
  assert.equal(resolved.draft, -40)
  assert.equal(resolved.edge_fraction, 0.33)
  assert.equal(resolved.second, 20)
  const explicit = { ...resolved, parameters: undefined }
  close(cad.build([f])!.volume, cad.build([explicit])!.volume)
  assert.deepEqual(cad.dxf(resolved), cad.dxf(explicit))
  assert.throws(() => cad.parameterValues([{ ...f, parameters: 'open_face = 3' }]), /dimension/)
})

test('pattern counts and steps regenerate in the same transaction as the source dimensions', () => {
  const base = feature({ width: 60, length: 32, depth: 5, parameters: 'let n = 3\nlet spacing = 14' })
  const hole = feature({
    cut: true,
    through: true,
    width: 6,
    length: 4,
    parameters: 'nx = n\nny = 2\ndx = spacing\ndy = spacing - 2',
  })
  const grid = [base, hole]
  close(cad.build(grid)!.volume, (60 * 32 - 6 * 4 * 6) * 5)
  const resolved = cad.resolveParameters(grid)
  assert.deepEqual([resolved[1].nx, resolved[1].ny, resolved[1].dx, resolved[1].dy], [3, 2, 14, 12])
  const radial = { ...hole, polar: true, parameters: 'nx = n * 2\ndx = 10' }
  close(cad.build([base, radial])!.volume, (60 * 32 - 6 * 4 * 6) * 5)
  const guide = feature({ shape: 1, sketch: true, width: 20 })
  const along = { ...hole, pattern_guide: 2, parameters: 'nx = n\npattern_start = 25\npattern_span = -50' }
  close(cad.build([base, guide, along])!.volume, (60 * 32 - 6 * 4 * 3) * 5)
  for (const bad of [
    { ...hole, parameters: 'nx = 1.5' },
    { ...hole, parameters: 'nx = 65' },
    { ...hole, parameters: 'ny = -1' },
    { ...radial, parameters: 'dy = 8' },
    { ...along, parameters: 'dx = 6' },
    { ...hole, parameters: 'pattern_start = 10' },
  ])
    assert.throws(() => cad.resolveParameters([base, guide, bad]))
})

test('shared dimensions rebuild linked forms, tool transforms, and shell thickness', () => {
  const outline = feature({ name: 'Inlet', sketch: true, width: 24, length: 12, parameters: 'let rise = 16' })
  const loft = feature({
    profile: 1,
    form: 3,
    parameters: 'depth = rise\noffset_x = rise / 4\nend_scale = 0.5',
  })
  const move = feature({ transform: 1, parameters: 'x = rise / 2\nangle = 90\nz = 10' })
  const scale = feature({ transform: 3, parameters: 'factor = 2\npivot_z = 10' })
  const fs = [outline, loft, move, scale]
  close(cad.build(fs)!.volume, ((24 * 12 * 16 * (1 + 0.5 + 0.25)) / 3) * 8)
  const cache = cad.resolveParameters(fs)
  assert.deepEqual(
    cache.slice(1).map((f) => [f.depth, f.factor, f.angle]),
    [
      [16, 1, 0],
      [move.depth, 1, 90],
      [scale.depth, 2, 0],
    ],
  )
  const block = feature({ width: 24, length: 12, depth: 16, parameters: 'let wall = 2' })
  const shell = feature({ shell_kind: 2, open_face: 1, parameters: 'thickness = wall' })
  close(cad.build([block, shell])!.volume, 24 * 12 * 16 - 20 * 8 * 14)
  const turn = feature({ form: 1, profile: 1, parameters: 'axis_x = -rise\nturn_degrees = 180' })
  close(
    cad.build([outline, turn])!.volume,
    cad.build([outline, { ...turn, parameters: undefined, axis_x: -16, turn_degrees: 180 }])!.volume,
  )
  const thread = feature({ form: 6, profile: 1, parameters: 'pitch = rise\nturns = 0.5\naxis_x = -rise' })
  close(
    cad.build([outline, thread])!.volume,
    cad.build([outline, { ...thread, parameters: undefined, axis_x: -16, pitch: 16, turns: 0.5 }])!.volume,
  )
  for (const bad of [
    { ...loft, parameters: 'width = 8' },
    { ...loft, form: 2, parameters: 'end_scale = 2' },
    { ...move, parameters: 'factor = 3' },
    { ...move, reference: 1, parameters: 'pivot_y = 0' },
    { ...shell, parameters: 'z = 2' },
    { ...turn, parameters: 'depth = 5' },
  ])
    assert.throws(() => cad.resolveParameters([outline, bad]))
})
test('linked arc heights regenerate sketches, extrusions and DXF from the same formula', () => {
  const path = [
    { x: -8, y: -5 },
    { x: 8, y: -5 },
    { x: 8, y: 5 },
    { x: -8, y: 5 },
  ]
  const seed = feature({ shape: 4, sketch: true, path, width: 16, length: 10, parameters: 'let rise = 5' })
  const curved = feature({
    shape: 4,
    sketch: true,
    sketch_op: 5,
    reference: 1,
    guide_edge: 2,
    parameters: 'arc_height = -rise',
  })
  const end = feature({ ...curved, reference: 2, guide_edge: 4 })
  const rows = [seed, curved, end, feature({ profile: 3, depth: 4 })]
  close(cad.build(rows)!.volume, 4 * (160 + 46 * 25 * Math.sin(Math.PI / 46)))
  const file = new TextDecoder().decode(cad.dxf(cad.resolveSketches(rows)[2]))
  assert.equal([...file.matchAll(/\n42\n1(?:\.0+)?\n/g)].length, 2)
  assert.throws(() => cad.build([seed, { ...curved, parameters: 'arc_height = -6' }]), /arc height/)
})

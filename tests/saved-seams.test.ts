import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { startQueries } from '../src/queries.ts'
import { componentPart, empty, feature, readProject, type Feature } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-6, a + ' vs ' + b)
const reopen = (features: Feature[]) => readProject(JSON.stringify({ ...empty(), features })).features
const round = (shape: number) => feature({ shape, width: 20, depth: 12, z: shape === 7 ? -10 : 0 })
const seam = (shape: number, options: Partial<Feature> = {}) =>
  feature({
    shell_kind: 24,
    operand: componentPart({ ...empty(), features: [round(shape)] }),
    x: 6,
    y: 8,
    seam_kind: 1,
    seam_size: 1.5,
    ...options,
  })
for (const shape of [1, 7])
  test(
    'editable seam on ' +
      (shape === 1 ? 'cylinder' : 'sphere') +
      ' pairs agrees with independent operations after reopen',
    () => {
      const first = round(shape)
      const second = { ...first, x: 6, y: 8 }
      for (const operation of ['union', 'cut', 'intersection'] as const)
        for (const kind of ['fillet', 'chamfer'] as const) {
          const opposite = shape === 1 ? (operation === 'cut' ? 0 : 0.8) : undefined
          const row = seam(shape, {
            seam_kind: kind === 'fillet' ? 1 : 2,
            seam_opposite: opposite,
            cut: operation === 'cut',
            intersect: operation === 'intersection',
          })
          const rows = reopen([first, row])
          assert.equal(rows[1].seam_kind, row.seam_kind)
          const part = cad.build(rows)!
          const reference = cad.combine([first], [second], operation, { kind, distance: 1.5, opposite })
          near(part.analytic!.volume, reference.analytic!.volume)
          near(part.analytic!.area, reference.analytic!.area)
          for (const i of [0, 1, 2]) near(part.analytic!.centroid[i], reference.analytic!.centroid[i])
          near(part.volume, reference.volume)
          assert.equal(part.topology.euler, 2)
          assert.equal(part.topology.shells, 1)
          assert(part.mesh.source.includes(1))
          const text = new TextDecoder().decode(cad.step(part))
          assert.match(text, shape === 1 ? /CYLINDRICAL_SURFACE/ : /SPHERICAL_SURFACE/)
          if (shape === 7 && kind === 'fillet') assert.match(text, /TOROIDAL_SURFACE/)
          assert(cad.stl(part).length > 84)
        }
    },
  )

test('saved seam validates dimensions and refuses unsuitable tools without silently falling back to sharp', () => {
  const first = round(1)
  for (const f of [
    seam(1, { seam_size: -1 }),
    seam(1, { seam_kind: 3 }),
    seam(1, { seam_kind: 0 }),
    seam(1, { seam_opposite: -0.5 }),
    { ...first, seam_kind: 1, seam_size: 1 },
  ]) {
    assert.throws(() => reopen([first, f]))
    assert.throws(() => cad.build([first, f]))
  }
  for (const f of [
    seam(1, { intersect: true, seam_size: 6 }),
    seam(1, { x: 100 }),
    seam(1, { z: 2 }),
    seam(7),
  ])
    assert.throws(() => cad.build([first, f]))
  assert.throws(() => cad.build([round(7), seam(7, { seam_opposite: 1 })]))
  near(cad.build([first, seam(1, { hidden: true })])!.analytic!.volume, 1200 * Math.PI)
})

test('a length expression drives the blend through placement, scaling, mirror, occurrence and a later material cut', () => {
  for (const shape of [1, 7]) {
    const rows = [
      round(shape),
      seam(shape, { seam_size: 1, parameters: 'let bead = 0.75\nseam_size = bead * 2' }),
    ]
    const part = cad.build(rows)!
    const exact = cad.build([round(shape), seam(shape)])!.analytic!
    near(part.analytic!.volume, exact.volume)
    const moved = [
      ...rows,
      feature({ transform: 3, factor: 2 }),
      feature({ transform: 2, dir_z: 0, dir_x: 1 }),
      feature({ transform: 1, z: 7 }),
    ]
    const scaled = cad.build(moved)!
    near(scaled.analytic!.volume, 8 * exact.volume)
    near(scaled.analytic!.area, 4 * exact.area)
    near(scaled.analytic!.centroid[0], -6)
    near(scaled.analytic!.centroid[1], 8)
    near(scaled.analytic!.centroid[2], 2 * exact.centroid[2] + 7)
    const asm = cad.build(moved, [
      { x: 1, y: 0, z: 0, angle: 0 },
      { x: 100, y: 0, z: 0, angle: 90 },
    ])!
    near(asm.analytic!.volume, 16 * exact.volume)
    assert.equal(new TextDecoder().decode(cad.step(asm)).split('MANIFOLD_SOLID_BREP').length, 3)
    const pocket = feature({ width: 2, length: 2, depth: 2, z: shape === 7 ? 1 : 4, x: 3, y: 4, cut: true })
    const after = cad.build([...rows, pocket])!
    assert.equal(after.analytic, null)
    near(after.volume, part.volume - 8)
    assert.equal(after.topology.shells, 2)
    const bore = cad.build([...rows, { ...pocket, through: true }])!
    assert.equal(bore.topology.euler, 0)
    assert(bore.volume < after.volume)
  }
})

const query = await startQueries(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
test('exact contact on convex and concave blend arcs including the axis and both sides of the join', () => {
  for (const shape of [1, 7])
    for (const intersect of [true, false]) {
      const rows = [round(shape), seam(shape, { x: 10, y: 0, seam_size: 2, intersect })]
      const c = intersect ? Math.sqrt(8 ** 2 - 25) + 2 : Math.sqrt(12 ** 2 - 25) - 2
      const z = shape === 1 ? 6 : 0
      const pt = (d: number) => ({ x: 5, y: c + d, z })
      const hits = query.solidPoints(rows, [
        pt(-0.05),
        pt(0),
        pt(0.05),
        { x: 5, y: 0, z },
        { x: 5, y: -c, z },
      ])
      for (const hit of hits) assert.equal(hit.analytic, true)
      for (const i of [0, 1, 2]) {
        near(hits[i].signedDistance, 0.05 * (i - 1))
        near(hits[i].closest.y, c)
      }
      assert.equal(hits[1].classification, 'boundary')
      assert.equal(hits[3].classification, 'inside')
      assert.equal(hits[4].classification, 'boundary')
      const cut = [round(shape), seam(shape, { x: 10, y: 0, seam_size: 2, cut: true })]
      const [body, cavity] = query.solidPoints(cut, [
        { x: -5, y: 0, z },
        { x: 2, y: 0, z },
      ])
      near(body.signedDistance, -5)
      near(cavity.signedDistance, 2)
      assert(body.analytic && cavity.analytic)
    }
})

test('arc wire distances include cap projections, outside corners and sharp corners', () => {
  const rows = [
    feature({
      shape: 4,
      width: 20,
      length: 20,
      path: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 1, y: 1 },
        { x: 0, y: 1 },
      ],
      depth: 8,
      corner_radii: [5, 0, 3, 0],
    }),
  ]
  const hits = query.solidPoints(rows, [
    { x: -8, y: -9, z: 4 },
    { x: -8.6, y: -9.8, z: 9 },
    { x: -7, y: -8, z: -1 },
    { x: -7, y: -8, z: 0.1 },
    { x: 10, y: -10, z: 8 },
  ])
  for (const hit of hits) assert(hit.analytic)
  near(hits[0].signedDistance, 0)
  near(hits[1].signedDistance, Math.SQRT2)
  near(hits[2].signedDistance, 1)
  near(hits[3].signedDistance, -0.1)
  near(hits[4].signedDistance, 0)
})

test('a finished ball works as a nested tool and a retained copy in a later Boolean', () => {
  const rows = [round(7), seam(7)]
  const original = cad.build(rows)!
  const copy = cad.build([...rows, feature({ transform: 1, x: 50, keep: true })])!
  near(copy.volume, 2 * original.volume)
  assert.equal(copy.topology.shells, 2)
  assert.equal(copy.analytic, null)
  const stock = feature({ width: 80, length: 80, depth: 80, z: -40 })
  const nested = feature({
    shell_kind: 24,
    cut: true,
    operand: componentPart({ ...empty(), features: rows }),
    angle: 37,
    x: -3,
  })
  const mold = cad.build([stock, nested])!
  near(mold.volume, 80 ** 3 - original.volume)
  assert.equal(mold.topology.voids, 1)
})

test('sphere clearance uses the exact waist of the saved blend in either order', () => {
  const alpha = 0.37,
    distance = 1.1
  for (const shape of [1, 7]) {
    const rows = [round(shape), seam(shape, { x: 10, y: 0, seam_size: 2 })]
    const probe = componentPart({ ...empty(), features: [feature({ shape: 7, width: 1, z: -0.5 })] })
    const height = Math.sqrt(12 ** 2 - 25) - 2 + distance + 0.5
    const a = shape === 1 ? 0 : alpha
    const poses = [
      { x: 0, y: 0, z: 0, angle: 0 },
      { x: 5, y: height * Math.cos(a), z: shape === 1 ? 6 : height * Math.sin(a), angle: 0, component: 1 },
    ]
    for (const i of [0, 1]) {
      const gap = cad.clearance(rows, poses, i, 1 - i, [probe])
      assert(gap.analytic)
      near(gap.distance, distance)
      near((i === 1 ? gap.second : gap.first).y, (height - distance - 0.5) * Math.cos(a))
    }
  }
})

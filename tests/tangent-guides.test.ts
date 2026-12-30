import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature, swapFeatures, type Feature } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const p = (x: number, y: number) => ({ x, y, z: 0 })
const line = feature({ datum: 39, rail: [p(0, 0), p(20, 0)] })
const path = feature({ datum: 39, rail: [p(0, 0), p(20, 0), p(20, 10)] })
const cubic = feature({ datum: 41, rail: [p(0, 0), p(10, 20), p(20, 20), p(30, 0)] })
const arc = feature({ datum: 40, rail: [p(20, 0), p(-20, 0), p(0, -20)] })
const circle = feature({ sketch: true, shape: 1, width: 12, x: 5, y: 4 })
const target = feature({ datum: 3, x: 15, y: 4 })
const pointLink = (datum: number) => feature({ datum, reference: 1, reference_b: 2 })
const project = (features: Feature[]) => readProject(JSON.stringify({ ...empty(), features }))
const xyz = (p: { x: number; y: number; z: number }) => [p.x, p.y, p.z]
function near(actual: number[], expected: number[]) {
  assert.equal(actual.length, expected.length)
  assert(Math.hypot(...actual.map((v, i) => v - expected[i])) < 1e-7, actual + ' != ' + expected)
}

test('tangent arcs use the analytical tangent at either endpoint, including under a change of plane', () => {
  const plane = feature({ datum: 5, dir_x: 1, dir_y: 2, dir_z: -3, x: 4, y: -3, z: 7 })
  for (const guide of [line, path, cubic, arc])
    for (const reverse of [false, true])
      for (const x of [12, -12]) {
        const rows = project([
          plane,
          { ...guide, reference: 1 },
          feature({ datum: 58, reference: 2, reverse, rail: [p(x, 12)] }),
        ]).features
        const source = cad.curvature(rows, 1, reverse ? 0 : 1)
        const start = cad.curvature(rows, 2, 0)
        near(xyz(start.point), xyz(source.point))
        near(
          xyz(start.axis),
          xyz(source.axis).map((a) => (reverse ? -a : a)),
        )
        near([start.k1], [1 / 12])
        const samples = cad.curvePaths(rows).at(-1)!.vertices
        assert.equal(samples.length, x > 0 ? 51 : 147)
        const bytes = cad.curveDxf(rows, 2)
        assert.match(new TextDecoder().decode(bytes), /\nARC\n/)
        const recovered = readProject(cad.importDxf(bytes)).features
        near(cad.curvePaths(recovered).at(-1)!.vertices, samples)
        const sheet = cad.sheetStep(
          [...rows, feature({ datum: 27, profiles: [3], depth: 8, dir_x: 1, dir_y: 2, dir_z: -3 })],
          3,
        )
        assert.match(new TextDecoder().decode(sheet), /RATIONAL_B_SPLINE_SURFACE/)
      }
})

test('moving a linked point updates the sweep, with remapped links and transitive suppression', () => {
  const doc = project([
    line,
    feature({ datum: 3, x: 32, y: 12 }),
    pointLink(58),
    feature({ datum: 36, reference: 3, edge_fraction: 1 }),
    feature({ sketch: true, reference: 3, width: 2, length: 4 }),
    feature({ profile: 5, form: 4, reference_c: 3 }),
  ])
  const rows = doc.features
  const verify = (radius: number) => {
    const part = cad.build(rows)!
    near([part.volume], [8 * 16 * 2 * radius * Math.sin(Math.PI / 64)])
    near(cad.frames.get(3)!.origin, [20 + radius, radius, 0])
    near(cad.frames.get(3)!.normal, [0, 1, 0])
    assert.match(new TextDecoder().decode(cad.step(part)), /CLOSED_SHELL/)
  }
  verify(12)
  swapFeatures(rows, 0, 1)
  assert.equal(rows[2].reference, 2)
  assert.equal(rows[2].reference_b, 1)
  assert.throws(() => removeFeature(doc, 0))
  assert.throws(() => removeFeature(doc, 1))
  rows[0].x = 40
  rows[0].y = 20
  verify(20)
  for (const i of [0, 1]) {
    rows[i].hidden = true
    assert.equal(cad.build(rows), null)
    assert.throws(() => cad.curveDxf(rows, 2))
    rows[i].hidden = false
    verify(20)
  }
})

test('two contact solutions follow the radius and never extrapolate a trimmed arc', () => {
  const rows = project([circle, target, pointLink(59)]).features
  for (const sign of [-1, 1]) {
    rows[2].reverse = sign === 1
    for (const radius of [3, 6, 9.99]) {
      rows[0].width = 2 * radius
      const vertices = cad.curvePaths(rows)[0].vertices
      const [x, y] = vertices
      near([x, y], [5 + radius ** 2 / 10, 4 + (sign * radius * Math.sqrt(100 - radius ** 2)) / 10])
      near([(x - 5) * (15 - x) + (y - 4) * (4 - y)], [0])
      const bytes = cad.curveDxf(rows, 2)
      const copy = readProject(cad.importDxf(bytes)).features
      near(cad.curvePaths(copy).at(-1)!.vertices, vertices)
    }
  }
  rows[0] = feature({ datum: 40, rail: [p(11, 4), p(5, 10), p(-1, 4)] })
  near(cad.curvePaths(rows)[1].vertices, [8.6, 8.8, 0, 15, 4, 0])
  rows[2].reverse = false
  assert.throws(() => cad.build(rows), /outside the arc/)
  rows[0].reverse = true
  near(cad.curvePaths(rows)[1].vertices, [8.6, 8.8, 0, 15, 4, 0])
})

test('a tangent at an offset arc seam supports another arc and a path pattern', () => {
  const rows = project([
    arc,
    feature({ datum: 52, reference: 1, z: 2 }),
    feature({ datum: 59, reference: 2, rail: [p(25, 0)] }),
    feature({ datum: 58, reference: 3, rail: [p(10, 10)] }),
  ]).features
  near(cad.curvePaths(rows)[2].vertices, [18, 0, 0, 18, 25, 0])
  near(xyz(cad.curvature(rows, 3, 1).point), [8, 35, 0])
  const stamps = feature({ width: 2, length: 1, depth: 4, nx: 3, pattern_guide: 4, pattern_follow: true })
  near([cad.build([...rows, stamps])!.volume], [24])
  rows[0] = line
  assert.throws(() => project(rows))
  assert.throws(() => cad.build(rows))
})

test('v1 and direct replay reject mixed or missing tangent references even if suppressed', () => {
  for (const bad of [
    { reference: 0 },
    { reference: 2 },
    { reference: 3 },
    { reference_b: 1 },
    { reference_b: 3 },
    { reference_b: 0 },
    { reference_b: 0, rail: [p(4, 8), p(3, 9)] },
    { rail: [p(4, 4)] },
    { profiles: [2] },
    { support: 1 },
    { reference_b: 0, rail: [{ x: 4, y: 3, z: 1 }] },
    { reference_b: 0, rail: [p(10001, 1)] },
  ]) {
    const rows = [line, target, { ...pointLink(58), ...bad, hidden: true }]
    assert.throws(() => project(rows))
    assert.throws(() => cad.build(rows))
  }
  for (const point of [
    { x: 11, y: 4 },
    { x: 5, y: 4 },
    { x: 20, y: 4, z: 1 },
  ]) {
    assert.throws(() => cad.build([circle, { ...target, ...point }, pointLink(59)]))
  }
  for (const endpoint of [p(10, 0), p(0, 0), p(10, 0.001), p(0, 0.005)]) {
    const rows = [line, feature({ datum: 58, reference: 1, rail: [endpoint] })]
    assert.throws(() => cad.build(rows), /tangent line/)
    assert.throws(() => cad.curveDxf(rows, 1))
  }
})

test('an arc end point drives both contact branches through nested offsets and suppression', () => {
  const rows = project([
    line,
    feature({ datum: 58, reference: 1, rail: [p(0, 25)] }),
    feature({ datum: 52, reference: 2, z: 1 }),
    feature({ datum: 52, reference: 3, z: -1 }),
    feature({ datum: 59, reference: 4, rail: [p(20, 0)] }),
  ]).features
  near(cad.curvePaths(rows).at(-1)!.vertices, [20, 0, 0, 40, 0, 0])
  rows[4].reverse = true
  const [x, y] = cad.curvePaths(rows).at(-1)!.vertices
  near([Math.hypot(x - 20, y - 12.5), (40 - x) * (x - 20) - y * (y - 12.5)], [12.5, 0])
  rows[1].hidden = true
  assert.equal(cad.curvePaths(rows).length, 1)
  assert.throws(() => cad.curveDxf(rows, 4))
  rows[0] = arc
  rows[1] = feature({ datum: 58, reference: 1, hidden: true, rail: [p(2, 10)] })
  assert.doesNotThrow(() => project(rows))
  rows[0] = line
  rows[1] = feature({ datum: 52, reference: 1, z: 3, hidden: true })
  assert.throws(() => project(rows))
  assert.throws(() => cad.build(rows))
})

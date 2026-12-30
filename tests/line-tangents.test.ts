import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature, swapFeatures, type Feature } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const circle = feature({ sketch: true, shape: 1, width: 12 })
const second = { ...circle, width: 8, x: 20 }
const common = feature({ datum: 60, reference: 1, reference_b: 2 })
const contact = feature({ datum: 61, reference: 1, length: 8, edge_fraction: 0.25 })
const p = (x: number, y: number) => ({ x, y, z: 0 })
const upper = feature({ datum: 40, rail: [p(6, 0), p(0, 6), p(-6, 0)] })
const station = feature({ datum: 35, reference: 1, edge_fraction: 0.5 })
const doc = (features: Feature[]) => readProject(JSON.stringify({ ...empty(), features }))
function near(actual: number[], expected: number[]) {
  assert.equal(actual.length, expected.length)
  assert(Math.hypot(...actual.map((v, i) => v - expected[i])) < 1e-7, actual + ' != ' + expected)
}

test('all four tangent branches resolve the contact radii and perpendicularity on inclined supports', () => {
  const plane = feature({ datum: 5, x: 3, y: 16, z: 1, dir_x: -1, dir_y: 3, dir_z: 2 })
  for (const symmetric of [true, false])
    for (const reverse of [true, false]) {
      const rows = doc([
        plane,
        { ...circle, reference: 1 },
        { ...second, reference: 1 },
        { ...common, reference: 2, reference_b: 3, symmetric, reverse },
      ]).features
      const v = cad.curvePaths(rows)[0].vertices
      const centers = rows
        .slice(1, 3)
        .map((row) =>
          cad
            .curvePaths([plane, row, feature({ datum: 61, reference: 2, edge_fraction: 0 })])[0]
            .vertices.slice(0, 3),
        )
      const dx = centers[1].map((n, i) => (n - centers[0][i]) / 18)
      const a = v.slice(0, 3).map((n, i) => n - centers[0][i] + 6 * dx[i])
      const b = v.slice(3).map((n, i) => n - centers[1][i] + 4 * dx[i])
      const span = v.slice(3).map((n, i) => n - v[i])
      const dot = (a: number[], b: number[]) => a.reduce((s, n, i) => s + n * b[i], 0)
      near(
        [Math.hypot(...a), Math.hypot(...b), dot(a, span), dot(b, span), dot(a, b), dot(span, span)],
        [6, 4, 0, 0, symmetric ? -24 : 24, symmetric ? 300 : 396],
      )
      const bytes = cad.curveDxf(rows, 3)
      assert.match(new TextDecoder().decode(bytes), /\nLINE\n/)
      near(cad.curvePaths(readProject(cad.importDxf(bytes)).features)[0].vertices, v)
    }
})

test('a linked common tangent drives a sweep through edits, history reordering and suppression', () => {
  const project = doc([
    circle,
    second,
    common,
    feature({ sketch: true, reference: 3, width: 2, length: 3 }),
    feature({ form: 4, profile: 4, reference_c: 3 }),
  ])
  const rows = project.features
  near([cad.build(rows)!.volume], [6 * Math.sqrt(396)])
  swapFeatures(rows, 0, 1)
  assert.deepEqual([rows[2].reference, rows[2].reference_b], [2, 1])
  for (const i of [0, 1]) {
    assert.throws(() => removeFeature(project, i))
    rows[i].hidden = true
    assert.equal(cad.build(rows), null)
    assert.throws(() => cad.curveDxf(rows, 2))
    rows[i].hidden = false
  }
  rows[0].x = 26
  rows[2].symmetric = true
  const part = cad.build(rows)!
  near([part.volume], [144])
  assert.match(new TextDecoder().decode(cad.step(part)), /CLOSED_SHELL/)
})

test('both arc spans trim actual contacts, including reversed offsets and endpoints', () => {
  const right = { ...upper, reverse: true, rail: upper.rail.map((q) => p(q.x + 20, q.y)) }
  const offset = feature({ datum: 52, reference: 2, z: 1 })
  const pair = { ...common, reference_b: 3 }
  const rows = doc([upper, right, offset, pair]).features
  const line = cad.curvePaths(rows).at(-1)!.vertices
  near([Math.hypot(...line.slice(0, 3)), Math.hypot(line[3] - 20, line[4])], [6, 7])
  rows[3].reverse = true
  assert.throws(() => cad.build(rows), /selected spans/)
  const leftEnd = feature({ datum: 40, rail: [p(0, 6), p(-6, 0), p(0, -6)] })
  near(cad.curvePaths([leftEnd, { ...second, width: 12 }, common]).at(-1)!.vertices, [0, 6, 0, 20, 6, 0])
})

test('tangent at point evaluates a distance fraction on circles, arcs, cubic curves and linked lines', () => {
  near(cad.curvePaths([circle, contact])[0].vertices, [0, 6, 0, -8, 6, 0])
  near(
    cad.curvePaths([upper, { ...contact, edge_fraction: 0.5, reverse: true }])[1].vertices,
    [0, 6, 0, 8, 6, 0],
  )
  const cubic = feature({ datum: 41, rail: [p(0, 0), p(1, 0), p(3, 0), p(30, 0)] })
  const rows = doc([
    cubic,
    { ...contact, parameters: 'edge_fraction = 1 / 3\nlength = 9' },
    feature({ datum: 61, reference: 2, length: 7 }),
  ]).features
  near(cad.curvePaths(rows)[1].vertices, [10, 0, 0, 19, 0, 0])
  near(cad.curvePaths(rows)[2].vertices, [14.5, 0, 0, 21.5, 0, 0])
  const linked = doc([upper, station, feature({ datum: 61, reference: 2, length: 5 })]).features
  near(cad.curvePaths(linked)[1].vertices, [0, 6, 0, -5, 6, 0])
  linked[1].edge_fraction = 1
  near(cad.curvePaths(linked)[1].vertices, [-6, 0, 0, -6, -5, 0])
})

test('invalid tangent links and unsupported geometry fail even before assigning a guide', () => {
  for (const rows of [
    [circle, second, { ...common, reference_b: 1 }],
    [circle, second, { ...common, reference: 3 }],
    [circle, second, { ...common, reference_b: 3 }],
    [circle, second, { ...common, rail: [p(1, 2)] }],
    [circle, feature({ datum: 3 }), common],
    [circle, { ...contact, length: 0 }],
    [circle, { ...contact, edge_fraction: 1.01 }],
    [circle, { ...contact, reference_b: 1 }],
    [feature({ datum: 22, pitch: 1, turns: 1 }), station, feature({ datum: 61, reference: 2 })],
  ]) {
    rows[rows.length - 1] = { ...rows.at(-1)!, hidden: true }
    assert.throws(() => doc(rows))
    assert.throws(() => cad.build(rows))
  }
  for (const b of [
    { ...second, x: 0 },
    { ...second, x: 2 },
    { ...second, z: 1 },
    { ...second, support: 1 },
  ]) {
    assert.throws(() => cad.build([circle, b, common]), /coplanar/)
  }
  assert.throws(() => cad.build([circle, { ...second, x: 10 }, { ...common, symmetric: true }]), /coplanar/)
})

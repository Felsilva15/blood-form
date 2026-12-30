import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature, swapFeatures } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const helix = feature({ name: 'Guide', datum: 22, width: 24, pitch: 20, turns: 1.5 })
const point = feature({ name: 'Point', datum: 35, reference: 1, edge_fraction: 0.25 })
const plane = feature({ name: 'Plane', datum: 36, reference: 1, edge_fraction: 0.25 })
function close(p: number[], q: number[]) {
  assert.equal(p.length, q.length)
  p.forEach((x, i) => assert(Math.abs(x - q[i]) < 1e-7, p + ' differs from ' + q))
}

test('point and plane follow true helix length, hand, pitch, endpoints and a linked sketch', () => {
  for (const hand of [1, -1])
    for (const pitch of [20, -20])
      for (const t of [0, 0.03, 0.25, 1 / 3, 1]) {
        const h = { ...helix, pitch, reverse: hand < 0 }
        const a = t * 3 * Math.PI * hand
        const expected = [12 * Math.cos(a), 12 * Math.sin(a), 1.5 * t * pitch]
        const n = [-24 * Math.PI * hand * Math.sin(a), 24 * Math.PI * hand * Math.cos(a), pitch]
        const unit = n.map((x) => x / Math.hypot(...n))
        const fs = [
          h,
          { ...point, edge_fraction: t },
          { ...plane, edge_fraction: t },
          feature({ sketch: true, reference: 3, width: 6, length: 4 }),
          feature({ profile: 4, depth: 2 }),
        ]
        const part = cad.build(fs)!
        close(
          part.centroid,
          expected.map((v, i) => v + unit[i]),
        )
        for (const i of [1, 2]) {
          const frame = cad.frames.get(i)!
          close(frame.origin, expected)
          close(frame.normal, unit)
          close([Math.hypot(...frame.u), Math.hypot(...frame.v)], [1, 1])
        }
        cad.build([h, { ...plane, edge_fraction: t, reverse: true }])
        close(
          cad.frames.get(1)!.normal,
          unit.map((v) => -v),
        )
      }
})
test('a nonuniform cubic is located by arc length instead of parameter or chord count', () => {
  const cubic = feature({
    datum: 23,
    rail: [
      { x: 1, y: 0, z: 0 },
      { x: 2, y: 0, z: 0 },
      { x: 30, y: 0, z: 0 },
    ],
  })
  cad.build([cubic, point])
  close(cad.frames.get(1)!.origin, [7.5, 0, 0])
  // p(t)=(6t,3t²,0), whose length is 3(t√(1+t²)+asinh(t)).
  const parabola = {
    ...cubic,
    rail: [
      { x: 2, y: 0, z: 0 },
      { x: 4, y: 1, z: 0 },
      { x: 6, y: 3, z: 0 },
    ],
  }
  const length = (t: number) => t * Math.hypot(1, t) + Math.asinh(t)
  for (const t of [0, 0.132, 0.5, 0.86, 1]) {
    cad.build([parabola, { ...plane, edge_fraction: length(t) / length(1) }])
    close(cad.frames.get(1)!.origin, [6 * t, 3 * t * t, 0])
    close(cad.frames.get(1)!.normal, [1 / Math.hypot(1, t), t / Math.hypot(1, t), 0])
  }
})

test('datums are linked across reorders, expression edits and unavailable guides', () => {
  const doc = readProject(
    JSON.stringify({
      ...empty(),
      features: [helix, feature({ datum: 3 }), { ...plane, parameters: 'edge_fraction = 2 / 3' }],
    }),
  )
  swapFeatures(doc.features, 0, 1)
  assert.equal(doc.features[2].reference, 2)
  cad.build(doc.features)
  close(cad.frames.get(2)!.origin, [12, 0, 20])
  assert.throws(() => removeFeature(doc, 1))
  cad.build([{ ...helix, hidden: true }, plane])
  assert.notEqual(cad.frames.get(1)!.error, 0)
  for (const bad of [
    { edge_fraction: -1 },
    { edge_fraction: 1.01 },
    { reference: 0 },
    { reference: 2 },
    { cut: true },
    { sketch: true },
    { datum: 35, reverse: true },
    { nx: 2 },
    { face: 1 },
  ])
    assert.throws(() => cad.build([helix, { ...plane, ...bad }]))
  assert.throws(() => cad.build([feature({ datum: 3 }), plane]))
})

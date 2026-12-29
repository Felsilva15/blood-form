import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { feature } from '../src/project.ts'
const e = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const a = feature({ shape: 7, width: 20, z: -10 })
const b = { ...a, x: 6, y: 8 }
const near = (x: number, y: number) => assert(Math.abs(x - y) < 1e-7, x + ' vs ' + y)
test('a circumferential chamfer on a lens leaves two caps joined by a cylinder', () => {
  const part = e.combine([a], [b], 'intersection', { kind: 'chamfer', distance: 2 })
  const theta = Math.PI / 3 - 2 * Math.asin(0.1)
  const h = 10 * (1 - Math.cos(theta)),
    r = 10 * Math.sin(theta),
    w = 10 - 2 * h
  const m = part.analytic!
  near(m.volume, Math.PI * (2 * h * h * (10 - h / 3) + w * r * r))
  near(m.area, Math.PI * (40 * h + 2 * r * w))
  near(m.centroid[0], 3)
  near(m.centroid[1], 4)
  near(m.centroid[2], 0)
  assert(Math.abs(part.volume / m.volume - 1) < 0.004)
  assert.equal(part.topology.euler, 2)
})
test('rolling a torus around the common circle blends both spherical caps', () => {
  for (const op of ['union', 'intersection', 'cut'] as const) {
    const base = e.combine([a], [b], op)
    const part = e.combine([a], [b], op, { kind: 'fillet', distance: 1.5 })
    const m = part.analytic!
    assert.equal(m.volume > base.analytic!.volume, op === 'union')
    assert(Math.abs(part.volume / m.volume - 1) < 0.005)
    assert(Math.abs(part.area / m.area - 1) < 0.005)
    near(m.centroid[2], 0)
    near(m.centroid[0] * 4, m.centroid[1] * 3)
    if (op !== 'cut') near(m.centroid[0], 3)
    assert.equal(part.topology.euler, 2)
    assert.equal(part.topology.shells, 1)
    assert(e.stl(part).byteLength > 84)
  }
})
test('spherical seam is rotationally invariant and commutative on unequal radii', () => {
  const c = { ...b, width: 16, z: -8 }
  const d = { ...a, width: 16, z: 2 }
  for (const op of ['union', 'intersection'] as const)
    for (const kind of ['fillet', 'chamfer'] as const) {
      const opts = { kind, distance: 1 }
      const x = e.combine([a], [c], op, opts).analytic!
      const y = e.combine([c], [a], op, opts).analytic!
      const z = e.combine([a], [d], op, opts).analytic!
      near(x.volume, y.volume)
      near(y.volume, z.volume)
      near(x.area, y.area)
      near(x.area, z.area)
      near(x.centroid[0], y.centroid[0])
      near(x.centroid[1], y.centroid[1])
      near(x.centroid[0], 0.6 * z.centroid[2])
      near(x.centroid[1], 0.8 * z.centroid[2])
    }
})
test('spherical finishes refuse vanished or spindle blends, duplicate choices and degenerate arcs', () => {
  for (const distance of [0, 4, 5, 6, -0.1, NaN])
    assert.throws(() => e.combine([a], [b], 'intersection', { kind: 'fillet', distance }))
  assert.throws(() => e.combine([a], [b], 'union', { kind: 'fillet', distance: 2, opposite: 1 }))
  assert.throws(() => e.combine([a], [b], 'intersection', { kind: 'chamfer', distance: 10 }))
  assert.throws(() => e.combine([a], [{ ...b, x: 20, y: 0 }], 'union', { kind: 'fillet', distance: 2 }))
})

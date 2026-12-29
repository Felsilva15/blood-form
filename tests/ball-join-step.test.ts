import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { feature } from '../src/project.ts'

const e = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const sphere = (r: number, x = 3, y = -4, z = 6) =>
  feature({ name: 'Sphere', shape: 7, width: 2 * r, x, y, z: z - r })
const first = sphere(10)
const second = sphere(10, 9, 4)
const operations = ['union', 'intersection', 'cut'] as const

function boundary(op: (typeof operations)[number], kind: 'fillet' | 'chamfer', tool = second) {
  const out = e.combine([first], [tool], op, { kind, distance: 1 })
  const text = new TextDecoder().decode(e.step(out))
  assert.ok(out.analytic && out.analytic.volume > 0)
  assert.equal(out.topology.euler, 2)
  assert.equal(out.topology.shells, 1)
  assert.equal(text.match(/=CLOSED_SHELL\(/g)?.length, 1)
  assert.equal(text.match(/=SPHERICAL_SURFACE\(/g)?.length, 2)
  const edges = new Map<string, string[]>()
  for (const [, id] of text.matchAll(/(#\d+)=EDGE_CURVE\(/g)) edges.set(id, [])
  for (const [, id, sense] of text.matchAll(/=ORIENTED_EDGE\('',\*,\*,(#\d+),\.([TF])\.\)/g))
    edges.get(id)!.push(sense)
  for (const uses of edges.values()) assert.deepEqual(uses.sort(), ['F', 'T'])
  return text
}

test('a fillet around the sphere intersection uses one tangent torus with two trimmed patches', () => {
  for (const op of operations) {
    const text = boundary(op, 'fillet')
    assert.equal(text.match(/=TOROIDAL_SURFACE\(/g)?.length, 1)
    assert.equal(text.match(/=ADVANCED_FACE\(/g)?.length, 4)
    assert.equal(text.match(/=CIRCLE\(/g)?.length, 4)
    assert.equal(text.match(/=EDGE_CURVE\(/g)?.length, 6)
  }
})

test('equal spherical setbacks yield a cylinder on a union or lens and a cone on a cut', () => {
  for (const op of operations) {
    const text = boundary(op, 'chamfer')
    assert.match(text, op === 'cut' ? /=CONICAL_SURFACE\(/ : /=CYLINDRICAL_SURFACE\(/)
    assert.equal(text.match(/=EDGE_CURVE\(/g)?.length, 6)
  }
})

test('a radial setback between unequal spheres produces a single planar annulus', () => {
  // On equal-length chords, the two axial displacements agree when the
  // half-chord angles together span the difference of the cap angles.
  const phase = Math.asin(1 / 20) + Math.asin(1 / 16)
  const alpha = Math.atan2(8 * Math.sin(phase), 10 - 8 * Math.cos(phase))
  const separation = 10 * Math.cos(alpha) + 8 * Math.cos(alpha + phase)
  const text = boundary('cut', 'chamfer', sphere(8, 3 + separation))
  assert.equal(text.match(/=PLANE\(/g)?.length, 1)
  assert.equal(text.match(/=FACE_BOUND\(/g)?.length, 1)
  assert.equal(text.match(/=ADVANCED_FACE\(/g)?.length, 3)
  assert.equal(text.match(/=EDGE_CURVE\(/g)?.length, 4)
})

test('the rolling circle stays tangent on a tilted axis with either radius order', () => {
  for (const r of [8, 14]) {
    const tool = sphere(r, -3, 4, 2)
    for (const op of operations) {
      const text = boundary(op, 'fillet', tool)
      const torus = text.match(/(#\d+)=TOROIDAL_SURFACE\('',#\d+,([^,]+),([^)]+)\)/)!
      const d = Math.hypot(6, 8, 4)
      const a = 10 + (op === 'union' ? 1 : -1)
      const b = r + (op === 'intersection' ? -1 : 1)
      const offset = (d * d + a * a - b * b) / (2 * d)
      assert.ok(Math.abs(Number(torus[2]) - Math.sqrt(a * a - offset * offset)) < 1e-8)
      assert.equal(Number(torus[3]), 1)
      const use = [...text.matchAll(/=ADVANCED_FACE\('',\(#\d+\),(#\d+),\.([FT])\.\)/g)]
      const expected = op === 'union' ? 'F' : 'T'
      assert.deepEqual(
        use.filter((m) => m[1] === torus[1]).map((m) => m[2]),
        [expected, expected],
      )
      assert.match(boundary(op, 'chamfer', tool), /=CONICAL_SURFACE\(/)
    }
  }
})

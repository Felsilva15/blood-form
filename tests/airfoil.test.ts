import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { feature, readProject, empty } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const selig = '1 0\n.5 0.12\n0 0\n.5 -0.08\n1 0'
const led = '3 3\n0 0\n.5 .12\n1 0\n0 0\n.5 -.08\n1 0'
const foil = (text = selig) => ({ name: 'Test rib', text, chord: 80, pivot: 0.25, angle: 90, x: 10, y: 20 })
const approx = (a: number, b: number, t = 1e-6) => assert(Math.abs(a - b) <= t, a + ' != ' + b)

test('both coordinate formats yield the same editable closed profile, pivot and volume', () => {
  const shape = cad.airfoil(foil())
  assert.deepEqual(cad.airfoil(foil(led)), shape)
  const row = feature(shape)
  const doc = readProject(JSON.stringify({ ...empty(), features: [row, feature({ profile: 1, depth: 3 })] }))
  approx(row.x, 8.4)
  approx(row.y, 40)
  approx(cad.airfoil({ ...foil(), flip: true }).x!, 11.6)
  for (const support of [0, 1, 2]) {
    doc.features[0].support = support
    const part = cad.build(doc.features)!
    approx(part.volume, 80 * 16 * 0.5 * 3)
    assert.equal(part.topology.euler, 2)
    assert.match(new TextDecoder().decode(cad.step(part)), /CLOSED_SHELL/)
    assert(cad.stl(part).byteLength > 84)
  }
  assert.match(new TextDecoder().decode(cad.dxf(row)), /LWPOLYLINE/)
  assert.match(new TextDecoder().decode(cad.svg(row)), /<svg/)
})
test('dense profiles keep the tail and nose, bounded by an explicit chord error', () => {
  const points = Array.from({ length: 361 }, (_, i) => [
    0.5 + 0.5 * Math.cos((Math.PI * i) / 180),
    0.08 * Math.sin((Math.PI * i) / 180),
  ])
  const text = points.map((p) => p.join(' ')).join('\n')
  const draft = { name: 'Foil', chord: 100, text }
  assert.throws(() => cad.airfoil({ ...draft, deviation: 0 }))
  const f = feature(cad.airfoil({ ...draft, deviation: 0.06 }))
  assert.equal(f.path.length, 96)
  approx(f.width, 100)
  const part = cad.build([f, feature({ profile: 1, depth: 10 })])!
  approx(part.volume, Math.PI * 50 * 8 * 10, 25)
  for (const [x, y] of points) {
    const distance = Math.min(
      ...f.path.map((p, i) => {
        const q = f.path[(i + 1) % f.path.length],
          dx = q.x - p.x,
          dy = q.y - p.y
        const t = Math.min(
          1,
          Math.max(0, ((100 * x - p.x) * dx + (100 * y - p.y) * dy) / (dx * dx + dy * dy)),
        )
        return Math.hypot(p.x + dx * t - 100 * x, p.y + dy * t - 100 * y)
      }),
    )
    assert(distance <= 0.060001, 'error ' + distance)
  }
})
test('the importer refuses ambiguous lists, corrupt rows, impossible dimensions and disconnected nose points', () => {
  for (const text of [
    '1 0\n0 0\n1 0',
    'Wing\n0.4 2\n0 0\n1 0',
    led.replace('3 3', '3 5'),
    led.replace('0 0', '0 0.1'),
    selig.replace('.12', '.12Q'),
    selig.replace('.12', '.12 0'),
    selig.replace('.12', 'Inf'),
  ]) {
    assert.throws(() => cad.airfoil(foil(text)))
  }
  for (const extra of [
    { angle: Infinity },
    { chord: 0 },
    { pivot: 1.1 },
    { tolerance: -1 },
    { deviation: -1 },
    { plane: -4 },
    { format: 2 },
  ]) {
    assert.throws(() => cad.airfoil({ ...foil(), ...extra }))
  }
})

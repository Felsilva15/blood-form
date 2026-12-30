import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature, type Feature } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const floor = feature({ name: 'Floor', width: 80, length: 50, depth: 3 })
const rule = feature({ name: 'Plastic rule', shell_kind: 28, thickness: 1.5, second: 0.4, draft: 1 })
const shell = feature({
  name: 'Housing',
  shell_kind: 27,
  open_face: 5,
  reference: 1,
  face: 1,
  reference_b: 2,
  width: 4,
  length: 8,
  depth: 12,
})
const read = (features: Feature[]) => readProject(JSON.stringify({ ...empty(), features }))
const near = (a: number, b: number, eps = 1e-6) => assert(Math.abs(a - b) < eps, a + ' vs ' + b)

// All sectional areas are quadratic or lower between the landing planes.
// Simpson integration over each distinct height is exact here.
function expected(base: Feature, r: Feature, body: Feature) {
  const t = r.thickness,
    gap = r.second,
    s = Math.tan((r.draft * Math.PI) / 180)
  const w = base.width,
    l = base.length,
    h = body.depth,
    pilot = body.width / 2
  const integrate = (height: number, section: (z: number) => number) =>
    (height * (section(0) + 4 * section(height / 2) + section(height))) / 6
  const walls = integrate(
    h,
    (z) => (w - 2 * z * s) * (l - 2 * z * s) - (w - 2 * t + 2 * z * s) * (l - 2 * t + 2 * z * s),
  )
  const post = integrate(
    h - t - gap,
    (z) => 64 * Math.sin(Math.PI / 64) * ((pilot + t - z * s) ** 2 - (pilot + z * s) ** 2),
  )
  const rib = integrate(h / 2, (z) => 2 * t * (1 - (2 * z) / h) * (t / 2 - 2 * z * s))
  const snap = body.length * (integrate(h, (z) => t - z * s) + (t * t) / 4)
  return w * l * base.depth + walls + 4 * post + 2 * rib + 2 * snap
}

// Check the actual exported feet and free ends. The workbench support
// frames are intentionally not used as a measurement oracle.
function inspect(bytes: Uint8Array, base: Feature, r: Feature, body: Feature) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const count = view.getUint32(80, true)
  assert.equal(bytes.length, 84 + 50 * count)
  const points: number[][] = []
  const edges = new Set<string>()
  for (let k = 0; k < count; k++) {
    const tri = [0, 1, 2].map((i) =>
      [0, 1, 2].map((j) => view.getFloat32(96 + 50 * k + 12 * i + 4 * j, true)),
    )
    points.push(...tri)
    for (let i = 0; i < 3; i++) {
      const a = tri[i].join(),
        b = tri[(i + 1) % 3].join()
      assert(a !== b && !edges.has(a + '|' + b))
      edges.add(a + '|' + b)
    }
  }
  for (const key of edges) assert(edges.has(key.split('|').reverse().join('|')))
  const hit = (x: number, y: number, z: number) =>
    assert(
      points.some(([u, v, w]) => Math.hypot(u - x, v - y, w - z) < 1e-5),
      'missing STL vertex ' + [x, y, z],
    )
  const t = r.thickness,
    gap = r.second,
    s = Math.tan((r.draft * Math.PI) / 180),
    h = body.depth
  const x = base.width / 2 - t,
    y = base.length / 2 - t,
    z = base.depth,
    R = body.width / 2 + t
  const bx = x - R - t - gap,
    by = y - R - t - gap,
    post = h - t - gap
  for (const sign of [1, -1]) {
    hit(sign * x, y, z)
    hit(sign * (x + h * s), y + h * s, z + h)
    hit(sign * (x - gap), body.length / 2, z)
    hit(sign * (x - gap - 1.5 * t), body.length / 2, z + h - t)
    hit(t / 4, sign * (y - 2 * t), z)
    hit(t / 4 - (h * s) / 2, sign * (y + (h * s) / 2), z + h / 2)
    for (const side of [1, -1]) {
      hit(sign * (bx + R), side * by, z)
      hit(sign * bx, side * (by + R), z)
      hit(sign * (bx + body.width / 2 + post * s), side * by, z + post)
      hit(sign * (bx + R - post * s), side * by, z + post)
    }
  }
}

test('housing resize preserves exported rim, gusset, hook and pilot clearances', () => {
  for (const [width, length, t, draft, gap] of [
    [80, 50, 1.5, 1, 0.4],
    [62, 38, 2, 0, 0.5],
    [70, 46, 1.8, 2, 0.6],
  ]) {
    const base = { ...floor, width, length },
      r = { ...rule, thickness: t, draft, second: gap }
    const doc = read([base, r, shell])
    const part = cad.build(doc.features)!
    near(part.volume, expected(base, r, shell))
    assert.equal(part.topology.euler, 2)
    assert.equal(part.topology.shells, 1)
    inspect(cad.stl(part), base, r, shell)
    const step = new TextDecoder().decode(cad.step(part))
    assert.equal(step.match(/=CLOSED_SHELL\(/g)?.length, 1)
    assert.equal(step.match(/=ORIENTED_EDGE\(/g)?.length, 2 * step.match(/=EDGE_CURVE\(/g)!.length)
    const restored = readProject(JSON.stringify(doc))
    near(cad.build(restored.features)!.volume, part.volume)
  }
})

test('a ninety degree turn keeps the same boss, rib and latch under linked sketches', () => {
  const rows = [
    { ...floor, angle: 90 },
    rule,
    shell,
    ...[21, 31, 41].map((face) => feature({ sketch: true, reference: 3, face, width: 1, length: 1 })),
  ]
  const part = cad.build(read(rows).features)!
  near(part.frames.get(3)!.origin[0], -18.1)
  near(part.frames.get(3)!.origin[1], 33.1)
  near(part.frames.get(4)!.origin[0], 0)
  near(part.frames.get(5)!.origin[1], 0)
  near(part.volume, expected(floor, rule, shell))
})

test('housing expressions follow rule and floor edits, suppression and reference renumbering', () => {
  const driven = { ...rule, parameters: 'let wall = 1.5\nthickness = wall\nsecond = wall/3' }
  const doc = read([
    floor,
    feature({ sketch: true }),
    driven,
    { ...shell, reference_b: 3, parameters: 'width = 2 * wall' },
  ])
  assert.throws(() => removeFeature(doc, 0), /dependent/)
  assert.throws(() => removeFeature(doc, 2), /dependent/)
  removeFeature(doc, 1)
  assert.equal(doc.features[2].reference_b, 2)
  near(cad.build(doc.features)!.volume, expected(floor, { ...rule, second: 0.5 }, { ...shell, width: 3 }))
  doc.features[1].hidden = true
  near(cad.build(doc.features)!.volume, 12000)
  doc.features[1].hidden = false
  doc.features[2].parameters = 'thickness = 2'
  assert.throws(() => cad.build(doc.features))
})

test('inadequate housing envelopes and interrupted floors cannot leave a partial housing', () => {
  const r = { ...rule, thickness: 2, draft: 0, second: 0.5 }
  for (const rows of [
    [{ ...floor, width: 26.9 }, r, shell],
    [{ ...floor, length: 33.9 }, r, shell],
    [floor, { ...r, second: 0 }, shell],
    [floor, { ...r, draft: 6 }, shell],
    [floor, r, { ...shell, depth: 2.4 }],
    [floor, r, { ...shell, length: 49 }],
    [floor, r, { ...shell, width: 50 }],
    [{ ...floor, radius: 4 }, r, shell],
    [floor, r, feature({ shape: 1, width: 1, cut: true, through: true }), shell],
  ])
    assert.throws(() => cad.build(rows), /rectangular face/)
  for (const row of [
    { ...shell, radius: 2 },
    { ...shell, angle: 30 },
    { ...shell, offset_x: 1 },
    { ...shell, reference_b: 1 },
  ]) {
    assert.throws(() => read([floor, r, row]))
    assert.throws(() => cad.build([floor, r, row]))
  }
  near(cad.build([floor, r, shell])!.volume, expected(floor, r, shell))
})

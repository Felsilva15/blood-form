import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine, type Part } from '../src/engine.ts'
import { feature } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const origin = { x: 0, y: 0, z: 0, angle: 0 }
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-7, a + ' vs ' + b)
const vector = (a: number[], b: number[]) => {
  assert.equal(a.length, b.length)
  for (let i = 0; i < a.length; ++i) near(a[i], b[i])
}

function inspect(part: Part, kind: string, count: number) {
  const text = new TextDecoder().decode(cad.step(part))
  const entities = new Map([...text.matchAll(/(#\d+)=(.+);/g)].map(([, id, value]) => [id, value]))
  const refs = (value: string): string[] => value.match(/#\d+/g) ?? []
  const solids = [...entities].filter(([, v]) => v.startsWith('MANIFOLD_SOLID_BREP('))
  assert.equal(solids.length, count)
  const model = Array.from(entities.values()).find((v) =>
    v.startsWith('ADVANCED_BREP_SHAPE_REPRESENTATION('),
  )!
  assert.deepEqual(
    refs(model).slice(0, count),
    solids.map(([id]) => id),
  )
  const claimed = new Set<string>()
  const frames = []
  for (const [, entry] of solids) {
    const shell = refs(entry)[0]
    assert(!claimed.has(shell))
    claimed.add(shell)
    const uses = new Map<string, string[]>()
    let found = false
    for (const face of refs(entities.get(shell)!)) {
      const bounds = refs(entities.get(face)!)
      const surface = entities.get(bounds.pop()!)!
      if (!found && surface.startsWith(kind + '(')) {
        const [center, axis, ref] = refs(entities.get(refs(surface)[0])!)
        const xyz = (id: string) => entities.get(id)!.split('(').pop()!.split(')')[0].split(',').map(Number)
        frames.push({ center: xyz(center), axis: xyz(axis), ref: xyz(ref) })
        found = true
      }
      for (const bound of bounds) {
        const loop = entities.get(refs(entities.get(bound)!)[0])!
        for (const oriented of refs(loop)) {
          const value = entities.get(oriented)!
          const edge = refs(value)[0]
          assert(!claimed.has(edge))
          const flags = uses.get(edge) ?? []
          flags.push(value.slice(-3, -2))
          uses.set(edge, flags)
        }
      }
    }
    assert(found)
    assert(uses.size > 0)
    for (const [id, flags] of uses) {
      assert.deepEqual(flags.sort(), ['F', 'T'])
      claimed.add(id)
    }
  }
  return frames
}

test('analytic assembly replays fastened frame chains through a suppressed origin', () => {
  const sketch = feature({ sketch: true, shape: 1, width: 20, support: 1, x: 3, y: -6 })
  const poses = [
    { x: 20, y: 10, z: 5, angle: 90, suppressed: true },
    { x: 4, y: 2, z: 3, angle: 0, parent: 1 },
    { x: 0, y: 15, z: 7, angle: -90, parent: 2 },
  ]
  const doc = [sketch, feature({ profile: 1, depth: 10 })]
  const p = cad.build(doc, poses)!
  assert(p.analytic)
  near(p.analytic.volume, 2000 * Math.PI)
  near(p.analytic.area, 800 * Math.PI)
  vector(p.analytic.centroid, [14.5, 13, 5.5])
  // STEP must use the same immutable placement snapshot as the preview.
  poses[1].angle = 27
  poses[0].suppressed = false
  sketch.width = 8
  const [a, b] = inspect(p, 'CYLINDRICAL_SURFACE', 2)
  vector(a.center, [18, 17, 2])
  vector(a.axis, [1, 0, 0])
  vector(a.ref, [0, 1, 0])
  vector(b.center, [6, 14, 9])
  vector(b.axis, [0, -1, 0])
  vector(b.ref, [1, 0, 0])
})

test('coincident occurrences of an analytic body retain independent STEP loops and measures', () => {
  const ring = feature({ sketch: true, shape: 1, width: 8, x: 10, y: 2, support: 1 })
  const turn = feature({ profile: 1, form: 1, axis_x: 2, z: 4 })
  const pose = { x: 4, y: 3, z: 12, angle: 90 }
  const pair = cad.build([ring, turn], [pose, pose])!
  assert(pair.analytic)
  near(pair.analytic.volume, 512 * Math.PI ** 2)
  near(pair.analytic.area, 256 * Math.PI ** 2)
  vector(pair.analytic.centroid, [8, 5, 14])
  for (const frame of inspect(pair, 'TOROIDAL_SURFACE', 2)) {
    vector(frame.center, [8, 5, 14])
    vector(frame.axis, [0, 0, 1])
  }
  assert.equal(cad.build([ring, turn], [{ ...pose, suppressed: true }]), null)
  assert.equal(cad.build([feature({})], [origin])!.analytic, null)
  assert.throws(() => cad.build([ring, turn], [{ ...pose, parent: 1 }]), /earlier instance/)
})

test('the analytic STEP frame, centroid and shell use the same driven connector pose', () => {
  const inputs = [
    { x: 100, y: 10, z: 2, angle: 90, fixed: true, suppressed: true },
    { x: 20, y: 0, z: 3, angle: 0, parent: 1, mate: 3, spin: 90, travel: 8 },
  ]
  const solid = cad.build([feature({ shape: 1, x: 2, width: 6, depth: 4 })], inputs)!
  assert(solid.analytic)
  vector(solid.analytic.centroid, [98, 30, 15])
  near(solid.analytic.volume, 36 * Math.PI)
  inputs[1].travel = 0
  const [frame] = inspect(solid, 'CYLINDRICAL_SURFACE', 1)
  vector(frame.center, [98, 30, 13])
  vector(frame.axis, [0, 0, 1])
  vector(frame.ref, [-1, 0, 0])
})

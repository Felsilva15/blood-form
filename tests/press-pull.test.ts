import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, type Feature } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-6, a + ' vs ' + b)
const base = feature({ width: 48, length: 30, depth: 16 })
const edit = feature({ name: 'Press Pull', shell_kind: 39, face: 1, reference: 1, thickness: 3 })
const carry = feature({ name: 'Transform face', shell_kind: 40, face: 1, reference: 1, z: 2 })

function rebuild(fs: Feature[]) {
  const doc = readProject(JSON.stringify({ ...empty(), features: fs }))
  const body = cad.build(doc.features)!
  assert.equal(body.topology.shells, 1)
  const step = new TextDecoder().decode(cad.step(body))
  assert.match(step, /MANIFOLD_SOLID_BREP/)
  assert.doesNotMatch(step, /NaN|Infinity/)
  const stl = cad.stl(body)
  assert.equal(stl.length, 84 + (50 * body.mesh.triVerts.length) / 3)
  return body
}

test('signed press on a perforated plate follows an earlier transform and rebound thickness', () => {
  const holes = feature({ width: 8, length: 12, nx: 3, dx: 14, cut: true, through: true })
  const rotate = feature({ transform: 1, dir_x: 2, dir_y: 3, dir_z: 1, angle: 57, x: 5, y: -24, z: 11 })
  for (const d of [6, -3]) {
    const f = { ...edit, parameters: 'thickness = ' + d }
    const block = rebuild([base, holes, rotate, f])
    near(block.volume, (48 * 30 - 3 * 8 * 12) * (16 + d))
    assert.equal(block.topology.euler, -4)
    const second = rebuild([base, holes, rotate, f, { ...edit, reference: 4, thickness: 2 }])
    near(second.volume, (48 * 30 - 3 * 8 * 12) * (18 + d))
  }
})

test('a curved rim survives pressing both sides, a planar sketch follows the new cap', () => {
  const hole = feature({ shape: 1, width: 10, cut: true, through: true })
  const area = 48 * 30 - 64 * 25 * Math.sin(Math.PI / 64)
  const pushed = rebuild([base, hole, edit, { ...edit, face: 2 }])
  near(pushed.volume, area * 22)
  assert.equal(pushed.topology.euler, 0)
  const pad = feature({ reference: 3, face: 1, sketch: true, width: 6, length: 8, x: 12 })
  const final = rebuild([base, hole, edit, pad, feature({ profile: 4, depth: 7 })])
  near(final.volume, area * 19 + 6 * 8 * 7)
  near(final.box.max[2], 26)
})

test('clocked prismatoids conserve the rim through a twist and a shift', () => {
  for (const sides of [3, 4, 5, 6, 9, 12]) {
    const alpha = (2 * Math.PI) / sides
    const angle = 180 / sides
    const stock = feature({ shape: 3, width: 36, sides, depth: 20 })
    for (const hand of [-1, 1]) {
      const twist = { ...carry, pivot_x: 12, x: 5, z: 4, parameters: 'angle = ' + hand * angle }
      const part = rebuild([stock, twist])
      near(part.volume, ((24 * sides * 18 * 18) / 6) * (2 * Math.sin(alpha) + 2 * Math.sin(alpha / 2)))
      assert.equal(part.topology.euler, 2)
    }
  }
})

test('an invalid transform, disjoint press targets and deleted source references do not silently pick another face', () => {
  for (const shift of [{ z: -16 }, { z: -32 }, { z: 0 }, { angle: 180 }, { dir_z: 0 }]) {
    assert.throws(() => cad.build([base, { ...carry, ...shift }]))
  }
  for (const patch of [
    { thickness: 0 },
    { thickness: 0.001 },
    { thickness: -20 },
    { face: 0 },
    { reference: 3 },
    { cut: true },
    { angle: 30 },
  ]) {
    assert.throws(() => cad.build([base, { ...edit, ...patch }]))
  }
  assert.throws(
    () => cad.build([base, feature({ width: 4, length: 32, z: 16, cut: true }), edit]),
    /connected/,
  )
  assert.throws(() =>
    readProject(JSON.stringify({ ...empty(), features: [base, { ...carry, reference: 2 }] })),
  )
  const suppressed = cad.build([base, { ...edit, hidden: true }, { ...edit, reference: 2 }])!
  near(suppressed.volume, 48 * 30 * 16)
  assert(suppressed.inactive.has(2))
})

test('successive cap transforms preserve ten distinct selectable planes and accept downstream edits', () => {
  const rows = [
    feature({ width: 40, length: 20, depth: 10 }),
    { ...carry, z: 1 },
    { ...carry, face: 2, z: -1 },
    { ...carry, face: 14, z: 0, angle: 10, dir_x: 1, dir_z: 0, pivot_x: 20, pivot_z: 5 },
  ]
  const body = rebuild(rows)
  const keys = new Set(body.mesh.faceKeys)
  assert.equal(keys.size, 10)
  for (const key of keys) {
    const { owner, code } = body.frames.get(key)!.face!
    if (owner !== 3 || code === 1) continue
    const result = rebuild([...rows, { ...edit, face: code, reference: 4, thickness: 0.2 }])
    assert(result.volume > body.volume)
  }
})

test('a reversed pocket wall cannot silently redirect a dependent sketch to a boss', () => {
  const stock = feature({ width: 40, length: 20, depth: 10 })
  const pocket = feature({ width: 8, length: 6, depth: 4, z: 10, cut: true })
  const sketch = feature({ sketch: true, reference: 2, face: 11 })
  const rows = [stock, pocket, { ...edit, reference: 2 }]
  near(rebuild([...rows, sketch]).frames.get(3)!.normal[1], -1)
  rows[2].thickness = 5
  const boss = rebuild(rows)
  near(boss.volume, 8048)
  assert.equal(new Set(boss.mesh.faceKeys).size, 11)
  const dependent = rebuild([...rows, sketch, feature({ profile: 4, depth: 1 })])
  assert.equal(dependent.frames.get(3)!.error, 25)
  assert(dependent.inactive.has(3) && dependent.inactive.has(4))
  near(dependent.volume, boss.volume)
  assert.throws(() => cad.build([...rows, { ...edit, reference: 2, face: 11 }]), /face/i)
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { feature, empty, readProject, removeFeature, type Feature } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const stock = feature({ width: 60, length: 40, depth: 10 })
const walls = [11, 12, 13, 14].map((face) => ({ reference: 1, face }))
const draft = feature({ shell_kind: 46, angle: 5, opening_faces: walls })
const doc = (features: Feature[]) => readProject(JSON.stringify({ ...empty(), features }))
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-6, a + ' vs ' + b)

function build(rows: Feature[]) {
  const body = cad.build(doc(rows).features)!
  assert.equal(body.topology.shells, 1)
  assert.equal(body.topology.euler, 2)
  assert.match(new TextDecoder().decode(cad.step(body)), /MANIFOLD_SOLID_BREP/)
  assert.equal(cad.stl(body).length, 84 + (body.mesh.triVerts.length * 50) / 3)
  return body
}

test('signed draft fits every selected wall and a second draft can be taken from its new supports', () => {
  for (const angle of [-12, 4, 15]) {
    const delta = 20 * Math.tan((angle * Math.PI) / 180)
    const expected = 10 * (2400 - 50 * delta + delta ** 2 / 3)
    for (const order of [walls, [...walls].reverse()]) {
      const f = { ...draft, opening_faces: order, parameters: 'angle = ' + angle }
      const part = build([stock, f])
      near(part.volume, expected)
      for (const [i] of order.entries())
        near(part.frames.get(129 + 64000 + i + 1)!.normal[2], Math.sin((angle * Math.PI) / 180))
      const vertical = {
        ...draft,
        angle: 0,
        opening_faces: order.map((_, i) => ({ reference: 2, face: i + 1 })),
      }
      near(build([stock, f, vertical]).volume, 24000)
    }
  }
})

test('offset face reference and linked planes follow the pull direction and can be suppressed', () => {
  const plane = feature({ datum: 1, z: 10 })
  const row = { ...draft, opening_faces: [walls[3]], angle: 10, reference: 2 }
  for (const f of [row, { ...row, reference: 1, face: 1 }]) {
    const part = build([stock, plane, f])
    near(part.volume, 24000 + 2000 * Math.tan(Math.PI / 18))
    const face = feature({ sketch: true, width: 6, length: 5, reference: 3, face: 1 })
    near(build([stock, plane, f, face, feature({ profile: 4, depth: 2 })]).volume, part.volume + 60)
  }
  const saved = doc([stock, plane, row])
  for (const i of [0, 1]) assert.throws(() => removeFeature(saved, i), /dependent/)
  const hidden = build([stock, { ...plane, hidden: true }, row])
  near(hidden.volume, 24000)
  assert(hidden.inactive.has(2))
})

test('neutral draft rejects unbounded or missing supports and invalid pull vectors', () => {
  for (const change of [
    { angle: 0 },
    { angle: 90 },
    { angle: 65 },
    { pivot_x: 1 },
    { dir_z: 0 },
    { face: 1 },
    { opening_faces: [walls[0], walls[0]] },
    { opening_faces: [{ reference: 1, face: 1 }] },
    { reference: 3 },
    { support: 2 },
  ]) {
    assert.throws(() => cad.build([stock, { ...draft, ...change }]), /neutral plane/)
  }
  assert.throws(
    () => cad.build([stock, feature({ width: 12, length: 8, cut: true, through: true }), draft]),
    /neutral plane/,
  )
  assert.throws(() => doc([stock, { ...draft, opening_faces: [] }]))
})

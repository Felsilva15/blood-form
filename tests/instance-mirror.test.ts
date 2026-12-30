import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, type Instance } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const part = feature({ width: 8, length: 4, depth: 2 })
const datum = { x: 100, y: 10, z: 2, angle: 90, fixed: true, suppressed: true }
const source = { x: 20, y: 5, z: 3, angle: 15, parent: 1, mate: 1, spin: 30 }
const mirror = {
  x: 0,
  y: 0,
  z: 0,
  angle: 0,
  parent: 2,
  mate: 9,
  mirror_axis: 1,
  mirror_offset: 4,
  mirror_heading: 1,
}
const close = (a: number, b: number) => assert(Math.abs(a - b) < 1e-7, a + ' vs ' + b)
function position(row: Instance, x: number, y: number, z: number, angle: number) {
  close(row.x, x)
  close(row.y, y)
  close(row.z, z)
  close(row.angle, angle)
}

test('a mirror follows its moving source in a rotated parent frame, including downstream fastened mates', () => {
  const items = [datum, source, mirror, { x: 6, y: 0, z: 1, angle: 5, parent: 3 }]
  const detached = cad.rebase(items, 2, 0)
  position(detached, 95, -2, 5, 225)
  assert.equal(detached.mate, undefined)
  assert.equal(detached.mirror_axis, undefined)
  assert.equal(detached.mirror_offset, undefined)
  assert.equal(detached.mirror_heading, undefined)
  position(cad.rebase(items, 3, 0), 95 - 3 * Math.SQRT2, -2 - 3 * Math.SQRT2, 6, 230)
  const shifted = [{ ...datum, x: 200, angle: 180 }, { ...source, x: 22, spin: 60 }, mirror]
  position(cad.rebase(shifted, 2, 0), 214, 5, 5, 285)
  const stored = readProject(JSON.stringify({ ...empty(), features: [part], instances: shifted }))
  assert.deepEqual(stored.instances, shifted)
  const shape = cad.build(stored.features, stored.instances)!
  close(shape.volume, 128)
  close(shape.centroid[0], 196)
  close(shape.centroid[1], 5)
  close(shape.centroid[2], 6)
  assert.equal(shape.topology.shells, 2)
  assert.equal(shape.topology.euler, 4)
  const step = new TextDecoder().decode(cad.step(shape))
  assert.equal(step.match(/MANIFOLD_SOLID_BREP\(/g)?.length, 2)
  assert.doesNotMatch(step, /NaN|Infinity/)
})

test('YZ, XZ and XY mirrors allow negative offsets, preserve rigid geometry and support changing source', () => {
  const secondary = { ...mirror, mirror_axis: 2, mirror_offset: -2 }
  const a = [datum, source, secondary]
  position(cad.rebase(a, 2, 0), 109, 30, 5, 45)
  position(cad.rebase([datum, source, { ...secondary, mirror_heading: 0 }], 2, 0), 109, 30, 5, 135)
  const b = [datum, source, { ...mirror, mirror_axis: 3, mirror_offset: -2 }]
  position(cad.rebase(b, 2, 0), 95, 30, -5, 135)
  const direct = { ...secondary, ...cad.rebase(a, 2, 1) }
  position(cad.rebase([datum, source, direct], 2, 0), 100, -14, 2, -90)
  const moved = { ...datum, x: 13, y: -7, z: 5, angle: 25 }
  const body = cad.build([part], [moved, { ...mirror, parent: 1 }])!
  close(body.volume, 64)
  close(body.centroid[0], -5)
  close(body.centroid[1], -7)
  close(body.centroid[2], 6)
})

test('mirror links reject mixed motion modes, literal transforms, bad axes and invalid sources', () => {
  for (const patch of [
    { parent: 0 },
    { parent: 3 },
    { fixed: true },
    { mate: 1 },
    { mate: 0 },
    { spin: 1 },
    { lead: 20 },
    { driver: 1 },
    { travel: 1 },
    { cross_travel: 1 },
    { x: 2 },
    { angle: 5 },
    { mirror_axis: 0 },
    { mirror_axis: 4 },
    { mirror_offset: 10001 },
    { mirror_heading: 2 },
  ]) {
    const instances = [datum, source, { ...mirror, ...patch }]
    assert.throws(() => cad.build([part], instances), /mirror|mate|earlier|10,000/i, JSON.stringify(patch))
    assert.throws(() => cad.rebase(instances, 2, 0))
  }
  for (const patch of [{ mirror_axis: 1.5 }, { mirror_heading: 2 }, { mate: 1 }, { mirror_offset: null }]) {
    assert.throws(() =>
      readProject(
        JSON.stringify({ ...empty(), features: [part], instances: [datum, source, { ...mirror, ...patch }] }),
      ),
    )
  }
})

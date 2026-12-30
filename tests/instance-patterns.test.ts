import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const root = { x: 12, y: -3, z: 1, angle: 90, fixed: true }
const stock = feature({ width: 8, length: 4, depth: 2 })
const close = (a: number, b: number) => assert(Math.abs(a - b) < 1e-8, a + ' vs ' + b)
const grid = { source: 0, count: 3, step_x: 12, step_z: 1, rows: 2, row_y: 10 }
const radial = { source: 0, count: 4, circular: true, center_x: -15, center_y: 0, sweep: 360 }

test('linear grids produce editable parent offsets and follow a rotating, translated source', () => {
  const placements = cad.instancePattern([root], grid)
  assert.equal(placements.length, 5)
  assert.deepEqual(placements[0], { x: 12, y: 0, z: 1, angle: 0, parent: 1 })
  assert.deepEqual(placements[4], { x: 24, y: 10, z: 2, angle: 0, parent: 1 })
  const instances = [root, ...placements]
  const solid = cad.build([stock], instances)!
  close(solid.centroid[0], 7)
  close(solid.centroid[1], 9)
  close(solid.centroid[2], 3)
  close(solid.volume, 6 * 8 * 4 * 2)
  assert.equal(solid.topology.shells, 6)
  assert.equal(solid.topology.euler, 12)
  const step = new TextDecoder().decode(cad.step(solid))
  assert.equal(step.match(/MANIFOLD_SOLID_BREP\(/g)?.length, 6)
  assert.doesNotMatch(step, /NaN|Infinity/)
  const project = readProject(JSON.stringify({ ...empty(), features: [stock], instances }))
  project.instances[0].angle = 0
  project.instances[0].x = 40
  const pose = cad.rebase(project.instances, 5, 0)
  close(pose.x, 64)
  close(pose.y, 7)
  close(pose.z, 3)
})

test('full circles omit the duplicate end while signed partial arcs include it and optionally hold orientation', () => {
  const driver = { x: 30, y: 0, z: 5, angle: 0, parent: 1, mate: 1, spin: -90 }
  const copies = cad.instancePattern([root, driver], { ...radial, source: 1 })
  assert.deepEqual(
    copies.map((p) => p.angle),
    [90, 180, 270],
  )
  assert(copies.every((p) => p.parent === 2))
  const orbit = [root, driver, ...copies]
  const last = cad.rebase(orbit, 4, 0)
  close(last.x, -3)
  close(last.y, 12)
  close(last.z, 6)
  close(last.angle, 270)
  driver.spin = 0
  const rotated = cad.rebase(orbit, 4, 0)
  close(rotated.x, 27)
  close(rotated.y, 12)
  close(rotated.angle, 360)
  const arc = cad.instancePattern([root], { ...radial, count: 3, sweep: -120, rotate: false })
  assert.equal(arc.length, 2)
  close(arc[1].x, -22.5)
  close(arc[1].y, (-15 * Math.sqrt(3)) / 2)
  assert.deepEqual(
    arc.map((p) => p.angle),
    [0, 0],
  )
  close(cad.build([stock], [root, ...arc])!.volume, 3 * 64)
})

test('invalid patterns fail without mutating the source or adding partial occurrences', () => {
  for (const settings of [
    { ...grid, count: 1 },
    { ...grid, count: 2.5 },
    { ...grid, count: 17 },
    { ...grid, rows: 0 },
    { ...grid, source: 1 },
    { ...grid, step_x: 0, step_z: 0 },
    { ...grid, row_y: 0 },
    { ...grid, row_x: 12, row_y: 0, row_z: 1 },
    { ...grid, step_x: 9000 },
    { ...radial, sweep: 0 },
    { ...radial, sweep: 361 },
    { ...radial, rows: 2 },
    { ...radial, center_x: 0 },
    { ...radial, center_x: 1e-7 },
    { ...radial, sweep: 359.99999999 },
    { ...radial, center_y: Number.NaN },
  ])
    assert.throws(
      () => cad.instancePattern([root], settings),
      /pattern|invalid|10,000/i,
      JSON.stringify(settings),
    )
  assert.throws(() => cad.instancePattern([{ ...root, suppressed: true }], grid), /pattern/i)
  assert.throws(() => cad.instancePattern([{ ...root, parent: 1 }], grid), /earlier instance/i)
  assert.throws(() => cad.instancePattern(Array(32).fill(root), { ...grid, count: 2, rows: 1 }), /pattern/i)
  assert.equal(cad.instancePattern([root], { ...grid, count: 32, rows: 1 }).length, 31)
  assert.deepEqual(root, { x: 12, y: -3, z: 1, angle: 90, fixed: true })
})

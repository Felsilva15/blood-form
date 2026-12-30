import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, type Project } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))

test('relieved joint STEP and planar loops stay intact after translation near the workspace limits', () => {
  for (const [relief, bit, short_side] of [
    [2, 1, true],
    [2, 0.125, true],
    [1, 0.5, false],
  ] as const) {
    const doc: Project = {
      ...empty(),
      start_in_assembly: true,
      features: [feature({ width: 70, length: 36, depth: 4 })],
      components: [
        { name: 'Riser', material: 'Steel', features: [feature({ width: 70, length: 24, depth: 3 })] },
      ],
      instances: [
        { x: 9990, y: -9980, z: 9950, angle: 19, angle_x: -17, angle_y: 21, fixed: true },
        { component: 1, x: 0, y: 21, z: 2, angle: 0, angle_x: 90, parent: 1 },
      ],
    }
    const plan = cad.plateJoints(doc, {
      first: 0,
      others: [1],
      count: 2,
      width: 10,
      clearance: 0.25,
      side_gap: 0.15,
      chamfer: 0.2,
      relief,
      bit,
      short_side,
    })
    for (const { component, tools } of plan.edits)
      (component ? doc.components![component - 1].features : doc.features).push(...tools.map(feature))
    const { features, components, instances } = readProject(JSON.stringify(doc))
    assert.deepEqual(cad.interference(features, instances, components), [])
    const part = cad.build(features, instances, components)!
    const atOrigin = cad.build(features, [{ ...instances[0], x: 0, y: 0, z: 0 }, instances[1]], components)!
    const stats = (p: typeof part) =>
      cad.boundary(p).shells.map((s) => [s.faces.length, s.faces.reduce((n, f) => n + f.loops.length, 0)])
    assert.deepEqual(stats(part), stats(atOrigin))
    assert.ok(Math.abs(part.volume - atOrigin.volume) < 1e-6)
    const step = new TextDecoder().decode(cad.step(part))
    assert.equal(step.match(/=MANIFOLD_SOLID_BREP\(/g)?.length, 2)
    assert.equal(step.match(/=ADVANCED_FACE\(/g)?.length, atOrigin.topology.patches)
    assert.doesNotMatch(step, /NaN|Infinity/)
  }
})

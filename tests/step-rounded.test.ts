import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { feature, readProject } from '../src/project.ts'
const e = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const jaw = feature({
  sketch: true,
  shape: 4,
  width: 48,
  length: 32,
  path: [
    [0, 0],
    [48, 0],
    [48, 8],
    [14, 8],
    [14, 24],
    [48, 24],
    [48, 32],
    [0, 32],
  ].map(([x, y]) => ({ x, y })),
})
const edge = feature({ profile: 1, depth: 8, corner_radii: [5, 2, 2, 4, 4, 2, 2, 5] })
const move = feature({ transform: 1, dir_x: 1, dir_y: 2, dir_z: 3, angle: 75, x: 10, z: 27 })
const mirror = feature({ transform: 2, dir_x: 1, dir_z: 0 })
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-6, a + ' vs ' + b)
test('rounded C section retains unequal internal and external corner arcs and sharp corners after STEP', () => {
  for (const corner_radii of [edge.corner_radii, [0, 2, 0, 4, 4, 0, 2, 0]]) {
    for (const transforms of [[], [move], [mirror, move]]) {
      const src = e.build([jaw, { ...edge, corner_radii }, ...transforms])!
      const data = e.step(src)
      const { features } = readProject(e.importStep(data))
      assert.equal(features.at(-2)!.path.length, 8)
      assert.deepEqual([...features.at(-1)!.corner_radii!].sort(), [...corner_radii!].sort())
      const out = e.build(features)!
      near(src.analytic!.area, out.analytic!.area)
      near(src.analytic!.volume, out.analytic!.volume)
      for (let k = 0; k < 3; k++) {
        near(src.analytic!.centroid[k], out.analytic!.centroid[k])
        near(src.box.min[k], out.box.min[k])
        near(src.box.max[k], out.box.max[k])
      }
      assert.equal(
        new TextDecoder().decode(e.step(out)).match(/=CYLINDRICAL_SURFACE\(/g)?.length,
        corner_radii!.filter(Boolean).length,
      )
      const edit = features.at(-1)!
      edit.depth *= 2
      near(e.build(features)!.analytic!.volume, 2 * src.analytic!.volume)
    }
  }
})
test('rounded prism import checks cap ownership, circle geometry, orientation and wall supports', () => {
  const file = new TextDecoder().decode(e.step(e.build([jaw, edge])!))
  for (const broken of [
    file.replace(/(CIRCLE\('',#\d+,)[^)]+/, '$117.'),
    file.replace(/(CYLINDRICAL_SURFACE\('',#\d+,)[^)]+/, '$118.'),
    file.replace(/(ADVANCED_FACE\('',\(#\d+\),#\d+,)\.F\./, '$1.T.'),
    file.replace(/(ORIENTED_EDGE\('',\*,\*,#\d+,)\.T\./, '$1.F.'),
    file.replace(/(VERTEX_POINT\('',)#\d+/, '$1#999999'),
    file.replace('EDGE_CURVE', 'SURFACE_CURVE'),
    file.replace('PLANE(', 'UNKNOWN('),
  ]) {
    assert(broken !== file)
    assert.throws(() => e.importStep(new TextEncoder().encode(broken)), /STEP/)
  }
})

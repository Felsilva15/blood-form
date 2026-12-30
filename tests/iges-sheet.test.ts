import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { feature, readProject } from '../src/project.ts'

const wasm = await readFile(new URL('../src/bloodform.wasm', import.meta.url))
const cad = await startEngine(wasm)
const gallery = await galleryKernel(wasm)
const hood = () => readProject(new TextDecoder().decode(gallery.read(464, 3)))
const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes)
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-7, a + ' vs ' + b)

test('IGES weighted cylinder survives UV holes, edited translation, reload and standalone support export', () => {
  const doc = hood()
  const f = doc.features[0]
  f.x = 20
  f.z = 7
  for (const holes of [true, false]) {
    if (!holes) f.trim_wires = undefined
    const bytes = cad.sheetIges(doc.features, 0)
    assert.equal(bytes.length % 81, 0)
    assert.equal(decode(bytes).includes('144,'), holes)
    assert.match(decode(bytes), /128,2,1,2,1,0,0,0,0,0/)
    const saved = readProject(cad.importIges(bytes))
    const restored = readProject(JSON.stringify(saved))
    const net = restored.features[0].control_net!
    near(net.weights![1], Math.SQRT1_2)
    near(net.points[1].x, 36)
    near(net.points[4].z, 37)
    assert.deepEqual(restored.features[0].trim_wires, f.trim_wires)
    assert.equal(cad.build(restored.features), null)
    assert.deepEqual(cad.patchWires(restored.features)[0].wire_sizes, holes ? [4, 4] : [])
    const rt = readProject(cad.importStep(cad.sheetStep(restored.features, 0)))
    near(rt.features[0].control_net!.points[4].z, 37)
  }
  f.hidden = true
  assert.throws(() => cad.sheetIges(doc.features, 0))
})

test('IGES sewn spline supports retain topology, integrated mass and mirrored placements', () => {
  for (const id of [171, 172, 173, 174, 175, 176]) {
    const fs = readProject(cad.importStep(gallery.read(id, 1))).features
    for (const rows of [
      fs,
      [
        ...fs,
        feature({ transform: 2, dir_x: 1, dir_z: 0 }),
        feature({ transform: 1, x: 10, y: 3, z: 20, angle: 30 }),
      ],
    ]) {
      const part = cad.build(rows)!
      const bytes = cad.iges(part)
      assert.match(decode(bytes), /128,/)
      const restored = readProject(cad.importIges(bytes))
      assert.equal(restored.features.at(-1)?.shell_kind, 16)
      const result = cad.build(restored.features)!
      assert.equal(result.topology.euler, part.topology.euler)
      assert.equal(result.topology.shells, part.topology.shells)
      near(result.analytic!.volume, part.analytic!.volume)
      near(result.analytic!.area, part.analytic!.area)
      part.analytic!.centroid.forEach((x, i) => near(result.analytic!.centroid[i], x))
    }
  }
})

test('IGES spline reader rejects wrong domain, unsupported dual curves, dangling references and gaps', () => {
  const text = decode(cad.sheetIges(hood().features, 0))
  for (const [a, b] of [
    ['128,2,1,2,1', '128,2,1,3,1'],
    ['142,0,1,', '142,0,3,'],
    [',0,1;', ',1,1;'],
    ['144,1,1,1,', '144,1,1,2,'],
  ]) {
    const bad = text.replace(a, b)
    assert.notEqual(bad, text)
    assert.throws(() => cad.importIges(new TextEncoder().encode(bad)), /IGES/)
  }
})

test('IGES export follows the accepted body when a stored spline shell is suppressed', () => {
  const fs = readProject(cad.importStep(gallery.read(171, 1))).features
  fs.at(-1)!.hidden = true
  fs.push(feature({ shape: 8, width: 12, length: 8, depth: 4 }))
  const part = cad.build(fs)!
  const bytes = cad.iges(part)
  assert.match(decode(bytes), /186,/)
  const restored = cad.build(readProject(cad.importIges(bytes)).features)!
  near(restored.volume, part.volume)
})

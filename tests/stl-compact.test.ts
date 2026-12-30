import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { readProject } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))

// Independent binary torus. Zero normals request the right hand rule.
// The 149 by 151 grid fills the last complete facet of the transport budget.
function torus(n: number, m: number, x = 0) {
  const buf = Buffer.alloc(84 + n * m * 100)
  buf.writeUInt32LE(2 * n * m, 80)
  let t = 84
  function point(i: number, j: number) {
    const a = (2 * Math.PI * (i % n)) / n,
      b = (2 * Math.PI * (j % m)) / m,
      d = 10 + 2 * Math.cos(b)
    return [x + d * Math.cos(a), d * Math.sin(a), 2 * Math.sin(b)]
  }
  for (let i = 0; i < n; i++)
    for (let j = 0; j < m; j++) {
      const a = point(i, j),
        b = point(i + 1, j),
        c = point(i + 1, j + 1),
        d = point(i, j + 1)
      for (const triangle of [
        [a, b, c],
        [a, c, d],
      ]) {
        triangle.flat().forEach((v, k) => buf.writeFloatLE(v, t + 12 + 4 * k))
        t += 50
      }
    }
  return buf
}

test('maximum binary STL reloads below the project limit without changing a stored triangle', () => {
  const bytes = torus(149, 151)
  assert.equal(bytes.length, 2249984)
  const imported = cad.importStl(bytes)
  const json = JSON.stringify(readProject(imported))
  assert.ok(Buffer.byteLength(json) <= 1_000_000)
  const doc = readProject(json)
  const stock = doc.features[0]
  assert.equal(stock.shell_kind, 50)
  const packed = stock.facets!.compact!
  const xyz = Buffer.from(packed.xyz_f32_le, 'base64')
  const indices = Buffer.from(packed.tri_u16_le, 'base64')
  assert.equal(indices.length, 44998 * 6)
  assert.equal(xyz.length, 22499 * 12)
  for (let i = 0; i < 44998; i++)
    for (let j = 0; j < 3; j++) {
      const vertex = indices.readUInt16LE(6 * i + 2 * j)
      for (let k = 0; k < 3; k++)
        assert.equal(xyz.readFloatLE(12 * vertex + 4 * k), bytes.readFloatLE(96 + 50 * i + 12 * j + 4 * k))
    }
  const model = cad.build(doc.features)!
  assert.equal(model.topology.euler, 0)
  const v = model.volume
  stock.depth *= 1.5
  assert.ok(Math.abs(cad.build(doc.features)!.volume - 1.5 * v) < 1e-6)
  const over = Buffer.concat([bytes, bytes.subarray(84, 134)])
  over.writeUInt32LE(44999, 80)
  assert.throws(() => cad.importStl(over), /STL/)
})

test('legacy STL keeps numeric arrays through the original input limit', () => {
  const doc = readProject(cad.importStl(torus(101, 99)))
  assert.equal(doc.features[0].facets!.indices.length, 59994)
  assert.equal(doc.features[0].facets!.compact, undefined)
})

test('separate shells share the binary transport budget and reopen with their own transforms', () => {
  const left = torus(72, 72, -20)
  const right = torus(72, 72, 20)
  const pair = Buffer.concat([left, right.subarray(84)])
  pair.writeUInt32LE(4 * 72 * 72, 80)
  const doc = readProject(JSON.stringify(readProject(cad.importStl(pair))))
  assert.equal(doc.instances.length, 2)
  assert.equal(doc.components?.length, 2)
  for (const component of doc.components!) {
    assert.equal(component.features.length, 1)
    assert.ok(component.features[0].facets?.compact)
  }
  const restored = cad.build(doc.features, doc.instances, doc.components)!
  assert.equal(restored.topology.shells, 2)
  assert.equal(restored.topology.euler, 0)
  assert.ok(Math.abs(restored.centroid[0]) < 1e-9)
  assert.equal(restored.box.min[0], -32)
  assert.equal(restored.box.max[0], 32)
  const single = cad.build(readProject(cad.importStl(left)).features)!
  assert.ok(Math.abs(restored.volume - 2 * single.volume) < 1e-6)
})

test('compact stock rejects ambiguous arrays, invalid records and damaged geometry', () => {
  const doc = readProject(cad.importStl(torus(100, 100)))
  const stock = doc.features[0].facets!
  const valid = stock.compact!
  const reload = () => readProject(JSON.stringify(doc))
  stock.vertices = [1, 2, 3]
  assert.throws(reload, /valid BloodForm/)
  stock.vertices = []
  stock.indices = [0, 1, 2]
  assert.throws(reload, /valid BloodForm/)
  stock.indices = []
  for (const damaged of [
    { ...valid, xyz_f32_le: '!' + valid.xyz_f32_le.slice(1) },
    { ...valid, tri_u16_le: valid.tri_u16_le.slice(1) },
    { ...valid, tri_u16_le: 'A'.repeat(44999 * 8) },
  ]) {
    stock.compact = damaged
    assert.throws(reload, /valid BloodForm/)
    assert.throws(() => cad.build(doc.features), /imported solid/)
  }
  const xyz = Buffer.from(valid.xyz_f32_le, 'base64')
  xyz.writeFloatLE(NaN, 0)
  const tri = Buffer.from(valid.tri_u16_le, 'base64')
  tri.writeUInt16LE(65535, 0)
  for (const damaged of [
    { ...valid, xyz_f32_le: xyz.toString('base64') },
    { ...valid, tri_u16_le: tri.toString('base64') },
  ]) {
    stock.compact = damaged
    assert.throws(() => cad.build(reload().features), /imported solid/)
  }
  stock.compact = valid
  assert.equal(cad.build(reload().features)!.topology.euler, 0)
})

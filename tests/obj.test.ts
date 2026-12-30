import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { feature, readProject } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const text = new TextDecoder()
const part = cad.build([
  feature({ width: 31.875, length: 19.125, depth: 3.5, x: 2.25, z: -5.625 }),
  feature({ width: 7.75, length: 4.25, cut: true, through: true }),
])!

test('OBJ uses one-based face references, exact millimeter coordinates and the original winding', () => {
  const raw = text.decode(cad.obj(part))
  const coordinates: number[] = []
  const indices: number[] = []
  for (const line of raw.trim().split('\n')) {
    if (line.startsWith('#')) continue
    const [word, ...values] = line.trim().split(/\s+/)
    assert.equal(values.length, 3)
    if (word === 'v') coordinates.push(...values.map(Number))
    else {
      assert.equal(word, 'f')
      for (const id of values) {
        assert.match(id, /^[1-9]\d*$/)
        indices.push(Number(id) - 1)
      }
    }
  }
  assert.deepEqual(indices, [...part.mesh.triVerts])
  assert.deepEqual(
    coordinates,
    [...part.mesh.vertProperties].map((n) => n + 0),
  )
  for (const change of [
    { triVerts: part.mesh.triVerts.slice(3) },
    { vertProperties: new Float64Array(part.mesh.vertProperties.length) },
  ]) {
    assert.throws(() => cad.obj({ ...part, mesh: { ...part.mesh, ...change } }), /OBJ/)
  }
})

test('OBJ reopens with a closed through slot, keeps its outline on save and can be cut again', () => {
  const project = readProject(cad.importObj(cad.obj(part)))
  const copy = readProject(JSON.stringify(project))
  const p = cad.build(copy.features)!
  assert.equal(p.topology.euler, 0)
  assert.equal(p.topology.voids, 0)
  assert.ok(Math.abs(part.volume - p.volume) < 1e-7)
  const tool = feature({ shape: 1, width: 2, x: -8, cut: true, through: true })
  const next = cad.build([...copy.features, tool])!
  assert.equal(next.topology.euler, -2)
  assert.ok(next.volume < p.volume)
})

test('relative vertex and texture references work without material files', () => {
  const data = [
    'o Tip',
    'v 0 0 0',
    'v 8 0 0',
    'v 0 6 0',
    'v 0 0 5',
    'vt 0 0',
    'vt 1 0',
    'vt 0 1',
    'vn 0 0 -1',
    'f -4/-3/1 -2/-2/1 -3/-1/1',
    'f 1 2 4',
    'f 1 4 3',
    'f 4 2 3',
  ].join('\r\n')
  const open = (s: string) => readProject(cad.importObj(new TextEncoder().encode(s)))
  const body = cad.build(open(data).features)!
  assert.equal(body.topology.shells, 1)
  assert.ok(Math.abs(body.volume - 40) < 1e-8)
  for (const bad of [
    data.replace('-4/-3', '0/-3'),
    data.replace('-2/-2', '-2/4'),
    data.replace('-3/-1/1', '-3/-1/2'),
    data.replace('v 8', 'v NaN'),
    data.replace('f 4 2 3', ''),
    data.replace('f 4 2 3', 'f 4 1 2'),
    data + '\nl 1 2',
    data + '\nf 1 2 3 4',
  ]) {
    assert.throws(() => open(bad), /OBJ/)
  }
})

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { feature, type Feature } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
function entities(row: Partial<Feature>) {
  return new TextDecoder().decode(cad.dxf(feature(row))).split('ENTITIES\n')[1]
}
test('tube profile DXF contains both nominal circles at every pattern position', () => {
  const text = entities({ shape: 8, width: 20, length: 10, x: 4, y: 8, nx: 2, dx: 32 })
  const records = [...text.matchAll(/AcDbCircle\n10\n([^\n]+)\n20\n([^\n]+)\n40\n([^\n]+)/g)]
  assert.deepEqual(
    records.map((hit) => hit.slice(1).map(Number)),
    [
      [-12, 8, 10],
      [-12, 8, 5],
      [20, 8, 10],
      [20, 8, 5],
    ],
  )
  assert(!text.includes('LWPOLYLINE'))
})
test('DXF ellipses use the rotated major axis and minor to major ratio', () => {
  for (const [width, length, angle, x, y] of [
    [20, 10, 90, 0, 10],
    [10, 20, 0, 0, 10],
    [10, 20, 90, -10, 0],
  ]) {
    const text = entities({ shape: 5, width, length, angle })
    assert(text.includes('AcDbEllipse\n'))
    const fields = text.trim().split('\n')
    const get = (key: string) => Number(fields[fields.indexOf(key) + 1])
    assert(Math.abs(get('11') - x) < 1e-10 && Math.abs(get('21') - y) < 1e-10)
    assert.equal(get('40'), 0.5)
    assert.equal(get('41'), 0)
    assert.equal(get('42'), 2 * Math.PI)
  }
})
test('DXF refuses solids without a single nominal profile, unresolved links and construction geometry', () => {
  for (const row of [{ shape: 6 }, { shape: 7 }, { datum: 1 }, { dress: 1 }, { profile: 1 }, { form: 2 }])
    assert.throws(() => entities(row))
})
test('circular ellipses, slots and fully rounded squares cut the same thin coaxial wall', () => {
  const blank = feature({ shape: 1, width: 2000, depth: 10 })
  for (const shape of [2, 0, 5]) {
    const hole = feature({
      shape,
      width: 1999.8,
      length: 1999.8,
      radius: shape === 0 ? 999.9 : 0,
      through: true,
      cut: true,
      angle: 1,
    })
    const p = cad.build([blank, hole])!
    assert.equal(p.topology.shells, 1)
    assert.equal(p.topology.euler, 0)
    assert(p.analytic)
    assert(Math.abs(p.analytic.volume - 10 * Math.PI * 0.1 * 1999.9) < 1e-7)
  }
})

test('a single sketch outline rejects ambiguous solid profiles, unresolved links and invalid planes', () => {
  for (const row of [
    { shape: 6 },
    { shape: 7 },
    { shape: 8 },
    { datum: 1 },
    { dress: 1 },
    { profile: 1 },
    { form: 2 },
  ]) {
    assert.throws(() => cad.outline(feature(row), 0), /profile/)
  }
  assert.throws(() => cad.outline(feature({ sketch: true }), NaN), /profile/)
})

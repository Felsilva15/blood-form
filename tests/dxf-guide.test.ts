import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { feature, readProject, type Feature } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const p = (x: number, y: number) => ({ x, y, z: 0 })
const line = feature({ datum: 39, rail: [p(2, 1), p(10, 6)] })
const chain = feature({ datum: 39, rail: [...line.rail, p(12, 28), p(30, 16)] })
const half = feature({ datum: 40, rail: [p(20, 0), p(0, 20), p(-20, 0)] })
const major = feature({ datum: 40, rail: [p(20, 0), p(-20, 0), p(0, -20)] })
const cubic = feature({ datum: 41, rail: [p(14, 18), p(20, 26), p(25, 2), p(40, -12)] })
const output = (rows: Feature[]) => new TextDecoder().decode(cad.curveDxf(rows, rows.length - 1))
const load = (text: string) => readProject(cad.importDxf(new TextEncoder().encode(text))).features
const points = (rows: Feature[]) => cad.curvePaths(rows)[0].vertices
const near = (a: number[], b: number[]) => {
  assert.equal(a.length, b.length)
  for (let i = 0; i < a.length; i++) assert(Math.abs(a[i] - b[i]) < 1e-7, a[i] + ' vs ' + b[i])
}

test('guide exchange preserves WCS positions, direction and chord counts across OCS orientations', () => {
  for (const [dir_x, dir_y, dir_z] of [
    [0, 0, -1],
    [0, -1, 0],
    [1, 0, 0],
    [0.001, 0.02, -1],
    [0.001, 0, 1],
    [1, 2, 3],
  ]) {
    const plane = feature({ datum: 5, dir_x, dir_y, dir_z, x: 4, y: -3, z: 7 })
    for (const reverse of [false, true]) {
      for (const guide of [line, chain, half, major, cubic]) {
        const source = [plane, { ...guide, reference: 1, reverse }]
        const text = output(source)
        const rows = load(text)
        assert.equal(cad.build(rows), null)
        assert.equal(rows.at(-1)?.datum, guide.datum)
        assert.equal(rows.at(-1)?.rail.length, guide.rail.length)
        near(points(rows), points(source))
        const entity = text.split('\nENTITIES\n0\n')[1].split('\n')[0]
        const copy = output(rows)
        assert(copy.includes('\n0\n' + entity + '\n'))
        near(points(load(copy)), points(source))
      }
    }
  }
})

test('DXF guide unit conversion scales positions, radii and controls once and keeps angles', () => {
  for (const guide of [line, chain, major, cubic]) {
    for (const [unit, scale] of [
      [0, 1],
      [1, 25.4],
      [4, 1],
      [5, 10],
      [6, 1000],
    ]) {
      const reduced = { ...guide, rail: guide.rail.map(({ x, y }) => p(x / 10, y / 10)) }
      const file = output([reduced]).replace('$INSUNITS\n70\n4', '$INSUNITS\n70\n' + unit)
      const rows = load(file)
      near(
        points(rows),
        points([reduced]).map((v) => v * scale),
      )
      near(points(load(output(rows))), points(rows))
    }
  }
})

test('straight lightweight guides and maximum-length 3D polylines remain open and editable', () => {
  const rail = Array.from({ length: 64 }, (_, i) => p(i, i % 2 ? -7 : 7))
  const a = output([{ ...chain, rail }])
  const rows = load(a)
  assert.equal(rows[0].rail.length, 64)
  assert.equal(output(rows).match(/0\nVERTEX\n/g)?.length, 64)
  const body = rail.map(({ x, y }) => '10\n' + x + '\n20\n' + y + '\n').join('')
  const head = '0\nSECTION\n2\nENTITIES\n0\nLWPOLYLINE\n70\n128\n90\n'
  const end = '0\nENDSEC\n0\nEOF'
  const light = load(head + '64\n' + body + end)
  near(points(rows), points(light))
  assert.throws(() => load(head + '65\n' + body + '10\n64\n20\n7\n' + end), /DXF/)
  light[0].rail[0].y = 22
  near(points(load(output(light))), points(light))
})

test('sequence, visibility, nonplanarity, cubic knot and entity errors reject the whole file', () => {
  const a = output([chain])
  const b = output([cubic])
  const c = output([major])
  for (const [text, token, replacement] of [
    [a, 'SEQEND', 'VERTEX'],
    [a, '70\n8', '70\n9'],
    [a, '70\n32', '70\n32\n60\n1'],
    [a, '70\n32', '70\n32\n330\nA'],
    [a, 'VERTEX', 'LINE'],
    [a, '30\n0.0', '30\n3.0'],
    [a, 'ENDSEC', 'POINT\n0\nENDSEC'],
    [b, '71\n3', '71\n4'],
    [b, '70\n0', '70\n4'],
    [b, '40\n1.0', '40\n0.5'],
    [b, '73\n4', '73\n3'],
    [b, '30\n0.0', '30\n2.0'],
    [b, '74\n0', '74\n0\n41\n0.5'],
    [c, '210\n', '210\n0\n210\n'],
    [c, '40\n20.0', '40\n-20.0'],
    [c, 'AcDbArc', 'AcDbEllipse'],
    [c, '51\n270.0', '51\n0.0'],
    [c, '51\n270.0', '51\n1e99'],
  ]) {
    const bad = text.replace(token, replacement)
    assert.notEqual(bad, text, token)
    assert.throws(() => load(bad), /DXF/, replacement)
  }
})

test('support inference preserves near-axis inclines and translated local coordinates', () => {
  for (const plane of [
    feature({ datum: 5, dir_x: 8e-11, dir_y: 6e-11 }),
    feature({ datum: 5, x: 9000, y: 8000, z: 7500 }),
  ]) {
    const rows = [plane, { ...line, reference: 1, rail: [p(1500, 3000), p(5000, 3000), p(5000, 6000)] }]
    const after = load(output(rows))
    near(points(after), points(rows))
  }
})

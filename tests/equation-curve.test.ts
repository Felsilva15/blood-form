import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature, type Feature } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const guide = feature({
  name: 'Guide',
  datum: 62,
  equation_x: '60*t',
  equation_y: '6*sin(t*360)',
  t_start: 0,
  t_end: 1,
})
const spiral = {
  ...guide,
  equation_x: '15*cos(360*t)',
  equation_y: '15*sin(360*t)',
  equation_z: '7*t+14*t*t',
}
const profile = feature({ name: 'Strip', sketch: true, reference: 1, width: 2, length: 3 })
const sweep = feature({ name: 'Sweep', form: 4, profile: 2, reference_c: 1 })
const doc = (features: Feature[]) => readProject(JSON.stringify({ ...empty(), features }))
const near = (a: number, b: number, tol = 1e-8) => assert(Math.abs(a - b) < tol, a + ' vs ' + b)
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes)

test('both editable gallery paths share world stations with sweep and DXF', () => {
  for (const path of [guide, spiral]) {
    const rows = doc([path, profile, sweep]).features
    const points = cad.curvePaths(rows)[0].vertices
    const wire = text(cad.curveDxf(rows, 0))
    const solid = cad.build(rows)!
    const n = points.length / 3
    assert(n > 4 && n <= 65)
    assert.equal(wire.match(/\nVERTEX\n/g)?.length, n)
    let length = 0
    for (let j = 0; j < points.length; j += 3) {
      const x = points[j],
        y = points[j + 1],
        z = points[j + 2]
      if (path === guide) near(y, 6 * Math.sin((Math.PI * x) / 30))
      else {
        const t = (Math.sqrt(49 + 56 * z) - 7) / 28
        near(x, 15 * Math.cos(2 * Math.PI * t))
        near(y, 15 * Math.sin(2 * Math.PI * t))
      }
      if (j > 0) length += Math.hypot(x - points[j - 3], y - points[j - 2], z - points[j - 1])
    }
    near(solid.volume, 6 * length, 1e-6)
    assert.equal(solid.topology.euler, 2)
    assert.match(text(cad.step(solid)), /MANIFOLD_SOLID_BREP/)
    assert.equal(cad.stl(solid).length, 84 + (50 * solid.mesh.triVerts.length) / 3)
    const reversed = cad.curvePaths([{ ...path, reverse: true }])[0].vertices
    for (let j = 0; j < n; j++)
      for (let k = 0; k < 3; k++) near(reversed[3 * j + k], points[3 * (n - 1 - j) + k])
  }
})

test('parametric edits update linked plane placement and path datums', () => {
  const plane = feature({ name: 'Offset', datum: 1, z: 12, parameters: 'let reach = 2' })
  const row = {
    ...guide,
    reference: 1,
    equation_x: 'inch*t',
    equation_y: '2*cm',
    parameters: 't_end = reach',
  }
  const point = feature({ name: 'On rail', datum: 35, reference: 2, edge_fraction: 0.25 })
  const rows = doc([plane, row, point]).features
  const points = cad.curvePaths(rows)[0].vertices
  assert.deepEqual(points, [0, 20, 12, 50.8, 20, 12])
  assert.equal(cad.resolveParameters(rows)[1].t_end, 2)
  rows[0].parameters = 'let reach = 3'
  rows[0].z = 14
  const moved = cad.curvePaths(rows)[0].vertices
  near(moved[3], 76.2)
  near(moved[5], 14)
  assert.deepEqual(cad.curvePaths([{ ...plane, hidden: true }, row, point]), [])
  assert.throws(() => removeFeature(doc(rows), 0))
  assert.throws(() => removeFeature(doc(rows), 1))
})

test('smooth curvature is evaluated from the equations independently of tessellation', () => {
  const parabola = { ...guide, equation_x: 't', equation_y: 't*t/(2*cm)', t_start: -5, t_end: 5 }
  for (const reverse of [true, false])
    for (const u of [0, 0.16, 0.5, 0.719, 1]) {
      const t = 10 * (reverse ? 1 - u : u) - 5
      const result = cad.curvature([{ ...parabola, reverse }], 0, u)
      near(result.point.x, t)
      near(result.point.y, (t * t) / 20)
      near(result.k1, ((reverse ? -1 : 1) * 0.1) / (1 + (t / 10) ** 2) ** 1.5)
    }
  const root = { ...guide, equation_x: 't', equation_y: 'sqrt(25-t*t)', t_start: -3, t_end: 3 }
  near(cad.curvature([root], 0, 0.4).k1, -0.2)
  const kink = { ...guide, equation_x: 't', equation_y: '0.05*abs(t-0.5)' }
  assert.throws(() => cad.curvature([kink], 0, 0.5), /undefined/)
})

test('closed outlines retain one seam and cannot be mistaken for an open sweep', () => {
  const loop = { ...guide, equation_x: '12*cos(t)', equation_y: '8*sin(t)', t_end: 360 }
  const rows = doc([loop]).features
  const v = cad.curvePaths(rows)[0].vertices
  const dxf = text(cad.curveDxf(rows, 0))
  assert.match(dxf, /\n70\n9\n/)
  assert.equal(dxf.match(/\nVERTEX\n/g)?.length, v.length / 3 - 1)
  assert.deepEqual(v.slice(0, 3), v.slice(-3))
  assert.throws(() => cad.build([loop, profile, sweep]))
  assert.throws(() => cad.build([{ ...loop, t_end: 720 }]))
})

test('invalid fields, scripts, tiny spans, singularities and excessive oscillation fail closed', () => {
  for (const invalid of [
    { equation_x: '' },
    { equation_y: 't'.repeat(193) },
    { reference: 2 },
    { reference_b: 1 },
    { rail: [{ x: 1, y: 1, z: 0 }] },
  ])
    assert.throws(() => doc([{ ...guide, ...invalid }]))
  assert.throws(() => doc([feature({ equation_x: '1' })]))
  for (const invalid of [
    { equation_x: 't;alert(1)' },
    { equation_x: 't*t+' },
    { equation_x: '('.repeat(36) + 't' + ')'.repeat(36) },
    { equation_y: '6*sin(46080*t)' },
    { equation_z: '1/(t-0.5)' },
    { equation_z: 'sqrt(-1)' },
    { equation_z: '15000' },
    { t_end: 0 },
    { t_end: -1 },
    { t_start: 10001 },
    { t_end: 1e-9 },
  ])
    assert.throws(() => cad.build([{ ...guide, ...invalid }]))
  const old = doc([feature({ shape: 1, width: 5 })])
  assert(!JSON.stringify(old).includes('equation_x'))
  assert(!JSON.stringify(old).includes('t_start'))
})

test('suppression does not hide invalid links, changed datums or invalid equation intervals', () => {
  const hidden = { ...guide, hidden: true }
  for (const invalid of [{ datum: 1 }, { datum: 0 }, { t_end: NaN }, { t_start: Infinity }, { t_end: '1' }])
    assert.throws(() => readProject(JSON.stringify({ ...empty(), features: [{ ...hidden, ...invalid }] })))
  const badSupport = feature({ datum: 3, hidden: true })
  assert.throws(() => doc([badSupport, { ...hidden, reference: 1 }]))
  assert.throws(() => cad.build([badSupport, { ...hidden, reference: 1 }]))
  assert.throws(() => cad.build([{ ...hidden, parameters: 't_end = 10001' }]))
  const driven = { ...guide, equation_y: '0', parameters: 't_end = span' }
  const station = feature({ datum: 36, reference: 2, edge_fraction: 0.5 })
  const child = { ...guide, reference: 3, equation_x: '3*t', equation_y: '0' }
  for (const span of [1, 2]) {
    const plane = feature({ datum: 1, z: 3, parameters: 'let span = ' + span })
    const rows = doc([plane, { ...driven, reference: 1 }, station, child]).features
    const points = cad.curvePaths(rows)
    near(points[1].vertices[0], 30 * span)
    assert.equal(cad.resolveParameters(rows)[1].t_end, span)
    assert.deepEqual(cad.curvePaths([{ ...plane, hidden: true }, ...rows.slice(1)]), [])
  }
})

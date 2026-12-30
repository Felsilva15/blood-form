import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject } from '../src/project.ts'
const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const base = feature({
  shell_kind: 22,
  width: 60,
  length: 100,
  depth: 25,
  second: 18,
  angle: 90,
  draft: 90,
  radius: 3,
  thickness: 2,
  edge_fraction: 0.4,
})
const both = { ...base, right_hem: 10, left_hem: 8 }
const near = (a: number, b: number, e = 1e-7) => assert(Math.abs(a - b) < e, a + ' vs ' + b)
const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes)
const lines = (text: string) => [...text.matchAll(/\n8\nBEND_(UP|DOWN)\n100\nAcDbLine\n10\n([^\n]+)\n/g)]
const station = (text: string) =>
  Number(text.match(/\nCIRCLE\n100\nAcDbEntity\n8\nCUT\n100\nAcDbCircle\n10\n([^\n]+)/)![1])
test('paired open hems preserve tangencies, stock and the closed boundary', () => {
  const p = cad.build([both])!
  near(p.box.max[2], 35)
  assert.equal(p.topology.euler, 2)
  assert.equal(p.topology.shells, 1)
  assert.equal(cad.boundary(p).shells.length, 1)
  near(p.volume, 200 * (121 + 4 * 384 * Math.sin(Math.PI / 128)), 1e-5)
  const vs = p.mesh.vertProperties
  for (const [x, z] of [
    [35, 30],
    [33, 30],
    [30, 35],
    [30, 33],
    [25, 20],
    [27, 20],
    [-25, 15],
    [-27, 15],
  ]) {
    let ok = false
    for (let i = 0; i < vs.length; i += 3)
      if (Math.abs(vs[i] - x) < 1e-7 && Math.abs(vs[i + 2] - z) < 1e-7) ok = true
    assert(ok, x + ',' + z)
  }
  assert.match(decode(cad.step(p)), /MANIFOLD_SOLID_BREP/)
  const tilted = { ...both, angle: -65, draft: 77, right_hem_angle: -130, left_hem_angle: -140 }
  const q = cad.build([tilted])!
  assert.equal(q.topology.euler, 2)
  const t = cad.sheetStock([tilted], 0)
  near(q.volume / t.folded_volume, 1, 0.0001)
  assert.deepEqual(cad.build([{ ...tilted, edge_fraction: 0 }])!.mesh.vertProperties, q.mesh.vertProperties)
})
test('bend table and nominal DXF follow neutral axes and signed bend order', () => {
  const channel = { ...both, right_hem_angle: -180 }
  const report = cad.sheetStock([channel], 0)
  const blank = decode(cad.dxf(channel))
  const bends = lines(blank)
  assert.equal(bends.length, 4)
  assert.deepEqual(
    report.bends.map((r) => r.side),
    ['Left hem', 'Left', 'Right', 'Right hem'],
  )
  assert.deepEqual(
    report.bends.map((r) => r.angle),
    [180, 90, 90, -180],
  )
  const ba = (Math.PI * 3.8) / 2
  const starts = [8, 26 + 2 * ba, 86 + 3 * ba, 111 + 4 * ba]
  for (const [i, row] of report.bends.entries()) {
    near(row.flat_start, starts[i])
    near(row.flat_center, Number(bends[i][2]))
    near(row.flat_end, row.flat_start + row.allowance)
    assert.equal(bends[i][1], i < 3 ? 'UP' : 'DOWN')
  }
  near(report.bends[0].mid_x, -30)
  near(report.bends[0].mid_z, 26.8)
  near(report.bends[3].mid_x, 38)
  near(report.bends[3].mid_z, 33.8)
  near(report.straight_length, 121)
  near(report.allowance, 6 * ba)
  near(report.blank_width, 121 + 6 * ba)
  near(report.blank_volume, report.blank_width * 200)
  near(report.folded_volume, (121 + 12 * Math.PI) * 200)
  near(report.folded_area, 2 * ((121 + 12 * Math.PI) * 102 + 200))
  assert.equal(
    decode(cad.bendCsv([channel], 0))
      .trimEnd()
      .split('\r\n').length,
    5,
  )
})
test('a suppressed return releases its face references without reassigning primary flanges', () => {
  for (const face of [11, 12, 13, 14, 15, 16, 20, 21, 22, 23, 24, 25]) {
    const sketch = feature({ sketch: true, reference: 1, face, width: 1, length: 1 })
    const absent = cad.build([base, sketch])!
    const present = cad.build([both, sketch])!
    assert.equal(absent.inactive.has(1), face >= 20)
    assert.equal(present.inactive.has(1), face === 15 || face === 16)
    if (face >= 11 && face <= 14) assert.deepEqual(present.frames.get(1), absent.frames.get(1))
  }
  const original = cad.dxf(base)
  assert.deepEqual(cad.dxf({ ...both, right_hem: 0, left_hem: 0, right_hem_angle: -70 }), original)
  assert.throws(() => cad.sheetStock([{ ...both, hidden: true }], 0))
})
test('developed openings relocate on web and return, and through cuts hitting another wall fail', () => {
  const c = { ...both, right_hem_angle: -90, right_hem: 16 }
  const hole = feature({ shape: 1, width: 3, cut: true, through: true })
  const ba = (Math.PI * 3.8) / 2
  const web = decode(cad.developedDxf([c, hole]))
  near(station(web), 8 + 2 * ba + 18 + ba + 30)
  assert.equal(lines(web).length, 4)
  const returnSketch = feature({ shape: 1, width: 3, sketch: true, reference: 1, face: 20 })
  const pocket = feature({ cut: true, through: true, profile: 2 })
  const returns = decode(cad.developedDxf([c, returnSketch, pocket]))
  near(station(returns), 8 + 2 * ba + 18 + ba + 60 + ba + 25 + ba + 8)
  assert.throws(() => cad.developedDxf([both, returnSketch, pocket]))
  assert.throws(() => cad.developedDxf([both, { ...hole, x: 26, width: 1 }]))
})
test('saved hem dimensions and formulas replay after a document round trip', () => {
  const parameters =
    'let lip = 5\nright_hem = 3 * lip\nright_hem_angle = -90\nleft_hem = lip\nleft_hem_angle = 165'
  const doc = readProject(JSON.stringify({ ...empty(), features: [{ ...both, parameters }] }))
  assert.equal(doc.features[0].right_hem, 10)
  const stock = cad.sheetStock(doc.features, 0)
  assert.deepEqual(
    stock.bends.map((b) => b.angle),
    [165, 90, 90, -90],
  )
  near(stock.straight_length, 123)
  const solved = cad.resolveParameters(doc.features)
  near(solved[0].right_hem!, 15)
  assert.equal(lines(decode(cad.dxf(solved[0]))).length, 4)
  assert.throws(() => cad.build([feature({ right_hem: 3 })]))
})
test('hem bend limits and self contact reject the entire stock and its exports', () => {
  for (const bad of [
    { right_hem: 28 },
    { right_hem: 29 },
    { left_hem: 0.001 },
    { left_hem: -1 },
    { right_hem_angle: 181 },
    { left_hem_angle: 0 },
    { second: 0, draft: 0 },
    { second: 25, depth: 25, left_hem: 30, right_hem: 30, right_hem_angle: 90, left_hem_angle: 90 },
  ]) {
    const row = { ...both, ...bad }
    assert.throws(() => cad.build([row]))
    assert.throws(() => cad.dxf(row))
    assert.throws(() => cad.sheetStock([row], 0))
  }
  assert(cad.build([{ ...both, right_hem: 27.99 }]))
})

test('opposing circular returns can touch between polygon samples', () => {
  const angle = 112,
    depth = 25
  const width = 2 * (5 - depth * Math.cos((angle * Math.PI) / 180))
  const c = { ...both, angle, draft: angle, width, second: depth, left_hem: 2, right_hem: 2 }
  assert(cad.build([{ ...c, width: width + 0.001 }]))
  assert.throws(() => cad.build([c]))
  assert.throws(() => cad.dxf({ ...c, width: width - 0.00001 }))
})

test('ordinary projects and legacy channels stay free of unused return fields', () => {
  const raw = JSON.stringify({
    ...empty(),
    features: [base, feature({ shape: 1, width: 4, cut: true, through: true })],
  })
  assert.doesNotMatch(raw, /hem/)
  assert.deepEqual(JSON.parse(JSON.stringify(readProject(raw))), JSON.parse(raw))
  const wrong = feature({ right_hem_angle: 20 })
  assert.throws(() => readProject(JSON.stringify({ ...empty(), features: [wrong] })))
  for (const value of [null, false, '2', []])
    assert.throws(() =>
      readProject(JSON.stringify({ ...empty(), features: [{ ...base, right_hem: value }] })),
    )
})
test('edge treatments cannot carry sheet returns into a different feature type', () => {
  const blend = feature({ dress: 1, reference: 1, edge: 300, radius: 1 })
  assert(cad.build([feature({}), blend]))
  assert.throws(() => cad.build([feature({}), { ...blend, left_hem: 5 }]))
})

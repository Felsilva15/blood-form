import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { readProject } from '../src/project.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const bytes = (s: string) => new TextEncoder().encode(s)

// Fixed independent test geometry. A 6 x 4 x 3 right tetrahedron with
// six shared edges and four explicitly supported, oriented planes.
const entries = [
  '186,3,1,0',
  '514,4,21,1,31,1,41,1,51,1',
  '502,4,0.,0.,0.,6.,0.,0.,0.,4.,0.,0.,0.,3.',
  '504,6,9,5,1,5,2,11,5,1,5,3,13,5,1,5,4,15,5,2,5,3,17,5,2,5,4,19,5,3,5,4',
  '110,0.,0.,0.,6.,0.,0.',
  '110,0.,0.,0.,0.,4.,0.',
  '110,0.,0.,0.,0.,0.,3.',
  '110,6.,0.,0.,0.,4.,0.',
  '110,6.,0.,0.,0.,0.,3.',
  '110,0.,4.,0.,0.,0.,3.',
  '510,23,1,1,29',
  '190,25,27',
  '116,0.,0.,0.,0',
  '123,0.,0.,-1.',
  '508,3,0,7,2,1,0,0,7,4,0,0,0,7,1,0,0',
  '510,33,1,1,39',
  '190,35,37',
  '116,0.,0.,0.,0',
  '123,0.,-1.,0.',
  '508,3,0,7,1,1,0,0,7,5,1,0,0,7,3,0,0',
  '510,43,1,1,49',
  '190,45,47',
  '116,0.,0.,0.,0',
  '123,-1.,0.,0.',
  '508,3,0,7,3,1,0,0,7,6,0,0,0,7,2,0,0',
  '510,53,1,1,59',
  '190,55,57',
  '116,6.,0.,0.,0',
  '123,2.,3.,4.',
  '508,3,0,7,4,1,0,0,7,6,1,0,0,7,5,0,0',
]
function fixture(rows = entries, matrix = 0, form124 = 0) {
  const seq = (n: number) => String(n).padStart(7)
  const line = (s: string, kind: string, n: number) => s.padEnd(72) + kind + seq(n)
  function chunks(data: string, width: number) {
    const lines: string[] = []
    while (data.length > width) {
      const end = data.lastIndexOf(',', width - 1) + 1
      assert.ok(end)
      lines.push(data.slice(0, end))
      data = data.slice(end)
    }
    return [...lines, data]
  }
  const globals = chunks(
    ',,5HGauge,5Ha.igs,5HGauge,5HGauge,32,38,6,308,15,,1.,2,2HMM,1,0.1,15H20240101.000000,1E-7,6.,,,11,0,15H20240101.000000,;',
    72,
  )
  const directory: string[] = [],
    parameters: string[] = []
  const record = (fields: (number | string)[]) => fields.map((f) => String(f).padStart(8)).join('')
  for (const [i, row] of rows.entries()) {
    const id = 2 * i + 1,
      type = Number(row.split(',')[0])
    const pieces = chunks(row + ';', 64)
    const form = type >= 500 ? 1 : type === 124 ? form124 : 0
    directory.push(
      line(
        record([
          type,
          parameters.length + 1,
          0,
          0,
          0,
          0,
          i === 0 ? matrix : 0,
          0,
          i ? '00010000' : '00000000',
        ]),
        'D',
        id,
      ),
    )
    directory.push(line(record([type, 0, 0, pieces.length, form, '', '', '', 0]), 'D', id + 1))
    for (const piece of pieces)
      parameters.push(line(piece.padEnd(64) + ' ' + seq(id), 'P', parameters.length + 1))
  }
  return [
    line('Gauge', 'S', 1),
    ...globals.map((s, i) => line(s, 'G', i + 1)),
    ...directory,
    ...parameters,
    line(
      'S' + seq(1) + 'G' + seq(globals.length) + 'D' + seq(directory.length) + 'P' + seq(parameters.length),
      'T',
      1,
    ),
    '',
  ].join('\n')
}
test('IGES shared-edge tetrahedron keeps dimensions, orientation and a closed shell after save', () => {
  const input = fixture()
  for (const scale of [1, 25.4]) {
    const doc = readProject(cad.importIges(bytes(scale === 1 ? input : input.replace('2,2HMM', '1,2HIN'))))
    const part = cad.build(readProject(JSON.stringify(doc)).features)!
    assert.equal(part.topology.euler, 2)
    assert.equal(part.topology.shells, 1)
    assert.ok(Math.abs(part.volume - 12 * scale ** 3) < 1e-7)
    assert.ok(Math.abs(part.area - (27 + 3 * Math.sqrt(29)) * scale ** 2) < 1e-7)
    part.centroid.forEach((x, i) => assert.ok(Math.abs(x - [1.5, 1, 0.75][i] * scale) < 1e-7))
  }
})
test('IGES refuses mismatched line endpoints, broken incidence, unsupported trims and orphan geometry', () => {
  for (const [index, value] of [
    [0, '186,3,0,0'],
    [1, '514,4,21,1,31,1,41,1,41,1'],
    [4, '110,0.,0.,0.,6.,0.,1.'],
    [11, '190,25,28'],
    [12, '116,0.,0.,1.,0'],
    [13, '123,0.,0.,1.'],
    [14, '508,3,0,7,2,0,0,0,7,4,0,0,0,7,1,0,0'],
    [14, '508,3,0,7,2,1,0,0,7,4,0,0,0,7,1,0,1,1,9'],
    [entries.length, '110,0.,0.,0.,5.,5.,5.'],
  ] as const) {
    const rows = [...entries]
    rows[index] = value
    assert.throws(() => cad.importIges(bytes(fixture(rows))), /IGES/, value)
  }
})

// Cases exercise a large closed stock boundary, an oversized spherical
// cut and caps with more than 16 inner wires.
test('IGES retains the fitted stock, rounded scoop and perforated cover', async () => {
  const { galleryKernel } = await import('../src/gallery-bridge.ts')
  const g = await galleryKernel(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
  for (const id of [388, 130, 0]) {
    const doc = readProject(cad.importStep(g.read(id, 1)))
    const original = cad.build(doc.features)!
    const data = cad.iges(original)
    if (id !== 388) assert.ok(data.length > 7_000_000)
    const restored = readProject(JSON.stringify(readProject(cad.importIges(data))))
    const rebuilt = cad.build(restored.features)!
    assert.equal(original.topology.euler, rebuilt.topology.euler)
    assert.equal(original.topology.voids, rebuilt.topology.voids)
    assert.ok(Math.abs(rebuilt.volume - original.volume) < 1e-8 * original.volume)
    assert.ok(Math.abs(rebuilt.area - original.area) < 1e-8 * original.area)
  }
})

test('IGES solid entities keep local dimensions and a translated component centroid', () => {
  const data = fixture(['150,12.,8.,4.,3.,-2.,7.,0.,1.,0.,.6,0.,.8', '154,8.,3.,40.,0.,0.,0.,0.,1.'])
  const doc = readProject(cad.importIges(bytes(data)))
  assert.equal(doc.components?.length, 2)
  assert.equal(doc.instances.length, 2)
  const body = cad.build(doc.features, doc.instances, doc.components, doc.material)!
  assert.equal(body.topology.shells, 2)
  assert.ok(Math.abs(doc.instances[1].x - 40) < 1e-7)
  assert.ok(Math.abs(doc.instances[1].z - 4) < 1e-7)
  assert.throws(() => cad.importIges(bytes(fixture(['154,-2.,3.']))), /IGES/)
})

test('IGES placements reflect without reversing the solid or the cone taper', () => {
  const reflection = '124,-2.,0.,0.,10.,0.,2.,0.,1.,0.,0.,2.,2.'
  for (const [source, volume, center] of [
    [entries, 12, [1.5, 1, 0.75]],
    [['152,6.,4.,3.,0.'], 36, [2, 4 / 3, 1.5]],
    [['156,3.,2.,0.'], 4 * Math.PI, [0, 0, 0.75]],
  ] as const) {
    const rows = [...source, reflection]
    const ref = 1 + source.length * 2
    const doc = readProject(cad.importIges(bytes(fixture(rows, ref, 1))))
    const part = cad.build(doc.features)!
    const measured = part.analytic ?? part
    assert.ok(Math.abs(measured.volume - 8 * volume) < 1e-6)
    const expected = [10 - 2 * center[0], 1 + 2 * center[1], 2 + 2 * center[2]]
    measured.centroid.forEach((x, i) => assert.ok(Math.abs(x - expected[i]) < 1e-7))
    assert.throws(() => cad.importIges(bytes(fixture(rows, ref, 0))), /IGES/)
  }
})

// An explicit uniform scale can compensate a very large source unit.
// The world axes must still be unit vectors after baking that scale.
test('IGES preserves the orientation of a tiny matrix applied to a large primitive', () => {
  const data = fixture(
    ['150,6E+31,4E+31,3E+31,1E+31,2E+31,3E+31', '124,1E-31,0.,0.,0.,0.,0.,-1E-31,0.,0.,1E-31,0.,0.'],
    3,
  )
  const doc = readProject(cad.importIges(bytes(data)))
  const part = cad.build(doc.features)!
  assert.ok(Math.abs(part.volume - 72) < 1e-7)
  part.centroid.forEach((x, i) => assert.ok(Math.abs(x - [4, -4.5, 4][i]) < 1e-7))
})

test('IGES refuses dangling directory references even on a valid primitive', () => {
  const lines = fixture(['150,6.,4.,3.']).split('\n')
  const pos = lines.findIndex((line) => line[72] === 'D')
  for (const [field, ref] of [
    [2, -1],
    [3, -1],
    [4, -1],
    [5, 1],
    [7, 1],
    [11, -1],
  ]) {
    const index = pos + Math.floor(field / 9)
    const offset = (field % 9) * 8
    const copy = [...lines]
    copy[index] = copy[index].slice(0, offset) + String(ref).padStart(8) + copy[index].slice(offset + 8)
    assert.throws(() => cad.importIges(bytes(copy.join('\n'))), /IGES/)
  }
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { feature, readProject } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const open = (bytes: Uint8Array) => readProject(cad.importStl(bytes))
const encoded = (s: string) => new TextEncoder().encode(s)
const stock = cad.build([feature({ width: 40, length: 20, depth: 5 })])!
const binary = cad.stl(stock)
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b)

test('STL box restores a sketch and editable depth from binary facets before and after a project save', () => {
  const data = binary.slice()
  data.set(encoded('solid is a legal binary header'))
  const doc = open(data)
  assert.equal(doc.name, 'Imported mesh')
  assert.equal(doc.features.length, 2)
  assert.ok(doc.features[0].sketch)
  assert.equal(doc.features[1].profile, 1)
  const loaded = readProject(JSON.stringify(doc))
  const part = cad.build(loaded.features)!
  near(part.volume, stock.volume)
  near(part.area, stock.area)
  assert.deepEqual(part.box, stock.box)
  near(cad.build(open(cad.stl(part)).features)!.volume, 4000)
  near(cad.build(readProject(cad.importStep(cad.step(part))).features)!.volume, 4000)
  loaded.features[1].depth = 12
  near(cad.build(loaded.features)!.volume, 9600)
})

// An independent text fixture with shared vertices and a triangular
// cross-section. Normals of zero mean infer the direction from winding.
const points = ['0 0 -2', '4 0 -2', '0 3 -2', '0 0 8', '4 0 8', '0 3 8']
const facets = [
  [0, 2, 1],
  [3, 4, 5],
  [0, 1, 4],
  [0, 4, 3],
  [1, 2, 5],
  [1, 5, 4],
  [2, 0, 3],
  [2, 3, 5],
]
const ascii =
  'solid wedge\r\n' +
  facets
    .map(
      (face) =>
        '  facet normal 0 0 0\r\n    outer loop\r\n' +
        face.map((i) => '      vertex ' + points[i] + '\r\n').join('') +
        '    endloop\r\n  endfacet\r\n',
    )
    .join('') +
  'endsolid wedge'

test('STL ASCII coordinates are millimeters, preserving signed offsets and solid topology', () => {
  for (const text of [
    ascii,
    '\uFEFF' + ascii.replaceAll('4 0', '4.e+0 0').replaceAll('vertex ', 'VERTEX\t'),
  ]) {
    const p = cad.build(open(encoded(text)).features)!
    near(p.volume, 60)
    near(p.area, 132)
    near(p.centroid[0], 4 / 3)
    near(p.centroid[1], 1)
    near(p.centroid[2], 3)
    assert.equal(p.topology.shells, 1)
    assert.equal(p.topology.euler, 2)
    assert.ok(cad.stl(p).length > 84)
  }
})

test('STL rejects corrupt binary and incomplete ASCII without dropping facets or swallowing an extra solid', () => {
  const bad: Uint8Array[] = [
    new Uint8Array(),
    binary.slice(0, -1),
    binary.slice(0, -50),
    new Uint8Array([...binary, 0]),
    new Uint8Array(1_000_001),
  ]
  for (const [offset, value] of [
    [80, 11],
    [80, 0xffffffff],
    [84, Infinity],
    [96, NaN],
    [128, -Infinity],
  ]) {
    const copy = binary.slice()
    const view = new DataView(copy.buffer)
    if (offset === 80) view.setUint32(offset, value, true)
    else view.setFloat32(offset, value, true)
    bad.push(copy)
  }
  const openShell = binary.slice(0, -50)
  new DataView(openShell.buffer).setUint32(80, 11, true)
  bad.push(openShell)
  const duplicate = binary.slice()
  duplicate.set(duplicate.slice(84, 134), 134)
  bad.push(duplicate)
  const tooMany = new Uint8Array(84 + 19999 * 50)
  new DataView(tooMany.buffer).setUint32(80, 19999, true)
  bad.push(tooMany)
  for (const s of [
    ascii.slice(0, ascii.indexOf('endsolid')),
    ascii + '\n' + ascii,
    ascii + '\nextra',
    ascii.replace('0 3 -2', '0 3 -2.000000001'),
    ascii.replace('4 0 -2', '0 0 -2'),
    ascii.replace('4 0 -2', '1e999 0 -2'),
    ascii.replace('4 0 8', '4e 0 8'),
    ascii.replace('outer loop', 'loop'),
    ascii.replace('endfacet', ''),
    ascii.replace('vertex', 'point'),
    ascii.replace('normal 0 0 0', 'normal 0 0 1'),
    ascii.replace('endsolid wedge', 'endsolid plate'),
  ]) {
    assert.notEqual(s, ascii)
    bad.push(encoded(s))
  }
  for (const bytes of bad) assert.throws(() => open(bytes), /STL/)
  assert.equal(open(binary).name, 'Imported mesh')
})

test('non-prismatic STL keeps all four tetrahedron faces as editable mesh stock', () => {
  const tetra = `solid taper
facet normal 0 0 -1 outer loop vertex 0 0 0 vertex 0 6 0 vertex 8 0 0 endloop endfacet
facet normal 0 -1 0 outer loop vertex 0 0 0 vertex 8 0 0 vertex 0 0 5 endloop endfacet
facet normal -1 0 0 outer loop vertex 0 0 0 vertex 0 0 5 vertex 0 6 0 endloop endfacet
facet normal 0 0 0 outer loop vertex 0 0 5 vertex 8 0 0 vertex 0 6 0 endloop endfacet
endsolid`
  const doc = readProject(JSON.stringify(open(encoded(tetra))))
  assert.equal(doc.features.length, 1)
  assert.equal(doc.features[0].shell_kind, 50)
  const solid = cad.build(doc.features)!
  near(solid.volume, 40)
  assert.equal(solid.topology.euler, 2)
  near(cad.build(open(cad.stl(solid)).features)!.volume, 40)
  doc.features[0].depth = 10
  near(cad.build(doc.features)!.volume, 80)
})

test('disconnected binary shells keep independent local features and world placements', () => {
  const other = cad.stl(cad.build([feature({ width: 4, length: 8, depth: 5, x: 50 })])!)
  const pair = new Uint8Array([...binary, ...other.slice(84)])
  new DataView(pair.buffer).setUint32(80, (pair.length - 84) / 50, true)
  const doc = readProject(JSON.stringify(open(pair)))
  assert.equal(doc.start_in_assembly, true)
  assert.ok(doc.components)
  assert.equal(doc.components.length, 2)
  assert.equal(doc.instances.length, 2)
  const body = cad.build(doc.features, doc.instances, doc.components)!
  assert.equal(body.topology.shells, 2)
  near(body.volume, 4160)
  near(body.centroid[0], (160 * 50) / 4160)
  assert.equal(doc.components[1].features[1].profile, 1)
  const edited = structuredClone(doc.components)
  edited[1].features[1].depth = 10
  near(cad.build(doc.features, doc.instances, edited)!.volume, 4320)
})
test('binary internal shells subtract the cavity and preserve inserted islands as separate components', () => {
  const hollow = cad.build([
    feature({ width: 40, length: 20, depth: 12 }),
    feature({ shell_kind: 4, thickness: 2 }),
  ])!
  const bytes = cad.stl(hollow)
  const project = open(bytes)
  const body = cad.build(project.features)!
  assert.equal(body.topology.voids, 1)
  near(body.volume, 40 * 20 * 12 - 36 * 16 * 8)
  near(body.area, hollow.area)
  const island = cad.stl(cad.build([feature({ width: 4, length: 5, depth: 6, z: 3 })])!)
  const combined = new Uint8Array([...bytes, ...island.slice(84)])
  new DataView(combined.buffer).setUint32(80, (combined.length - 84) / 50, true)
  const doc = open(combined)
  assert.equal(doc.components?.length, 2)
  const plus = cad.build(doc.features, doc.instances, doc.components)!
  near(plus.volume, body.volume + 120)
  assert.equal(plus.topology.voids, 1)
  assert.equal(plus.topology.shells, 3)
})
test('a flush component can rest on a larger surface, crossing or sharing an entire edge still fails', () => {
  function platform(z: number, width = 12, length = 9) {
    const other = cad.stl(cad.build([feature({ width, length, depth: 5, z })])!)
    const pair = new Uint8Array([...binary, ...other.slice(84)])
    new DataView(pair.buffer).setUint32(80, (pair.length - 84) / 50, true)
    return pair
  }
  const placed = open(platform(5))
  assert.ok(placed.start_in_assembly)
  assert.equal(placed.instances.length, 2)
  const p = cad.build(placed.features, placed.instances, placed.components)!
  near(p.volume, 4000 + 12 * 9 * 5)
  assert.throws(() => open(platform(4.999)), /STL/)
  assert.throws(() => open(platform(5, 40, 20)), /STL/)
})

test('a shoulder can sit flush around a through slot only if the tab clears its walls', () => {
  const peg = cad.stl(
    cad.build([
      feature({ width: 12, length: 7, depth: 2 }),
      feature({ width: 4, length: 4, z: 2, depth: 8 }),
    ])!,
  )
  function inserted(x: number, reverse: boolean) {
    const socket = cad.stl(
      cad.build([
        feature({ width: 24, length: 18, z: 2, depth: 4 }),
        feature({ width: 5, length: 5, cut: true, through: true, x }),
      ])!,
    )
    const combined = reverse
      ? new Uint8Array([...socket, ...peg.slice(84)])
      : new Uint8Array([...peg, ...socket.slice(84)])
    new DataView(combined.buffer).setUint32(80, (combined.length - 84) / 50, true)
    return combined
  }
  for (const reverse of [true, false]) {
    const doc = readProject(JSON.stringify(open(inserted(0.25, reverse))))
    assert.equal(doc.instances.length, 2)
    const p = cad.build(doc.features, doc.instances, doc.components)!
    near(p.volume, 12 * 7 * 2 + 4 * 4 * 8 + (24 * 18 - 25) * 4)
    assert.throws(() => open(inserted(0.5001, reverse)), /STL/)
  }
})

test('a nested void pinched onto a corner of its outer shell stays invalid', () => {
  function shell(vertices: string[]) {
    return [
      [0, 2, 1],
      [0, 1, 3],
      [0, 3, 2],
      [3, 1, 2],
    ]
      .map(
        (face) =>
          'facet normal 0 0 0 outer loop ' +
          face.map((i) => 'vertex ' + vertices[i]).join(' ') +
          ' endloop endfacet\n',
      )
      .join('')
  }
  const outer = shell(['0 0 0', '8 0 0', '0 6 0', '0 0 5'])
  const touching = shell(['0 0 0', '1 1 1', '2 1 1', '1 2 1'])
  const stl = 'solid pinched\n' + outer + touching + 'endsolid pinched'
  assert.throws(() => open(encoded(stl)), /STL/)
})

test('an annular seat supports a headed shaft through a bore with radial clearance', () => {
  const seat = cad.stl(
    cad.build([
      feature({ shape: 1, width: 48, depth: 5, z: 2 }),
      feature({ shape: 1, width: 8, cut: true, through: true }),
    ])!,
  )
  function shaft(width: number) {
    const pin = cad.stl(
      cad.build([feature({ shape: 1, width, depth: 7 }), feature({ shape: 1, width: 12, z: 7, depth: 3 })])!,
    )
    const data = new Uint8Array([...seat, ...pin.slice(84)])
    new DataView(data.buffer).setUint32(80, (data.length - 84) / 50, true)
    return data
  }
  const loaded = open(shaft(7.9))
  assert.equal(loaded.instances.length, 2)
  assert.equal(cad.build(loaded.features, loaded.instances, loaded.components)!.topology.euler, 2)
  assert.throws(() => open(shaft(8.01)), /STL/)
})

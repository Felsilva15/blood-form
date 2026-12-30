import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine, type Part } from '../src/engine.ts'
import { empty, feature, readProject, type Project } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const text = (p: Part) => new TextDecoder().decode(cad.step(p))
const open = (s: string) => readProject(cad.importStep(new TextEncoder().encode(s)))
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-6, a + ' vs ' + b)
const pad = (width: number, radius: number) => [
  feature({ width, length: 16, depth: 12 }),
  feature({ dress: 1, edge: 300, reference: 1, radius }),
]
function compare(a: Part, b: Part) {
  assert.equal(a.topology.euler, b.topology.euler)
  assert.equal(a.topology.shells, b.topology.shells)
  assert(a.analytic && b.analytic)
  near(a.analytic.volume, b.analytic.volume)
  near(a.analytic.area, b.analytic.area)
  a.analytic.centroid.forEach((x, i) => near(x, b.analytic!.centroid[i]))
}

test('STEP blends with reordered faces and rotated trim loops restore the same tilted block and all-edge fillet', () => {
  const pose = feature({ transform: 1, dir_x: 3, dir_y: -1, dir_z: 4, angle: 68, x: 25, y: -17, z: 8 })
  for (const radius of [0.25, 2, 5.75]) {
    const original = cad.build([...pad(19, radius), pose])!
    const reordered = text(original)
      .replace(
        /CLOSED_SHELL\('',\(([^)]+)\)\)/,
        (_, ids) => "CLOSED_SHELL('',(" + ids.split(',').reverse().join(',') + '))',
      )
      .replace(/EDGE_LOOP\('',\(([^)]+)\)\)/g, (_, ids) => {
        const keys = ids.split(',')
        keys.push(keys.shift())
        return "EDGE_LOOP('',(" + keys.join(',') + '))'
      })
    const rows = readProject(JSON.stringify(open(reordered))).features
    near(rows[0].width, 19)
    near(rows[0].length, 16)
    near(rows[0].depth, 12)
    near(rows[1].radius, radius)
    assert.equal(rows[1].edge, 300)
    compare(original, cad.build(rows)!)
    rows[0].width = 37
    rows[1].radius = 1.5
    const edited = cad.build(rows)!
    compare(edited, cad.build([...pad(37, 1.5), pose])!)
    compare(edited, cad.build(open(text(edited)).features)!)
  }
})

test('three-way fillets stay analytic in flattened and instanced STEP assemblies', () => {
  const assembly: Project = {
    ...empty(),
    start_in_assembly: true,
    features: pad(28, 3),
    instances: [
      { x: 17, y: 11, z: 23, angle: 7, angle_x: 45 },
      { x: -50, y: -18, z: -23, angle: 53, angle_y: -67 },
    ],
  }
  const build = (p: Project) => cad.build(p.features, p.instances, p.components, p.material)!
  const original = build(assembly)
  compare(original, build(open(text(original))))
  compare(original, build(readProject(cad.importStepAssembly(cad.assemblyStep(assembly)))))
})

test('a damaged tangent, split vertex, incorrect sweep or shifted corner cannot produce a rounded box', () => {
  const src = text(cad.build(pad(20, 3))!)
  const [record, vertex, point] = src.match(/(#\d+)=VERTEX_POINT\('',(#\d+)\);/)!
  const split = src
    .replace(record, record + "\n#999=VERTEX_POINT(''," + point + ');')
    .replace("EDGE_CURVE(''," + vertex + ',', "EDGE_CURVE('',#999,")
  const circle = src.match(/(#\d+)=CIRCLE\(/)![1]
  const sphere = src.match(/(#\d+)=SPHERICAL_SURFACE\(/)![1]
  const cylinder = src.match(/(#\d+)=CYLINDRICAL_SURFACE\(/)![1]
  for (const bad of [
    split,
    src.replace(/(CYLINDRICAL_SURFACE\('',#\d+,)[^)]+/, '$1 3.2'),
    src.replace(/(SPHERICAL_SURFACE\('',#\d+,)[^)]+/, '$1 2.99'),
    src.replace(/(CIRCLE\('',#\d+,)[^)]+/, '$1 3.2'),
    src.replace('(-7.0,-5.0,3.0)', '(-7.0,-4.8,3.0)'),
    src.replace(',' + circle + ',.T.', ',' + circle + ',.F.'),
    src.replace(',' + sphere + ',.T.', ',' + sphere + ',.F.'),
    src.replace(',' + cylinder + ',.T.', ',' + cylinder + ',.F.'),
    src.replace(/(ORIENTED_EDGE\('',\*,\*,#\d+,)\.F\./, '$1.T.'),
    src.replace(/(EDGE_LOOP\('',\()#\d+,/, '$1'),
    src.replace(/(CLOSED_SHELL\('',\()#\d+,/, '$1'),
    src.replace(/(CLOSED_SHELL\('',\()#\d+,(#\d+,)/, '$1$2$2'),
    src.replace('LINE(', 'POLYLINE('),
  ]) {
    assert.notEqual(src, bad)
    assert.throws(() => open(bad), /STEP/)
  }
})

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine, type Part } from '../src/engine.ts'
import { empty, feature, readProject, type Project } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const text = (p: Part) => new TextDecoder().decode(cad.step(p))
const open = (s: string) => readProject(cad.importStep(new TextEncoder().encode(s)))
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-6, a + ' vs ' + b)
function compare(a: Part, b: Part) {
  assert.equal(a.topology.euler, b.topology.euler)
  assert.equal(a.topology.shells, b.topology.shells)
  assert(a.analytic && b.analytic)
  near(a.analytic.volume, b.analytic.volume)
  near(a.analytic.area, b.analytic.area)
  a.analytic.centroid.forEach((x, i) => near(x, b.analytic!.centroid[i]))
}
function pair(a: number, b: number, d: number, op: number) {
  return [
    feature({ shape: 1, width: 2 * a, depth: 14 }),
    feature({
      shape: 1,
      width: 2 * b,
      x: d,
      depth: 14,
      cut: op === 1,
      through: op === 1,
      intersect: op === 2,
    }),
  ]
}

test('placed cylinder pairs preserve the operation, both radii and axis spacing across STEP edits', () => {
  const pose = feature({ transform: 1, dir_x: 3, dir_y: -1, dir_z: 4, angle: 68, x: 25, y: -17, z: 8 })
  // A smaller disk can have its center inside the other one. A major arc
  // by itself does not distinguish an intersection from a union.
  for (const [a, b, d] of [
    [10, 10, 10],
    [3, 5, 3],
    [5, 3, 4],
    [7, 3, 5],
  ]) {
    for (const op of [0, 1, 2]) {
      const source = cad.build([...pair(a, b, d, op), pose])!
      const raw = text(source)
      const doc = open(
        raw.replace(
          /CLOSED_SHELL\('',\(([^)]+)\)\)/,
          (_, ids) => "CLOSED_SHELL('',(" + ids.split(',').reverse().join(',') + '))',
        ),
      )
      const rows = readProject(JSON.stringify(doc)).features
      assert.equal(rows[1].cut, op === 1)
      assert.equal(rows[1].intersect, op === 2)
      near(rows[0].width, 2 * a)
      near(rows[1].width, 2 * b)
      near(rows[1].x, d)
      compare(source, cad.build(rows)!)
      rows[1].width += 0.5
      const edited = cad.build(rows)!
      compare(edited, cad.build([...pair(a, b + 0.25, d, op), pose])!)
      compare(edited, cad.build(open(text(edited)).features)!)
    }
  }
})

test('reordered cylindrical trims and duplicated occurrences resolve without rewriting a cut into a union', () => {
  const source = cad.build(pair(8, 6, 9, 1))!
  const rotated = text(source).replace(/EDGE_LOOP\('',\(([^)]+)\)\)/g, (_, ids) => {
    const keys = ids.split(',')
    keys.push(keys.shift())
    return "EDGE_LOOP('',(" + keys.join(',') + '))'
  })
  const doc = open(rotated)
  assert(doc.features[1].cut)
  compare(source, cad.build(doc.features)!)
  const assembly: Project = {
    ...empty(),
    start_in_assembly: true,
    features: doc.features,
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

test('cylinder pairs reject a different supporting radius, reversed sweep, disconnected vertices or broken generators', () => {
  const src = text(cad.build(pair(10, 10, 10, 1))!)
  const [record, vertex, point] = src.match(/(#\d+)=VERTEX_POINT\('',(#\d+)\);/)!
  const split = src
    .replace(record, record + "\n#999=VERTEX_POINT(''," + point + ');')
    .replace("EDGE_CURVE(''," + vertex + ',', "EDGE_CURVE('',#999,")
  for (const bad of [
    split,
    src.replace(/(CYLINDRICAL_SURFACE\('',#\d+,)[^)]+/, '$1 9.'),
    src.replace(/(CIRCLE\('',#\d+,)[^)]+/, '$1 12.'),
    src.replace(/(EDGE_CURVE\('',#\d+,#\d+,#\d+,)\.T\./, '$1.F.'),
    src.replace(/(ADVANCED_FACE\('',\(#\d+\),#\d+,)\.F\./, '$1.T.'),
    src.replace(/(ORIENTED_EDGE\('',\*,\*,#\d+,)\.F\./, '$1.T.'),
    src.replace(/(EDGE_LOOP\('',\()#\d+,/, '$1'),
    src.replace(/(CLOSED_SHELL\('',\()#\d+,/, '$1'),
    src.replace('LINE(', 'POLYLINE('),
  ]) {
    assert.notEqual(src, bad)
    assert.throws(() => open(bad), /STEP/)
  }
})

test('finished drums keep the embedded cutter, operation and independent setbacks after STEP and storage', () => {
  const left = feature({ shape: 1, width: 20, depth: 12, x: 3, y: -4, z: 7 })
  const right = feature({ shape: 1, width: 16, depth: 12, x: 9, y: 4, z: 7 })
  const pose = feature({ transform: 1, angle: -42, dir_x: 1, dir_y: 2, dir_z: -3, x: -7, z: 5 })
  for (const kind of ['fillet', 'chamfer'] as const)
    for (const operation of ['union', 'intersection', 'cut'] as const) {
      for (const opposite of [0, 0.75, undefined]) {
        const build = (distance: number) =>
          cad.combine([left, pose], [right, pose], operation, { kind, distance, opposite })
        const original = build(1.25)
        const doc = open(text(original))
        const rows = readProject(JSON.stringify(doc)).features
        const join = rows[1]
        assert.equal(join.shell_kind, 24)
        assert.equal(join.seam_kind, kind === 'fillet' ? 1 : 2)
        near(join.seam_size!, 1.25)
        near(join.seam_opposite ?? -1, opposite ?? -1)
        assert.equal(join.cut, operation === 'cut')
        assert.equal(join.intersect, operation === 'intersection')
        near(join.operand!.features[0].width, 16)
        near(join.x, 10)
        compare(cad.build(rows)!, original)
        join.seam_size = 1
        const edited = cad.build(rows)!
        compare(edited, build(1))
        compare(edited, cad.build(open(text(edited)).features)!)
        assert(cad.stl(edited).length > 84)
      }
    }
})

test('finished cylinder recognition is independent of the starting trim and rejects damaged seam walls', () => {
  const [a, b] = pair(10, 8, 10, 0)
  const source = cad.combine([a], [b], 'cut', { kind: 'fillet', distance: 0.5, opposite: 1.5 })
  const raw = text(source)
  const rotated = raw.replace(/EDGE_LOOP\('',\(([^)]+)\)\)/g, (_, ids) => {
    const keys = ids.split(',')
    keys.push(keys.shift())
    return "EDGE_LOOP('',(" + keys.join(',') + '))'
  })
  const rows = open(rotated).features
  near(rows[1].seam_size!, 0.5)
  near(rows[1].seam_opposite!, 1.5)
  compare(source, cad.build(rows)!)
  for (const bad of [
    raw.replace(/(CYLINDRICAL_SURFACE\('',#\d+,)0\.5\)/, '$1 0.6)'),
    raw.replace(/(CIRCLE\('',#\d+,)1\.5\)/, '$1 1.45)'),
    raw.replace(/(ADVANCED_FACE\('',\(#\d+\),#\d+,)\.F\./, '$1.T.'),
    raw.replace(/(EDGE_LOOP\('',\()#\d+,/, '$1'),
  ]) {
    assert.notEqual(raw, bad)
    assert.throws(() => open(bad), /STEP/)
  }
})

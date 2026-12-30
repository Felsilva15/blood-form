import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { startEngine, type Part } from '../src/engine.ts'
import { feature, readProject, empty } from '../src/project.ts'

const engine = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const wall = feature({ shell_kind: 4, thickness: 2 })
const tilt = feature({ transform: 1, x: 42, y: -22, z: 19, angle: 73, dir_x: 1, dir_y: 2, dir_z: -4 })
const drum = feature({ shape: 1, width: 40, depth: 20 })
const tube = { ...drum, shape: 8, length: 14 }
const taper = { ...drum, shape: 6, width: 36, length: 12, depth: 16 }
const text = (p: Part) => new TextDecoder().decode(engine.step(p))
const read = (s: string) => readProject(engine.importStep(new TextEncoder().encode(s)))
function same(a: Part, b: Part) {
  assert.equal(a.topology.shells, b.topology.shells)
  assert.equal(a.topology.euler, b.topology.euler)
  const x = a.analytic ?? a,
    y = b.analytic ?? b
  assert(Math.abs(x.volume - y.volume) < 1e-7)
  assert(Math.abs(x.area - y.area) < 1e-7)
  x.centroid.forEach((v, i) => assert(Math.abs(v - y.centroid[i]) < 1e-7))
}

test('STEP enclosed cylindrical, annular and tapered cavities keep an editable wall and transformed caps', () => {
  for (const base of [drum, tube, taper, { ...taper, width: 12, length: 36 }]) {
    const before = engine.build([base, wall, tilt])!
    const src = text(before)
    const doc = read(
      src.replace(
        /CLOSED_SHELL\('',\(([^)]+)\)\)/g,
        (_, ids) => "CLOSED_SHELL('',(" + ids.split(',').reverse().join(',') + '))',
      ),
    )
    const rows = readProject(JSON.stringify(doc)).features
    assert.equal(rows[0].shape, base.shape)
    assert.equal(rows[1].shell_kind, 4)
    assert(Math.abs(rows[1].thickness - 2) < 1e-7)
    same(engine.build(rows)!, before)
    rows[1].thickness = 1.5
    const changed = engine.build(rows)!
    same(changed, engine.build([base, { ...wall, thickness: 1.5 }, tilt])!)
    same(changed, engine.build(read(text(changed)).features)!)
  }
})
test('STEP enclosed stock rejects unsupported offsets, extra shells and unowned faces', () => {
  const src = text(engine.build([drum, wall])!)
  const [head, tail] = src.split('#88=CARTESIAN_POINT')
  assert(tail)
  for (const broken of [
    head + '#88=CARTESIAN_POINT' + tail.replaceAll('18.0', '17.0'),
    src.replace('ENDSEC;\nEND-ISO', "#999=ORIENTED_CLOSED_SHELL('',*,#160,.F.);\nENDSEC;\nEND-ISO"),
    src.replace('ENDSEC;\nEND-ISO', "#999=ADVANCED_FACE('',(#36),#32,.T.);\nENDSEC;\nEND-ISO"),
    src.replace('*,#160,.F.', '*,#159,.F.'),
    src.replace('#159,(#161)', '#159,(#161,#161)'),
    src.replace('*,#160,.F.', '*,#160,.T.'),
  ]) {
    assert.notEqual(src, broken)
    assert.throws(() => read(broken), /STEP/)
  }
})
test('flat and product STEP ownership includes both shells of every sealed component', () => {
  const doc = {
    ...empty(),
    start_in_assembly: true,
    features: [tube, wall],
    components: [{ name: 'Sleeve', material: 'Steel' as const, features: [taper, wall] }],
    instances: [
      { x: 12, y: 12, z: -10, angle: 53, angle_y: 24 },
      { component: 1, x: 40, y: 32, z: 10, angle: 41 },
      { x: -20, y: 42, z: 0, angle: 34, angle_x: -41 },
    ],
  }
  const before = engine.build(doc.features, doc.instances, doc.components)!
  const products = engine.assemblyStep(doc)
  for (const after of [
    read(text(before)),
    readProject(engine.importStep(products)),
    readProject(engine.importStepAssembly(products)),
  ]) {
    assert(after.components!.every((c) => c.features[1].shell_kind === 4))
    same(before, engine.build(after.features, after.instances, after.components)!)
  }
  for (const src of [text(before), new TextDecoder().decode(products)]) {
    const wrappers = [...src.matchAll(/ORIENTED_CLOSED_SHELL\('',\*,(#\d+),\.F\.\)/g)]
    assert(wrappers.length >= 2)
    const one = src.replace(wrappers[0][0], wrappers[1][0])
    assert.throws(() => read(one), /STEP/)
    assert.throws(() => engine.importStepAssembly(new TextEncoder().encode(one)), /STEP/)
  }
})

test('STEP rectangular cavities preserve editability for equal walls, offset cuts, and turned inner boxes', () => {
  const stock = feature({ width: 40, length: 30, depth: 20 })
  const cut = feature({ x: 2, y: 3, z: 15, width: 16, length: 8, depth: 6, cut: true })
  for (const cavity of [wall, cut, { ...cut, angle: 31 }]) {
    const before = engine.build([stock, cavity, tilt])!
    const src = text(before)
    const doc = read(src)
    const rows = readProject(JSON.stringify(doc)).features
    if (cavity.cut) assert(rows[1].cut)
    else assert.equal(rows[1].shell_kind, 4)
    same(before, engine.build(rows)!)
    same(before, engine.build(read(text(engine.build(rows)!)).features)!)
    if (cavity.cut) rows[1].width -= 1
    else rows[1].thickness = 1
    const edited = engine.build(rows)!
    assert(edited.volume !== before.volume)
    same(edited, engine.build(read(text(edited)).features)!)
  }
  const src = text(engine.build([stock, wall])!)
  const inner = src.indexOf('#148=CARTESIAN_POINT')
  assert(inner > 0)
  for (const dx of [2, 5, 50]) {
    const moved =
      src.slice(0, inner) +
      src.slice(inner).replace(/(CARTESIAN_POINT\('',\()([-\d.]+),/g, (_, s, x) => s + (Number(x) + dx) + ',')
    assert.notEqual(src, moved)
    assert.throws(() => read(moved), /STEP/)
  }
})

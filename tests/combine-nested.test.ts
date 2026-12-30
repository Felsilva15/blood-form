import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { componentPart, empty, feature, readProject, type Feature } from '../src/project.ts'
import { restoreProjects, serializeProjects, session } from '../src/project-session.ts'

const cad = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const close = (a: number, b: number) => assert(Math.abs(a - b) < 1e-6, a + ' differs from ' + b)
const snapshot = (features: Feature[]) => componentPart({ ...empty(), features })
const parse = (doc: unknown) => readProject(JSON.stringify(doc))

test('mirrored and scaled saved intersections preserve both analytic supports and centroid', () => {
  for (const shape of [1, 7]) {
    const source = feature({ shape, width: 20, depth: 8 })
    const doc = parse({
      ...empty(),
      features: [
        source,
        feature({ shell_kind: 24, intersect: true, x: 10, operand: snapshot([source]) }),
        feature({ transform: 1, angle: 90, x: 1, y: 2, z: 3 }),
        feature({ transform: 2, dir_y: 1, dir_z: 0 }),
        feature({ transform: 3, factor: 2 }),
      ],
    })
    const part = cad.build(doc.features)!
    assert(part.analytic)
    // R10, spacing 10. Equal circular segments or two 5 mm spherical caps.
    const volume = shape === 1 ? 8 * ((200 * Math.PI) / 3 - 50 * Math.sqrt(3)) : (1250 * Math.PI) / 3
    close(part.analytic.volume, volume * 8)
    close(part.analytic.centroid[0], 2)
    close(part.analytic.centroid[1], -14)
    close(part.analytic.centroid[2], shape === 1 ? 14 : 26)
    const text = new TextDecoder().decode(cad.step(part))
    const surface = shape === 1 ? /CYLINDRICAL_SURFACE/g : /SPHERICAL_SURFACE/g
    assert.equal(text.match(surface)?.length, 2)
    const copy = feature({ transform: 1, x: 60, keep: true })
    const both = cad.build([...doc.features, copy])!
    assert.equal(both.analytic, null)
    close(both.volume, part.volume * 2)
  }
})

test('eccentric bore is still analytic as a transformed nested assembly component', () => {
  const cylinder = feature({ shape: 1, width: 20, depth: 8 })
  const bore = snapshot([
    cylinder,
    feature({ shell_kind: 24, cut: true, y: 3, operand: snapshot([{ ...cylinder, width: 8 }]) }),
    feature({ transform: 2, dir_y: 1, dir_z: 0 }),
    feature({ transform: 3, factor: 2 }),
  ])
  const doc = parse({
    ...empty(),
    components: [bore],
    instances: [{ component: 1, x: 4, y: 2, z: 0, angle: 90 }],
  })
  const part = cad.build(doc.features, doc.instances, doc.components)!
  assert(part.analytic)
  close(part.analytic.volume, 84 * Math.PI * 8 * 8)
  close(part.analytic.area, (2 * 84 + 2 * 14 * 8) * Math.PI * 4)
  close(part.analytic.centroid[0], 4 - (6 * 16) / 84)
  close(part.analytic.centroid[1], 2)
  close(part.analytic.centroid[2], 8)
  assert.equal(new TextDecoder().decode(cad.step(part)).match(/CYLINDRICAL_SURFACE/g)?.length, 2)
})

test('nested tools keep sketch edits local when assembly and part configurations coexist', () => {
  const profile = feature({
    sketch: true,
    shape: 4,
    parameters: 'let span = 12\nlength_1_2 = span\nlength_2_3 = span / 2',
    path: [
      { x: 0, y: 0 },
      { x: 7, y: 0 },
      { x: 7, y: 4 },
      { x: 0, y: 4 },
    ],
    constraints: [
      { kind: 5, a: 0 },
      { kind: 1, a: 0, b: 1 },
      { kind: 2, a: 1, b: 2 },
      { kind: 1, a: 2, b: 3 },
      { kind: 2, a: 3, b: 0 },
      { kind: 3, a: 0, b: 1, value: 7 },
      { kind: 3, a: 1, b: 2, value: 4 },
    ],
  })
  const tool = snapshot([profile, feature({ profile: 1, parameters: 'depth = span / 4' })])
  const material = 'Steel'
  const instances = [
    { x: 0, y: 0, z: 0, angle: 0 },
    { x: 40, y: 0, z: 0, angle: 0, component: 1 },
  ]
  const block = feature({ width: 20, length: 20, depth: 6, parameters: 'let span = 20\nwidth = span' })
  const stamped = snapshot([block, feature({ shell_kind: 24, cut: true, operand: tool })])
  const overrides = [
    {
      feature: 1,
      parameters: '',
      dimensions: {},
      hidden: false,
      measures: [{ index: 6, key: 'length_1_2', value: 15 }],
    },
  ]
  const doc = parse({
    ...empty(),
    instances,
    features: [profile, feature({ profile: 1, depth: 5 })],
    components: [stamped],
    configurations: [{ name: 'Wider', material, overrides }],
    assembly_configurations: [{ name: 'Pair', instances, material, materials: ['Brass'] }],
  })
  const tabs = restoreProjects(serializeProjects([session(doc, true), session(empty())], 1))
  assert(!tabs.damaged)
  const copy = tabs.projects[0].doc
  assert.deepEqual(copy, doc)
  assert(Object.isFrozen(copy.components![0].features[1].operand?.features[0].constraints))
  const part = cad.build(copy.features, copy.instances, copy.components)!
  close(part.volume, 12 * 6 * 5 + 20 * 20 * 6 - 12 * 6 * 3)
})

test('suppression of a supporting datum leaves the saved analytic Boolean untouched', () => {
  const drum = feature({ shape: 1, width: 20, depth: 8 })
  for (const x of [3, 8]) {
    const rows = [
      drum,
      feature({ shell_kind: 24, operand: snapshot([{ ...drum, width: 8 }]), x, cut: true }),
      feature({ datum: 1, z: 3, hidden: true }),
    ]
    const clean = cad.build(rows)!
    assert(clean.analytic)
    for (const tool of [
      [feature({ sketch: true, reference: 3 }), feature({ profile: 4, width: 40, length: 40 })],
      [feature({ transform: 1, keep: true, reference: 3, x: 40 })],
    ]) {
      const fs = [...rows, ...tool]
      const unchanged = cad.build(fs)!
      assert(unchanged.inactive.has(fs.length - 1))
      assert.deepEqual(unchanged.analytic, clean.analytic)
      assert.match(new TextDecoder().decode(cad.step(unchanged)), /CYLINDRICAL_SURFACE/)
      fs[2] = { ...fs[2], hidden: false }
      const edited = cad.build(fs)!
      assert.equal(edited.analytic, null)
      assert(edited.volume > clean.volume)
    }
  }
})

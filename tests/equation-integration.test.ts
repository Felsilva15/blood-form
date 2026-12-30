import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { empty, feature, readProject, removeFeature, type Feature } from '../src/project.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const guide = feature({
  name: 'Route',
  datum: 62,
  equation_x: '12*t',
  equation_y: '16*t',
  equation_z: '15*t',
  t_start: 0,
  t_end: 1,
})
const wave = { ...guide, equation_x: '60*t-30', equation_y: '3*sin(360*t)' }
const loop = { ...guide, equation_x: '5*cos(360*t)', equation_y: '5*sin(360*t)', equation_z: '' }
const pipe = feature({ name: 'Pipe', shell_kind: 45, reference: 1, width: 4, thickness: 1 })
const doc = (features: Feature[]) => readProject(JSON.stringify({ ...empty(), features }))
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-6, a + ' vs ' + b)

test('Pipe retains the equation guide on reopen and rebuilds when the interval changes', () => {
  for (const t_end of [1, 2]) {
    const route = { ...guide, t_end }
    const before = cad.build([route, pipe])!
    const project = doc([route, pipe])
    assert.throws(() => removeFeature(project, 0), /dependent/)
    const after = cad.build(project.features)!
    near(after.volume, before.volume)
    near(after.analytic!.volume, Math.PI * 3 * 25 * t_end)
    assert.equal(after.topology.euler, 0)
  }
  assert.throws(() => doc([feature({ datum: 1 }), pipe]))
  assert.throws(() => doc([guide, { ...pipe, reference: 2 }]))
})

test('an equation path can drive a hollow curved pipe but a closed equation cannot', () => {
  const tube = cad.build(doc([wave, pipe]).features)!
  assert.equal(tube.topology.shells, 1)
  assert.equal(tube.topology.euler, 0)
  assert.match(new TextDecoder().decode(cad.step(tube)), /CLOSED_SHELL/)
  assert.throws(() => cad.build(doc([loop, pipe]).features), /open guide/)
})

test('Split face projects the spatial equation and follows edits after reopening', () => {
  const base = feature({ width: 40, length: 20, depth: 10 })
  const split = feature({
    shell_kind: 44,
    reference: 2,
    opening_faces: [{ reference: 1, face: 1 }],
    dir_z: 1,
  })
  const press = feature({ shell_kind: 39, reference: 3, face: 1, thickness: 3 })
  const closed = doc([base, loop, split, press]).features
  const n = cad.curvePaths(closed)[0].vertices.length / 3 - 1
  near(cad.build(closed)!.volume, 8000 + 3 * 0.5 * n * 25 * Math.sin((2 * Math.PI) / n))
  for (const offset of [0, 2]) {
    const route = { ...wave, equation_y: wave.equation_y + '+' + offset }
    const result = cad.build(doc([base, route, split, press]).features)!
    near(Math.abs(result.volume - 9200), 120 * offset)
    const hidden = cad.build(doc([base, { ...route, hidden: true }, split, press]).features)!
    near(hidden.volume, 8000)
    assert.deepEqual([...hidden.inactive], [2, 3])
  }
})

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { startEngine } from '../src/engine.ts'
import { feature, readProject, type Feature } from '../src/project.ts'
import { startQueries } from '../src/queries.ts'

const wasm = readFileSync(new URL('../src/bloodform.wasm', import.meta.url))
const cad = await startEngine(wasm)
const query = await startQueries(wasm)
const stock = feature({ shape: 1, width: 70, depth: 14 })
const top = feature({ shape: 1, width: 7, cut: true, reference: 1, depth: 4 })
const bottom = feature({ shape: 1, width: 5, cut: true, reverse: true, depth: 5 })
const tilt = feature({ transform: 1, dir_x: 1, dir_y: 2, dir_z: -3, angle: 119, x: 11, y: 92, z: 7 })
const near = (a: number, b: number) => assert(Math.abs(a - b) < 1e-6, a + ' vs ' + b)
const file = (rows: Feature[]) => new TextDecoder().decode(cad.step(cad.build(rows)!))
const load = (text: string) => readProject(cad.importStep(new TextEncoder().encode(text))).features

test('opposed blind bores keep two editable depths and solid material between the floors', () => {
  const rows = load(file([stock, top, bottom]))
  const cuts = rows.filter((row) => row.cut)
  assert.equal(cuts.length, 2)
  assert.ok(cuts.every((row) => !row.through && row.profile))
  const upper = cuts.find((row) => !row.reverse)!
  const lower = cuts.find((row) => row.reverse)!
  near(upper.depth, 4)
  near(lower.depth, 5)
  near(rows[upper.profile - 1].width, 7)
  near(rows[lower.profile - 1].width, 5)
  const part = cad.build(rows)!
  assert.equal(part.topology.shells, 1)
  near(part.analytic!.volume, Math.PI * (35 ** 2 * 14 - 3.5 ** 2 * 4 - 2.5 ** 2 * 5))
  near(part.analytic!.area, 2 * Math.PI * (35 * (35 + 14) + 3.5 * 4 + 2.5 * 5))
  const at = (z: number) => query.solidPoint(rows, { x: 0, y: 0, z }).signedDistance
  near(at(4), 1)
  near(at(7), -2)
  near(at(11), 1)
  upper.depth += 2
  near(at(9), 1)
  near(at(6), -1)
  near(part.analytic!.volume - cad.build(rows)!.analytic!.volume, Math.PI * 3.5 ** 2 * 2)
})

test('opposed stepped and equal bores survive rotation, out-of-order shells and a second STEP round trip', () => {
  for (const cuts of [
    [bottom, { ...top, width: bottom.width }],
    [top, bottom, { ...top, width: 14, depth: 2 }, { ...bottom, width: 10, depth: 1.5 }],
  ]) {
    for (const extra of [[], [tilt]]) {
      const source = [stock, ...cuts, ...extra]
      const start = cad.build(source)!.analytic!
      const input = file(source).replace(
        /CLOSED_SHELL\('',\((#[\d,#]+)\)\)/,
        (_, ids: string) => "CLOSED_SHELL('',(" + ids.split(',').reverse().join(',') + '))',
      )
      const first = load(input)
      for (const rows of [first, load(file(first))]) {
        assert.equal(rows.filter((f) => f.cut).length, cuts.length)
        const part = cad.build(rows)!
        assert.equal(part.topology.shells, 1)
        near(part.analytic!.area, start.area)
        near(part.analytic!.volume, start.volume)
        start.centroid.forEach((x, k) => near(x, part.analytic!.centroid[k]))
      }
    }
  }
})

test('opposed bore recognition requires both floor trims and rejects a displaced floor or missing web wall', () => {
  const text = file([stock, top, bottom])
  const floors = [...text.matchAll(/ADVANCED_FACE\('',\((#\d+)\),#\d+,\.T\.\)/g)]
  const shell = text.match(/CLOSED_SHELL\('',\((#[\d,#]+)\)\)/)![1]
  const ids = shell.split(',')
  for (const broken of [
    text.replace(floors[2][0], floors[2][0].replace(floors[2][1], floors[5][1])),
    text.replace('(3.5,0.0,10.0)', '(3.5,0.0,9.0)'),
    text.replace(shell, ids.filter((_, index) => index !== 6).join(',')),
  ]) {
    assert.notEqual(text, broken)
    assert.throws(() => load(broken), /STEP/)
  }
})

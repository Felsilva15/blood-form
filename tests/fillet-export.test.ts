import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { type Part, startEngine } from '../src/engine.ts'
import { feature, readProject } from '../src/project.ts'
import { startQueries } from '../src/queries.ts'

const wasm = readFileSync(new URL('../src/bloodform.wasm', import.meta.url))
const cad = await startEngine(wasm)
const query = await startQueries(wasm)
const cylinder = feature({ shape: 1, width: 20, depth: 12 })
const box = feature({ width: 20, length: 16, depth: 12 })
const round = feature({ dress: 1, edge: 301, reference: 1, radius: 2 })
const corner = { x: 10, y: 0, z: 12 }

test('the project reader accepts legacy fillets and rejects invalid continuity fields', () => {
  const project = { version: 1, name: 'Fillet', material: 'Aluminum', features: [cylinder, round] }
  const load = (features: unknown[]) => readProject(JSON.stringify({ ...project, features }))
  assert.equal(load(project.features).features[1].fillet_continuity, undefined)
  for (const order of [1, 2, 3]) {
    const doc = load([cylinder, { ...round, fillet_continuity: order }])
    assert.equal(doc.features[1].fillet_continuity, order)
  }
  for (const order of [0, -1, 1.5, 4, '2', null]) {
    assert.throws(() => load([cylinder, { ...round, fillet_continuity: order }]))
  }
  assert.throws(() => load([cylinder, { ...round, dress: 2, bevel: 1, fillet_continuity: 2 }]))
})

function checkExchange(part: Part) {
  assert.equal(part.analytic, null)
  const step = cad.step(part)
  const text = new TextDecoder().decode(step)
  assert.ok(text.includes('=CLOSED_SHELL('))
  assert.ok(!/=(TOROIDAL|CYLINDRICAL|SPHERICAL|CONICAL)_SURFACE\(/.test(text))
  assert.equal(text.match(/=ADVANCED_FACE\(/g)?.length, part.topology.patches)
  const restored = cad.build(readProject(cad.importStep(step)).features)!
  assert.equal(restored.analytic, null)
  assert.deepEqual(restored.topology, part.topology)
  assert.ok(Math.abs(restored.volume - part.volume) < 1e-7)
}

test('only G1 rims use exact quarter-torus measurements, point queries and STEP faces', () => {
  const circular = cad.build([cylinder, round])!
  assert.ok(circular.analytic)
  assert.equal(
    cad.build([cylinder, { ...round, fillet_continuity: 1 }])!.analytic?.volume,
    circular.analytic.volume,
  )
  assert.match(new TextDecoder().decode(cad.step(circular)), /=TOROIDAL_SURFACE\(/)
  for (const fillet_continuity of [2, 3]) {
    const fillet = { ...round, fillet_continuity }
    const rows = [cylinder, fillet]
    const part = cad.build(rows)!
    checkExchange(part)
    const hit = query.solidPoint(rows, corner)
    assert.equal(hit.analytic, false)
    // The closest point is at the section's diagonal, x = y = 2^(-1/n).
    const expected = Math.SQRT2 * round.radius * (1 - 2 ** (-1 / (fillet_continuity + 1)))
    assert.ok(Math.abs(hit.signedDistance - expected) < 1e-7)
    const bottom = { ...fillet, edge: 302 }
    assert.equal(cad.build([cylinder, round, bottom])!.analytic, null)
    const hidden = cad.build([cylinder, round, { ...bottom, hidden: true }])!
    assert.equal(hidden.analytic?.volume, circular.analytic.volume)
  }
})

test('G2 and G3 report the same evaluated volume on a tube and a drilled cylinder', () => {
  const tube = feature({ shape: 8, width: 20, length: 6, depth: 12 })
  const bore = feature({ shape: 1, width: 6, cut: true, through: true })
  for (const fillet_continuity of [2, 3]) {
    const fillet = { ...round, fillet_continuity, radius: 1 }
    const a = cad.build([tube, { ...fillet, edge: 303 }])!
    const b = cad.build([cylinder, bore, { ...fillet, reference: 2 }])!
    assert.equal(a.analytic, null)
    assert.equal(b.analytic, null)
    assert.ok(Math.abs(a.volume - b.volume) < 1e-7)
  }
})

test('STEP preserves G2 and G3 straight edges and whole-block rounds without circular refitting', () => {
  for (const fillet_continuity of [2, 3]) {
    for (const edge of [204, 300]) {
      const part = cad.build([box, { ...round, fillet_continuity, edge }])!
      assert.equal(part.topology.euler, 2)
      checkExchange(part)
    }
  }
})

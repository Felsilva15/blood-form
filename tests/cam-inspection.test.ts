import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'

const engine = await startEngine(readFileSync(new URL('../src/bloodform.wasm', import.meta.url)))
const load = (kind: string) =>
  readFileSync(new URL('../examples/cam/inspection-' + kind + '.json', import.meta.url), 'utf8')
const inspect = (input: unknown) => engine.meshCam(JSON.stringify(input))

test('mesh repair produces a closed re-auditable tetrahedron or retains a declared triangular opening', () => {
  const raw = load('shell')
  const mesh = engine.meshCam(raw)
  assert.equal(mesh.closed, true)
  assert.equal(mesh.volume, 40)
  assert.deepEqual([mesh.welded, mesh.dropped, mesh.flipped, mesh.filled], [1, 2, 1, 1])
  const { vertices, indices } = mesh
  const clean = inspect({ vertices, indices })
  assert.equal(clean.volume, 40)
  assert.equal(clean.flipped, 0)
  const q = JSON.parse(raw)
  q.preserve = [[0, 4, 2]]
  const open = inspect(q)
  assert.equal(open.closed, false)
  assert.equal(open.volume, 0)
  assert.equal(open.filled, 0)
  assert.deepEqual([...open.boundaries[0]].sort(), [0, 2, 3])
  q.preserve = [[0, 1, 2]]
  assert.throws(() => inspect(q), /boundary/)
  q.repair = false
  assert.throws(() => inspect(q), /repair/)
})

test('port reach uses the triangulated waist and reports an axial gap independently of required overlap', () => {
  const raw = load('port')
  const mesh = engine.meshCam(raw)
  assert.equal(mesh.welded, 1)
  assert.equal(mesh.dropped, 1)
  assert.equal(mesh.boundaries.length, 2)
  const port = mesh.port!
  assert.equal(port.complete, true)
  assert.equal(port.length, 10)
  assert.equal(port.sections[1].clearance, 0.5)
  assert.equal(port.overlap, 2)
  const q = JSON.parse(raw)
  q.port.overlap = 3
  const insufficient = inspect(q).port!
  assert.equal(insufficient.uncut, 0)
  assert.equal(insufficient.complete, false)
  q.port.diameter = 3.5
  const blocked = inspect(q).port!
  assert.equal(blocked.complete, false)
  assert.ok(Math.abs(blocked.uncut - 5) < 1e-6)
  assert.ok(Math.abs(blocked.uncut_start - 2.5) < 1e-6)
  assert.ok(Math.abs(blocked.uncut_end - 7.5) < 1e-6)
  assert.equal(blocked.sections[1].a, false)
  assert.equal(blocked.sections[1].b, false)
})

test('invalid rings, repeated keys and unsupported settings cannot enter inspection', () => {
  const raw = load('port')
  assert.throws(
    () => engine.meshCam(raw.replace('"repair": true', '"repair":true,"repair":false')),
    /duplicate/,
  )
  const q = JSON.parse(raw)
  q.port.rings[1] = [5, 6, 7, 4]
  assert.throws(() => inspect(q))
  q.port.rings[1] = [4, 5, 6, 7]
  q.port.spindle = 1
  assert.throws(() => inspect(q), /unknown/)
  delete q.port.spindle
  q.indices[2] = 1024
  assert.throws(() => inspect(q), /index/)
})

test('a narrow obstructed port or insufficient overlap cannot pass through axial tolerance', () => {
  const request = JSON.parse(load('port'))
  request.port.overlap = 2 + 1e-9
  assert.equal(inspect(request).port!.complete, false)
  request.port.overlap = 0
  request.port.diameter = 3.02
  for (let i = 0; i < request.vertices.length; i += 3) {
    if (request.vertices[i + 2] !== 5) {
      request.vertices[i] *= 1500
      request.vertices[i + 1] *= 1500
    }
    request.vertices[i + 2] *= 0.0002
  }
  const report = inspect(request)
  const port = report.port!
  assert.ok(port.uncut > 0 && port.uncut < 1e-8)
  assert.ok(port.sections[1].clearance < -0.009)
  assert.equal(port.sections[1].a || port.sections[1].b, false)
  assert.equal(port.complete, false)
  assert.ok(report.warnings.some((w) => w.includes('incomplete')))
})

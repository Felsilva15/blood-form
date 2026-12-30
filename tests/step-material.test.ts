import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { startEngine } from '../src/engine.ts'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { readProject, type Project } from '../src/project.ts'

const wasm = await readFile(new URL('../src/bloodform.wasm', import.meta.url))
const cad = await startEngine(wasm)
const gallery = await galleryKernel(wasm)
const text = (data: Uint8Array) => new TextDecoder().decode(data)
const doc = (id: number) => readProject(text(gallery.read(id, 3)))
const build = (p: Project) => cad.build(p.features, p.instances, p.components, p.material)!
const mass = (90 * 26 * 4 * 2.7 + 2 * 14 * 26 * 10 * 7.85 + 4 * Math.PI * 9 ** 2 * 5 * 8.5) / 1000
const compare = (p: Project) => {
  const body = build(p)
  assert.equal(body.topology.shells, 7)
  assert.equal(body.topology.euler, 14)
  assert(Math.abs(body.weighed!.mass - mass) < 1e-7)
  const [x, y, z] = body.weighed!.center
  assert(Math.abs(x) + Math.abs(y) + Math.abs(z - 10 - (7 * 90 * 26 * 4 * 2.7) / 1000 / mass) < 1e-7)
}

test('STEP designation follows product references across local and flattened frames including duplicate part labels', () => {
  const p = doc(320)
  compare(p)
  const source = text(cad.assemblyStep(p))
  const labels = source.match(/^#\d+=MATERIAL_DESIGNATION.*;$/gm)!
  assert.equal(labels.length, 5)
  const reversed = source
    .replace(/^#\d+=MATERIAL_DESIGNATION.*;$/gm, '')
    .replace('DATA;', () => 'DATA;\n' + labels.reverse().join('\n'))
  for (const [i, open] of [cad.importStep, cad.importStepAssembly].entries()) {
    const q = readProject(open(Buffer.from(reversed)))
    compare(q)
    assert.equal(q.name, 'Twin roller carriage')
    assert.deepEqual(
      q.components!.map((c) => c.material),
      i ? ['Aluminum', 'Steel'] : ['Aluminum', 'Steel', 'Brass'],
    )
    if (i) {
      const truck = q.components![1]
      assert.equal(truck.name, 'Truck')
      assert.deepEqual(
        truck.components!.map((c) => c.material),
        ['Steel', 'Brass'],
      )
    }
    compare(readProject(open(cad.assemblyStep(q))))
  }
})

test('STEP product material fallback for old files respects the native one megabyte ceiling', () => {
  const p = doc(320)
  p.name = 'Carriage Ø18'
  p.material = 'Graphite'
  const source = text(cad.assemblyStep(p))
  const legacy = source.replace(/^#\d+=MATERIAL_DESIGNATION.*;$/gm, '')
  for (const open of [cad.importStep, cad.importStepAssembly]) {
    const restored = open(Buffer.from(source))
    const q = readProject(restored)
    assert.equal(q.material, 'Graphite')
    assert.equal(q.name, p.name)
    const raw = JSON.stringify(q)
    const exact = raw + ' '.repeat(1_000_000 - Buffer.byteLength(raw))
    assert.equal(Buffer.byteLength(exact), 1_000_000)
    assert.deepEqual(readProject(exact), q)
    assert.throws(() => readProject(exact + ' '))
    for (const fallback of [
      legacy,
      source.replaceAll("MATERIAL_DESIGNATION('Graphite'", "MATERIAL_DESIGNATION('Alloy A'"),
    ]) {
      assert.equal(readProject(open(Buffer.from(fallback))).material, 'Aluminum')
    }
    for (const extra of ["'Steel',#7", "'Brass',#704444", "'Steel',#5", "'Steel',#7,#7"]) {
      const bad = source.replace('DATA;', () => 'DATA;#911111=MATERIAL_DESIGNATION(' + extra + ');')
      assert.throws(() => open(Buffer.from(bad)), /STEP/)
    }
  }
})

test('whole and selected STEP body files retain project material, local identity and placement', () => {
  const p = doc(443)
  p.material = 'Graphite'
  const all = cad.step(cad.build(p.features, undefined, p.components, p.material, p.name)!)
  const one = cad.exportBody(p, 70, 'step')
  for (const bytes of [one, all]) {
    const q = readProject(cad.importStep(bytes))
    assert.equal(q.material, p.material)
    assert.equal(q.name, p.name)
    assert.deepEqual(
      q.features.filter((f) => f.body_id).map((f) => f.body_id),
      bytes === one ? [70] : [30, 70],
    )
    const body = cad.build(q.features)!
    assert(Math.abs(body.volume - (bytes === one ? 4608 : 9408)) < 1e-7)
    if (bytes === one) assert(Math.abs(body.centroid[2] - 13) < 1e-7)
  }
})

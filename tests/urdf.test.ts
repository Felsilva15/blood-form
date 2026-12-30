import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { readProject } from '../src/project.ts'

const wasm = await readFile(new URL('../src/bloodform.wasm', import.meta.url))
const engine = await startEngine(wasm)
const gallery = await galleryKernel(wasm)
const demo = (id: number) => readProject(new TextDecoder().decode(gallery.read(id - 1, 3)))

test('URDF packages one linked model with relative mesh paths and solved joint families', () => {
  for (const [id, kind] of [
    [36, 'fixed'],
    [428, 'prismatic'],
    [239, 'revolute'],
  ] as const) {
    const project = demo(id)
    const file = Buffer.from(engine.urdf(project))
    assert.equal(file.readUInt32LE(0), 0x04034b50)
    assert.equal(file.readUInt32LE(file.length - 22), 0x06054b50)
    const text = file.toString('latin1')
    assert(text.includes('robot.urdf'))
    assert(text.includes('type="' + kind + '"'))
    assert(text.includes('<inertial>'))
    assert(text.includes('filename="meshes/part_'))
    assert.deepEqual(engine.urdf(project), new Uint8Array(file))
  }
})
test('URDF reports unsupported mechanisms before a partial download', () => {
  assert.throws(() => engine.urdf(demo(256)), /URDF/)
})

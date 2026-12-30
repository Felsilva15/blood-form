import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { captureTab } from '../src/component-links.ts'
import { startEngine } from '../src/engine.ts'
import { assemblyComponent, empty, feature, readProject } from '../src/project.ts'
import { session } from '../src/project-session.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const origin = { x: 0, y: 0, z: 0, angle: 0 }

function source() {
  const instances = cad.asBuilt(
    [
      { ...origin, fixed: true },
      { ...origin, x: 8, z: 6 },
    ],
    { index: 1, anchor: 0, mate: 1, joint_x: -8 },
  )
  instances[1].spin = 60
  return session({
    ...empty(),
    name: 'Source',
    start_in_assembly: true,
    features: [feature({ width: 8, length: 5, depth: 2 })],
    instances,
  })
}

for (const action of ['copy', 'detach', 'switch to slider']) {
  test('live tab capture matches reopening after as-built ' + action, () => {
    const tab = source()
    const rows = tab.doc.instances
    if (action === 'copy') rows.push(cad.rebase(rows, 1, 0))
    else Object.assign(rows[1], action === 'detach' ? cad.rebase(rows, 1, 0) : cad.rebase(rows, 1, 1, 2))
    const original = structuredClone(rows)
    const expected = assemblyComponent(readProject(JSON.stringify(tab.doc)))
    const snapshot = captureTab(cad, tab)
    assert.deepEqual(snapshot, expected)
    assert.deepEqual(rows, original)
    assert.equal(Object.hasOwn(snapshot.instances!.at(-1)!, 'joint_x'), false)
    assert.equal(snapshot.instances![1].joint_x, action === 'copy' ? -8 : undefined)
    assert.equal(snapshot.instances![1].mate, action === 'copy' ? 1 : action === 'detach' ? undefined : 2)
  })
}

test('live captures still reject invalid connector values and incompatible joint types', () => {
  const tab = source()
  const row = tab.doc.instances[1]
  row.joint_x = NaN
  assert.throws(() => assemblyComponent(tab.doc))
  row.joint_x = 0
  row.mate = 0
  assert.throws(() => assemblyComponent(tab.doc))
})

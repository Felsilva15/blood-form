import { test } from 'node:test'
import assert from 'node:assert/strict'
import { empty, feature } from '../src/project.ts'
import { restoreProjects, serializeProjects, session } from '../src/project-session.ts'

const part = (name: string) => session({ ...empty(), name })

test('older single projects open without a tab envelope or damage warning', () => {
  const doc = { ...empty(), name: 'Link', start_in_assembly: true }
  const raw = JSON.stringify(doc)
  assert.deepEqual(restoreProjects(raw), { projects: [session(doc)], current: 0, damaged: false })
  assert.equal(serializeProjects([session(doc)], 0), raw)
})

test('a round trip keeps tab order, geometry and the current workspace of each project', () => {
  const projects = [
    part('Plate'),
    session({ ...empty(), name: 'Pin', features: [feature({ shape: 1 })] }, true),
    session({ ...empty(), name: 'Chain', start_in_assembly: true }, false),
  ]
  for (const current of [0, 1, 2]) {
    const raw = serializeProjects(projects, current)
    assert.equal(JSON.parse(raw).name, projects[current].doc.name)
    assert.deepEqual(restoreProjects(raw), { projects, current, damaged: false })
  }
})

test('unreadable tabs on either side leave the active project selected', () => {
  const first = part('Plate')
  const active = part('Pin')
  const last = part('Housing')
  const stored = JSON.parse(serializeProjects([first, part('A'), active, part('B'), last], 2))
  stored.openTabs.others[1] = null
  stored.openTabs.others[2].doc.version = 99
  assert.deepEqual(restoreProjects(JSON.stringify(stored)), {
    projects: [first, active, last],
    current: 1,
    damaged: true,
  })
})

test('an invalid active project selects the next surviving tab or falls back to the preceding one', () => {
  const first = part('First')
  const last = part('Last')
  const stored = JSON.parse(serializeProjects([first, part('A'), part('B'), part('C'), last], 2))
  stored.name = ''
  stored.openTabs.others[1].doc.features = null
  stored.openTabs.others[2].doc = null
  assert.deepEqual(restoreProjects(JSON.stringify(stored)), {
    projects: [first, last],
    current: 1,
    damaged: true,
  })
  stored.openTabs.others.pop()
  assert.deepEqual(restoreProjects(JSON.stringify(stored)), { projects: [first], current: 0, damaged: true })
})

test('broken tab ordering preserves readable documents and reports damage', () => {
  const projects = [part('Plate'), part('Pin')]
  const stored = JSON.parse(serializeProjects(projects, 0))
  stored.openTabs.current = 12
  assert.deepEqual(restoreProjects(JSON.stringify(stored)), { projects, current: 0, damaged: true })
})

test('restoration fails when no readable document remains', () => {
  assert.throws(() => restoreProjects(JSON.stringify({ openTabs: { current: 0, others: [null] } })))
  assert.throws(() => restoreProjects('{}'))
})

test('a single tab remembers either workspace override without changing the source document', () => {
  for (const original of [false, true]) {
    const doc = { ...empty(), ...(original ? { start_in_assembly: true } : {}), features: [feature({})] }
    const raw = JSON.stringify(doc)
    const active = session(doc, !original)
    const stored = serializeProjects([active], 0)
    assert.deepEqual(restoreProjects(stored), { projects: [active], current: 0, damaged: false })
    assert.equal(JSON.stringify(doc), raw)
    active.assembly = original
    assert.equal(serializeProjects([active], 0), raw)
  }
})

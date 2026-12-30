import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import {
  captureTab,
  changeLink,
  checkSavedLinks,
  planLinks,
  refreshTabs,
  sourceTab,
} from '../src/component-links.ts'
import { startEngine } from '../src/engine.ts'
import { empty, feature, type ComponentPart } from '../src/project.ts'
import {
  archiveSource,
  session,
  serializeProjects,
  restoreProjects,
  type ProjectSession,
} from '../src/project-session.ts'

const cad = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const mod = await WebAssembly.compile(await readFile(new URL('../src/workbench.wasm', import.meta.url)))
const ui = (await WebAssembly.instantiate(mod)).exports as unknown as {
  __wasm_call_ctors(): void
  memory: WebAssembly.Memory
  blood_alloc(size: number, align: number): number
  blood_free(at: number, size: number): void
  ui_render(at: number, size: number, out: number, cap: number): number
}
ui.__wasm_call_ctors()
const cap = 512 * 1024
const out = ui.blood_alloc(cap, 16)
function render(region_name: string, state: object) {
  const data = new TextEncoder().encode(JSON.stringify({ ...state, region_name }))
  const p = ui.blood_alloc(data.length, 16)
  try {
    new Uint8Array(ui.memory.buffer, p, data.length).set(data)
    const size = ui.ui_render(p, data.length, out, cap)
    assert.ok(size)
    return new TextDecoder().decode(new Uint8Array(ui.memory.buffer, out, size))
  } finally {
    ui.blood_free(p, data.length)
  }
}
const pose = { x: 10, y: 0, z: 0, angle: 90 }
const makePart = (name: string, width = 5) =>
  session({ ...empty(), name, features: [feature({ width, length: 6, depth: 4 })] })
function group(name: string, ...sources: ProjectSession[]) {
  const components = sources.map((tab) => captureTab(cad, tab))
  const tab = session({
    ...empty(),
    name,
    components,
    start_in_assembly: true,
    instances: sources.map((_, i) => ({ ...pose, x: 30 * i, component: i + 1 })),
  })
  for (const [i, source] of sources.entries()) tab.links = changeLink(tab.links, i + 1, source, components[i])
  return tab
}
const width = (src: ComponentPart) => src.features[0].width
test('compiler orders a diamond of dependencies and creates exactly one independent undo per destination', () => {
  const source = makePart('Pin')
  const left = group('Left', source)
  const right = group('Right', source)
  const top = group('Carrier', left, right)
  const tabs = [top, source, left, right]
  const prior = top.doc
  const positions = structuredClone(top.doc.instances)
  source.doc = makePart('Renamed', 9).doc
  assert.equal(refreshTabs(render, cad, tabs, 1), '')
  for (const child of top.doc.components!) {
    assert.equal(child.components![0].name, 'Renamed')
    assert.equal(width(child.components![0]), 9)
  }
  assert.deepEqual(top.doc.instances, positions)
  assert.equal(top.undo[0].doc, prior)
  assert.equal(width(prior.components![0].components![0]), 5)
  assert.equal(refreshTabs(render, cad, tabs, 1), '')
  assert.deepEqual(
    tabs.map((tab) => tab.undo.length),
    [1, 0, 1, 1],
  )
  const proposed = {
    ...source,
    links: changeLink(undefined, 1, top, top.doc.components![0]),
    doc: { ...source.doc, components: [top.doc.components![0]] },
  }
  assert.throws(() => planLinks(render, tabs, 1, proposed), /cycle/)
  assert.equal(source.links, undefined)
})
test('closed, reordered or same-name sources and downloaded files cannot create implicit references', () => {
  const original = makePart('Pin')
  const holder = group('Holder', original)
  const other = makePart('Pin', 33)
  const tabs = [holder, other, original]
  assert.equal(sourceTab(tabs, holder.links![0]), 2)
  tabs.splice(2, 1)
  assert.equal(sourceTab(tabs, holder.links![0]), -1)
  assert.equal(refreshTabs(render, cad, tabs, 1), '')
  assert.equal(width(holder.doc.components![0]), 5)
  const serialized = serializeProjects(tabs, 0)
  const reopened = restoreProjects(serialized)
  assert.equal(reopened.damaged, false)
  assert.equal(reopened.projects[0].links, undefined)
  assert.deepEqual(reopened.projects[0].doc, holder.doc)
  assert.ok(!serialized.includes('"links"'))
})
test('broken sources and local edits preserve the last accepted history and unrelated placements', () => {
  const source = makePart('A')
  const b = makePart('B')
  const holder = group('Fixture', source, b)
  const tabs = [source, holder, b]
  const before = holder.doc
  source.doc.features[0].hidden = true
  assert.match(refreshTabs(render, cad, tabs, 0), /last valid/)
  assert.equal(holder.doc, before)
  assert.equal(holder.undo.length, 0)
  source.doc = makePart('A', 13).doc
  holder.redo.push({ doc: before, index: 0, assembly: true })
  assert.match(refreshTabs(render, cad, tabs, 0), /paused/)
  assert.equal(holder.doc, before)
  assert.equal(holder.redo.length, 1)
  holder.redo.length = 0
  holder.doc = structuredClone(before)
  holder.doc.components![0] = { ...before.components![0], material: 'Steel' }
  assert.match(refreshTabs(render, cad, tabs, 0), /paused/)
  assert.equal(holder.doc.components![0].material, 'Steel')
  const local = holder.doc.components![0]
  b.doc = makePart('New B', 9).doc
  assert.equal(refreshTabs(render, cad, tabs, 2), '')
  assert.equal(holder.doc.components![0], local)
  assert.equal(width(holder.doc.components![1]), 9)
})
test('failed parent refresh is atomic even with stored slots that repeat across copies', () => {
  const link = makePart('Pin')
  const source = group('Clamp', link)
  const target = group('Carriage', source)
  const tabs = [source, target]
  const before = target.doc
  target.doc.instances = Array(17).fill({ ...pose, component: 1 })
  source.doc.instances.push({ ...pose, component: 1 })
  assert.match(refreshTabs(render, cad, tabs, 0), /last valid/)
  assert.equal(target.doc, before)
  assert.equal(target.undo.length, 0)
  source.doc.instances.pop()
  source.doc.instances[0].z = 4
  assert.equal(refreshTabs(render, cad, tabs, 0), '')
  assert.equal(target.doc.components![0].instances![0].z, 4)
})

test('saved Linked jack fixture edits survive source closure and reopen with the same travel and both placements', async () => {
  const { galleryKernel } = await import('../src/gallery-bridge.ts')
  const gallery = await galleryKernel(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
  const fixture = session(JSON.parse(new TextDecoder().decode(gallery.read(328, 3))))
  assert.equal(fixture.doc.name, 'Linked jack fixture')
  const jack = session({
    ...empty(),
    ...structuredClone(fixture.doc.components![0]),
    start_in_assembly: true,
  })
  fixture.links = changeLink(undefined, 1, jack, fixture.doc.components![0], true)
  const height = (tab: ProjectSession) => {
    const { features, instances, components, material } = tab.doc
    return cad.build(features, instances, components, material)!.box.max[2]
  }
  const low = height(fixture)
  const positions = structuredClone(fixture.doc.instances)
  jack.doc.instances[1].travel = 8
  assert.equal(refreshTabs(render, cad, [fixture, jack], 1), '')
  assert.equal(height(fixture), low + 6)
  const restored = restoreProjects(serializeProjects([fixture], 0))
  assert.equal(restored.damaged, false)
  checkSavedLinks(render, restored.projects)
  const [holder] = restored.projects
  assert.equal(height(holder), low + 6)
  const reopened = holder.links?.[0].persistent?.tab
  assert.ok(reopened, 'The saved source must survive closing its tab')
  assert.equal(reopened.doc.instances[1].travel, 8)
  reopened.doc.instances[1].travel = 4
  assert.equal(refreshTabs(render, cad, [holder, reopened], 1), '')
  assert.equal(height(holder), low + 2)
  assert.deepEqual(holder.doc.instances, positions)
})

function saveSlot(tab: ProjectSession, source: ProjectSession, slot = 1) {
  tab.links = changeLink(tab.links, slot, source, tab.doc.components![slot - 1], true)
}
test('a shared archive is stored once, follows renames and never revives temporary links', () => {
  const source = makePart('Pin')
  const first = group('First', source)
  const second = group('Second', source)
  const temporary = group('Temporary', source)
  saveSlot(first, source)
  saveSlot(second, source)
  archiveSource(source)
  const archived = first.links![0].persistent!.tab!
  assert.notEqual(archived, source)
  assert.equal(sourceTab([first, temporary, archived], temporary.links![0]), -1)
  const raw = serializeProjects([first, second, temporary], 1)
  assert.equal(JSON.parse(raw).openTabs.archive.length, 1)
  const { projects, current } = restoreProjects(raw)
  assert.equal(current, 1)
  checkSavedLinks(render, projects)
  assert.equal(projects[2].links, undefined)
  const reopened = projects[1].links![0].persistent!.tab!
  assert.equal(reopened, projects[0].links![0].persistent!.tab)
  reopened.doc = makePart('Dowel', 9).doc
  assert.equal(refreshTabs(render, cad, [reopened, ...projects], 0), '')
  for (const holder of projects.slice(0, 2)) {
    assert.equal(holder.doc.components![0].name, 'Dowel')
    assert.equal(width(holder.doc.components![0]), 9)
  }
  assert.equal(width(projects[2].doc.components![0]), 5)
})
test('duplicate source identities and corrupt slots never silently redirect an assembly', () => {
  const source = makePart('Pin')
  const copy = makePart('Pin', 10)
  const holder = group('Fixture', source)
  saveSlot(holder, source)
  const stored = JSON.parse(serializeProjects([source, copy, holder], 2))
  stored.openTabs.others[1].id = stored.openTabs.others[0].id
  stored.openTabs.others[0].doc.version = 99
  const { projects, damaged } = restoreProjects(JSON.stringify(stored))
  assert.equal(damaged, true)
  assert.equal(projects.length, 2)
  checkSavedLinks(render, projects)
  assert.equal(sourceTab(projects, projects[1].links![0]), -1)
  assert.equal(refreshTabs(render, cad, projects, 0), '')
  assert.equal(width(projects[1].doc.components![0]), 5)
  const retry = restoreProjects(serializeProjects(projects, 1))
  assert.equal(retry.damaged, false)
  assert.equal(retry.projects[1].links![0].persistent!.tab, undefined)
  stored.openTabs.links[0].slot = { toString: '1' }
  assert.equal(restoreProjects(JSON.stringify(stored)).projects[1].links, undefined)
})
test('saved dependencies in closed subassemblies retain cycle guards and pause when reopened stale', () => {
  const pin = makePart('Inner')
  const jack = group('Jack', pin)
  const fixture = group('Fixture', jack)
  saveSlot(jack, pin)
  saveSlot(fixture, jack)
  archiveSource(jack)
  const { projects } = restoreProjects(serializeProjects([fixture, pin], 0))
  checkSavedLinks(render, projects)
  const [top, source] = projects
  const closed = top.links![0].persistent!.tab!
  const proposed = {
    ...source,
    links: changeLink(undefined, 1, top, top.doc.components![0], true),
    doc: { ...source.doc, components: [top.doc.components![0]] },
  }
  assert.throws(() => planLinks(render, projects, 1, proposed), /cycle/)
  source.doc = makePart('Revised', 7).doc
  refreshTabs(render, cad, projects, 1)
  assert.equal(width(closed.doc.components![0]), 5)
  checkSavedLinks(render, projects, closed)
  assert.equal(closed.links![0].paused, true)
  source.doc = makePart('Revised', 11).doc
  assert.match(refreshTabs(render, cad, [top, source, closed], 1), /paused/)
  assert.equal(width(closed.doc.components![0]), 5)
  assert.equal(width(top.doc.components![0].components![0]), 5)
})
test('restoring a damaged cyclic graph rejects links before any propagation', () => {
  const pin = makePart('Pin')
  const jack = group('Jack', pin)
  const fixture = group('Fixture', jack)
  saveSlot(jack, pin)
  saveSlot(fixture, jack)
  const stored = JSON.parse(serializeProjects([fixture, jack, pin], 0))
  stored.openTabs.others[0].links[0].source = stored.openTabs.others[0].id
  const { projects } = restoreProjects(JSON.stringify(stored))
  assert.throws(() => checkSavedLinks(render, projects), /cycle/)
  assert.equal(width(projects[0].doc.components![0].components![0]), 5)
  assert.equal(projects[0].undo.length, 0)
})

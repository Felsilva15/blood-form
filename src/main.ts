import './style.css'
import './workbench.css'
import './ribbon.css'
import './project-tabs.css'
import {
  session,
  serializeProjects,
  restoreProjects,
  type Snapshot,
  type ProjectSession,
} from './project-session'
import './browser.css'
import './home.css'
import { forgetDocument, keepPrevious, recent, recovery, remember } from './home-files'
import { samplePreviews, sampleProject } from './home-previews'
import * as agent from './agent'
import kernelURL from './bloodform.wasm?url'
import { errors, startEngine, type Engine, type ModelEdge, type FaceRef } from './engine'
import {
  empty,
  readProject,
  feature,
  shapes,
  finishes,
  removeFeature,
  finishRefs,
  swapFeatures,
  type EdgeRef,
  type Project,
  type Feature,
} from './project'
import { Viewport } from './viewport'
import { additive, updatePicks, type Pick } from './selection'
import { initIcons } from './icons'
import { el, render, boot } from './panels'
import { contextMenu, hideMenu, menu, menuKey, styles, themes, views } from './menu'

const key = 'bloodform:document:1'
const themeKey = 'bloodform:theme'
const importedKey = 'bloodform:imported-v1'
// Both earlier releases saved v1 projects. Respect a clear in either newer
// release, even if the oldest autosave is still present on this origin.
function previousSave() {
  if (localStorage.getItem(importedKey)) return null
  const recent = localStorage.getItem('bloodcraft:document:1')
  if (recent !== null || localStorage.getItem('bloodcraft:imported-v1')) return recent
  return localStorage.getItem('bloodcad:document:1')
}
let savedHere = false
let lastSave: string | null = null
let damagedSave = false
let main: HTMLElement
let dialog: HTMLDialogElement
let file: HTMLInputElement
let v: Viewport, engine: Engine
let projects: ProjectSession[] = []
let activeProject = 0
const active = () => projects[activeProject]
const snapshot = () => ({ doc: v.project, index: v.selected, assembly: v.assembly })
const current = () => (v.assembly ? undefined : v.project.features[v.selected])
const media = matchMedia('(prefers-color-scheme: dark)')
let timer = 0
function toast(msg: unknown, err = false) {
  const node = el('toast')
  clearTimeout(timer)
  node.innerHTML = render('toast', { name: msg instanceof Error ? msg.message : String(msg), invalid: err })
  initIcons()
  node.classList.toggle('error', err)
  node.hidden = false
  timer = window.setTimeout(() => (node.hidden = true), err ? 5100 : 2600)
}
function appearance(pref: string) {
  document.documentElement.dataset.pref = pref
  document.documentElement.dataset.theme =
    pref === 'Dark' || (pref === 'System' && media.matches) ? 'dark' : 'light'
  v?.request()
}
function persist() {
  try {
    Object.assign(active(), snapshot())
    if (localStorage.getItem(key) !== lastSave) {
      savedHere = false
      el('saved').hidden = true
      return toast('Another window changed the saved projects. Save a copy before reloading.', true)
    }
    if (damagedSave && lastSave !== null) {
      localStorage.setItem('bloodform:damaged:' + Date.now(), lastSave)
      damagedSave = false
    }
    const saved = serializeProjects(projects, activeProject)
    localStorage.setItem(key, saved)
    lastSave = saved
    savedHere = true
    el('saved').hidden = false
    revealProjectTab()
  } catch {
    savedHere = false
    el('saved').hidden = true
    toast('Local autosave unavailable. Use File → Save project.', true)
  }
}
function report(text: string) {
  el('message').hidden = !text
  el('message').querySelector('span')!.textContent = text
}
const state = {
  document_open: true,
  features_open: true,
  parts_open: true,
  origin: true,
  info: true,
  size: true,
  position: false,
  pattern: false,
}
let insight: 'dependencies' | 'bom' | undefined
let folds: ProjectSession['folds']
let cameras: ProjectSession['cameras']
const searchTree = () => el('filter-tree') as HTMLInputElement
type Mode =
  | 'Rollback'
  | 'Plane'
  | 'Sketch'
  | 'Extrude'
  | 'Edit'
  | 'Insert'
  | 'Mate'
  | 'Transform'
  | 'Agent'
  | 'Section'
  | 'Fillet'
  | 'Chamfer'
let pending:
  | {
      base: Snapshot
      mode: Mode
      name: string
      edgeSize?: number
      edgeIndex?: number
      face?: FaceRef
      pocket?: boolean
      ruleEdge?: number
      ruleOther?: number
    }
  | undefined
let invalid = ''
let atSketch = false
const sectionNormal = { normalX: 1, normalY: 1, normalZ: 0 }
let sectionSide = 0
let sectionAxis = 0,
  sectionAt = 50
const rows = () =>
  v.assembly
    ? v.project.instances.map((row, i) => ({
        ...feature({ name: 'Part 1 <' + (i + 1) + '>', shape: 9, hidden: !!row.suppressed }),
        fixed: !!row.fixed,
        parent: row.parent ?? 0,
      }))
    : pending?.mode === 'Rollback'
      ? pending.base.doc.features
      : v.project.features
function faceReference(key = v.faceKey()) {
  return key == null ? undefined : v.frames.get(key)?.face
}
function context() {
  const face = pending?.face ?? faceReference()
  return {
    ...state,
    document_name: v.project.name,
    assembly: v.assembly,
    plane: v.plane,
    sketch_ref: v.sketchRef,
    face_owner: face?.owner ?? -1,
    face_code: face?.code ?? 0,
    pocket_sketch: !!pending?.pocket,
    rule_edge: pending?.ruleEdge,
    rule_other: pending?.ruleOther,
    show_planes: v.showPlanes,
    query: (el('filter-tree') as HTMLInputElement).value.trim(),
    issues: v.assembly ? [] : v.project.features.map((_, index) => v.frames.get(index)?.error ?? 0),
    rows: rows(),
    limit: pending?.mode === 'Rollback' ? v.project.features.length : -1,
    center: v.center,
    part_hidden: v.partHidden,
    final_view: !atSketch,
    concealed: rows().flatMap((_, i) => (v.concealed(i) ? [i] : [])),
    selected: v.selected,
    picks: v.picks.map((p) => p.id),
    face_selected: v.picks.at(-1)?.face != null,
    edge_selected: !!v.chosenEdge,
    edge_count: v.picks.filter((p) => p.edge).length,
    preview: !!pending,
    warnings: v.assembly ? [] : Array.from(v.part?.inactive ?? []),
    name: pending?.name ?? v.project.name,
    mode: pending?.mode ?? v.mode,
    tool_id: v.mode === 'Sketch' ? v.shape : -1,
    has_part: v.assembly
      ? v.project.features.some(
          (f) =>
            !f.hidden &&
            !f.datum &&
            !f.sketch &&
            !f.dress &&
            !f.cut &&
            (!f.profile || !v.project.features[f.profile - 1]?.hidden),
        )
      : !!v.part,
  }
}
function inspector() {
  const panel = el('properties')
  panel.hidden = !pending || pending.mode === 'Agent'
  if (panel.hidden) {
    panel.innerHTML = ''
    return
  }
  const item = v.assembly ? v.project.instances[v.selected] : current()
  const values: Record<string, string> = {
    axis: String(sectionAxis),
    percent: String(sectionAt),
    side: String(sectionSide),
    normalX: String(sectionNormal.normalX),
    normalY: String(sectionNormal.normalY),
    normalZ: String(sectionNormal.normalZ),
  }
  for (const [k, value] of Object.entries(item ?? {})) {
    if (typeof value !== 'number') continue
    const val =
      ['depth', 'second', 'z'].includes(k) && current()?.profile && !current()?.form && current()?.inch
        ? engine.units(value, false)
        : value
    values[k] = ['sides', 'nx', 'ny'].includes(k)
      ? String(val)
      : Number.isInteger(val)
        ? val.toFixed(2)
        : String(Number(val.toFixed(6)))
  }
  const top = panel.scrollTop
  panel.innerHTML = render('properties', {
    ...context(),
    values,
    ready: !!pending && v.selected >= pending.base.doc.features.length,
  })
  panel.scrollTop = top
  initIcons()
  validation(invalid)
}
function validation(msg = '') {
  if (!msg && (pending?.mode === 'Plane' || pending?.mode === 'Sketch') && v.selected >= 0) {
    msg = errors[v.frames.get(v.selected)?.error ?? 0] ?? ''
  }
  if (!msg && pending?.mode === 'Extrude' && current()?.cut && v.part?.inactive.has(v.selected))
    msg = 'The cut misses the part. Check the profile, depth and direction.'
  invalid = msg
  const files = el('section-files')
  if (files) files.innerHTML = render('section-files', { invalid: !!msg })
  const label = el('error')
  if (label) {
    label.innerHTML = msg ? render('alert', { name: msg }) : ''
    const apply = el('properties').querySelector<HTMLButtonElement>('[data-act=apply]')
    if (apply) apply.disabled = !!msg || v.selected < 0
  }
}
function stats() {
  const measures = v.part?.analytic ?? v.part
  const metric = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 })
  const expanded = el('details').querySelector<HTMLDetailsElement>('details.center')?.open
  const density = { Aluminum: 2.7, Steel: 7.85, Brass: 8.5, Graphite: 1.8 }[v.project.material]
  el('details').innerHTML = render('stats', {
    info: state.info,
    name: v.project.material,
    assembly: v.assembly,
    values: {
      density: String(density),
      analytic: String(!!v.part?.analytic),
      shells: String(v.part?.topology.shells ?? 0),
      voids: String(v.part?.topology.voids ?? 0),
      mass: metric(engine.mass(measures?.volume ?? 0, density)),
      center: measures?.centroid.map(metric).join(' / ') ?? '—',
      volume: metric((measures?.volume ?? 0) / 1000),
      area: metric((measures?.area ?? 0) / 100),
    },
  })
  if (expanded) el('details').querySelector<HTMLDetailsElement>('details.center')!.open = true
}
let homePage = 'editor'
let previews: ReturnType<typeof samplePreviews>
const homeButton = () => document.querySelector<HTMLButtonElement>('header [data-act=home-screen]')!

// Resizing only changes the disclosure. Keep previews, focus and scroll positions intact.
const compactHome = matchMedia('(max-width: 800px)')
compactHome.onchange = () => {
  const menu = document.querySelector<HTMLDetailsElement>('#home-screen .home-menu')
  if (menu) menu.open = !compactHome.matches || menu.matches(':focus-within')
}

function drawHome(navigating = false) {
  if (homePage === 'editor') return
  const screen = el('home-screen')
  const focused =
    !navigating && screen.contains(document.activeElement)
      ? (document.activeElement as HTMLElement).dataset.act
      : undefined
  screen.innerHTML = render('home-screen', {
    ...context(),
    name: v.project.name,
    mode: homePage,
    has_part: !!v.part,
    ready: !!recovery,
    names: recent.map(({ doc }) => doc.name),
    values: {
      compact: String(compactHome.matches),
      mod: /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+',
      theme: document.documentElement.dataset.pref ?? 'System',
      grid: String(v.showGrid),
      dims: String(v.dims),
      units: v.project.extrusion_unit === 'mm' ? 'Millimeters' : 'Inches',
      material: v.project.material,
      features: String(v.project.features.length),
      instances: String(v.project.instances.length),
      ...Object.fromEntries(recent.map(({ time }, i) => ['recent' + i, new Date(time).toLocaleString()])),
    },
  })
  initIcons()
  previews(screen)
  if (focused) {
    const target = screen.querySelector<HTMLButtonElement>('[data-act="' + focused + '"]')
    const actions = target?.closest('details')
    if (actions) actions.open = true
    target?.focus({ preventScroll: true })
    target?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
}

function navigateHome(action: string) {
  hideMenu()
  homePage = render('home-route', { name: action, mode: homePage })
  const screen = el('home-screen')
  const editing = homePage === 'editor'
  screen.hidden = editing
  el('command').hidden = !editing
  document.querySelector('footer')!.hidden = !editing
  homeButton().setAttribute('aria-expanded', String(!editing))
  updateWorkspaceVisibility()
  if (editing) {
    screen.replaceChildren()
    previews(screen)
    v.resize()
    homeButton().focus({ preventScroll: true })
  } else {
    drawHome(true)
    el('home-title').focus({ preventScroll: true })
  }
}

const tabs = { studio_open: true, assembly_open: true }
function updateWorkspaceVisibility() {
  const closed = !tabs.studio_open && !tabs.assembly_open
  main.hidden = closed || homePage !== 'editor'
  el('landing').hidden = !closed || homePage !== 'editor'
  if (closed) el('landing').innerHTML = render('landing', { name: v.project.name })
  drawRibbon()
  el('find').hidden = closed || homePage !== 'editor'
  el('status').hidden = closed
  el('coords').hidden = closed
  document.querySelector<HTMLButtonElement>('footer .agent-toggle')!.disabled = closed
}
function closeTab(assembly: boolean) {
  if (assembly === v.assembly && pending) {
    if (
      (pending.edgeIndex !== undefined && v.selected < 0) ||
      pending.mode === 'Section' ||
      pending.mode === 'Rollback'
    )
      finish(false)
    else {
      dialog.innerHTML = render('close-workspace', { assembly })
      el('keep-editing').onclick = () => dialog.close()
      el('discard-close').onclick = () => {
        dialog.close()
        finish(false)
        closeTab(assembly)
      }
      dialog.showModal()
      return
    }
  }
  if (assembly) tabs.assembly_open = false
  else tabs.studio_open = false
  if (assembly === v.assembly && (tabs.studio_open || tabs.assembly_open)) return workspace(!assembly)
  updateWorkspaceVisibility()
}
function rememberDisclosure(section: HTMLDetailsElement) {
  const folder = section.dataset.folder
  if (folder) {
    if (section.open) folds.delete(folder)
    else folds.add(folder)
  }
  const key = section.dataset.section as keyof typeof state
  if (key) state[key] = section.open
}
function filterHistory() {
  // Native toggle events can arrive after filtering has replaced the old tree.
  for (const section of el('tree').querySelectorAll('details')) rememberDisclosure(section)
  drawTree()
  initIcons()
}
function drawTree() {
  el('tree').innerHTML = render('tree', context())
  for (const group of el('tree').querySelectorAll<HTMLDetailsElement>('[data-folder]')) {
    group.open = !folds.has(group.dataset.folder!)
  }
}
let ribbonTab = ''
function drawRibbon(focusTab = false) {
  const tools = el('tools')
  const previous = tools.querySelector<HTMLElement>('.ribbon-groups')
  const offset = previous?.scrollLeft ?? 0
  const focused = tools.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null
  tools.innerHTML = render('ribbon', {
    ...context(),
    ...tabs,
    ribbon_tab: ribbonTab,
    has_part: !!v.part,
    values: { grid: String(v.showGrid), dims: String(v.dims) },
  })
  initIcons()
  const current = tools.querySelector<HTMLElement>('.ribbon-groups')
  if (current && previous && previous.dataset.context === current.dataset.context) current.scrollLeft = offset
  const tab = tools.querySelector<HTMLButtonElement>('[role=tab][aria-selected=true]')
  tab?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  if (focusTab || focused?.dataset.ribbon) tab?.focus({ preventScroll: true })
  else if (focused?.dataset.act)
    tools
      .querySelector<HTMLButtonElement>('[data-act="' + focused.dataset.act + '"]')
      ?.focus({ preventScroll: true })
}
function refresh() {
  if (v.assembly) tabs.assembly_open = true
  else tabs.studio_open = true
  document.title = v.project.name + ' — BloodForm'
  drawProjectTabs()
  el('saved').hidden = !!pending || !savedHere
  for (const [act, list] of [
    ['undo', active().undo],
    ['redo', active().redo],
  ] as const)
    document.querySelector<HTMLButtonElement>('[data-act=' + act + ']')!.disabled = !list.length || !!pending
  drawTree()
  el('parts').hidden = v.assembly
  el('parts').innerHTML = render('parts', context())
  el('status').querySelector('span')!.textContent = pending
    ? render('preview-status', context())
    : v.mode !== 'Select'
      ? v.mode
      : v.plane
        ? (['Top', 'Front', 'Right'][-1 - v.sketchRef] ?? 'Plane') + ' selected'
        : current()?.sketch
          ? 'Region selected'
          : v.part?.inactive.size
            ? 'Inactive feature'
            : 'Ready'
  updateWorkspaceVisibility()
  if (
    pending ||
    (insight === 'dependencies' && (!current() || v.chosenEdge)) ||
    (insight === 'bom' && !v.assembly)
  )
    insight = undefined
  el('inspect').hidden = !insight
  el('inspect').innerHTML = insight ? render(insight, { ...context(), name: v.project.material }) : ''
  v.waitingEdge = pending?.edgeIndex !== undefined || (pending?.mode === 'Plane' && current()?.datum === 2)
  v.pickingAxis = pending?.mode === 'Plane' && current()?.datum === 2
  const refs = v.finishEdges ? finishRefs(current()) : []
  v.referenceEdges = v.finishEdges?.filter((edge) => refs.some((ref) => matchesEdge(ref, edge))) ?? []
  v.setSketchMode(pending?.mode === 'Sketch', pending?.face)
  document.querySelector('footer [data-act=grid]')!.classList.toggle('on', v.showGrid)
  document.querySelector('footer [data-menu=snap]')!.classList.toggle('on', v.snap)
  el('snap-label').textContent = v.snap ? 'Snap ' + v.pitch + ' mm' : 'Snap off'
  v.inspecting = !!insight || pending?.mode === 'Rollback'
  v.editing =
    !!pending && pending.mode !== 'Section' && pending.mode !== 'Rollback' && pending.mode !== 'Agent'
  stats()
  inspector()
  agent.chat(v.project, v.selected, pending?.mode === 'Agent', v.assembly)
  initIcons()
  drawHome()
  v.request()
}
function show(s: Snapshot, fit = false) {
  // Always validate the entire result, even when displaying an earlier sketch.
  const result = engine.build(s.doc.features, s.assembly ? s.doc.instances : undefined)
  const part =
    atSketch && pending?.mode === 'Sketch' && s.index >= 0
      ? engine.build(s.doc.features.slice(0, s.index + 1))
      : result
  if (v.assembly !== s.assembly) {
    ribbonTab = ''
    v.resetVisibility()
  }
  v.assembly = s.assembly
  v.plane = false
  v.show(s.doc, part, s.index, fit)
}
function tool(mode: Viewport['mode'], hint = '', shape = 0) {
  if (mode !== 'Select') v.chosenEdge = undefined
  v.setTool(mode, shape)
  report(hint)
  refresh()
  if (mode === 'Sketch' || v.waitingEdge) v.render()
}
function createPlane() {
  const doc = structuredClone(v.project)
  const f = current()
  const edge = v.chosenEdge
  const ref = f && !f.cut && !f.dress && !f.hidden ? v.selected + 1 : 0
  const name = 'Plane ' + (doc.features.filter((row) => row.datum).length + 1)
  doc.features.push(
    feature({
      name,
      datum: edge ? 2 : 1,
      reference: ref,
      support: v.plane ? -1 - v.sketchRef : 0,
      edge: edge?.code ?? 0,
      angle: edge ? 45 : 0,
      z: edge ? 0 : 10,
    }),
  )
  begin('Plane', name)
  try {
    stage(doc, doc.features.length - 1)
  } catch (e) {
    finish(false)
    throw e
  }
}
function matchesEdge(ref: EdgeRef, edge: ModelEdge) {
  return ref.reference === edge.owner + 1 && ref.edge === edge.code
}
function selectedEdges() {
  return v.picks.flatMap(({ edge }) => (edge ? [{ reference: edge.owner + 1, edge: edge.code }] : []))
}
function openEdgeTool(mode: 'Fillet' | 'Chamfer') {
  if (v.assembly || !v.part) return toast('Create a solid in Model first.')
  if (!v.part.edges.length) return toast('No eligible sharp edges or rims on this part.', true)
  const edges = selectedEdges()
  const count = v.project.features.filter((f) => f.dress === (mode === 'Fillet' ? 1 : 2)).length
  begin(mode, mode + ' ' + (count + 1))
  if (edges.length) previewEdges(edges)
}

// Rebuild from the transaction snapshot, never from the previous cut.
// This preserves a single history row, including when the first edge changes.
function previewEdges(refs: EdgeRef[]) {
  if (pending?.edgeIndex === undefined) return
  const index = pending.edgeIndex
  const round = pending.mode === 'Fillet'
  const key = round ? 'radius' : 'bevel'
  const field = el('properties').querySelector<HTMLInputElement>('input[data-key="' + key + '"]')
  if (field && Number.isFinite(field.valueAsNumber)) pending.edgeSize = field.valueAsNumber
  const doc = structuredClone(pending.base.doc)
  const existing = doc.features[index]
  if (!refs.length) {
    if (existing) existing.hidden = true
    stage(doc, -1)
    return
  }
  const [first, ...rest] = refs
  const f = existing ?? feature({ name: pending.name, dress: round ? 1 : 2 })
  f.reference = first.reference
  f.edge = first.edge
  f.extra_edges = rest.length ? rest : undefined
  f[key] = pending.edgeSize ?? (round ? 2 : 1)
  const extra = round ? 'end_radius' : 'second_bevel'
  const second = el('properties').querySelector<HTMLInputElement>('input[data-key="' + extra + '"]')
  if (second && Number.isFinite(second.valueAsNumber)) f[extra] = second.valueAsNumber
  doc.features[index] = f
  try {
    stage(doc, index)
  } catch (error) {
    // Retain every pick, including an invalid one, for correction or removal.
    v.project = doc
    v.selected = index
    refresh()
    validation((error as Error).message)
  }
  if (!field) focusField(key)
}
function toggleFinishEdge(edge: ModelEdge) {
  const refs = finishRefs(current())
  const pos = refs.findIndex((ref) => matchesEdge(ref, edge))
  if (pos >= 0) refs.splice(pos, 1)
  else refs.push({ reference: edge.owner + 1, edge: edge.code })
  previewEdges(refs)
}
function select(i: number, edge?: ModelEdge, add = false, face?: number) {
  if (pending?.mode === 'Sketch' && v.selected < 0 && face != null) {
    const key = v.faceKey(face)
    if (key == null) return toast('Choose a flat face for this sketch.')
    pending.face = faceReference(key)
    v.sketchRef = key
    v.plane = false
    v.normal(key)
    return tool('Select', 'Face selected · Choose a drawing tool')
  }
  if (pending?.mode === 'Plane' && v.waitingEdge) {
    if (!edge || edge.owner >= v.selected) return report('Pick a top edge from an earlier solid.')
    return change({ reference: edge.owner + 1, edge: edge.code, support: 0 })
  }
  if (v.waitingEdge) {
    if (edge) toggleFinishEdge(edge)
    else report('Hover over a sharp edge or rim until it highlights, then click.')
    return
  }
  if (pending) return
  selectPicks(updatePicks(v.picks, i === -1 ? [] : [{ id: i, edge, face }], add, true))
}
function selectPicks(picks: Pick[]) {
  v.plane = false
  v.setPicks(picks)
  const edge = v.chosenEdge
  let hint = ''
  if (picks.length > 1 || picks.at(-1)?.face != null)
    hint = render('selection', { ...context(), mode: 'Select' })
  else if (edge) {
    const length = engine.edgeLength(edge.segments)
    hint =
      render('edge', { tool_id: edge.code }) +
      ' · ' +
      Number(length.toFixed(4)) +
      ' mm · ' +
      Number(engine.units(length, false).toFixed(6)) +
      ' in'
  } else if (current()?.datum && !current()?.hidden)
    hint =
      errors[v.frames.get(v.selected)?.error ?? 0] || 'Plane selected · Sketch or press N for normal view'
  tool('Select', hint)
}
function record(previous: Snapshot) {
  const { undo, redo } = active()
  undo.push(previous)
  if (undo.length > 80) undo.shift()
  redo.length = 0
  persist()
}
function commit(doc: Project, index: number, fit = false, assembly = v.assembly) {
  const previous = snapshot()
  if (
    doc.features.length !== v.project.features.length ||
    doc.instances.length !== v.project.instances.length
  )
    v.resetVisibility()
  show({ doc, index, assembly }, fit)
  record(previous)
  tool('Select')
}
function travel(from: Snapshot[], to: Snapshot[]) {
  const target = from.at(-1)
  if (!target) return
  const prev = snapshot()
  v.resetVisibility()
  show(target, true)
  from.pop()
  to.push(prev)
  tool('Select')
  persist()
}
function begin(mode: Mode, name = '', index = -1) {
  el('toast').hidden = true
  // The live mesh loses sharp edges as soon as they are rounded. Pick and
  // highlight against their original Blood references throughout the edit.
  const editingEdges = mode === 'Fillet' || mode === 'Chamfer'
  if (editingEdges) {
    const sources = index < 0 ? v.part : engine.build(v.project.features.slice(0, index))
    v.finishEdges = sources?.edges.filter((e) => index < 0 || e.owner < index) ?? []
  }
  pending = {
    base: snapshot(),
    mode,
    name,
    edgeIndex: editingEdges ? (index < 0 ? v.project.features.length : index) : undefined,
  }
  v.chosenEdge = undefined
  invalid = ''
  v.selected = index
  v.plane = false
  state.position = false
  state.pattern = false
  state.size = true
  if (innerWidth <= 800) main.classList.add('no-left')
  if (mode !== 'Agent' && innerWidth < 1100) main.classList.add('no-right')
  tool('Select')
}
function stage(doc: Project, index: number, fit = false) {
  show({ doc, index, assembly: v.assembly }, fit)
  validation()
  tool('Select')
}
function finish(accept: boolean) {
  if (!pending || agent.busy()) return
  if (accept && (pending.mode === 'Section' || pending.mode === 'Rollback')) accept = false
  if (accept && (invalid || (v.selected < 0 && pending.mode !== 'Agent'))) return
  const { base, mode, pocket } = pending
  const faceSketch = mode === 'Sketch' && !!current()?.face
  const consumed =
    mode === 'Sketch' && v.project.features.some((row) => row.profile === v.selected + 1 && !row.hidden)
  if (atSketch) {
    atSketch = false
    if (accept) show(snapshot(), true)
  }
  if (mode === 'Agent') agent.decide(accept)

  if (accept) {
    if ((mode === 'Sketch' && (!faceSketch || consumed)) || mode === 'Extrude') v.selected = -1
    if (mode === 'Insert') v.selected = -1
    if (JSON.stringify(v.project) !== JSON.stringify(base.doc)) record(base)
  } else show(base, true)
  v.chosenEdge = undefined
  pending = undefined
  v.finishEdges = undefined
  invalid = ''
  if (accept && (mode === 'Extrude' || mode === 'Insert')) v.fit()
  tool('Select')
  if (accept && pocket && faceSketch && !consumed) return extrude(true)
  if (accept && mode === 'Sketch' && !consumed)
    report(
      faceSketch
        ? 'Region selected · Choose Pocket or Extrude.'
        : 'Sketch accepted. Select the shaded region, then Extrude.',
    )
}
function clearLocal() {
  const original = lastSave
  if (original === null && !active().undo.length && !active().redo.length) {
    return toast('No local document is saved in this browser.')
  }
  dialog.innerHTML = render('clear-local', { name: v.project.name })
  el('cancel').onclick = () => dialog.close()
  el('clear-document').onclick = () => {
    dialog.close()
    try {
      if (localStorage.getItem(key) !== original)
        return toast('The saved document changed in another tab. Reload before clearing it.', true)
      localStorage.setItem(importedKey, '1')
      forgetDocument(v.project.name)
      if (projects.length > 1) return changeProject('close-project', activeProject, true)
      localStorage.removeItem(key)
      // Restart without committing a blank document or retaining undo and chat state.
      location.reload()
    } catch {
      toast('Cannot clear local storage in this browser.', true)
    }
  }
  dialog.showModal()
}
// Markup, names and tab navigation are supplied by Blood. Keep only the
// live document, camera and undo data in the host, never a second renderer.
function projectNames() {
  return projects.map((p, i) => (i === activeProject ? v.project : p.doc).name)
}
let projectMarkup = ''
function revealProjectTab() {
  el('project-tabs')
    .querySelector('[aria-selected=true]')
    ?.parentElement?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}
function drawProjectTabs() {
  const strip = el('project-tabs')
  const html = render('project-tabs', {
    names: projectNames(),
    selected: activeProject,
    values: Object.fromEntries(
      projects.map((p, i) => ['assembly' + i, String(i === activeProject ? v.assembly : p.assembly)]),
    ),
  })
  if (projectMarkup === html) return
  projectMarkup = html
  const focus = strip.contains(document.activeElement)
  strip.innerHTML = html
  initIcons()
  const tab = strip.querySelector<HTMLButtonElement>('[aria-selected=true]')!
  el('saved').hidden = !!pending || !savedHere
  revealProjectTab()
  if (focus) tab.focus({ preventScroll: true })
}

function changeProject(action: string, index: number, confirmed = false, incoming?: ProjectSession) {
  const change: { select: number; add: string; rename: string; close: boolean } = JSON.parse(
    render('project-change', {
      name: action,
      selected: activeProject,
      tool_id: index,
      names: projectNames(),
      values: {
        fresh: String(
          !savedHere &&
            !active().undo.length &&
            !active().redo.length &&
            !v.project.features.length &&
            !v.project.instances.length,
        ),
      },
    }),
  )
  if (change.select < 0) return
  if (change.close && !confirmed) {
    dialog.innerHTML = render('close-project', { name: v.project.name })
    el('cancel').onclick = () => dialog.close()
    el('close-project').onclick = () => {
      dialog.close()
      run('confirm-project-close' + index)
    }
    return dialog.showModal()
  }
  const next =
    incoming ??
    (change.add
      ? session({
          ...empty(),
          name: change.add,
          ...(action === 'home-new-assembly' ? { start_in_assembly: true } : {}),
        })
      : projects[change.select])
  // Validate the destination before changing the active project or its history.
  const part = engine.build(next.doc.features, next.assembly ? next.doc.instances : undefined)
  if (homePage !== 'editor') navigateHome('home-back')
  const previous = active()
  Object.assign(previous, snapshot(), {
    pose: v.pose(),
    hidden: v.hidden,
    revealed: v.revealed,
    partHidden: v.partHidden,
    visiblePlanes: v.showPlanes,
  })
  if (change.rename) previous.doc = { ...previous.doc, name: change.rename }
  if (change.add || incoming) {
    // Opening into the untouched launch tab can still be undone. New tabs
    // start with an empty history, separate from the project we just left.
    if (change.select === activeProject) next.undo.push(snapshot())
    keepPrevious(previous.doc, previous.assembly)
    projects[change.select] = next
  }
  if (change.close) projects.splice(activeProject, 1)
  activeProject = projects.indexOf(next)
  agent.activateChat(next)
  folds = next.folds
  cameras = next.cameras
  ribbonTab = ''
  insight = undefined
  tabs.studio_open = tabs.assembly_open = true
  searchTree().value = ''
  v.hidden = next.hidden
  v.revealed = next.revealed
  v.partHidden = next.partHidden
  v.showPlanes = next.visiblePlanes
  v.plane = v.center = false
  v.sketchRef = -1
  v.assembly = next.assembly
  v.show(next.doc, part, next.index, true)
  if (next.pose) v.restore(next.pose)
  else v.orient('Isometric', true)
  tool('Select')
  persist()
  v.render()
}

function openDocument(doc: Project, assembly = doc.start_in_assembly ?? false) {
  // A Recent or Recover entry can still be open in another project tab.
  // Never merge edits just because two files use the same name.
  if (doc.features.length || doc.instances.length) {
    const same = projects.findIndex(
      (p) =>
        p.doc.name === doc.name && p.assembly === assembly && JSON.stringify(p.doc) === JSON.stringify(doc),
    )
    if (same === activeProject) {
      if (homePage !== 'editor') navigateHome('home-back')
      return
    }
    if (same >= 0) return changeProject('project-tab', same)
  }
  changeProject('open-project', 0, false, session(doc, assembly))
}
function change(data: Partial<Feature>, live = false) {
  if (!pending || v.selected < 0) return
  const doc = structuredClone(v.project)
  const item = v.assembly ? doc.instances[v.selected] : doc.features[v.selected]
  // Re-evaluate every field whose displayed draft differs from its last valid value.
  for (const field of el('properties').querySelectorAll<HTMLInputElement>('input[data-key]')) {
    const k = field.dataset.key!
    if (Object.hasOwn(data, k) || (!k.startsWith('rail.') && field.value === field.defaultValue)) continue
    if (k.startsWith('rail.')) {
      if (!Number.isFinite(field.valueAsNumber)) return validation('Enter a valid station value.')
      const [, index, key] = k.split('.')
      const station = doc.features[v.selected]?.rail[Number(index)]
      if (station && ['x', 'y', 'z', 'angle', 'scale'].includes(key))
        Object.assign(station, { [key]: field.valueAsNumber })
      continue
    }
    if (!Number.isFinite(field.valueAsNumber)) return validation('Enter a valid number.')
    Object.assign(item, {
      [k]:
        ['depth', 'second', 'z'].includes(k) && current()?.profile && !current()?.form && current()?.inch
          ? engine.units(field.valueAsNumber, true)
          : field.valueAsNumber,
    })
  }
  Object.assign(item, data)
  try {
    if (live) {
      const previousEdge = v.chosenEdge
      show({ doc, index: v.selected, assembly: v.assembly })
      v.chosenEdge = previousEdge
      if (pending.mode === 'Extrude' && v.zoom === 1) v.fit()
      validation()
      stats()
      initIcons()
    } else stage(doc, v.selected)
  } catch (error) {
    validation((error as Error).message)
  }
}
function create(params: Partial<Feature>) {
  try {
    const doc = structuredClone(v.project)
    if (pending?.mode === 'Sketch') {
      const i = v.selected < 0 ? doc.features.length : v.selected
      const face = pending.face
      doc.features[i] = feature({
        name: pending.name,
        ...params,
        sketch: true,
        reference: face ? face.owner + 1 : Math.max(0, v.sketchRef + 1),
        face: face?.code ?? 0,
        support: face ? 0 : Math.max(0, -1 - v.sketchRef),
      })
      stage(doc, i)
      return
    }
    const ref = doc.features.findLastIndex(
      (f, i) =>
        !f.datum &&
        !f.dress &&
        !f.cut &&
        !f.sketch &&
        !f.hidden &&
        v.part?.planes[i + 1] === v.part?.box.max[2],
    )
    const name = params.cut
      ? 'Hole'
      : ['Block', 'Cylinder', 'Slot', 'Prism', 'Polyline', 'Ellipse', 'Cone', 'Sphere', 'Tube'][
          params.shape ?? 0
        ]
    doc.features.push(
      feature({ name: name + ' ' + (doc.features.length + 1), reference: ref + 1, ...params }),
    )
    begin('Edit')
    stage(doc, doc.features.length - 1, true)
    v.orient('Isometric', true)
  } catch (e) {
    if (pending?.mode === 'Sketch') report((e as Error).message)
    else {
      finish(false)
      toast(e, true)
    }
  }
}
function sketch(shape?: number, pocket = false) {
  if (!pending) {
    const key = v.faceKey()
    if (v.picks.at(-1)?.face != null && !key)
      return toast('Choose a flat face or a reference plane for this sketch.', true)
    const face = faceReference(key)
    v.sketchRef = key ?? (current()?.datum ? v.selected : v.plane ? v.sketchRef : -1)
    if (v.frames.get(v.sketchRef)?.error)
      return toast('Repair or restore the selected plane before sketching.', true)
    begin('Sketch', 'Sketch ' + (v.project.features.filter((f) => f.sketch).length + 1))
    pending!.face = face
    pending!.pocket = pocket
  }
  if (shape === undefined) {
    v.plane = !pending?.face
    v.normal(v.sketchRef)
    tool(
      'Select',
      pocket ? 'Pocket · Draw and accept a sketch on this face' : 'Sketch · Choose a drawing tool',
    )
  } else {
    v.plane = false
    v.normal(v.sketchRef)
    tool(
      'Sketch',
      shape === 9
        ? 'Center rectangle · Pick center, then corner'
        : shapes[shape] +
            (shape === 4
              ? ' · Click corners and press Enter'
              : shape === 1 || shape === 3
                ? ' · Pick center and radius'
                : ' · Pick two opposite corners'),
      shape,
    )
  }
}
function extrude(cut: boolean, form = 0) {
  const f = current()
  if (cut && v.picks.at(-1)?.face != null) return sketch(undefined, true)
  if (!f?.sketch || f.hidden || v.frames.get(v.selected)?.error)
    return toast(
      cut
        ? 'Select a planar face or a sketch region for the pocket.'
        : 'Select a visible sketch region or its feature first.',
    )
  const doc = structuredClone(v.project)
  if (form) {
    const draft = feature(JSON.parse(render('form-draft', { ...context(), tool_id: form })))
    if (draft.form === 1 || draft.form === 6) draft.axis_x = engine.turnAxis(f)
    doc.features.push(draft)
  } else {
    const count = doc.features.filter((row) => row.profile && !row.form && row.cut === cut).length
    doc.features.push(
      feature({
        name: (cut ? 'Pocket ' : 'Extrude ') + (count + 1),
        shape: f.shape,
        profile: v.selected + 1,
        cut,
        reverse: cut && !f.face,
        inch: doc.extrusion_unit !== 'mm' && !(cut && f.face),
        depth: cut && f.face ? 5 : engine.units(1, true),
      }),
    )
  }
  begin('Extrude')
  try {
    stage(doc, doc.features.length - 1, true)
    v.orient('Isometric', true)
  } catch (e) {
    if (form >= 4) return correctDraft(doc, e)
    finish(false)
    toast(e, true)
  }
}
// Keep the initial feature editable if its defaults do not fit the source.
// The last valid preview remains visible until the kernel accepts the edits.
function correctDraft(doc: Project, error: unknown) {
  v.project = doc
  v.selected = doc.features.length - 1
  refresh()
  validation((error as Error).message)
}
function modifyBody(id: number) {
  if (v.assembly || !v.part) return toast('Create a solid in Part Studio first.')
  const draft = JSON.parse(render('body-draft', { ...context(), tool_id: id }))
  if (!draft.name) return toast('Select the block to round first.')
  if (draft.dress) {
    begin('Fillet', draft.name)
    pending!.edgeSize = draft.radius
    previewEdges([{ reference: draft.reference, edge: draft.edge }])
    return
  }
  const doc = structuredClone(v.project)
  doc.features.push(feature(draft))
  begin('Edit', draft.name)
  try {
    stage(doc, doc.features.length - 1, true)
  } catch (error) {
    correctDraft(doc, error)
  }
}
function edit(i = v.selected) {
  if (i < 0) return toast('Select a feature to edit.')
  const f = v.project.features[i]
  if (v.assembly) {
    const row = v.project.instances[i]
    if (!row || row.suppressed) return toast('Unsuppress the instance before editing.')
    if (row.fixed) return toast('Unfix the instance before moving it.')
    if (v.hidden.delete(i)) v.show(v.project, v.part, i, false)
    return begin('Transform', '', i)
  }
  if (f.hidden) return toast('Restore the feature before editing.')
  if (f.datum) return begin('Plane', f.name, i)
  if (f.sketch) v.sketchRef = f.face ? i : f.reference ? f.reference - 1 : -1 - f.support
  if (f.dress) return begin(f.dress === 1 ? 'Fillet' : 'Chamfer', f.name, i)
  begin(f.sketch ? 'Sketch' : f.profile ? 'Extrude' : 'Edit', f.name, i)
  if (f.sketch && f.face) pending!.face = { owner: f.reference - 1, code: f.face }
  if (f.sketch) v.normal(v.sketchRef)
  if (f.profile && v.view === 'Top') v.orient('Isometric', true)
}
function reorder(delta: number) {
  const doc = structuredClone(v.project),
    arr = doc.features
  const i = v.selected,
    j = i + delta
  if (!arr[i] || !arr[j]) return
  swapFeatures(arr, i, j)
  v.resetVisibility()
  commit(doc, j)
}
function workspace(assembly: boolean) {
  ribbonTab = ''
  if (!main.hidden && v.assembly === assembly) return drawRibbon()
  insight = undefined
  searchTree().value = ''
  show({ doc: v.project, assembly, index: -1 }, true)
  v.orient('Isometric', true)
  tool('Select')
}
function download(suffix: string, content: BlobPart, name = v.project.name) {
  const url = URL.createObjectURL(new Blob([content], { type: 'application/octet-stream' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name.replace(/[^\p{L}\p{N} _.-]/gu, '_') + suffix
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 30000)
}
function saveProject(doc: Project) {
  download('.bloodform', JSON.stringify(doc, null, 2), doc.name)
  remember(doc, v.assembly)
  drawHome()
}
function saveCopy() {
  dialog.innerHTML = render('save-copy', { name: v.project.name })
  const input = dialog.querySelector('input')!
  dialog.querySelector('form')!.onsubmit = (event) => {
    event.preventDefault()
    const name = input.value
      .trim()
      .replace(/\.bloodform$/i, '')
      .trim()
    if (!name) return input.select()
    dialog.close()
    saveProject({ ...v.project, name })
  }
  el('cancel').onclick = () => dialog.close()
  dialog.showModal()
  input.select()
}
function docFolder(value: string) {
  const doc = structuredClone(v.project)
  doc.features[v.selected].folder = value
  commit(doc, v.selected)
}
function rename(part: boolean, folder = false) {
  const name = part ? v.project.name : folder ? current()!.folder : current()!.name
  dialog.innerHTML = folder
    ? render('folder', { ...context(), name })
    : render('rename', { mode: part ? 'part' : 'feature', name })
  dialog.querySelector('form')!.onsubmit = (e) => {
    e.preventDefault()
    dialog.close()
    const value = dialog.querySelector('input')!.value.trim()
    if ((!folder && !value) || value === name) return
    if (folder) {
      folds.delete(value)
      docFolder(value)
      return
    }
    const doc = structuredClone(v.project)
    if (part) doc.name = value
    else doc.features[v.selected].name = value
    commit(doc, v.selected)
  }
  el('cancel').onclick = () => dialog.close()
  dialog.showModal()
  dialog.querySelector('input')!.select()
}
function shortcuts() {
  dialog.innerHTML = render('help')
  const check = el('mouse-check')
  const showInput = (e: MouseEvent) => {
    e.preventDefault()
    const pointer = {
      button: e.type === 'wheel' ? -1 : e.button,
      shift: e.shiftKey,
      ctrl: e.ctrlKey,
      meta: e.metaKey,
    }
    check.querySelector('output')!.textContent = render('mouse-check', { pointer })
  }
  check.onpointerdown = check.onmousedown = check.onwheel = showInput
  check.oncontextmenu = check.onauxclick = (e) => e.preventDefault()
  dialog.querySelector('button')!.onclick = () => dialog.close()
  dialog.showModal()
  dialog.scrollTop = 0
}
function search() {
  dialog.innerHTML = render('search', context())
  initIcons()
  const input = dialog.querySelector('input')!
  const options = Array.from(dialog.querySelectorAll<HTMLButtonElement>('button[data-act]'))
  let highlighted = 0
  const highlight = (i: number) => {
    const shown = options.filter((opt) => !opt.hidden)
    highlighted = (i + shown.length) % Math.max(shown.length, 1)
    options.forEach((opt) => opt.classList.toggle('match', shown[highlighted] === opt))
    shown[highlighted]?.scrollIntoView({ block: 'nearest' })
  }
  for (const choice of options)
    choice.onclick = () => {
      dialog.close()
      run(choice.dataset.act!)
    }
  input.oninput = () => {
    for (const option of options)
      option.hidden = !option.textContent.toLowerCase().includes(input.value.trim().toLowerCase())
    el('no-results').hidden = options.some((opt) => !opt.hidden)
    highlight(0)
  }
  input.onkeydown = (e) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      return highlight(highlighted + (e.key === 'ArrowUp' ? -1 : 1))
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      options.filter((option) => !option.hidden)[highlighted]?.click()
    }
  }
  dialog.showModal()
  input.focus()
  highlight(0)
}
function section(axis: number, percent: number) {
  try {
    sectionAxis = axis
    sectionAt = percent
    const { normalX: x, normalY: y, normalZ: z } = sectionNormal
    const part =
      axis === 3
        ? engine.splitAt(v.project.features, { x, y, z }, percent)[sectionSide ? 'positive' : 'negative']
        : engine.section(v.project.features, axis, percent)
    v.show(v.project, part, -1, false)
    validation()
    stats()
    initIcons()
  } catch (e) {
    validation((e as Error).message)
  }
}
function focusField(key: string) {
  if (!pending) edit()
  const input = document.querySelector<HTMLInputElement>('input[data-key="' + key + '"]')
  const details = input?.closest('details')
  if (details) details.open = true
  input?.focus()
  input?.select()
}
function openContext(e: MouseEvent, id: number, edge?: ModelEdge, kind = '', face?: number) {
  if (pending || agent.busy()) return
  const inSelection = edge && v.picks.some((p) => p.edge === edge)
  if (id !== -1 && !inSelection) select(id, edge, false, face)
  contextMenu(
    e.clientX,
    e.clientY,
    { ...context(), name: kind || (edge ? 'edge' : id < 0 ? 'canvas' : 'row'), tool_id: edge?.code ?? -1 },
    (act) => run(act, id),
  )
}
function rollback(end: number, drag = false) {
  if (v.assembly) return
  const doc = pending?.base.doc ?? v.project
  if (!doc.features.length) return
  const count = Math.max(0, Math.min(end, doc.features.length))
  const prefix = { ...doc, features: doc.features.slice(0, count) }
  const part = engine.build(prefix.features)
  if (!pending) {
    searchTree().value = ''
    begin('Rollback')
  }
  v.show(prefix, part, count - 1, true)
  if (!drag) return refresh()
  // Keep the active range mounted so dragging does not lose pointer capture.
  drawTree()
  el('parts').innerHTML = render('parts', context())
  const content = el('properties')
  const scratch = document.createElement('template')
  scratch.innerHTML = render('properties', context())
  for (const selector of ['.stat', '.links>b', '.steps'])
    content.querySelector(selector)!.replaceWith(scratch.content.querySelector(selector)!)
  stats()
  initIcons()
}
function namedViews() {
  dialog.innerHTML = render('named', { names: [...cameras.keys()] })
  initIcons()
  dialog.querySelector('form')!.onsubmit = (e) => {
    e.preventDefault()
    const name = dialog.querySelector('input')!.value.trim()
    if (!name || (!cameras.has(name) && cameras.size >= 32)) return
    cameras.set(name, v.pose())
    dialog.close()
  }
  dialog.querySelectorAll<HTMLButtonElement>('[data-camera]').forEach(
    (b) =>
      (b.onclick = () => {
        const name = [...cameras.keys()][Number(b.dataset.camera)]
        if (b.hasAttribute('data-remove')) {
          cameras.delete(name)
          namedViews()
        } else {
          v.restore(cameras.get(name))
          dialog.close()
        }
      }),
  )
  el('cancel').onclick = () => dialog.close()
  if (!dialog.open) dialog.showModal()
  dialog.querySelector('input')!.focus()
}
function redrawVisibility() {
  v.show(v.project, v.part, v.selected, false)
  refresh()
}
function run(act: string, i = v.selected, add = false) {
  try {
    const f = current()
    const n = Number(act.match(/\d+$/)?.[0] ?? 0)
    const cmd = act.replace(/\d+$/, '')
    if (
      main.hidden &&
      homePage === 'editor' &&
      !cmd.startsWith('home-') &&
      ![
        'assembly',
        'studio',
        'open',
        'save',
        'new',
        'add-studio',
        'project-tab',
        'close-project',
        'confirm-project-close',
        'clear-local',
        'rename',
        'theme',
        'grid',
        'dims',
        'help',
        'undo',
        'redo',
        'step',
        'stl',
        'dxf',
      ].includes(cmd)
    )
      return
    const gate = render('command', {
      name: cmd,
      mode: pending?.mode ?? v.mode,
      busy: agent.busy(),
      preview: !!pending,
    })
    if (gate !== 'ok') return toast(gate)
    if (homePage !== 'editor' && ['agent', 'undo', 'redo'].includes(cmd)) navigateHome('home-back')
    switch (cmd) {
      case 'home-screen':
      case 'home-start':
      case 'home-back':
      case 'home-new':
      case 'home-export':
      case 'home-properties':
      case 'home-preferences':
      case 'home-about':
        return navigateHome(cmd)
      case 'add-studio':
      case 'project-tab':
      case 'close-project':
      case 'home-new-assembly':
        return changeProject(cmd, n)
      case 'confirm-project-close':
        return changeProject('close-project', n, true)
      case 'home-mm':
      case 'home-inch':
        return openDocument(readProject(render('home-document', { name: cmd })))
      case 'home-sample':
        return openDocument(sampleProject(n))
      case 'home-recover':
      case 'home-recent': {
        const entry = cmd === 'home-recover' ? recovery : recent[n]
        if (!entry) return
        openDocument(structuredClone(entry.doc), entry.assembly)
        if (cmd === 'home-recent') remember(entry.doc, entry.assembly)
        return
      }
      case 'home-save-as':
        return saveCopy()
      case 'filter': {
        const input = searchTree()
        input.value = [
          '',
          ':name ',
          ':type ',
          ':errors ',
          ':warnings ',
          ':suppressed ',
          ':hidden ',
          ':shown ',
          ':folder ',
        ][n]
        input.focus()
        return filterHistory()
      }
      case 'folder':
        if (f) rename(false, true)
        return
      case 'named':
        return namedViews()
      case 'previous':
        if (!v.restore()) toast('Choose a different view first.')
        return
      case 'center':
        v.center = !v.center
        drawRibbon()
        return v.request()
      case 'hide-part':
        v.partHidden = !v.partHidden
        return select(-1)
      case 'show-all':
        v.resetVisibility()
        if (!v.assembly)
          v.project.features.forEach((feature, index) => {
            if (feature.sketch) v.revealed.add(index)
          })
        return redrawVisibility()
      case 'visibility':
        if (i < 0) return
        if (v.concealed(i)) {
          v.hidden.delete(i)
          v.revealed.add(i)
        } else {
          v.hidden.add(i)
          v.revealed.delete(i)
          v.selected = -1
        }
        return redrawVisibility()
      case 'isolate':
        if (!v.assembly || i < 0 || v.project.instances[i].suppressed)
          return toast('Select an active instance.')
        v.hidden = new Set(v.project.instances.map((_, id) => id).filter((id) => id !== i))
        redrawVisibility()
        return v.zoomSelection()
      case 'zoom-selection':
        if (!v.zoomSelection()) v.fit()
        return
      case 'material-settings': {
        run('mass')
        return menu(document.querySelector<HTMLElement>('#details [data-menu=material]')!, v, run, tabs)
      }
      case 'show-dims':
        v.dims = true
        return select(f?.profile ? f.profile - 1 : i)
      case 'dependencies':
        if (!f) return toast('Select a feature to inspect.')
        insight = 'dependencies'
        return refresh()
      case 'trace':
        searchTree().value = ''
        folds.delete(v.project.features[n].folder)
        select(n)
        el('tree').querySelector('.chosen')?.scrollIntoView({ block: 'nearest' })
        return
      case 'bom':
        insight = 'bom'
        return refresh()
      case 'bom-export':
        return download('-BOM.csv', render('csv', { ...context(), name: v.project.material }))
      case 'dismiss':
        insight = undefined
        return refresh()
      case 'history':
        return rollback((pending?.base.doc ?? v.project).features.length)
      case 'rollback':
        return rollback(i + 1)
      case 'step-next':
        return rollback(v.project.features.length + 1)
      case 'step-back':
        return rollback(v.project.features.length - 1)
      case 'edit-source':
        if (f?.profile) edit(f.profile - 1)
        return
      case 'constraint':
      case 'remove-constraint': {
        if (!f?.sketch || pending?.mode !== 'Sketch') return
        const length = (el('rule-length') as HTMLInputElement).valueAsNumber
        const constraints = JSON.parse(
          render('constraint-draft', {
            ...context(),
            name: cmd,
            tool_id: n,
            rule_length: Number.isFinite(length) ? length : 0,
          }),
        )
        return change({ constraints, path: engine.constraintSeed(f) })
      }
      case 'equal':
        if (f?.sketch && f.shape === 0) return change({ equal: !f.equal })
        return
      case 'sketch-stage':
      case 'sketch-final':
        if (invalid) return toast(invalid, true)
        atSketch = cmd === 'sketch-stage'
        show(snapshot(), true)
        return refresh()
      case 'fasten':
      case 'mate': {
        const child = cmd === 'mate' ? n : i
        const instance = v.project.instances[child]
        if (!v.assembly || !instance || child < 1)
          return toast('Insert two instances, then select the later one.')
        if (instance.fixed || instance.suppressed)
          return toast('Unfix or unsuppress the moving instance first.')
        const doc = structuredClone(v.project)
        if (!instance.parent) Object.assign(doc.instances[child], engine.rebase(doc.instances, child, 1))
        v.hidden.delete(child)
        begin('Mate', '', child)
        try {
          stage(doc, child, true)
        } catch (e) {
          finish(false)
          throw e
        }
        return
      }
      case 'fix':
      case 'copy-instance': {
        const doc = structuredClone(v.project)
        if (!v.assembly || !doc.instances[i]) return toast('Select an instance in Assembly 1.')
        const row = doc.instances[i]
        if (cmd === 'fix') {
          if (row.parent) return toast('Detach the fastened mate before fixing this instance.')
          row.fixed = !row.fixed
          return commit(doc, i)
        }
        if (doc.instances.length >= 32) return toast('The assembly limit is 32 instances.')
        doc.instances.push(engine.rebase(doc.instances, i, 0))
        begin('Transform')
        try {
          stage(doc, doc.instances.length - 1)
        } catch (error) {
          finish(false)
          throw error
        }
        return
      }
      case 'section':
        if (!v.part) return toast('Create a solid to inspect a section.')
        begin('Section')
        section(sectionAxis, sectionAt)
        return
      case 'half':
        sectionSide = n
        section(sectionAxis, sectionAt)
        inspector()
        return
      case 'section-step':
      case 'section-stl': {
        if (pending?.mode !== 'Section' || invalid || !v.part) return
        const format = cmd === 'section-step' ? 'step' : 'stl'
        const suffix = sectionAxis === 3 ? (sectionSide ? 'positive' : 'negative') : 'section'
        download('.' + format, engine[format](v.part), v.project.name + ' ' + suffix)
        return
      }
      case 'slice':
        section(n, sectionAt)
        inspector()
        return
      case 'apply':
        return finish(true)
      case 'discard':
        return finish(false)
      case 'find':
        return search()
      case 'clear-local':
        return clearLocal()
      case 'home-part':
      case 'new':
        return openDocument(empty())
      case 'open':
        return file.click()
      case 'save':
        return saveProject(v.project)
      case 'step':
        if (v.part) download('.step', engine.step(v.part))
        return
      case 'stl':
        if (v.part) download('.stl', engine.stl(v.part))
        return
      case 'dxf':
        if (f && !f.dress && !f.datum)
          download('.dxf', engine.dxf(f.profile ? v.project.features[f.profile - 1] : f), f.name)
        return
      case 'rename':
        return rename(true)
      case 'rename-feature':
        if (f) rename(false)
        return
      case 'help':
        return shortcuts()
      case 'undo':
        return travel(active().undo, active().redo)
      case 'redo':
        return travel(active().redo, active().undo)
      case 'theme':
        appearance(themes[n])
        drawHome()
        try {
          localStorage.setItem(themeKey, themes[n])
        } catch {}
        return
      case 'left':
        main.classList.toggle('no-left')
        if (innerWidth <= 800) main.classList.add('no-right')
        return
      case 'right':
      case 'agent':
        if (pending?.mode === 'Agent' && !main.classList.contains('no-right'))
          return toast('Apply or discard the proposal first.')
        main.classList.toggle('no-right')
        if (!main.classList.contains('no-right')) {
          if (innerWidth <= 800) main.classList.add('no-left')
          if (!agent.busy()) void agent.connect()
        }
        return
      case 'stop':
        return agent.stop()
      case 'suggest': {
        const input = document.querySelector('textarea')!
        input.value = [
          'Change the selected feature to ',
          'Create a new 100 × 60 × 8 mm mounting plate with 4 mm corner radii and four 6 mm mounting holes 10 mm from the edges.',
          'Review this part’s dimensions and tell me which features control them.',
        ][n]
        input.focus()
        return
      }
      case 'origin':
        state.origin = !state.origin
        return refresh()
      case 'close-studio':
        return closeTab(false)
      case 'close-assembly':
        return closeTab(true)
      case 'studio':
        return workspace(false)
      case 'assembly':
        return workspace(true)
      case 'insert':
        if (v.assembly) begin('Insert')
        return
      case 'pick-part': {
        if (pending?.mode !== 'Insert' || v.selected >= 0) return
        const doc = structuredClone(v.project)
        doc.instances.push({ x: 0, y: 0, z: 0, angle: 0 })
        stage(doc, doc.instances.length - 1, true)
        return
      }
      case 'box-select':
      case 'lasso-select': {
        const mode = cmd === 'box-select' ? 'Box' : 'Lasso'
        return tool(mode, render('selection', { mode }))
      }
      case 'part':
        select(-2, undefined, add)
        return
      case 'feature':
        if (pending?.mode === 'Rollback') return rollback(i + 1)
        return select(i, undefined, add)
      case 'edit':
        return edit(i)
      case 'earlier':
        return reorder(-1)
      case 'later':
        return reorder(1)
      case 'suppress': {
        const doc = structuredClone(v.project)
        if (v.assembly) {
          const row = doc.instances[i]
          row.suppressed = !row.suppressed
          v.hidden.delete(i)
        } else doc.features[i].hidden = !doc.features[i].hidden
        return commit(doc, i)
      }
      case 'material':
        return commit({ ...v.project, material: finishes[n] }, v.selected)
      case 'select':
        return select(-1)
      case 'toggle-planes':
        v.showPlanes = !v.showPlanes
        return refresh()
      case 'datum':
        return createPlane()
      case 'plane-offset':
        return change({ datum: 1, edge: 0 })
      case 'plane-angle':
        return change({ datum: 2, edge: f?.edge ?? 0 })
      case 'flip-plane':
        return change({ reverse: !f?.reverse })
      case 'plane':
      case 'front':
      case 'right-view':
        v.chosenEdge = undefined
        v.plane = true
        v.selected = -1
        v.sketchRef = cmd === 'front' ? -2 : cmd === 'right-view' ? -3 : -1
        tool('Select')
        if (cmd !== 'plane') v.normal(v.sketchRef)
        return
      case 'sketch':
        if (!v.assembly) sketch(act === 'sketch' ? undefined : n)
        return
      case 'modify':
        return modifyBody(n)
      case 'keep-body':
      case 'replace-body':
        return change({ keep: cmd === 'keep-body', cut: false, intersect: false })
      case 'drop-station':
      case 'add-station':
        return change({ rail: JSON.parse(render('rail-draft', { ...context(), name: cmd, tool_id: n })) })
      case 'form':
        if (!v.assembly) extrude(false, n)
        return
      case 'extrude':
      case 'pocket':
        if (!v.assembly) extrude(cmd === 'pocket')
        return
      case 'add':
        return create(n === 6 ? { shape: n, length: 0, depth: 25 } : { shape: n })
      case 'hole':
        if (!v.part || v.assembly) return toast('First create a solid in Model.')
        return tool('Hole', 'Pick a point to drill through the part along Z')
      case 'measure':
        return tool('Measure', 'Pick two points to measure')
      case 'fillet':
        return openEdgeTool('Fillet')
      case 'chamfer':
        return openEdgeTool('Chamfer')
      case 'repick':
        return previewEdges([])
      case 'remove-edge':
        return previewEdges(finishRefs(f).filter((_, index) => index !== n))
      case 'mass':
        state.info = true
        state.document_open = true
        drawTree()
        main.classList.remove('no-left')
        stats()
        initIcons()
        el('details').querySelector<HTMLDetailsElement>('details.center')!.open = true
        el('details').scrollIntoView({ block: 'nearest' })
        return
      case 'array':
        if (f?.form || f?.shell_kind || f?.transform) return toast('This feature does not support patterns.')
        if (!f || f.sketch || f.dress || f.datum) return toast('Select a solid feature to pattern.')
        if (!pending) edit()
        state.pattern = true
        inspector()
        el('properties').scrollTop = el('properties').scrollHeight
        return
      case 'single':
        return change({ nx: 1, ny: 1, polar: false })
      case 'grid-pattern':
        return change({ nx: 2, ny: 1, polar: false })
      case 'polar':
        return change({ nx: 4, ny: 1, polar: true })
      case 'join':
        return change({ cut: false, through: false, intersect: false })
      case 'cut':
        return change({ cut: true, intersect: false })
      case 'intersect':
        return change({ cut: false, through: false, intersect: true })
      case 'blind':
        return change({ through: false })
      case 'one-side':
        return change({ symmetric: false, second: 0 })
      case 'symmetric':
        return change({ symmetric: true, second: 0, draft: 0 })
      case 'two-sides':
        return change({ symmetric: false, draft: 0, second: f?.second || f?.depth || 1 })
      case 'through':
        return change({ through: true, bevel: 0, second: 0, symmetric: false, draft: 0 })
      case 'reverse':
      case 'forward':
        return change({ reverse: cmd === 'reverse' })
      case 'duplicate': {
        const f = v.project.features[i]
        if (v.assembly || !f) return
        // Reusing the same edge is not valid. Ask for a new reference and
        // preserve the original setback when copying a fillet or chamfer.
        if (f.dress) {
          begin(f.dress === 1 ? 'Fillet' : 'Chamfer', f.name.slice(0, 58) + ' copy')
          pending!.edgeSize = f.dress === 1 ? f.radius : f.bevel
          return
        }
        const doc = structuredClone(v.project)
        doc.features.push({ ...structuredClone(f), name: f.name.slice(0, 58) + ' copy' })
        if (f.sketch)
          v.sketchRef = f.face ? doc.features.length - 1 : f.reference ? f.reference - 1 : -1 - f.support
        begin(
          f.datum ? 'Plane' : f.sketch ? 'Sketch' : f.profile ? 'Extrude' : 'Edit',
          doc.features.at(-1)!.name,
        )
        try {
          if (f.sketch && f.face) pending!.face = { owner: f.reference - 1, code: f.face }
          stage(doc, doc.features.length - 1, true)
        } catch (error) {
          finish(false)
          throw error
        }
        return
      }
      case 'delete': {
        if (v.chosenEdge || v.picks.length > 1 || v.picks.at(-1)?.face != null) return select(-1)
        if (i < 0) return
        const doc = structuredClone(v.project)
        if (v.assembly) {
          if (doc.instances.some((row) => row.parent === i + 1))
            return toast('Detach dependent mates before removing this instance.', true)
          doc.instances.splice(i, 1)
          for (const item of doc.instances) if (item.parent && item.parent > i + 1) item.parent--
        } else removeFeature(doc, i)
        return commit(doc, -1, true)
      }
      case 'normal':
        if (v.picks.at(-1)?.face != null && v.faceKey() == null && !v.assembly)
          return toast('Choose a flat face for a normal view.')
        return v.normal(
          v.faceKey() ?? (f?.datum || f?.sketch ? v.selected : v.plane || v.onSketch ? v.sketchRef : -1),
        )
      case 'home':
        return v.orient('Isometric', true)
      case 'fit':
        return v.fit()
      case 'view':
        return v.orient(views[n], true)
      case 'in':
      case 'out':
      case 'reset':
        return v.zoomBy(act === 'reset' ? 1 / v.zoom : act === 'in' ? 1.2 : 1 / 1.2)
      case 'style':
        v.style = styles[n]
        return v.request()
      case 'dims':
        v.dims = !v.dims
        drawRibbon()
        drawHome()
        return v.request()
      case 'grid':
        v.showGrid = !v.showGrid
        if (!main.hidden || homePage !== 'editor') refresh()
        return
      case 'snap':
        v.snap = !!n
        v.pitch = [1, 0.1, 0.5, 1, 5, 10][n]
        return refresh()
    }
  } catch (e) {
    toast(e, true)
  }
}
function events() {
  new ResizeObserver(revealProjectTab).observe(el('project-tabs'))
  function tabKey(event: KeyboardEvent) {
    const target = event.target
    if (!(target instanceof HTMLButtonElement) || !target.matches('[role=tab]')) return
    const choices = Array.from(
      target.closest('[role=tablist]')!.querySelectorAll<HTMLButtonElement>('[role=tab]'),
    )
    const index = choices.indexOf(target)
    const count = choices.length
    let next: number
    switch (event.key) {
      case 'ArrowLeft':
        next = (index + count - 1) % count
        break
      case 'ArrowRight':
        next = (index + 1) % count
        break
      case 'Home':
        next = 0
        break
      case 'End':
        next = count - 1
        break
      default:
        return
    }
    event.preventDefault()
    choices[next].click()
  }
  el('tools').onkeydown = el('project-tabs').onkeydown = tabKey
  // Allow a vertical mouse wheel to reach overflow commands on narrow windows.
  el('tools').onwheel = el('project-tabs').onwheel = (event) => {
    if (event.ctrlKey || event.shiftKey || event.deltaX) return
    const row = (event.target as Element).closest<HTMLElement>('.ribbon-menus, .ribbon-groups, #project-tabs')
    if (!row || row.scrollWidth <= row.clientWidth) return
    event.preventDefault()
    row.scrollLeft += event.deltaY * (event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1)
  }
  const filter = el('filter-tree') as HTMLInputElement
  filter.oninput = filterHistory

  let lastIndex = -1,
    lastTime = 0
  file.onchange = async () => {
    // The same row number in another document is a different feature.
    lastIndex = -1
    const picked = file.files?.[0]
    file.value = ''
    if (!picked) return
    try {
      if (picked.size > 1000000) throw new Error('Project exceeds the 1 MB size limit.')
      const doc = readProject(await picked.text())
      if (pending || agent.busy()) return toast('Complete the current edit before opening a project.')
      openDocument(doc)
      remember(doc, v.assembly)
    } catch (e) {
      toast(e, true)
    }
  }
  document.addEventListener('contextmenu', (e) => {
    const t = e.target as Element
    const row = t.closest<HTMLElement>('[data-index]')
    const region = t.closest<HTMLElement>('[data-region]')
    if (!row && !region && !t.closest('[data-act=part],#guides')) return
    e.preventDefault()
    // The viewport distinguishes right-click from right-drag on release.
    if (e.button === 2 && t.closest('#guides')) return
    // macOS sends a contextmenu before pointerup for Ctrl + left click.
    // Preserve that gesture for toggles and dragging copies.
    if (e.ctrlKey && e.button === 0) return
    if (row || region) return openContext(e, Number(row?.dataset.index ?? region?.dataset.region))
    if (t.closest('#guides')) return openContext(e, -1)
    openContext(e, -2, undefined, 'part')
  })
  // macOS can omit click for Ctrl + left button. Capture on the original
  // pick target so a short press toggles it and a drag stages one copy.
  document.addEventListener('pointerdown', (start) => {
    if (start.button !== 0 || !(start.ctrlKey || start.metaKey) || pending || agent.busy()) return
    const selector = '[data-act=feature],[data-act=part],[data-region]'
    const item = (start.target as Element).closest<HTMLElement>(selector)
    if (!item) return
    const index = Number(
      item.dataset.region ?? item.closest<HTMLElement>('[data-index]')?.dataset.index ?? -2,
    )
    const canCopy = !!item.closest('#tree')
    item.setPointerCapture(start.pointerId)
    let dragged = false
    item.onpointermove = (e) => {
      if (dragged || Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) <= 5) return
      dragged = true
      if (canCopy) item.classList.add('copying')
    }
    item.onpointerup = item.onpointercancel = (e) => {
      item.onpointermove = item.onpointerup = item.onpointercancel = null
      item.classList.remove('copying')
      if (e.type !== 'pointerup') return
      lastIndex = -1
      hideMenu()
      if (!dragged) return run(index === -2 ? 'part' : 'feature', index, true)
      if (canCopy && document.elementFromPoint(e.clientX, e.clientY)?.closest('#tree,#work'))
        run(v.assembly ? 'copy-instance' : 'duplicate', index)
    }
  })
  document.addEventListener('click', (e) => {
    const t = e.target as Element
    const act = t.closest<HTMLElement>('[data-act]')?.dataset.act
    if (act !== 'feature') lastIndex = -1
    if (t.closest('#menu,dialog')) return
    const btn = t.closest<HTMLElement>('[data-menu]')
    if (btn) return menu(btn, v, run, tabs)
    hideMenu()
    const category = t.closest<HTMLElement>('[data-ribbon]')?.dataset.ribbon
    if (category) {
      ribbonTab = category
      return drawRibbon(true)
    }
    const view = t.closest<HTMLElement>('[data-view]')?.dataset.view
    const field = t.closest<HTMLElement>('[data-field]')?.dataset.field
    const region = t.closest<HTMLElement>('[data-region]')?.dataset.region
    if (
      !pending &&
      (e.ctrlKey || e.metaKey) &&
      e.detail &&
      (region != null || act === 'feature' || act === 'part')
    )
      return
    if (region != null) return select(Number(region), undefined, additive(e))
    if (field && !v.waitingEdge && !agent.busy() && pending?.mode !== 'Agent') focusField(field)
    if (view) v.orient(view, true)
    const index = Number(t.closest<HTMLElement>('[data-index]')?.dataset.index ?? v.selected)
    if (act === 'dismiss-toast') {
      clearTimeout(timer)
      el('toast').hidden = true
      return
    }
    if (act === 'more') return openContext(e, index)
    if (act === 'feature' && !pending && !additive(e)) {
      const second = index === lastIndex && (e.detail === 2 || e.timeStamp - lastTime < 450)
      lastIndex = index
      lastTime = e.timeStamp
      if (second) {
        lastIndex = -1
        return run('edit', index)
      }
    } else lastIndex = -1
    const step = t.closest<HTMLElement>('#properties [data-choice]')?.dataset.choice
    if (act || step) run((act || step)!, index, additive(e))
  })
  document.addEventListener(
    'toggle',
    (e) => {
      if (e.target instanceof HTMLDetailsElement && e.target.isConnected) rememberDisclosure(e.target)
    },
    true,
  )
  el('properties').oninput = (e) => {
    const input = e.target as HTMLInputElement
    if (input.id === 'history-range') {
      try {
        rollback(input.valueAsNumber, true)
      } catch (error) {
        input.value = String(v.project.features.length)
        toast(error, true)
      }
      return
    }
    const k = input.dataset.key!
    if (!k || input.tagName !== 'INPUT') return
    const val = input.valueAsNumber
    if (!Number.isFinite(val)) return validation('Enter a valid number.')
    if (k.startsWith('rail.')) return change({}, true)
    if (k === 'percent') return section(sectionAxis, val)
    if (k === 'normalX' || k === 'normalY' || k === 'normalZ') {
      sectionNormal[k] = val
      return section(sectionAxis, sectionAt)
    }
    change(
      {
        [k]:
          ['depth', 'second', 'z'].includes(k) && current()?.profile && !current()?.form && current()?.inch
            ? engine.units(val, true)
            : val,
      },
      true,
    )
  }
  el('properties').addEventListener('focusout', (event) => {
    const t = event.target as HTMLInputElement
    if (
      !invalid &&
      t.type === 'number' &&
      !['nx', 'ny', 'sides'].includes(t.dataset.key!) &&
      Number.isInteger(t.valueAsNumber)
    )
      t.value = t.valueAsNumber.toFixed(2)
  })
  el('properties').onchange = (e) => {
    const t = e.target as HTMLSelectElement
    if (t.tagName !== 'SELECT') return
    if (pending && (t.dataset.key === 'rule-edge' || t.dataset.key === 'rule-other')) {
      if (t.dataset.key === 'rule-edge') pending.ruleEdge = Number(t.value)
      else pending.ruleOther = Number(t.value)
      return
    }
    if (t.dataset.key === 'open_face') return change({ open_face: Number(t.value) })
    if (t.dataset.key === 'parent') {
      try {
        if (invalid) {
          t.value = String(v.project.instances[v.selected].parent ?? 0)
          return toast(invalid, true)
        }
        change(engine.rebase(v.project.instances, v.selected, Number(t.value)))
      } catch (e) {
        validation((e as Error).message)
      }
      return
    }
    if (t.dataset.key === 'base') {
      const ref = Number(t.value)
      if (pending) pending.face = undefined
      change({ support: Math.max(0, -ref), reference: Math.max(0, ref), edge: 0, face: 0 })
      if (current()?.sketch) {
        v.sketchRef = ref - 1
        v.normal(v.sketchRef)
      }
      return
    }
    change(t.dataset.key === 'inch' ? { inch: t.value === 'in' } : { reference: Number(t.value) })
  }
  el('agent').onsubmit = (e) => {
    e.preventDefault()
    if (pending && pending.mode !== 'Agent') return toast('Complete the edit before asking the agent.')
    void agent.ask(
      document.querySelector('textarea')!.value,
      engine,
      v.part,
      selectedEdges(),
      faceReference(),
      (doc, index, assembly) => {
        const part = engine.build(doc.features, assembly ? doc.instances : undefined)
        if (assembly && !part && !doc.instances.every((row) => row.suppressed))
          throw new Error('A solid is required before inserting Part 1 into Assembly 1.')
        for (const [i, frame] of engine.frames) {
          if (
            i >= 0 &&
            frame.error &&
            !doc.features[i].hidden &&
            !doc.features[doc.features[i].profile - 1]?.hidden
          )
            throw new Error(doc.features[i].name + ' — ' + errors[frame.error])
        }
        if (part?.inactive.size)
          throw new Error('Feature ' + ([...part.inactive][0] + 1) + ' does not change the model.')
        if (!pending) begin('Agent')
        v.resetVisibility()
        v.assembly = assembly
        v.plane = false
        v.show(doc, part, index, true)
        v.orient('Isometric', true)
        refresh()
      },
    )
  }
  el('guides').onpointerdown = (e) => {
    if (e.button !== 0 || !(e.target as Element).closest('[data-handle]')) return
    if (!current() || pending?.mode !== 'Extrude') return
    const start = e.clientY,
      startX = e.clientX,
      axis = v.dragAxis.clone(),
      f = current()!
    const handle = el('guides')
    handle.setPointerCapture(e.pointerId)
    let moved = false
    handle.onpointermove = (ev) => {
      const travel = (ev.clientX - startX) * axis.x + (ev.clientY - start) * axis.y
      if (Math.abs(travel) < 3 && !moved) return
      moved = true
      const depth = engine.snap(f.depth + (travel * (f.symmetric ? 2 : 1)) / (v.scale * v.zoom), v.pitch)
      change({ depth }, true)
      const input = document.querySelector<HTMLInputElement>('[data-key=depth]')!
      input.value = String(Number((f.inch ? engine.units(depth, false) : depth).toFixed(5)))
    }
    handle.onpointerup = handle.onpointercancel = () => {
      handle.onpointermove = null
      handle.onpointerup = handle.onpointercancel = null
      if (!moved) change({ reverse: !f.reverse })
    }
  }
  document.addEventListener('keydown', (e) => {
    if (dialog.open) return
    if (menuKey(e)) return
    const modified = e.metaKey || e.ctrlKey
    if (homePage !== 'editor' && e.key === 'Escape') {
      e.preventDefault()
      return run('home-back')
    }
    if (homePage !== 'editor' && !modified) return
    if (e.altKey && e.code === 'KeyC') {
      e.preventDefault()
      run('find')
      return
    }
    const t = e.target as HTMLInputElement
    if (t === filter) {
      if (e.key === 'Escape') {
        filter.value = ''
        filter.dispatchEvent(new Event('input'))
        filter.blur()
      }
      return
    }
    if (t.matches('textarea')) {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault()
        t.form?.requestSubmit()
      }
      return
    }
    if (e.key === 'Escape') {
      hideMenu()
      if (v.marquee.length) return v.cancelDrag()
      if (pending) finish(false)
      else if (v.selectingArea) selectPicks(v.picks)
      else if (insight) run('dismiss')
      else if (!main.hidden) select(-1)
      return
    }
    if (t.matches('input,select')) {
      if (e.key === 'Enter') t.blur()
      return
    }
    if (v.mode === 'Sketch') {
      if (v.shape === 4 && e.key === 'Enter') {
        e.preventDefault()
        v.closeOutline()
        return
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        v.points.pop()
        if (!v.points.length) report('Click to anchor the first point')
        v.request()
        return
      }
    }
    if (e.key === 'Enter' && pending) {
      e.preventDefault()
      finish(true)
      return
    }
    const keys: Record<string, string> = modified
      ? {
          n: 'home-new',
          ',': 'home-preferences',
          s: e.shiftKey ? 'home-save-as' : 'save',
          o: 'open',
          z: e.shiftKey ? 'redo' : 'undo',
          y: 'redo',
        }
      : {
          h: 'home',
          n: 'normal',
          f: 'fit',
          s: 'sketch',
          e: 'extrude',
          v: 'select',
          p: 'help',
          m: 'measure',
          d: 'hole',
          g: 'grid',
          delete: 'delete',
          backspace: 'delete',
          '?': 'help',
          '/': 'find',
          '+': 'in',
          '=': 'in',
          '-': 'out',
        }
    const cmd = keys[e.key.toLowerCase()]
    if (cmd) {
      e.preventDefault()
      if (!e.repeat) run(cmd)
    }
  })
  for (const handle of document.querySelectorAll<HTMLElement>('.resize')) {
    const side = handle.dataset.side!,
      sign = side === 'left' ? 1 : -1
    const resize = (diff: number) =>
      document.documentElement.style.setProperty(
        '--' + side,
        Math.max(
          side === 'left' ? 195 : 235,
          Math.min(345, innerWidth * 0.27, handle.parentElement!.offsetWidth + diff * sign),
        ) + 'px',
      )
    handle.onpointerdown = (e) => handle.setPointerCapture(e.pointerId)
    handle.onpointermove = (e) => {
      if (handle.hasPointerCapture(e.pointerId)) resize(e.movementX)
    }
    handle.onkeydown = (e) => {
      if (['ArrowLeft', 'ArrowRight'].includes(e.key)) resize(e.key === 'ArrowRight' ? 10 : -10)
    }
  }
  window.addEventListener('resize', hideMenu)
  const responsive = () => {
    if (innerWidth <= 980) main.classList.add('no-right')
    main.classList.toggle('no-left', innerWidth <= 800)
  }
  responsive()
  for (const w of [980, 800]) matchMedia('(max-width:' + w + 'px)').onchange = responsive
}
async function init() {
  await boot()
  main = document.querySelector('main')!
  dialog = el('dialog') as HTMLDialogElement
  file = el('open') as HTMLInputElement
  let doc = empty()
  let previous: string | null = null
  try {
    const theme = localStorage.getItem(themeKey)
    const oldTheme =
      theme === null
        ? (localStorage.getItem('bloodcraft:theme') ?? localStorage.getItem('bloodcad:theme'))
        : null
    appearance(theme ?? oldTheme ?? 'Dark')
    const saved = localStorage.getItem(key)
    lastSave = saved
    if (saved === null) previous = previousSave()
    const raw = saved ?? previous
    if (raw) {
      const restored = restoreProjects(raw)
      projects = restored.projects
      damagedSave = restored.damaged
      if (damagedSave)
        toast('Some saved tabs could not be restored. The original autosave will be kept separately.', true)
      activeProject = restored.current
      doc = active().doc
      savedHere = saved !== null
    }
    if (oldTheme) localStorage.setItem(themeKey, oldTheme)
  } catch {
    previous = null
    damagedSave = lastSave !== null
    toast('Could not restore local settings or project. Check your browser storage.', true)
  }
  media.onchange = () => appearance(document.documentElement.dataset.pref ?? 'System')
  const wasm = await fetch(kernelURL).then((r) => r.arrayBuffer())
  engine = await startEngine(wasm)
  previews = samplePreviews(wasm)
  v = new Viewport(engine, {
    select,
    create,
    report,
    context: openContext,
    area: (picks, add) => {
      if (!pending) selectPicks(updatePicks(v.picks, picks, add))
    },
  })
  events()
  let part
  try {
    if (!projects.length) projects = [session(doc)]
    v.assembly = active().assembly
    part = engine.build(doc.features, v.assembly ? doc.instances : undefined)
  } catch (e) {
    previous = null
    savedHere = false
    damagedSave = lastSave !== null
    doc = empty()
    projects[activeProject] = session(doc)
    v.assembly = false
    part = engine.build(doc.features)
    toast(e, true)
  }
  // Only migrate a project after it has passed parsing and Blood feature replay.
  if (previous) {
    try {
      if (localStorage.getItem(key) === null && previousSave() === previous) {
        localStorage.setItem(key, previous)
        lastSave = previous
        savedHere = true
        localStorage.setItem(importedKey, '1')
      }
    } catch {
      toast('Could not copy your previous autosave. Use File → Save project.', true)
    }
  }
  folds = active().folds
  cameras = active().cameras
  v.showPlanes = active().visiblePlanes
  v.show(doc, part, -1, true)
  if (import.meta.hot) {
    // A background rebuild of either Blood module reloads the whole page.
    // Carry the camera through that single reload, scoped to this tab.
    const cameraKey = 'bloodform:dev-camera'
    try {
      const saved = sessionStorage.getItem(cameraKey)
      sessionStorage.removeItem(cameraKey)
      if (saved) {
        const { view, angle, elevation, zoom, target, extent } = JSON.parse(saved)
        if (
          typeof view === 'string' &&
          [angle, elevation, zoom, target.x, target.y, target.z, extent.x, extent.y].every(Number.isFinite) &&
          zoom >= 0.08 &&
          zoom <= 40 &&
          extent.x > 0 &&
          extent.y > 0
        )
          v.restore({ view, angle, elevation, zoom, target, extent, normal: undefined })
      }
    } catch {
      // Storage may be disabled. Keep the normal fitted view in that case.
    }
    import.meta.hot.on('vite:beforeFullReload', () => {
      if (pending || v.assembly || v.normalFrame || main.hidden) return
      try {
        sessionStorage.setItem(cameraKey, JSON.stringify(v.pose()))
      } catch {
        // A full or disabled session store must not interrupt the reload.
      }
    })
  }
  agent.activateChat(active())
  void agent.connect()
  refresh()
  v.resize()
  v.render()
  el('loading').hidden = true
}
init().catch((e) => {
  el('loading').textContent = 'Unable to start BloodForm. ' + e.message
  console.error(e)
})

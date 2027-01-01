import './style.css'
import './workbench.css'
import './ribbon.css'
import './project-tabs.css'
import {
  session,
  archiveSource,
  withArchived,
  serializeProjects,
  restoreProjects,
  type Snapshot,
  type TabLink,
  type ProjectSession,
} from './project-session'
import { captureTab, changeLink, checkSavedLinks, planLinks, refreshTabs, sourceTab } from './component-links'
import './browser.css'
import './home.css'
import { forgetDocument, keepPrevious, recent, recovery, remember } from './home-files'
import { readModelFile } from './model-files'
import { samplePreviews, sampleProject } from './home-previews'
import * as agent from './agent'
import { actionReplay } from './replay'
import kernelURL from './bloodform.wasm?url'
import { errors, startEngine, type Engine, type ModelEdge, type FaceRef, type Frame } from './engine'
import {
  empty,
  componentPart,
  type ComponentPart,
  readProject,
  feature,
  shapes,
  finishes,
  removeFeature,
  removeInstance,
  finishRefs,
  swapFeatures,
  type EdgeRef,
  type OpeningFace,
  type Project,
  type Feature,
} from './project'
import { drawingPlotDialog } from './drawing-plot'
import { camLab } from './cam-lab'
import { camDialog, lastCamOperation } from './cam-dialog'
import { jobTree, type WorkIntent } from './cam-workspace'
import { activateSetup, saveSetup } from './workplan'
import { stepSummary } from './step-summary'
let reviewWasm: ArrayBuffer
let workIntent: WorkIntent = {}
import { drawingDimensions, drawingSheetEditor } from './drawing-sheets'
import { configurationEditor } from './configurations'
import { Viewport } from './viewport'
import { bindDimension, dragDimension } from './dimension-handle'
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
let featureClipboard: { tab: WeakRef<ProjectSession>; features: Feature[]; ids: number[] } | undefined
let projects: ProjectSession[] = []
let activeProject = 0
const active = () => projects[activeProject]
// Keep the bytes that passed the Blood reader, scoped to the import tab.
// The project, history, local recovery and component snapshots stay portable.
const exchangeFiles = new WeakMap<ProjectSession, File>()
let reopenExchange: (source: File) => void
const snapshot = (): Snapshot => ({
  doc: v.project,
  index: v.selected,
  assembly: v.assembly,
  links: active()?.links,
})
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
function persist(refreshLinks = false) {
  try {
    Object.assign(active(), snapshot())
    if (refreshLinks) {
      try {
        const issue = refreshTabs(render, engine, projects, activeProject)
        if (issue) toast(issue, true)
      } catch (error) {
        toast(error, true)
      }
    }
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
type ProfileOperation = { cut: boolean; form: number }
type EdgeMode = 'Fillet' | 'Chamfer' | 'Offset Edge'
type Mode =
  | 'Rollback'
  | 'Plane'
  | 'Sketch'
  | 'PickProfile'
  | 'Extrude'
  | 'Corner radii'
  | 'Edit'
  | 'Insert'
  | 'Mate'
  | 'Transform'
  | 'Agent'
  | 'Section'
  | 'Exploded view'
  | EdgeMode
let pending:
  | {
      base: Snapshot
      mode: Mode
      name: string
      exploded?: {
        pose: ReturnType<Viewport['pose']>
        previousPose: Viewport['previousPose']
        picks: Pick[]
        part: Viewport['part']
        values?: Record<string, string>
      }
      playback?: 'play' | 'pause' | 'advance'
      playbackTimer?: number
      edgeDraft?: Feature
      filletContinuity?: number
      edgeIndex?: number
      offsetOnPick?: boolean
      offsetDrag?: { x?: number; value: number; pointer?: number }
      openingSlot?: number
      openingOptions?: OpeningFace[]
      sourceFrame?: Frame
      face?: FaceRef
      operation?: ProfileOperation
      ruleEdge?: number
      ruleOther?: number
    }
  | undefined
let invalid = ''
let viewportX: number | undefined
let touchInput = false
let atSketch = false
const sectionNormal = { normalX: 1, normalY: 1, normalZ: 0 }
let sectionSide = 0
let sectionAxis = 0,
  sectionAt = 50
// Only transport the source tree and local row IDs. The workbench owns
// eligibility, quantity rollups, material reporting and all labels.
const sourceRows = (rows?: Project['instances']) =>
  rows?.map(({ component, suppressed }) => ({ component, suppressed }))
function componentLabel({ name, material, components, instances }: ComponentPart): object {
  return { name, material, components: components?.map(componentLabel), instances: sourceRows(instances) }
}
const occurrenceRows = (doc: Project) =>
  doc.instances.map((row, i) => ({
    ...feature({
      name: (doc.components?.[(row.component ?? 0) - 1]?.name ?? 'Part 1') + ' <' + (i + 1) + '>',
      shape: 9,
      hidden: !!row.suppressed,
    }),
    component: row.component ?? 0,
    appearance: row.appearance,
    fixed: !!row.fixed,
    parent: row.parent ?? 0,
    mate: row.mate ?? 0,
    driver: row.driver ?? 0,
    link_source: row.link_source ?? 0,
    link_target: row.link_target ?? 0,
    branch: row.branch ?? 0,
    mirror_axis: row.mirror_axis ?? 0,
    mirror_heading: row.mirror_heading ?? 0,
  }))
const rows = () =>
  v.assembly
    ? occurrenceRows(v.project)
    : pending?.mode === 'Rollback'
      ? pending.base.doc.features
      : v.project.features
function faceReference(key = v.faceKey()) {
  return key == null ? undefined : v.frames.get(key)?.face
}
function linkState(link?: TabLink) {
  return {
    linked_tab: sourceTab(projects, link),
    saved_link: !!link?.persistent,
    missing_link: !!link?.persistent && !link.persistent.tab,
    stale_link: !!link?.paused,
  }
}
function showLinkIssues() {
  const links = active().links
  if (!links?.some((link) => link.persistent)) return
  const issue = render('saved-link-status', {
    components: links.map((link) => ({
      name: link.saved.name,
      material: link.saved.material,
      ...linkState(link),
    })),
  })
  if (issue !== 'ok') toast(issue, true)
}
function context() {
  const key = v.faceKey()
  const frame = key == null ? undefined : v.frames.get(key)
  const face = pending?.face ?? frame?.face
  return {
    ...state,
    clipboard_count: featureClipboard?.ids.length,
    playback: pending?.playback,
    document_name: v.project.name,
    patch_grids: v.patchGrids,
    components: v.project.components?.map((component, index) => ({
      ...componentLabel(component),
      ...linkState(active().links?.find((link) => link.slot === index + 1)),
    })),
    open_parts: projects.flatMap(({ doc }, tab) =>
      tab === activeProject
        ? []
        : [
            {
              tab,
              name: doc.name,
              material: doc.material,
              empty: !doc.features.length,
              nested: !!(doc.instances.length || doc.components?.length),
              instances: sourceRows(doc.instances),
            },
          ],
    ),
    assembly: v.assembly,
    plane: v.plane,
    sketch_ref: v.sketchRef,
    face_owner: face?.owner ?? -1,
    face_code: face?.code ?? 0,
    face_normal: frame?.normal,
    pocket_sketch: !!pending?.operation?.cut,
    rule_edge: pending?.ruleEdge,
    rule_other: pending?.ruleOther,
    show_planes: v.showPlanes,
    query: (el('filter-tree') as HTMLInputElement).value.trim(),
    issues: v.assembly ? [] : v.project.features.map((_, index) => v.frames.get(index)?.error ?? 0),
    rows: rows(),
    region_keys: v.regionKeys(current()?.profile),
    limit: pending?.mode === 'Rollback' ? v.project.features.length : -1,
    center: v.center,
    part_hidden: v.partHidden,
    final_view: !atSketch,
    concealed: rows().flatMap((_, i) => (v.concealed(i) ? [i] : [])),
    selected: v.selected,
    picks: v.picks.map((p) => p.id),
    face_selected: v.picks.at(-1)?.face != null,
    edge_selected: !!v.chosenEdge,
    edge_source: v.chosenEdge && v.chosenEdge.owner + 1,
    edge_code: v.chosenEdge?.code,
    edge_count: v.picks.filter((p) => p.edge).length,
    offset_drag: !!pending?.offsetDrag,
    preview: !!pending,
    warnings: v.assembly ? [] : Array.from(v.part?.inactive ?? []),
    name: pending?.name ?? v.project.name,
    mode: pending?.mode ?? v.mode,
    tool_id: pending?.mode === 'PickProfile' ? pending.operation!.form : v.mode === 'Sketch' ? v.shape : -1,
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
    v.dimension = undefined
    panel.innerHTML = ''
    return
  }
  const item = v.assembly ? v.project.instances[v.selected] : current()
  const values: Record<string, string> = {
    ...pending?.exploded?.values,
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
  const editor = {
    ...context(),
    draft_continuity: pending?.filletContinuity ?? pending?.edgeDraft?.fillet_continuity,
    opening_options: pending?.openingOptions,
    opening_slot: pending?.openingSlot,
    values,
    ready: !!pending && v.selected >= pending.base.doc.features.length,
    bindings: current()?.parameters ? engine.parameterValues(v.project.features) : [],
  }
  panel.innerHTML = render('properties', editor)
  v.dimension = bindDimension(panel, editor, pending?.sourceFrame)
  panel.scrollTop = top
  initIcons()
  validation(invalid)
}
function validation(msg = '') {
  if (
    !msg &&
    (pending?.mode === 'Plane' ||
      pending?.mode === 'Sketch' ||
      (pending?.mode === 'Edit' &&
        (current()?.transform ||
          current()?.sketch_op ||
          current()?.shell_kind === 26 ||
          current()?.shell_kind === 38 ||
          current()?.shell_kind === 25 ||
          current()?.shell_kind === 15 ||
          current()?.shell_kind === 16)) ||
      ((pending?.mode === 'Edit' || pending?.mode === 'Extrude') && current()?.pattern_guide)) &&
    v.selected >= 0
  ) {
    msg = errors[v.frames.get(v.selected)?.error ?? 0] ?? ''
  }
  if (!msg && pending?.mode === 'Extrude' && current()?.cut && v.part?.inactive.has(v.selected))
    msg = 'The cut misses the part. Check the profile, depth and direction.'
  invalid = msg
  if (v.dimension) {
    v.dimension.invalid = !!msg
    v.request()
  }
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
  const measured = pending?.exploded?.part ?? v.part
  const measures = measured?.analytic ?? measured
  const metric = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 })
  const expanded = el('details').querySelector<HTMLDetailsElement>('details.center')?.open
  const density = { Aluminum: 2.7, Steel: 7.85, Brass: 8.5, Graphite: 1.8 }[v.project.material]
  el('details').innerHTML = render('stats', {
    ...(v.assembly && v.project.components?.length ? context() : {}),
    info: state.info,
    name: v.project.material,
    assembly: v.assembly,
    values: {
      density: measured?.weighed ? metric(measured.weighed.density) : String(density),
      mixed: String(!!measured?.weighed?.mixed),
      analytic: String(!!measured?.analytic),
      shells: String(measured?.topology.shells ?? 0),
      voids: String(measured?.topology.voids ?? 0),
      mass: metric(measured?.weighed?.mass ?? engine.mass(measures?.volume ?? 0, density)),
      center: (measured?.weighed?.center ?? measures?.centroid)?.map(metric).join(' / ') ?? '—',
      volume: metric((measures?.volume ?? 0) / 1000),
      area: metric((measures?.area ?? 0) / 100),
    },
  })
  if (expanded) el('details').querySelector<HTMLDetailsElement>('details.center')!.open = true
}
let homePage = 'editor'
let previews: ReturnType<typeof samplePreviews>
let replay: ReturnType<typeof actionReplay>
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

type Workspace = 'studio' | 'assembly' | 'manufacturing'
const tabs = { studio_open: true, assembly_open: true, manufacturing_open: false, manufacturing: false }
function updateWorkspaceVisibility() {
  const closed = !tabs.studio_open && !tabs.assembly_open && !tabs.manufacturing_open
  main.hidden = closed || homePage !== 'editor'
  el('landing').hidden = !closed || homePage !== 'editor'
  if (closed) el('landing').innerHTML = render('landing', { name: v.project.name })
  drawRibbon()
  el('find').hidden = closed || homePage !== 'editor'
  el('status').hidden = closed
  document.querySelector<HTMLButtonElement>('footer .agent-toggle')!.disabled = closed
}
function closeTab(name: Workspace) {
  const view = { ...tabs, name, assembly: v.assembly }
  const next = render('workspace-next', view) as Workspace | 'stay' | 'closed'
  if (next !== 'stay' && pending) {
    if (
      (pending.edgeIndex !== undefined && v.selected < 0) ||
      pending.exploded ||
      pending.mode === 'Section' ||
      pending.mode === 'Rollback'
    )
      finish(false)
    else {
      dialog.innerHTML = render('close-workspace', view)
      el('keep-editing').onclick = () => dialog.close()
      el('discard-close').onclick = () => {
        dialog.close()
        finish(false)
        closeTab(name)
      }
      dialog.showModal()
      return
    }
  }
  tabs[`${name}_open`] = false
  if (next !== 'stay' && next !== 'closed') return workspace(next, false)
  if (name === 'manufacturing') tabs.manufacturing = false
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
  const jobs = el('job-tree')
  jobs.hidden = !tabs.manufacturing || !!pending || v.assembly
  if (!jobs.hidden && !v.camPick) {
    jobTree(engine, v.project)
    jobs.onclick = (event) => {
      const action = (event.target as Element).closest<HTMLElement>('[data-work]')?.dataset.work
      if (!action) return
      const [cmd, num] = action.split(':')
      const index = Number(num)
      if (cmd === 'remove') {
        const p = v.project
        if (p.manufacturing?.id && p.otherSetups?.some((s) => s.parent?.id === p.manufacturing?.id))
          return toast('Remove dependent stock continuations first.', true)
        const [manufacturing, ...rest] = p.otherSetups ?? []
        commit({ ...p, manufacturing, otherSetups: rest.length ? rest : undefined }, v.selected)
        return
      }
      if (cmd === 'setup' && index > 0) {
        commit(activateSetup(v.project, index), v.selected)
        return
      }
      if (cmd === 'continue' && (!v.project.manufacturing?.id || !v.project.manufacturing.stations?.length))
        return toast('Save a checked setup first.', true)
      workIntent =
        cmd === 'new' || cmd === 'continue' ? { mode: cmd } : cmd === 'op' ? { selected: index } : {}
      run('cam-manager')
    }
  }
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
    cam_last: lastCamOperation(v.project),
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
  if (v.assembly) {
    tabs.assembly_open = true
    tabs.manufacturing = false
  } else if (tabs.manufacturing) tabs.manufacturing_open = true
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
  const axisPick = pending?.mode === 'Plane' && [2, 15, 16].includes(current()?.datum ?? 0)
  v.waitingEdge = pending?.edgeIndex !== undefined || axisPick
  v.pickingProfile = pending?.mode === 'PickProfile'
  v.pickingAxis = axisPick
  const refs = v.finishEdges ? finishRefs(current()) : []
  v.referenceEdges = v.finishEdges?.filter((edge) => refs.some((ref) => matchesEdge(ref, edge))) ?? []
  v.setSketchMode(pending?.mode === 'Sketch', pending?.face)
  document.querySelector('footer [data-act=grid]')!.classList.toggle('on', v.showGrid)
  document.querySelector('footer [data-menu=snap]')!.classList.toggle('on', v.snap)
  el('snap-label').textContent = v.snap ? 'Snap ' + v.pitch + ' mm' : 'Snap off'
  v.inspecting = !!insight || pending?.mode === 'Rollback' || !!pending?.exploded
  v.editing =
    !!pending &&
    !pending.exploded &&
    pending.mode !== 'Section' &&
    pending.mode !== 'Rollback' &&
    pending.mode !== 'Agent'
  stats()
  inspector()
  agent.chat(v.project, v.selected, pending?.mode === 'Agent', v.assembly)
  initIcons()
  drawHome()
  v.request()
}
function buildProject(doc: Project, assembly = false, kernel = engine) {
  const part = kernel.build(
    doc.features,
    assembly ? doc.instances : undefined,
    doc.components,
    doc.material,
    doc.name,
  )
  if (!assembly && !part && doc.components?.length) {
    const issue = render('component-guard', { rows: occurrenceRows(doc) })
    if (issue !== 'ok') throw new Error(issue)
  }
  const features = kernel.resolveParameters(doc.features)
  if (
    doc.components?.length ||
    doc.configurations?.length ||
    doc.assembly_configurations?.length ||
    doc.drawing_sheets?.length ||
    features.some((f) => f.operand || f.opening_faces || f.corner_radii)
  )
    checkFileSize(JSON.stringify({ ...doc, features, start_in_assembly: true }))
  doc.features = features
  return part
}
function proposalPart(doc: Project, assembly: boolean, kernel: Engine) {
  // A combined edit may hide the root part in every placement. Assembly
  // rebuilds skip unused sources, so validate that history independently.
  if (assembly && doc.features.length && !doc.instances.some((row) => !row.component && !row.suppressed))
    proposalPart(doc, false, kernel)
  const part = buildProject(doc, assembly, kernel)
  if (assembly && !part && !doc.instances.every((row) => row.suppressed))
    throw new Error('A solid is required before inserting Part 1 into Assembly 1.')
  for (const [i, frame] of kernel.frames) {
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
  return part
}
function show(s: Snapshot, fit = false) {
  // Always validate the entire result, even when displaying an earlier sketch.
  const result = buildProject(s.doc, s.assembly)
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
function createReference(id: number, region = 'reference-draft') {
  const draft = JSON.parse(render(region, { ...context(), tool_id: id }))
  if (!draft.name) return toast(draft.error || 'Choose a construction tool in Part Studio.')
  const doc = structuredClone(v.project)
  doc.features.push(feature(draft))
  begin('Plane', draft.name)
  try {
    stage(doc, doc.features.length - 1)
  } catch (error) {
    correctDraft(doc, error)
  }
}
function createPlane() {
  const doc = structuredClone(v.project)
  const f = current()
  const edge = v.chosenEdge
  const ref = f && !f.cut && !f.dress && !f.hidden ? v.selected + 1 : 0
  const name = 'Plane ' + (doc.features.filter((row) => row.datum === 1 || row.datum === 2).length + 1)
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
function openEdgeTool(mode: EdgeMode, draft?: Feature) {
  if (v.assembly || !v.part) return toast('Create a solid in Model first.')
  if (!v.part.edges.length) return toast('No eligible sharp edges or rims on this part.', true)
  const edges = selectedEdges()
  const count = v.project.features.filter((f) => f.dress === (mode === 'Fillet' ? 1 : 2)).length
  begin(mode, draft?.name ?? mode + ' ' + (count + 1))
  pending!.edgeDraft = draft
  if (edges.length) previewEdges(edges)
  else if (draft?.fillet_continuity) inspector()
}

function offsetDrag(enabled: boolean) {
  if (pending?.mode !== 'Offset Edge') return
  const panel = el('properties')
  const field = panel.querySelector<HTMLInputElement>('input[data-key=thickness]')
  if (enabled && field?.readOnly) return toast('Distance is linked. Open Parameters from search to edit it.')
  pending.offsetDrag =
    enabled && field
      ? {
          x: viewportX,
          value: Number.isFinite(field.valueAsNumber) ? field.valueAsNumber : current()!.thickness,
        }
      : undefined
  panel.querySelector('[data-act=offset-drag]')?.setAttribute('aria-pressed', String(!!pending.offsetDrag))
}

function moveOffset(x: number, startX?: number) {
  const drag = pending?.offsetDrag
  if (!drag) return false
  const field = el('properties').querySelector<HTMLInputElement>('input[data-key=thickness]')
  if (!field || field.readOnly) return false
  const travel = (x - (startX ?? (drag.x ??= x))) / (v.scale * v.zoom)
  // Returning to the pointer origin restores the exact, possibly off-grid value.
  const thickness = travel === 0 ? drag.value : engine.snap(drag.value + travel, v.snap ? v.pitch : 0.01)
  if (field.valueAsNumber !== thickness) {
    field.value = String(thickness)
    change({ thickness }, true)
  }
  return true
}

// Rebuild from the transaction snapshot, never from the previous cut.
// This preserves a single history row, including when the first edge changes.
function previewEdges(refs: EdgeRef[]) {
  if (pending?.edgeIndex === undefined) return
  const index = pending.edgeIndex
  const round = pending.mode === 'Fillet'
  const offset = pending.mode === 'Offset Edge'
  const key = offset ? 'thickness' : round ? 'radius' : 'bevel'
  const field = el('properties').querySelector<HTMLInputElement>('input[data-key="' + key + '"]')
  const doc = structuredClone(pending.base.doc)
  const existing = doc.features[index]
  const draft =
    current() ??
    pending.edgeDraft ??
    feature({ name: pending.name, dress: round ? 1 : 2, [key]: round ? 2 : 1 })
  // Keep the edited controls even when removing the last reference.
  const f = { ...draft }
  if (pending.filletContinuity !== undefined) f.fillet_continuity = pending.filletContinuity
  if (field && Number.isFinite(field.valueAsNumber)) f[key] = field.valueAsNumber
  if (!offset) {
    const extra = round ? 'end_radius' : 'second_bevel'
    const second = el('properties').querySelector<HTMLInputElement>('input[data-key="' + extra + '"]')
    if (second && Number.isFinite(second.valueAsNumber)) f[extra] = second.valueAsNumber
  }
  pending.edgeDraft = f
  if (!refs.length) {
    pending.offsetDrag = undefined
    if (existing) existing.hidden = true
    stage(doc, -1)
    return
  }
  const [first, ...rest] = refs
  f.reference = first.reference
  f.edge = first.edge
  f.extra_edges = rest.length ? rest : undefined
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
  if (offset) {
    if (pending.offsetOnPick && !touchInput) offsetDrag(true)
    pending.offsetOnPick = false
  } else if (!field) focusField(key)
}
function toggleFinishEdge(edge: ModelEdge) {
  const refs = finishRefs(current())
  const pos = refs.findIndex((ref) => matchesEdge(ref, edge))
  if (pos >= 0) refs.splice(pos, 1)
  else refs.push({ reference: edge.owner + 1, edge: edge.code })
  previewEdges(refs)
}
function select(i: number, edge?: ModelEdge, add = false, face?: number) {
  if (v.camPick) return v.camPick(i)
  if (pending?.mode === 'PickProfile') {
    const source = v.project.features[i]
    if (!source?.sketch || source.hidden || v.frames.get(i)?.error) return
    v.selected = i
    const { cut, form } = pending.operation!
    return extrude(cut, form)
  }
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
    if (pending?.offsetDrag) return offsetDrag(false)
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
      render('edge', { tool_id: edge.code, edge_source: edge.owner + 1, rows: rows() }) +
      ' · ' +
      Number(length.toFixed(4)) +
      ' mm · ' +
      Number(engine.units(length, false).toFixed(6)) +
      ' in'
  } else if (current()?.datum && !current()?.hidden)
    hint = errors[v.frames.get(v.selected)?.error ?? 0] || render('reference-hint', context())
  tool('Select', hint)
}
function record(previous: Snapshot) {
  const { undo, redo } = active()
  undo.push(previous)
  if (undo.length > 80) undo.shift()
  redo.length = 0
  persist(true)
}
function commit(doc: Project, index: number, fit = false, assembly = v.assembly, links = active().links) {
  const previous = snapshot()
  if (links?.length && links !== previous.links)
    planLinks(render, projects, activeProject, { doc, index, assembly, links })
  if (
    doc.features.length !== v.project.features.length ||
    doc.instances.length !== v.project.instances.length
  )
    v.resetVisibility()
  show({ doc, index, assembly }, fit)
  active().links = links
  record(previous)
  tool('Select')
}
function travel(from: Snapshot[], to: Snapshot[]) {
  const target = from.at(-1)
  if (!target) return
  const prev = snapshot()
  if (target.links?.length) planLinks(render, projects, activeProject, target)
  v.resetVisibility()
  show(target, true)
  active().links = target.links
  from.pop()
  to.push(prev)
  tool('Select')
  persist(true)
}
function begin(mode: Mode, name = '', index = -1, operation?: ProfileOperation) {
  el('toast').hidden = true
  // The live mesh loses sharp edges as soon as they are rounded. Pick and
  // highlight against their original Blood references throughout the edit.
  const editingEdges = mode === 'Fillet' || mode === 'Chamfer' || mode === 'Offset Edge'
  if (editingEdges) {
    const sources = index < 0 ? v.part : engine.build(v.project.features.slice(0, index))
    v.finishEdges = sources?.edges.filter((e) => index < 0 || e.owner < index) ?? []
  }
  // A dome consumes its planar support. Retrieve that original frame once
  // on reopen, just as we retain sharp edges throughout a finish preview.
  let sourceFrame: Frame | undefined
  if (mode === 'Edit') {
    const row = v.project.features[index]
    const key = v.faceKey()
    if (index < 0 && key != null) sourceFrame = v.frames.get(key)
    else if (row?.face && v.frames.get(index)?.error) {
      const source = engine.build(v.project.features.slice(0, index))
      if (source)
        sourceFrame = Array.from(source.frames.values()).find(
          ({ face }) => face?.owner === row.reference - 1 && face.code === row.face,
        )
    }
  }
  pending = {
    base: pending?.mode === 'PickProfile' ? pending.base : snapshot(),
    mode,
    name,
    sourceFrame,
    operation,
    openingOptions:
      (mode === 'Edit' || mode === 'Plane') && v.project.features[index]?.opening_faces
        ? openingOptions(engine.build(v.project.features.slice(0, index)))
        : undefined,
    exploded:
      mode === 'Exploded view'
        ? { pose: v.pose(), previousPose: v.previousPose, picks: v.picks, part: v.part }
        : undefined,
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
  if (pending.exploded || pending.mode === 'Section' || pending.mode === 'Rollback') accept = false
  if (accept && (invalid || (v.selected < 0 && pending.mode !== 'Agent'))) return
  clearTimeout(pending.playbackTimer)
  const { base, mode, operation } = pending
  const sketchReady =
    accept &&
    mode === 'Sketch' &&
    !v.project.features.some(
      (row) => !row.hidden && (row.profile === v.selected + 1 || row.profiles?.includes(v.selected + 1)),
    )
  if (atSketch) {
    atSketch = false
    if (accept) show(snapshot(), true)
  }
  if (mode === 'Agent') agent.decide(accept)

  if (accept) {
    // Keep a fresh profile selected even when Sketch was started from another ribbon tab.
    if (sketchReady) ribbonTab = ''
    else if (mode === 'Sketch') v.selected = -1
    if (JSON.stringify(v.project) !== JSON.stringify(base.doc)) record(base)
  } else if (pending.exploded) {
    const { part, pose, previousPose, picks } = pending.exploded
    v.show(base.doc, part, base.index, false)
    v.restore(pose)
    v.previousPose = previousPose
    v.setPicks(picks)
  } else show(base, true)
  v.chosenEdge = undefined
  pending = undefined
  v.finishEdges = undefined
  invalid = ''
  if (accept && (mode === 'Extrude' || mode === 'Insert')) v.fit()
  tool('Select', sketchReady ? render('selection', context()) : '')
  if (sketchReady && operation) return extrude(operation.cut, operation.form)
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
    const linked = withArchived(projects).some((tab) =>
      tab.links?.some((link) => link.persistent?.tab === active()),
    )
    dialog.innerHTML = render('close-project', { name: v.project.name, values: { linked: String(linked) } })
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
  if (change.select === projects.length && projects.some((tab) => tab.links?.some((link) => link.persistent)))
    planLinks(render, [...projects, next], activeProject)
  const part = buildProject(next.doc, next.assembly)
  if (homePage !== 'editor') navigateHome('home-back')
  const previous = active()
  Object.assign(previous, snapshot(), {
    pose: v.pose(),
    previousPose: v.previousPose,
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
  if (change.close) {
    archiveSource(previous)
    projects.splice(activeProject, 1)
  }
  activeProject = projects.indexOf(next)
  agent.activateChat(next)
  folds = next.folds
  cameras = next.cameras
  ribbonTab = ''
  insight = undefined
  tabs.studio_open = tabs.assembly_open = true
  tabs.manufacturing = tabs.manufacturing_open = false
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
  // Restoring a tab should not add the outgoing camera to its view history.
  v.previousPose = next.previousPose
  tool('Select')
  persist()
  showLinkIssues()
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
  openCopy(doc, assembly)
}

// A detached component or tool owns its edits, even if the source tab
// still contains a byte-for-byte identical document.
function openCopy(doc: Project, assembly = doc.start_in_assembly ?? false) {
  changeProject('open-project', 0, false, session(doc, assembly))
}

function change(data: Partial<Feature>, live = false) {
  if (!pending || v.selected < 0) return
  const doc = structuredClone(v.project)
  const item = v.assembly ? doc.instances[v.selected] : doc.features[v.selected]
  const radii: number[] = []
  // Re-evaluate every field whose displayed draft differs from its last valid value.
  for (const field of el('properties').querySelectorAll<HTMLInputElement>('input[data-key]')) {
    const k = field.dataset.key!
    if (k.startsWith('corner_radii.')) {
      if (Object.hasOwn(data, 'corner_radii')) continue
      if (!Number.isFinite(field.valueAsNumber)) return validation('Enter a valid radius.')
      radii.push(field.valueAsNumber)
      continue
    }
    if (
      field.readOnly ||
      Object.hasOwn(data, k) ||
      (!k.startsWith('rail.') && field.value === field.defaultValue)
    )
      continue
    if (k === 'lettering' || k.startsWith('equation_')) {
      Object.assign(item, { [k]: field.value })
      continue
    }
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
  if (radii.length) doc.features[v.selected].corner_radii = radii
  if (pending.filletContinuity !== undefined)
    doc.features[v.selected].fillet_continuity = pending.filletContinuity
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
    // Keep selector changes available while the other settings are corrected.
    if (
      !live &&
      !v.assembly &&
      (pending.mode === 'Fillet' ||
        (pending.mode === 'Plane' && doc.features[v.selected]?.datum >= 3) ||
        doc.features[v.selected]?.shell_kind === 15 ||
        doc.features[v.selected]?.shell_kind === 16 ||
        [30, 33, 34, 35, 36, 37, 38, 45, 47, 49, 51].includes(doc.features[v.selected]?.shell_kind) ||
        doc.features[v.selected]?.opening_faces ||
        doc.features[v.selected]?.shell_kind === 24 ||
        doc.features[v.selected]?.shell_kind === 42 ||
        doc.features[v.selected]?.shell_kind === 27 ||
        doc.features[v.selected]?.shell_kind === 29 ||
        doc.features[v.selected]?.shell_kind === 26 ||
        doc.features[v.selected]?.shell_kind === 25 ||
        doc.features[v.selected]?.sketch_op ||
        doc.features[v.selected]?.pattern_guide)
    ) {
      v.project = doc
      inspector()
    }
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
function sketch(shape?: number, operation?: ProfileOperation) {
  if (!pending || pending.mode === 'PickProfile') {
    const picking = pending?.mode === 'PickProfile'
    operation ??= pending?.operation
    const key = picking ? v.sketchRef : v.faceKey()
    if (v.picks.at(-1)?.face != null && !key)
      return toast('Choose a flat face or a reference plane for this sketch.', true)
    const face = faceReference(key)
    v.sketchRef = key ?? (current()?.datum ? v.selected : v.plane ? v.sketchRef : -1)
    if (v.frames.get(v.sketchRef)?.error)
      return toast('Repair or restore the selected plane before sketching.', true)
    begin('Sketch', 'Sketch ' + (v.project.features.filter((f) => f.sketch).length + 1), -1, operation)
    pending!.face = face
  }
  if (shape === undefined) {
    v.plane = !pending?.face
    v.normal(v.sketchRef)
    tool('Select', operation?.cut ? 'Pocket · Draw and accept a sketch' : 'Sketch · Choose a drawing tool')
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
function extrude(cut: boolean, form = 0, extent?: string) {
  const f = current()
  if (cut && v.picks.at(-1)?.face != null) return sketch(undefined, { cut, form })
  if (!f?.sketch || f.hidden || v.frames.get(v.selected)?.error) {
    // Keep the drawing support while the inspector waits for a profile.
    v.sketchRef = v.faceKey() ?? (f?.datum ? v.selected : v.plane ? v.sketchRef : -1)
    return begin('PickProfile', '', -1, { cut, form })
  }
  const doc = structuredClone(v.project)
  if (extent) {
    const region = extent === 'curve-sweep' ? 'guide-draft' : 'extent-draft'
    const draft = JSON.parse(render(region, { ...context(), name: extent }))
    if (draft.error) return toast(draft.error)
    doc.features.push(feature(draft))
  } else if (form) {
    const draft = feature(JSON.parse(render('form-draft', { ...context(), tool_id: form })))
    if (draft.form === 1 || draft.form === 6)
      draft.axis_x = engine.turnAxis(engine.resolveSketches(doc.features)[v.selected])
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
    correctDraft(doc, e)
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
// The core removes selected faces during preview. Keep the planar supports
// from the unmodified stock available throughout this inspector session.
function openingOptions(part: Viewport['part']): OpeningFace[] {
  if (!part) return []
  return [...part.frames.values()].flatMap(({ face }) =>
    face ? [{ reference: face.owner + 1, face: face.code }] : [],
  )
}
function comparePartsDialog() {
  dialog.innerHTML = render('compare-parts', context())
  el('cancel').onclick = () => dialog.close()
  const form = dialog.querySelector('form')
  if (form) {
    const output = el('compare-report')
    const select = form.querySelector('select')!
    form.oninput = () => output.replaceChildren()
    form.onsubmit = (event) => {
      event.preventDefault()
      try {
        const [kind, key] = select.value.split(':')
        const current = v.project.features
        const reference = kind === 'tab' ? projects[Number(key)].doc.features : current.slice(0, Number(key))
        const comparison = engine.compareParts(reference, current)
        output.innerHTML = render('compare-report', { comparison })
      } catch (error) {
        output.innerHTML = render('alert', { name: (error as Error).message })
      }
    }
  }
  dialog.showModal()
  dialog.scrollTop = 0
}
function modifyBody(id: number) {
  const opening_picks =
    id === 25 || id === 52 || id === 54 || id === 59
      ? v.picks.flatMap((pick) => {
          if (pick.face == null) return []
          const key = v.faceKey(pick.face)
          const target = key == null ? undefined : faceReference(key)
          return [{ reference: target ? target.owner + 1 : 0, face: target?.code ?? 0 }]
        })
      : undefined
  const draft = JSON.parse(render('body-draft', { ...context(), tool_id: id, opening_picks }))
  if (draft.edge_tool) {
    const { edge_tool, ...params } = draft
    return openEdgeTool(edge_tool, params.name ? feature(params) : undefined)
  }
  if (!draft.name) return toast(draft.error || 'Select the block to round first.')
  if (draft.dress) {
    begin('Fillet', draft.name)
    pending!.edgeDraft = feature(draft)
    previewEdges([{ reference: draft.reference, edge: draft.edge }])
    return
  }
  const doc = structuredClone(v.project)
  const { tool_tab, ...params } = draft
  if (tool_tab !== undefined) params.operand = componentPart(projects[tool_tab].doc)
  doc.features.push(feature(params))
  begin(draft.datum ? 'Plane' : 'Edit', draft.name)
  if (draft.opening_faces) pending!.openingOptions = openingOptions(v.part)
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
  if (f.sketch && f.profiles?.length) return sketchRegions(i)
  if (f.sketch_op) return begin('Edit', f.name, i)
  if (f.sketch) v.sketchRef = f.face ? i : f.reference ? f.reference - 1 : -1 - f.support
  if (f.dress) return begin(f.dress === 1 ? 'Fillet' : 'Chamfer', f.name, i)
  if (f.shell_kind === 51) return begin('Offset Edge', f.name, i)
  begin(f.sketch ? 'Sketch' : f.profile ? 'Extrude' : 'Edit', f.name, i)
  if (f.sketch && f.face) pending!.face = { owner: f.reference - 1, code: f.face }
  if (f.sketch) v.normal(v.sketchRef)
  if (f.profile && v.view === 'Top') v.orient('Isometric', true)
}
function sketchRegions(index = -1) {
  const project = v.project
  dialog.innerHTML = render('sketch-regions', { ...context(), tool_id: index })
  const form = dialog.querySelector('form')!
  const error = form.querySelector<HTMLElement>('[role=alert]')!
  el('cancel').onclick = () => dialog.close()
  form.onsubmit = (event) => {
    event.preventDefault()
    try {
      if (v.project !== project) throw new Error('The active project changed. Choose the sketches again.')
      const profiles = Array.from(form.querySelectorAll('select'), (s) => Number(s.value)).filter(Boolean)
      if (profiles.length < 2 || profiles.length > 16) throw new Error('Include 2 to 16 sketches.')
      const name = (el('region-name') as HTMLInputElement).value.trim()
      if (!name) throw new Error('Give this sketch a name.')
      const doc = structuredClone(project)
      const at = index < 0 ? doc.features.length : index
      doc.features[at] = feature({ ...doc.features[at], name, sketch: true, profiles })
      commit(readProject(JSON.stringify(doc)), at)
      dialog.close()
    } catch (reason) {
      error.textContent = (reason as Error).message
    }
  }
  dialog.showModal()
  dialog.scrollTop = 0
}
function insertAirfoil() {
  const project = v.project
  dialog.innerHTML = render('airfoil', context())
  initIcons()
  const form = dialog.querySelector('form')!
  const file = el('foil-file') as HTMLInputElement
  const text = el('foil-text') as HTMLTextAreaElement
  const name = el('foil-name') as HTMLInputElement
  const error = form.querySelector<HTMLElement>('[role=alert]')!
  const submit = form.querySelector<HTMLButtonElement>('.primary')!
  el('cancel').onclick = () => dialog.close()
  file.onchange = async () => {
    const selected = file.files?.[0]
    if (!selected) return
    text.value = ''
    error.replaceChildren()
    submit.disabled = true
    try {
      if (selected.size > 262144) throw new Error('Choose a coordinate file up to 256 KiB.')
      const contents = await selected.text()
      if (selected === file.files?.[0]) text.value = contents
    } catch (reason) {
      error.textContent = (reason as Error).message
    } finally {
      if (selected === file.files?.[0]) submit.disabled = false
    }
  }
  form.onsubmit = (event) => {
    event.preventDefault()
    if (submit.disabled) return
    try {
      if (v.project !== project) throw new Error('The active project changed. Choose a plane again.')
      const values: Record<string, number> = {}
      for (const entry of form.querySelectorAll<HTMLSelectElement | HTMLInputElement>('[data-key]')) {
        const number = entry instanceof HTMLInputElement ? entry.valueAsNumber : Number(entry.value)
        if (!Number.isFinite(number)) throw new Error('Fill in each numeric value.')
        values[entry.dataset.key!] = number
      }
      const draft = engine.airfoil({
        ...values,
        chord: values.chord,
        flip: Boolean(values.flip),
        name: name.value.trim(),
        text: text.value,
      })
      const doc = structuredClone(project)
      doc.features.push(feature(draft))
      commit(readProject(JSON.stringify(doc)), doc.features.length - 1, true)
      dialog.close()
    } catch (reason) {
      error.textContent = (reason as Error).message
    }
  }
  dialog.showModal()
  dialog.scrollTop = 0
}
function exportBodyDialog() {
  if (v.assembly || pending || !v.part) return
  const project = v.project
  dialog.innerHTML = render('body-export', {
    rows: project.features,
    body_measures: engine.bodyReport(project.features),
    selected: v.selected,
  })
  el('cancel').onclick = () => dialog.close()
  const form = dialog.querySelector('form')!
  const alert = form.querySelector<HTMLElement>('[role=alert]')!
  form.oninput = () => alert.replaceChildren()
  form.onsubmit = (event) => {
    event.preventDefault()
    try {
      if (project !== v.project) throw new Error('The active part changed. Select the body again.')
      const id = Number(form.querySelector<HTMLSelectElement>('[data-key=body]')!.value)
      const format = form.querySelector<HTMLSelectElement>('[data-key=format]')!.value
      const bytes = engine.exportBody(project, id, format)
      download('.' + format, bytes, project.name + ' - Body ' + id)
      dialog.close()
    } catch (error) {
      alert.textContent = (error as Error).message
    }
  }
  dialog.showModal()
  dialog.scrollTop = 0
}
function bodyRepeatDialog(command: 'body-linear' | 'body-mirror') {
  if (v.assembly || pending || !v.part) return
  const project = v.project
  const context = {
    rows: project.features,
    body_measures: engine.bodyReport(project.features),
    selected: v.selected,
  }
  dialog.innerHTML = render(command, context)
  el('cancel').onclick = () => dialog.close()
  const form = dialog.querySelector('form')!
  const alert = form.querySelector<HTMLElement>('[role=alert]')
  form.oninput = () => alert?.replaceChildren()
  form.onsubmit = (event) => {
    event.preventDefault()
    if (!alert) return dialog.close()
    try {
      if (project !== v.project) throw new Error('The active part changed. Select a source again.')
      const values: Record<string, string> = {}
      for (const input of form.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-key]'))
        values[input.dataset.key!] = input.value
      const plan: { error: string; rows: Partial<Feature>[] } = JSON.parse(
        render(command + '-change', { ...context, values }),
      )
      if (plan.error) throw new Error(plan.error)
      const doc = structuredClone(project)
      for (const row of plan.rows) doc.features.push(feature(row))
      const next = readProject(JSON.stringify(doc))
      buildProject(next)
      commit(next, next.features.length - 1, true)
      dialog.close()
    } catch (error) {
      alert.textContent = (error as Error).message
    }
  }
  dialog.showModal()
  dialog.scrollTop = 0
}
function bodyTargetsDialog() {
  if (v.assembly || pending) return
  const project = v.project
  const context = { rows: project.features, body_measures: engine.bodyReport(project.features) }
  const draw = (selected: number) => {
    dialog.innerHTML = render('body-targets', { ...context, selected })
    el('cancel').onclick = () => dialog.close()
    const form = dialog.querySelector('form')!
    const source = form.querySelector<HTMLSelectElement>('select[data-key=source]')!
    const alert = form.querySelector<HTMLElement>('[role=alert]')!
    source.onchange = () => draw(Number(source.value))
    form.oninput = () => alert.replaceChildren()
    form.onsubmit = (event) => {
      event.preventDefault()
      try {
        if (project !== v.project) throw new Error('The active part changed. Select a source again.')
        const values: Record<string, string> = {}
        for (const input of form.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-key]'))
          values[input.dataset.key!] = input.value
        const edit: {
          error: string
          index: number
          body_id: number | null
          target_body: number | null
          append: Partial<Feature> | null
        } = JSON.parse(render('body-target-change', { ...context, selected: Number(source.value), values }))
        if (edit.error) throw new Error(edit.error)
        const doc = structuredClone(project)
        if (edit.append) doc.features.push(feature(edit.append))
        const row = doc.features[edit.index]
        row.body_id = edit.body_id ?? undefined
        row.target_body = edit.target_body ?? undefined
        const next = readProject(JSON.stringify(doc))
        buildProject(next)
        commit(next, edit.index, true)
        dialog.close()
      } catch (error) {
        alert.textContent = (error as Error).message
      }
    }
  }
  draw(v.selected)
  dialog.showModal()
  dialog.scrollTop = 0
}
function editHistory(command: string) {
  const project = v.project
  const paste = command === 'paste-features' ? featureClipboard : undefined
  if (v.assembly || pending || (command === 'paste-features' && !paste)) return
  dialog.innerHTML = render('history-edit', {
    ...context(),
    name: command,
    names: paste?.ids.map((id) => paste.features[id - 1].name),
  })
  el('cancel').onclick = () => dialog.close()
  const form = dialog.querySelector('form')!
  const alert = form.querySelector<HTMLElement>('[role=alert]')!
  form.oninput = () => alert.replaceChildren()
  form.onsubmit = (event) => {
    event.preventDefault()
    try {
      if (project !== v.project) throw new Error('The active part changed. Select the steps again.')
      const ids =
        paste?.ids ??
        Array.from(form.querySelectorAll<HTMLSelectElement>('select[data-key=step]'))
          .filter((row) => row.value !== '')
          .map((row) => Number(row.value))
      if (!ids.length) throw new Error('Include at least one step.')
      if (command === 'copy-features') {
        featureClipboard = { tab: new WeakRef(active()), features: structuredClone(project.features), ids }
        dialog.close()
        toast(ids.length === 1 ? 'Copied one feature.' : 'Copied ' + ids.length + ' features.')
        return
      }
      const read = (key: string) =>
        form.querySelector<HTMLInputElement | HTMLSelectElement>('[data-key=' + key + ']')!.value
      const offset = (key: string) => {
        const value = read(key)
        if (!value.trim() || !Number.isFinite(Number(value)))
          throw new Error('Enter a number for each offset.')
        return Number(value)
      }
      const next = engine.timeline(project, ids, {
        folder: read('folder').trim(),
        after: paste ? 0 : Number(read('after')),
        clipboard: paste && { features: paste.features, sameTab: active() === paste.tab.deref() },
        offset: paste ? { x: offset('x'), y: offset('y'), z: offset('z') } : undefined,
      })
      // Validate the complete transaction before changing the viewport or undo stack.
      const doc = readProject(JSON.stringify(next.doc))
      buildProject(doc)
      if (!paste) v.resetVisibility()
      commit(doc, next.index)
      dialog.close()
    } catch (error) {
      alert.textContent = (error as Error).message
    }
  }
  dialog.showModal()
  dialog.scrollTop = 0
}

function reorder(delta: number) {
  const doc = structuredClone(v.project),
    arr = doc.features
  const i = v.selected,
    j = i + delta
  if (!arr[i] || !arr[j]) return
  swapFeatures(arr, i, j, doc.configurations, doc.drawing_sheets)
  v.resetVisibility()
  commit(doc, j)
}
function workspace(name: Workspace, chosen = true) {
  ribbonTab = ''
  const assembly = name === 'assembly'
  if (!main.hidden && v.assembly === assembly) {
    // Model and Manufacturing share the same part and camera.
    if (tabs.manufacturing === (name === 'manufacturing')) return drawRibbon()
    tabs.manufacturing = name === 'manufacturing'
    return tool('Select')
  }
  insight = undefined
  searchTree().value = ''
  show({ doc: v.project, assembly, index: -1 }, true)
  tabs.manufacturing = name === 'manufacturing'
  v.orient('Isometric', true)
  // For a single saved project remember explicit workspace choices. Closing
  // a panel can reveal the other workspace without changing that choice.
  if (projects.length > 1 || (chosen && savedHere)) persist()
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
function checkFileSize(data: string) {
  if (new Blob([data]).size > 1_000_000) throw new Error('This document exceeds the 1 MB project limit.')
}
function saveProject(doc: Project) {
  const saved = { ...doc, start_in_assembly: v.assembly || undefined }
  let text = JSON.stringify(saved, null, 2)
  if (new Blob([text]).size > 1_000_000) text = JSON.stringify(saved)
  try {
    checkFileSize(text)
  } catch (error) {
    return toast(error, true)
  }
  download('.bloodform', text, doc.name)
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
  dialog.innerHTML = render('search', { ...context(), invalid: !!invalid })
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
// Keep each imported history in the document. Reusing a component references
// its existing slot. Refreshing a slot updates all its occurrences at once.
function embedTab(doc: Project, tab: number, slot = (doc.components?.length ?? 0) + 1) {
  const source = captureTab(engine, projects[tab])
  const library = (doc.components ??= [])
  library[slot - 1] = source
  return slot
}
function placeComponent(doc: Project, component: number) {
  doc.instances.push({ x: 0, y: 0, z: 0, angle: 0, ...(component ? { component } : {}) })
  // The combined library and its expanded placements must fit in a saved project.
  if (component) {
    const text = JSON.stringify(doc)
    checkFileSize(text)
    readProject(text)
  }
  stage(doc, doc.instances.length - 1, true)
}
function drawingEditor() {
  dialog.innerHTML = render('drawing-form', {
    assembly: v.assembly,
    rows: v.assembly ? [] : v.project.features,
  })
  const options = drawingDimensions(dialog.querySelector('form')!)
  el('cancel').onclick = () => dialog.close()
  dialog.querySelector('form')!.onsubmit = (event) => {
    event.preventDefault()
    try {
      const scale = dialog.querySelector<HTMLInputElement>('[data-key=scale]')!.valueAsNumber
      const enabled = (key: string) =>
        dialog.querySelector<HTMLSelectElement>('[data-key=' + key + ']')!.value === 'yes'
      const axis = dialog.querySelector<HTMLSelectElement>('[data-key=section_axis]')?.value
      const { dimensions, annotation, detail, views, hole_table } = options()
      const data = engine.drawingDxf(
        v.project.features,
        scale,
        enabled('hidden'),
        dimensions,
        v.assembly ? v.project.instances : undefined,
        v.assembly ? v.project.components : undefined,
        axis && axis !== 'none'
          ? {
              axis: Number(axis),
              percent: dialog.querySelector<HTMLInputElement>('[data-key=section_percent]')!.valueAsNumber,
            }
          : undefined,
        undefined,
        annotation,
        detail,
        views,
        hole_table,
      )
      download('.dxf', data, v.project.name + ' drawing')
      dialog.close()
    } catch (error) {
      dialog.querySelector('[role=alert]')!.innerHTML = render('alert', { name: (error as Error).message })
    }
  }
  dialog.showModal()
}
function linkedComponent(action: string, index: number) {
  const slot = v.project.instances[index]?.component
  if (!slot) return
  const link = active().links?.find((l) => l.slot === slot)
  if (!link) return
  if (action === 'unlink-component')
    return commit(v.project, index, false, true, changeLink(active().links, slot))
  const tab = sourceTab(projects, link)
  if (action === 'open-linked' && tab < 0 && link.persistent?.tab) {
    const source = link.persistent.tab
    checkSavedLinks(render, projects, source)
    return changeProject('open-project', 0, false, source)
  }
  if (tab < 0) return toast('The linked tab closed. The last valid copy is still available.', true)
  if (action === 'open-linked') return changeProject('project-tab', tab)
  if (active().redo.length)
    return toast('Resolve pending redo history before refreshing this component.', true)
  const doc = structuredClone(v.project)
  embedTab(doc, tab, slot)
  commit(
    doc,
    index,
    true,
    true,
    changeLink(active().links, slot, projects[tab], doc.components![slot - 1], !!link.persistent),
  )
}
function componentEditor(action: string) {
  const index = v.selected
  dialog.innerHTML = render('component-editor', { ...context(), name: action })
  el('cancel').onclick = () => dialog.close()
  const form = dialog.querySelector('form')
  if (form)
    form.onsubmit = (event) => {
      event.preventDefault()
      try {
        const value = form.querySelector('select')!.value
        const doc = structuredClone(v.project)
        const row = doc.instances[index]
        const slot = action === 'replace-component' ? undefined : row.component
        const tab = Number(value.slice(1))
        const id = value.startsWith('t') ? embedTab(doc, tab, slot) : Number(value)
        if (id) row.component = id
        else delete row.component
        const links =
          action === 'link-component' || action === 'relink-component'
            ? changeLink(
                active().links,
                id,
                projects[tab],
                doc.components![id - 1],
                form.querySelector<HTMLSelectElement>('[data-key=duration]')!.value === 'saved',
              )
            : active().links
        commit(doc, index, true, true, links)
        dialog.close()
      } catch (error) {
        const note = form.querySelector('[role=alert]')!
        note.innerHTML = render('alert', { name: (error as Error).message })
      }
    }
  dialog.showModal()
}
function accessibilityDialog() {
  dialog.innerHTML = render('access-analysis', context())
  el('cancel').onclick = () => dialog.close()
  const form = dialog.querySelector('form')!
  const report = el('access-report')
  const alert = form.querySelector<HTMLElement>('[role=alert]')!
  const approach = form.querySelector<HTMLSelectElement>('[data-key=approach]')!
  const vector = el('access-vector')
  const clear = () => {
    vector.hidden = approach.value !== 'custom'
    report.replaceChildren()
    alert.replaceChildren()
  }
  const analyze = () => {
    clear()
    try {
      const value = (key: string) =>
        form.querySelector<HTMLInputElement>('[data-key=access-' + key + ']')!.valueAsNumber
      const input =
        approach.value === 'custom'
          ? { direction: { x: value('X'), y: value('Y'), z: value('Z') } }
          : JSON.parse(approach.value)
      const access_info = engine.accessibility(v.project.features, {
        ...input,
        reverse: form.querySelector<HTMLSelectElement>('[data-key=sense]')!.value === 'reverse',
      })
      report.innerHTML = render('access-summary', { rows: rows(), access_info })
    } catch (error) {
      alert.innerHTML = render('alert', { name: (error as Error).message })
    }
  }
  form.oninput = clear
  form.onsubmit = (event) => {
    event.preventDefault()
    analyze()
  }
  analyze()
  dialog.showModal()
  dialog.scrollTop = 0
}
function draftDialog() {
  dialog.innerHTML = render('draft-analysis', context())
  el('cancel').onclick = () => dialog.close()
  const form = dialog.querySelector('form')!
  const report = el('draft-report')
  const alert = form.querySelector<HTMLElement>('[role=alert]')!
  const clear = () => {
    report.replaceChildren()
    alert.replaceChildren()
  }
  const analyze = () => {
    clear()
    try {
      const pull = form.querySelector<HTMLSelectElement>('[data-key=pull]')!
      const draft_info = engine.draftAnalysis(v.project.features, {
        ...JSON.parse(pull.value),
        reverse: form.querySelector<HTMLSelectElement>('[data-key=sense]')!.value === 'reverse',
        tolerance: form.querySelector<HTMLInputElement>('[data-key=tolerance]')!.valueAsNumber,
      })
      report.innerHTML = render('draft-summary', { draft_info })
    } catch (error) {
      alert.innerHTML = render('alert', { name: (error as Error).message })
    }
  }
  form.oninput = clear
  form.onsubmit = (event) => {
    event.preventDefault()
    analyze()
  }
  analyze()
  dialog.showModal()
  dialog.scrollTop = 0
}
function asBuiltDialog() {
  const project = v.project
  const state = context()
  dialog.innerHTML = render('as-built-joint', state)
  el('cancel').onclick = () => dialog.close()
  const form = dialog.querySelector('form')
  if (form) {
    const moving = form.querySelector<HTMLSelectElement>('[data-key=index]')!
    const alert = form.querySelector<HTMLElement>('[role=alert]')!
    form.oninput = (event) => {
      alert.replaceChildren()
      if (event.target === moving)
        el('joint-anchor').innerHTML = render('joint-anchor', { ...state, tool_id: Number(moving.value) })
    }
    form.onsubmit = (event) => {
      event.preventDefault()
      try {
        if (v.project !== project) throw new Error('The assembly changed. Choose instances again.')
        const values: Record<string, number> = {}
        for (const entry of form.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-key]')) {
          const n = entry instanceof HTMLInputElement ? entry.valueAsNumber : Number(entry.value)
          if (!Number.isFinite(n)) throw new Error('Enter a valid number.')
          values[entry.dataset.key!] = n
        }
        const instances = engine.asBuilt(project.instances, {
          ...values,
          index: values.index,
          anchor: values.anchor,
          mate: values.mate,
        })
        commit({ ...project, instances }, values.index)
        dialog.close()
      } catch (error) {
        alert.innerHTML = render('alert', { name: (error as Error).message })
      }
    }
  }
  dialog.showModal()
  dialog.scrollTop = 0
}
function rigidGroupDialog(command: string) {
  const project = v.project
  const state = { ...context(), name: command }
  dialog.innerHTML = render('rigid-dialog', state)
  el('cancel').onclick = () => dialog.close()
  const form = dialog.querySelector('form')
  if (form) {
    const anchor = form.querySelector<HTMLSelectElement>('[data-key=anchor]')!
    const list = el('rigid-members')
    const alert = form.querySelector<HTMLElement>('[role=alert]')!
    form.onchange = (event) => {
      alert.replaceChildren()
      if (event.target === anchor)
        list.innerHTML = render('rigid-members', { ...state, tool_id: Number(anchor.value) })
    }
    form.onsubmit = (event) => {
      event.preventDefault()
      try {
        if (v.project !== project) throw new Error('The assembly changed. Choose members again.')
        const members = Array.from(list.querySelectorAll('select'))
          .filter((entry) => entry.value !== '')
          .map((entry) => Number(entry.value))
        const index = Number(anchor.value)
        const instances = engine.rigidGroup(
          project.instances,
          index,
          members,
          command === 'release-rigid-group',
        )
        commit({ ...project, instances }, index)
        dialog.close()
      } catch (error) {
        alert.innerHTML = render('alert', { name: (error as Error).message })
      }
    }
  }
  dialog.showModal()
  dialog.scrollTop = 0
}
function reachPointDialog() {
  dialog.innerHTML = render('reach-point', context())
  el('cancel').onclick = () => dialog.close()
  const form = dialog.querySelector('form')
  if (form) {
    const output = el('reach-report')
    const fail = (error: unknown) => {
      output.innerHTML = render('alert', { name: (error as Error).message })
    }
    form.oninput = () => output.replaceChildren()
    form.onsubmit = (event) => {
      event.preventDefault()
      try {
        const project = v.project
        const index = Number(form.querySelector('select')!.value)
        const read = (key: string) => (form.elements.namedItem(key) as HTMLInputElement).valueAsNumber
        const reach = engine.reachPoint(
          project.instances,
          index,
          { x: read('LocalX'), y: read('LocalY'), z: read('LocalZ') },
          { x: read('WorldX'), y: read('WorldY'), z: read('WorldZ') },
        )
        output.innerHTML = render('reach-summary', { reach })
        if (reach.changes.length) {
          el('apply-reach').onclick = () => {
            try {
              if (project !== v.project) throw new Error('The assembly changed. Solve the position again.')
              const doc = structuredClone(project)
              for (const edit of reach.changes) doc.instances[edit.index][edit.key] = edit.value
              commit(doc, index)
              dialog.close()
            } catch (error) {
              fail(error)
            }
          }
        }
      } catch (error) {
        fail(error)
      }
    }
  }
  dialog.showModal()
  dialog.scrollTop = 0
}
function occurrenceDialog(command: 'occurrence-appearance' | 'inspect-occurrence') {
  const project = v.project
  const ctx = context()
  dialog.innerHTML = render(command, ctx)
  el('cancel').onclick = () => dialog.close()
  const form = dialog.querySelector('form')!
  const instance = form.querySelector<HTMLSelectElement>('[data-key=occurrence]')!
  const output = el('occurrence-details')
  const alert = form.querySelector<HTMLElement>('[role=alert]')!
  const update = (save: boolean) => {
    try {
      if (project !== v.project) throw new Error('The assembly changed. Reopen the command.')
      const selected = Number(instance.value)
      if (!project.instances[selected] || project.instances[selected].suppressed)
        throw new Error('Choose an active instance.')
      if (save && command === 'occurrence-appearance') {
        const value = form.querySelector<HTMLSelectElement>('[data-key=appearance]')!.value
        const doc = structuredClone(project)
        const row = doc.instances[selected]
        if (value === 'source') delete row.appearance
        else row.appearance = value as Project['material']
        if (row.appearance !== project.instances[selected].appearance)
          commit(readProject(JSON.stringify(doc)), selected)
        dialog.close()
        return
      }
      alert.replaceChildren()
      output.replaceChildren()
      output.innerHTML = render('occurrence-details', {
        ...ctx,
        selected,
        name: project.material,
        occurrence:
          command === 'inspect-occurrence' ? engine.inspectOccurrence(project, selected) : undefined,
      })
    } catch (error) {
      alert.textContent = (error as Error).message
    }
  }
  instance.onchange = () => update(false)
  form.onsubmit = (event) => {
    event.preventDefault()
    update(true)
  }
  update(false)
  dialog.showModal()
}
function jointDynamicsDialog() {
  dialog.innerHTML = render('joint-dynamics', context())
  el('cancel').onclick = () => dialog.close()
  const form = dialog.querySelector('form')
  if (form) {
    const project = v.project
    const select = form.querySelector('select')!
    const output = el('dynamic-report')
    const selected = () => select.value.split(':').map(Number)
    form.oninput = () => output.replaceChildren()
    const run = (study: boolean) => {
      try {
        if (project !== v.project) throw new Error('The assembly changed. Reopen Joint dynamics.')
        const [driver, axis] = selected()
        const settings: Record<string, number> = {}
        for (const input of form.querySelectorAll<HTMLInputElement>('input[data-setting]')) {
          if (!input.reportValidity()) return
          if (input.value !== '') settings[input.name] = input.valueAsNumber
        }
        const read = (key: string) => (form.elements.namedItem(key) as HTMLInputElement).valueAsNumber
        const { csv, ...response } = engine.jointDynamics(project, driver, axis, {
          settings,
          study,
          ...(study
            ? {
                force: read('force'),
                speed: read('speed'),
                duration: read('duration'),
                gravity: form.querySelector<HTMLSelectElement>('[data-key="gravity"]')!.value === '1',
              }
            : {}),
        })
        if (study) {
          output.innerHTML = render('dynamics-summary', { response })
          el('dynamic-download').onclick = () => download('-joint-dynamics.csv', csv)
          output.scrollIntoView({ block: 'nearest' })
        } else {
          const doc = structuredClone(project)
          if (response.dynamics.length) doc.instances[driver].dynamics = response.dynamics
          else delete doc.instances[driver].dynamics
          commit(doc, driver)
          dialog.close()
        }
      } catch (error) {
        output.innerHTML = render('alert', { name: (error as Error).message })
        output.scrollIntoView({ block: 'nearest' })
      }
    }
    const fields = () => {
      const [driver, axis] = selected()
      el('dynamic-fields').innerHTML = render('dynamics-fields', {
        tool_id: axis,
        dynamics: project.instances[driver].dynamics,
      })
      el('save-dynamics').onclick = () => run(false)
    }
    select.onchange = fields
    fields()
    form.onsubmit = (event) => {
      event.preventDefault()
      run(true)
    }
  }
  dialog.showModal()
  dialog.scrollTop = 0
}
function jointLimitsDialog() {
  dialog.innerHTML = render('joint-limits', context())
  el('cancel').onclick = () => dialog.close()
  const form = dialog.querySelector('form')
  if (form) {
    const output = el('limits-report')
    const fail = (error: unknown) => {
      output.innerHTML = render('alert', { name: (error as Error).message })
    }
    form.oninput = () => output.replaceChildren()
    form.onsubmit = (event) => {
      event.preventDefault()
      try {
        const [driver, axis] = form.querySelector('select')!.value.split(':').map(Number)
        const samples = form.querySelector('input')!.valueAsNumber
        const project = v.project
        const limits = engine.jointLimits(project, driver, axis, samples)
        output.innerHTML = render('limits-summary', { limits })
        if (limits.applicable) {
          el('apply-limits').onclick = () => {
            try {
              if (v.project !== project) throw new Error('The assembly changed. Find limits again.')
              const doc = structuredClone(project)
              doc.instances[driver][limits.low_key] = limits.lower.clear
              doc.instances[driver][limits.high_key] = limits.upper.clear
              commit(doc, driver)
              dialog.close()
            } catch (error) {
              fail(error)
            }
          }
        }
      } catch (error) {
        fail(error)
      }
    }
  }
  dialog.showModal()
  dialog.scrollTop = 0
}
function jointSweepDialog() {
  dialog.innerHTML = render('joint-sweep', context())
  el('cancel').onclick = () => dialog.close()
  const form = dialog.querySelector('form')
  if (form) {
    const output = el('sweep-report')
    form.oninput = () => output.replaceChildren()
    form.onsubmit = (event) => {
      event.preventDefault()
      try {
        const [driver, axis] = form.querySelector('select')!.value.split(':').map(Number)
        const samples = form.querySelector('input')!.valueAsNumber
        const { csv, ...sweep } = engine.jointSweep(v.project, driver, axis, samples)
        output.innerHTML = render('joint-summary', { sweep })
        el('sweep-download').onclick = () => download('-joint-sweep.csv', csv)
      } catch (error) {
        output.innerHTML = render('alert', { name: (error as Error).message })
      }
    }
  }
  dialog.showModal()
  dialog.scrollTop = 0
}
function plateJointEditor(command: string) {
  dialog.innerHTML = render('plate-form', { ...context(), name: command })
  el('cancel').onclick = () => dialog.close()
  const form = dialog.querySelector('form')
  if (form) {
    const feedback = el('joint-fit')
    const apply = form.querySelector<HTMLButtonElement>('.primary')!
    const update = (accept: boolean) => {
      try {
        const values: Record<string, number> = {}
        const others: number[] = []
        for (const entry of form.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-key]')) {
          if (entry.hasAttribute('data-optional') && entry.value === '' && entry.validity.valid) continue
          const value = entry instanceof HTMLInputElement ? entry.valueAsNumber : Number(entry.value)
          if (!Number.isFinite(value)) throw new Error('Enter a valid number.')
          const key = entry.dataset.key!
          if (key === 'other') {
            if (value !== -1) others.push(value)
          } else values[key] = value
        }
        const plan = engine.plateJoints(
          v.project,
          {
            ...values,
            first: values.first,
            others,
            fingers: command === 'finger-joint',
            inverted: !!values.inverted,
            roots: values.roots !== 0,
            short_side: !!values.short_side,
          },
          active().links?.map((l) => l.slot),
        )
        if (accept) {
          const doc = structuredClone(v.project)
          for (const { component, tools } of plan.edits) {
            const rows = component ? doc.components![component - 1].features : doc.features
            rows.push(...tools.map(feature))
          }
          const raw = JSON.stringify(doc)
          checkFileSize(raw)
          const updated = readProject(raw)
          buildProject(updated)
          commit(updated, values.first)
          dialog.close()
          return
        }
        feedback.innerHTML = render('plate-summary', { tool_id: plan.tabs })
        apply.disabled = false
      } catch (error) {
        feedback.innerHTML = render('alert', { name: (error as Error).message })
        apply.disabled = true
      }
    }
    form.oninput = () => update(false)
    form.onsubmit = (event) => {
      event.preventDefault()
      update(true)
    }
    update(false)
  }
  dialog.showModal()
  dialog.scrollTop = 0
}
function autoConstrainEditor(f: Feature, command: string) {
  dialog.innerHTML = render('auto-constrain', { name: command })
  el('cancel').onclick = () => dialog.close()
  const form = dialog.querySelector('form')!
  const feedback = el('auto-result')
  const apply = form.querySelector<HTMLButtonElement>('.primary')!
  const complete = command === 'auto-finish'
  const update = (accept: boolean) => {
    try {
      const values: Record<string, number> = {}
      for (const entry of form.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-key]')) {
        const n = entry instanceof HTMLInputElement ? entry.valueAsNumber : Number(entry.value)
        if (!Number.isFinite(n)) throw new Error('Enter a valid number.')
        values[entry.dataset.key!] = n
      }
      const { path, ...proposal } = engine.autoConstrain(v.project.features, v.selected, values)
      const { additions } = proposal
      if (accept) {
        dialog.close()
        if (additions.length) {
          if (!pending) edit()
          change({ path, constraints: [...(f.constraints ?? []), ...additions] })
        }
        if (complete && !invalid) finish(true)
        return
      }
      feedback.innerHTML = render('auto-result', { auto_result: proposal })
      apply.disabled = !complete && !additions.length
    } catch (error) {
      feedback.innerHTML = render('alert', { name: (error as Error).message })
      apply.disabled = true
    }
  }
  form.oninput = () => update(false)
  form.onsubmit = (event) => {
    event.preventDefault()
    update(true)
  }
  update(false)
  dialog.showModal()
  dialog.scrollTop = 0
}
function instancePatternEditor(command: string) {
  dialog.innerHTML = render('instance-pattern', { ...context(), name: command })
  el('cancel').onclick = () => dialog.close()
  const form = dialog.querySelector('form')
  if (form) {
    const feedback = el('pattern-count')
    const apply = form.querySelector<HTMLButtonElement>('.primary')!
    const update = (accept: boolean) => {
      try {
        const values: Record<string, number> = {}
        for (const entry of form.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-key]')) {
          const n = entry instanceof HTMLInputElement ? entry.valueAsNumber : Number(entry.value)
          if (!Number.isFinite(n)) throw new Error('Enter a valid number.')
          values[entry.dataset.key!] = n
        }
        const copies = engine.instancePattern(v.project.instances, {
          ...values,
          source: values.source,
          count: values.count,
          circular: command === 'circular-instances',
          rotate: values.rotate !== 0,
        })
        if (accept) {
          const doc = structuredClone(v.project)
          doc.instances.push(...copies)
          commit(doc, values.source, true)
          dialog.close()
          return
        }
        feedback.innerHTML = render('instance-pattern-count', { tool_id: copies.length })
        apply.disabled = false
      } catch (error) {
        feedback.innerHTML = render('alert', { name: (error as Error).message })
        apply.disabled = true
      }
    }
    form.oninput = () => update(false)
    form.onsubmit = (event) => {
      event.preventDefault()
      update(true)
    }
    update(false)
  }
  dialog.showModal()
  dialog.scrollTop = 0
}
function parameterEditor() {
  const doc = structuredClone(v.project)
  const edit = (selected: number) => {
    dialog.innerHTML = render('parameters', { rows: doc.features, selected })
    const input = dialog.querySelector('textarea')
    el('cancel').onclick = () => dialog.close()
    if (!input) return
    const feedback = el('parameter-feedback')
    const showError = (error: unknown) => {
      feedback.innerHTML = render('alert', { name: (error as Error).message })
    }
    const update = () => {
      doc.features[selected].parameters = input.value || undefined
      try {
        feedback.innerHTML = render('parameter-results', {
          rows: doc.features,
          selected,
          bindings: engine.parameterValues(doc.features),
        })
      } catch (error) {
        showError(error)
      }
    }
    const picker = dialog.querySelector('select')!
    picker.onchange = () => edit(Number(picker.value))
    input.oninput = update
    dialog.querySelector('form')!.onsubmit = (event) => {
      event.preventDefault()
      try {
        commit(doc, selected, true)
        dialog.close()
      } catch (error) {
        showError(error)
      }
    }
    update()
    input.focus()
  }
  edit(Math.max(v.selected, 0))
  dialog.showModal()
}
function updateExploded() {
  if (!pending?.exploded) return
  const panel = el('properties')
  const direction = panel.querySelector<HTMLSelectElement>('[data-key=explode_axis]')!
  const separation = panel.querySelector<HTMLInputElement>('[data-key=separation]')!
  pending.exploded.values = { explode_axis: direction.value, separation: separation.value }
  try {
    const { features, instances, components, material } = pending.base.doc
    const part = engine.exploded(
      features,
      instances,
      Number(direction.value),
      separation.valueAsNumber,
      components,
      material,
    )
    v.show(pending.base.doc, part, -1, true)
    validation()
  } catch (error) {
    validation((error as Error).message)
  }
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
function playHistory() {
  const step = JSON.parse(render('history-step', context()))
  if (!step) return
  if (step.reset) rollback(0)
  const preview = pending
  if (!preview || preview.mode !== 'Rollback') return
  clearTimeout(preview.playbackTimer)
  preview.playback = step.delay ? 'play' : 'pause'
  inspector()
  initIcons()
  if (!step.delay) return
  preview.playbackTimer = window.setTimeout(() => {
    if (pending !== preview || preview.playback !== 'play') return
    try {
      rollback(step.next, false, true)
      playHistory()
    } catch (error) {
      preview.playback = 'pause'
      inspector()
      toast(error, true)
    }
  }, step.delay)
}
function rollback(end: number, drag = false, playback = false) {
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
  if (pending?.playback) {
    clearTimeout(pending.playbackTimer)
    pending.playback = playback ? 'advance' : 'pause'
  }
  v.show(prefix, part, count - 1, true)
  if (!drag) return refresh()
  // Keep the active range mounted so dragging does not lose pointer capture.
  drawTree()
  el('parts').innerHTML = render('parts', context())
  const content = el('properties')
  const scratch = document.createElement('template')
  scratch.innerHTML = render('properties', context())
  if (pending?.playback)
    content.querySelector('[data-playback]')?.replaceWith(scratch.content.querySelector('[data-playback]')!)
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
function commandPermission(name: string) {
  return render('command', {
    name,
    tool_id: current()?.datum ?? 0,
    mode: pending?.mode ?? v.mode,
    busy: agent.busy(),
    preview: !!pending,
  })
}
function run(act: string, i = v.selected, add = false) {
  try {
    const f = current()
    const n = Number(act.match(/\d+$/)?.[0] ?? 0)
    const cmd = act.replace(/\d+$/, '')
    if (dialog.open && v.camPick) {
      if (cmd === 'feature') v.camPick(i)
      return
    }
    if (
      main.hidden &&
      homePage === 'editor' &&
      !cmd.startsWith('home-') &&
      ![
        'assembly',
        'studio',
        'manufacturing',
        'open',
        'import-model',
        'save-source',
        'reimport-source',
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
    const gate = commandPermission(cmd)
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
      case 'motion-link':
      case 'remove-motion-link': {
        const doc = structuredClone(v.project)
        Object.assign(doc.instances[i], engine.motionLink(doc.instances, i))
        if (cmd === 'remove-motion-link') return commit(doc, i)
        begin('Mate', '', i)
        try {
          stage(doc, i)
        } catch (error) {
          finish(false)
          throw error
        }
        return
      }
      case 'dissolve-linkage': {
        const pair: number[] | null = JSON.parse(render('linkage-plan', context()))
        if (!pair) return toast(errors[67])
        const doc = structuredClone(v.project)
        // Read each pose before releasing any part of the linkage.
        for (const index of pair)
          Object.assign(doc.instances[index], engine.rebase(v.project.instances, index, 0))
        return commit(doc, i)
      }
      case 'four-bar':
      case 'slider-crank':
      case 'cam-follower':
      case 'mirror-instance': {
        const loop = cmd !== 'mirror-instance'
        const draft = JSON.parse(
          render(loop ? 'linkage-plan' : 'mirror-instance-draft', { ...context(), name: cmd }),
        )
        if (!draft) return toast(errors[loop ? 67 : 85])
        const doc = structuredClone(v.project)
        const child = doc.instances.length
        doc.instances.push(...(loop ? draft : [draft]))
        begin('Mate', '', child)
        try {
          stage(doc, child, true)
        } catch (error) {
          finish(false)
          throw error
        }
        return
      }
      case 'cam-strategy':
        return camLab(dialog, cmd, engine.strategyCam, download)
      case 'cam-guide':
        return camLab(dialog, cmd, engine.guideCam, download)
      case 'cam-channels':
        return camLab(dialog, cmd, engine.camChannels, download)
      case 'cam-router':
        return camLab(dialog, cmd, engine.nestCam, download)
      case 'cam-wire':
        return camLab(dialog, cmd, engine.wireCam, download)
      case 'cam-probe':
        return camLab(dialog, cmd, engine.probeCam, download)
      case 'cam-mesh':
        return camLab(dialog, cmd, engine.meshCam, download)
      case 'cam-process':
        return camLab(
          dialog,
          cmd,
          engine.processCam,
          download,
          JSON.stringify({ features: v.project.features, assembly: v.assembly }),
        )
      case 'cam-chain':
        return camLab(dialog, cmd, engine.chainCam, download)
      case 'cam-workcell':
        return camLab(dialog, cmd, engine.workcellCam, download)
      case 'cam-manager':
      case 'cam':
      case 'cam-relief':
      case 'cam-face':
      case 'cam-pocket':
      case 'cam-drill':
      case 'cam-turn':
      case 'cam-turn-face':
      case 'cam-groove':
      case 'cam-turn-drill':
      case 'cam-sheet':
      case 'cam-sheet-profile':
      case 'cam-sheet-trace':
      case 'cam-review':
      case 'cam-play':
      case 'cam-job-download':
      case 'cam-download':
        const intent = workIntent
        workIntent = {}
        if (
          cmd === 'cam-manager' &&
          intent.selected === undefined &&
          !v.project.manufacturing &&
          current()?.cut
        )
          intent.pick = v.selected
        return camDialog(
          dialog,
          engine,
          v.project,
          v.part?.box,
          cmd.slice(4),
          ribbonTab,
          download,
          drawRibbon,
          (manufacturing, rows) => {
            const doc = saveSetup(v.project, manufacturing, rows, !!intent.mode)
            checkFileSize(JSON.stringify(doc))
            commit(readProject(JSON.stringify(doc)), v.selected)
          },
          {
            view: v,
            wasm: reviewWasm,
            intent,
            download: (record) => download('-diagnostics.json', JSON.stringify(record, null, 2)),
            restore: () => {
              if (!dialog.open) refresh()
            },
          },
        )
      case 'access-analysis':
        return accessibilityDialog()
      case 'draft-analysis':
        return draftDialog()
      case 'as-built-joint':
        return asBuiltDialog()
      case 'rigid-group':
      case 'release-rigid-group':
        return rigidGroupDialog(cmd)
      case 'reach-point':
        return reachPointDialog()
      case 'occurrence-appearance':
      case 'inspect-occurrence':
        return occurrenceDialog(cmd)
      case 'joint-dynamics':
        return jointDynamicsDialog()
      case 'joint-limits':
        return jointLimitsDialog()
      case 'joint-sweep':
        return jointSweepDialog()
      case 'finger-joint':
      case 'tab-slot':
        return plateJointEditor(cmd)
      case 'linear-instances':
      case 'circular-instances':
        return instancePatternEditor(cmd)
      case 'configurations':
      case 'assembly-configurations':
        return configurationEditor(dialog, v.project, (doc, fit) => commit(doc, v.selected, fit), v.assembly)
      case 'parameters':
        return parameterEditor()
      case 'corner-radii':
        if (f) begin('Corner radii', f.name, v.selected)
        return
      case 'clear-corners':
        return change({ corner_radii: undefined })
      case 'identical-copies': {
        const copies = engine.identicalCopies(v.project)
        dialog.innerHTML = render('identical-copies', { copies })
        el('cancel').onclick = () => dialog.close()
        for (const button of dialog.querySelectorAll<HTMLButtonElement>('[data-copy-group]')) {
          button.onclick = () => {
            const group = copies.groups[Number(button.dataset.copyGroup)]
            dialog.close()
            selectPicks(group.selection.map((id) => ({ id })))
          }
        }
        dialog.showModal()
        dialog.scrollTop = 0
        return
      }
      case 'classify-points':
      case 'clearance':
      case 'interference': {
        if (cmd === 'classify-points') {
          const ctx = context()
          const picks: number[] = JSON.parse(render('classify-picks', ctx))
          const classified = picks.length ? engine.classifyPoints(v.project.features, picks) : []
          dialog.innerHTML = render('classify-points', { ...ctx, picks, classified })
        } else if (cmd === 'clearance') {
          const picks: number[] = JSON.parse(render('clearance-pair', context()))
          if (picks.length !== 2) return toast(errors[75])
          const clearance = engine.clearance(
            v.project.features,
            v.project.instances,
            picks[0],
            picks[1],
            v.project.components,
          )
          dialog.innerHTML = render('clearance', { picks, clearance })
        } else {
          const overlaps = engine.interference(v.project.features, v.project.instances, v.project.components)
          dialog.innerHTML = render('interference', { rows: rows(), overlaps })
        }
        dialog.querySelector('button')!.onclick = () => dialog.close()
        dialog.showModal()
        dialog.scrollTop = 0
        return
      }
      case 'bom':
        insight = 'bom'
        return refresh()
      case 'placement-export':
        return download(
          '-placements.csv',
          render('placement-csv', {
            ...context(),
            name: v.project.material,
            placements: engine.placements(v.project.instances, true),
          }),
        )
      case 'bom-export':
        return download('-BOM.csv', render('csv', { ...context(), name: v.project.material }))
      case 'dismiss':
        insight = undefined
        return refresh()
      case 'compute-all': {
        const picks = v.picks
        const part = engine.build(v.project.features)
        v.show(v.project, part, v.selected, false)
        v.setPicks(picks)
        refresh()
        return toast(render('compute-report', context()))
      }
      case 'play-history':
        return playHistory()
      case 'history-start':
        return rollback(0)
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
      case 'sketch-tool': {
        const draft = JSON.parse(render('sketch-tool-draft', { ...context(), tool_id: n }))
        if (!draft.name) return
        const doc = structuredClone(v.project)
        doc.features.push(feature(draft))
        begin('Edit', draft.name)
        try {
          stage(doc, doc.features.length - 1)
        } catch (error) {
          correctDraft(doc, error)
        }
        return
      }
      case 'curve-curvature':
      case 'curve-tangent':
        if ((f?.sketch_op === 5 || f?.sketch_op === 6) && pending?.mode === 'Edit')
          return change(JSON.parse(render(cmd, { ...context(), tool_id: n })))
        return
      case 'spline-tangent':
      case 'arc-tangent':
        if (f?.sketch_op === (cmd === 'arc-tangent' ? 5 : 6) && pending?.mode === 'Edit')
          return change(JSON.parse(render(cmd, { ...context(), tool_id: n })))
        return
      case 'spline-slope':
      case 'arc-radius': {
        const slope = cmd === 'spline-slope'
        if (f?.sketch_op !== (slope ? 6 : 5) || pending?.mode !== 'Edit' || dialog.open) return
        dialog.innerHTML = render(cmd, {
          ...context(),
          tool_id: n,
          bindings: f.parameters ? engine.parameterValues(v.project.features) : [],
        })
        const input = dialog.querySelector('input')
        if (input)
          dialog.querySelector('form')!.onsubmit = (event) => {
            event.preventDefault()
            dialog.close()
            if (slope)
              change({
                [n === 1 ? 'slope_start' : 'slope_end']: input.value ? input.valueAsNumber : undefined,
              })
            else change({ radius: input.valueAsNumber })
          }
        el('cancel').onclick = () => dialog.close()
        dialog.showModal()
        return input?.select()
      }
      case 'auto-constrain':
      case 'auto-finish':
        if (!f?.sketch || f.sketch_op || f.hidden || dialog.open) return
        if (cmd === 'auto-finish' && pending?.mode !== 'Sketch') return
        if (invalid) return toast(invalid, true)
        return autoConstrainEditor(f, cmd)
      case 'sketch-diagnostics': {
        const analyze =
          f?.sketch_op === 15
            ? engine.analyzeSketchLink
            : f?.sketch_op === 5
              ? engine.analyzeArc
              : f?.sketch_op === 6
                ? engine.analyzeSpline
                : undefined
        if (!f?.sketch || pending?.mode !== (analyze ? 'Edit' : 'Sketch') || dialog.open) return
        if (invalid) return toast(invalid, true)
        const sketch_report = analyze
          ? analyze(v.project.features, v.selected)
          : engine.analyzeSketch(engine.constraintSeed(f), f.constraints)
        dialog.innerHTML = render(cmd, { ...context(), sketch_report })
        el('cancel').onclick = () => dialog.close()
        return dialog.showModal()
      }
      case 'constraint':
      case 'constraint-value':
      case 'remove-constraint': {
        if (!f?.sketch || pending?.mode !== 'Sketch' || dialog.open) return
        const request = { ...context(), name: cmd, tool_id: n }
        if (f.parameters) {
          const guard = render('constraint-guard', {
            ...request,
            bindings: engine.parameterValues(v.project.features),
          })
          if (guard) return toast(guard, true)
        }
        const path = engine.constraintSeed(f)
        const apply = (rule_length: number) => {
          const constraints = JSON.parse(render('constraint-draft', { ...request, rule_length }))
          change({ constraints, path })
        }
        if (cmd === 'constraint-value') {
          dialog.innerHTML = render(cmd, request)
          const input = dialog.querySelector('input')!
          dialog.querySelector('form')!.onsubmit = (e) => {
            e.preventDefault()
            dialog.close()
            apply(input.valueAsNumber)
          }
          el('cancel').onclick = () => dialog.close()
          dialog.showModal()
          return input.select()
        }
        const length = (el('rule-length') as HTMLInputElement).valueAsNumber
        return apply(Number.isFinite(length) ? length : 0)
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
          if (row.parent) return toast('Detach the mate before fixing this instance.')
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
      case 'explode':
        if (!v.assembly || !v.part) return toast('Insert a part into the assembly first.')
        begin('Exploded view')
        return updateExploded()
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
      case 'section-properties':
      case 'section-dxf': {
        if (v.assembly || !v.part || invalid) return
        const { normalX: x, normalY: y, normalZ: z } = sectionNormal
        const plane =
          pending?.mode === 'Section'
            ? { axis: sectionAxis, percent: sectionAt, normal: { x, y, z } }
            : { reference: v.selected + 1 }
        if (cmd === 'section-properties') {
          const { area, perimeter, centroid, world_centroid, moments } = engine.sectionCurves(
            v.project.features,
            plane,
          )
          dialog.innerHTML = render('section-properties', {
            section_info: { area, perimeter, centroid, world_centroid, moments },
          })
          dialog.querySelector('button')!.onclick = () => dialog.close()
          dialog.showModal()
          dialog.scrollTop = 0
          return
        }
        download('.dxf', engine.sectionDxf(v.project.features, plane), v.project.name + ' section')
        return
      }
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
      case 'import-model':
        return el('import-model').click()
      case 'save-source':
      case 'reimport-source': {
        const source = exchangeFiles.get(active())
        if (source) {
          if (cmd === 'save-source') return download('', source, source.name)
          reopenExchange(source)
        }
        return
      }
      case 'pick-file':
        if (pending?.mode === 'Insert' && v.selected < 0) el('insert-model').click()
        return
      case 'save':
        return saveProject(v.project)
      case 'sheet-iges':
        if (f && !f.hidden && !v.assembly)
          download('.iges', engine.sheetIges(v.project.features, v.selected), f.name)
        return
      case 'sheet-step':
        if (f && !f.hidden && !v.assembly)
          download('.step', engine.sheetStep(v.project.features, v.selected), f.name)
        return
      case 'open-step-assembly':
        return el('open-step-assembly').click()
      case 'assembly-3mf':
        return download('.3mf', engine.assembly3mf(v.project))
      case 'assembly-urdf':
        return download('.urdf.zip', engine.urdf(v.project))
      case 'assembly-step':
        return download('.step', engine.assemblyStep(v.project))
      case 'step-audit': {
        if (!v.part) return
        const bytes = engine.step(v.part)
        dialog.innerHTML = render('exchange-report', { names: stepSummary(bytes) })
        el('cancel').onclick = () => dialog.close()
        el('exchange-save').onclick = () => download('.step', bytes)
        return dialog.showModal()
      }
      case 'step':
        if (v.part) download('.step', engine.step(v.part))
        return
      case 'obj':
      case 'iges':
      case 'glb':
      case '3mf':
      case 'stl':
        if (v.part) download('.' + cmd, engine[cmd](v.part))
        return
      case 'arrange-drawing':
      case 'drawing-templates':
      case 'drawing-sheets':
        return drawingSheetEditor(
          dialog,
          v.project,
          v.assembly,
          engine,
          (doc) => commit(doc, v.selected),
          download,
          cmd,
        )
      case 'drawing-pdf':
      case 'drawing-svg':
      case 'drawing-png':
      case 'drawing-print':
        return drawingPlotDialog(dialog, v.project, v.assembly, engine, cmd, download)
      case 'drawing-dxf':
        return drawingEditor()
      case 'bend-csv':
        if (f) download('.csv', engine.bendCsv(v.project.features, v.selected), f.name + ' bends')
        return
      case 'weld-csv':
      case 'weld-cut-list': {
        if (!f) return
        const { features, material } = v.project
        const index = v.selected
        const weld_info = engine.weldment(features, index, material)
        if (cmd === 'weld-csv') return download('.csv', weld_info.csv, f.name + ' cut list')
        dialog.innerHTML = render('weld-cut-list', { weld_info })
        dialog.querySelectorAll<HTMLButtonElement>('button[data-piece]').forEach((button) => {
          const piece = Number(button.dataset.piece)
          button.onclick = () =>
            download('.step', engine.weldmentStep(features, index, piece), f.name + ' piece ' + piece)
        })
        dialog.querySelector<HTMLButtonElement>('button.primary')!.onclick = () => dialog.close()
        dialog.showModal()
        dialog.scrollTop = 0
        return
      }
      case 'recognize-sheet':
      case 'sheet-stock': {
        const stock_info =
          cmd === 'recognize-sheet'
            ? engine.recognizeSheet(v.project.features)
            : engine.sheetStock(v.project.features, v.selected)
        dialog.innerHTML = render('sheet-stock', { stock_info })
        dialog.querySelector('button')!.onclick = () => dialog.close()
        dialog.showModal()
        dialog.scrollTop = 0
        return
      }
      case 'developed-dxf':
        if (f) download('.dxf', engine.developedDxf(v.project.features), f.name + ' developed')
        return
      case 'flat-dxf':
        if (f)
          download(
            '.dxf',
            engine.dxf(engine.resolveParameters(v.project.features)[v.selected]),
            f.name + ' flat pattern',
          )
        return
      case 'svg':
      case 'dxf':
        if (f && !f.dress && !f.datum) {
          const writePattern = cmd === 'svg' ? engine.patternSvg : engine.patternDxf
          const writeProfile = cmd === 'svg' ? engine.svg : engine.dxf
          const bytes =
            f.pattern_guide || (f.profile && (f.nx > 1 || f.ny > 1 || f.polar))
              ? writePattern(v.project.features.slice(0, v.selected + 1))
              : writeProfile(
                  engine.resolveSketches(v.project.features)[f.profile ? f.profile - 1 : v.selected],
                )
          download('.' + cmd, bytes, f.name)
        }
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
      case 'replay-actions': {
        const base = v.project
        return replay(
          dialog,
          active(),
          base,
          proposalPart,
          ({ doc, index, assembly }) => {
            if (base !== v.project || pending || agent.busy())
              throw new Error('The project changed. Preview the list again.')
            commit(doc, index, true, assembly)
          },
          (text) => download('.actions.json', text),
        )
      }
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
        return closeTab('studio')
      case 'close-assembly':
        return closeTab('assembly')
      case 'close-manufacturing':
        return closeTab('manufacturing')
      case 'studio':
      case 'assembly':
      case 'manufacturing':
        return workspace(cmd)
      case 'insert':
        if (v.assembly) begin('Insert')
        return
      case 'open-component': {
        const source = v.project.components?.[(v.project.instances[i]?.component ?? 0) - 1]
        if (source)
          openCopy({
            ...empty(),
            ...structuredClone(source),
            ...(source.instances ? { start_in_assembly: true } : {}),
          })
        return
      }
      case 'open-linked':
      case 'refresh-linked':
      case 'unlink-component':
        return linkedComponent(cmd, i)
      case 'relink-component':
        if (active().redo.length)
          return toast('Resolve pending redo history before relinking this component.', true)
        return componentEditor(cmd)
      case 'link-component':
      case 'replace-component':
      case 'update-component':
        return componentEditor(cmd)
      case 'pick-tab':
      case 'pick-part': {
        if (pending?.mode !== 'Insert' || v.selected >= 0) return
        const doc = structuredClone(v.project)
        const component = cmd === 'pick-tab' ? embedTab(doc, n) : n
        placeComponent(doc, component)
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
      case 'pick-profile':
        if (pending?.mode === 'PickProfile') return select(n)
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
      case 'wire-trim': {
        const content = render('wire-trim', context())
        if (!content) return toast(JSON.parse(render('wire-change', context())).error)
        dialog.innerHTML = content
        const form = dialog.querySelector('form')!
        const input = form.querySelector('textarea')!
        el('cancel').onclick = () => dialog.close()
        form.onsubmit = (event) => {
          event.preventDefault()
          try {
            const { replace, error, ...draft } = JSON.parse(
              render('wire-change', { ...context(), query: input.value }),
            )
            if (error) throw new Error(error)
            const doc = structuredClone(v.project)
            if (replace < 0) doc.features.push(feature(draft))
            else doc.features[replace].trim_wires = draft.trim_wires
            commit(doc, replace < 0 ? doc.features.length - 1 : replace)
            dialog.close()
          } catch (error) {
            el('wire-issue').innerHTML = render('alert', { name: (error as Error).message })
          }
        }
        dialog.showModal()
        input.focus()
        input.select()
        return
      }
      case 'surface':
        return createReference(n, 'surface-draft')
      case 'construct':
        return createReference(n)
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
      case 'sketch-regions':
        return sketchRegions()
      case 'airfoil':
        return insertAirfoil()
      case 'body-export':
        return exportBodyDialog()
      case 'body-mirror':
        return bodyRepeatDialog('body-mirror')
      case 'body-linear':
        return bodyRepeatDialog('body-linear')
      case 'body-targets':
        return bodyTargetsDialog()
      case 'move-features':
      case 'copy-features':
      case 'paste-features':
        return editHistory(cmd)
      case 'compare-parts':
        return comparePartsDialog()
      case 'fill-mode':
        return change(JSON.parse(render('fill-mode', { tool_id: n })))
      case 'open-tool-b':
        if (f?.operand_b) openCopy({ ...empty(), ...structuredClone(f.operand_b) })
        return
      case 'open-tool':
        if (f?.operand) openCopy({ ...empty(), ...structuredClone(f.operand) })
        return
      case 'split-parts': {
        const plan: { name: string; feature: Partial<Feature> }[] = JSON.parse(
          render('split-members', { ...context(), names: projectNames() }),
        )
        // Validate both independent part histories before opening either tab.
        const docs = plan.map(({ name, feature: cut }) => {
          const { features, material, extrusion_unit, configurations } = v.project
          const raw = JSON.stringify({
            ...empty(),
            name,
            material,
            extrusion_unit,
            configurations,
            features: [...features, feature(cut)],
          })
          checkFileSize(raw)
          const doc = readProject(raw)
          buildProject(doc)
          return doc
        })
        for (const doc of docs) openDocument(doc)
        return
      }
      case 'modify':
        return modifyBody(n)
      case 'keep-body':
      case 'replace-body':
        return change({ keep: cmd === 'keep-body', cut: false, intersect: false })
      case 'drop-web':
      case 'add-web':
        return change({ profiles: JSON.parse(render('web-guides', { ...context(), name: cmd, tool_id: n })) })
      case 'drop-station':
      case 'add-station':
        return change({ rail: JSON.parse(render('rail-draft', { ...context(), name: cmd, tool_id: n })) })
      case 'form':
        if (!v.assembly) extrude(false, n)
        return
      case 'continuity':
      case 'curvature': {
        dialog.innerHTML = render(cmd, context())
        const form = dialog.querySelector('form')
        if (!form) return
        el('cancel').onclick = () => dialog.close()
        const output = el(cmd + '-values')
        const measure = () => {
          try {
            if (cmd === 'continuity') {
              const value = (key: string) =>
                Number(form.querySelector<HTMLSelectElement>('[data-key=' + key + ']')!.value)
              const continuity_report = engine.continuity(
                v.project.features,
                value('source'),
                value('edge'),
                value('target'),
                value('side'),
                Boolean(value('direction')),
              )
              output.innerHTML = render('continuity-summary', { continuity_report })
              return
            }
            const [u, t] = form.querySelectorAll('input')
            const curvature = engine.curvature(
              v.project.features,
              v.selected,
              u.valueAsNumber,
              t?.valueAsNumber,
            )
            output.innerHTML = render('curvature-summary', { curvature })
          } catch (error) {
            output.innerHTML = render('alert', { name: (error as Error).message })
          }
        }
        form.oninput = (event) => {
          output.replaceChildren()
          const select = event.target
          if (cmd !== 'continuity' || !(select instanceof HTMLSelectElement)) return
          const key = select.dataset.key
          if (key !== 'source' && key !== 'target') return
          const edge = form.querySelector<HTMLSelectElement>(
            '[data-key=' + (key === 'source' ? 'edge' : 'side') + ']',
          )!
          edge.innerHTML = render('seam-options', { ...context(), selected: Number(select.value) })
        }
        form.onsubmit = (event) => {
          event.preventDefault()
          measure()
        }
        measure()
        dialog.showModal()
        dialog.scrollTop = 0
        return
      }
      case 'curve-dxf':
        if (!v.assembly && f) download('.dxf', engine.curveDxf(v.project.features, v.selected), f.name)
        return
      case 'curve-sweep':
      case 'extrude-limit':
      case 'pocket-limit':
        if (!v.assembly) extrude(cmd === 'pocket-limit', 0, cmd)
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
      case 'offset-drag':
        return offsetDrag(!pending?.offsetDrag)
      case 'offset-gap':
        return change(JSON.parse(render('offset-gap', context())))
      case 'repick':
        return previewEdges([])
      case 'remove-edge':
        return previewEdges(finishRefs(f).filter((_, index) => index !== n))
      case 'inertia':
        dialog.innerHTML = render('inertia', { inertia: engine.principalInertia(v.project, v.assembly) })
        el('cancel').onclick = () => dialog.close()
        dialog.showModal()
        dialog.scrollTop = 0
        return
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
      case 'path-pattern':
      case 'single':
      case 'grid-pattern':
      case 'polar': {
        const draft = JSON.parse(render('pattern-draft', { ...context(), name: cmd }))
        if (draft.error) return toast(draft.error)
        if (cmd !== 'path-pattern') return change(draft)
        edit()
        state.pattern = true
        if (!f?.pattern_guide) change(draft)
        inspector()
        el('properties').scrollTop = el('properties').scrollHeight
        return
      }
      case 'follow-path':
      case 'fixed-direction':
        return change({ pattern_follow: cmd === 'follow-path' })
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
        // Keep the original settings, but ask for new edge references.
        if (f.dress || f.shell_kind === 51) {
          const name = f.name.slice(0, 58) + ' copy'
          begin(f.shell_kind === 51 ? 'Offset Edge' : f.dress === 1 ? 'Fillet' : 'Chamfer', name)
          pending!.edgeDraft = { ...f, name, hidden: false }
          return inspector()
        }
        const doc = f.body_id
          ? engine.timeline(v.project, [i + 1], {
              clipboard: { features: v.project.features, sameTab: true },
            }).doc
          : structuredClone(v.project)
        if (!f.body_id) doc.features.push(structuredClone(f))
        delete doc.features.at(-1)!.cam_id
        doc.features.at(-1)!.name = f.name.slice(0, 58) + ' copy'
        if (f.sketch)
          v.sketchRef = f.face ? doc.features.length - 1 : f.reference ? f.reference - 1 : -1 - f.support
        begin(
          f.datum ? 'Plane' : f.sketch && !f.sketch_op ? 'Sketch' : f.profile ? 'Extrude' : 'Edit',
          doc.features.at(-1)!.name,
        )
        try {
          if (f.sketch && f.face) pending!.face = { owner: f.reference - 1, code: f.face }
          stage(doc, doc.features.length - 1, true)
        } catch (error) {
          // A copied body, stamp or tab initially coincides with its source. Keep the
          // invalid draft editable until the user gives it a free position.
          if (f.body_id || f.shell_kind === 48 || f.shell_kind === 49) return correctDraft(doc, error)
          finish(false)
          throw error
        }
        return
      }
      case 'delete': {
        if (v.chosenEdge || v.picks.length > 1 || v.picks.at(-1)?.face != null) return select(-1)
        if (i < 0) return
        const doc = structuredClone(v.project)
        if (v.assembly) removeInstance(doc, i)
        else removeFeature(doc, i)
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
  const assemblyFile = el('open-step-assembly') as HTMLInputElement
  const modelFile = el('import-model') as HTMLInputElement
  const insertFile = el('insert-model') as HTMLInputElement
  let reading = false
  async function loadFile(input: HTMLInputElement, picked: File) {
    const insert = input === insertFile
    const gate = commandPermission(insert ? 'pick-file' : input.id)
    if (gate !== 'ok') return toast(gate)
    if (reading) return toast('Wait for the current file to finish loading.')
    if (insert && (pending?.mode !== 'Insert' || v.selected >= 0)) return
    const edit = pending
    const target = active()
    reading = true
    try {
      let source: File | undefined
      const doc = await readModelFile(engine, input, picked, (file) => {
        source = file
      })
      // A slow disk read must not land in a different tab or a canceled placement.
      if (
        active() !== target ||
        pending !== edit ||
        agent.busy() ||
        dialog.open ||
        (insert && v.selected >= 0)
      )
        return toast('Import canceled because the active edit or project changed.')
      lastIndex = -1
      if (insert) {
        const dest = structuredClone(v.project)
        const component = captureTab(engine, session(doc))
        const slot = (dest.components ??= []).push(component)
        placeComponent(dest, slot)
        return
      }
      if (input === modelFile) {
        checkFileSize(JSON.stringify(doc))
        openCopy(doc)
        if (source && active() !== target) exchangeFiles.set(active(), source)
      } else openDocument(doc)
      remember(doc, v.assembly)
    } catch (e) {
      toast(e, true)
    } finally {
      reading = false
    }
  }
  reopenExchange = (source) => void loadFile(modelFile, source)
  for (const input of [file, assemblyFile, modelFile, insertFile]) {
    input.onchange = () => {
      const picked = input.files?.[0]
      input.value = ''
      if (picked) void loadFile(input, picked)
    }
  }

  const drop = el('model-drop')
  document.addEventListener('dragover', (event) => {
    if (!event.dataTransfer?.types.includes('Files')) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    drop.hidden = dialog.open || !!pending || reading
  })
  document.addEventListener('dragleave', (event) => {
    if (!event.relatedTarget) drop.hidden = true
  })
  document.addEventListener('drop', (event) => {
    drop.hidden = true
    if (!event.dataTransfer?.types.includes('Files')) return
    event.preventDefault()
    if (dialog.open) return
    const files = event.dataTransfer.files
    if (files.length !== 1) return toast('Drop one model at a time.', true)
    const picked = files[0]
    void loadFile(/\.(bloodform|bloodcraft|bloodcad)$/i.test(picked.name) ? file : modelFile, picked)
  })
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
    touchInput = start.pointerType === 'touch'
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
    if (btn) return menu(btn, v, run, tabs, exchangeFiles.get(active())?.name.split('.').pop()?.toLowerCase())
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
    if (k === 'thickness' && pending?.offsetDrag) offsetDrag(false)
    if (k === 'separation') return updateExploded()
    if (k === 'lettering' || k.startsWith('equation_')) return change({ [k]: input.value }, true)
    const val = input.valueAsNumber
    if (!Number.isFinite(val)) return validation('Enter a valid number.')
    if (k.startsWith('rail.') || k.startsWith('corner_radii.')) return change({}, true)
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
    if (t.dataset.key === 'explode_axis') return updateExploded()
    if (pending?.mode === 'Fillet' && t.dataset.key === 'fillet_continuity') {
      // The user can choose continuity before picking an edge or while Radius is blank.
      pending.filletContinuity = Number(t.value)
      return change({})
    }
    if (
      ['sheet_edge', 'target_edge', 'continuity', 'target_continuity', 'pole_u', 'pole_v'].includes(
        t.dataset.key ?? '',
      )
    ) {
      return change({ [t.dataset.key!]: Number(t.value) })
    }
    if (t.dataset.key?.startsWith('surface.')) {
      const profiles = current()?.profiles?.slice()
      if (!profiles) return
      profiles[Number(t.dataset.key.split('.')[1])] = Number(t.value)
      return change({ profiles })
    }
    if (t.dataset.key === 'material-region') {
      if (t.value === 'subset') return
      return change({ profiles: t.value ? [Number(t.value)] : undefined })
    }
    if (t.dataset.key === 'extent') return change({ reference_b: Number(t.value) })
    if (t.dataset.key === 'pattern_guide') return change({ pattern_guide: Number(t.value) })
    if (t.dataset.key === 'seam' && current()?.operand) {
      const patch = JSON.parse(render('seam-change', { ...context(), tool_id: Number(t.value) }))
      return change({
        seam_kind: patch.seam_kind ?? undefined,
        seam_size: patch.seam_size ?? undefined,
        seam_opposite: patch.seam_opposite ?? undefined,
      })
    }
    if (['tool_tab', 'tool_tab_b'].includes(t.dataset.key!) && current()?.operand && t.value !== 'saved') {
      try {
        const key = t.dataset.key === 'tool_tab_b' ? 'operand_b' : 'operand'
        return change({
          [key]: t.value === 'none' ? undefined : componentPart(projects[Number(t.value)].doc),
        })
      } catch (error) {
        t.value = 'saved'
        return toast((error as Error).message, true)
      }
    }
    if (pending && t.dataset.key === 'opening_slot') {
      pending.openingSlot = Number(t.value)
      return inspector()
    }
    if (pending && t.dataset.key === 'split_tool') {
      const [reference, face] = t.value.split('.').map(Number)
      return change({ reference, face })
    }
    if (pending && t.dataset.key === 'opening_face') {
      const openings = current()?.opening_faces?.slice()
      if (!openings || t.value === 'choose') return
      const index = pending.openingSlot ?? 0
      if (t.value === 'remove') {
        openings.splice(index, 1)
        pending.openingSlot = Math.min(index, openings.length - 1)
      } else {
        const [reference, face] = t.value.split('.').map(Number)
        openings[index] = { reference, face }
      }
      return change({ opening_faces: openings })
    }
    if (t.dataset.key === 'open_face' || t.dataset.key === 'cell_fit')
      return change({ open_face: Number(t.value) })
    if (t.dataset.key === 'tangent-point')
      return change(JSON.parse(render('tangent-target', { ...context(), tool_id: Number(t.value) })))
    if (t.dataset.key === 'sketch-relation')
      return change(JSON.parse(render('sketch-link-relation', { ...context(), tool_id: Number(t.value) })))
    if (t.dataset.key === 'sketch-source')
      return change(JSON.parse(render('sketch-link-source', { ...context(), tool_id: Number(t.value) })))
    if (t.dataset.key === 'link_edge' || t.dataset.key === 'sketch_link')
      return change({ [t.dataset.key]: Number(t.value) })
    if (t.dataset.key === 'guide_edge') return change({ guide_edge: Number(t.value) })
    if (t.dataset.key === 'branch' && invalid) {
      t.value = String(v.project.instances[v.selected].branch)
      return toast(invalid, true)
    }
    if (t.dataset.key === 'mirror_axis' || t.dataset.key === 'mirror_heading' || t.dataset.key === 'branch')
      return change({ [t.dataset.key]: Number(t.value) })
    if (t.dataset.key === 'link_source' || t.dataset.key === 'link_target') {
      const row = v.project.instances[v.selected]
      const input = t.dataset.key === 'link_source'
      const previous = input ? String(row.driver) + ':' + row.link_source : String(row.link_target)
      try {
        if (invalid) {
          t.value = previous
          return toast(invalid, true)
        }
        const [driver, source] = input ? t.value.split(':').map(Number) : [row.driver, row.link_source]
        const target = input ? row.link_target : Number(t.value)
        change(engine.motionLink(v.project.instances, v.selected, driver, source, target))
        if (invalid) t.value = previous
      } catch (error) {
        t.value = previous
        toast(error, true)
      }
      return
    }
    if (t.dataset.key === 'parent' || t.dataset.key === 'mate' || t.dataset.key === 'driver') {
      const row = v.project.instances[v.selected]
      const key = t.dataset.key
      try {
        if (invalid) {
          t.value = String(row[key] ?? 0)
          return toast(invalid, true)
        }
        const parent = key === 'parent' ? Number(t.value) : (row.parent ?? 0)
        const mate = key === 'mate' ? Number(t.value) : undefined
        const driver = key === 'driver' ? Number(t.value) : undefined
        change(engine.rebase(v.project.instances, v.selected, parent, mate, driver))
        // A dependent link may reject a new parent or mate type. Keep the
        // previous valid selection available for further edits.
        if (invalid) {
          t.value = String(row[key] ?? 0)
          toast(invalid, true)
          validation()
        }
      } catch (e) {
        t.value = String(row[key] ?? 0)
        toast(e, true)
      }
      return
    }
    if (t.dataset.key === 'reference_b' || t.dataset.key === 'reference_c') {
      const ref = Number(t.value)
      return change(
        t.dataset.key === 'reference_b'
          ? { reference_b: Math.max(0, ref), support_b: Math.max(0, -ref), dir_x: 0, dir_y: 0, dir_z: 1 }
          : { reference_c: Math.max(0, ref), support_c: Math.max(0, -ref) },
      )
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
        const part = proposalPart(doc, assembly, engine)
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
  v.canvas.addEventListener('pointerleave', () => {
    viewportX = undefined
  })
  v.canvas.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary) return
    viewportX = event.pointerType === 'touch' ? undefined : event.clientX
    if (event.button === 0 && pending?.offsetDrag) pending.offsetDrag.pointer = event.pointerId
  })
  v.canvas.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch') return
    viewportX = event.clientX
    if (event.buttons <= 1) moveOffset(viewportX)
  })
  v.canvas.addEventListener('pointerup', (event) => {
    if (pending?.offsetDrag?.pointer === event.pointerId) offsetDrag(false)
  })
  el('guides').onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0 || !(e.target as Element).closest('[data-handle]')) return
    if (!pending || !v.dimension) return
    if (pending.offsetDrag) offsetDrag(false)
    dragDimension(v, e, change)
  }
  document.addEventListener('keydown', (e) => {
    if (dialog.open && v.camPick && e.key === 'Escape') {
      e.preventDefault()
      dialog.close()
      return
    }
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
    if (
      !modified &&
      !e.altKey &&
      pending?.mode === 'Offset Edge' &&
      ['d', 's', 'v'].includes(e.key.toLowerCase())
    ) {
      const action = render('offset-key', { ...context(), name: e.key.toLowerCase() })
      e.preventDefault()
      if (e.repeat || action === 'ignore') return
      // D always starts from the current distance. The inspector button toggles.
      if (action === 'offset-drag') return offsetDrag(true)
      return run(action)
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
      if (pending.mode === 'Offset Edge' && t.matches('#properties button')) return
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
          q: 'modify47',
          o: 'modify63',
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
      if (e.repeat) return
      run(cmd)
      // O starts the keyboard tool's free mouse preview. Launching from the
      // ribbon or a menu leaves the dimension steady until the user grabs it.
      if (cmd === 'modify63' && pending?.mode === 'Offset Edge') {
        if (current()) offsetDrag(true)
        else pending.offsetOnPick = true
      }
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
      try {
        checkSavedLinks(render, projects)
      } catch (error) {
        // Reject corrupt link graphs independently of readable documents.
        for (const tab of projects) delete tab.links
        damagedSave = true
        toast(error, true)
      }
      if (restored.damaged)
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
  reviewWasm = wasm
  engine = await startEngine(wasm)
  previews = samplePreviews(wasm)
  replay = actionReplay(wasm)
  v = new Viewport(engine, {
    select,
    touchDrag: moveOffset,
    panDrag: (dx) => {
      // Keep the free preview's starting point attached to the model.
      const drag = pending?.offsetDrag
      if (drag?.x != null) drag.x += dx
    },
    create,
    report,
    context: (...args) => (pending?.mode === 'Offset Edge' ? finish(true) : openContext(...args)),
    area: (picks, add) => {
      if (!pending) selectPicks(updatePicks(v.picks, picks, add))
    },
  })
  events()
  let part
  try {
    if (!projects.length) projects = [session(doc)]
    v.assembly = active().assembly
    part = buildProject(doc, v.assembly)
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
  showLinkIssues()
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

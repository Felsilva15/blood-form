import { readProject, type ComponentPart, type Project } from './project.ts'
import type { Viewport } from './viewport'

// Ordinary links are weak and expire on close. Only explicit saved links
// share a source handle, which also identifies the archived project.
type Source = { id: string; tab?: ProjectSession }
export type TabLink = {
  slot: number
  saved: ComponentPart
  paused?: boolean
} & ({ source: WeakRef<ProjectSession>; persistent?: undefined } | { persistent: Source; source?: undefined })
export type Snapshot = { doc: Project; index: number; assembly: boolean; links?: TabLink[] }
type Pose = ReturnType<Viewport['pose']>
export type ProjectSession = Snapshot & {
  subject?: Source
  undo: Snapshot[]
  redo: Snapshot[]
  pose?: Pose
  previousPose?: Pose
  cameras: Map<string, Pose>
  folds: Set<string>
  visiblePlanes: boolean
  hidden: Set<number>
  revealed: Set<number>
  partHidden: boolean
}

export function session(doc: Project, assembly = !!doc.start_in_assembly): ProjectSession {
  return {
    doc,
    assembly,
    index: -1,
    undo: [],
    redo: [],
    cameras: new Map(),
    folds: new Set(),
    visiblePlanes: doc.features.some((row) => row.datum !== 0),
    hidden: new Set(),
    revealed: new Set(),
    partHidden: false,
  }
}

// A closed source has no undo stack or session-only links. Its saved
// dependants and undo frames can reopen the same document through its handle.
export function archiveSource(tab: ProjectSession) {
  const subject = tab.subject
  if (subject)
    subject.tab = {
      ...session(tab.doc, tab.assembly),
      subject,
      links: tab.links?.filter((link) => link.persistent),
    }
}

export function withArchived(projects: ProjectSession[], selected = -1, proposed?: Snapshot) {
  const all = new Set(projects)
  for (const tab of all) {
    const state = tab === projects[selected] && proposed ? proposed : tab
    for (const link of state.links ?? []) {
      const target = link.persistent?.tab
      if (target) all.add(target)
    }
  }
  return [...all]
}

// Keep the active v1 document at the root for older readers. A single storage
// write commits the tab order, active index and inactive documents together.
// Downloaded .bloodform files still contain only the selected project.
export function serializeProjects(projects: ProjectSession[], current: number) {
  const { doc, assembly } = projects[current]
  // A workspace override is session state. Keep the original file flag so
  // Recent and Recover still recognize the document after a reload.
  const linked = projects.some((tab) => tab.links?.some((link) => link.persistent))
  if (!linked && projects.length === 1 && assembly === !!doc.start_in_assembly) return JSON.stringify(doc)
  const entry = (tab: ProjectSession) => {
    const links = tab.links?.flatMap(({ slot, persistent }) =>
      persistent ? [{ slot, source: persistent.id, missing: persistent.tab ? undefined : true }] : [],
    )
    return {
      doc: tab.doc,
      assembly: tab.assembly,
      id: linked ? tab.subject?.id : undefined,
      links: links?.length ? links : undefined,
    }
  }
  const others = projects.filter((_, i) => i !== current).map(entry)
  const archive = linked ? withArchived(projects).slice(projects.length).map(entry) : []
  const { links, id } = entry(projects[current])
  return JSON.stringify({
    ...doc,
    openTabs: { current, assembly, others, id, links, archive: archive.length ? archive : undefined },
  })
}

export function restoreProjects(raw: string) {
  const { openTabs, ...document } = JSON.parse(raw)
  if (openTabs === undefined)
    return { projects: [session(readProject(JSON.stringify(document)))], current: 0, damaged: false }

  const entries = Array.isArray(openTabs?.others) ? openTabs.others : []
  const validOrder =
    Array.isArray(openTabs?.others) &&
    Number.isSafeInteger(openTabs.current) &&
    openTabs.current >= 0 &&
    openTabs.current <= entries.length
  const selected: number = validOrder ? openTabs.current : 0
  entries.splice(selected, 0, {
    doc: document,
    assembly: openTabs?.assembly,
    id: openTabs?.id,
    links: openTabs?.links,
  })

  const projects: ProjectSession[] = []
  let damaged = !validOrder
  let current = 0
  const archive = openTabs?.archive ?? []
  const validArchive = Array.isArray(archive) && archive.length <= 64
  if (!validArchive) damaged = true
  const items = validArchive ? entries.concat(archive) : entries
  const sources = new Map<string, Source>()
  const pending = new Map<ProjectSession, { slot: number; source: string; missing?: boolean }[]>()
  const validId = (id: unknown): id is string =>
    typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)
  for (const [i, item] of items.entries()) {
    // Count only surviving predecessors. If the selected project fails, this
    // points to the next survivor, or the last preceding tab at the end.
    if (i === selected) current = projects.length
    // Reserve the identity even for unreadable documents. A duplicate
    // must not take over a damaged project's references.
    let subject: Source | undefined
    if (item?.id !== undefined || i >= entries.length) {
      if (!validId(item?.id)) damaged = true
      else if (sources.has(item.id)) {
        const existing = sources.get(item.id)!
        if (existing.tab) delete existing.tab.subject
        delete existing.tab
        damaged = true
      } else {
        subject = { id: item.id }
        sources.set(item.id, subject)
      }
    }
    try {
      const doc = readProject(JSON.stringify(item.doc))
      const tab = session(doc, typeof item.assembly === 'boolean' ? item.assembly : undefined)
      if (i < entries.length) projects.push(tab)
      if (subject) {
        tab.subject = subject
        subject.tab = tab
      }
      if (item.links !== undefined) {
        if (!Array.isArray(item.links) || item.links.length > 32) damaged = true
        else pending.set(tab, item.links)
      }
    } catch {
      damaged = true
    }
  }
  for (const [tab, links] of pending) {
    const seen = new Set<number>()
    for (const item of links) {
      const slot = item?.slot
      const saved = Number.isSafeInteger(slot) ? tab.doc.components?.[slot - 1] : undefined
      if (
        !saved ||
        seen.has(slot) ||
        !validId(item?.source) ||
        (item.missing !== undefined && typeof item.missing !== 'boolean')
      ) {
        damaged = true
        delete tab.links
        break
      }
      seen.add(slot)
      const persistent = (!item.missing && sources.get(item.source)) || { id: item.source }
      if (!persistent.tab && !item.missing) damaged = true
      // Saved links begin suspended until BloodUI validates the entire
      // graph and the saved copies are compared with their sources.
      tab.links ??= []
      tab.links.push({ slot, saved, persistent, paused: true })
    }
  }
  if (!projects.length) throw new Error('No valid projects could be restored.')
  return { projects, current: Math.min(current, projects.length - 1), damaged }
}

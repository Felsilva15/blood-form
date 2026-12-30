import { readProject, type Project } from './project.ts'
import type { Viewport } from './viewport'

export type Snapshot = { doc: Project; index: number; assembly: boolean }
type Pose = ReturnType<Viewport['pose']>
export type ProjectSession = Snapshot & {
  undo: Snapshot[]
  redo: Snapshot[]
  pose?: Pose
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

// Keep the active v1 document at the root for older readers. A single storage
// write commits the tab order, active index and inactive documents together.
// Downloaded .bloodform files still contain only the selected project.
export function serializeProjects(projects: ProjectSession[], current: number) {
  const { doc, assembly } = projects[current]
  if (projects.length === 1) return JSON.stringify(doc)
  const others = projects.filter((_, i) => i !== current).map(({ doc, assembly }) => ({ doc, assembly }))
  return JSON.stringify({ ...doc, openTabs: { current, assembly, others } })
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
  entries.splice(selected, 0, { doc: document, assembly: openTabs?.assembly })

  const projects: ProjectSession[] = []
  let damaged = !validOrder
  let current = 0
  for (const [i, item] of entries.entries()) {
    // Count only surviving predecessors. If the selected project fails, this
    // points to the next survivor, or the last preceding tab at the end.
    if (i === selected) current = projects.length
    try {
      const doc = readProject(JSON.stringify(item.doc))
      projects.push(session(doc, typeof item.assembly === 'boolean' ? item.assembly : undefined))
    } catch {
      damaged = true
    }
  }
  if (!projects.length) throw new Error('No valid projects could be restored.')
  return { projects, current: Math.min(current, projects.length - 1), damaged }
}

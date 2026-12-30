import type { Engine } from './engine.ts'
import { assemblyComponent, readProject, type ComponentPart } from './project.ts'
import { withArchived, type ProjectSession, type Snapshot, type TabLink } from './project-session.ts'

// A closed tab may remain in a history frame. An object reference can never
// bind to the next occupant of its index or a document with the same name.
export function sourceTab(projects: ProjectSession[], link?: TabLink) {
  const source = link?.persistent?.tab ?? link?.source?.deref()
  return source ? projects.indexOf(source) : -1
}
export function changeLink(
  links: TabLink[] | undefined,
  slot: number,
  source?: ProjectSession,
  saved?: ComponentPart,
  keep = false,
) {
  const next = links?.filter((link) => link.slot !== slot) ?? []
  if (source && saved) {
    if (keep) {
      const persistent = (source.subject ??= { id: crypto.randomUUID(), tab: source })
      next.push({ slot, persistent, saved })
    } else next.push({ slot, source: new WeakRef(source), saved })
  }
  return next
}

type Render = (region: string, state: object) => string
type LinkPlan = {
  error: string
  deferred: boolean
  steps: { tab: number; updates: { slot: number; source: number }[] }[]
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

// A saved source can change while its consumer is closed. Report the
// difference until the user explicitly accepts a new copy. Do not refresh
// from file names, tab positions or a partially restored graph.
export function checkSavedLinks(render: Render, projects: ProjectSession[], reopened?: ProjectSession) {
  if (!projects.some((tab) => tab.links?.some((link) => link.persistent))) return
  planLinks(render, projects, 0)
  for (const tab of reopened ? [reopened] : withArchived(projects)) {
    for (const link of tab.links ?? []) {
      const source = link.persistent?.tab
      if (!source) continue
      try {
        link.paused = !same(assemblyComponent(source.doc), tab.doc.components?.[link.slot - 1])
      } catch {
        link.paused = true
      }
    }
  }
}

// Send only the current graph to BloodUI. A proposed undo or link can be
// checked against the current tabs before altering either history stack.
export function planLinks(
  render: Render,
  projects: ProjectSession[],
  selected: number,
  proposed?: Snapshot,
): LinkPlan {
  const all = withArchived(projects, selected, proposed)
  const link_tabs = all.map((tab, i) => {
    const { doc, links } = i === selected && proposed ? proposed : tab
    const edges = (links ?? []).flatMap((link) => {
      const source = sourceTab(all, link)
      if (source < 0) return []
      const assembly = Boolean(all[source].doc.instances.length)
      const changed =
        !!link.paused ||
        !same(link.saved, doc.components?.[link.slot - 1]) ||
        assembly !== Boolean(link.saved.instances)
      return [{ source, slot: link.slot, changed }]
    })
    return {
      slots: doc.components?.length ?? 0,
      redo: !!tab.redo.length,
      closed: i >= projects.length,
      edges,
    }
  })
  const plan: LinkPlan = JSON.parse(render('live-links', { selected, link_tabs }))
  if (plan.error) throw new Error(plan.error)
  return plan
}

export function captureTab(engine: Engine, tab: ProjectSession) {
  const source = assemblyComponent(tab.doc)
  if (!engine.build(source.features, source.instances, source.components, source.material))
    throw new Error('Choose a component with an active solid.')
  return source
}

// Execute each planned destination as one validated transaction. Keep every
// earlier snapshot and camera intact. A failed source cannot feed stale
// data into the rest of the graph.
export function refreshTabs(render: Render, engine: Engine, projects: ProjectSession[], selected: number) {
  if (!projects.some((tab) => tab.links?.some((link) => sourceTab(projects, link) === selected))) return ''
  const plan = planLinks(render, projects, selected)
  const changed = new Set([selected])
  const sources = new Map<number, ComponentPart>()
  let issue = plan.deferred
    ? 'A linked update is paused. Resolve local edits or redo history before refreshing.'
    : ''
  for (const step of plan.steps) {
    const tab = projects[step.tab]
    const components = tab.doc.components!.slice()
    let links = tab.links
    let edited = false
    try {
      for (const { slot, source } of step.updates) {
        if (!changed.has(source)) continue
        const snapshot = sources.get(source) ?? captureTab(engine, projects[source])
        sources.set(source, snapshot)
        if (same(snapshot, components[slot - 1])) continue
        components[slot - 1] = snapshot
        links = changeLink(
          links,
          slot,
          projects[source],
          snapshot,
          !!links?.find((link) => link.slot === slot)?.persistent,
        )
        edited = true
      }
      if (!edited) continue
      const doc = { ...tab.doc, components }
      readProject(JSON.stringify({ ...doc, start_in_assembly: true }))
      engine.build(doc.features, doc.instances, components, doc.material)
      tab.undo.push({ doc: tab.doc, index: tab.index, assembly: tab.assembly, links: tab.links })
      if (tab.undo.length > 80) tab.undo.shift()
      tab.doc = doc
      tab.links = links
      changed.add(step.tab)
    } catch {
      issue = 'A linked component could not be updated. The last valid copy was kept in ' + tab.doc.name + '.'
    }
  }
  return issue
}

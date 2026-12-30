import { readProject, type Project } from './project'

// Explicit opens and saves create recent copies. Recovery keeps the previous
// document in this tab, independently of the editor's current autosave.
const recentKey = 'bloodform:recent:1'
const recoveryKey = 'bloodform:recovery:1'
type Entry = { doc: Project; assembly: boolean; time: number }

function loadEntries(session: boolean): Entry[] {
  try {
    const raw = session ? sessionStorage.getItem(recoveryKey) : localStorage.getItem(recentKey)
    if (!raw) return []
    const entries = JSON.parse(raw)
    if (!Array.isArray(entries)) return []
    return entries.slice(0, session ? 1 : 6).flatMap((item) => {
      try {
        const doc = readProject(JSON.stringify(item.doc))
        if (!Number.isFinite(item.time)) return []
        return [{ doc, assembly: item.assembly === true, time: item.time }]
      } catch {
        return []
      }
    })
  } catch {
    return []
  }
}

function storeRecent() {
  try {
    // Leave room for the active document even on small storage quotas.
    let copies = recent
    while (copies.length && JSON.stringify(copies).length > 1_250_000) copies = copies.slice(0, -1)
    localStorage.setItem(recentKey, JSON.stringify(copies))
  } catch {
    // File downloads and the in-memory list still work without browser storage.
  }
}

export let recent = loadEntries(false)
export let recovery: Entry | undefined = loadEntries(true)[0]

export function remember(doc: Project, assembly: boolean) {
  const entry = { doc: structuredClone(doc), assembly, time: Date.now() }
  recent = [entry, ...recent.filter((old) => old.doc.name !== doc.name)].slice(0, 6)
  storeRecent()
}

export function keepPrevious(doc: Project, assembly: boolean) {
  if (!doc.features.length && !doc.instances.length) return
  recovery = { doc: structuredClone(doc), assembly, time: Date.now() }
  try {
    sessionStorage.setItem(recoveryKey, JSON.stringify([recovery]))
  } catch {
    // The in-memory recovery copy remains available for this session.
  }
}

export function forgetDocument(name: string) {
  recent = recent.filter((entry) => entry.doc.name !== name)
  storeRecent()
  recovery = undefined
  try {
    sessionStorage.removeItem(recoveryKey)
  } catch {}
}

import type { CamJob, CamLayout, CamPlan, Engine } from './engine.ts'
import type { Feature, Manufacturing, Project, StationResult } from './project.ts'

// IDs travel with the feature through reordering. A copy must receive its own
// identity. Persist the pins in the same transaction as the checked job.
export function pinTargets(job: CamJob, rows: Feature[]) {
  // Reserve all named cuts on first attachment so later use of another
  // existing cut in a continuation doesn't change the parent's CAD digest.
  if (job.operations.some((op) => op.target)) {
    for (const row of rows) if (row.cut && row.name) row.cam_id ??= crypto.randomUUID()
  }
  for (const op of job.operations) {
    if (!op.target || op.source_id) continue
    const matches = rows.filter((f) => f.name === op.target)
    if (matches.length === 1) op.source_id = matches[0].cam_id ??= crypto.randomUUID()
  }
}
export function setupList(p: Project) {
  return p.manufacturing ? [p.manufacturing, ...(p.otherSetups ?? [])] : []
}
export function activateSetup(p: Project, i: number) {
  const all = setupList(p)
  if (!all[i]) throw Error('Setup is no longer available.')
  const [manufacturing] = all.splice(i, 1)
  return { ...p, manufacturing, otherSetups: all }
}
export function saveSetup(p: Project, setup: Manufacturing, features: Feature[], add: boolean): Project {
  const otherSetups = add ? setupList(p) : p.otherSetups
  if (otherSetups && otherSetups.length > 15) throw Error('A project can contain up to 16 setups.')
  return { ...p, features, manufacturing: setup, ...(otherSetups?.length ? { otherSetups } : {}) }
}
export function stationResults(layout: CamLayout, result: CamPlan): StationResult[] {
  return layout.keys.map((key, i) => {
    const event = result.tooling.find((t) => t.op === i)
    const removed = result.checkpoints.find((t) => t.op === i)?.removed
    return {
      key,
      moveCount: event ? event.end_at - event.at : 0,
      ...(removed === undefined ? {} : { removed }),
    }
  })
}
// A continuation replays the parent's exact operations in the same frame.
// No sampled heights are treated as independent or trusted starting stock.
export function checkStock(engine: Engine, p: Project, parent: Manufacturing['parent'], layout: CamLayout) {
  while (parent) {
    const { id, count, key } = parent
    const src = setupList(p).find((s) => s.id === id)
    if (!src || layout.keys[count - 1] !== key)
      throw Error('Inherited stock changed. Start a new continuation from the source setup.')
    const base = engine.camLayout(engine.readCamJob(src.job), p.features, src.part)
    if (base.keys.length !== count || base.keys.at(-1) !== key)
      throw Error('Source setup changed. Recreate this stock continuation.')
    parent = src.parent
  }
}
export function describeSetup(
  engine: Engine,
  p: Project,
  s: Manufacturing,
  index: number,
  draft?: { job: CamJob; layout: CamLayout; stations?: StationResult[] },
) {
  const label = s.name || 'Setup ' + (index + 1)
  try {
    const job = draft?.job ?? engine.readCamJob(s.job)
    const layout = draft?.layout ?? engine.camLayout(job, p.features, s.part)
    const stations = draft?.stations ?? s.stations
    let valid = true
    try {
      checkStock(engine, p, s.parent, layout)
    } catch {
      valid = false
    }
    const rows = job.operations.map((op, i) => {
      const pin = op.source_id
      const lost = !!pin && !p.features.some((f) => f.cam_id === pin && f.name === op.target && !f.hidden)
      const current = valid && !lost && stations?.[i]?.key === layout.keys[i]
      return {
        label: op.target || op.kind,
        tool: op.tool_id ?? 0,
        lost,
        current,
        off: !!op.suppressed,
        moves: current ? stations![i].moveCount : 0,
      }
    })
    const frame = job.machine + ' · ' + (job.placement?.side ?? (s.part ? 'CAD' : 'stock'))
    const status = !valid
      ? 'Stock stale'
      : rows.some((r) => r.lost)
        ? 'Rebind'
        : !stations
          ? 'Unchecked'
          : rows.every((r) => r.current)
            ? 'Inputs match'
            : 'Stale'
    const history = (s.records ?? []).map(
      (r) =>
        r.revision.slice(0, 8) +
        ' · ' +
        r.moveCount +
        ' moves · ' +
        (r.reviewed ? 'Reviewed' : 'Generated') +
        ' · ' +
        r.warnings +
        ' warnings' +
        (!valid || r.revision !== layout.keys.at(-1) ? ' · Historical' : ''),
    )
    return { label, frame, status, rows, history }
  } catch {
    return { label, status: 'Unavailable', frame: 'Review inputs', rows: [] }
  }
}

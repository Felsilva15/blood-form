import type { Viewport } from './viewport'
import type { CamJob, CamLayout, CamPlan, Engine, CamFrame, CamIncident } from './engine'
import type { Project } from './project'
import { el, render } from './panels'
import { describeSetup, setupList, stationResults, checkStock } from './workplan'
import { modelPoint } from './cam-overlay'
import VerifyWorker from './verify-worker?worker&inline'

export type WorkIntent = { mode?: 'new' | 'continue'; selected?: number; pick?: number }
export function jobTree(engine: Engine, p: Project) {
  const tree = el('job-tree')
  tree.innerHTML = render('work-tree', {
    work_setups: setupList(p).map((s, i) => describeSetup(engine, p, s, i)),
    selected: p.manufacturing?.selected ?? -1,
  })
}
export type WorkspaceHost = {
  view: Viewport
  wasm: ArrayBuffer
  intent: WorkIntent
  restore: () => void
  download: (data: unknown) => void
}
export function openWorkspace(
  host: WorkspaceHost,
  engine: Engine,
  project: Project,
  dialog: HTMLDialogElement,
) {
  const { view, wasm, intent } = host
  const source = project.manufacturing
  const saved = intent.mode ? undefined : source
  const rows = project.features.map((f) => ({ ...f }))
  const doc = { ...project, features: rows }
  const all = setupList(doc)
  const parent =
    intent.mode === 'continue'
      ? { id: source!.id!, count: source!.stations!.length, key: source!.stations!.at(-1)!.key }
      : saved?.parent
  let label = saved?.name || 'Setup ' + (intent.mode ? all.length + 1 : 1)
  let worker: Worker | undefined
  let checked = ''
  let last: CamLayout | undefined
  let current: CamJob | undefined
  let selected = 0
  const tree = el('job-tree')
  const clean = () => {
    worker?.terminate()
    worker = undefined
    view.camOverlay = undefined
    view.request()
    // The revision is checked again when saving an acknowledgment.
  }
  const previousDims = view.dims
  view.dims = false
  const home = dialog.parentElement!
  const close = () => {
    view.dims = previousDims
    home.append(dialog)
    view.camPick = undefined
    clean()
    dialog.classList.remove('job-dock', 'expanded-review', 'overlay-off')
    document.body.classList.remove('editing-job')
    tree.onclick = null
    host.restore()
  }
  dialog.addEventListener('close', close, { once: true })
  document.querySelector('main')!.append(dialog)
  dialog.classList.add('job-dock')
  document.body.classList.add('editing-job')
  function draw(job: CamJob, part: boolean, index: number, report?: CamPlan) {
    current = job
    selected = index
    const op = job.operations[index]
    const candidate = rows.findIndex((f) => !!op?.target && f.name === op.target && !f.hidden)
    const row = op?.source_id && rows[candidate]?.cam_id !== op.source_id ? -1 : candidate
    const layout = engine.camLayout(job, rows, part)
    last = layout
    const lost = !!op?.source_id && row < 0
    const hint = el('pick-hint')
    hint.textContent = lost
      ? candidate >= 0
        ? 'Replacement highlighted. Check the geometry and confirm Rebind.'
        : 'Target lost. Pick a replacement in the model.'
      : row >= 0
        ? 'Linked · ' + rows[row].name + ' · Pick a cut to change the target.'
        : layout.aligned
          ? 'Stock overlay · local coordinates in mm.'
          : 'Pick a cut in the model or place manual stock in Setup.'
    hint.classList.toggle('lost', lost)
    view.setPicks(candidate < 0 ? [] : [{ id: candidate }])
    view.camOverlay = {
      layout,
      job,
      row: candidate,
      report,
      at: report ? report.path.moves.length - 1 : undefined,
    }
    view.request()
    const stations = report ? stationResults(layout, report) : saved?.stations
    const item = { ...saved, version: 1 as const, name: label, part, job: JSON.stringify(job), parent }
    tree.innerHTML = render('work-tree', {
      query: 'edit',
      selected: index,
      work_setups: [describeSetup(engine, doc, item, 0, { job, layout, stations })],
    })
    return layout
  }
  function failed(issue: CamIncident) {
    if (!view.camOverlay) return
    view.camOverlay.incident = issue
    view.request()
    const target = el('job-events')
    target.innerHTML = render('work-diagnostics', {
      query: 'failed',
      names: [
        'Operation ' +
          (issue.op + 1) +
          ' · Move ' +
          issue.at +
          ' · ' +
          issue.pair +
          (issue.fixture ? ' ' + issue.fixture : ''),
        'Segment end · ' + [issue.x, issue.y, issue.z].join(', ') + ' mm',
      ],
    })
    target.onclick = (e) => {
      const action = (e.target as Element).closest<HTMLElement>('[data-work]')?.dataset.work
      if (action === 'record')
        return host.download({
          simulationOnly: true,
          status: 'blocked',
          event: issue,
          coordinates: 'segment endpoint in stock mm',
          operation: issue.op + 1,
          message: el('cam-manager-error').textContent,
        })
      if (action !== 'locate') return
      if (!last?.aligned) return
      view.target.copy(modelPoint(last, issue))
      view.request()
    }
    target.scrollIntoView({ block: 'nearest' })
  }
  function review(job: CamJob, report: CamPlan, attached: boolean, historical: boolean) {
    const target = el('job-events')
    const sheet = report.setup
    if (!sheet) return
    if (!historical) draw(job, attached, selected, report)
    const names = [
      report.columns
        ? report.columns + ' × ' + report.rows + ' cells · ±' + report.uncertainty.toFixed(3) + ' mm XY'
        : 'Annular stock',
      'Tool ' +
        report.tooling.map((t) => t.tool_id).join(' → ') +
        ' · ' +
        (job.fixtures?.length ?? 0) +
        ' fixtures',
      ...Array.from(new Set(report.tooling.map((t) => t.tool_id))).map((id) => {
        const tool = job.tools?.find((t) => t.id === id) ?? job.tool
        return (
          'T' +
          id +
          ' · Ø' +
          tool.diameter +
          ' mm · ' +
          (tool.holder_diameter && tool.holder_length
            ? 'holder Ø' + tool.holder_diameter + ' × ' + tool.holder_length + ' mm'
            : 'holder unmodeled')
        )
      }),
      sheet.checks,
      'Machine bodies and retention unchecked.',
      ...report.warnings,
    ]
    if (report.clearance_min >= 0)
      names.push(
        'Closest recorded gap · ' +
          report.clearance_min.toFixed(3) +
          ' mm · move ' +
          report.clearance_move +
          ' · ' +
          report.clearance_pair,
      )
    let state = ''
    const status = (query: string, extra: string[] = []) => {
      state = query
      target.innerHTML = render('work-diagnostics', { query, names: [...extra, ...names] })
    }
    status(historical ? 'historical' : 'pending')
    target.onclick = (e) => {
      const action = (e.target as Element).closest<HTMLElement>('[data-work]')?.dataset.work
      if (action === 'record')
        return host.download({
          simulationOnly: true,
          revision: sheet.revision,
          state,
          coverage: names,
          limits: sheet.limits,
          frame: sheet.frame,
          grid: { columns: report.columns, rows: report.rows, uncertainty: report.uncertainty },
          minimumGap:
            report.clearance_min < 0
              ? null
              : {
                  mm: report.clearance_min,
                  move: report.clearance_move,
                  pair: report.clearance_pair,
                  endpoint: report.path.moves[report.clearance_move],
                },
        })
      if (action === 'stop') {
        worker?.terminate()
        worker = undefined
        status('incomplete')
      }
      if (action === 'verify') {
        checked = ''
        status('running')
        const run = (worker = new VerifyWorker())
        const finish = (error?: string) => {
          if (worker !== run) return
          run.terminate()
          worker = undefined
          if (error) status('incomplete', [error])
          else status('done')
        }
        run.onerror = () => finish('Replay worker failed.')
        run.onmessage = ({ data }) =>
          finish(data.error || (data.revision !== sheet.revision ? 'Revision changed.' : undefined))
        run.postMessage({
          wasm,
          packet: JSON.stringify({
            job: JSON.stringify(job),
            features: attached ? rows : [],
            path: report.path,
            revision: sheet.revision,
          }),
        })
      }
      if (action === 'ack' && state === 'done') {
        checked = sheet.revision
        status('accepted', ['Save setup to keep this acknowledgment.'])
      }
    }
  }
  return {
    rows,
    saved,
    parent,
    initial: intent.mode === 'continue' ? source : saved,
    draw,
    review,
    failed,
    label: () => label,
    rename: (s: string) => {
      label = s.trim().slice(0, 64) || label
    },
    stop: () => {
      clean()
      const pane = document.getElementById('job-events')
      if (pane) pane.replaceChildren()
    },
    frame: (frame: CamFrame | undefined, at: number, mode?: string) => {
      if (view.camOverlay?.report) {
        Object.assign(view.camOverlay, { frame, at, mode })
        view.request()
      }
    },
    validate: (job: CamJob, part: boolean, index: number) => {
      const layout = draw(job, part, index)
      if (parent && job.operations.length <= parent.count)
        throw Error('Append a new operation after the inherited stock.')
      checkStock(engine, doc, parent, layout)
      return layout
    },
    record: (result: CamPlan, layout: CamLayout) => {
      const revision = layout.keys.at(-1)!
      const records = [
        ...(saved?.records ?? []),
        {
          revision,
          moveCount: result.path.moves.length - 1,
          warnings: result.warnings.length,
          reviewed: !!checked && result.setup?.revision === checked,
        },
      ].slice(-8)
      return { name: label, stations: stationResults(layout, result), records, parent, selected }
    },
    listen: (dispatch: (action: string) => void) => {
      tree.onclick = (e) => {
        const cmd = (e.target as Element).closest<HTMLElement>('[data-work]')?.dataset.work
        if (cmd?.startsWith('op:')) dispatch('select:' + cmd.slice(3))
      }
      view.camPick = (i: number) => {
        try {
          if (i < 0 || !current) return
          const target = dialog.querySelector<HTMLSelectElement>('select[name=target]')
          const name = rows[i]?.name
          if (target && name && Array.from(target.options).some((o) => o.value === name)) {
            target.value = name
            dispatch('switch-target')
            return
          }
          const cut = engine.camTargets(rows).targets.findIndex((t) => t.target === name && !t.error)
          if (cut >= 0) dispatch('link-cut:' + cut)
          else el('cam-manager-error').textContent = 'Choose a supported pocket or hole on this plate.'
        } catch (error) {
          el('cam-manager-error').textContent = (error as Error).message
        }
      }
      if (intent.pick !== undefined) view.camPick(intent.pick)
    },
  }
}

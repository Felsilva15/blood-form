import './cam.css'
import { drawCamPreview } from './cam-preview'
import type { CamJob, CamPlan, Engine, Part } from './engine'
import { initIcons } from './icons'
import { el, render } from './panels'
import type { Manufacturing, Project } from './project'
import { connectSetup } from './cam-setup'
import { openWorkspace, type WorkspaceHost } from './cam-workspace'
import type { Feature } from './project'

type Settings = Record<string, string>
type Request = { job: CamJob; part: boolean }

// Keep only the successful inputs for this revision. Replay them with the
// kernel on review so undo history never retains large motion and stock arrays.
const simulations = new WeakMap<Project, Request & { values: Settings }>()

export function lastCamOperation(project: Project) {
  return simulations.get(project)?.values.operation
}

export function camDialog(
  dialog: HTMLDialogElement,
  engine: Engine,
  project: Project,
  cam_box: Part['box'] | undefined,
  operation: string,
  ribbon_tab: string,
  download: (suffix: string, content: string) => void,
  refreshRibbon: () => void,
  persist: (setup: Manufacturing, rows: Feature[]) => void,
  host: WorkspaceHost,
) {
  const desk = operation === 'manager' ? openWorkspace(host, engine, project, dialog) : undefined
  const plan = ({ job, part }: Request) => engine.planCam(job, part ? project.features : undefined)
  const saveReport = (report: CamPlan) => download('-simulation.json', JSON.stringify(report))
  const saveJob = (job: CamJob) => download('-job.json', JSON.stringify(job, null, 2))
  const saved = simulations.get(project)
  if (operation === 'download') return saved && saveReport(plan(saved))
  if (operation === 'job-download') return saved && saveJob(saved.job)

  let release: (() => void) | undefined
  const stop = () => {
    release?.()
    release = undefined
    desk?.stop()
  }

  function preview(job: CamJob, report: CamPlan, attached = false, historical = false) {
    const { cut_mm, rapid_mm, feed_minutes, removed, remaining, rest_mm3, max_rest, path } = report
    const total = path.moves.length - 1
    const pane = dialog.querySelector<HTMLElement>('.cam-preview')!
    const {
      setup,
      tooling,
      checkpoints,
      clearance_min,
      clearance_pair,
      clearance_move,
      uncertainty,
      warnings,
      comparison,
      overcut_mm3,
      max_overcut,
      unknown_cells,
      removed_min,
      removed_max,
    } = report
    const details = {
      document_name: historical ? 'Imported review' : project.name,
      query: historical ? 'historical' : '',
      name: new Date().toISOString(),
      cam_summary: {
        moves: path.moves.length,
        cut_mm,
        rapid_mm,
        feed_minutes,
        removed,
        remaining,
        rest_mm3,
        max_rest,
      },
      cam_review: setup
        ? {
            setup,
            tooling,
            engagement: report.engagement,
            surface: report.surface,
            turning_grip: report.turning_grip,
            turning_bound: report.turning_bound,
            checkpoints: checkpoints.map(({ op, at, removed }) => ({ op, at, removed })),
            clearance_min,
            clearance_pair,
            clearance_move,
            uncertainty,
            warnings,
            comparison,
            overcut_mm3,
            max_overcut,
            unknown_cells,
            removed_min,
            removed_max,
          }
        : undefined,
    }
    pane.innerHTML = render('cam-preview', details)
    desk?.review(job, report, attached, historical)
    initIcons()
    const canvas = el('cam-canvas') as HTMLCanvasElement
    const slider = el('cam-step') as HTMLInputElement
    const play = el('cam-play')
    const position = el('cam-position')
    const display = pane.querySelector<HTMLSelectElement>('#cam-display')
    const paint = () => {
      const index = slider.valueAsNumber
      const { kind, x, y, z } = path.moves[index]
      const frame = setup ? engine.camFrame(job, report, index) : undefined
      position.textContent = render('cam-position', {
        cam_move: { index, total, kind, x, y, z, op: frame?.op, tool_id: frame?.tool.id },
      })
      drawCamPreview(canvas, job, report, index, frame, display?.value)
      if (!historical) desk?.frame(frame, index, display?.value)
    }
    let timer: number | undefined
    function pause() {
      window.clearInterval(timer)
      timer = undefined
      play.textContent = render('cam-play', { playback: 'paused' })
    }
    // At either endpoint a user can grab the slider without changing its
    // value. Pause there too, before the timer advances the next frame.
    slider.onpointerdown = pause
    slider.onkeydown = (event) => {
      if (['Home', 'End', 'PageUp', 'PageDown'].includes(event.key) || event.key.startsWith('Arrow')) pause()
    }
    slider.oninput = () => {
      pause()
      paint()
    }
    play.onclick = () => {
      if (timer !== undefined) return pause()
      if (slider.valueAsNumber === total) slider.valueAsNumber = 1
      paint()
      play.textContent = render('cam-play', { playback: 'playing' })
      // Scrub by move index. The preview makes no assumptions about rapid speed.
      timer = window.setInterval(() => {
        slider.valueAsNumber = Math.min(total, slider.valueAsNumber + Math.ceil(total / 400))
        paint()
        if (slider.valueAsNumber === total) pause()
      }, 50)
    }
    if (display && setup) {
      const jump = el('cam-jump') as HTMLSelectElement
      function seek(at: number) {
        pause()
        slider.valueAsNumber = at
        paint()
      }
      el('cam-prev').onclick = () => seek(slider.valueAsNumber - 1)
      el('cam-next').onclick = () => seek(slider.valueAsNumber + 1)
      display.onchange = () => seek(slider.valueAsNumber)
      jump.onchange = () => {
        if (jump.value) seek(Number(jump.value))
        jump.value = ''
      }
      const packet = pane.querySelector<HTMLButtonElement>('#cam-review-export')
      if (packet && !historical)
        packet.onclick = () =>
          download(
            '-review.json',
            JSON.stringify({
              job: JSON.stringify(job),
              features: attached ? (desk?.rows ?? project.features) : [],
              path,
              revision: setup.revision,
            }),
          )
      el('cam-review-sheet').onclick = () => download('-setup.html', render('cam-sheet', details))
    }
    const pilot = pane.querySelector<HTMLInputElement>('#pilot-file')
    if (pilot) {
      const note = el('pilot-status')
      let selection = 0
      const inspect = async (file?: File) => {
        const current = ++selection
        note.replaceChildren()
        try {
          if (file && file.size > 8000000) throw new Error('File exceeds 8 MB.')
          const source = file
            ? new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer())
            : undefined
          if (current !== selection || !pilot.isConnected || !dialog.open) return
          const result = engine.pilotCam(job, attached ? (desk?.rows ?? project.features) : [], source)
          note.innerHTML = render('pilot-feedback', {
            query: file ? 'verified' : 'export',
            values: {
              loads: String(result.loads),
              events: String(result.events),
              drift: String(result.drift),
            },
          })
          const receipt = note.querySelector<HTMLButtonElement>('#pilot-receipt')
          if (receipt)
            receipt.onclick = () =>
              download('-axis-verification.json', JSON.stringify(result.receipt, null, 2))
          if (!file) download('-axes.bfsim', result.file)
        } catch (error) {
          if (current === selection) note.textContent = error instanceof Error ? error.message : String(error)
        } finally {
          if (current === selection) pilot.value = ''
        }
      }
      el('pilot-export').onclick = () => inspect()
      el('pilot-verify').onclick = () => pilot.click()
      pilot.onchange = () => {
        if (pilot.files?.[0]) void inspect(pilot.files[0])
      }
    }
    el('cam-download').onclick = () => saveReport(report)
    el('cam-job-download').onclick = () => saveJob(job)
    const size = new ResizeObserver(paint)
    const theme = new MutationObserver(paint)
    size.observe(canvas)
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    release = () => {
      pause()
      size.disconnect()
      theme.disconnect()
    }
    paint()
    if (desk) pane.scrollIntoView({ block: 'nearest' })
    else if (pane.getBoundingClientRect().bottom > dialog.getBoundingClientRect().bottom) {
      pane.scrollIntoView({ block: 'nearest' })
    }
  }

  if (operation === 'manager') {
    dialog.addEventListener('close', stop, { once: true })
    try {
      return connectSetup(
        dialog,
        engine,
        project,
        ribbon_tab,
        persist,
        saveJob,
        stop,
        preview,
        desk!,
        host.intent.selected,
      )
    } catch (error) {
      if (dialog.open) dialog.close()
      else dialog.dispatchEvent(new Event('close'))
      throw error
    }
  }

  function show(values: Settings) {
    stop()
    dialog.innerHTML = render('cam', { cam_box, values })
    initIcons()
    const form = el('cam-form') as HTMLFormElement
    const selector = el('cam-operation') as HTMLSelectElement
    const alert = el('cam-error')
    const clear = () => {
      alert.textContent = ''
      if (!release) return
      stop()
      dialog.querySelector('.cam-preview')!.innerHTML = render('cam-preview')
      initIcons()
    }
    el('cancel').onclick = () => dialog.close()
    selector.onchange = () => {
      show({ operation: selector.value })
      el('cam-operation').focus()
    }
    form.oninput = clear
    form.onsubmit = (event) => {
      event.preventDefault()
      clear()
      const values = Object.fromEntries(new FormData(form)) as Settings
      try {
        const request: Request | { error: string } = JSON.parse(render('cam-job', { cam_box, values }))
        if ('error' in request) throw new Error(request.error)
        preview(request.job, plan(request))
        simulations.set(project, { ...request, values })
      } catch (error) {
        clear()
        alert.textContent = (error as Error).message
      }
    }
  }

  const review = operation === 'review' || operation === 'play'
  if (review && !saved) return
  const report = review && saved ? plan(saved) : undefined
  const key = operation || render('cam-operation', { cam_box, ribbon_tab, cam_last: saved?.values.operation })
  show(saved && (review || saved.values.operation === key) ? saved.values : { operation: key })
  function close() {
    // Command search can close and reopen the shared dialog in the same turn.
    if (dialog.open) return
    dialog.removeEventListener('close', close)
    stop()
    if (saved?.values.operation !== lastCamOperation(project)) refreshRibbon()
  }
  dialog.addEventListener('close', close)
  dialog.showModal()
  dialog.scrollTop = 0
  if (saved && report) {
    preview(saved.job, report)
    if (operation === 'play') el('cam-play').click()
  }
}

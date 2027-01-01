import type { CamJob, CamPlan, Engine } from './engine'
import type { Manufacturing, Project, SetupRevision, Feature } from './project'
import type { openWorkspace } from './cam-workspace'
import { cachePath, savedPath } from './cam-cache'
import { pinTargets } from './workplan'
import { initIcons } from './icons'
import { el, render } from './panels'

type Snapshot = { job: CamJob; selected: number }
type FormView = Snapshot & { html: string; part: boolean; error: string; recipe: string }

// BloodUI owns the form and edits. This adapter transports form events,
// snapshots for undo/redo and the selected project's document and files.
export function connectSetup(
  dialog: HTMLDialogElement,
  engine: Engine,
  project: Project,
  ribbon_tab: string,
  persist: (setup: Manufacturing, rows: Feature[]) => void,
  download: (job: CamJob) => void,
  stop: () => void,
  preview: (job: CamJob, report: CamPlan, attached: boolean, historical?: boolean) => void,
  desk: ReturnType<typeof openWorkspace>,
  initialIndex?: number,
) {
  const recipeKey = 'bloodform:cam-recipes:1'
  const recipes = new Map<string, string>()
  try {
    const records: unknown = JSON.parse(localStorage.getItem(recipeKey) ?? '[]')
    if (Array.isArray(records))
      for (const row of records) {
        if (Array.isArray(row) && typeof row[0] === 'string' && typeof row[1] === 'string')
          recipes.set(row[0], row[1])
      }
  } catch {
    // Local storage may be unavailable in private browsing. File exchange remains usable.
  }
  const cam_targets = (() => {
    try {
      return engine.camTargets(project.features)
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) }
    }
  })()
  const undo: Snapshot[] = []
  const redo: Snapshot[] = []
  const saved = desk.saved
  const id = saved?.id ?? crypto.randomUUID()
  let lastValid = saved?.lastValid
  function revision(current?: SetupRevision) {
    const notice: { html: string; invalidate: boolean } = JSON.parse(
      render('cam-revision', { setup_id: id, last_valid: lastValid, current_revision: current }),
    )
    el('cam-revision').innerHTML = notice.html
    return notice.invalidate
  }
  function display(
    query: string,
    snapshot?: Snapshot,
    values?: Record<string, FormDataEntryValue>,
  ): FormView {
    const cam_recipes = Array.from(recipes.keys())
    const recipe =
      query === 'load-recipe' ? recipes.get(cam_recipes[Number(values?.recipe_index)]) : undefined
    return JSON.parse(
      render('cam-manager', {
        cam_targets,
        name: desk.label(),
        setup_id: saved?.stations?.length ? id : '',
        cam_recipes,
        cam_recipe: recipe ? engine.readCamJob(recipe) : undefined,
        query,
        ribbon_tab,
        cam_plan: snapshot?.job,
        selected: snapshot?.selected ?? 0,
        can_undo: undo.length > 0,
        can_redo: redo.length > 0,
        values,
      }),
    )
  }
  const message = (error: unknown) => {
    el('cam-manager-error').textContent = error instanceof Error ? error.message : String(error)
  }
  let route: (action: string) => void
  let request = 0
  function mount(view: FormView) {
    stop()
    const { job, selected, html } = view
    const snapshot = { job, selected }
    const previous = dialog.querySelector('.setup-editor')?.scrollTop ?? 0
    dialog.innerHTML = html
    initIcons()
    const form = el('cam-manager-form') as HTMLFormElement
    const picker = el('cam-import') as HTMLInputElement
    const editor = form.querySelector('.setup-editor')!
    editor.scrollTop = previous
    revision(engine.camRevision(job, desk.rows, view.part))
    try {
      desk.draw(job, view.part, selected)
    } catch (error) {
      message(error)
    }
    const formValues = () => {
      const values = Object.fromEntries(new FormData(form))
      delete values['']
      return values
    }
    function clear() {
      request++
      stop()
      dialog.querySelector('.cam-preview')!.innerHTML = render('cam-preview')
      el('cam-manager-error').textContent = ''
      initIcons()
    }
    function remember() {
      undo.push(snapshot)
      if (undo.length > 32) undo.shift()
      redo.length = 0
    }
    const reviewPicker = el('cam-review-file') as HTMLInputElement
    reviewPicker.onchange = async () => {
      const file = reviewPicker.files?.[0]
      if (!file) return
      clear()
      try {
        if (file.size > 16777216) throw new Error('CAM data limit exceeded.')
        const verified = engine.openReview(await file.text())
        if (!form.isConnected || !dialog.open) return
        if (!verified.setup) throw new Error('Choose a review packet with setup information.')
        preview(verified.setup.job, verified, false, true)
      } catch (error) {
        if (form.isConnected) message(error)
      } finally {
        reviewPicker.value = ''
      }
    }
    picker.onchange = async () => {
      const file = picker.files?.[0]
      if (!file) return
      try {
        if (file.size > 1048576) throw new Error('CAM data limit exceeded.')
        const imported = engine.readCamJob(await file.text())
        if (!dialog.open || !form.isConnected) return
        remember()
        mount(display('open', { job: imported, selected: 0 }))
      } catch (error) {
        if (form.isConnected) message(error)
        picker.value = ''
      }
    }
    async function dispatch(action: string) {
      try {
        if (action === 'toggle-path') {
          dialog.classList.toggle('overlay-off')
          return
        }
        if (action === 'toggle-review') {
          dialog.classList.toggle('expanded-review')
          return
        }
        if (action === 'close') return dialog.close()
        if (action === 'import') return picker.click()
        if (action === 'open-review') return reviewPicker.click()
        clear()
        if (action === 'undo' || action === 'redo') {
          const prev = (action === 'undo' ? undo : redo).pop()
          if (prev) {
            ;(action === 'undo' ? redo : undo).push(snapshot)
            mount(display('open', prev))
          }
          return
        }
        const fields = formValues()
        desk.rename(String(fields.setup_label ?? ''))
        const next = display(action, snapshot, fields)
        if (next.error) return message(next.error)
        if (action === 'store-recipe' || action === 'delete-recipe') {
          const updated = new Map(recipes)
          if (action === 'store-recipe')
            updated.set(next.recipe, JSON.stringify(engine.readCamJob(JSON.stringify(next.job))))
          else updated.delete(next.recipe)
          localStorage.setItem(recipeKey, JSON.stringify([...updated]))
          recipes.clear()
          for (const [key, value] of updated) recipes.set(key, value)
          if (JSON.stringify(next.job) !== JSON.stringify(job)) remember()
          mount(display('open', next))
          return
        }
        if (action === 'save' || action === 'generate' || action === 'export' || action === 'restore-path') {
          if (action === 'save' || action === 'generate') pinTargets(next.job, desk.rows)
          const raw = JSON.stringify(next.job)
          const checked = engine.readCamJob(raw)
          if (action === 'export') return download(checked)
          const layout = desk.validate(checked, next.part, next.selected)
          const key = layout.keys.at(-1)!
          if (action === 'restore-path') {
            if (key !== saved?.stations?.at(-1)?.key) throw Error('Inputs changed. Generate a new path.')
            const token = request
            const stored = await savedPath(id + ':' + key).catch(() => undefined)
            if (!form.isConnected || !dialog.open || token !== request) return
            if (!stored)
              throw Error('Path unavailable in this browser. Generate again or open a review packet.')
            const verified = engine.openReview(
              JSON.stringify({
                job: raw,
                features: next.part ? desk.rows : [],
                path: stored.path,
                revision: stored.revision,
              }),
            )
            if (verified.setup?.revision !== stored.revision)
              throw Error('Saved revision changed. Generate a new path.')
            preview(checked, verified, next.part)
            return
          }
          const result = engine.planCam(checked, next.part ? desk.rows : undefined)
          next.job.operations.forEach((op, i) => {
            if (op.source_id && job.operations[i]?.target === op.target)
              job.operations[i].source_id = op.source_id
          })
          lastValid = engine.camRevision(checked, desk.rows, next.part)
          revision(lastValid)
          if (action === 'save') {
            persist(
              { version: 1, job: raw, part: next.part, id, lastValid, ...desk.record(result, layout) },
              desk.rows,
            )
            void cachePath(id + ':' + key, result).catch(() => undefined)
            dialog.close()
          } else preview(checked, result, next.part)
          return
        }
        if (JSON.stringify(next.job) !== JSON.stringify(job)) {
          remember()
          // Render again with the updated availability of undo and redo.
          mount(display(action, snapshot, fields))
        } else mount(next)
      } catch (error) {
        message(error)
        if (error instanceof Error && 'event' in error && error.event)
          desk.failed(error.event as import('./engine').CamIncident)
      }
    }
    route = dispatch
    form.onclick = (event) => {
      const action = (event.target as Element).closest<HTMLElement>('[data-manager]')?.dataset.manager
      if (action) dispatch(action)
    }
    form.onsubmit = (event) => {
      event.preventDefault()
      dispatch('generate')
    }
    form.oninput = () => {
      request++
      try {
        const draft = display('generate', snapshot, formValues())
        const current = draft.error ? undefined : engine.camRevision(draft.job, desk.rows, draft.part)
        if (revision(current)) {
          clear()
          if (current) desk.draw(draft.job, draft.part, draft.selected)
        } else el('cam-manager-error').textContent = ''
      } catch (error) {
        clear()
        revision()
        message(error)
      }
    }
    form.onchange = (event) => {
      const field = (event.target as HTMLInputElement).name
      if (field === 'tool_id') dispatch('switch-tool')
      if (field === 'target') dispatch('switch-target')
    }
  }
  const setup = desk.initial
    ? { job: engine.readCamJob(desk.initial.job), selected: initialIndex ?? desk.initial.selected ?? 0 }
    : undefined
  mount(display('open', setup))
  dialog.show()
  desk.listen((action) => route(action))
  dialog.scrollTop = 0
}

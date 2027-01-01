import type { CamJob, CamPlan, Engine } from './engine'
import type { Manufacturing, Project, SetupRevision } from './project'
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
  persist: (setup: Manufacturing) => void,
  download: (job: CamJob) => void,
  stop: () => void,
  preview: (job: CamJob, report: CamPlan, attached: boolean, historical?: boolean) => void,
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
  const saved = project.manufacturing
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
    revision(engine.camRevision(job, project.features, view.part))
    const formValues = () => {
      const values = Object.fromEntries(new FormData(form))
      delete values['']
      return values
    }
    function clear() {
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
    function dispatch(action: string) {
      try {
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
        if (action === 'save' || action === 'generate' || action === 'export') {
          const raw = JSON.stringify(next.job)
          const checked = engine.readCamJob(raw)
          if (action === 'export') return download(checked)
          const result = engine.planCam(checked, next.part ? project.features : undefined)
          lastValid = engine.camRevision(checked, project.features, next.part)
          revision(lastValid)
          if (action === 'save') {
            persist({ version: 1, job: raw, part: next.part, id, lastValid })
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
      }
    }
    form.onclick = (event) => {
      const action = (event.target as Element).closest<HTMLElement>('[data-manager]')?.dataset.manager
      if (action) dispatch(action)
    }
    form.onsubmit = (event) => {
      event.preventDefault()
      dispatch('generate')
    }
    form.oninput = () => {
      try {
        const draft = display('generate', snapshot, formValues())
        const current = draft.error ? undefined : engine.camRevision(draft.job, project.features, draft.part)
        if (revision(current)) clear()
        else el('cam-manager-error').textContent = ''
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
  const setup = saved ? { job: engine.readCamJob(saved.job), selected: 0 } : undefined
  mount(display('open', setup))
  dialog.showModal()
  dialog.scrollTop = 0
}

import { modify } from './agent'
import { startEngine, type Engine, type Part } from './engine'
import { renderer } from './gallery-graphics'
import { el, render } from './panels'
import type { Project } from './project'

type Proposal = ReturnType<typeof modify>
type ReplayPlan = { error: string; edits: Parameters<typeof modify>[2] }

// Keep preview meshes, selection frames and export buffers out of the active
// kernel. The only path from a proposal to project history is explicit Apply.
export function actionReplay(wasm: BufferSource) {
  let sandbox: ReturnType<typeof startEngine> | undefined
  let prepare: ReturnType<typeof renderer> | undefined
  const recent = new WeakMap<object, string>()
  return (
    dialog: HTMLDialogElement,
    session: object,
    base: Project,
    evaluate: (doc: Project, assembly: boolean, kernel: Engine) => Part | null,
    apply: (proposal: Proposal) => void,
    save: (text: string) => void,
  ) => {
    dialog.innerHTML = render('replay-actions', { query: recent.get(session) })
    const form = dialog.querySelector('form')!
    const editor = form.querySelector('textarea')!
    const picker = form.querySelector<HTMLInputElement>('input[type=file]')!
    const preview = el('action-preview')
    const alert = form.querySelector<HTMLElement>('[role=alert]')!
    let revision = 0
    const clear = () => {
      revision++
      preview.replaceChildren()
      alert.replaceChildren()
    }
    const fail = (error: unknown) => {
      clear()
      alert.textContent = (error as Error).message
    }
    const current = (id: number) => id === revision && dialog.open && form.isConnected
    editor.oninput = clear
    el('cancel').onclick = () => dialog.close()
    el('action-open').onclick = () => picker.click()
    picker.onchange = async () => {
      const file = picker.files?.[0]
      if (!file) return
      picker.value = ''
      clear()
      const id = revision
      try {
        if (file.size > 16384) throw new Error('Keep the JSON file under 16 KiB.')
        const text = await file.text()
        if (current(id)) editor.value = text
      } catch (error) {
        if (current(id)) fail(error)
      }
    }
    form.onsubmit = async (event) => {
      event.preventDefault()
      clear()
      const id = revision
      const text = editor.value
      try {
        const plan: ReplayPlan = JSON.parse(render('replay-plan', { query: text }))
        if (plan.error) throw new Error(plan.error)
        const kernel = await (sandbox ??= startEngine(wasm))
        if (!current(id)) return
        const proposal = modify(kernel, base, plan.edits)
        const { doc, assembly } = proposal
        const part = evaluate(doc, assembly, kernel)
        preview.innerHTML = render('replay-preview', {
          assembly,
          tool_id: plan.edits.length,
          placements: part ? [(part.analytic ?? part).volume] : [],
        })
        if (part) {
          prepare ??= renderer()
          const finishes = assembly
            ? doc.instances.map(
                ({ appearance, component }) =>
                  appearance ?? doc.components?.[(component ?? 0) - 1]?.material ?? doc.material,
              )
            : undefined
          const model = prepare(part, doc.material, finishes)
          try {
            model.draw(preview.querySelector('canvas')!, 0.7, 0.55)
          } finally {
            model.dispose()
          }
        }
        el('action-save').onclick = () => save(text)
        el('action-apply').onclick = () => {
          if (!current(id) || editor.value !== text) return clear()
          try {
            apply(proposal)
            recent.set(session, text)
            dialog.close()
          } catch (error) {
            fail(error)
          }
        }
        preview.scrollIntoView({ block: 'nearest' })
      } catch (error) {
        if (current(id)) fail(error)
      }
    }
    dialog.showModal()
    dialog.scrollTop = 0
  }
}

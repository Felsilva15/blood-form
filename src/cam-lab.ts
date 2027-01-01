import { render } from './panels'
import { initIcons } from './icons'

// The workbench owns the form schema and all edits. The shell only shuttles
// serialized requests, form values and files between the two Blood modules.
export function camLab(
  dialog: HTMLDialogElement,
  command: string,
  evaluate: (input: string) => unknown,
  download: (suffix: string, content: string) => void,
  laboratory_part = '',
) {
  const region = command.replace(/^cam-/, 'lab-')
  const sample = () => render(region, { query: 'open' })
  function show(input: string, result = '', error = '', values: Record<string, string> = {}) {
    dialog.innerHTML = render(command, {
      query: 'open',
      values,
      laboratory_input: input,
      laboratory_result: result,
      laboratory_error: error,
    })
    initIcons()
    const form = dialog.querySelector<HTMLFormElement>('#lab-form')!
    const file = dialog.querySelector<HTMLInputElement>('#lab-file')!
    const layout = dialog.querySelector<HTMLInputElement>('#lab-layout')
    const fail = (e: unknown, fields = {}) =>
      show(input, '', e instanceof Error ? e.message : String(e), fields)
    function action(query: string) {
      if (query === 'close') return dialog.close()
      if (query === 'import') return file.click()
      if (query === 'import-layout') return layout?.click()
      if (query === 'reset') return show(sample())
      if (query === 'download' && result) return download('-' + command + '-review.json', result)
      const fields = Object.fromEntries(new FormData(form)) as Record<string, string>
      try {
        const next = render(region, {
          query,
          values: fields,
          laboratory_part,
          laboratory_input: input,
          laboratory_result: ['approve', 'job', 'snapshot'].includes(query) ? result : '',
        })
        const parsed = JSON.parse(next)
        if (parsed.error) throw new Error(parsed.error)
        if (query === 'job') return download('-' + command + '-job.json', next)
        if (query === 'export') return download('-' + command + '.json', next)
        show(next, query === 'run' || query === 'approve' ? JSON.stringify(evaluate(next)) : '')
      } catch (e) {
        fail(e, fields)
      }
    }
    form.onsubmit = (event) => {
      event.preventDefault()
      action('run')
    }
    form.oninput = () => {
      const button = dialog.querySelector<HTMLButtonElement>('[data-lab="download"]')
      if (button) button.disabled = true
      const report = dialog.querySelector<HTMLElement>('#lab-result')
      if (report) report.hidden = true
      const alert = form.querySelector<HTMLElement>('[role="alert"]')
      if (alert) alert.textContent = ''
    }
    for (const button of dialog.querySelectorAll<HTMLButtonElement>('[data-lab]')) {
      button.onclick = (event) => {
        event.preventDefault()
        action(button.dataset.lab!)
      }
    }
    async function readRequest(input: HTMLInputElement, query: string) {
      const selected = input.files?.[0]
      if (!selected) return
      try {
        if (selected.size > 1048576) throw new Error('File exceeds 1 MiB.')
        const source = new TextDecoder('utf-8', { fatal: true }).decode(await selected.arrayBuffer())
        if (!form.isConnected || !dialog.open) return
        const values =
          query === 'import-layout' ? (Object.fromEntries(new FormData(form)) as Record<string, string>) : {}
        const next = render(region, { query, values, laboratory_input: source })
        const parsed = JSON.parse(next)
        if (parsed.error) throw new Error(parsed.error)
        show(next)
      } catch (e) {
        if (form.isConnected && dialog.open) fail(e, Object.fromEntries(new FormData(form)))
      }
    }
    file.onchange = () => readRequest(file, 'import')
    if (layout) layout.onchange = () => readRequest(layout, 'import-layout')
  }
  show(sample())
  if (!dialog.open) dialog.showModal()
}

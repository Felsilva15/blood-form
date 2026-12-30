import type { Engine } from './engine'
import { el, render } from './panels'
import { initIcons } from './icons'
import {
  readDrawingSheets,
  readProject,
  type DrawingAnnotation,
  type DrawingDetail,
  type DrawingHoleTable,
  type DrawingView,
  type DrawingSheet,
  type Project,
} from './project'

type Change = { error: string; index: number; save?: DrawingSheet; remove: boolean }

// Both DXF dialogs use the same BloodUI controls. Keep inactive values
// while switching modes, and send only the selected dimension settings.
export function drawingDimensions(form: HTMLFormElement) {
  const parent = form.querySelector<HTMLSelectElement>('[data-key=detail_view]')!
  const detail = form.querySelector<HTMLElement>('[data-detail]')!
  const section = form.querySelector<HTMLSelectElement>('[data-key=section_axis]')!
  const placements = Array.from(form.querySelectorAll<HTMLElement>('[data-placement]'))
  const visibility = () => {
    detail.hidden = parent.value === 'None'
    for (const entry of placements) {
      if (entry.dataset.placement === 'Detail') entry.hidden = detail.hidden
      if (entry.dataset.placement === 'Section') entry.hidden = section.value === 'none'
    }
  }
  parent.onchange = section.onchange = visibility
  visibility()
  const layout = () => {
    const result: DrawingView[] = []
    for (const entry of placements) {
      if (entry.hidden) continue
      const item: DrawingView = { view: entry.dataset.placement as DrawingView['view'] }
      for (const key of ['x', 'y', 'scale'] as const) {
        const field = entry.querySelector<HTMLInputElement>('[data-key=view_' + key + ']')
        if (field?.value) item[key] = field.valueAsNumber
      }
      const note = entry.querySelector<HTMLInputElement>('[data-key=view_note]')!.value.trim()
      if (note) item.note = note
      if (Object.keys(item).length > 1) result.push(item)
    }
    return result.length ? result : undefined
  }
  const holes = form.querySelector<HTMLSelectElement>('[data-key=hole_view]')
  const holeFields = form.querySelector<HTMLElement>('[data-hole-fields]')
  if (holes && holeFields)
    holes.onchange = () => {
      holeFields.hidden = holes.value === 'None'
    }
  const holeTable = (): DrawingHoleTable | undefined => {
    if (!holes || holes.value === 'None') return undefined
    const get = (k: string) =>
      form.querySelector<HTMLInputElement | HTMLSelectElement>('[data-key=hole_' + k + ']')!.value
    return {
      view: holes.value as DrawingHoleTable['view'],
      datum: get('datum') as DrawingHoleTable['datum'],
      sort: get('sort') as DrawingHoleTable['sort'],
      units: get('units') as DrawingHoleTable['units'],
      ...(get('x') ? { x: number('hole_x') } : {}),
      ...(get('y') ? { y: number('hole_y') } : {}),
    }
  }
  const mode = form.querySelector<HTMLSelectElement>('[data-key=dimensions]')!
  const options = form.querySelector<HTMLElement>('[data-linear]')!
  const annotated = () => mode.value !== 'no' && mode.value !== 'yes'
  const circular = () => mode.value === '3' || mode.value === '4'
  const rim = form.querySelector<HTMLElement>('[data-circular]')
  const points = form.querySelectorAll<HTMLLabelElement>('label:has([data-key=from], [data-key=to])')
  const update = () => {
    options.hidden = !annotated()
    for (const point of points) point.hidden = circular()
    if (rim) rim.hidden = !circular()
  }
  mode.onchange = update
  update()
  const number = (key: string) =>
    form.querySelector<HTMLInputElement>('[data-key=' + key + ']')!.valueAsNumber
  const reference = (key: string) =>
    Number(form.querySelector<HTMLSelectElement>('[data-key=' + key + ']')?.value ?? 0)
  const witness = (): Pick<DrawingAnnotation, 'from' | 'to' | 'rim' | 'pattern'> => {
    if (!circular()) return { from: reference('from'), to: reference('to') }
    // BloodUI supplies either a feature number or a specific pattern station.
    const pick = JSON.parse(form.querySelector<HTMLSelectElement>('[data-key=circle]')!.value)
    return { ...(typeof pick === 'number' ? { from: pick } : pick), to: 0, rim: number('rim') || 0 }
  }
  return () => ({
    views: layout(),
    hole_table: holeTable(),
    detail:
      parent.value === 'None'
        ? undefined
        : {
            view: parent.value as DrawingDetail['view'],
            u: number('detail_u'),
            v: number('detail_v'),
            diameter: number('detail_diameter'),
            magnification: number('detail_zoom'),
          },
    dimensions: mode.value !== 'no',
    annotation: annotated()
      ? {
          axis: Number(mode.value),
          ...witness(),
          upper: number('upper'),
          lower: number('lower'),
        }
      : undefined,
  })
}

function changedSheets(items: DrawingSheet[] | undefined, change: Change) {
  if (change.error) throw new Error(change.error)
  const sheets = items?.slice() ?? []
  if (change.save) {
    if (change.save.section == null) delete change.save.section
    sheets[change.index] = change.save
  } else if (change.remove) sheets.splice(change.index, 1)
  return sheets
}

export function drawingSheetEditor(
  dialog: HTMLDialogElement,
  source: Project,
  assembly: boolean,
  engine: Engine,
  commit: (doc: Project) => void,
  download: (suffix: string, content: BlobPart, name: string) => void,
  command: 'drawing-sheets' | 'drawing-templates' | 'arrange-drawing',
) {
  const state = { assembly, drawing_sheets: source.drawing_sheets, rows: assembly ? [] : source.features }
  const create = (s: DrawingSheet) =>
    engine.drawingDxf(
      source.features,
      s.scale,
      s.hidden,
      s.dimensions,
      assembly ? source.instances : undefined,
      assembly ? source.components : undefined,
      s.section,
      { name: s.name, paper: s.paper, revision: s.revision },
      s.annotation,
      s.detail,
      s.views,
      s.hole_table,
    )
  const showError = (error: unknown) => {
    dialog.querySelector('[role=alert]')!.innerHTML = render('alert', { name: (error as Error).message })
  }
  const accept = (change: Change) => {
    const sheets = changedSheets(source.drawing_sheets, change)
    // Regenerate both hand-edited and templated sheets before committing.
    if (change.save) create(change.save)
    commit(readProject(JSON.stringify({ ...source, drawing_sheets: sheets })))
    dialog.close()
  }
  if (command === 'arrange-drawing') {
    const preview = (selected: number, change: Change) => {
      if (change.error || !change.save) throw new Error(change.error)
      const save = engine.arrangeDrawing(source, assembly, change.save)
      const data = engine.drawingPlot(source, assembly, { sheets: [save] }, 'svg')
      dialog.innerHTML = render('arrange-drawing', {
        ...state,
        selected,
        mode: 'preview',
        tool_id: change.index,
        drawing_draft: save,
      })
      const image = dialog.querySelector<HTMLImageElement>('[data-preview]')!
      const url = URL.createObjectURL(new Blob([data], { type: 'image/svg+xml' }))
      image.onload = image.onerror = () => URL.revokeObjectURL(url)
      image.src = url
      el('cancel').onclick = () => edit(selected, change.save)
      dialog.querySelector<HTMLButtonElement>('[data-export]')!.onclick = () => {
        try {
          download('.dxf', create(save), source.name + ' - ' + save.name)
          dialog.close()
        } catch (error) {
          showError(error)
        }
      }
      dialog.querySelector('form')!.onsubmit = (event) => {
        event.preventDefault()
        try {
          accept({ ...change, save })
        } catch (error) {
          showError(error)
        }
      }
      initIcons()
      dialog.scrollTop = 0
    }
    const edit = (selected = -1, drawing_draft?: DrawingSheet) => {
      dialog.innerHTML = render('arrange-drawing', { ...state, selected, drawing_draft })
      el('cancel').onclick = () => dialog.close()
      const form = dialog.querySelector('form')!
      const sheet = form.querySelector<HTMLSelectElement>('[data-key=source]')!
      sheet.onchange = () => edit(Number(sheet.value))
      form.onsubmit = (event) => {
        event.preventDefault()
        try {
          const inputs = form.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-key]')
          const values = Object.fromEntries(Array.from(inputs, (i) => [i.dataset.key!, i.value]))
          preview(selected, JSON.parse(render('arrange-change', { ...state, selected, values })))
        } catch (error) {
          showError(error)
        }
      }
      initIcons()
      sheet.focus()
    }
    edit()
    return dialog.showModal()
  }
  if (command === 'drawing-templates')
    return drawingTemplates(dialog, source.drawing_sheets, assembly, accept, showError)
  const apply = (mode: string, tool_id: number, drawing_draft?: DrawingSheet) => {
    accept(JSON.parse(render('sheet-change', { ...state, mode, tool_id, drawing_draft })))
  }
  const show = (selected = -1) => {
    dialog.innerHTML = render('drawing-sheets', { ...state, selected })
    el('cancel').onclick = () => dialog.close()
    const form = dialog.querySelector('form')!
    const dimensions = drawingDimensions(form)
    const input = (key: string) =>
      form.querySelector<HTMLInputElement | HTMLSelectElement>('[data-key=' + key + ']')
    form.onsubmit = (event) => {
      event.preventDefault()
      try {
        const axis = input('section_axis')?.value
        apply('save', selected, {
          name: input('name')!.value,
          revision: input('revision')!.value,
          paper: input('paper')!.value,
          scale: Number(input('scale')!.value),
          hidden: input('hidden')!.value === 'yes',
          ...dimensions(),
          assembly,
          section:
            axis && axis !== 'none'
              ? { axis: Number(axis), percent: Number(input('section_percent')!.value) }
              : undefined,
        })
      } catch (error) {
        showError(error)
      }
    }
    for (const button of dialog.querySelectorAll<HTMLButtonElement>('[data-change]')) {
      button.onclick = () => {
        const i = Number(button.dataset.index)
        try {
          if (button.dataset.change === 'edit') return show(i)
          if (button.dataset.change === 'export') {
            const sheet = source.drawing_sheets![i]
            download('.dxf', create(sheet), source.name + ' - ' + sheet.name)
            return dialog.close()
          }
          apply('delete', i)
        } catch (error) {
          showError(error)
        }
      }
    }
    initIcons()
    dialog.scrollTop = 0
    input('name')!.focus()
  }
  show()
  dialog.showModal()
}

function drawingTemplates(
  dialog: HTMLDialogElement,
  drawing_sheets: DrawingSheet[] | undefined,
  assembly: boolean,
  accept: (change: Change) => void,
  showError: (error: unknown) => void,
) {
  const key = 'bloodform:drawing-templates:1'
  let saved = localStorage.getItem(key)
  // No feature references can cross document boundaries. Parse the library
  // with the project reader against an empty feature list.
  const invalid = new Error('Cannot read the drawing templates saved in this browser.')
  let sheet_templates: DrawingSheet[]
  try {
    sheet_templates = readDrawingSheets(JSON.parse(saved ?? '[]'), [], invalid)
  } catch {
    throw invalid
  }
  const show = (mode = 'save', index = -1) => {
    const state = { assembly, drawing_sheets, sheet_templates, mode, tool_id: index }
    dialog.innerHTML = render('drawing-templates', state)
    el('cancel').onclick = () => (index < 0 ? dialog.close() : show())
    for (const button of dialog.querySelectorAll<HTMLButtonElement>('[data-change]')) {
      button.onclick = () => show(button.dataset.change, Number(button.dataset.index))
    }
    const form = dialog.querySelector('form')
    if (form) {
      const input = (key: string) =>
        form.querySelector<HTMLInputElement | HTMLSelectElement>('[data-key=' + key + ']')
      form.onsubmit = (event) => {
        event.preventDefault()
        try {
          const { commit, edit }: { commit: boolean; edit: Change } = JSON.parse(
            render('template-change', {
              ...state,
              tool_id: Number(input('source')?.value ?? index),
              name: input('name')?.value,
              values: { revision: input('revision')?.value },
            }),
          )
          if (localStorage.getItem(key) !== saved)
            throw new Error('Templates changed in another tab. Reopen Drawing templates.')
          if (commit) return accept(edit)
          const next = changedSheets(sheet_templates, edit)
          const json = JSON.stringify(next)
          localStorage.setItem(key, json)
          saved = json
          sheet_templates = next
          show()
        } catch (error) {
          showError(error)
        }
      }
      form.querySelector<HTMLInputElement>('[data-key=name]')?.select()
    }
    initIcons()
    dialog.scrollTop = 0
  }
  show()
  dialog.showModal()
}

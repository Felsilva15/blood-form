import type { Engine, PlotOptions } from './engine'
import { el, render } from './panels'
import { initIcons } from './icons'
import type { Project } from './project'

type PlotCommand = 'drawing-pdf' | 'drawing-svg' | 'drawing-png' | 'drawing-print'

// Blood supplies the physical drawing and the exact raster dimensions.
// Canvas only paints the vector image. Blood encodes the resulting pixels.
async function raster(engine: Engine, scene: Uint8Array<ArrayBuffer>) {
  const view = new DataView(scene.buffer, scene.byteOffset, scene.byteLength)
  const canvas = document.createElement('canvas')
  canvas.width = view.getUint32(0, true)
  canvas.height = view.getUint32(4, true)
  const url = URL.createObjectURL(new Blob([scene.subarray(8)], { type: 'image/svg+xml' }))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('This browser could not render the drawing.')
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
    return engine.plotPng(canvas.width, canvas.height, new Uint8Array(data.buffer))
  } finally {
    URL.revokeObjectURL(url)
  }
}

async function printDrawing(
  data: Uint8Array,
  job: PlotOptions,
  document_name: string,
  active: () => boolean,
) {
  const images: string[] = JSON.parse(new TextDecoder().decode(data))
  const names = images.map((svg) => URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })))
  const frame = document.createElement('iframe')
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;border:0'
  frame.setAttribute('aria-hidden', 'true')
  const remove = () => {
    frame.remove()
    names.forEach((name) => URL.revokeObjectURL(name))
  }
  try {
    const loaded = new Promise<void>((resolve, reject) => {
      frame.onload = () => resolve()
      frame.onerror = () => reject(new Error('Unable to load the drawing for printing.'))
    })
    frame.srcdoc = render('print-pages', { names, drawing_sheets: job.sheets, document_name })
    document.body.append(frame)
    await loaded
    const content = frame.contentWindow
    if (!content || content.document.images.length !== names.length)
      throw new Error('Unable to load the drawing for printing.')
    await Promise.all(Array.from(content.document.images, (img) => img.decode()))
    if (!active()) return remove()
    content.addEventListener('afterprint', remove, { once: true })
    content.print()
    // Some browsers never send afterprint when the user cancels.
    window.setTimeout(remove, 120000)
  } catch (error) {
    remove()
    throw error
  }
}

export function drawingPlotDialog(
  dialog: HTMLDialogElement,
  doc: Project,
  assembly: boolean,
  engine: Engine,
  mode: PlotCommand,
  download: (suffix: string, content: BlobPart, name: string) => void,
) {
  const format = (
    { 'drawing-pdf': 'pdf', 'drawing-svg': 'svg', 'drawing-png': 'png', 'drawing-print': 'print' } as const
  )[mode]
  const values: Record<string, string> = {}
  const state = { mode, values, assembly, drawing_sheets: doc.drawing_sheets, document_name: doc.name }
  const show = () => {
    dialog.innerHTML = render('drawing-plot', state)
    const form = dialog.querySelector('form')!
    const active = () => dialog.open && form.isConnected
    const read = () => {
      for (const input of form.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-key]'))
        values[input.dataset.key!] = input.value
    }
    const sheet = form.querySelector<HTMLSelectElement>('[data-key=source]')!
    sheet.onchange = () => {
      read()
      show()
    }
    el('cancel').onclick = () => dialog.close()
    form.onsubmit = async (event) => {
      event.preventDefault()
      if (form.hasAttribute('aria-busy')) return
      read()
      form.setAttribute('aria-busy', 'true')
      sheet.disabled = true
      try {
        const job: PlotOptions & { error: string } = JSON.parse(render('plot-job', state))
        if (job.error) throw new Error(job.error)
        const bytes = engine.drawingPlot(doc, assembly, job, format)
        if (format === 'print') {
          await printDrawing(bytes, job, doc.name, active)
        } else {
          const content = format === 'png' ? await raster(engine, bytes) : bytes
          if (!active()) return
          const title = job.sheets.length === 1 ? job.sheets[0].name : 'Drawings'
          download('.' + format, content, doc.name === title ? title : doc.name + ' - ' + title)
        }
        if (active()) dialog.close()
      } catch (error) {
        if (active())
          form.querySelector('[role=alert]')!.innerHTML = render('alert', { name: (error as Error).message })
      } finally {
        form.removeAttribute('aria-busy')
        sheet.disabled = false
      }
    }
    initIcons()
    sheet.focus()
  }
  show()
  dialog.showModal()
}

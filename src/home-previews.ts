import { startEngine } from './engine'
import { renderer } from './gallery-graphics'
import { render } from './panels'
import { readProject } from './project'

export function sampleProject(index: number) {
  return readProject(render('home-sample', { tool_id: index }))
}

// Home never replays samples on the live kernel. The active model's picking
// frames, undo history and export buffers must survive a trip through Home.
export function samplePreviews(wasm: BufferSource) {
  type Prepare = ReturnType<typeof renderer>
  let prepare: Prepare | undefined
  let engine: ReturnType<typeof startEngine> | undefined
  const thumbnails = new Map<number, HTMLCanvasElement>()
  const pending = new Set<HTMLCanvasElement>()
  let drawing = false
  async function draw(canvas: HTMLCanvasElement) {
    const id = Number(canvas.dataset.sample)
    const kernel = await (engine ??= startEngine(wasm))
    if (!canvas.isConnected || !canvas.clientWidth) return
    const doc = sampleProject(id)
    const part = kernel.build(
      doc.features,
      doc.start_in_assembly ? doc.instances : undefined,
      doc.components,
      doc.material,
    )
    if (!part) return
    prepare ??= renderer()
    const model = prepare(part, doc.material)
    try {
      model.draw(canvas, Number(canvas.dataset.azimuth), Number(canvas.dataset.elevation))
      // Hold just the rendered pixels between visits, not the full meshes.
      const image = document.createElement('canvas')
      image.width = canvas.width
      image.height = canvas.height
      image.getContext('2d')!.drawImage(canvas, 0, 0)
      thumbnails.set(id, image)
    } finally {
      model.dispose()
    }
  }
  // Let the page paint and process clicks between individual kernel builds.
  // Leaving Home cancels the remaining builds.
  async function flush() {
    if (drawing) return
    drawing = true
    while (pending.size) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)))
      const canvas = pending.values().next().value
      if (!canvas) break
      pending.delete(canvas)
      try {
        await draw(canvas)
      } catch (error) {
        console.error('Sample preview', error)
      }
    }
    drawing = false
  }
  const observer = new ResizeObserver((entries) => {
    for (const { target } of entries) {
      const canvas = target as HTMLCanvasElement
      const image = thumbnails.get(Number(canvas.dataset.sample))
      if (!image) {
        pending.add(canvas)
        continue
      }
      canvas.width = canvas.clientWidth * 2
      canvas.height = canvas.clientHeight * 2
      const scale = Math.min(canvas.width / image.width, canvas.height / image.height)
      const w = image.width * scale,
        h = image.height * scale
      canvas.getContext('2d')!.drawImage(image, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h)
    }
    void flush()
  })
  return (region: HTMLElement) => {
    observer.disconnect()
    pending.clear()
    for (const canvas of region.querySelectorAll('canvas[data-sample]')) observer.observe(canvas)
  }
}

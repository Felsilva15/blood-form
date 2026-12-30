// Browser bindings only. The UI package returns markup and commands, and
// the kernel supplies completed views and encoded file bytes.
import { galleryKernel, galleryUI, type Preview, type Reply, type Row } from './gallery-bridge.ts'
import { renderer } from './gallery-graphics.ts'
import kernelURL from './bloodform.wasm?url'
import uiURL from './workbench.wasm?url'
import mark from '../brand/BloodForm.svg?url'
import '../gallery/style.css'

const get = (url: string) => fetch(url).then((r) => r.arrayBuffer())
const frame = () => new Promise<void>((done) => requestAnimationFrame(() => done()))

async function main() {
  const [kernel, send] = await Promise.all([get(kernelURL).then(galleryKernel), get(uiURL).then(galleryUI)])
  const theme = document.createElement('style')
  theme.id = 'bloodui-theme'
  theme.textContent = send('theme').html
  document.head.append(theme)
  const prepare = renderer()
  const rows: Row[] = []
  const views: (Preview | undefined)[] = []
  const images = new Map<number, HTMLCanvasElement>()
  let draw: ((reply: Reply) => void) | undefined

  function thumbnail(canvas: HTMLCanvasElement) {
    const id = Number(canvas.dataset.view)
    const cached = images.get(id)
    if (cached) {
      canvas.replaceWith(cached)
      return
    }
    const scene = prepare(views[id]!)
    scene.draw(canvas, rows[id].azimuth, rows[id].elevation)
    scene.dispose()
    images.set(id, canvas)
  }
  const visible = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting || !target.isConnected) continue
        visible.unobserve(target)
        thumbnail(target as HTMLCanvasElement)
      }
    },
    { rootMargin: '480px' },
  )
  function thumbnails() {
    visible.disconnect()
    for (const canvas of document.querySelectorAll<HTMLCanvasElement>('canvas[data-view]')) {
      const rect = canvas.getBoundingClientRect()
      if (rect.bottom > 0 && rect.top < window.innerHeight) thumbnail(canvas)
      else visible.observe(canvas)
    }
  }

  async function run() {
    images.clear()
    rows.length = views.length = 0
    await frame()
    const start = performance.now()
    for (const batch of kernel.batches()) {
      rows.push(...batch.rows)
      views.push(...batch.views)
      await frame()
    }
    apply(send('finish', { cases: rows, elapsed: Math.round(performance.now() - start) }))
  }
  function inspect(reply: Reply) {
    const dialog = document.querySelector('dialog')!
    dialog.innerHTML = reply.html
    dialog.oncancel = (event) => {
      event.preventDefault()
      apply(send('key', { value: 'Escape' }))
    }
    dialog.showModal()
    const canvas = dialog.querySelector<HTMLCanvasElement>('#inspect')
    if (!canvas) return
    const scene = prepare(views[reply.selected]!)
    let camera = reply
    const paint = () => scene.draw(canvas, camera.azimuth, camera.elevation)
    draw = (next) => {
      camera = next
      paint()
    }
    canvas.onpointerdown = (e) => canvas.setPointerCapture(e.pointerId)
    canvas.onpointermove = (e) => {
      if (canvas.hasPointerCapture(e.pointerId)) apply(send('rotate', { dx: e.movementX, dy: e.movementY }))
    }
    canvas.onkeydown = (e) => {
      const next = send('key', { value: e.key })
      if (next.effect !== 'none') e.preventDefault()
      apply(next)
    }
    const observer = new ResizeObserver(paint)
    observer.observe(canvas)
    dialog.addEventListener(
      'close',
      () => {
        observer.disconnect()
        scene.dispose()
        draw = undefined
      },
      { once: true },
    )
    paint()
  }
  function apply(reply: Reply) {
    switch (reply.effect) {
      case 'run':
      case 'page':
        document.body.innerHTML = reply.html
        document.querySelector<HTMLImageElement>('#brand')!.src = mark
        if (reply.effect === 'run') void run().catch(problem)
        else thumbnails()
        break
      case 'list':
        document.querySelector('#results')!.innerHTML = reply.html
        thumbnails()
        break
      case 'inspect':
        inspect(reply)
        break
      case 'draw':
        draw?.(reply)
        break
      case 'close':
        document.querySelector('dialog')?.close()
        break
      case 'download': {
        const link = document.createElement('a')
        link.href = URL.createObjectURL(new Blob([kernel.read(reply.selected, reply.kind)]))
        link.download = reply.filename
        link.click()
        setTimeout(() => URL.revokeObjectURL(link.href), 1000)
        break
      }
    }
  }
  document.addEventListener('click', (ev) => {
    const button = (ev.target as Element).closest('button')
    if (!button) return
    const key = button.id || button.dataset.key
    if (!key) return
    const value = button.dataset[key] ?? ''
    const reply = send(key, { value, cases: rows })
    apply(reply)
    if (reply.effect === 'page')
      document.querySelector<HTMLButtonElement>('nav [aria-pressed="true"]')?.focus({ preventScroll: true })
  })
  document.addEventListener('input', (ev) => {
    const input = ev.target as HTMLInputElement
    if (input.dataset.key) apply(send(input.dataset.key, { value: input.value, cases: rows }))
  })
  apply(send('run'))
}

function problem(error: unknown) {
  document.body.textContent = 'Gallery could not start. ' + String(error)
}
main().catch(problem)

import type { CamJob, CamPlan, CamFrame } from './engine'

type Point = [number, number]

// Use the stock's top face for sheets, an oblique view for milling, and the
// axial section for turning. All paths and remaining stock come from Blood.
export function drawCamPreview(
  canvas: HTMLCanvasElement,
  job: CamJob,
  plan: CamPlan,
  index: number,
  frame?: CamFrame,
  display = 'path',
) {
  const w = canvas.clientWidth
  const h = canvas.clientHeight
  const ctx = canvas.getContext('2d')
  if (!ctx || !w || !h) return
  const ratio = Math.min(2, window.devicePixelRatio)
  if (canvas.width !== Math.round(w * ratio)) canvas.width = Math.round(w * ratio)
  if (canvas.height !== Math.round(h * ratio)) canvas.height = Math.round(h * ratio)
  ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0)
  const style = getComputedStyle(canvas)
  const color = (name: string) => style.getPropertyValue('--' + name).trim()
  const ink = color('ink')
  const muted = color('muted')
  const paper = color('work')
  ctx.fillStyle = paper
  ctx.fillRect(0, 0, w, h)
  const { moves } = plan.path
  if (!moves.length) return
  const last = Math.max(0, Math.min(Math.trunc(index), moves.length - 1))
  const mill = job.machine === 'mill'
  const lathe = job.machine === 'lathe'
  const { depth, radius, width, length } = job.stock
  const left = lathe ? -depth : 0
  const right = lathe ? 0 : width!
  const front = lathe ? -radius! : 0
  const back = lathe ? radius! : length!

  // Orthographic projection at 20° azimuth and 45° elevation. Fit the whole
  // move list once per draw so scrubbing never changes the camera.
  const sin = Math.sin(Math.PI / 9)
  const cos = Math.cos(Math.PI / 9)
  const project = (u: number, v: number, z = 0): Point =>
    mill ? [u * cos + v * sin, (u * sin - v * cos - z) * Math.SQRT1_2] : [u, -v]
  const path = moves.map(({ x, y, z }) => (lathe ? project(z, x) : project(x, y, z)))
  let x0 = project(left, front)[0]
  let y0 = project(left, back)[1]
  let x1 = project(right, back)[0]
  let y1 = project(right, front, -depth)[1]
  for (const [x, y] of path) {
    x0 = Math.min(x0, x)
    y0 = Math.min(y0, y)
    x1 = Math.max(x1, x)
    y1 = Math.max(y1, y)
  }
  if (frame && mill && display !== 'path') {
    for (const { x, y, z, width, length, height } of job.fixtures ?? []) {
      x0 = Math.min(x0, project(x, y)[0])
      x1 = Math.max(x1, project(x + width, y + length)[0])
      y0 = Math.min(y0, project(x, y + length, z + height)[1])
      y1 = Math.max(y1, project(x + width, y, z)[1])
    }
  }
  // Reserve room below the plot for the axes even when the stock fills its width.
  const scale = Math.min(Math.max(1, w - 36) / (x1 - x0), Math.max(1, h - 64) / (y1 - y0))
  const screen = ([x, y]: Point): Point => [
    w / 2 + (x - (x0 + x1) / 2) * scale,
    (h - 32) / 2 + (y - (y0 + y1) / 2) * scale,
  ]
  const point = (u: number, v: number, z = 0) => screen(project(u, v, z))
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  const stroke = (line: Path2D, shade: string, size: number, alpha = 1, dash: number[] = []) => {
    ctx.globalAlpha = alpha
    ctx.lineWidth = size
    ctx.strokeStyle = shade
    ctx.setLineDash(dash)
    ctx.stroke(line)
    ctx.globalAlpha = 1
    ctx.setLineDash([])
  }
  const panel = (alpha: number, ...corners: Point[]) => {
    const outline = new Path2D()
    outline.moveTo(...corners[0])
    for (const p of corners.slice(1)) outline.lineTo(...p)
    outline.closePath()
    ctx.fillStyle = muted
    ctx.globalAlpha = alpha
    ctx.fill(outline)
    stroke(outline, muted, 1, 0.8)
  }
  const a = point(left, front)
  const b = point(right, front)
  const c = point(right, back)
  const d = point(left, back)
  if (mill) {
    panel(0.21, a, b, point(right, front, -depth), point(left, front, -depth))
    panel(0.32, b, c, point(right, back, -depth), point(right, front, -depth))
  }
  panel(0.08, a, b, c, d)
  // The kernel reconstructs each material sample. Paint its color into
  // a texture projected onto the blank, without inferring any stock.
  if (frame && !lathe && display !== 'path') {
    const heights = display === 'residual' ? plan.residuals : frame.heights
    const { columns, rows } = plan
    const raster = document.createElement('canvas')
    raster.width = columns
    raster.height = rows
    const paint = raster.getContext('2d')!
    const pixels = paint.createImageData(columns, rows)
    for (let i = 0; i < heights.length; i++) {
      const z = heights[i]
      const fraction = Math.min(1, Math.abs(z) / depth)
      const offset = i * 4
      if (display === 'residual') {
        pixels.data[offset] = z === 0 ? 64 : 232
        pixels.data[offset + 1] = z < 0 ? 67 : z > 0 ? 164 : 168
        pixels.data[offset + 2] = z === 0 ? 154 : 66
      } else {
        pixels.data[offset] = 162 - 118 * fraction
        pixels.data[offset + 1] = 202 - 107 * fraction
        pixels.data[offset + 2] = 203 - 67 * fraction
      }
      pixels.data[offset + 3] = 205
    }
    paint.putImageData(pixels, 0, 0)
    const [x, y] = point(0, 0),
      [u, v] = point(right, 0),
      [a, b] = point(0, back)
    ctx.save()
    ctx.transform((u - x) / columns, (v - y) / columns, (a - x) / rows, (b - y) / rows, x, y)
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(raster, 0, 0)
    ctx.restore()
    for (const [i, box] of (job.fixtures ?? []).entries()) {
      const { x, y, z, width, length, height } = box
      const top = z + height
      // Blood provides the contour. Only project its two rims and connect
      // corresponding vertices. Clearance never uses this display polygon.
      const ring = plan.fixture_outlines?.find((outline) => outline.number === i + 1)
      if (ring) {
        const upper = ring.points.map((p) => point(p.x, p.y, top))
        const lower = ring.points.map((p) => point(p.x, p.y, z))
        panel(0.2, ...lower)
        ctx.fillStyle = muted
        ctx.globalAlpha = 0.3
        for (let j = 0; j < upper.length; j++) {
          const next = (j + 1) % upper.length
          ctx.beginPath()
          ctx.moveTo(...lower[j])
          ctx.lineTo(...lower[next])
          ctx.lineTo(...upper[next])
          ctx.lineTo(...upper[j])
          ctx.closePath()
          ctx.fill()
        }
        ctx.globalAlpha = 1
        panel(0.8, ...upper)
        continue
      }
      panel(
        0.7,
        point(x, y, top),
        point(x + width, y, top),
        point(x + width, y + length, top),
        point(x, y + length, top),
      )
      panel(0.5, point(x, y, z), point(x + width, y, z), point(x + width, y, top), point(x, y, top))
    }
  }
  if (lathe && (frame ? display !== 'path' : last === moves.length - 1)) {
    const material = new Path2D()
    for (const band of frame?.bands ?? plan.bands) {
      for (const side of [-1, 1]) {
        const [x, y] = point(band.z, side * band.inner)
        material.rect(x, y, -band.length * scale, -side * (band.outer - band.inner) * scale)
      }
    }
    ctx.fillStyle = muted
    ctx.globalAlpha = 0.32
    ctx.fill(material)
    ctx.globalAlpha = 1
  }

  // Use the same metric interval for the grid and the scale bar.
  const target = 22 / scale
  const unit = 10 ** Math.floor(Math.log10(target))
  const step = unit * (target <= unit * 2 ? 2 : target <= unit * 5 ? 5 : 10)
  const grid = new Path2D()
  for (let x = Math.ceil(left / step) * step; x < right; x += step) {
    grid.moveTo(...point(x, front))
    grid.lineTo(...point(x, back))
  }
  for (let y = Math.ceil(front / step) * step; y < back; y += step) {
    grid.moveTo(...point(left, y))
    grid.lineTo(...point(right, y))
  }
  stroke(grid, muted, 1, 0.16)
  if (lathe) {
    const axis = new Path2D()
    axis.moveTo(...point(left, 0))
    axis.lineTo(...point(right, 0))
    stroke(axis, muted, 1, 0.9, [8, 4, 2, 4])
  }

  const tracks = { rapid: new Path2D(), cut: new Path2D(), plunge: new Path2D() }
  const entries = new Path2D()
  let current = screen(path[0])
  for (let i = 1; i <= last; i++) {
    const kind = moves[i].kind
    if (kind === 'start') continue
    const end = screen(path[i])
    tracks[kind].moveTo(...current)
    tracks[kind].lineTo(...end)
    if (kind === 'plunge') {
      entries.moveTo(end[0] + 2.5, end[1])
      entries.arc(...end, 2.5, 0, Math.PI * 2)
    }
    current = end
  }
  ctx.save()
  if (display === 'residual') ctx.globalAlpha = 0.15
  stroke(tracks.rapid, color('brand-ink'), 1.4, 0.9, [5, 4])
  stroke(tracks.cut, color('axis-z'), 1.9)
  stroke(tracks.plunge, color('axis-y'), 1.6)
  ctx.fillStyle = color('axis-y')
  ctx.fill(entries)
  ctx.restore()
  if (frame && mill && display === 'stock') {
    const m = moves[last]
    const { diameter, flute, stickout, holder_diameter, holder_length } = frame.tool
    for (const [d, start, length] of [
      [diameter, 0, stickout || flute!],
      [holder_diameter ?? 0, stickout ?? 0, holder_length ?? 0],
    ]) {
      if (!d || !length) continue
      const [x, y] = point(m.x, m.y, m.z + start)
      const [, top] = point(m.x, m.y, m.z + start + length)
      ctx.save()
      ctx.fillStyle = color('brand-ink')
      ctx.globalAlpha = 0.35
      ctx.fillRect(x - (d * scale) / 2, top, d * scale, y - top)
      ctx.restore()
      const ring = new Path2D()
      ring.ellipse(x, y, (d * scale) / 2, (d * scale * Math.SQRT1_2) / 2, 0, 0, Math.PI * 2)
      stroke(ring, ink, 1)
    }
  }
  const tip = new Path2D()
  tip.arc(...current, 5, 0, Math.PI * 2)
  ctx.fillStyle = paper
  ctx.fill(tip)
  stroke(tip, ink, 2)
  ctx.beginPath()
  ctx.arc(...current, 2, 0, Math.PI * 2)
  ctx.fillStyle = ink
  ctx.fill()

  ctx.font = '600 11px system-ui'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const directions: [string, Point][] = [
    [lathe ? 'Z' : 'X', project(1, 0)],
    [lathe ? 'X' : 'Y', project(0, 1)],
  ]
  if (mill) directions.push(['Z', project(0, 0, 1)])
  for (const [label, [x, y]] of directions) {
    const line = new Path2D()
    const n = Math.hypot(x, y)
    line.moveTo(14, h - 16)
    line.lineTo(14 + (19 * x) / n, h - 16 + (19 * y) / n)
    ctx.fillStyle = color('axis-' + label.toLowerCase())
    stroke(line, ctx.fillStyle, 1.6)
    ctx.fillText(label, 14 + (28 * x) / n, h - 16 + (28 * y) / n)
  }
  const bar = new Path2D()
  const size = step * scale
  bar.moveTo(w - 14, h - 19)
  bar.lineTo(w - 14, h - 14)
  bar.lineTo(w - 14 - size, h - 14)
  bar.lineTo(w - 14 - size, h - 19)
  stroke(bar, muted, 1)
  ctx.fillStyle = muted
  ctx.textAlign = 'right'
  ctx.fillText(Number(step.toPrecision(2)) + ' mm', w - 22 - size, h - 16)
}

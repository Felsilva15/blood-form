import { Vector3 } from 'three'
import type { CamLayout, CamIncident, CamPoint, CamJob, CamPlan, CamFrame } from './engine'
import type { Viewport } from './viewport'

export type CamOverlay = {
  layout: CamLayout
  job: CamJob
  row: number
  report?: CamPlan
  frame?: CamFrame
  at?: number
  incident?: CamIncident
  mode?: string
}

// All coordinates come from the kernel. Projection and drawing only.
export function modelPoint(layout: CamLayout, p: CamPoint) {
  const { origin, u, v, n } = layout
  const vector = (q: CamPoint) => new Vector3(q.x, q.y, q.z)
  return vector(origin)
    .addScaledVector(vector(u), p.x)
    .addScaledVector(vector(v), p.y)
    .addScaledVector(vector(n), p.z)
}
export function paintCam(view: Viewport, data?: CamOverlay) {
  const canvas = document.getElementById('stock-layer') as HTMLCanvasElement | null
  if (!canvas) return
  canvas.hidden = !data?.layout.aligned
  if (!data?.layout.aligned) return
  const { layout, job, row, report, at, incident, frame } = data
  const ratio = Math.min(2, devicePixelRatio)
  const ctx = canvas.getContext('2d')!
  canvas.width = canvas.clientWidth * ratio
  canvas.height = canvas.clientHeight * ratio
  ctx.scale(ratio, ratio)
  const xy = (x: number, y: number, z: number) => view.projectPoint(modelPoint(layout, { x, y, z }))
  const line = (a: number[], b: number[], color: string, width = 1) => {
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.beginPath()
    ctx.moveTo(a[0], a[1])
    ctx.lineTo(b[0], b[1])
    ctx.stroke()
  }
  const { width: w = 0, length: l = 0, depth: d } = job.stock
  const box = (x: number, y: number, z: number, a: number, b: number, h: number, color: string) => {
    const corners = [
      [x, y],
      [x + a, y],
      [x + a, y + b],
      [x, y + b],
    ]
    for (const [i, [u, v]] of corners.entries()) {
      const [s, t] = corners[(i + 1) % 4]
      line(xy(u, v, z), xy(s, t, z), color)
      line(xy(u, v, z + h), xy(s, t, z + h), color)
      line(xy(u, v, z), xy(u, v, z + h), color)
    }
  }
  ctx.setLineDash([5, 4])
  box(0, 0, -d, w, l, d, '#5288bc')
  ctx.setLineDash([])
  for (const f of job.fixtures ?? []) {
    if (f.shape !== 'cylinder') box(f.x, f.y, f.z, f.width, f.length, f.height, '#dc8339')
  }
  for (const outline of report?.fixture_outlines ?? []) {
    const f = job.fixtures?.[outline.number - 1]
    if (!f) continue
    outline.points.forEach((p, i) => {
      const b = outline.points[(i + 1) % outline.points.length]
      for (const z of [f.z, f.z + f.height]) line(xy(p.x, p.y, z), xy(b.x, b.y, z), '#dc8339')
      if (i % 8 === 0) line(xy(p.x, p.y, f.z), xy(p.x, p.y, f.z + f.height), '#dc8339')
    })
  }
  for (const loop of layout.contours) {
    if (loop.row !== row) continue
    const q = loop.points.map((p) => xy(p.x, p.y, p.z))
    q.forEach((p, i) => line(p, q[(i + 1) % q.length], '#08b5a3', 2.5))
    if (q.length > 1) {
      const [x, y] = q[0],
        [a, b] = q[1]
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(Math.atan2(b - y, a - x))
      ctx.fillStyle = '#008d84'
      ctx.beginPath()
      ctx.moveTo(12, 0)
      ctx.lineTo(-2, 5)
      ctx.lineTo(-2, -5)
      ctx.fill()
      ctx.restore()
    }
  }
  if (report && at !== undefined) {
    const moves = report.path.moves
    if (frame && data.mode !== 'path' && frame.heights.length && report.columns) {
      const dx = w / report.columns,
        dy = l / report.rows
      ctx.fillStyle = 'rgba(0,148,140,0.23)'
      // Merge equal-depth pixels into spans to avoid redrawing an entire grid of paths.
      for (let y = 0; y < report.rows; y++) {
        for (let x = 0; x < report.columns;) {
          const z = frame.heights[y * report.columns + x]
          let end = x + 1
          while (end < report.columns && frame.heights[y * report.columns + end] === z) end++
          if (z < 0) {
            ctx.beginPath()
            for (const [i, j] of [
              [x, y],
              [end, y],
              [end, y + 1],
              [x, y + 1],
            ]) {
              const p = xy(i * dx, j * dy, z)
              ctx.lineTo(p[0], p[1])
            }
            ctx.fill()
          }
          x = end
        }
      }
    }
    const pts = moves.map((p) => xy(p.x, p.y, p.z))
    for (const event of report.tooling) {
      if (job.operations[event.op]?.kind !== 'finish' || event.at + 3 > at) continue
      const [x, y] = pts[event.at + 2],
        [u, v] = pts[event.at + 3]
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(Math.atan2(v - y, u - x))
      ctx.fillStyle = '#ed7338'
      ctx.beginPath()
      ctx.moveTo(14, 0)
      ctx.lineTo(-3, 6)
      ctx.lineTo(-3, -6)
      ctx.fill()
      ctx.restore()
    }
    for (let i = 1; i <= at; i++) {
      const rapid = moves[i].kind === 'rapid'
      ctx.setLineDash(rapid ? [4, 4] : [])
      line(pts[i - 1], pts[i], rapid ? '#c18131' : '#0c91c6', 1.45)
    }
    ctx.setLineDash([])
    if (frame) {
      const m = moves[at],
        tool = frame.tool
      const px = (mm: number) => Math.max(1, Math.min(140, mm * view.scale * view.zoom))
      ctx.lineCap = 'round'
      line(pts[at], xy(m.x, m.y, m.z + (tool.stickout || tool.flute || 0)), '#198888aa', px(tool.diameter))
      if (tool.holder_diameter && tool.holder_length && tool.stickout)
        line(
          xy(m.x, m.y, m.z + tool.stickout),
          xy(m.x, m.y, m.z + tool.stickout + tool.holder_length),
          '#546077aa',
          px(tool.holder_diameter),
        )
    }
  }
  const size = 36 / (view.scale * view.zoom)
  ctx.font = 'bold 11px system-ui'
  for (const [i, axis] of ['X', 'Y', 'Z'].entries()) {
    const color = ['#e45249', '#219352', '#3b86ef'][i]
    const p = xy(i === 0 ? size : 0, i === 1 ? size : 0, i === 2 ? size : 0)
    line(xy(0, 0, 0), p, color, 2.5)
    ctx.fillStyle = color
    ctx.fillText(axis, p[0] + 4, p[1])
  }
  if (incident) {
    const [x, y] = xy(incident.x, incident.y, incident.z)
    ctx.strokeStyle = '#e24a43'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(x, y, 11, 0, Math.PI * 2)
    ctx.stroke()
    ctx.fillStyle = '#b72c24'
    ctx.fillText('#' + incident.at, x + 14, y)
  }
}

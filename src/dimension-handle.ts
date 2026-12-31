import { MathUtils, Vector2, Vector3 } from 'three'
import { el, render } from './panels'
import type { Frame, Part } from './engine'
import type { Feature } from './project'
import type { Viewport } from './viewport'

// The Blood inspector chooses the dimension, its units and drag policy. Keep
// the actual input as the source of the draft, even if a rebuild was refused.
type Dimension = {
  key: 'radius' | 'bevel' | 'depth' | 'thickness' | 'z'
  label: string
  anchor: 'edge' | 'fillet' | 'extrude' | 'primitive' | 'plane' | 'face' | 'body'
  signed: boolean
  min: number
  sign: number
  factor: number
  reversible: boolean
  inch: boolean
  face: number
}

type SurfaceGrip = {
  mesh: Part['mesh']
  line: number[]
  segment: number
  pose?: Float64Array
}

export function bindDimension(panel: HTMLElement, state: object, source?: Frame) {
  const spec: Dimension = JSON.parse(render('dimension-handle', state))
  if (!spec.key) return
  const input = panel.querySelector<HTMLInputElement>('input[data-key="' + spec.key + '"]')
  if (!input || input.readOnly || input.disabled) return
  return {
    ...spec,
    input,
    axis: new Vector2(),
    invalid: false,
    source,
    surface: undefined as SurfaceGrip | undefined,
  }
}

export type DimensionHandle = NonNullable<ReturnType<typeof bindDimension>>

// All coordinates here are display-only. Pick the first reference's clearest
// projected span, preferring the front of a sampled rim over its hidden half.
function edgeGrip(v: Viewport, d: DimensionHandle, f: Feature) {
  // Round block references the complete set rather than an individual edge.
  const edge =
    f.edge === 300
      ? v.finishEdges?.find((e) => e.owner + 1 === f.reference)
      : v.referenceEdges.find((e) => e.owner + 1 === f.reference && e.code === f.edge)
  if (!edge) return
  const line = edge.segments
  const axis = new Vector2()
  const anchor = new Vector2()
  const a = new Vector3(),
    b = new Vector3()
  let best = -Infinity
  let segment = 0
  for (let i = 0; i < line.length; i += 6) {
    a.fromArray(line, i)
    b.fromArray(line, i + 3)
    const [x, y] = v.projectPoint(a)
    const [u, w] = v.projectPoint(b)
    const length = Math.hypot(x - u, y - w)
    const z = a.lerp(b, 0.5).applyMatrix4(v.camera.matrixWorldInverse).z
    const score = length + z * v.scale * v.zoom
    if (score <= best) continue
    best = score
    segment = i
    anchor.set((x + u) / 2, (y + w) / 2)
    axis.set(y - w, u - x)
  }
  if (!Number.isFinite(best)) return
  if (d.anchor === 'fillet' && v.part) {
    // Only a new preview or a different visible rim span needs a surface
    // query. Orbit and zoom just reproject the same model-space pose.
    const { mesh } = v.part
    if (d.surface?.mesh !== mesh || d.surface.line !== line || d.surface.segment !== segment) {
      const seed = a.fromArray(line, segment).lerp(b.fromArray(line, segment + 3), 0.5)
      d.surface = { mesh, line, segment, pose: v.engine.finishGrip(mesh, v.selected, seed.toArray()) }
    }
    const { pose } = d.surface
    if (pose) {
      anchor.set(...v.projectPoint(a.fromArray(pose)))
      const n = b.fromArray(pose, 3).transformDirection(v.camera.matrixWorldInverse)
      if (Math.hypot(n.x, n.y) > 1e-4) return { anchor, axis: axis.set(n.x, -n.y).normalize() }
      // Looking straight down the normal leaves no projected direction.
    }
  }
  if (axis.length() < 0.5) axis.set(1, 0)
  // Face out from the part so the grip leaves the changing corner visible.
  const [cx, cy] = v.cameraCenter()
  if ((anchor.x - cx) * axis.x + (anchor.y - cy) * axis.y < 0) axis.negate()
  return { anchor, axis: axis.normalize() }
}

function projectGrip(v: Viewport, d: DimensionHandle, f: Feature, profile?: Feature) {
  if (d.anchor === 'edge' || d.anchor === 'fillet') return edgeGrip(v, d, f)
  const end = v.frames.get(v.selected)
  const frame = d.anchor === 'face' && (!end || end.error) ? d.source : end
  const position = new Vector3()
  const normal = new Vector3()
  if (d.anchor === 'body' && v.part) {
    const { min, max } = v.part.box
    const side = d.face - 1
    const axis = [2, 0, 1][Math.floor(side / 2)]
    normal.setComponent(axis, side % 2 ? -1 : 1)
    position.fromArray(min).lerp(new Vector3(...max), 0.5)
    position.setComponent(axis, (side % 2 ? min : max)[axis])
  } else {
    if (!frame || frame.error) return
    position.fromArray(frame.origin)
    normal.fromArray(frame.normal)
    if (frame === d.source) position.addScaledVector(normal, f[d.key] * d.sign)
    const source = d.anchor === 'extrude' ? profile : d.anchor === 'primitive' ? f : undefined
    if (source) {
      position.addScaledVector(new Vector3(...frame.u), source.x)
      position.addScaledVector(new Vector3(...frame.v), source.y)
    }
  }
  normal.transformDirection(v.camera.matrixWorldInverse)
  const axis = new Vector2(normal.x, -normal.y)
  if (axis.length() < 0.05) axis.set(0, -1)
  return { anchor: new Vector2(...v.projectPoint(position)), axis: axis.normalize().multiplyScalar(d.sign) }
}

export function dimensionArrow(v: Viewport, d: DimensionHandle, f: Feature, profile?: Feature) {
  const grip = projectGrip(v, d, f, profile)
  if (!grip) return ''
  const { axis, anchor } = grip
  const panel = el('properties')
  const bottom = v.height - v.bottomInset() - 12
  const left =
    !v.bottomInset() && anchor.y < panel.offsetTop + panel.offsetHeight + 26
      ? panel.offsetLeft + panel.offsetWidth + 12
      : 12
  const right = v.width - 12
  const top = 12
  const { clamp } = MathUtils
  const value = d.input.valueAsNumber
  const displayed = Number.isFinite(value) ? value : d.inch ? v.engine.units(f[d.key], false) : f[d.key]
  // Only fixed edge anchors need a variable leader. A fillet's base already
  // moves with the live surface as the radius changes.
  const room = (dx: number, dy: number) =>
    Math.min(
      dx > 0 ? (right - anchor.x) / dx : dx < 0 ? (left - anchor.x) / dx : Infinity,
      dy > 0 ? (bottom - anchor.y) / dy : dy < 0 ? (top - anchor.y) / dy : Infinity,
    )
  const clearance = Math.abs(axis.x) < 0.45 ? 100 : 68
  if (
    (d.anchor === 'edge' || d.anchor === 'fillet') &&
    room(axis.x, axis.y) < clearance &&
    room(-axis.x, -axis.y) > clearance
  )
    axis.negate()
  d.axis.copy(axis)
  const { x: dx, y: dy } = axis
  const lead =
    d.anchor === 'edge'
      ? clamp(displayed * v.scale * v.zoom, 0, Math.min(90, Math.max(0, room(dx, dy) - clearance)))
      : 0
  const span = 62 + lead
  const x = clamp(anchor.x, left - Math.min(0, dx * span), right - Math.max(0, dx * span))
  const y = clamp(anchor.y, top - Math.min(0, dy * span), bottom - Math.max(0, dy * span))
  const tx = x + dx * span,
    ty = y + dy * span
  // Pick a side of the tip that keeps the label fully visible without
  // covering the arrow, even when the feature is beside the inspector.
  const side = dx < 0 ? -1 : 1,
    up = dy < 0 ? -1 : 1
  const along = tx + side * 54
  const vertical = Math.abs(dx) < 0.45 || along < left + 45 || along > right - 45
  const ox = vertical ? 0 : 54 * side
  const oy = vertical ? 22 * (ty < top + 35 ? 1 : ty > bottom - 35 ? -1 : up) : 0
  const lx = clamp(tx + ox, left + 45, right - 45) - x
  const ly = clamp(ty + oy, top + 13, bottom - 13) - y
  const display = Number(displayed.toFixed(5)) + (d.inch ? ' in' : ' mm')
  return render('dimension-arrow', {
    name: d.label,
    query: d.key,
    ready: d.reversible,
    values: {
      x: String(x),
      y: String(y),
      angle: String((Math.atan2(dy, dx) * 180) / Math.PI),
      lx: String(lx),
      ly: String(ly),
      lead: String(lead),
      display,
    },
  })
}

// Capture on the permanent SVG, not the grip that is replaced after each
// preview. Measure from the original press, independent of redraws and zoom.
export function dragDimension(
  v: Viewport,
  start: PointerEvent,
  change: (patch: Partial<Feature>, live?: boolean) => void,
) {
  const d = v.dimension
  if (!d || d.input.readOnly || !d.axis.lengthSq()) return
  const guides = el('guides')
  if (guides.classList.contains('dragging-dimension')) return
  const { key, input } = d
  const f = v.project.features[v.selected]
  const axis = d.axis.clone()
  const scale = d.factor / (v.zoom * v.scale)
  const initial = input.value
  const raw = input.valueAsNumber
  const base = !d.invalid || !Number.isFinite(raw) ? f[key] : d.inch ? v.engine.units(raw, true) : raw
  const { pointerId } = start
  let moved = false
  let last = base
  guides.setPointerCapture(pointerId)
  guides.classList.add('dragging-dimension')
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()

  const drag = new AbortController()
  const options = { signal: drag.signal }
  const detach = () => {
    drag.abort()
    guides.classList.remove('dragging-dimension')
  }
  guides.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerId !== pointerId || d !== v.dimension) return
      // The middle button hands control to the camera. Keep the current
      // draft, including any sizing already done with the left button.
      if (event.buttons & 4) return detach()
      const pixels = (event.clientX - start.clientX) * axis.x + (event.clientY - start.clientY) * axis.y
      if (!moved && Math.abs(pixels) < 3) return
      moved = true
      const pitch = v.snap && !event.shiftKey ? v.pitch : 0.01
      const snapped = v.engine.snap(base + pixels * scale, pitch)
      const value = Math.abs(pixels) < 0.5 ? base : d.signed ? snapped : Math.max(d.min, snapped)
      if (value === last) return
      last = value
      input.value =
        value === base && Number.isFinite(raw)
          ? initial
          : String(Number((d.inch ? v.engine.units(value, false) : value).toFixed(6)))
      change({ [key]: value }, true)
    },
    options,
  )
  const end = (event: PointerEvent) => {
    if (event.pointerId !== pointerId) return
    detach()
    if (d !== v.dimension) return
    if (event.type === 'pointerup') {
      if (!moved && d.reversible) change({ reverse: !f.reverse })
    } else if (moved) {
      input.value = initial
      change({ [key]: base }, true)
    }
  }
  guides.addEventListener('pointerup', end, options)
  guides.addEventListener('pointercancel', end, options)
  guides.addEventListener('lostpointercapture', end, options)
}

import * as T from 'three'
import type { ModelEdge } from './engine'
import type { displayMesh } from './solid'

// Display-only selections. An edge is a Blood reference. A face identifies a
// group of rendered triangles, valid only until the next display rebuild.
export type Pick = { id: number; edge?: ModelEdge; face?: number }
export type ScreenPoint = [number, number]
export const additive = (e: MouseEvent) => e.ctrlKey || e.metaKey || e.shiftKey

export function updatePicks(previous: Pick[], incoming: Pick[], add: boolean, toggle = false) {
  if (!add) return incoming
  const key = (p: Pick) => p.id + '/' + (p.edge ? 'e' + p.edge.code : (p.face ?? ''))
  const result = new Map(previous.map((p) => [key(p), p]))
  for (const pick of incoming) {
    if (toggle && result.has(key(pick))) result.delete(key(pick))
    else result.set(key(pick), pick)
  }
  return [...result.values()]
}

// On release only, use the renderer's own depth test and camera to pick visible
// triangles. An ID of zero is background. No CAD geometry is reconstructed.
function visibleTriangles(
  renderer: T.WebGLRenderer,
  camera: T.Camera,
  geometry: T.BufferGeometry,
  area: DOMRect,
) {
  const { x, y, width, height } = area
  const canvas = renderer.domElement
  const target = new T.WebGLRenderTarget(canvas.clientWidth, canvas.clientHeight)
  const material = new T.ShaderMaterial({
    vertexShader: `
      flat varying vec3 rgb;
      void main(){
        int id = gl_VertexID / 3 + 1;
        rgb = vec3(id & 255, (id >> 8) & 255, (id >> 16) & 255) / 255.;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      flat varying vec3 rgb;
      void main(){ gl_FragColor = vec4(rgb, 1.); }`,
  })
  const previous = renderer.getRenderTarget()
  try {
    const buffer = new Uint8Array(width * height * 4)
    renderer.setRenderTarget(target)
    renderer.render(new T.Mesh(geometry, material), camera)
    renderer.readRenderTargetPixels(target, x, canvas.clientHeight - y - height, width, height, buffer)
    return buffer
  } finally {
    renderer.setRenderTarget(previous)
    target.dispose()
    material.dispose()
  }
}

export function areaPicks(
  path: ScreenPoint[],
  renderer: T.WebGLRenderer,
  camera: T.Camera,
  assembly: boolean,
  display: ReturnType<typeof displayMesh> | undefined,
  guides: HTMLElement,
) {
  if (path.length < 3) return []
  // Read only the dragged rectangle, even on high-resolution monitors.
  const canvas = renderer.domElement
  let left = canvas.clientWidth,
    top = canvas.clientHeight,
    right = 0,
    bottom = 0
  for (const [x, y] of path) {
    left = Math.min(left, Math.floor(x))
    top = Math.min(top, Math.floor(y))
    right = Math.max(right, Math.ceil(x))
    bottom = Math.max(bottom, Math.ceil(y))
  }
  left = Math.max(0, left)
  top = Math.max(0, top)
  const width = Math.min(canvas.clientWidth, right) - left
  const height = Math.min(canvas.clientHeight, bottom) - top
  if (width <= 0 || height <= 0) return []
  const mask = document.createElement('canvas')
  mask.width = width
  mask.height = height
  const ctx = mask.getContext('2d', { willReadFrequently: true })!
  const selected: Pick[] = []
  ctx.translate(-left, -top)
  const shape = new Path2D()
  for (const [x, y] of path) shape.lineTo(x, y)
  shape.closePath()
  if (display) {
    ctx.fill(shape, 'evenodd')
    const alpha = ctx.getImageData(0, 0, width, height).data
    const pixels = visibleTriangles(renderer, camera, display.geometry, new DOMRect(left, top, width, height))
    const seen = new Set<number>()
    for (let y = 0; y < height; y++) {
      let j = (height - y - 1) * width * 4
      for (let x = 0; x < width; x++, j += 4) {
        if (!alpha[(y * width + x) * 4 + 3]) continue
        const index = (pixels[j] | (pixels[j + 1] << 8) | (pixels[j + 2] << 16)) - 1
        if (index < 0) continue
        const id = display.sources[index * 3]
        const key = assembly ? id : display.patches[index]
        if (seen.has(key)) continue
        seen.add(key)
        selected.push(assembly ? { id } : { id, face: key })
      }
    }
  }
  // Profile outlines are SVG, outside the WebGL depth buffer. Reuse their
  // actual on-screen points so hidden or consumed sketches stay out of the set.
  for (const polygon of guides.querySelectorAll<SVGPolygonElement>('polygon[data-region]')) {
    const bounds = polygon.getBBox()
    if (
      bounds.x > right ||
      bounds.y > bottom ||
      bounds.x + bounds.width < left ||
      bounds.y + bounds.height < top
    )
      continue
    // Clear the full mask outside the clip. Otherwise a fractional pixel
    // along one lasso edge can accidentally select another sketch.
    ctx.clearRect(left, top, width, height)
    ctx.save()
    ctx.clip(shape, 'evenodd')
    ctx.beginPath()
    for (const { x, y } of polygon.points) ctx.lineTo(x, y)
    ctx.fill()
    ctx.restore()
    if (ctx.getImageData(0, 0, width, height).data.some((v) => v !== 0))
      selected.push({ id: Number(polygon.dataset.region) })
  }
  return selected
}

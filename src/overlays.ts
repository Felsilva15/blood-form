import { Vector3, type OrthographicCamera } from 'three'
import type { Feature } from './project'
type P = [number, number]
export type ProjectPoint = (v: Vector3) => P
const rad = Math.PI / 180
const V = Vector3

export function dimension(a: P, b: P, offset: number, label: string, field = '') {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    l = Math.hypot(dx, dy)
  if (l < 8) return ''
  const sign = Math.sign(offset) || 1
  const angle = Math.atan2(dy, dx) / rad
  const flip = Math.abs(angle) > 90
  const half = label.length * 3.8 + 7
  const small = l < half * 2 + 27
  const middle = small ? l + half + 10 : l / 2
  return `<g class="dim" transform="translate(${a}) rotate(${angle})">
    ${offset ? `<path d="M0 ${4 * sign}V${offset + 6 * sign} M${l} ${4 * sign}V${offset + 6 * sign}"/>` : ''}
    <g transform="translate(0 ${offset})"><path d="M${small ? -6 : 0} 0 H${small ? middle : l}"/>
    <path class="arrow" d="M0 0l8 -2.5v5z M${l} 0l-8 -2.5v5z"/>
    <g transform="translate(${middle} 0) rotate(${flip ? 180 : 0})" ${field ? `data-field="${field}"` : ''}>
    <rect x="-${half}" width="${half * 2}" height="21" y="-10.5" rx="4"/>
    <text text-anchor="middle" y="4">${label}</text></g></g></g>`
}

export function dimensions(f: Feature, end: number, project: ProjectPoint) {
  const a = f.angle * rad,
    c = Math.cos(a),
    s = Math.sin(a)
  const x = f.x + (f.polar ? f.dx : (-(f.nx - 1) * f.dx) / 2),
    y = f.y - ((f.ny - 1) * f.dy) / 2
  const z = f.through || f.sketch ? end : f.cut !== f.reverse ? end + f.depth : end - f.depth
  const point = (u: number, v: number, w = z) => project(new V(x + u * c - v * s, y + u * s + v * c, w))
  const length = f.equal ? f.width : f.length
  const w = f.width / 2,
    h = length / 2
  if (f.shape === 1 || f.shape === 3 || f.shape >= 6) {
    const plane =
      f.shape === 7
        ? end + (f.cut !== f.reverse ? 1 : -1) * w
        : f.shape === 6
          ? Math.min(z, end)
          : f.cut
            ? z
            : end
    return dimension(
      point(-w, 0, plane),
      point(w, 0, plane),
      0,
      (f.shape !== 3 ? 'Ø ' : '') + f.width.toFixed(2),
      'width',
    )
  }
  let lines = dimension(point(-w, -h), point(w, -h), 36, f.width.toFixed(2), 'width')
  lines += dimension(point(w, -h), point(w, h), 36, length.toFixed(2), f.equal ? 'width' : 'length')
  if (!f.sketch && !f.through)
    lines += dimension(point(-w, -h), point(-w, -h, end), -29, f.depth.toFixed(2), 'depth')
  return lines
}

const basis = [new V(1, 0, 0), new V(0, 1, 0), new V(0, 0, 1)]
const faces = ['Right', 'Back', 'Top', 'Left', 'Front', 'Bottom']
const axisColors = ['var(--axis-x)', 'var(--axis-y)', 'var(--axis-z)']

// The reference is fixed in world space. Its arrows stay legible at any zoom.
export function worldOrigin(camera: OrthographicCamera, origin: P, compact: boolean) {
  const q = camera.quaternion.clone().invert()
  const size = compact ? 22 : 36
  let svg = `<g class="world-origin" transform="translate(${origin})" aria-label="World origin">`
  const axes = basis.map((v) => v.clone().applyQuaternion(q))
  const aligned = axes.some(({ x, y }) => Math.hypot(x, y) < 0.2)
  axes.forEach(({ x, y, z }, i) => {
    const span = Math.hypot(x, y)
    const color = axisColors[i]
    svg += `<g data-axis="${'XYZ'[i]}" fill="${color}">`
    if (span < 0.2) {
      // A view-aligned axis points out of the screen (dot) or into it (cross).
      svg += `<circle r="7" fill="var(--bg)" stroke="${color}" stroke-width="1.8"/>
        <text x="-14" y="16">${'XYZ'[i]}</text>`
      if (z < 0) svg += `<path d="M-5 -5L5 5 M-5 5L5 -5" stroke="${color}" stroke-width="2"/>`
    } else {
      const length = Math.max(14, span * size)
      const angle = Math.atan2(-y, x) / rad
      const label = (length + (aligned ? 5 : 10)) / span
      // Keep letters clear of grid lines and profiles coincident with either axis.
      const tx = x * label - (aligned && Math.abs(x) < 0.2 ? 11 : 0)
      const ty = 4 - y * label + (aligned && Math.abs(y) < 0.2 ? 12 : 0)
      svg += `<g transform="rotate(${angle})"><path d="M0 0H${length - 3}" stroke="${color}" stroke-width="2"/>
        <path d="M${length} 0l-7 -3.3v6.6Z"/></g>
        <text x="${tx}" y="${ty}">${'XYZ'[i]}</text>`
    }
    svg += '</g>'
  })
  svg += '<circle class="zero" r="3"/>'
  return svg + '</g>'
}

export function sketchAnchor(point: P) {
  return `<g class="sketch-anchor" transform="translate(${point})">
    <path d="M0 -9L9 0L0 9L-9 0Z"/><circle r="4.6"/></g>`
}

export function compass(camera: OrthographicCamera) {
  const q = camera.quaternion.clone().invert()
  const axes = basis.map((v) => v.clone().applyQuaternion(q))
  let cube = '',
    triad = ''
  for (let i = 0; i < 6; i++) {
    const z = axes[i % 3].clone().multiplyScalar(i < 3 ? 1 : -1)
    if (z.z < 0.005) continue
    const up = i === 2 ? axes[1] : i === 5 ? axes[1].clone().negate() : axes[2]
    const right = up.clone().cross(z)
    const trans = [right.x, -right.y, -up.x, up.y, z.x * 23, -z.y * 23]
    cube += `<g transform="matrix(${trans.join(' ')})" data-view="${faces[i]}" style="--side:${i % 3}">
      <rect x="-23" y="-23" width="46" height="46" rx="2"/><text y="3">${faces[i].toUpperCase()}</text></g>`
  }
  for (const i of [0, 1, 2].sort((a, b) => axes[a].z - axes[b].z)) {
    const d = axes[i],
      u = d.x,
      v = -d.y
    if (Math.hypot(u, v) < 0.15) continue
    const color = axisColors[i]
    triad += `<g fill="${color}"><path stroke="${color}" stroke-width="2" d="M0 0L${u * 31} ${v * 31}"/>
      <circle cx="${u * 31}" cy="${v * 31}" r="2.8"/>
      <text x="${u * 43}" y="${v * 43 + 4}">${'XYZ'[i]}</text></g>`
  }
  return { cube, triad: triad + '<circle r="3.4" fill="#838c99"/>' }
}

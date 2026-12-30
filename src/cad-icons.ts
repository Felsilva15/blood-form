// Ribbon artwork uses the same light direction on each isometric miniature.
// The brand accent marks the face or movement a command acts on.
const edge = '#16171b'
const top = '#ced1d9'
const left = '#9398a4'
const right = '#646973'
const highlight = 'var(--brand-ink)'
const bright = '#ff9eaa'
const deep = 'var(--accent)'
const green = '#63cc94'
const gold = '#ffc068'

const face = (color: string, d: string) => `<path fill="${color}" d="${d}"/>`
const line = (color: string, d: string, width = 1.35) =>
  `<path fill="none" stroke="${color}" stroke-width="${width}" d="${d}"/>`
const oval = (color: string, x: number, y: number, rx: number, ry: number) =>
  `<ellipse fill="${color}" cx="${x}" cy="${y}" rx="${rx}" ry="${ry}"/>`

const tile = (color: string) =>
  face(left, 'M2 10 12 16V21L2 16Z') +
  face(right, 'M12 16 22 10V16L12 21Z') +
  face(color, 'M2 10 12 4 22 10 12 16Z')
const box = (color: string) =>
  face(left, 'M2.5 7.5 12 13V23L2.5 17.5Z') +
  face(right, 'M12 13 21.5 7.5V17.5L12 23Z') +
  face(color, 'M2.5 7.5 12 2 21.5 7.5 12 13Z')
const cylinder =
  face(left, 'M4 6H20V18C20 24 4 24 4 18Z') +
  face(right, 'M14 6H20V18Q20 21 14 22.4Z') +
  oval(highlight, 12, 6, 8, 4.5)
const corner = (rounded: boolean) =>
  face(top, 'M2 7.5 12.5 1.5 17 4 6.5 10Z') +
  face(left, rounded ? 'M2 7.5 6.5 10Q11.5 13 11.5 18V23L2 17.5Z' : 'M2 7.5 6.5 10 11.5 18V23L2 17.5Z') +
  face(right, 'M11.5 18 22 12V17L11.5 23Z') +
  face(highlight, rounded ? 'M6.5 10 17 4Q22 7 22 12L11.5 18Q11.5 13 6.5 10Z' : 'M6.5 10 17 4 22 12 11.5 18Z')
const pencil =
  face(highlight, 'M7 17 18 3 21 5 10 19Z') +
  face(top, 'M18 3 19.5 1 22.5 3 21 5Z') +
  face(gold, 'M7 17 10 19 6 21Z')
const profile = (shape: string, points: string) => line(highlight, shape, 1.9) + face(top, points)
const focus = line(highlight, 'M2 9V3H8M16 3H22V9M22 15V21H16M8 21H2V15', 2)
const axis = line(left, 'M12 1V4M12 7V11M12 14V17M12 20V23')
const view =
  face(top, 'M5 8 12 4 19 8 12 12Z') + face(left, 'M5 8 12 12V20L5 16Z') + face(deep, 'M12 12 19 8V16L12 20Z')
const eye =
  face(top, 'M1 12Q12 -2 23 12Q12 26 1 12Z') + oval(highlight, 12, 12, 5, 5) + oval(edge, 12, 12, 2, 2)
const undo = face(highlight, 'M10 3 1 11 10 19V14Q19 13 22 21Q22 8 10 8Z')
const flange =
  face(left, 'M2 13 12 19 22 13V16L12 22 2 16Z') +
  face(top, 'M2 13 12 7 22 13 12 19Z') +
  face(right, 'M2 13V4L12 10V19Z')
const paper = face(top, 'M1 4H23V20H1Z') + line(right, 'M3.5 6.5H20.5V17.5H3.5Z', 1)

const symbols: Record<string, string> = {
  design: face(top, 'M2 3 22 22H2ZM6 12V18H12Z') + pencil,
  sketch:
    `<path fill="none" stroke="${left}" stroke-dasharray="1.6 1.6" d="M2 3H21V21H2Z"/>` +
    face(green, 'M4.5 17V10L11 5 18 17Z') +
    `<g transform="translate(7 .75) scale(.72)">${pencil}</g>`,
  extrude:
    face(right, 'M2 14 12 20 22 14V17L12 23 2 17Z') +
    face(top, 'M2 14 12 8 22 14 12 20Z') +
    face(deep, 'M3.5 10 12 15 20.5 10V14L12 19 3.5 14Z') +
    face(highlight, 'M3.5 10 12 5 20.5 10 12 15Z') +
    face(bright, 'M8.5 5 12 .5 15.5 5H13.5V9H10.5V5Z'),
  revolve:
    axis +
    face(left, 'M2 9V15Q2 19 8 20V14Q2 13 2 9Z') +
    face(right, 'M16 14V20Q22 19 22 15V9Q22 13 16 14Z') +
    face(highlight, 'M8 14C-2 12 1 4 12 4S26 12 16 14L14.5 10.5C19 9.5 18 7.5 12 7.5S5 9.5 9.5 10.5Z') +
    face(top, 'M8 14 9.5 10.5V16.5L8 20ZM16 14 14.5 10.5V16.5L16 20Z') +
    line(bright, 'M7 21Q12 23 16 21') +
    face(bright, 'M20 18.5 18 23 15 19Z'),
  hole: tile(top) + oval(highlight, 12, 10, 4.8, 2.85) + oval(edge, 12, 10.9, 2.9, 1.1),
  pocket:
    tile(top) +
    face(deep, 'M5.75 10 12 6.5 18.25 10 12 13.5Z') +
    face(highlight, 'M8 11.25 12 9 16 11.25 12 13.5Z'),
  fillet: corner(true) + line(bright, 'M9.5 12.25 18.75 7', 1.3),
  chamfer: corner(false),
  shell: box(top) + face(right, 'M5.5 7.5 12 4 18.5 7.5 12 11Z') + face(deep, 'M12 4 18.5 7.5 12 11Z'),
  regions:
    face(highlight, 'M2 4H15V11H22V20H2Z') +
    oval(edge, 8.5, 11.5, 3.5, 3.5) +
    face(top, 'M18 3H23V8H18Z') +
    line(bright, 'M15 14H19M15 17H19', 1),
  bodies:
    `<g transform="translate(9 0) scale(.65)">${box(top)}</g>` +
    `<g transform="translate(0 8) scale(.65)">${box(highlight)}</g>`,
  parameters:
    line(top, 'M12 4Q8.5 1 7.5 6L5 18Q4.5 22 1.5 20M3 10H10', 2.2) +
    line(left, 'M13 7Q9 12 13 18M21 7Q25 12 21 18') +
    line(highlight, 'M15 10 19 15M19 10 15 15', 2),
  config:
    face(left, 'M2 3H22V21H2Z') +
    face(top, 'M2 3H22V8H2Z') +
    face(highlight, 'M2 8H22V15H2Z') +
    line(edge, 'M8 8V21M15 8V21', 1),
  solid: box(highlight),
  cylinder,
  cone:
    face(left, 'M12 1 2 17C2 24 22 24 22 17Z') +
    face(highlight, 'M12 1 22 17Q22 21.5 13 22Z') +
    line(top, 'M11 7 7 17'),
  sphere:
    oval(deep, 12, 12, 10, 10) +
    face(highlight, 'M2 12A10 10 0 0 1 18 4Q18 20 3 16Z') +
    line(bright, 'M6 10Q7 7 10 6', 2),
  tube: cylinder + oval(right, 12, 6, 4.5, 2.4) + oval(edge, 12, 6.8, 3.2, 1.1),
  'slot-solid':
    face(left, 'M2 12 22 6V13Q22 15 20 16L10 22Q2 24 2 19Z') +
    face(right, 'M10 15 22 6V13Q22 15 20 16L10 22Z') +
    face(highlight, 'M4 9 14 3C20 0 25 6 20 9L10 15C4 18 -1 12 4 9Z'),
  'polygon-solid':
    face(left, 'M2 7 8 12V22L2 17Z') +
    face(right, 'M18 12 22 7V17L18 22Z') +
    face(highlight, 'M2 7 6 2 16 2 22 7 18 12 8 12Z') +
    face(top, 'M8 12H18V22H8Z'),
  'ellipse-solid':
    face(left, 'M2 11 22 6V13C22 19 4 26 2 18Z') +
    face(right, 'M13 14 22 6V13Q22 17 13 20Z') +
    '<g transform="rotate(-20 12 8.5)">' +
    oval(highlight, 12, 8.5, 10.4, 5.3) +
    '</g>',
  pattern: [2, 10, 18]
    .map((x) =>
      [2, 10, 18]
        .map(
          (y) =>
            face(x === 2 && y === 2 ? bright : highlight, `M${x} ${y}h5v5h-5Z`) +
            line(deep, `M${x + 1} ${y + 3.5}h3`, 1),
        )
        .join(''),
    )
    .join(''),
  plane:
    face(highlight, 'M1 9 12 3 23 9 12 15Z') + line(top, 'M12 9V21M8 21H16') + oval(green, 12, 9, 1.7, 1.7),
  measure:
    face(top, 'M1 17 17 1 23 7 7 23Z') +
    line(right, 'M5 13 8 16M8 10 10 12M11 7 14 10M14 4 16 6') +
    line(highlight, 'M12 22 22 12M13 19 12 22 15 21M19 13 22 12 21 15', 1.75),
  section:
    box(top) +
    face(highlight, 'M1 12 12 6 23 12 12 18Z') +
    face(left, 'M2.5 12.8 12 18V23L2.5 17.5Z') +
    face(right, 'M12 18 21.5 12.8V17.5L12 23Z') +
    line(bright, 'M6 10 14 14.5M10.5 8 18.5 12', 1),
  sweep:
    face(highlight, 'M2 17C2 5 11 3 20 3V11C13 11 10 12 10 18Z') +
    face(deep, 'M6 18C6 10 11 7 20 7V11C13 11 10 12 10 18Z') +
    oval(top, 6, 17.5, 4, 3.7) +
    oval(top, 20, 7, 2.4, 4),
  loft:
    face(left, 'M7 5Q7 11 2 16Q2 21 12 22Q22 21 22 16Q17 11 17 5Z') +
    face(right, 'M12 8V22Q22 21 22 16Q17 11 17 5Q17 8 12 8Z') +
    oval(highlight, 12, 5, 5, 3) +
    line(bright, 'M2 16Q12 21 22 16'),
  surface:
    face(highlight, 'M2 7C10 15 13 -1 22 4V17C14 11 10 27 2 20Z') +
    line(deep, 'M2 13.5C10 21 13 5 22 10.5M8 9V21M16 4V16', 1) +
    line(bright, 'M2 7C10 15 13 -1 22 4', 1),
  trim:
    face(left, 'M2 4H11Q11 13 20 13V22H2Z') +
    face(highlight, 'M14 1H23V10Q14 10 14 1Z') +
    line(bright, 'M11 4Q11 13 20 13', 1.6),
  sew:
    face(top, 'M2 5 10 2V18L2 21Z') +
    face(left, 'M14 2 22 5V21L14 18Z') +
    line(highlight, 'M8 6 16 8M8 11 16 13M8 16 16 18', 2),
  join:
    face(top, 'M1 6Q7 3 12 9V22Q7 16 1 19Z') +
    face(highlight, 'M12 9Q18 15 23 4V17Q18 28 12 22Z') +
    line(bright, 'M12 9V22', 2),
  sheetmetal:
    face(left, 'M1 7 11 1 13 2 3 8V14L11 18V12L13 13V22L1 16Z') +
    face(highlight, 'M3 8 13 2V8L3 14Z') +
    face(top, 'M3 14 13 8 21 12 11 18Z') +
    face(right, 'M13 13 23 7V16L13 22Z') +
    face(bright, 'M11 12 21 6 23 7 13 13Z'),
  fold: flange + line(highlight, 'M21 10Q21 3 13 3', 2) + face(highlight, 'M9 3 15 0V7Z'),
  unfold:
    face(top, 'M1 13 14 5 23 10 10 19Z') +
    face(highlight, 'M1 13 6 10 15 16 10 19Z') +
    line(right, 'M10 8 12 9M14 10.5 16 12', 1) +
    line(highlight, 'M3 8Q5 2 11 2', 2) +
    face(highlight, 'M1 4 2 10 8 7Z'),
  relief:
    flange + face(highlight, 'M5 10 9 12V13L13 15 9 17 5 15Z') + line(bright, 'M5 10V15L9 17 13 15', 1.6),
  beam:
    face(top, 'M1 8 11 2H22L12 8Z') +
    face(right, 'M8 10 18 4V13L8 19ZM12 19 22 13V16L12 22Z') +
    face(right, 'M12 8 22 2V5L12 11Z') +
    face(left, 'M8 19 18 13H22L12 19Z') +
    face(highlight, 'M1 8H12V11H8V19H12V22H1V19H5V11H1Z'),
  cope:
    face(top, 'M2 8 13 2 18 5 7 11Z') +
    face(left, 'M2 8 7 11V16L12 19V23L2 17Z') +
    face(right, 'M12 19 23 13V17L12 23ZM7 11 18 5V10L7 16Z') +
    face(highlight, 'M7 16 18 10 23 13 12 19Z'),
  housing:
    tile(top) +
    face(right, 'M5 10 12 6 19 10 12 14Z') +
    face(highlight, 'M7 11 12 8 17 11 12 14Z') +
    oval(top, 9, 9, 1.7, 1.3) +
    oval(top, 15, 9, 1.7, 1.3),
  boss:
    face(left, 'M1 16 12 10 23 16 12 22Z') +
    face(deep, 'M6 6H18V15C18 20 6 20 6 15Z') +
    oval(highlight, 12, 6, 6, 3.8) +
    oval(edge, 12, 6, 2.5, 1.4),
  rib: flange + face(deep, 'M5 6 7 7V16L5 15Z') + face(highlight, 'M7 7 16 11 7 16Z'),
  latch:
    face(left, 'M2 17 12 11 22 17 12 23Z') +
    face(deep, 'M6 3 12 6V20L6 17Z') +
    face(highlight, 'M12 6 18 3 21 9 17 11V17L12 20Z') +
    face(bright, 'M6 3 12 0 18 3 12 6Z') +
    line(edge, 'M12 11 17 11'),
  transform: face(
    highlight,
    'M10.5 6H7L12 1 17 6H13.5V10.5H18V7L23 12 18 17V13.5H13.5V18H17L12 23 7 18H10.5V13.5H6V17L1 12 6 7V10.5H10.5Z',
  ),
  mirror: axis + face(highlight, 'M1 19 9.5 4V19Z') + face(left, 'M23 19 14.5 4V19Z'),
  rectangle: profile('M3 5H21V19H3Z', 'M1 3h4v4H1ZM19 3h4v4h-4ZM1 17h4v4H1ZM19 17h4v4h-4Z'),
  'center-rectangle':
    line(highlight, 'M3 5H21V19H3Z', 1.9) +
    line(top, 'M3 5 21 19M3 19 21 5', 1) +
    oval(gold, 12, 12, 2.3, 2.3),
  circle: profile('M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12ZM12 12H21', 'M10 10h4v4h-4ZM19 10h4v4h-4Z'),
  polyline: profile('M3 17 7 6 15 18 21 4', 'M1 15h4v4H1ZM5 4h4v4H5ZM13 16h4v4h-4ZM19 2h4v4h-4Z'),
  polygon: profile('M2 12 7 3H17L22 12 17 21H7Z', 'M5 1h4v4H5ZM15 19h4v4h-4Z'),
  slot: profile('M7 6H17A6 6 0 0 1 17 18H7A6 6 0 0 1 7 6Z', 'M5 10h4v4H5ZM15 10h4v4h-4Z'),
  ellipse: profile('M22 12A10 7 0 1 1 2 12A10 7 0 1 1 22 12Z', 'M10 10h4v4h-4ZM10 3h4v4h-4Z'),
  assembly:
    face(top, 'M2 12 12 6 22 12 12 18Z') +
    face(left, 'M2 12 12 18V23L2 17Z') +
    face(right, 'M12 18 22 12V17L12 23Z') +
    face(highlight, 'M6 4 12 1 18 4V10L12 13 6 10Z') +
    line(edge, 'M6 4 12 7 18 4M12 7V13', 1),
  insert: view + face(green, 'M16 1H19V5H23V8H19V12H16V8H12V5H16Z'),
  mate:
    face(top, 'M2 5 8 2 14 5V11L8 14 2 11Z') +
    line(edge, 'M2 5 8 8 14 5M8 8V14', 1) +
    face(highlight, 'M10 13 16 10 22 13V19L16 22 10 19Z') +
    line(edge, 'M10 13 16 16 22 13M16 16V22', 1),
  'sweep-joint':
    line(left, 'M4 19V5M4 19H19', 2) +
    line(highlight, 'M7 3Q21 4 21 17', 1.8) +
    face(highlight, 'M17 14 21 20 24 14Z') +
    line(top, 'M4 19 14 9', 4) +
    oval(highlight, 4, 19, 3.4, 3.4) +
    oval(right, 14, 9, 2, 2),
  link:
    line(top, 'M8 11 5 14A4 4 0 0 0 11 20L15 16M16 13 20 9A4 4 0 0 0 14 3L10 7', 3) +
    line(highlight, 'M8.5 15.5 15.5 8.5', 3),
  interference:
    face(top, 'M1 7 8 3 15 7V15L8 19 1 15Z') +
    face(left, 'M9 10 16 6 23 10V18L16 22 9 18Z') +
    line(edge, 'M1 7 8 11V19M8 11 15 7M9 10 16 14 23 10M16 14V22', 1) +
    face(highlight, 'M9 10 15 6.5V15L9 18.5Z'),
  drawing:
    paper +
    oval(right, 9, 12, 4.2, 4.2) +
    oval(bright, 9, 12, 1.8, 1.8) +
    face(highlight, 'M14 13H21V18H14Z'),
  template:
    face(left, 'M3 6H16V22H3Z') +
    face(top, 'M7 2H21V18H7Z') +
    line(right, 'M10 6H18M10 9H16') +
    face(highlight, 'M12 12H21V18H12Z'),
  layout: paper + face(right, 'M4 7H12V10H4ZM15 7H20V17H15Z') + face(highlight, 'M4 12H12V17H4Z'),
  print:
    face(top, 'M6 2H18V10H6Z') +
    face(left, 'M2 7H22V18H2Z') +
    oval(bright, 18, 10, 1.5, 1.5) +
    face(top, 'M6 13H18V22H6Z') +
    line(deep, 'M9 16H15M9 19H13'),
  inspect: oval(left, 9, 9, 7, 7) + oval(top, 9, 9, 4.5, 4.5) + face(highlight, 'M12 15 15 12 23 20 20 23Z'),
  display:
    face(left, 'M2 3H22V17H2Z') +
    face(deep, 'M4 5H20V15H4Z') +
    line(top, 'M12 17V21M7 21H17', 2) +
    face(bright, 'M7 10 12 7 17 10 12 13Z'),
  fit: focus + `<g transform="translate(4 4) scale(.667)">${view}</g>`,
  view,
  grid: line(left, 'M2 2H22V22H2ZM2 9H22M2 15H22M9 2V22M15 2V22') + face(highlight, 'M9 9H15V15H9Z'),
  normal: face(left, 'M1 15 12 9 23 15 12 21Z') + face(highlight, 'M10.5 15V7H7L12 1 17 7H13.5V15Z'),
  camera:
    face(left, 'M2 7H6L8 4H16L18 7H22V20H2Z') +
    oval(highlight, 12, 13, 5.5, 5.5) +
    oval(right, 12, 13, 3, 3) +
    oval(bright, 13, 12, 1, 1),
  undo,
  redo: `<g transform="translate(24) scale(-1 1)">${undo}</g>`,
  hide: eye + line(edge, 'M2 3 22 21', 4) + line(top, 'M2 3 22 21', 2),
  show: eye,
}

export function cadIcon(name: string, size: number) {
  if (!Object.hasOwn(symbols, name)) return undefined
  return `<svg class="cad-icon" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><g stroke="${edge}" stroke-width="1.1" stroke-linejoin="round" stroke-linecap="round" fill-rule="evenodd">${symbols[name]}</g></svg>`
}

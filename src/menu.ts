import { initIcons } from './icons'
import { el, render } from './panels'
import type { Viewport } from './viewport'
export type Run = (action: string) => void
const pop = () => el('menu')
let trigger: HTMLElement | undefined
let hoverTimer: number | undefined
const expanded = () => pop().querySelector<HTMLButtonElement>('button[aria-expanded=true]')
function collapse() {
  window.clearTimeout(hoverTimer)
  const button = expanded()
  if (button) {
    el(button.getAttribute('aria-controls')!).hidden = true
    button.setAttribute('aria-expanded', 'false')
  }
}
export function hideMenu() {
  collapse()
  pop().hidden = true
  pop().onpointerover = null
  trigger?.setAttribute('aria-expanded', 'false')
  trigger = undefined
}

function place(anchor: { x: number; y: number; w?: number; h?: number; pointer?: boolean }, m = pop()) {
  initIcons()
  m.classList.remove('inline')
  m.style.left = m.style.top = '0px'
  m.hidden = false
  m.scrollTop = 0
  const [x, y] = render('menu-placement', {
    anchor: {
      ...anchor,
      nested: m !== pop(),
      width: m.offsetWidth,
      height: m.offsetHeight,
      vw: innerWidth,
      vh: innerHeight,
    },
  }).split(',')
  if (x === 'inline') {
    m.classList.add('inline')
    return
  }
  m.style.left = x + 'px'
  m.style.top = y + 'px'
}

function expand(button: HTMLButtonElement, source: 'hover' | 'click' | 'key') {
  const panel = el(button.getAttribute('aria-controls')!)
  const wasOpen = !panel.hidden
  collapse()
  if (wasOpen && panel.classList.contains('inline') && source === 'click') return
  const { x, y, width, height } = button.getBoundingClientRect()
  place({ x, y, w: width, h: height }, panel)
  if (panel.classList.contains('inline')) {
    if (source === 'hover') {
      panel.hidden = true
      return
    }
    panel.scrollIntoView({ block: 'nearest' })
  }
  button.setAttribute('aria-expanded', 'true')
  if (source === 'key') panel.querySelector<HTMLButtonElement>('button:enabled')?.focus()
}

// Avoid firing workbench shortcuts while a popup owns the keyboard.
// Enter and Space activate focused buttons through normal browser behavior.
export function menuKey(e: KeyboardEvent) {
  const m = pop()
  if (m.hidden) return false
  window.clearTimeout(hoverTimer)
  const parent = expanded()
  const current = document.activeElement
  if (parent && (e.key === 'ArrowLeft' || e.key === 'Escape')) {
    e.preventDefault()
    collapse()
    parent.focus()
  } else if (
    e.key === 'ArrowRight' &&
    current instanceof HTMLButtonElement &&
    m.contains(current) &&
    current.hasAttribute('aria-controls')
  ) {
    e.preventDefault()
    expand(current, 'key')
  } else if (e.key === 'Escape' || e.key === 'Tab') {
    const restore = trigger
    hideMenu()
    if (e.key === 'Escape') e.preventDefault()
    restore?.focus({ preventScroll: true })
  } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
    e.preventDefault()
    const level = parent ? el(parent.getAttribute('aria-controls')!) : m
    const choices = Array.from(
      level.querySelectorAll<HTMLButtonElement>(':scope > button[data-choice]:enabled'),
    )
    const i = choices.findIndex((choice) => choice === document.activeElement)
    const last = choices.length - 1
    let next = 0
    if (e.key === 'End') next = last
    if (e.key === 'ArrowDown') next = i === last ? 0 : i + 1
    if (e.key === 'ArrowUp') next = i <= 0 ? last : i - 1
    choices[next]?.focus()
  }
  return true
}

export function menu(
  btn: HTMLElement,
  v: Viewport,
  run: Run,
  workspaces: {
    studio_open: boolean
    assembly_open: boolean
    manufacturing_open: boolean
    manufacturing: boolean
  },
  exchange = '',
) {
  const kind = btn.dataset.menu!
  const open = btn.getAttribute('aria-expanded') === 'true'
  hideMenu()
  if (open) return
  const f = v.project.features[v.selected]
  const m = pop()
  m.innerHTML = render('menu', {
    ...workspaces,
    name: kind,
    assembly: v.assembly,
    center: v.center,
    has_part: !!v.part,
    rows: f ? [f] : [],
    selected: f ? 0 : -1,
    values: {
      material: v.project.material,
      exchange,
      view: v.view,
      style: v.style,
      dims: String(v.dims),
      grid: String(v.showGrid),
      snap: v.snap ? v.pitch + ' mm' : 'Snap off',
      theme: document.documentElement.dataset.pref ?? 'System',
    },
  })
  trigger = btn
  btn.setAttribute('aria-expanded', 'true')
  const { x, y, width, height } = btn.getBoundingClientRect()
  place({ x, y, w: width, h: height })
  m.onpointerover = (e) => {
    if (e.pointerType !== 'mouse') return
    const button = (e.target as Element).closest<HTMLButtonElement>('button[data-choice]')
    window.clearTimeout(hoverTimer)
    if (!button || button.parentElement !== m || button === expanded()) return
    if (button.hasAttribute('aria-controls'))
      hoverTimer = window.setTimeout(() => expand(button, 'hover'), 150)
    else if (!m.querySelector('.submenu.inline:not([hidden])')) hoverTimer = window.setTimeout(collapse, 150)
  }
  m.onclick = (e) => {
    const choice = (e.target as Element).closest<HTMLButtonElement>('button[data-choice]')
    if (!choice || choice.disabled) return
    if (choice.hasAttribute('aria-controls')) return expand(choice, e.detail ? 'click' : 'key')
    hideMenu()
    run(choice.dataset.choice!)
    if (kind === 'workspaces' && !e.detail && !document.querySelector('dialog[open]'))
      document.querySelector<HTMLButtonElement>('[data-menu=workspaces]')?.focus({ preventScroll: true })
  }
}
export const views = ['Isometric', 'Top', 'Front', 'Right', 'Back', 'Left', 'Bottom', 'Dimetric', 'Trimetric']
export const styles = ['Shaded + edges', 'Shaded', 'X-ray']
export const themes = ['System', 'Light', 'Dark']

export function contextMenu(x: number, y: number, state: object, run: Run) {
  hideMenu()
  const m = pop()
  m.innerHTML = render('context', state)
  place({ x, y, pointer: true })
  m.onclick = (e) => {
    const button = (e.target as Element).closest<HTMLButtonElement>('button[data-choice]')
    if (!button || button.disabled) return
    hideMenu()
    run(button.dataset.choice!)
  }
}

import uiURL from './workbench.wasm?url'
import { initIcons } from './icons'
type Workbench = {
  memory: WebAssembly.Memory
  __wasm_call_ctors(): void
  blood_alloc(n: number, a: number): number
  blood_free(p: number, n: number): void
  ui_render(p: number, n: number, out: number, size: number): number
}
let ui: Workbench, out: number
const size = 2 * 1024 * 1024
export const el = (id: string) => document.getElementById(id)!
export async function boot() {
  const data = await fetch(uiURL).then((r) => r.arrayBuffer())
  ui = (await WebAssembly.instantiate(data)).instance.exports as unknown as Workbench
  ui.__wasm_call_ctors()
  out = ui.blood_alloc(size, 16)
  const theme = document.createElement('style')
  theme.id = 'bloodui-theme'
  theme.textContent = render('theme')
  document.head.append(theme)
  document.body.innerHTML = render('shell')
  initIcons()
}
export function render(region_name: string, state: object = {}) {
  const input = new TextEncoder().encode(JSON.stringify({ ...state, region_name }))
  const p = ui.blood_alloc(input.length, 16)
  try {
    new Uint8Array(ui.memory.buffer, p, input.length).set(input)
    const n = ui.ui_render(p, input.length, out, size)
    if (!n) throw new Error('Cannot render Blood UI region ' + region_name)
    return new TextDecoder().decode(new Uint8Array(ui.memory.buffer, out, n))
  } finally {
    ui.blood_free(p, input.length)
  }
}

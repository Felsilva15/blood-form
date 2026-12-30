// WebAssembly transport for the offline viewer. Blood owns the catalog,
// evaluation, reports, files and interaction state. Only copy display data.
import type { Part } from './engine.ts'

type Runtime = {
  memory: WebAssembly.Memory
  __wasm_call_ctors(): void
  blood_alloc(n: number, alignment: number): number
  blood_free(p: number, n: number): void
}
type Writer = (p: number, n: number, out: number, size: number) => number
type Kernel = Runtime & {
  cad_gallery_count(): number
  cad_gallery_batch(start: number, ...args: Parameters<Writer>): number
  cad_gallery_run(id: number, kind: number, ...args: Parameters<Writer>): number
}
type UI = Runtime & { ui_gallery: Writer }
type Point = { x: number; y: number; z: number }
export type Row = {
  title: string
  status: string
  note: string
  recipe: string
  solid: boolean
  centroid: number[]
  volume: number
  area: number
  euler: number
  shells: number
  voids: number
  editable: boolean
  preview: boolean
  secondary: boolean
  surface: boolean
  sheet: boolean
  azimuth: number
  elevation: number
  assembly: boolean
  lines?: Point[][]
}
type Surface = Pick<Part['mesh'], 'vertProperties' | 'triVerts'>
type Body = Pick<Part, 'box' | 'assembly' | 'mesh'>
export type Preview = (Body | (Surface & { secondMesh?: Surface })) & { sectionLines?: Point[][] }
export type Reply = {
  state: unknown
  effect: string
  html: string
  selected: number
  azimuth: number
  elevation: number
  filename: string
  kind: number
}

const encoder = new TextEncoder()
const decoder = new TextDecoder()
function request(module: Runtime, input: string, write: Writer, capacity = 128 * 1024) {
  const data = encoder.encode(input)
  const p = module.blood_alloc(data.length, 16)
  try {
    new Uint8Array(module.memory.buffer, p, data.length).set(data)
    for (;;) {
      const size = capacity
      const out = module.blood_alloc(size, 16)
      try {
        const n = write(p, data.length, out, size)
        if (n <= 0) throw new Error('Blood rejected the gallery request.')
        if (n <= size) return new Uint8Array(module.memory.buffer, out, n).slice()
        capacity = n
      } finally {
        module.blood_free(out, size)
      }
    }
  } finally {
    module.blood_free(p, data.length)
  }
}

export async function galleryKernel(wasm: BufferSource) {
  const buffers: (Omit<Body, 'assembly'> | Surface)[] = []
  function receive(...args: number[]) {
    const [v, nv, t, nt, o, no, s, ns] = args
    const [k, nk] = args.slice(16, 18)
    const mem = kernel.memory.buffer
    const vertices = new Float64Array(mem, v, nv).slice()
    const indices = new Uint32Array(mem, t, nt).slice()
    const surface = { vertProperties: vertices, triVerts: indices }
    if (!ns) {
      buffers.push(surface)
      return
    }
    const stats = new Float64Array(mem, s, ns)
    buffers.push({
      mesh: {
        ...surface,
        source: new Uint32Array(mem, o, no).slice(),
        faceKeys: new Uint32Array(mem, k, nk).slice(),
      },
      box: { min: [stats[2], stats[3], stats[4]], max: [stats[5], stats[6], stats[7]] },
    })
  }
  const { instance } = await WebAssembly.instantiate(wasm, { env: { cad_receive: receive } })
  const kernel = instance.exports as unknown as Kernel
  kernel.__wasm_call_ctors()
  function read(id: number, kind: number) {
    buffers.length = 0
    return request(
      kernel,
      new Date().toISOString(),
      (...args) => kernel.cad_gallery_run(id, kind, ...args),
      kind ? 1024 * 1024 : 64 * 1024,
    )
  }
  return {
    count: kernel.cad_gallery_count(),
    read,
    *batches() {
      const stamp = new Date().toISOString()
      let cursor = 0
      do {
        buffers.length = 0
        const bytes = request(kernel, stamp, (...args) => kernel.cad_gallery_batch(cursor, ...args))
        const batch = JSON.parse(decoder.decode(bytes)) as { rows: Row[]; next: number }
        const views = batch.rows.map(({ preview, secondary, assembly, lines }) => {
          if (!preview) return undefined
          const first = buffers.shift()
          if (!first) throw new Error('Missing Blood display buffer.')
          if ('mesh' in first) return { ...first, assembly, sectionLines: lines }
          const secondMesh = secondary ? buffers.shift() : undefined
          if (secondary && (!secondMesh || 'mesh' in secondMesh)) throw new Error('Missing second surface.')
          return { ...first, sectionLines: lines, secondMesh: secondMesh as Surface | undefined }
        })
        if (buffers.length) throw new Error('Unmatched Blood display buffer.')
        cursor = batch.next
        yield { rows: batch.rows.map(({ lines: _, ...row }) => row), views }
      } while (cursor)
    },
  }
}

export async function galleryUI(wasm: BufferSource) {
  const { instance } = await WebAssembly.instantiate(wasm)
  const ui = instance.exports as unknown as UI
  ui.__wasm_call_ctors()
  let state: unknown
  return (event: string, fields: object = {}) => {
    const data = request(ui, JSON.stringify({ state, event, ...fields }), ui.ui_gallery)
    const reply = JSON.parse(decoder.decode(data)) as Reply
    state = reply.state
    return reply
  }
}

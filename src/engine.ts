import type { Feature, Instance } from './project.ts'

export type ModelEdge = { owner: number; code: number; segments: number[] }
export type FaceRef = { owner: number; code: number }
export type Frame = {
  error: number
  origin: number[]
  u: number[]
  v: number[]
  normal: number[]
  face?: FaceRef
}
export type Part = {
  assembly: boolean
  frames: Map<number, Frame>
  edges: ModelEdge[]
  mesh: { vertProperties: Float64Array; triVerts: Uint32Array; source: Uint32Array; faceKeys: Uint32Array }
  box: { min: [number, number, number]; max: [number, number, number] }
  centroid: [number, number, number]
  volume: number
  area: number
  planes: number[]
  inactive: Set<number>
}
type Kernel = {
  memory: WebAssembly.Memory
  __wasm_call_ctors(): void
  blood_alloc(n: number, alignment: number): number
  blood_free(p: number, n: number): void
  cad_build(p: number, len: number): number
  cad_section(p: number, n: number, axis: number, percent: number): number
  cad_assembly(p: number, n: number): number
  cad_rebase(p: number, n: number, index: number, parent: number, out: number, size: number): number
  cad_mass(volume: number, density: number): number
  cad_units(v: number, toMM: number): number
  cad_outline(p: number, n: number, z: number, out: number, len: number): number
  cad_draw(kind: number, p: number, n: number, out: number, len: number): number
  cad_dxf(p: number, len: number, out: number, size: number): number
  cad_stl(v: number, nv: number, t: number, nt: number, out: number, size: number): number
  cad_step(
    v: number,
    nv: number,
    t: number,
    nt: number,
    owners: number,
    count: number,
    stamp: number,
    len: number,
    out: number,
    size: number,
  ): number
  cad_edge_length(p: number, n: number): number
  cad_distance(x: number, y: number, z: number): number
  cad_snap(x: number, pitch: number): number
}
export const errors = [
  '',
  'Use a valid profile and 3–64 polygon sides.',
  'Values must be finite and within ±10,000.',
  'Dimensions must be at least 0.01 mm.',
  'Slot width must be at least its length.',
  'Radius cannot exceed half the smaller side.',
  'Chamfer must be less than half the depth and profile size.',
  'Make the chamfer smaller than the corner radius.',
  'Choose an earlier reference plane.',
  'A pattern needs 1–64 instances.',
  'Pattern spacing must be positive.',
  'Use a blind cut for a chamfer and one row for a circular pattern.',
  'Limit reached (128 features or 512 instances).',
  'Invalid parameters. Use integers for counts.',
  'Mesh construction failed.',
  'Add a solid before cutting.',
  'This cut removes the entire part.',
  'Use 3–96 distinct corners without crossings or collinear edges.',
  'Choose an earlier sketch as the extrusion profile.',
  'Use an inner diameter smaller than the outer diameter.',
  'Choose a section position between 0 and 100 percent.',
  'This edge is unavailable. Choose a surviving sharp edge or rim.',
  'Use a positive size of at least 0.01 mm, smaller than the adjacent faces.',
  'An operation already uses this edge. Edit or suppress it first.',
  'Choose a straight top edge as the rotation axis.',
  'The reference face or plane is unavailable. Restore it or select another reference.',
  'Use symmetric depth or a positive second depth with a blind extrusion.',
  'Draft needs one blind direction, no bevel and an angle that leaves a valid end profile.',
  'Choose an earlier instance and unfix the moving part first.',
  'Equal sides requires a rectangle sketch.',
]

export async function startEngine(wasm: BufferSource) {
  let resultPart: Part | null = null
  let assembly = false
  let frames = new Map<number, Frame>()
  const { instance } = await WebAssembly.instantiate(wasm, { env: { cad_receive: receive } })
  const e = instance.exports as unknown as Kernel
  e.__wasm_call_ctors()

  // The kernel sends read-only, fully evaluated data. Copy it before the
  // synchronous call returns and the Blood arena is released.
  function receive(
    v: number,
    nv: number,
    t: number,
    nt: number,
    o: number,
    no: number,
    s: number,
    ns: number,
    z: number,
    nz: number,
    a: number,
    na: number,
    l: number,
    nl: number,
    r: number,
    nr: number,
    k: number,
    nk: number,
    f: number,
    nf: number,
  ) {
    const data = e.memory.buffer
    frames = new Map()
    const axes = new Float64Array(data, r, nr)
    for (let j = 0; j < nr; j += 13) {
      const triple = (offset: number) => Array.from(axes.subarray(j + offset, j + offset + 3))
      frames.set(j / 13 < 3 ? -1 - j / 13 : j / 13 - 3, {
        error: axes[j],
        origin: triple(1),
        u: triple(4),
        v: triple(7),
        normal: triple(10),
      })
    }
    if (!ns) return
    // A triangle key is valid only in this result. Persist the owning
    // feature and the local face code that Blood resolved for that key.
    const faces = new Float64Array(data, f, nf)
    for (let j = 0; j < nf; j += 15) {
      const triple = (offset: number) => Array.from(faces.subarray(j + offset, j + offset + 3))
      frames.set(faces[j], {
        error: 0,
        face: { owner: faces[j + 1], code: faces[j + 2] },
        origin: triple(3),
        u: triple(6),
        v: triple(9),
        normal: triple(12),
      })
    }
    const [volume, area, x, y, h, u, w, d, cx, cy, cz] = new Float64Array(data, s, ns)
    const lines = new Float64Array(data, l, nl)
    const groups = new Map<string, ModelEdge>()
    for (let j = 0; j < nl; j += 8) {
      const owner = lines[j],
        code = lines[j + 1],
        id = owner + '/' + code
      let edge = groups.get(id)
      if (!edge) {
        edge = { owner, code, segments: [] }
        groups.set(id, edge)
      }
      edge.segments.push(...lines.subarray(j + 2, j + 8))
    }
    resultPart = {
      assembly,
      edges: [...groups.values()],
      frames,
      mesh: {
        vertProperties: new Float64Array(data, v, nv).slice(),
        triVerts: new Uint32Array(data, t, nt).slice(),
        source: new Uint32Array(data, o, no).slice(),
        faceKeys: new Uint32Array(data, k, nk).slice(),
      },
      volume,
      area,
      centroid: [cx, cy, cz],
      box: { min: [x, y, h], max: [u, w, d] },
      planes: Array.from(new Float64Array(data, z, nz)),
      inactive: new Set(new Uint32Array(data, a, na)),
    }
  }

  function buffer<T>(size: number, use: (addr: number) => T): T {
    const addr = e.blood_alloc(size, 16)
    if (!addr) throw new Error('Insufficient modeling memory.')
    try {
      return use(addr)
    } finally {
      e.blood_free(addr, size)
    }
  }
  function json<T>(value: unknown, use: (p: number, n: number) => T) {
    const bytes = new TextEncoder().encode(JSON.stringify(value))
    return buffer(bytes.length, (p) => {
      new Uint8Array(e.memory.buffer, p, bytes.length).set(bytes)
      return use(p, bytes.length)
    })
  }
  function result(size: number, write: (p: number, n: number) => number) {
    return buffer(size, (p) => {
      const n = write(p, size)
      if (!n || n > size) throw new Error('Unable to encode this geometry. Check the profile and dimensions.')
      return new Uint8Array(e.memory.buffer, p, n).slice()
    })
  }
  function build(fs: Feature[], instances?: Instance[]): Part | null {
    resultPart = null
    assembly = !!instances
    const status = instances ? json({ features: fs, instances }, e.cad_assembly) : json(fs, e.cad_build)
    if (status) {
      const f = fs[Math.floor(status / 100) - 1]
      throw new Error((f ? f.name + ' — ' : '') + errors[status % 100])
    }
    return resultPart
  }
  function solidFile({ mesh, assembly }: Part, format: 'stl' | 'step') {
    const { vertProperties: v, triVerts: t } = mesh
    const stamp = format === 'step' ? new TextEncoder().encode(new Date().toISOString()) : null
    // Only assembly source IDs identify occurrences. Studio IDs identify features.
    const owners = stamp && assembly ? mesh.source : null
    return buffer(v.byteLength + t.byteLength + (owners?.byteLength ?? 0) + (stamp?.length ?? 0), (p) => {
      const q = p + v.byteLength
      new Float64Array(e.memory.buffer, p, v.length).set(v)
      new Uint32Array(e.memory.buffer, q, t.length).set(t)
      if (stamp) {
        const at = q + t.byteLength
        if (owners) new Uint32Array(e.memory.buffer, at, owners.length).set(owners)
        const date = at + (owners?.byteLength ?? 0)
        new Uint8Array(e.memory.buffer, date, stamp.length).set(stamp)
        const write = (out: number, size: number) =>
          e.cad_step(p, v.length, q, t.length, at, owners?.length ?? 0, date, stamp.length, out, size)
        // STEP is variable length. Cap the initial allocation and retry at
        // the exact size returned by Blood if the file is larger.
        const capacity = Math.min(8 * 1024 * 1024, 8192 + v.byteLength * 16)
        const data = buffer(capacity, (out) => {
          const n = write(out, capacity)
          if (!n) throw new Error('STEP export failed. Check for open, overlapping or degenerate faces.')
          return n > capacity ? n : new Uint8Array(e.memory.buffer, out, n).slice()
        })
        return typeof data === 'number' ? result(data, write) : data
      }
      return result(84 + (50 * t.length) / 3, (out, size) => e.cad_stl(p, v.length, q, t.length, out, size))
    })
  }
  return {
    build,
    get frames() {
      return frames
    },
    section: (fs: Feature[], axis: number, percent: number): Part | null => {
      resultPart = null
      assembly = false
      const code = json(fs, (p, n) => e.cad_section(p, n, axis, percent))
      if (code) throw new Error(errors[code % 100])
      return resultPart
    },
    edgeLength: (segments: number[]) =>
      buffer(8 * segments.length, (p) => {
        new Float64Array(e.memory.buffer, p, segments.length).set(segments)
        return e.cad_edge_length(p, segments.length)
      }),
    rebase: (items: Instance[], index: number, parent: number) =>
      json(items, (p, n) =>
        buffer(32, (out) => {
          const status = e.cad_rebase(p, n, index, parent, out, 4)
          if (status) throw new Error(errors[status])
          const [x, y, z, angle] = new Float64Array(e.memory.buffer, out, 4)
          return { x, y, z, angle, parent }
        }),
      ),
    mass: e.cad_mass,
    units: (v: number, toMM: boolean) => e.cad_units(v, Number(toMM)),
    outline: (f: Feature, z: number) =>
      json(f, (p, n) =>
        buffer(4096, (out) => {
          const count = e.cad_outline(p, n, z, out, 512)
          if (!count) throw new Error('Invalid sketch profile.')
          return new Float64Array(e.memory.buffer, out, count).slice()
        }),
      ),
    draw: (shape: number, points: Feature['path']) =>
      json(points, (p, n) =>
        buffer(40, (out) => {
          if (!e.cad_draw(shape, p, n, out, 5))
            throw new Error('Choose two distinct points with a nonzero size.')
          const [width, length, x, y, angle] = new Float64Array(e.memory.buffer, out, 5)
          return {
            shape: shape === 9 ? 0 : shape,
            width,
            length,
            x,
            y,
            angle,
            path: shape === 4 ? points : [],
          }
        }),
      ),
    stl: (part: Part) => solidFile(part, 'stl'),
    step: (part: Part) => solidFile(part, 'step'),
    snap: e.cad_snap,
    distance: e.cad_distance,
    dxf: (f: Feature) => json(f, (p, n) => result(1024 * 1024, (out, size) => e.cad_dxf(p, n, out, size))),
  }
}
export type Engine = Awaited<ReturnType<typeof startEngine>>

import type { Feature, Instance } from './project.ts'

export type SeamFinish = { kind: 'fillet' | 'chamfer'; distance: number; opposite?: number }
type Vector = { x: number; y: number; z: number }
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
  analytic: { volume: number; area: number; centroid: [number, number, number] } | null
  /** Unit-density centroidal tensor in mm^5, xx yy zz xy xz yz. */
  inertia: [number, number, number, number, number, number]
  topology: { shells: number; voids: number; euler: number; patches: number }
  planes: number[]
  inactive: Set<number>
}
/** The planar boundary of the tessellation. Loop entries index Part.mesh.vertProperties.
 * Shell parents are one-based. Zero means an outer shell. */
export type PlanarBoundary = {
  shells: {
    instance: number
    parent: number
    volume: number
    faces: { normal: { x: number; y: number; z: number }; loops: number[][] }[]
  }[]
}
type Kernel = {
  memory: WebAssembly.Memory
  __wasm_call_ctors(): void
  blood_alloc(n: number, alignment: number): number
  blood_free(p: number, n: number): void
  cad_build(p: number, len: number): number
  cad_sew(p: number, n: number): number
  cad_extrude_surface(p: number, n: number): number
  cad_sew_surfaces(p: number, n: number): number
  cad_thicken(p: number, n: number): number
  cad_fillet_prism(p: number, n: number): number
  cad_open_shell(p: number, n: number): number
  cad_combine(p: number, n: number): number
  cad_split(p: number, n: number): number
  cad_section(p: number, n: number, axis: number, percent: number): number
  cad_assembly(p: number, n: number): number
  cad_rebase(p: number, n: number, index: number, parent: number, out: number, size: number): number
  cad_mass(volume: number, density: number): number
  cad_units(v: number, toMM: number): number
  cad_constraint_seed(p: number, n: number, out: number, size: number): number
  cad_solve_sketch(p: number, n: number, out: number, size: number): number
  cad_turn_axis(p: number, n: number): number
  cad_outline(p: number, n: number, z: number, out: number, len: number): number
  cad_draw(kind: number, p: number, n: number, out: number, len: number): number
  cad_dxf(p: number, len: number, out: number, size: number): number
  cad_stl(v: number, nv: number, t: number, nt: number, out: number, size: number): number
  cad_prism_step(p: number, n: number, stamp: number, len: number, out: number, size: number): number
  cad_sewn_step(p: number, n: number, stamp: number, len: number, out: number, size: number): number
  cad_fillet_prism_step(p: number, n: number, stamp: number, len: number, out: number, size: number): number
  cad_combine_step(p: number, n: number, stamp: number, len: number, out: number, size: number): number
  cad_analytic_step(p: number, n: number, stamp: number, len: number, out: number, size: number): number
  cad_boundary(
    v: number,
    nv: number,
    t: number,
    nt: number,
    owners: number,
    count: number,
    out: number,
    size: number,
  ): number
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
  'Revolve, Sweep and Loft require one sketch without draft, patterns, chamfers or extra depths.',
  'Revolve needs 0.1–360° and a profile to the right of the axis. Only a straight edge may touch it.',
  'Check the Sweep or Loft offsets and use a positive end scale that keeps the section in range.',
  'The result is not a closed manifold. Check for touching edges, points or collapsed faces.',
  'Unsupported analytic boundary.',
  'Invalid sketch constraint.',
  'Sketch constraint uses a degenerate segment.',
  'Sketch constraints conflict or did not converge.',
  'Choose either Cut or Intersect for one operation.',
  'Choose a finite split plane with a nonzero normal.',
  'The split plane must cross the interior of the part.',
  'Invalid thickness or collapsed offset. Reduce the wall thickness.',
  'Choose a supported face for the opening or thickening.',
  'This shell or offset needs a supported solid and compatible settings.',
  'Invalid path sweep or multi-section loft. Check the rail stations, scale and turns.',
  'Invalid screw sweep. Check the axis, pitch, turns and clearance between sections.',
  'Invalid body transform. Check the axis, scale, pivot and copy settings.',
  'The Boolean operation needs two closed solids.',
  'The Boolean result is empty.',
  'Invalid sewing input, tolerance or planar polygon.',
  'Sewing requires a closed manifold without open or overlapping faces.',
  'Invalid surface, thickness or sampling grid.',
  'The sheet has a singular tangent or a crease.',
  'The offset folds or collapses. Reduce thickness or refine the grid.',
  'The thickened sheet intersects itself or has an invalid boundary.',
  'Invalid or singular surface patch, patch count or grid size.',
  'Patch seams must form one closed, non-intersecting shell.',
  'Surface integration failed to converge within the patch budget.',
  'Invalid or unsupported trimmed surface, extrusion vector or grid.',
  'The extrusion projection folds or does not define a regular prism.',
  'Invalid prism outline, corner radii or height.',
  'The fillets overlap or cannot fit the prism outline.',
  'Invalid shell thickness or opening selection.',
  'The shell needs a convex planar solid and unambiguous planar openings.',
  'The shell collapses, disconnects or has an invalid boundary.',
  'Seam finishing needs intersecting spheres or parallel cylinders with matching end planes.',
  'The seam finish is invalid or exceeds the available wall.',
]

export async function startEngine(wasm: BufferSource) {
  const exactSources = new WeakMap<Part, { data: Uint8Array; writer: Kernel['cad_analytic_step'] }>()
  let splitOutputs: Part[] | null = null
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
    const [
      volume,
      area,
      x,
      y,
      h,
      u,
      w,
      d,
      cx,
      cy,
      cz,
      xx,
      yy,
      zz,
      xy,
      xz,
      yz,
      shells,
      voids,
      euler,
      patches,
    ] = new Float64Array(data, s, ns)
    const measures = new Float64Array(data, s, ns)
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
      analytic:
        ns === 26
          ? { volume: measures[21], area: measures[22], centroid: [measures[23], measures[24], measures[25]] }
          : null,
      inertia: [xx, yy, zz, xy, xz, yz],
      topology: { shells, voids, euler, patches },
      box: { min: [x, y, h], max: [u, w, d] },
      planes: Array.from(new Float64Array(data, z, nz)),
      inactive: new Set(new Uint32Array(data, a, na)),
    }
    splitOutputs?.push(resultPart)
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
    return sendBytes(new TextEncoder().encode(JSON.stringify(value)), use)
  }
  function sendBytes<T>(bytes: Uint8Array, use: (p: number, n: number) => T) {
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
  function pointQuery(data: Pick<Feature, 'path' | 'constraints'>, query: Kernel['cad_solve_sketch']) {
    const length = data.path.length
    if (!length || length > 96) throw new Error(errors[35])
    return json(data, (p, n) =>
      buffer(16 * length, (out) => {
        const code = query(p, n, out, 2 * length)
        if (code) throw new Error(errors[code])
        const coords = new Float64Array(e.memory.buffer, out, 2 * length)
        return Array.from({ length }, (_, i) => ({ x: coords[2 * i], y: coords[2 * i + 1] }))
      }),
    )
  }
  function build(fs: Feature[], instances?: Instance[]): Part | null {
    resultPart = null
    assembly = !!instances
    const source = instances ? { features: fs, instances } : fs
    const data = new TextEncoder().encode(JSON.stringify(source))
    const status = sendBytes(data, instances ? e.cad_assembly : e.cad_build)
    if (status) {
      const f = fs[Math.floor(status / 100) - 1]
      throw new Error((f ? f.name + ' — ' : '') + errors[status % 100])
    }
    const built = resultPart as Part | null
    if (built?.analytic) exactSources.set(built, { data, writer: e.cad_analytic_step })
    return built
  }
  function step(part: Part) {
    const source = exactSources.get(part)
    if (!source && part.analytic)
      throw new Error('Analytic STEP requires the original evaluated part. Rebuild from the source project.')
    if (!source) return solidFile(part, 'step')
    const { data, writer } = source
    const stamp = new TextEncoder().encode(new Date().toISOString())
    return buffer(data.byteLength + stamp.byteLength, (p) => {
      const q = p + data.byteLength
      new Uint8Array(e.memory.buffer, p, data.length).set(data)
      new Uint8Array(e.memory.buffer, q, stamp.length).set(stamp)
      const encode = (out: number, size: number) => writer(p, data.length, q, stamp.length, out, size)
      const count = encode(0, 0)
      if (!count) throw new Error('Unable to export this analytic STEP boundary.')
      return result(count, encode)
    })
  }
  function solidFile({ mesh, assembly }: Part, format: 'stl' | 'step' | 'boundary') {
    const { vertProperties: v, triVerts: t } = mesh
    const stamp = format === 'step' ? new TextEncoder().encode(new Date().toISOString()) : null
    // Only assembly source IDs identify occurrences. Studio IDs identify features.
    const owners = format !== 'stl' && assembly ? mesh.source : null
    return buffer(v.byteLength + t.byteLength + (owners?.byteLength ?? 0) + (stamp?.length ?? 0), (p) => {
      const q = p + v.byteLength
      new Float64Array(e.memory.buffer, p, v.length).set(v)
      new Uint32Array(e.memory.buffer, q, t.length).set(t)
      const at = q + t.byteLength
      if (owners) new Uint32Array(e.memory.buffer, at, owners.length).set(owners)
      if (format === 'boundary') {
        const write = (out: number, n: number) =>
          e.cad_boundary(p, v.length, q, t.length, at, owners?.length ?? 0, out, n)
        const count = write(0, 0)
        if (!count) throw new Error('Invalid planar boundary.')
        return result(count, write)
      }
      if (stamp) {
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
  function splitRequest(request: object) {
    const halves: Part[] = []
    assembly = false
    resultPart = null
    splitOutputs = halves
    try {
      const code = json(request, e.cad_split)
      if (code) throw new Error(errors[code % 100])
      if (halves.length !== 2) throw new Error('Missing split result.')
      return { negative: halves[0], positive: halves[1] }
    } finally {
      splitOutputs = null
    }
  }
  return {
    build,
    get frames() {
      return frames
    },
    thicken(
      surface: import('./queries.ts').Surface,
      thickness: number,
      stepsU = 12,
      stepsV = 12,
      symmetric = false,
      loops?: import('./queries.ts').TrimLoops,
    ): Part {
      resultPart = null
      assembly = false
      const code = json(
        { surface, thickness, steps_u: stepsU, steps_v: stepsV, symmetric, loops },
        e.cad_thicken,
      )
      if (code) throw new Error(errors[code])
      if (!resultPart) throw new Error(errors[54])
      return resultPart
    },
    sew(faces: { points: Vector[] }[], tolerance = 1e-8): Part {
      resultPart = null
      assembly = false
      const code = json({ faces, tolerance }, e.cad_sew)
      if (code) throw new Error(errors[code % 100])
      if (!resultPart) throw new Error(errors[50])
      return resultPart
    },
    extrudeSurface(
      surface: import('./queries.ts').Surface,
      loops: import('./queries.ts').TrimLoops,
      vector: Vector,
      steps = 12,
    ): Part {
      resultPart = null
      assembly = false
      const data = new TextEncoder().encode(JSON.stringify({ surface, loops, vector, steps }))
      const code = sendBytes(data, e.cad_extrude_surface)
      if (code) throw new Error(errors[code])
      const part = resultPart as Part | null
      if (!part?.analytic) throw new Error(errors[57])
      exactSources.set(part, { data, writer: e.cad_prism_step })
      return part
    },
    sewSurfaces(surfaces: import('./queries.ts').Surface[], steps = 8): Part {
      resultPart = null
      assembly = false
      const data = new TextEncoder().encode(JSON.stringify({ surfaces, steps }))
      const code = sendBytes(data, e.cad_sew_surfaces)
      if (code) throw new Error(errors[code])
      const part = resultPart as Part | null
      if (!part?.analytic) throw new Error(errors[57])
      exactSources.set(part, { data, writer: e.cad_sewn_step })
      return part
    },
    filletPrism(points: { x: number; y: number }[], radii: number[], height: number): Part {
      resultPart = null
      assembly = false
      const data = new TextEncoder().encode(JSON.stringify({ points, radii, height }))
      const code = sendBytes(data, e.cad_fillet_prism)
      if (code) throw new Error(errors[code])
      const part = resultPart as Part | null
      if (!part?.analytic) throw new Error(errors[61])
      exactSources.set(part, { data, writer: e.cad_fillet_prism_step })
      return part
    },
    openShell(features: Feature[], thickness: number, openings: number[]): Part {
      resultPart = null
      assembly = false
      const code = json({ features, thickness, openings }, e.cad_open_shell)
      if (code) throw new Error(errors[code % 100])
      if (!resultPart) throw new Error(errors[64])
      return resultPart
    },
    combine(
      first: Feature[],
      second: Feature[],
      operation: 'union' | 'intersection' | 'cut',
      finish?: SeamFinish,
    ): Part {
      resultPart = null
      assembly = false
      // JSON normally converts non-finite numbers to null. Null means an
      // absent optional field to the decoder, which can change the request.
      const data = new TextEncoder().encode(
        JSON.stringify({ first, second, operation, finish }, (_key, value) => {
          if (typeof value === 'number' && !Number.isFinite(value))
            throw new Error('Cannot encode a non-finite parameter.')
          return value
        }),
      )
      const code = sendBytes(data, e.cad_combine)
      if (code) throw new Error(errors[code % 100])
      const part = resultPart as Part | null
      if (!part) throw new Error(errors[47])
      if (part.analytic) exactSources.set(part, { data, writer: e.cad_combine_step })
      return part
    },
    split: (features: Feature[], origin: Vector, normal: Vector) =>
      splitRequest({ features, origin, normal }),
    splitAt: (features: Feature[], normal: Vector, percent: number) =>
      splitRequest({ features, origin: { x: 0, y: 0, z: 0 }, normal, percent, relative: true }),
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
    constraintSeed: (f: Feature) => pointQuery(f, e.cad_constraint_seed),
    solveSketch: (path: Feature['path'], constraints: Feature['constraints'] = []) =>
      pointQuery({ path, constraints }, e.cad_solve_sketch),
    turnAxis: (f: Feature) => json(f, e.cad_turn_axis),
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
    facetedStep: (part: Part) => solidFile(part, 'step'),
    step,
    boundary: (part: Part): PlanarBoundary =>
      JSON.parse(new TextDecoder().decode(solidFile(part, 'boundary'))),
    snap: e.cad_snap,
    distance: e.cad_distance,
    dxf: (f: Feature) => json(f, (p, n) => result(1024 * 1024, (out, size) => e.cad_dxf(p, n, out, size))),
  }
}
export type Engine = Awaited<ReturnType<typeof startEngine>>

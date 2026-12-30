import type { Feature } from './project.ts'

// Memory and record transport only. All evaluation and classifications come from Blood.
export type XYZ = { x: number; y: number; z: number }
export type Axis = { degree: number; knots: number[] }
export type Curve = { u: Axis; points: XYZ[]; weights?: number[] }
export type Surface = Curve & { v: Axis }
export type TrimUV = { u: number; v: number }
export type TrimLoops = readonly (readonly TrimUV[])[]
export type ParameterAxis = 'u' | 'v'
type Edited<S extends Curve> = S extends Surface ? Surface : Curve
export type Plane = { kind: 'plane'; origin: XYZ; axis: XYZ }
export type Support =
  | Plane
  | { kind: 'sphere'; origin: XYZ; radius: number }
  | { kind: 'cylinder'; origin: XYZ; axis: XYZ; radius: number }
export type SurfaceIntersectionSeed = { a: { u: number; v: number }; b: { u: number; v: number } }
export type SurfaceIntersectionPath = {
  closed: boolean
  samples: (SurfaceIntersectionSeed & { point: XYZ; tangent: XYZ })[]
}
export type PatchSeed = { t: number; u: number; v: number }
export type Torus = { origin: XYZ; axis: XYZ; major: number; minor: number }
export type Line = { origin: XYZ; direction: XYZ }

type QueryModule = {
  memory: WebAssembly.Memory
  __wasm_call_ctors(): void
  blood_alloc(n: number, alignment: number): number
  blood_free(p: number, n: number): void
  cad_curve(p: number, n: number, u: number, out: number, size: number): number
  cad_surface(p: number, n: number, u: number, v: number, out: number, size: number): number
  cad_curve_mesh(p: number, n: number, steps: number, out: number, size: number): number
  cad_surface_mesh(
    p: number,
    n: number,
    nu: number,
    nv: number,
    pts: number,
    ptSize: number,
    ids: number,
    idSize: number,
  ): number
  cad_trim_boolean(p: number, n: number, out: number, size: number): number
  cad_trim_classify(p: number, n: number, out: number, size: number): number
  cad_trim_mesh(p: number, n: number, out: number, size: number): number
  cad_trim_step(p: number, n: number, stamp: number, length: number, out: number, size: number): number
  cad_surface_step(p: number, n: number, stamp: number, length: number, out: number, size: number): number
  cad_surface_plane_trim(p: number, n: number, out: number, size: number): number
  cad_discover_intersections(p: number, n: number, out: number, size: number): number
  cad_surface_intersection(p: number, n: number, out: number, size: number): number
  cad_surface_plane(p: number, n: number, out: number, size: number): number
  cad_construct_surface(p: number, n: number, out: number, size: number): number
  cad_offset_surface(
    p: number,
    n: number,
    u: number,
    v: number,
    distance: number,
    out: number,
    size: number,
  ): number
  cad_offset_surface_mesh(
    p: number,
    n: number,
    nu: number,
    nv: number,
    distance: number,
    pts: number,
    ptSize: number,
    ids: number,
    idSize: number,
  ): number
  cad_spline_edit(p: number, n: number, out: number, size: number): number
  cad_curve_curvature(p: number, n: number, u: number, out: number, size: number): number
  cad_surface_curvature(p: number, n: number, u: number, v: number, out: number, size: number): number
  cad_project_surface(p: number, n: number, out: number, size: number): number
  cad_project_curve(p: number, n: number, out: number, size: number): number
  cad_solid_points(p: number, n: number, out: number, size: number): number
  cad_line_torus(p: number, n: number, out: number, size: number): number
  cad_line_surface(p: number, n: number, out: number, size: number): number
  cad_curve_surface(p: number, n: number, out: number, size: number): number
  cad_curve_plane(p: number, n: number, out: number, size: number): number
  cad_patch_hit(p: number, n: number, out: number, size: number): number
  cad_surface_pair(p: number, n: number, out: number, size: number): number
}

function xyz(values: Float64Array, start: number): XYZ {
  return { x: values[start], y: values[start + 1], z: values[start + 2] }
}

function hits(values: Float64Array) {
  return {
    overlap: values[0] === -1,
    points: Array.from({ length: (values.length - 1) / 4 }, (_, i) => ({
      t: values[1 + 4 * i],
      point: xyz(values, 2 + 4 * i),
    })),
  }
}

function section(values: Float64Array) {
  switch (values[0]) {
    case 0:
      return { kind: 'empty' } as const
    case 1:
      return { kind: 'point', point: xyz(values, 1) } as const
    case 2:
      return { kind: 'line', origin: xyz(values, 1), direction: xyz(values, 4) } as const
    case 3:
      return { kind: 'circle', center: xyz(values, 1), normal: xyz(values, 4), radius: values[7] } as const
    case 4:
      return { kind: 'coincident' } as const
    case 5:
      return { kind: 'lines', origins: [xyz(values, 1), xyz(values, 4)], direction: xyz(values, 7) } as const
    case 6:
      return {
        kind: 'ellipse',
        center: xyz(values, 1),
        major: xyz(values, 4),
        minor: xyz(values, 7),
      } as const
    case 7:
      return {
        kind: 'circles',
        centers: [xyz(values, 1), xyz(values, 4)],
        normal: xyz(values, 7),
        radius: values[10],
      } as const
    default:
      throw new Error('Invalid Blood intersection result.')
  }
}

const invalid = 'Invalid, degenerate or unsupported geometry query.'

function count(value: number, limit: number) {
  // A fractional or oversized JavaScript number must never wrap into a valid Wasm u32.
  if (!Number.isSafeInteger(value) || value < 1 || value > limit) throw new RangeError(invalid)
}

export async function startQueries(wasm: BufferSource) {
  const { instance } = await WebAssembly.instantiate(wasm, {
    env: {
      cad_receive() {
        throw new Error('Unexpected model output.')
      },
    },
  })
  const e = instance.exports as unknown as QueryModule
  e.__wasm_call_ctors()

  function request<T>(data: unknown, space: number, run: (p: number, n: number, out: number) => T): T {
    const bytes = new TextEncoder().encode(JSON.stringify(data))
    count(bytes.length, 1048576)
    const offset = Math.ceil(bytes.length / 16) * 16
    const size = offset + space
    const p = e.blood_alloc(size, 16)
    if (!p) throw new Error('Insufficient modeling memory.')
    try {
      new Uint8Array(e.memory.buffer, p, bytes.length).set(bytes)
      return run(p, bytes.length, p + offset)
    } finally {
      e.blood_free(p, size)
    }
  }

  function query(data: unknown, capacity: number, run: QueryModule['cad_surface_pair']) {
    return request(data, 8 * capacity, (p, n, out) => {
      const length = run(p, n, out, capacity)
      if (length <= 0 || length > capacity) throw new Error(invalid)
      return new Float64Array(e.memory.buffer, out, length).slice()
    })
  }

  function intersectionPaths(data: Float64Array): SurfaceIntersectionPath[] {
    if (data[0] === -2) throw new Error('Tangent or coincident tangent planes prevent transverse tracing.')
    if (data[0] === -3) throw new Error('Surface intersection unresolved. Check the seeds and resolution.')
    if (data[0] === -4) throw new Error('A singular surface frame prevents intersection tracing.')
    let at = 1
    return Array.from({ length: data[0] }, () => {
      const closed = data[at++] === 1
      const samples = Array.from({ length: data[at++] }, () => {
        const a = { u: data[at++], v: data[at++] }
        const b = { u: data[at++], v: data[at++] }
        const point = xyz(data, at)
        const tangent = xyz(data, at + 3)
        at += 6
        return { a, b, point, tangent }
      })
      return { closed, samples }
    })
  }

  function patchHit(data: unknown) {
    const values = query(data, 6, e.cad_patch_hit)
    return { t: values[0], u: values[1], v: values[2], point: xyz(values, 3) }
  }

  /**
   * Replay one part once for up to 4,096 world-space points in millimeters.
   * Distance is negative in material and zero within 1e-8 mm of the boundary.
   * The analytic flag distinguishes a meridian from a validated faceted shell.
   * Faceted batches allow up to 20 million triangle-point pairs.
   */
  function solidPoints(features: readonly Feature[], points: readonly XYZ[]) {
    count(points.length, 4096)
    const values = query({ features, points }, 6 * points.length, e.cad_solid_points)
    const names = ['inside', 'boundary', 'outside'] as const
    return points.map((_, i) => ({
      signedDistance: values[6 * i],
      classification: names[values[6 * i + 1] + 1],
      closest: xyz(values, 6 * i + 2),
      analytic: values[6 * i + 5] === 1,
    }))
  }

  // Each result contains its own axis headers and control counts.
  // At most two nets, each with 16,384 weighted controls and two knot vectors.
  function edit(spline: Curve, axis: ParameterAxis, op: string, t = 0) {
    const data = query({ spline, axis, op, t }, 1 + 2 * (6 + 2 * 269 + 4 * 16384), e.cad_spline_edit)
    return unpack(data)
  }

  function unpack(data: Float64Array) {
    let at = 1
    function take(n: number) {
      const result = Array.from(data.subarray(at, at + n))
      at += n
      return result
    }
    return Array.from({ length: data[0] }, () => {
      const [pu, nu, pv, nv, count, weights] = take(6)
      const u = { degree: pu, knots: take(nu) }
      const v = { degree: pv, knots: take(nv) }
      const points = Array.from({ length: count }, (_, i) => xyz(data, at + 3 * i))
      at += count * 3
      return { u, ...(nv ? { v } : {}), points, ...(weights ? { weights: take(weights) } : {}) }
    })
  }

  function mesh(s: Surface, nu: number, nv: number, distance?: number) {
    count(nu, 256)
    count(nv, 256)
    const pts = 3 * (nu + 1) * (nv + 1)
    const ids = 6 * nu * nv
    return request(s, 8 * pts + 4 * ids, (p, n, out) => {
      const index = out + 8 * pts
      const written =
        distance === undefined
          ? e.cad_surface_mesh(p, n, nu, nv, out, pts, index, ids)
          : e.cad_offset_surface_mesh(p, n, nu, nv, distance, out, pts, index, ids)
      if (written !== ids) throw new Error(invalid)
      return {
        vertProperties: new Float64Array(e.memory.buffer, out, pts).slice(),
        triVerts: new Uint32Array(e.memory.buffer, index, ids).slice(),
      }
    })
  }

  function construct(op: string, sections: Curve[], args: object = {}): Surface {
    const result = query({ op, sections, ...args }, 1 + 6 + 2 * 269 + 4 * 16384, e.cad_construct_surface)
    return unpack(result)[0] as Surface
  }

  function encodeSheet(surface: unknown, writer: QueryModule['cad_surface_step']) {
    const stamp = new TextEncoder().encode(new Date().toISOString())
    function encode(capacity: number): Uint8Array<ArrayBuffer> | number {
      return request(surface, stamp.length + capacity, (p, n, address) => {
        new Uint8Array(e.memory.buffer, address, stamp.length).set(stamp)
        const out = address + stamp.length
        const size = writer(p, n, address, stamp.length, out, capacity)
        if (size <= 0 || size > capacity) return size
        return new Uint8Array(e.memory.buffer, out, size).slice()
      })
    }
    let bytes = encode(32768)
    if (typeof bytes === 'number' && bytes > 0) bytes = encode(bytes)
    return typeof bytes === 'number' ? null : bytes
  }
  function regions(data: unknown, writer: QueryModule['cad_trim_boolean']): TrimLoops[] {
    // A length per region and wire, followed by each ordered UV pair.
    const values = trimQuery(data, 1 + 16 + 16 + 2 * 192, writer)
    let at = 1
    return Array.from({ length: values[0] }, () =>
      Array.from({ length: values[at++] }, () =>
        Array.from({ length: values[at++] }, () => ({ u: values[at++], v: values[at++] })),
      ),
    )
  }
  function trimQuery(data: unknown, size: number, writer: QueryModule['cad_trim_mesh']) {
    return request(data, size * 8, (p, n, out) => {
      const used = writer(p, n, out, size)
      if (!used || used > size)
        throw new Error('Invalid trim loops, unsupported surface or unresolved tessellation.')
      return new Float64Array(e.memory.buffer, out, used).slice()
    })
  }
  return {
    surfaceStep(surface: Surface) {
      return encodeSheet(surface, e.cad_surface_step)
    },
    trimmedStep(surface: Surface, loops: TrimLoops) {
      const result = encodeSheet({ surface, loops }, e.cad_trim_step)
      if (!result) throw new Error('Invalid or unsupported trimmed STEP surface.')
      return result
    },
    trimSurface(surface: Surface, loops: TrimLoops, steps = 24) {
      count(steps, 40)
      const data = trimQuery({ surface, loops, steps }, 4 + 8 * 4096, e.cad_trim_mesh)
      const [n, indices, uvArea, area] = data
      return {
        uvArea,
        area,
        vertProperties: data.slice(4, 4 + 3 * n),
        uv: data.slice(4 + 3 * n, 4 + 5 * n),
        triVerts: Uint32Array.from(data.subarray(4 + 5 * n, 4 + 5 * n + indices)),
      }
    },
    trimClassify(surface: Surface, loops: TrimLoops, probes: readonly TrimUV[]) {
      count(probes.length, 4096)
      const names = ['outside', 'boundary', 'inside'] as const
      return Array.from(
        trimQuery({ surface, loops, probes }, probes.length, e.cad_trim_classify),
        (x) => names[x + 1],
      )
    },
    surfacePlaneTrim(surface: Surface, plane: Plane, keep: 'positive' | 'negative', steps = 24): TrimLoops[] {
      count(steps, 64)
      return regions({ surface, plane, keep, steps }, e.cad_surface_plane_trim)
    },
    combineTrims(
      surface: Surface,
      first: TrimLoops,
      second: TrimLoops,
      operation: 'union' | 'intersection' | 'cut',
    ): TrimLoops[] {
      return regions({ surface, first, second, operation }, e.cad_trim_boolean)
    },
    discoverIntersections(a: Surface, b: Surface, steps = 64): SurfaceIntersectionPath[] {
      count(steps, 256)
      const data = query({ a, b, steps }, 1 + 2 * 16 + 10 * 8192, e.cad_discover_intersections)
      if (data[0] === -3)
        throw new Error('Surface intersection discovery unresolved or over its search limit.')
      return intersectionPaths(data)
    },
    surfaceIntersection(
      a: Surface,
      b: Surface,
      seeds: readonly SurfaceIntersectionSeed[],
      steps = 64,
    ): SurfaceIntersectionPath[] {
      count(steps, 256)
      count(seeds.length, 16)
      const data = query({ a, b, seeds, steps }, 1 + 2 * 16 + 10 * 8192, e.cad_surface_intersection)
      return intersectionPaths(data)
    },
    surfacePlane(surface: Surface, plane: Plane, steps = 32) {
      count(steps, 256)
      // A cycle may repeat its starting node after the final segment.
      const a = query({ surface, plane, steps }, 1 + 12 * 4096, e.cad_surface_plane)
      let at = 1
      return Array.from({ length: a[0] }, () => {
        const closed = a[at++] === 1
        const samples = Array.from({ length: a[at++] }, () => {
          const u = a[at++],
            v = a[at++],
            point = xyz(a, at)
          at += 3
          return { u, v, point }
        })
        return { closed, samples }
      })
    },
    sweepSurface(profile: Curve, spine: Curve, xAxis: XYZ, stations?: number[], degree?: number) {
      const data = query(
        { op: 'sweep', sections: [profile, spine], direction: xAxis, stations, degree },
        1 + 6 + 2 * 269 + 4 * 16384 + 1,
        e.cad_construct_surface,
      )
      const modes = ['straight', 'circular', 'interpolated'] as const
      return { surface: unpack(data)[0] as Surface, mode: modes[data[data.length - 1]] }
    },
    skinSurface(sections: Curve[], stations?: number[], degree?: number) {
      return construct('skin', sections, { stations, degree })
    },
    ruledSurface(a: Curve, b: Curve) {
      return construct('ruled', [a, b])
    },
    networkSurface(sections: Curve[]) {
      return construct('network', sections)
    },
    coonsSurface(bottom: Curve, top: Curve, left: Curve, right: Curve) {
      return construct('coons', [bottom, top, left, right])
    },
    extrudeSurface(profile: Curve, direction: XYZ) {
      return construct('extrude', [profile], { direction })
    },
    revolveSurface(profile: Curve, axis: Line, degrees = 360) {
      return construct('revolve', [profile], { origin: axis.origin, direction: axis.direction, degrees })
    },
    translationSurface(profile: Curve, rail: Curve) {
      return construct('translate', [profile, rail])
    },
    offsetSurface(s: Surface, u: number, v: number, distance: number) {
      const a = query(s, 12, (p, n, o, len) => e.cad_offset_surface(p, n, u, v, distance, o, len))
      return { point: xyz(a, 0), du: xyz(a, 3), dv: xyz(a, 6), normal: xyz(a, 9) }
    },
    insertKnot<S extends Curve>(spline: S, axis: ParameterAxis, t: number) {
      return edit(spline, axis, 'insert', t)[0] as Edited<S>
    },
    removeKnot<S extends Curve>(spline: S, axis: ParameterAxis, t: number) {
      return edit(spline, axis, 'remove', t)[0] as Edited<S>
    },
    splitSpline<S extends Curve>(spline: S, axis: ParameterAxis, t: number) {
      return edit(spline, axis, 'split', t) as [Edited<S>, Edited<S>]
    },
    elevateDegree<S extends Curve>(spline: S, axis: ParameterAxis) {
      return edit(spline, axis, 'elevate')[0] as Edited<S>
    },
    reverseSpline<S extends Curve>(spline: S, axis: ParameterAxis) {
      return edit(spline, axis, 'reverse')[0] as Edited<S>
    },
    isoCurve(spline: Surface, axis: ParameterAxis, t: number): Curve {
      return edit(spline, axis, 'iso', t)[0]
    },
    curveCurvature(curve: Curve, u: number) {
      const a = query(curve, 4, (p, n, o, len) => e.cad_curve_curvature(p, n, u, o, len))
      return { duu: xyz(a, 0), curvature: a[3] }
    },
    surfaceCurvature(s: Surface, u: number, v: number) {
      const a = query(s, 11, (p, n, o, len) => e.cad_surface_curvature(p, n, u, v, o, len))
      return { duu: xyz(a, 0), duv: xyz(a, 3), dvv: xyz(a, 6), gaussian: a[9], mean: a[10] }
    },
    projectSurface(surface: Surface, point: XYZ, seed: { u: number; v: number }) {
      const a = query({ surface, point, seed }, 6, e.cad_project_surface)
      return { u: a[0], v: a[1], point: xyz(a, 2), distance: a[5] }
    },
    projectCurve(curve: Curve, point: XYZ) {
      const a = query({ curve, point }, 5, e.cad_project_curve)
      return { t: a[0], point: xyz(a, 1), distance: a[4] }
    },
    solidPoints,
    solidPoint(features: readonly Feature[], point: XYZ) {
      return solidPoints(features, [point])[0]
    },
    linePatch(line: Line, surface: Surface, seed: PatchSeed) {
      return patchHit({ line, surface, seed })
    },
    curvePatch(curve: Curve, surface: Surface, seed: PatchSeed) {
      return patchHit({ curve, surface, seed })
    },
    curve(s: Curve, u: number) {
      const a = query(s, 6, (p, n, o, len) => e.cad_curve(p, n, u, o, len))
      return { point: xyz(a, 0), du: xyz(a, 3) }
    },
    surface(s: Surface, u: number, v: number) {
      const a = query(s, 12, (p, n, o, len) => e.cad_surface(p, n, u, v, o, len))
      return { point: xyz(a, 0), du: xyz(a, 3), dv: xyz(a, 6), normal: xyz(a, 9) }
    },
    curveMesh(s: Curve, steps: number) {
      count(steps, 4096)
      return query(s, 3 * (steps + 1), (p, n, o, len) => e.cad_curve_mesh(p, n, steps, o, len))
    },
    surfaceMesh(s: Surface, nu: number, nv: number) {
      return mesh(s, nu, nv)
    },
    offsetSurfaceMesh(s: Surface, nu: number, nv: number, distance: number) {
      return mesh(s, nu, nv, distance)
    },
    curvePlane(curve: Curve, plane: Plane) {
      return hits(query({ curve, plane }, 1 + 4 * 12 * 256, e.cad_curve_plane))
    },
    curveSurface(curve: Curve, surface: Support) {
      return hits(query({ curve, surface }, 1 + 4 * 24 * 256, e.cad_curve_surface))
    },
    lineTorus(line: Line, torus: Torus) {
      return hits(query({ line, torus }, 17, e.cad_line_torus))
    },
    lineSurface(line: Line, surface: Support) {
      return hits(query({ line, surface }, 9, e.cad_line_surface))
    },
    surfacePair(a: Support, b: Support) {
      return section(query({ a, b }, 11, e.cad_surface_pair))
    },
  }
}

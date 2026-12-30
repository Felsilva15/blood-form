export const shapes = [
  'Rectangle',
  'Circle',
  'Slot',
  'Polygon',
  'Polyline',
  'Ellipse',
  'Cone',
  'Sphere',
  'Tube',
]
export const finishes = ['Aluminum', 'Steel', 'Brass', 'Graphite'] as const
export type Instance = {
  x: number
  y: number
  z: number
  angle: number
  fixed?: boolean
  parent?: number
  suppressed?: boolean
}
export type Project = {
  version: 1
  extrusion_unit?: 'mm' | 'in'
  start_in_assembly?: boolean
  name: string
  material: (typeof finishes)[number]
  features: Feature[]
  instances: Instance[]
}
export type SketchConstraint = {
  kind: number
  a: number
  b?: number
  c?: number
  d?: number
  value?: number
}
export type RailSection = { x: number; y: number; z: number; scale?: number; angle?: number }
export type Feature = ReturnType<typeof defaults>
export type EdgeRef = { reference: number; edge: number }

const validEdge = (edge: number, source?: Partial<Feature>) =>
  Number.isSafeInteger(edge) &&
  ((edge >= 1 && edge <= 302) ||
    ((edge === 303 || edge === 304) && source?.shape === 8) ||
    (edge >= 401 && edge <= 65535))

// Existing one-edge projects keep their original representation.
export function finishRefs(f?: Feature): EdgeRef[] {
  return f?.dress ? [{ reference: f.reference, edge: f.edge }, ...(f.extra_edges ?? [])] : []
}

function defaults() {
  return {
    name: 'Extrusion',
    folder: '',
    shape: 0,
    datum: 0,
    support: 0,
    face: 0,
    symmetric: false,
    second: 0,
    draft: 0,
    dress: 0,
    end_radius: 0,
    second_bevel: 0,
    edge: 0,
    extra_edges: undefined as EdgeRef[] | undefined,
    sketch: false,
    equal: false,
    profile: 0,
    form: 0,
    rail: [] as RailSection[],
    pitch: 0,
    turns: 0,
    shell_kind: 0,
    thickness: 0,
    open_face: 0,
    transform: 0,
    keep: false,
    dir_x: 0,
    dir_y: 0,
    dir_z: 1,
    pivot_x: 0,
    pivot_y: 0,
    pivot_z: 0,
    factor: 1,
    axis_x: 0,
    turn_degrees: 360,
    offset_x: 0,
    offset_y: 0,
    end_scale: 1,
    reverse: false,
    inch: false,
    cut: false,
    intersect: false,
    through: false,
    hidden: false,
    width: 30,
    length: 20,
    depth: 8,
    radius: 0,
    bevel: 0,
    sides: 6,
    x: 0,
    y: 0,
    z: 0,
    angle: 0,
    reference: 0,
    path: [] as { x: number; y: number }[],
    constraints: undefined as SketchConstraint[] | undefined,
    nx: 1,
    ny: 1,
    dx: 20,
    dy: 20,
    polar: false,
  }
}
export function feature(params: Partial<Feature>): Feature {
  return { ...defaults(), ...params }
}

export function empty(): Project {
  return { version: 1, name: 'Untitled part', material: 'Aluminum', features: [], instances: [] }
}

export function readProject(text: string): Project {
  const invalid = new Error('Choose a valid BloodForm v1 project.')
  if (text.length > 1_000_000) throw invalid
  const raw = JSON.parse(text)
  if (
    raw?.version !== 1 ||
    (raw.extrusion_unit !== undefined && !['mm', 'in'].includes(raw.extrusion_unit)) ||
    (raw.start_in_assembly !== undefined && typeof raw.start_in_assembly !== 'boolean') ||
    !finishes.includes(raw.material) ||
    !Array.isArray(raw.features) ||
    raw.features.length > 128 ||
    !validName(raw.name)
  )
    throw invalid
  const features = raw.features.map((input: Record<string, unknown>) => {
    if (!input || !validName(input.name)) throw invalid
    const f = defaults()
    for (const [key, val] of Object.entries(f)) {
      const value = input[key]
      if (
        [
          'equal',
          'folder',
          'intersect',
          'sketch',
          'profile',
          'form',
          'rail',
          'pitch',
          'turns',
          'shell_kind',
          'thickness',
          'open_face',
          'transform',
          'keep',
          'dir_x',
          'dir_y',
          'dir_z',
          'pivot_x',
          'pivot_y',
          'pivot_z',
          'factor',
          'axis_x',
          'turn_degrees',
          'offset_x',
          'offset_y',
          'end_scale',
          'reverse',
          'inch',
          'dress',
          'end_radius',
          'second_bevel',
          'edge',
          'datum',
          'support',
          'face',
          'symmetric',
          'second',
          'draft',
        ].includes(key) &&
        value === undefined
      )
        continue
      if (key === 'extra_edges') {
        if (value === undefined) continue
        if (
          !Array.isArray(value) ||
          !input.dress ||
          value.some(
            (ref) =>
              !Number.isSafeInteger(ref?.reference) ||
              ref.reference < 1 ||
              ref.reference > 128 ||
              !validEdge(ref.edge, raw.features[ref.reference - 1]),
          )
        )
          throw invalid
        if (value.length) f.extra_edges = value.map(({ reference, edge }) => ({ reference, edge }))
        continue
      }
      if (key === 'constraints') {
        if (value === undefined) continue
        if (!Array.isArray(value) || value.length > 192) throw invalid
        if (value.length)
          f.constraints = value.map((r) => {
            if (
              !Number.isSafeInteger(r?.kind) ||
              !Number.isSafeInteger(r.a) ||
              [r.a, r.b, r.c, r.d].some(
                (id) => id !== undefined && (!Number.isSafeInteger(id) || id < 0 || id >= 96),
              ) ||
              (r.value !== undefined && !Number.isFinite(r.value))
            )
              throw invalid
            const { kind, a, b, c, d, value } = r
            return { kind, a, b, c, d, value }
          })
        continue
      }
      if (key === 'rail') {
        if (!Array.isArray(value) || value.length > 64) throw invalid
        f.rail = value.map((r) => {
          if (
            !r ||
            ![r.x, r.y, r.z].every(Number.isFinite) ||
            [r.scale, r.angle].some((x) => x !== undefined && !Number.isFinite(x))
          )
            throw invalid
          const { x, y, z, scale, angle } = r
          return { x, y, z, scale, angle }
        })
        continue
      }
      if (key === 'path') {
        if (value === undefined && input.shape !== 4) continue
        if (
          !Array.isArray(value) ||
          value.length > 96 ||
          value.some((p) => !Number.isFinite(p?.x) || !Number.isFinite(p?.y))
        )
          throw invalid
        f.path = value.map(({ x, y }) => ({ x, y }))
        continue
      }
      if (typeof val !== typeof value || (typeof val === 'number' && !Number.isFinite(value))) throw invalid
      Object.assign(f, { [key]: value })
    }
    if (
      f.folder.length > 64 ||
      ![0, 1, 2].includes(f.datum) ||
      ![0, 1, 2].includes(f.support) ||
      !Number.isSafeInteger(f.dress) ||
      f.dress < 0 ||
      f.dress > 2 ||
      (f.edge !== 0 && !validEdge(f.edge, raw.features[f.reference - 1])) ||
      !Number.isSafeInteger(f.face) ||
      f.face < 0 ||
      f.face >= 64000 ||
      (f.face !== 0 && (!f.sketch || !f.reference || f.support !== 0)) ||
      ![0, 1, 2, 3, 4, 5, 6].includes(f.form) ||
      ![0, 1, 2, 3, 4].includes(f.shell_kind) ||
      ![0, 1, 2, 3, 4, 5, 6].includes(f.open_face) ||
      ![0, 1, 2, 3].includes(f.transform) ||
      !Number.isSafeInteger(f.profile) ||
      f.profile < 0 ||
      !Number.isSafeInteger(f.shape) ||
      f.shape < 0 ||
      f.shape >= shapes.length
    )
      throw invalid
    return f
  })
  const instances = raw.instances ?? []
  if (
    !Array.isArray(instances) ||
    instances.length > 32 ||
    instances.some(
      (row, index) =>
        !row ||
        (row.parent !== undefined &&
          (!Number.isInteger(row.parent) ||
            row.parent < 0 ||
            row.parent > index ||
            (row.parent > 0 && row.fixed))) ||
        ['fixed', 'suppressed'].some((k) => k in Object(row) && typeof row[k] !== 'boolean') ||
        !['x', 'y', 'z', 'angle'].every((k) => Number.isFinite(row[k]) && Math.abs(row[k]) <= 10000),
    )
  )
    throw invalid
  return {
    version: 1,
    ...(raw.extrusion_unit ? { extrusion_unit: raw.extrusion_unit } : {}),
    ...(raw.start_in_assembly ? { start_in_assembly: true } : {}),
    name: raw.name,
    material: raw.material,
    features,
    instances: instances.map(({ x, y, z, angle, fixed, parent, suppressed }: Instance) => ({
      x,
      y,
      z,
      angle,
      ...(fixed ? { fixed } : {}),
      ...(parent ? { parent } : {}),
      ...(suppressed ? { suppressed } : {}),
    })),
  }
}
function validName(s: unknown) {
  return typeof s === 'string' && s.trim().length && s.length <= 64
}

export function removeFeature(doc: Project, i: number) {
  const f = doc.features[i]
  if (doc.features.some((row) => (row.datum || row.sketch) && row.reference === i + 1))
    throw new Error('Remove dependent planes and sketches first.')
  if (doc.features.some((item) => finishRefs(item).some((ref) => ref.reference === i + 1)))
    throw new Error('Remove dependent fillets and chamfers first.')
  if (doc.features.some((item) => item.profile === i + 1))
    throw new Error('Remove dependent extrusions first.')
  doc.features.splice(i, 1)
  for (const item of doc.features) {
    for (const ref of item.extra_edges ?? []) if (ref.reference > i + 1) ref.reference--
    if (item.profile > i + 1) item.profile--
    if (item.reference === i + 1) item.reference = f.reference
    else if (item.reference > i + 1) item.reference--
  }
}

// Remap every one-based link to follow its source through a swap. The kernel
// rejects a move that puts a dependent operation before one of its parents.
export function swapFeatures(arr: Feature[], i: number, j: number) {
  ;[arr[i], arr[j]] = [arr[j], arr[i]]
  const remap = (index: number) => (index === i + 1 ? j + 1 : index === j + 1 ? i + 1 : index)
  for (const item of arr) {
    item.reference = remap(item.reference)
    item.profile = remap(item.profile)
    for (const ref of item.extra_edges ?? []) ref.reference = remap(ref.reference)
  }
}

import type { Surface, TrimUV } from './queries.ts'

// The binary reader accepts one 84-byte header and complete 50-byte records.
// The persisted project, including packed mesh stock, still fits in 1 MB.
export const stlInputLimit = 2_250_000
export const objInputLimit = 3_000_000
export const igesInputLimit = 30_000_000
export const mfInputLimit = 6_000_000
const stlTriangleLimit = Math.floor((stlInputLimit - 84) / 50)

type StockBoundary = {
  vertices: number[]
  indices: number[]
  compact?: { xyz_f32_le: string; tri_u16_le: string }
  precise?: { xyz_f64_le: string; triangles: string }
}

function stockRecords(value: unknown, stride: number, max = stlTriangleLimit) {
  return (
    typeof value === 'string' &&
    value.length >= 4 * stride &&
    value.length <= max * stride &&
    value.length % stride === 0 &&
    /^[A-Za-z0-9+/]+$/.test(value)
  )
}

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
const linkageFields = ['crank_radius', 'coupler_length', 'branch'] as const
const fourBarFields = ['rocker_length', 'pivot_x', 'pivot_y'] as const
const sliderFields = ['slide_angle', 'slide_offset'] as const
const camFields = ['cam_base', 'cam_nose', 'cam_lift'] as const
const jointFields = ['joint_x', 'joint_y', 'joint_z', 'joint_rx', 'joint_ry', 'joint_rz'] as const
export const mateFields = [
  ...jointFields,
  ...linkageFields,
  ...fourBarFields,
  ...sliderFields,
  ...camFields,
  'roller_radius',
  'mate',
  'spin',
  'spin_min',
  'spin_max',
  'travel',
  'travel_min',
  'travel_max',
  'cross_travel',
  'cross_min',
  'cross_max',
  'lead',
  'driver',
  'drive_zero',
  'link_source',
  'link_target',
  'ratio',
  'mirror_axis',
  'mirror_offset',
  'mirror_heading',
] as const
export const orientationFields = ['angle_x', 'angle_y'] as const
const placementFields = [...mateFields, ...orientationFields]
export type JointDynamics = {
  axis: number
  effort?: number
  velocity?: number
  damping?: number
  friction?: number
}
export type Instance = Partial<Record<(typeof placementFields)[number], number>> & {
  x: number
  y: number
  z: number
  angle: number
  fixed?: boolean
  parent?: number
  suppressed?: boolean
  dynamics?: JointDynamics[]
  /** Display only. Density, reports and exports still use the source material. */
  appearance?: (typeof finishes)[number]
  /** One-based snapshot index. An absent or zero ID refers to the active part. */
  component?: number
}
export type AsBuiltOptions = Pick<Instance, (typeof jointFields)[number]> & {
  index: number
  anchor: number
  mate: number
  space?: number
}
// Preserve the job text verbatim for duplicate-key and version checks in Blood.
// The optional metadata identifies a setup and its last successful input
// check. No motion, sampled stock or output authorization is saved.
export type SetupRevision = { algorithm: string; inputs: string; design: string; attached: boolean }
export type StationResult = { key: string; moveCount: number; removed?: number }
export type SimulationRecord = { revision: string; moveCount: number; warnings: number; reviewed: boolean }
export type Manufacturing = {
  name?: string
  selected?: number
  stations?: StationResult[]
  records?: SimulationRecord[]
  parent?: { id: string; count: number; key: string }
  version: 1
  part: boolean
  job: string
  id?: string
  lastValid?: SetupRevision
}
export type Project = {
  manufacturing?: Manufacturing
  otherSetups?: Manufacturing[]
  version: 1
  extrusion_unit?: 'mm' | 'in'
  start_in_assembly?: boolean
  name: string
  material: (typeof finishes)[number]
  features: Feature[]
  instances: Instance[]
  components?: ComponentPart[]
  configurations?: PartConfiguration[]
  assembly_configurations?: AssemblyConfiguration[]
  drawing_sheets?: DrawingSheet[]
}
export type DrawingAnnotation = {
  axis: number
  from: number
  to: number
  upper: number
  lower: number
  rim?: number
  pattern?: { column: number; row: number; polar: boolean }
}
export type DrawingDetail = {
  view: 'Front' | 'Top' | 'Right'
  u: number
  v: number
  diameter: number
  magnification: number
}
export type DrawingView = {
  view: DrawingDetail['view'] | 'Section' | 'Detail'
  x?: number
  y?: number
  scale?: number
  note?: string
}
export type DrawingHoleTable = {
  view: DrawingDetail['view']
  datum: 'Lower left' | 'Upper left' | 'Center' | 'Model origin'
  sort: 'Rows' | 'Columns' | 'Diameter'
  units: 'mm' | 'in'
  x?: number
  y?: number
}
export type DrawingSheet = {
  name: string
  revision: string
  assembly: boolean
  paper: string
  scale: number
  hidden: boolean
  dimensions: boolean
  section?: { axis: number; percent: number }
  annotation?: DrawingAnnotation
  detail?: DrawingDetail
  views?: DrawingView[]
  hole_table?: DrawingHoleTable
}
export type AssemblyConfiguration = {
  name: string
  material: Project['material']
  materials: Project['material'][]
  instances: Instance[]
}
export type ComponentPart = Readonly<
  Pick<Project, 'name' | 'material' | 'features' | 'extrusion_unit'> & {
    /** Subassemblies store both arrays. Slots and mate references are local to this source. */
    instances?: Instance[]
    components?: ComponentPart[]
  }
>
export type SketchConstraint = {
  kind: number
  a: number
  b?: number
  c?: number
  d?: number
  value?: number
}
export type RailSection = { x: number; y: number; z: number; scale?: number; angle?: number }
export type Feature = ReturnType<typeof defaults> & {
  cam_id?: string
  operand?: ComponentPart
  operand_b?: ComponentPart
}
export type OpeningFace = { reference: number; face: number }
export type EdgeRef = { reference: number; edge: number }

const validEdge = (edge: number, source?: Partial<Feature>) =>
  Number.isSafeInteger(edge) &&
  ((edge >= 1 && edge <= 302) ||
    ((edge === 303 || edge === 304) && source?.shape === 8) ||
    (edge >= 401 && edge <= 65535))

// Existing one-edge projects keep their original representation.
export function finishRefs(f?: Feature): EdgeRef[] {
  return f?.dress || f?.shell_kind === 51
    ? [{ reference: f.reference, edge: f.edge }, ...(f.extra_edges ?? [])]
    : []
}

function defaults() {
  return {
    name: 'Extrusion',
    body_id: undefined as number | undefined,
    target_body: undefined as number | undefined,
    equation_x: undefined as string | undefined,
    equation_y: undefined as string | undefined,
    equation_z: undefined as string | undefined,
    t_start: undefined as number | undefined,
    t_end: undefined as number | undefined,
    lettering: undefined as string | undefined,
    parameters: undefined as string | undefined,
    folder: '',
    shape: 0,
    datum: 0,
    reference_b: 0,
    reference_c: 0,
    support_b: 0,
    support_c: 0,
    support: 0,
    face: 0,
    symmetric: false,
    second: 0,
    draft: 0,
    dress: 0,
    fillet_continuity: undefined as number | undefined,
    end_radius: 0,
    second_bevel: 0,
    edge: 0,
    edge_fraction: 0.5,
    right_hem: undefined as number | undefined,
    left_hem: undefined as number | undefined,
    right_hem_angle: undefined as number | undefined,
    left_hem_angle: undefined as number | undefined,
    extra_edges: undefined as EdgeRef[] | undefined,
    sketch: false,
    equal: false,
    sketch_op: 0,
    sketch_offset: 0,
    arc_height: 0,
    arc_tangent: undefined as number | undefined,
    curve_tangent: undefined as number | undefined,
    curve_curvature: undefined as number | undefined,
    spline_tangent: undefined as number | undefined,
    slope_start: undefined as number | undefined,
    slope_end: undefined as number | undefined,
    spline_start: 0,
    spline_end: 0,
    trim_in: 0,
    trim_out: 0,
    guide_edge: 0,
    sketch_link: undefined as number | undefined,
    link_edge: undefined as number | undefined,
    profile: 0,
    profiles: undefined as number[] | undefined,
    corner_radii: undefined as number[] | undefined,
    trim_wires: undefined as TrimUV[][] | undefined,
    facets: undefined as StockBoundary | undefined,
    control_net: undefined as Surface | undefined,
    pole_u: undefined as number | undefined,
    pole_v: undefined as number | undefined,
    sheet_edge: undefined as number | undefined,
    target_edge: undefined as number | undefined,
    continuity: undefined as number | undefined,
    target_continuity: undefined as number | undefined,
    tension: undefined as number | undefined,
    target_tension: undefined as number | undefined,
    seam_kind: undefined as number | undefined,
    seam_size: undefined as number | undefined,
    seam_opposite: undefined as number | undefined,
    form: 0,
    reducer: undefined as boolean | undefined,
    rail: [] as RailSection[],
    pitch: 0,
    turns: 0,
    shell_kind: 0,
    thickness: 0,
    open_face: 0,
    opening_faces: undefined as OpeningFace[] | undefined,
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
    pattern_guide: 0,
    pattern_follow: false,
    pattern_start: 0,
    pattern_span: 100,
  }
}
export function openSketch(datum: number) {
  return (datum >= 39 && datum <= 41) || datum === 52 || (datum >= 58 && datum <= 61)
}
function pathGuide(datum: number) {
  return [22, 23, 24, 25, 62].includes(datum) || openSketch(datum)
}
export function linkedSheet(datum: number) {
  return (
    (datum >= 27 && datum <= 34) ||
    datum === 37 ||
    datum === 38 ||
    (datum >= 42 && datum <= 51) ||
    datum === 54 ||
    datum === 55 ||
    datum === 63 ||
    datum === 64
  )
}
export function feature(params: Partial<Feature>): Feature {
  return { ...defaults(), ...params }
}

export function empty(): Project {
  return { version: 1, name: 'Untitled part', material: 'Aluminum', features: [], instances: [] }
}

// Resolve only the declared type. Blood checks geometry and finite contact spans.
function webGuide(rows: Feature[], source: Feature) {
  let guide = source
  while (guide.datum === 52) guide = rows[guide.reference - 1]
  return [39, 59, 60, 61].includes(guide.datum)
}

function circularGuide(rows: Feature[], source: Feature) {
  if (source.sketch) return source.shape === 1 && source.nx === 1 && source.ny === 1 && !source.polar
  let arc = source
  while (arc.datum === 52) arc = rows[arc.reference - 1]
  return arc.datum === 40 || arc.datum === 58
}

// The active part and each embedded part use the same feature decoder. In
// particular, all source lookups below are local to the part being read.
function readPart(raw: ComponentPart, invalid: Error, depth = 0): ComponentPart {
  if (
    !raw ||
    (raw.extrusion_unit !== undefined && !['mm', 'in'].includes(raw.extrusion_unit)) ||
    !finishes.includes(raw.material) ||
    !Array.isArray(raw.features) ||
    raw.features.length > 128 ||
    !validName(raw.name)
  )
    throw invalid
  const bodyIds = new Set<number>()
  const featureKeys = new Set<string>()
  const features = raw.features.map((input: Record<string, unknown>, index: number) => {
    if (!input || !validName(input.name)) throw invalid
    const f: Feature = defaults()
    if (input.cam_id !== undefined) {
      if (!validSetupId(input.cam_id) || featureKeys.has(input.cam_id)) throw invalid
      f.cam_id = input.cam_id
      featureKeys.add(input.cam_id)
    }
    for (const [key, val] of Object.entries(f)) {
      const value = input[key]
      if (
        [
          'equal',
          'folder',
          'intersect',
          'sketch',
          'sketch_op',
          'sketch_offset',
          'arc_height',
          'spline_start',
          'spline_end',
          'trim_in',
          'trim_out',
          'guide_edge',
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
          'edge_fraction',
          'datum',
          'pattern_guide',
          'pattern_follow',
          'pattern_span',
          'pattern_start',
          'reference_b',
          'reference_c',
          'support_b',
          'support_c',
          'support',
          'face',
          'symmetric',
          'second',
          'draft',
        ].includes(key) &&
        value === undefined
      )
        continue
      if (['right_hem', 'left_hem', 'right_hem_angle', 'left_hem_angle'].includes(key)) {
        if (value === undefined) continue
        if (input.shell_kind !== 22 || !Number.isFinite(value)) throw invalid
        Object.assign(f, { [key]: value })
        continue
      }
      if (key === 'body_id' || key === 'target_body') {
        if (value === undefined) continue
        if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0 || value > 0xffffffff)
          throw invalid
        f[key] = value
        continue
      }
      if (key === 'trim_wires') {
        if (value === undefined) continue
        if (
          (input.datum !== 54 && (input.datum !== 34 || input.reference || input.support || input.reverse)) ||
          !Array.isArray(value) ||
          !value.length ||
          value.length > 16
        )
          throw invalid
        f.trim_wires = value.map((wire) => {
          if (
            !Array.isArray(wire) ||
            wire.length < 3 ||
            wire.length > 192 ||
            wire.some((p) => !Number.isFinite(p?.u) || !Number.isFinite(p?.v))
          )
            throw invalid
          return wire.map(({ u, v }) => ({ u, v }))
        })
        continue
      }
      if (key === 'facets') {
        if (value === undefined) continue
        const body = value as StockBoundary
        if (body?.precise !== undefined) {
          const p = body.precise
          if (
            input.shell_kind !== 50 ||
            !p ||
            body.compact !== undefined ||
            !Array.isArray(body.vertices) ||
            body.vertices.length ||
            !Array.isArray(body.indices) ||
            body.indices.length ||
            !stockRecords(p.xyz_f64_le, 32, 32768) ||
            !stockRecords(p.triangles, 4, 2 * stlTriangleLimit)
          )
            throw invalid
          f.facets = {
            vertices: [],
            indices: [],
            precise: { xyz_f64_le: p.xyz_f64_le, triangles: p.triangles },
          }
          continue
        }
        if (body?.compact !== undefined) {
          const packed = body.compact
          if (
            input.shell_kind !== 50 ||
            !packed ||
            !Array.isArray(body.vertices) ||
            body.vertices.length ||
            !Array.isArray(body.indices) ||
            body.indices.length ||
            !stockRecords(packed.xyz_f32_le, 16) ||
            !stockRecords(packed.tri_u16_le, 8)
          )
            throw invalid
          f.facets = {
            vertices: [],
            indices: [],
            compact: { xyz_f32_le: packed.xyz_f32_le, tri_u16_le: packed.tri_u16_le },
          }
          continue
        }
        if (
          input.shell_kind !== 50 ||
          !body ||
          [body.vertices, body.indices].some(
            (a) => !Array.isArray(a) || a.length < 12 || a.length > 59994 || a.length % 3,
          ) ||
          !body.vertices.every(Number.isFinite) ||
          body.indices.some((i) => !Number.isSafeInteger(i) || i < 0 || i >= body.vertices.length / 3)
        )
          throw invalid
        f.facets = { vertices: body.vertices.slice(), indices: body.indices.slice() }
        continue
      }
      if (key === 'control_net') {
        if (value === undefined) continue
        const net = value as Surface
        if (
          input.datum !== 54 ||
          !net ||
          [net.u, net.v].some(
            (k) =>
              !Number.isSafeInteger(k?.degree) || !Array.isArray(k.knots) || !k.knots.every(Number.isFinite),
          ) ||
          !Array.isArray(net.points) ||
          !net.points.length ||
          net.points.length > 4096 ||
          net.points.some((p) => ![p?.x, p?.y, p?.z].every(Number.isFinite)) ||
          (net.weights !== undefined && (!Array.isArray(net.weights) || !net.weights.every(Number.isFinite)))
        )
          throw invalid
        f.control_net = {
          u: { degree: net.u.degree, knots: net.u.knots.slice() },
          v: { degree: net.v.degree, knots: net.v.knots.slice() },
          points: net.points.map(({ x, y, z }) => ({ x, y, z })),
          weights: net.weights?.slice(),
        }
        continue
      }
      if (key === 'pole_u' || key === 'pole_v') {
        if (value === undefined) continue
        if (
          input.datum !== 55 ||
          typeof value !== 'number' ||
          !Number.isInteger(value) ||
          value < 1 ||
          value > 256
        )
          throw invalid
        f[key] = value
        continue
      }
      if (key === 'equation_x' || key === 'equation_y' || key === 'equation_z') {
        if (value === undefined) continue
        if (input.datum !== 62 || typeof value !== 'string' || value.length > 192 || /[\r\n]/.test(value))
          throw invalid
        f[key] = value
        continue
      }
      if (key === 't_start' || key === 't_end') {
        if (value === undefined) continue
        if (input.datum !== 62 || typeof value !== 'number' || !Number.isFinite(value)) throw invalid
        f[key] = value
        continue
      }
      if (key === 'lettering') {
        if (value === undefined) continue
        if (typeof value !== 'string' || input.shell_kind !== 13 || !value || value.length > 16) throw invalid
        f.lettering = value
        continue
      }
      if (key === 'parameters') {
        if (value === undefined) continue
        if (typeof value !== 'string' || value.length > 2048) throw invalid
        if (value) f.parameters = value
        continue
      }
      if (key === 'slope_start' || key === 'slope_end') {
        if (value === undefined) continue
        if (
          input.sketch_op !== 6 ||
          typeof value !== 'number' ||
          !Number.isFinite(value) ||
          Math.abs(value) >= 90
        )
          throw invalid
        f[key] = value
        continue
      }
      if (
        key === 'curve_curvature' ||
        key === 'curve_tangent' ||
        key === 'arc_tangent' ||
        key === 'spline_tangent'
      ) {
        if (value === undefined) continue
        if (
          (key === 'curve_curvature' || key === 'curve_tangent'
            ? input.sketch_op !== 5 && input.sketch_op !== 6
            : input.sketch_op !== (key === 'arc_tangent' ? 5 : 6)) ||
          typeof value !== 'number' ||
          !Number.isSafeInteger(value) ||
          value < 0 ||
          value > 3
        )
          throw invalid
        if (value) f[key] = value
        continue
      }
      if (key === 'opening_faces') {
        if (value === undefined) continue
        if (
          (input.datum !== 63 &&
            input.shell_kind !== 2 &&
            input.shell_kind !== 44 &&
            input.shell_kind !== 46) ||
          f.open_face !== 0 ||
          !index ||
          !Array.isArray(value) ||
          value.length < (input.shell_kind === 2 ? 2 : 1) ||
          value.length > 64 ||
          value.some(
            (ref) =>
              !Number.isSafeInteger(ref?.reference) ||
              ref.reference < (input.shell_kind === 2 ? 0 : 1) ||
              ref.reference > index ||
              !Number.isSafeInteger(ref.face) ||
              ref.face < 1 ||
              ref.face >= 64000 ||
              (!ref.reference && ref.face > 6),
          ) ||
          new Set(value.map((ref) => ref.reference + '/' + ref.face)).size !== value.length
        )
          throw invalid
        f.opening_faces = value.map(({ reference, face }) => ({ reference, face }))
        continue
      }
      if (key === 'fillet_continuity') {
        if (value === undefined) continue
        if (value !== 1 && (input.dress !== 1 || (value !== 2 && value !== 3))) throw invalid
        f.fillet_continuity = value
        continue
      }
      if (key === 'extra_edges') {
        if (value === undefined) continue
        if (
          !Array.isArray(value) ||
          (!input.dress && input.shell_kind !== 51) ||
          (input.shell_kind === 51 && value.length > 63) ||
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
      if (
        (input.sketch_op === 16 || input.sketch_op === 17) &&
        (key === 'sketch_link' || key === 'link_edge' || key === 'target_edge')
      ) {
        if (value === undefined) continue
        const branch = key === 'sketch_link'
        if (
          (key === 'target_edge' && input.sketch_op !== 17) ||
          typeof value !== 'number' ||
          !Number.isSafeInteger(value) ||
          value < (branch ? 0 : 1) ||
          value > (branch ? (input.sketch_op === 16 ? 4 : 8) : 96)
        )
          throw invalid
        f[key] = value
        continue
      }
      if (key === 'sketch_link' || key === 'link_edge') {
        if (value === undefined) continue
        if (
          input.sketch_op !== 15 ||
          typeof value !== 'number' ||
          !Number.isSafeInteger(value) ||
          (key === 'sketch_link' ? value < 1 || value > 12 : value < 0 || value > 96)
        )
          throw invalid
        f[key] = value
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
      if (
        [
          'sheet_edge',
          'target_edge',
          'continuity',
          'target_continuity',
          'tension',
          'target_tension',
        ].includes(key)
      ) {
        if (value === undefined) continue
        if (!Number.isFinite(value) || ![42, 43, 44, 45, 46, 47, 50, 51, 55].includes(input.datum as number))
          throw invalid
        if (
          !key.endsWith('tension') &&
          (!Number.isInteger(value) ||
            Number(value) < 0 ||
            Number(value) >
              (key === 'sheet_edge' && (input.datum === 46 || input.datum === 47)
                ? 4
                : key.endsWith('edge')
                  ? 3
                  : 2))
        )
          throw invalid
        Object.assign(f, { [key]: value })
        continue
      }
      if (key === 'seam_kind' || key === 'seam_size' || key === 'seam_opposite') {
        if (value === undefined) continue
        if (
          input.shell_kind !== 24 ||
          (input.seam_kind !== 1 && input.seam_kind !== 2) ||
          typeof value !== 'number' ||
          !Number.isFinite(value) ||
          value < 0
        )
          throw invalid
        f[key] = value
        continue
      }
      if (key === 'corner_radii') {
        if (value === undefined) continue
        const source = input.profile ? raw.features[Number(input.profile) - 1] : input
        if (
          !Array.isArray(value) ||
          !Array.isArray(source?.path) ||
          value.length !== source.path.length ||
          value.length < 3 ||
          value.length > 96 ||
          value.some((r) => !Number.isFinite(r) || r < 0 || r > 20000)
        )
          throw invalid
        f.corner_radii = value.slice()
        continue
      }
      if (key === 'profiles') {
        if (value === undefined) continue
        if (
          !Array.isArray(value) ||
          value.length > 64 ||
          new Set(value).size !== value.length ||
          value.some((id) => !Number.isSafeInteger(id) || id < 1 || id > index)
        )
          throw invalid
        if (value.length) f.profiles = value.slice()
        continue
      }
      if (key === 'reducer') {
        if (value === undefined || value === false) continue
        if (value !== true || input.form !== 4 || input.reference_c) throw invalid
        f.reducer = true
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
          value.length > 768 ||
          value.some((p) => !Number.isFinite(p?.x) || !Number.isFinite(p?.y))
        )
          throw invalid
        f.path = value.map(({ x, y }) => ({ x, y }))
        continue
      }
      if (typeof val !== typeof value || (typeof val === 'number' && !Number.isFinite(value))) throw invalid
      Object.assign(f, { [key]: value })
    }
    if (f.shell_kind === 51) {
      const refs = finishRefs(f)
      if (
        !f.edge ||
        refs.some(
          ({ reference }) => !Number.isSafeInteger(reference) || reference < 1 || reference > index,
        ) ||
        new Set(refs.map((ref) => ref.reference + '/' + ref.edge)).size !== refs.length ||
        f.open_face > 2 ||
        (!f.parameters && (Math.abs(f.thickness) < 0.01 || Math.abs(f.thickness) > 10000)) ||
        f.sketch ||
        f.datum ||
        f.profile ||
        f.dress ||
        f.shape ||
        f.form ||
        f.transform ||
        f.reference_b ||
        f.reference_c ||
        f.support ||
        f.cut ||
        f.intersect ||
        f.through ||
        f.keep ||
        f.reverse ||
        f.nx !== 1 ||
        f.ny !== 1 ||
        f.polar ||
        f.path.length ||
        f.rail.length ||
        f.pattern_guide
      )
        throw invalid
    }
    if (f.datum === 58 || f.datum === 59) {
      const source = raw.features[f.reference - 1]
      const p = f.rail[0]
      if (
        !Number.isSafeInteger(f.reference) ||
        f.reference < 1 ||
        f.reference > index ||
        (f.datum === 58 && !openSketch(source?.datum)) ||
        f.reference_b > index ||
        (f.reference_b
          ? f.rail.length || ![3, 9, 10, 13, 14, 16, 17, 35].includes(raw.features[f.reference_b - 1]?.datum)
          : f.rail.length !== 1 ||
            p.z !== 0 ||
            (p.angle ?? 0) !== 0 ||
            (p.scale ?? 1) !== 1 ||
            Math.abs(p.x) > 10000 ||
            Math.abs(p.y) > 10000) ||
        f.reference_c ||
        f.support ||
        f.support_b ||
        f.support_c ||
        f.profiles ||
        f.sketch ||
        f.profile ||
        f.form ||
        f.shell_kind ||
        f.transform ||
        f.dress
      )
        throw invalid
      if (f.datum === 59 && !circularGuide(raw.features, source)) throw invalid
    } else if (f.datum === 60 || f.datum === 61) {
      if (
        !Number.isSafeInteger(f.reference) ||
        f.reference < 1 ||
        f.reference > index ||
        f.reference_c ||
        f.support ||
        f.support_b ||
        f.support_c ||
        f.profiles ||
        f.rail.length ||
        f.sketch ||
        f.shape ||
        f.profile ||
        f.form ||
        f.shell_kind ||
        f.transform ||
        f.dress ||
        f.pitch ||
        f.turns ||
        f.cut ||
        f.intersect ||
        f.through ||
        f.x ||
        f.y ||
        f.z ||
        f.polar ||
        f.nx !== 1 ||
        f.ny !== 1
      )
        throw invalid
      const source = raw.features[f.reference - 1]
      if (f.datum === 60) {
        if (
          !Number.isSafeInteger(f.reference_b) ||
          f.reference_b < 1 ||
          f.reference_b > index ||
          f.reference_b === f.reference ||
          f.edge_fraction !== 0.5 ||
          !circularGuide(raw.features, source) ||
          !circularGuide(raw.features, raw.features[f.reference_b - 1])
        )
          throw invalid
      } else if (
        f.reference_b ||
        f.symmetric ||
        f.length < 0.01 ||
        f.length > 10000 ||
        (source.datum === 35
          ? f.edge_fraction !== 0.5 || !openSketch(raw.features[source.reference - 1]?.datum)
          : !openSketch(source.datum) && !circularGuide(raw.features, source))
      )
        throw invalid
    } else if (f.datum === 52) {
      if (
        !Number.isSafeInteger(f.reference) ||
        f.reference < 1 ||
        f.reference > index ||
        !openSketch(raw.features[f.reference - 1]?.datum) ||
        f.support ||
        f.reference_b ||
        f.reference_c ||
        f.profiles ||
        f.rail.length ||
        f.sketch ||
        f.profile ||
        f.form ||
        f.shell_kind ||
        f.transform ||
        f.dress
      )
        throw invalid
    } else if (openSketch(f.datum) || f.datum === 62) {
      const count = f.profiles?.length ?? f.rail.length
      if (f.datum === 62) {
        f.t_start ??= 0
        f.t_end ??= 1
      }
      if (
        (f.datum === 62 ? !f.equation_x?.trim() || !f.equation_y?.trim() || count > 0 : count < 2) ||
        (f.datum === 40 && count !== 3) ||
        (f.datum === 41 && count !== 4) ||
        !Number.isSafeInteger(f.reference) ||
        f.reference < 0 ||
        f.reference > index ||
        (f.reference &&
          (f.support ||
            ![1, 2, 5, 6, 7, 11, 12, 19, 20, 36].includes(raw.features[f.reference - 1]?.datum))) ||
        f.reference_b ||
        f.reference_c ||
        f.sketch ||
        f.profile ||
        f.form ||
        f.shell_kind ||
        f.transform ||
        f.dress ||
        (f.profiles &&
          (f.rail.length ||
            f.profiles.some(
              (id) => ![3, 9, 10, 13, 14, 16, 17, 35].includes(raw.features[id - 1]?.datum),
            ))) ||
        f.rail.some((p) => p.z !== 0 || (p.angle ?? 0) !== 0 || (p.scale ?? 1) !== 1)
      )
        throw invalid
    }
    if (
      f.folder.length > 64 ||
      !Number.isInteger(f.datum) ||
      f.datum < 0 ||
      (f.datum > 52 &&
        f.datum !== 54 &&
        f.datum !== 55 &&
        f.datum !== 62 &&
        f.datum !== 63 &&
        f.datum !== 64 &&
        !openSketch(f.datum)) ||
      (f.datum === 63 &&
        (!f.opening_faces?.length ||
          f.opening_faces.length > 2 ||
          f.opening_faces.some(({ reference }) => {
            const owner = raw.features[reference - 1]
            return !owner || owner.datum || owner.sketch
          }) ||
          f.reference ||
          f.reference_b ||
          f.reference_c ||
          f.support ||
          f.shape ||
          f.sketch ||
          f.profile ||
          f.form ||
          f.dress ||
          f.transform ||
          f.shell_kind ||
          f.through ||
          f.cut ||
          f.intersect)) ||
      (f.datum === 54 &&
        (!f.control_net ||
          f.profiles?.length ||
          f.sketch ||
          f.form ||
          f.profile ||
          f.shell_kind ||
          f.dress ||
          f.transform ||
          f.reference ||
          f.reference_b ||
          f.reference_c ||
          f.face ||
          f.support ||
          f.cut ||
          f.intersect ||
          f.through ||
          f.reverse)) ||
      (((f.datum >= 42 && f.datum <= 51) || f.datum === 55 || f.datum === 64) &&
        (f.profiles?.length !== (f.datum === 45 || (f.datum >= 49 && f.datum !== 64) ? 1 : 2) ||
          f.profiles.some((id) => !linkedSheet(raw.features[id - 1]?.datum)) ||
          f.shell_kind ||
          f.dress ||
          f.transform ||
          f.sketch ||
          f.form ||
          f.profile ||
          f.reference ||
          f.reference_b ||
          f.reference_c ||
          f.support ||
          f.face ||
          f.intersect ||
          f.cut ||
          f.through ||
          ((f.datum === 45 || f.datum >= 48) && f.reverse))) ||
      ((f.datum === 37 || f.datum === 38) &&
        (f.profiles?.length !== 1 ||
          !linkedSheet(raw.features[f.profiles[0] - 1]?.datum) ||
          f.reference !== 0 ||
          f.support !== 0 ||
          f.reverse ||
          (f.datum === 38 && f.z !== 0))) ||
      ((f.datum === 35 || f.datum === 36) &&
        (!Number.isSafeInteger(f.reference) ||
          f.reference < 1 ||
          f.reference > index ||
          !pathGuide(raw.features[f.reference - 1]?.datum))) ||
      (f.datum === 21 && (!Number.isSafeInteger(f.reference) || f.reference < 1 || f.reference > index)) ||
      ![0, 1, 2].includes(f.support_b) ||
      ![0, 1, 2].includes(f.support_c) ||
      [f.pattern_guide, f.reference_b, f.reference_c].some(
        (id) => !Number.isSafeInteger(id) || id < 0 || id > 128,
      ) ||
      ![0, 1, 2].includes(f.support) ||
      !Number.isSafeInteger(f.dress) ||
      f.dress < 0 ||
      f.dress > 2 ||
      (f.edge !== 0 && !validEdge(f.edge, raw.features[f.reference - 1])) ||
      !Number.isSafeInteger(f.face) ||
      f.face < 0 ||
      f.face >= 64000 ||
      f.edge_fraction < 0 ||
      f.edge_fraction > 1 ||
      (f.face !== 0 &&
        ((!f.sketch &&
          ![9, 11, 12, 13, 14, 25, 27, 38, 39, 40, 43, 44, 46].includes(f.shell_kind) &&
          (f.datum < 3 || f.datum > 5)) ||
          !f.reference ||
          f.support !== 0)) ||
      ![0, 1, 2, 3, 4, 5, 6].includes(f.form) ||
      ![
        0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32,
        33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51,
      ].includes(f.shell_kind) ||
      (f.shell_kind === 45 &&
        (!Number.isSafeInteger(f.reference) ||
          f.reference < 1 ||
          f.reference > index ||
          !pathGuide(raw.features[f.reference - 1]?.datum) ||
          f.datum ||
          f.shape ||
          f.sketch ||
          f.form ||
          f.transform ||
          f.dress ||
          f.profile ||
          f.reference_b ||
          f.reference_c ||
          f.rail.length ||
          f.profiles?.length ||
          f.open_face ||
          f.support ||
          f.through ||
          (f.cut && f.intersect))) ||
      ([44, 46].includes(f.shell_kind) &&
        (!f.opening_faces?.length ||
          f.open_face ||
          f.datum ||
          f.sketch ||
          f.cut ||
          f.transform ||
          f.form ||
          f.profile ||
          f.reference > index ||
          f.reference_b ||
          f.reference_c)) ||
      ([36, 37].includes(f.shell_kind) &&
        (f.open_face > 5 ||
          (f.reference_b !== 0 &&
            (f.shell_kind !== 36 ||
              f.reference_b > index ||
              raw.features[f.reference_b - 1]?.shell_kind !== 36 ||
              raw.features[f.reference_b - 1]?.reference_b)) ||
          f.datum ||
          f.sketch ||
          f.form ||
          f.cut ||
          f.intersect ||
          f.transform ||
          f.dress ||
          f.profile ||
          (f.reference
            ? !Number.isSafeInteger(f.reference) ||
              f.reference > index ||
              (f.shell_kind === 36
                ? raw.features[f.reference - 1]?.datum !== 39
                : !raw.features[f.reference - 1]?.sketch ||
                  ![0, 3, 4].includes(raw.features[f.reference - 1].shape) ||
                  [4, 5, 6, 9, 14].includes(raw.features[f.reference - 1].sketch_op)) ||
              f.rail.length ||
              f.profiles?.length
            : f.profiles
              ? f.profiles.length < (f.shell_kind === 37 ? 3 : 2) ||
                f.rail.length ||
                f.profiles.some((id) => ![3, 9, 10, 13, 14, 16, 17, 35].includes(raw.features[id - 1]?.datum))
              : f.rail.length < (f.shell_kind === 37 ? 3 : 2) ||
                f.rail.some((p) => (p.angle ?? 0) !== 0 || (p.scale ?? 1) !== 1)))) ||
      (f.shell_kind === 29 &&
        (!index || !f.cut || f.open_face > 1 || f.sketch || f.reference || f.datum || f.reference_b)) ||
      (f.shell_kind === 27 &&
        (!Number.isSafeInteger(f.reference) ||
          f.reference < 1 ||
          f.reference > index ||
          f.open_face > 5 ||
          (f.open_face === 5 && (f.angle !== 0 || f.offset_x !== 0 || f.offset_y !== 0 || f.radius !== 0)) ||
          f.cut !== (f.open_face === 2) ||
          (f.reference_b !== 0 &&
            (f.reference_b > index || raw.features[f.reference_b - 1]?.shell_kind !== 28)))) ||
      (f.shell_kind === 28 &&
        (f.reference || f.face || f.reference_b || f.cut || f.open_face || f.sketch || f.datum)) ||
      ((f.shell_kind === 27 || f.shell_kind === 28 || f.shell_kind === 29) &&
        (f.intersect ||
          f.through ||
          f.reference_c ||
          f.profile ||
          f.form ||
          f.transform ||
          f.dress ||
          f.nx !== 1 ||
          f.ny !== 1)) ||
      (f.shell_kind === 47 &&
        (!f.profiles?.length ||
          f.profiles.length > 16 ||
          f.profiles.some((id) => !webGuide(raw.features, raw.features[id - 1])) ||
          f.reference ||
          f.reference_c ||
          f.reference_b > index ||
          (f.reference_b &&
            ![1, 2, 3, 5, 6, 7, 9, 10, 11, 12, 13, 14, 16, 17, 19, 20, 35, 36].includes(
              raw.features[f.reference_b - 1]?.datum,
            )) ||
          f.open_face > 2 ||
          f.datum ||
          f.sketch ||
          f.profile ||
          f.form ||
          f.transform ||
          f.dress ||
          f.intersect ||
          f.cut ||
          f.through ||
          f.reverse ||
          f.nx !== 1 ||
          f.ny !== 1)) ||
      (f.shell_kind === 26 &&
        (!f.profiles ||
          f.profiles.length < 2 ||
          f.profiles.length > 16 ||
          f.profiles.some((id) => !raw.features[id - 1]?.sketch))) ||
      ([39, 40, 43].includes(f.shell_kind) &&
        (!Number.isSafeInteger(f.reference) ||
          f.reference < 1 ||
          f.reference > index ||
          f.reference_b ||
          f.reference_c ||
          f.support ||
          f.shape ||
          f.cut ||
          f.intersect ||
          f.through ||
          f.transform ||
          f.form ||
          f.dress ||
          f.profile ||
          f.reverse ||
          f.nx !== 1 ||
          f.ny !== 1 ||
          f.polar ||
          f.path.length ||
          (f.shell_kind === 43 ? f.open_face > 1 : f.open_face) ||
          f.sides < 3 ||
          f.bevel ||
          f.radius ||
          f.draft ||
          f.keep)) ||
      (f.shell_kind === 38 &&
        (!Number.isSafeInteger(f.reference) ||
          f.reference < 1 ||
          f.reference > index ||
          !f.cut ||
          f.intersect ||
          f.reverse ||
          f.polar ||
          f.open_face > 5 ||
          f.pattern_guide ||
          f.shape ||
          f.profile ||
          f.form ||
          f.transform ||
          f.dress ||
          !Number.isSafeInteger(f.nx) ||
          !Number.isSafeInteger(f.ny) ||
          f.nx < 1 ||
          f.ny < 1 ||
          f.nx * f.ny > 64)) ||
      (f.shell_kind === 25 &&
        (!f.cut ||
          f.intersect ||
          f.open_face > 2 ||
          f.profile ||
          f.transform ||
          f.dress ||
          f.nx !== 1 ||
          f.ny !== 1)) ||
      [24, 42].includes(f.shell_kind) !== (input.operand !== undefined) ||
      (input.operand_b !== undefined && f.shell_kind !== 42) ||
      (f.shell_kind === 42 &&
        (!f.rail.length ||
          f.rail.length > 8 ||
          f.rail.some((p) => (p.scale ?? 1) !== 1 || (p.angle ?? 0) !== 0) ||
          f.form ||
          f.reference_b ||
          f.reference_c ||
          (f.keep && (f.cut || f.intersect)))) ||
      (f.seam_kind !== undefined && f.seam_size === undefined) ||
      ([24, 42].includes(f.shell_kind) &&
        (depth >= 4 ||
          !index ||
          (f.cut && f.intersect) ||
          f.through ||
          f.nx !== 1 ||
          f.ny !== 1 ||
          f.datum ||
          f.dress ||
          f.profile ||
          f.transform ||
          f.reference ||
          f.sketch)) ||
      ([33, 34, 35, 41].includes(f.shell_kind) &&
        (!index ||
          !Number.isSafeInteger(f.reference) ||
          !f.reference ||
          f.reference > index ||
          (f.shell_kind === 33
            ? f.reference !== index || f.open_face > 2
            : f.open_face > 2 || raw.features[f.reference - 1]?.shell_kind !== 33) ||
          f.cut ||
          f.through ||
          f.intersect ||
          f.sketch ||
          f.datum ||
          f.dress ||
          f.transform ||
          f.form ||
          f.profile ||
          (f.shell_kind === 41
            ? f.reference_b
              ? f.reference_b > index || raw.features[f.reference_b - 1]?.datum !== 39 || f.rail.length
              : !f.rail.length ||
                f.rail.length > 16 ||
                f.rail.some((point) => point.z !== 0 || (point.scale ?? 1) !== 1 || (point.angle ?? 0) !== 0)
            : f.reference_b) ||
          f.reference_c ||
          f.nx !== 1 ||
          f.ny !== 1)) ||
      (f.shell_kind === 32 &&
        (!Number.isSafeInteger(f.reference) ||
          f.reference < 2 ||
          f.reference >= index ||
          raw.features[f.reference - 1]?.shell_kind !== 31)) ||
      ((f.shell_kind === 31 || f.shell_kind === 32) &&
        (!index ||
          (f.shell_kind === 31
            ? !Number.isSafeInteger(f.reference) ||
              f.reference < 1 ||
              f.reference > index ||
              (f.reference === 1
                ? raw.features[0]?.shell_kind !== 22
                : raw.features[f.reference - 1]?.shell_kind !== 33)
            : raw.features[0]?.shell_kind !== 22 &&
              raw.features[raw.features[f.reference - 1]?.reference - 1]?.shell_kind !== 33) ||
          f.cut ||
          f.through ||
          f.intersect ||
          (f.open_face !== 0 &&
            !(
              f.shell_kind === 32 &&
              f.reference === 2 &&
              f.open_face === 1 &&
              raw.features[0]?.shell_kind === 22
            )) ||
          f.sketch ||
          f.datum ||
          f.dress ||
          f.transform ||
          f.form ||
          f.profile)) ||
      (f.shell_kind === 50 &&
        (!f.facets ||
          f.sketch ||
          f.shape ||
          f.transform ||
          f.datum ||
          f.form ||
          f.profile ||
          f.reference ||
          f.reference_b ||
          f.reference_c ||
          f.support ||
          f.face ||
          f.cut ||
          f.intersect ||
          f.through ||
          f.reverse ||
          f.symmetric ||
          f.second ||
          f.draft ||
          f.nx !== 1 ||
          f.ny !== 1 ||
          f.polar ||
          f.dress ||
          f.bevel ||
          f.radius ||
          f.angle ||
          f.open_face ||
          f.thickness ||
          f.path.length ||
          f.rail.length ||
          f.profiles?.length ||
          f.constraints?.length ||
          f.extra_edges?.length)) ||
      ((f.shell_kind === 48 || f.shell_kind === 49) &&
        (index === 0 ||
          f.reference !== 1 ||
          raw.features[0]?.shell_kind !== 22 ||
          f.cut ||
          f.through ||
          f.intersect ||
          f.reverse ||
          f.polar ||
          f.ny !== 1 ||
          (f.shell_kind === 48
            ? f.nx !== 1 || f.open_face
            : !Number.isSafeInteger(f.nx) || f.nx < 1 || f.nx > 16 || f.open_face > 4) ||
          f.shape ||
          f.sketch ||
          f.datum ||
          f.transform ||
          f.dress ||
          f.reference_b ||
          f.reference_c ||
          f.rail.length ||
          f.profile ||
          f.form)) ||
      (f.shell_kind === 30 &&
        (index === 0 ||
          f.reference !== 1 ||
          raw.features[0]?.shell_kind !== 22 ||
          !f.cut ||
          !f.through ||
          f.polar ||
          f.open_face > 4 ||
          f.sketch ||
          f.datum ||
          f.transform ||
          f.dress ||
          f.profile ||
          f.form)) ||
      (f.shell_kind === 23 &&
        (!Number.isSafeInteger(f.reference) ||
          f.reference < 1 ||
          f.reference > index ||
          ![1, 2].includes(f.open_face))) ||
      (f.shell_kind === 15 &&
        (!Number.isSafeInteger(f.reference) ||
          f.reference < 1 ||
          f.reference > index ||
          (raw.features[f.reference - 1]?.datum !== 21 &&
            !linkedSheet(raw.features[f.reference - 1]?.datum)))) ||
      (f.shell_kind === 16 &&
        (!f.profiles ||
          f.profiles.length < 4 ||
          (!f.profiles.every((id) => raw.features[id - 1]?.datum === 21) &&
            (f.profiles.length > 32 ||
              !f.profiles.every((id) => linkedSheet(raw.features[id - 1]?.datum)))))) ||
      (f.sketch &&
        f.profiles?.length &&
        (f.profiles.length < 2 ||
          f.profiles.length > 16 ||
          f.sketch_op ||
          f.profiles.some(
            (key) => !raw.features[key - 1]?.sketch || raw.features[key - 1].profiles?.length,
          ))) ||
      (f.profile && f.profiles?.some((key) => !raw.features[f.profile - 1]?.profiles?.includes(key))) ||
      (![36, 37].includes(f.shell_kind) &&
        !openSketch(f.datum) &&
        !(f.sketch && f.profiles?.length) &&
        !(f.profile && raw.features[f.profile - 1]?.sketch && raw.features[f.profile - 1].profiles?.length) &&
        (f.shell_kind === 10 ||
          f.shell_kind === 16 ||
          f.shell_kind === 47 ||
          f.shell_kind === 26 ||
          (linkedSheet(f.datum) && f.datum !== 54 && f.datum !== 63)) !== !!f.profiles?.length) ||
      (f.shell_kind === 13 && !f.lettering) ||
      ([9, 11, 12, 13, 14, 25, 27, 38, 39, 40, 43].includes(f.shell_kind) &&
        (!f.face || f.sketch || f.datum !== 0)) ||
      (f.shell_kind === 12 && !f.reference_b) ||
      ![0, 1, 2, 3, 4, 5, 6].includes(f.open_face) ||
      ![0, 1, 2, 3, 4, 5].includes(f.transform) ||
      (f.transform === 5 &&
        (f.shell_kind ||
          f.sketch ||
          f.datum ||
          f.reference > index ||
          f.reference_b ||
          f.reference_c ||
          f.shape ||
          f.form ||
          f.profile ||
          f.angle ||
          f.support ||
          f.dress)) ||
      (f.transform === 4 &&
        ((f.reference === f.reference_b && f.support === f.support_b) ||
          (f.reference !== 0 && f.support !== 0) ||
          (f.reference_b !== 0 && f.support_b !== 0))) ||
      ![0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17].includes(f.sketch_op) ||
      ((f.sketch_op === 16 || f.sketch_op === 17) &&
        (!f.sketch ||
          f.shape !== 1 ||
          f.path.length ||
          f.constraints?.length ||
          !f.guide_edge ||
          !f.link_edge ||
          !Number.isSafeInteger(f.reference) ||
          f.reference < 1 ||
          f.reference > index ||
          f.reference_b < 1 ||
          f.reference_b > index ||
          (f.sketch_op === 17
            ? !f.target_edge || !f.reference_c || f.reference_c > index
            : !!f.reference_c))) ||
      (f.sketch_op === 15 &&
        (!f.sketch ||
          f.shape !== 4 ||
          !f.sketch_link ||
          !f.guide_edge ||
          f.path.length ||
          f.constraints?.length ||
          !Number.isSafeInteger(f.reference) ||
          f.reference < 1 ||
          f.reference > index ||
          f.reference_b < 1 ||
          f.reference_b > index ||
          f.reference_b === f.reference ||
          !raw.features[f.reference - 1]?.sketch ||
          raw.features[f.reference - 1].shape !== 4 ||
          ![0, 15].includes(raw.features[f.reference - 1].sketch_op ?? 0) ||
          !raw.features[f.reference_b - 1]?.sketch ||
          ([4, 5, 11, 12].includes(f.sketch_link)
            ? !!f.link_edge || raw.features[f.reference_b - 1].shape !== 1
            : !f.link_edge || raw.features[f.reference_b - 1].shape !== 4))) ||
      ((f.curve_curvature ?? 0) & ~(f.curve_tangent ?? 0)) !== 0 ||
      (f.curve_tangent &&
        (!f.sketch ||
          f.shape !== 4 ||
          !f.guide_edge ||
          !Number.isSafeInteger(f.reference) ||
          f.reference < 1 ||
          f.reference > index ||
          ![5, 6].includes(raw.features[f.reference - 1]?.sketch_op) ||
          (f.curve_tangent & ((f.arc_tangent ?? 0) | (f.spline_tangent ?? 0))) !== 0)) ||
      (f.sketch_op === 14 &&
        (!f.sketch ||
          f.shape !== 4 ||
          !Number.isSafeInteger(f.reference) ||
          f.reference < 1 ||
          f.reference > index ||
          !raw.features[f.reference - 1]?.sketch)) ||
      !Number.isSafeInteger(f.guide_edge) ||
      f.guide_edge < 0 ||
      f.guide_edge > 96 ||
      !Number.isSafeInteger(f.profile) ||
      f.profile < 0 ||
      !Number.isSafeInteger(f.shape) ||
      f.shape < 0 ||
      f.shape >= shapes.length
    )
      throw invalid
    if (f.body_id || f.target_body) {
      if (
        f.sketch ||
        f.datum ||
        f.dress ||
        (f.shell_kind && f.shell_kind !== 50 && !(f.shell_kind === 24 && f.target_body))
      )
        throw invalid
      if (f.body_id) {
        if (f.cut || f.intersect || bodyIds.has(f.body_id)) throw invalid
        if (f.transform) {
          if (![1, 2].includes(f.transform) || !f.keep || !f.target_body || !bodyIds.has(f.target_body))
            throw invalid
        } else if (f.target_body) throw invalid
        bodyIds.add(f.body_id)
      } else if (!bodyIds.has(f.target_body!)) throw invalid
    }
    if (input.operand !== undefined)
      f.operand = readComponent(input.operand as ComponentPart, invalid, depth + 1)
    if (input.operand_b !== undefined)
      f.operand_b = readComponent(input.operand_b as ComponentPart, invalid, depth + 1)
    return f
  })
  return {
    name: raw.name,
    material: raw.material,
    features,
    ...(raw.extrusion_unit ? { extrusion_unit: raw.extrusion_unit } : {}),
  }
}

// Freeze only the newly decoded data. The source project stays editable,
// including its nested paths, constraints and profile lists.
function freezeSnapshot<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const nested of Object.values(value)) freezeSnapshot(nested)
    Object.freeze(value)
  }
  return value
}

function readComponent(raw: ComponentPart, invalid: Error, depth = 0): ComponentPart {
  if (!raw || Object.keys(raw).some((k) => !['name', 'material', 'features', 'extrusion_unit'].includes(k)))
    throw invalid
  const part = readPart(raw, invalid, depth)
  if (!part.features.length) throw invalid
  // A component must never resolve a link against another part's history,
  // including when all its occurrences are suppressed or currently removed.
  for (const [index, f] of part.features.entries()) {
    const links = [f.reference, f.reference_b, f.reference_c, f.profile, f.pattern_guide]
    if (
      links.some((id) => !Number.isSafeInteger(id) || id < 0 || id > index) ||
      f.extra_edges?.some(({ reference }) => reference > index)
    )
      throw invalid
  }
  return freezeSnapshot(part)
}

// An assembly snapshot captures only its current pose and component library.
// Keep this distinct from the single-history reader used by solid operands.
function readEmbedded(raw: ComponentPart, invalid: Error, depth = 1): ComponentPart {
  if (!raw || (raw.instances === undefined && raw.components === undefined))
    return readComponent(raw, invalid)
  const { instances: rows, components: library, ...root } = raw
  if (
    depth > 4 ||
    !Array.isArray(library) ||
    library.length > 32 ||
    Object.keys(root).some((k) => !['name', 'material', 'features', 'extrusion_unit'].includes(k))
  )
    throw invalid
  const instances = readInstances(rows, library.length, invalid)
  if (!instances.some((row) => !row.suppressed)) throw invalid
  const part = root.features?.length ? readComponent(root, invalid) : readPart(root, invalid)
  if (!part.features.length && instances.some((row) => !row.suppressed && !row.component)) throw invalid
  const components = library.map((child) => readEmbedded(child, invalid, depth + 1))
  return freezeSnapshot({ ...part, instances, components })
}

// Mirror the file limits for local slot namespaces and reused placements.
// Count each library only once and never recursively expand an instance.
function checkAssemblySize(library: ComponentPart[], rows: Instance[], invalid: Error) {
  let sources = 0,
    parts = 0
  function count(children: ComponentPart[], instances: Instance[], root: number): number {
    const sizes = [root]
    for (const child of children) {
      if (++sources > 64 || (child.features.length && ++parts > 32)) throw invalid
      sizes.push(
        child.instances ? count(child.components!, child.instances, child.features.length ? 1 : 0) : 1,
      )
    }
    const n = instances.reduce((sum, { component }) => sum + sizes[component ?? 0], 0)
    if (n > 32) throw invalid
    return n
  }
  count(library, rows, 1)
}

export function assemblyComponent(doc: Project): ComponentPart {
  if (!doc.instances.length) return componentPart(doc)
  const { name, material, features, extrusion_unit, components = [] } = doc
  // Rebase patches clear old mate fields with undefined. Match a saved tab
  // without mutating the source or coercing invalid numeric values to null.
  const instances = doc.instances.map(
    (row) => Object.fromEntries(Object.entries(row).filter(([, value]) => value !== undefined)) as Instance,
  )
  const invalid = new Error('Choose an assembly with active parts and at most 32 expanded placements.')
  const source = readEmbedded({ name, material, features, extrusion_unit, instances, components }, invalid)
  checkAssemblySize([source], [], invalid)
  return source
}

export function componentPart(doc: Project): ComponentPart {
  if (doc.instances.length || doc.components?.length)
    throw new Error('Choose a single part without assembly instances or embedded components.')
  const { name, material, features, extrusion_unit } = doc
  return readComponent(
    { name, material, features, extrusion_unit },
    new Error('Choose a valid part history.'),
  )
}

// The project format only accepts scalar dimensions. A configuration cannot
// replace history, topology, references, sketch constraints or instance data.
const configurationFields = [
  'width',
  'length',
  'depth',
  'radius',
  'bevel',
  'x',
  'y',
  'z',
  'angle',
  'sides',
  'second',
  'draft',
  'end_radius',
  'second_bevel',
  'seam_size',
  'seam_opposite',
  'tension',
  'target_tension',
  'edge_fraction',
  'open_face',
  'right_hem',
  'left_hem',
  'right_hem_angle',
  'left_hem_angle',
  'thickness',
  'axis_x',
  'turn_degrees',
  'offset_x',
  'offset_y',
  'end_scale',
  'pitch',
  'turns',
  'dir_x',
  'dir_y',
  'dir_z',
  'pivot_x',
  'pivot_y',
  'pivot_z',
  'factor',
  'nx',
  'ny',
  'dx',
  'dy',
  'pattern_start',
  'pattern_span',
  't_start',
  't_end',
  'sketch_offset',
  'arc_height',
  'spline_start',
  'spline_end',
  'slope_start',
  'slope_end',
  'trim_in',
  'trim_out',
] as const satisfies readonly (keyof Feature)[]
export type ConfigurationOverride = {
  feature: number
  hidden: boolean
  parameters: string
  dimensions: Partial<Record<(typeof configurationFields)[number], number>>
  measures?: { index: number; key: string; value: number }[]
}
export type PartConfiguration = {
  name: string
  material?: Project['material']
  overrides: ConfigurationOverride[]
}

export function readDrawingSheets(raw: unknown, features: Feature[], invalid: Error): DrawingSheet[] {
  if (raw === undefined) return []
  if (!Array.isArray(raw) || raw.length > 32) throw invalid
  const names = new Set<string>()
  const label = (s: unknown, max: number) =>
    typeof s === 'string' && s === s.trim() && s.length <= max && !/[^ -~]|[%\\]/.test(s)
  return raw.map((item) => {
    if (!item || typeof item !== 'object') throw invalid
    const { name, revision, assembly, paper, scale, hidden, dimensions, section } = item
    if (
      !name ||
      !label(name, 40) ||
      !label(revision, 8) ||
      !['A4', 'A3', 'Letter'].includes(paper) ||
      typeof assembly !== 'boolean' ||
      typeof hidden !== 'boolean' ||
      typeof dimensions !== 'boolean' ||
      !Number.isFinite(scale) ||
      scale < 0.001 ||
      scale > 100
    )
      throw invalid
    const key = String(assembly) + ':' + name.toLowerCase()
    if (names.has(key)) throw invalid
    names.add(key)
    const result: DrawingSheet = { name, revision, assembly, paper, scale, hidden, dimensions }
    if (section !== undefined) {
      if (
        !section ||
        ![0, 1, 2].includes(section.axis) ||
        !Number.isFinite(section.percent) ||
        section.percent <= 0 ||
        section.percent >= 100
      )
        throw invalid
      result.section = { axis: section.axis, percent: section.percent }
    }
    if (item.detail !== undefined) {
      if (!item.detail) throw invalid
      const { view, u, v, diameter, magnification } = item.detail
      if (
        !['Front', 'Top', 'Right'].includes(view) ||
        [u, v].some((x) => !Number.isFinite(x) || x < 0 || x > 100) ||
        !Number.isFinite(diameter) ||
        diameter < 0.01 ||
        diameter > 10000 ||
        !Number.isFinite(magnification) ||
        magnification <= 1 ||
        magnification > 100
      )
        throw invalid
      result.detail = { view, u, v, diameter, magnification }
    }
    if (item.hole_table !== undefined) {
      if (assembly || !item.hole_table) throw invalid
      const { view, datum, sort, units, x, y } = item.hole_table
      if (
        !['Top', 'Front', 'Right'].includes(view) ||
        !['Lower left', 'Upper left', 'Center', 'Model origin'].includes(datum) ||
        !['Rows', 'Columns', 'Diameter'].includes(sort) ||
        !['mm', 'in'].includes(units) ||
        (x === undefined) !== (y === undefined) ||
        [x, y].some((v) => v !== undefined && (!Number.isFinite(v) || Math.abs(v) > 1_000_000))
      )
        throw invalid
      result.hole_table = { view, datum, sort, units, ...(x === undefined ? {} : { x, y }) }
    }
    if (item.views !== undefined) {
      if (!Array.isArray(item.views) || item.views.length > 5) throw invalid
      const used = new Set<string>()
      result.views = item.views.map((entry: DrawingView) => {
        if (!entry || typeof entry !== 'object') throw invalid
        const { view, x, y, scale, note } = entry
        if (
          !['Top', 'Front', 'Right', 'Section', 'Detail'].includes(view) ||
          used.has(view) ||
          (view === 'Section' && !section) ||
          (view === 'Detail' && (!item.detail || scale !== undefined)) ||
          (x === undefined) !== (y === undefined) ||
          [x, y].some((v) => v !== undefined && (!Number.isFinite(v) || Math.abs(v) > 1_000_000)) ||
          (scale !== undefined && (!Number.isFinite(scale) || scale < 0.001 || scale > 100)) ||
          (note !== undefined && (!note || !label(note, 48))) ||
          (x === undefined && scale === undefined && note === undefined)
        )
          throw invalid
        used.add(view)
        return {
          view,
          ...(x === undefined ? {} : { x, y }),
          ...(scale === undefined ? {} : { scale }),
          ...(note === undefined ? {} : { note }),
        }
      })
    }
    if (item.annotation !== undefined) {
      if (!dimensions || !item.annotation) throw invalid
      const { axis, from, to, upper, lower, rim, pattern } = item.annotation
      const circular = axis === 3 || axis === 4
      if (circular) {
        const target = features[from - 1]
        if (
          assembly ||
          !Number.isSafeInteger(from) ||
          !target ||
          target.datum ||
          target.sketch ||
          target.dress ||
          target.transform ||
          to !== 0 ||
          (rim !== undefined && (!Number.isInteger(rim) || rim < 1 || rim > 24))
        )
          throw invalid
      } else if (
        rim !== undefined ||
        ![0, 1, 2].includes(axis) ||
        [from, to].some(
          (id) => !Number.isSafeInteger(id) || id < 0 || (id > 0 && (assembly || !features[id - 1]?.datum)),
        ) ||
        (from > 0 && from === to)
      )
        throw invalid
      if ([upper, lower].some((x) => !Number.isFinite(x) || x < 0 || x > 10000)) throw invalid
      result.annotation = { axis, from, to, upper, lower, ...(rim === undefined ? {} : { rim }) }
      if (pattern !== undefined) {
        if (!circular || !pattern || typeof pattern !== 'object') throw invalid
        const { column, row, polar } = pattern
        if (
          typeof polar !== 'boolean' ||
          !Number.isSafeInteger(column) ||
          !Number.isSafeInteger(row) ||
          column < 1 ||
          row < 1 ||
          column * row > 64 ||
          (polar && row !== 1)
        )
          throw invalid
        // Missing stations stay linked so the sheet can be repaired after a pattern edit.
        result.annotation.pattern = { column, row, polar }
      }
    }
    return result
  })
}
function readConfigurations(raw: unknown, features: Feature[], invalid: Error): PartConfiguration[] {
  const count = features.length
  if (!Array.isArray(raw) || raw.length > 32) throw invalid
  const names = new Set<string>()
  const fields = new Set<string>(configurationFields)
  return raw.map((config) => {
    if (
      !config ||
      Object.keys(config).some((k) => !['name', 'material', 'overrides'].includes(k)) ||
      (config.material !== undefined && !finishes.includes(config.material)) ||
      !validName(config.name) ||
      config.name.trim() !== config.name ||
      names.has(config.name.toLowerCase()) ||
      !Array.isArray(config.overrides) ||
      !config.overrides.length ||
      config.overrides.length > count
    )
      throw invalid
    names.add(config.name.toLowerCase())
    const used = new Set<number>()
    for (const item of config.overrides) {
      if (
        !item ||
        Object.keys(item).some(
          (k) => !['feature', 'parameters', 'hidden', 'dimensions', 'measures'].includes(k),
        )
      )
        throw invalid
      const { feature, hidden, parameters, dimensions } = item
      if (
        !Number.isSafeInteger(feature) ||
        feature < 1 ||
        feature > count ||
        used.has(feature) ||
        typeof hidden !== 'boolean' ||
        typeof parameters !== 'string' ||
        parameters.length > 2048 ||
        !dimensions ||
        typeof dimensions !== 'object' ||
        Array.isArray(dimensions)
      )
        throw invalid
      used.add(feature)
      if (item.measures !== undefined) {
        const indices = new Set<number>()
        if (!Array.isArray(item.measures) || item.measures.length > 192) throw invalid
        for (const m of item.measures) {
          if (
            !m ||
            Object.keys(m).some((k) => !['index', 'key', 'value'].includes(k)) ||
            !Number.isSafeInteger(m.index) ||
            m.index < 1 ||
            m.index > 192 ||
            indices.has(m.index) ||
            typeof m.key !== 'string' ||
            !/^(length|angle|dx|dy|distance|ratio)(_[1-9][0-9]?){2,4}$/.test(m.key) ||
            !Number.isFinite(m.value)
          )
            throw invalid
          indices.add(m.index)
        }
      }
      const wallLimit =
        new Map([
          [30, 4],
          [33, 1],
          [34, 2],
          [35, 2],
          [36, 5],
          [37, 5],
          [38, 5],
          [47, 2],
          [49, 4],
        ]).get(features[feature - 1].shell_kind) ?? -1
      for (const [key, value] of Object.entries(dimensions)) {
        if (
          !fields.has(key) ||
          typeof value !== 'number' ||
          ((key === 't_start' || key === 't_end') &&
            (features[feature - 1].datum !== 62 || Math.abs(value) > 10000)) ||
          (key === 'open_face' && (!Number.isSafeInteger(value) || value < 0 || value > wallLimit)) ||
          !Number.isFinite(value) ||
          (['sides', 'nx', 'ny'].includes(key) &&
            (!Number.isSafeInteger(value) || value < 1 || value > 0xffffffff))
        )
          throw invalid
      }
      const { t_start, t_end } = dimensions
      if (t_start !== undefined && t_end !== undefined && t_end - t_start < 1e-8) throw invalid
    }
    return config
  })
}

function validSetupId(id: unknown): id is string {
  return (
    typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)
  )
}
function readManufacturing(raw: Manufacturing): Manufacturing {
  const invalid = new Error('Unsupported manufacturing setup or revision. Open it in a compatible version.')
  if (
    raw?.version !== 1 ||
    typeof raw.job !== 'string' ||
    typeof raw.part !== 'boolean' ||
    Object.keys(raw).some(
      (key) =>
        ![
          'version',
          'part',
          'job',
          'id',
          'lastValid',
          'name',
          'selected',
          'stations',
          'records',
          'parent',
        ].includes(key),
    )
  )
    throw invalid
  const setup: Manufacturing = { version: 1, job: raw.job, part: raw.part }
  const { id, lastValid } = raw
  const key = (v: unknown) => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v)
  const count = (v: number) => Number.isSafeInteger(v) && v >= 0 && v <= 50000
  if (raw.name !== undefined) {
    if (typeof raw.name !== 'string' || !raw.name.trim() || raw.name.length > 64) throw invalid
    setup.name = raw.name
  }
  if (raw.selected !== undefined) {
    if (!count(raw.selected) || raw.selected >= 128) throw invalid
    setup.selected = raw.selected
  }
  if (raw.stations !== undefined) {
    if (!Array.isArray(raw.stations) || raw.stations.length > 128) throw invalid
    setup.stations = raw.stations.map(({ key: k, moveCount, removed }) => {
      if (!key(k) || !count(moveCount) || (removed !== undefined && !Number.isFinite(removed))) throw invalid
      return { key: k, moveCount, ...(removed === undefined ? {} : { removed }) }
    })
  }
  if (raw.records !== undefined) {
    if (!Array.isArray(raw.records) || raw.records.length > 8) throw invalid
    setup.records = raw.records.map(({ revision, moveCount, warnings, reviewed }) => {
      if (!key(revision) || !count(moveCount) || !count(warnings) || typeof reviewed !== 'boolean')
        throw invalid
      return { revision, moveCount, warnings, reviewed }
    })
  }
  if (raw.parent !== undefined) {
    const { id: source, count: n, key: k } = raw.parent
    if (!validSetupId(source) || source === id || !count(n) || !n || n > 128 || !key(k)) throw invalid
    setup.parent = { id: source, count: n, key: k }
  }
  if (id === undefined && lastValid === undefined && !setup.stations && !setup.records && !setup.parent)
    return setup
  if (
    typeof id !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id) ||
    !lastValid ||
    Object.keys(lastValid).length !== 4 ||
    lastValid.attached !== raw.part ||
    typeof lastValid.algorithm !== 'string' ||
    !/^[a-z][a-z0-9-]{0,31}$/.test(lastValid.algorithm) ||
    typeof lastValid.inputs !== 'string' ||
    !/^[0-9a-f]{64}$/.test(lastValid.inputs) ||
    typeof lastValid.design !== 'string' ||
    !/^[0-9a-f]{64}$/.test(lastValid.design)
  )
    throw invalid
  return { ...setup, id, lastValid }
}

export function readProject(text: string): Project {
  const invalid = new Error('Choose a valid BloodForm v1 project.')
  if (text.length > 1_000_000 || new TextEncoder().encode(text).length > 1_000_000) throw invalid
  const raw = JSON.parse(text)
  if (
    raw?.version !== 1 ||
    (raw.start_in_assembly !== undefined && typeof raw.start_in_assembly !== 'boolean') ||
    (raw.components !== undefined && (!Array.isArray(raw.components) || raw.components.length > 32))
  )
    throw invalid
  const { name, material, features } = readPart(raw, invalid)
  const components: ComponentPart[] | undefined = raw.components?.map((part: ComponentPart) =>
    readEmbedded(part, invalid),
  )
  const configurations =
    raw.configurations === undefined ? [] : readConfigurations(raw.configurations, features, invalid)
  const componentCount = components?.length ?? 0
  const instances = readInstances(raw.instances ?? [], componentCount, invalid)
  if (components) checkAssemblySize(components, instances, invalid)
  const sheets = readDrawingSheets(raw.drawing_sheets, features, invalid)
  const assemblyConfigs =
    raw.assembly_configurations === undefined
      ? []
      : readAssemblyConfigurations(raw.assembly_configurations, instances.length, componentCount, invalid)
  const project: Project = {
    version: 1,
    ...(raw.extrusion_unit ? { extrusion_unit: raw.extrusion_unit } : {}),
    ...(raw.start_in_assembly ? { start_in_assembly: true } : {}),
    name,
    material,
    features,
    ...(components ? { components } : {}),
    ...(configurations.length ? { configurations } : {}),
    ...(sheets.length ? { drawing_sheets: sheets } : {}),
    ...(raw.manufacturing !== undefined ? { manufacturing: readManufacturing(raw.manufacturing) } : {}),
    ...(assemblyConfigs.length ? { assembly_configurations: assemblyConfigs } : {}),
    instances,
  }
  if (project.manufacturing?.parent && raw.otherSetups === undefined) throw invalid
  if (raw.otherSetups !== undefined) {
    if (!project.manufacturing || !Array.isArray(raw.otherSetups) || raw.otherSetups.length > 15)
      throw invalid
    project.otherSetups = raw.otherSetups.map(readManufacturing)
    const all = [project.manufacturing, ...project.otherSetups!]
    const ids = all.map((s) => s.id).filter(Boolean)
    if (new Set(ids).size !== ids.length) throw invalid
    for (const s of all) {
      const seen = new Set<string>()
      for (let p = s.parent; p;) {
        const source = all.find((a) => a.id === p!.id)
        if (!source || seen.has(p.id)) throw invalid
        seen.add(p.id)
        p = source.parent
      }
    }
  }
  // Sparse feature records can expand when defaults are restored. Refuse
  // projects that the next save could not reopen. The picker counts UTF-8 bytes.
  if (
    (project.manufacturing ||
      components?.length ||
      configurations.length ||
      assemblyConfigs.length ||
      sheets.length ||
      features.some((f) => f.operand || f.opening_faces || f.corner_radii || f.facets)) &&
    new TextEncoder().encode(JSON.stringify(project)).length > 1_000_000
  )
    throw invalid
  return project
}
// Each saved coordinate is sparse. Keep explicit zero drag and never
// retain mutable references to another tab's joint settings.
function readDynamics(row: Pick<Instance, 'dynamics' | 'mate' | 'parent'>, invalid: Error): JointDynamics[] {
  const data = row.dynamics
  if (!Array.isArray(data) || data.length > 3 || !row.parent || ![1, 2, 3, 4, 5, 6].includes(row.mate ?? 0))
    throw invalid
  const seen = new Set<number>()
  return data.map((entry) => {
    if (
      !entry ||
      !Object.hasOwn(entry, 'axis') ||
      seen.has(entry.axis) ||
      !(entry.axis === 0
        ? row.mate !== 2
        : entry.axis === 1
          ? row.mate !== 1 && row.mate !== 4
          : entry.axis === 2 && row.mate === 5) ||
      Object.keys(entry).length < 2
    )
      throw invalid
    seen.add(entry.axis)
    for (const [field, value] of Object.entries(entry)) {
      if (field === 'axis') continue
      if (
        !['effort', 'velocity', 'damping', 'friction'].includes(field) ||
        !Number.isFinite(value) ||
        value > 1e9 ||
        (field === 'effort' || field === 'velocity' ? value <= 0 : value < 0)
      )
        throw invalid
    }
    return { ...entry }
  })
}

function readInstances(instances: unknown, componentCount: number, invalid: Error): Instance[] {
  if (
    !Array.isArray(instances) ||
    instances.length > 32 ||
    instances.some(
      (row, index) =>
        !row ||
        (row.appearance !== undefined && !finishes.includes(row.appearance)) ||
        (row.component !== undefined &&
          (!Number.isSafeInteger(row.component) || row.component < 0 || row.component > componentCount)) ||
        (row.parent !== undefined &&
          (!Number.isInteger(row.parent) ||
            row.parent < 0 ||
            row.parent > index ||
            (row.parent > 0 && row.fixed))) ||
        (row.mate !== undefined &&
          (![0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].includes(row.mate) ||
            (row.mate && !row.parent))) ||
        (jointFields.some((key) => Object.hasOwn(row, key)) && ![1, 2, 3, 4, 5, 6].includes(row.mate)) ||
        (row.mate === 15 && mateFields.some((key) => key !== 'mate' && Object.hasOwn(row, key))) ||
        (row.mate === 10 || row.mate === 12
          ? linkageFields.some((key) => !Object.hasOwn(row, key)) ||
            ![1, 2].includes(row.branch) ||
            instances[index + 1]?.mate !== row.mate + 1
          : linkageFields.some((key) => Object.hasOwn(row, key))) ||
        (row.mate === 10
          ? fourBarFields.some((key) => !Object.hasOwn(row, key))
          : fourBarFields.some((key) => Object.hasOwn(row, key))) ||
        (row.mate === 14
          ? camFields.some((key) => !Object.hasOwn(row, key)) ||
            ![1, 7].includes(instances[row.parent - 1]?.mate)
          : camFields.some((key) => Object.hasOwn(row, key)) || Object.hasOwn(row, 'roller_radius')) ||
        (row.mate !== 12 && row.mate !== 14 && sliderFields.some((key) => Object.hasOwn(row, key))) ||
        ((row.mate === 11 || row.mate === 13) &&
          (row.parent !== index || instances[index - 1]?.mate !== row.mate - 1)) ||
        (row.mate === 9
          ? ![1, 2, 3].includes(row.mirror_axis) ||
            (row.mirror_heading !== undefined && ![0, 1].includes(row.mirror_heading))
          : row.mirror_axis !== undefined ||
            row.mirror_heading !== undefined ||
            row.mirror_offset !== undefined) ||
        ((row.link_source !== undefined || row.link_target !== undefined) &&
          (!row.driver ||
            ![1, 2, 3, 4, 5, 6].includes(row.mate) ||
            ![1, 2, 3].includes(row.link_source) ||
            ![1, 2, 3].includes(row.link_target) ||
            !row.ratio)) ||
        (row.driver !== undefined &&
          (!Number.isInteger(row.driver) || row.driver < 1 || row.driver > index)) ||
        placementFields.some(
          (k) => k in Object(row) && (!Number.isFinite(row[k]) || Math.abs(row[k]) > 10000),
        ) ||
        ['fixed', 'suppressed'].some((k) => k in Object(row) && typeof row[k] !== 'boolean') ||
        !['x', 'y', 'z', 'angle'].every((k) => Number.isFinite(row[k]) && Math.abs(row[k]) <= 10000),
    )
  )
    throw invalid
  return instances.map(({ x, y, z, angle, fixed, parent, suppressed, component, ...motion }: Instance) => ({
    x,
    y,
    z,
    angle,
    ...(component === undefined ? {} : { component }),
    ...(fixed ? { fixed } : {}),
    ...(parent ? { parent } : {}),
    ...(suppressed ? { suppressed } : {}),
    ...(motion.appearance === undefined ? {} : { appearance: motion.appearance }),
    ...(motion.dynamics === undefined ? {} : { dynamics: readDynamics({ parent, ...motion }, invalid) }),
    ...Object.fromEntries(placementFields.filter((k) => Object.hasOwn(motion, k)).map((k) => [k, motion[k]])),
  }))
}

function readAssemblyConfigurations(
  raw: unknown,
  count: number,
  componentCount: number,
  invalid: Error,
): AssemblyConfiguration[] {
  if (!Array.isArray(raw) || raw.length > 32) throw invalid
  const names = new Set<string>()
  const keys = new Set([
    'x',
    'y',
    'z',
    'angle',
    'fixed',
    'parent',
    'suppressed',
    'component',
    'dynamics',
    'appearance',
    ...placementFields,
  ])
  return raw.map((config) => {
    if (
      !config ||
      Object.keys(config).some((k) => !['name', 'material', 'materials', 'instances'].includes(k)) ||
      !validName(config.name) ||
      config.name.trim() !== config.name ||
      names.has(config.name.toLowerCase()) ||
      !finishes.includes(config.material) ||
      !Array.isArray(config.materials) ||
      config.materials.length > componentCount ||
      config.materials.some((m: Project['material']) => !finishes.includes(m))
    )
      throw invalid
    names.add(config.name.toLowerCase())
    const instances = readInstances(config.instances, config.materials.length, invalid)
    if (
      !instances.length ||
      instances.length > count ||
      config.instances.some((row: Instance) => Object.keys(row).some((key) => !keys.has(key)))
    )
      throw invalid
    return { ...config, instances }
  })
}

// Every saved set addresses the prefix of instances that existed at capture.
// Check all links before splicing so no saved mate can move to a new anchor.
export function removeInstance(doc: Project, index: number) {
  const saved = doc.assembly_configurations ?? []
  const linked = (row: Instance) => row.parent === index + 1 || row.driver === index + 1
  if (!doc.instances[index]) throw new Error('Choose an instance to remove.')
  if ([10, 11].includes(doc.instances[index].mate ?? 0))
    throw new Error('Dissolve the four-bar linkage before removing either link.')
  if ([12, 13].includes(doc.instances[index].mate ?? 0))
    throw new Error('Dissolve the slider-crank linkage before removing either link.')
  if (doc.instances.some(linked)) throw new Error('Detach dependent mates before removing this instance.')
  for (const config of saved) {
    if (config.instances.some(linked) || [11, 13].includes(config.instances[index]?.mate ?? 0))
      throw new Error(
        'Update or delete the assembly configuration “' +
          config.name +
          '” before removing its mate reference.',
      )
  }
  for (const rows of [doc.instances, ...saved.map((c) => c.instances)]) {
    rows.splice(index, 1)
    for (const row of rows) {
      if (row.parent && row.parent > index + 1) row.parent--
      if (row.driver && row.driver > index + 1) row.driver--
    }
  }
  if (saved.length) {
    doc.assembly_configurations = saved.filter((c) => c.instances.length)
    if (!doc.assembly_configurations.length) delete doc.assembly_configurations
  }
}

function validName(s: unknown) {
  return typeof s === 'string' && s.trim().length && s.length <= 64
}

export function removeFeature(doc: Project, i: number) {
  const f = doc.features[i]
  if (f.body_id && doc.features.some((row) => row.target_body === f.body_id))
    throw new Error('Change or remove the features targeting this body first.')
  if (doc.drawing_sheets?.some(({ annotation }) => annotation?.from === i + 1 || annotation?.to === i + 1))
    throw new Error('Edit the dependent drawing sheet before removing this feature.')
  if (
    doc.features.some(
      (row) =>
        [44, 46].includes(row.shell_kind) &&
        (row.reference === i + 1 || row.opening_faces?.some(({ reference }) => reference === i + 1)),
    )
  )
    throw new Error('Remove dependent face splits or drafts first.')
  if (
    doc.features.some(
      (row) => row.datum === 63 && row.opening_faces?.some(({ reference }) => reference === i + 1),
    )
  )
    throw new Error('Remove dependent midsurfaces first.')
  if (doc.features.some((row) => row.opening_faces?.some(({ reference }) => reference === i + 1)))
    throw new Error('Remove dependent shells first.')
  if (doc.features.some((row) => row.pattern_guide === i + 1))
    throw new Error('Remove dependent path patterns first.')
  if (
    doc.features.some(
      (row) =>
        row.reference_b === i + 1 || row.reference_c === i + 1 || (row.transform && row.reference === i + 1),
    )
  )
    throw new Error('Remove dependent construction features first.')
  if (doc.features.some((row) => row.shell_kind === 45 && row.reference === i + 1))
    throw new Error('Remove dependent pipes first.')
  if (
    doc.features.some(
      (row) =>
        [36, 37].includes(row.shell_kind) && (row.reference === i + 1 || row.profiles?.includes(i + 1)),
    )
  )
    throw new Error('Remove dependent structural members first.')
  if (doc.features.some((row) => openSketch(row.datum) && row.profiles?.includes(i + 1)))
    throw new Error('Remove dependent open sketches first.')
  if (doc.features.some((row) => (row.datum >= 27 || row.shell_kind === 16) && row.profiles?.includes(i + 1)))
    throw new Error('Remove dependent surfaces first.')
  if (doc.features.some((row) => row.shell_kind === 47 && row.profiles?.includes(i + 1)))
    throw new Error('Remove dependent webs first.')
  if (doc.features.some((row) => row.shell_kind === 26 && row.profiles?.includes(i + 1)))
    throw new Error('Remove dependent lofts first.')
  if (doc.features.some((row) => row.profiles?.includes(i + 1)))
    throw new Error('Remove dependent relief features first.')
  if (doc.features.some((row) => [33, 34, 35, 41].includes(row.shell_kind) && row.reference === i + 1))
    throw new Error('Remove dependent sheet conversion, flange or bend features first.')
  if (doc.features.some((row) => row.shell_kind === 32 && row.reference === i + 1))
    throw new Error('Remove the dependent refold first.')
  if (doc.features.some((row) => row.shell_kind === 31 && row.reference === i + 1))
    throw new Error('Remove the dependent unfold first.')
  if (doc.features.some((row) => row.shell_kind === 49 && row.reference === i + 1))
    throw new Error('Remove dependent sheet tabs first.')
  if (doc.features.some((row) => row.shell_kind === 48 && row.reference === i + 1))
    throw new Error('Remove dependent sheet beads first.')
  if (doc.features.some((row) => row.shell_kind === 30 && row.reference === i + 1))
    throw new Error('Remove dependent sheet perforations first.')
  if (doc.features.some((row) => row.shell_kind === 23 && row.reference === i + 1))
    throw new Error('Remove dependent body trims first.')
  if (doc.features.some((row) => row.shell_kind === 15 && row.reference === i + 1))
    throw new Error('Remove dependent thickened surfaces first.')
  if (
    doc.features.some((row) => [11, 12, 14, 39, 40, 43].includes(row.shell_kind) && row.reference === i + 1)
  )
    throw new Error('Remove dependent face edits first.')
  if (doc.features.some((row) => row.shell_kind === 13 && row.reference === i + 1))
    throw new Error('Remove dependent text first.')
  if (doc.features.some((row) => row.shell_kind === 27 && row.reference === i + 1))
    throw new Error('Remove dependent molded features first.')
  if (doc.features.some((row) => row.shell_kind === 38 && row.reference === i + 1))
    throw new Error('Remove dependent cell grids first.')
  if (doc.features.some((row) => row.shell_kind === 25 && row.reference === i + 1))
    throw new Error('Remove dependent face holes first.')
  if (doc.features.some((row) => row.shell_kind === 9 && row.reference === i + 1))
    throw new Error('Remove dependent ribs first.')
  if (doc.features.some((row) => (row.datum || row.sketch) && row.reference === i + 1))
    throw new Error('Remove dependent planes and sketches first.')
  if (doc.features.some((item) => finishRefs(item).some((ref) => ref.reference === i + 1)))
    throw new Error('Remove dependent fillets, chamfers and edge offsets first.')
  if (doc.features.some((item) => item.profile === i + 1))
    throw new Error('Remove dependent extrusions first.')
  doc.features.splice(i, 1)
  for (const { annotation } of doc.drawing_sheets ?? []) {
    if (!annotation) continue
    if (annotation.from > i + 1) annotation.from--
    if (annotation.to > i + 1) annotation.to--
  }
  if (doc.configurations) {
    for (const config of doc.configurations) {
      config.overrides = config.overrides.filter((row) => row.feature !== i + 1)
      for (const row of config.overrides) if (row.feature > i + 1) row.feature--
    }
    doc.configurations = doc.configurations.filter((config) => config.overrides.length)
    if (!doc.configurations.length) delete doc.configurations
  }
  for (const item of doc.features) {
    for (const ref of item.opening_faces ?? []) if (ref.reference > i + 1) ref.reference--
    for (const ref of item.extra_edges ?? []) if (ref.reference > i + 1) ref.reference--
    if (item.pattern_guide > i + 1) item.pattern_guide--
    if (item.reference_b > i + 1) item.reference_b--
    if (item.reference_c > i + 1) item.reference_c--
    if (item.profile > i + 1) item.profile--
    if (item.profiles) item.profiles = item.profiles.map((id) => (id > i + 1 ? id - 1 : id))
    if (item.reference === i + 1) item.reference = f.reference
    else if (item.reference > i + 1) item.reference--
  }
}

// Remap every one-based link to follow its source through a swap. The kernel
// rejects a move that puts a dependent operation before one of its parents.
export function swapFeatures(
  arr: Feature[],
  i: number,
  j: number,
  configurations?: PartConfiguration[],
  sheets?: DrawingSheet[],
) {
  ;[arr[i], arr[j]] = [arr[j], arr[i]]
  const remap = (index: number) => (index === i + 1 ? j + 1 : index === j + 1 ? i + 1 : index)
  remapMetadata(remap, configurations, sheets)
  for (const item of arr) {
    item.reference = remap(item.reference)
    item.profile = remap(item.profile)
    if (item.profiles) item.profiles = item.profiles.map(remap)
    item.pattern_guide = remap(item.pattern_guide)
    item.reference_b = remap(item.reference_b)
    item.reference_c = remap(item.reference_c)
    for (const ref of item.opening_faces ?? []) ref.reference = remap(ref.reference)
    for (const ref of item.extra_edges ?? []) ref.reference = remap(ref.reference)
  }
}

// Keep external v1 row identifiers attached to their original features.
export function remapMetadata(
  remap: (id: number) => number,
  configurations?: PartConfiguration[],
  sheets?: DrawingSheet[],
) {
  for (const { annotation } of sheets ?? []) {
    if (!annotation) continue
    annotation.from = remap(annotation.from)
    annotation.to = remap(annotation.to)
  }
  for (const config of configurations ?? [])
    for (const row of config.overrides) row.feature = remap(row.feature)
}

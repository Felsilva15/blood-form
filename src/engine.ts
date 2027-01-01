import {
  stlInputLimit,
  objInputLimit,
  igesInputLimit,
  mfInputLimit,
  remapMetadata,
  linkedSheet,
  mateFields,
  openSketch,
  type AsBuiltOptions,
  type ComponentPart,
  type DrawingAnnotation,
  type DrawingDetail,
  type DrawingHoleTable,
  type DrawingView,
  type DrawingSheet,
  type Feature,
  type JointDynamics,
  type Instance,
  type Project,
  type SetupRevision,
} from './project.ts'

// STEP transport can exceed the native project size. The kernel checks
// whether the exchange actually qualifies for its larger record budget.
export const stepAssemblyLimit = 6_000_000
export const stepInputLimit = 7_000_000

// Profile paths can contain up to 768 points. Each point returns XYZ.
const outlineCapacity = (f: Feature) => Math.max(512, 3 * Math.min(768, f.path.length))

export type PlotOptions = {
  sheets: DrawingSheet[]
  layout?: string
  normal?: Vector
  roll?: number
}
export type SeamFinish = { kind: 'fillet' | 'chamfer'; distance: number; opposite?: number }
type Vector = { x: number; y: number; z: number }
export type OccurrenceReport = {
  grams: number
  volume: number
  area: number
  shells: number
  center: number[]
  bounds: number[]
  basis: 'Analytic' | 'Mixed' | 'Faceted'
}
export type CopyReport = {
  active: number
  incomplete: boolean
  groups: {
    count: number
    selection: number[]
    sources: { slot: number; name: string; material: string; owners: number[] }[]
  }[]
}
export type InertiaReport = {
  grams: number
  center: number[]
  tensor: number[]
  axes: { moment: number; radius: number; direction: number[]; unique: boolean }[]
}
type AccessHit = { owner: number; blocker: number; point: Vector; gap: number }
export type CamStock = { depth: number; width?: number; length?: number; radius?: number }
export type CamBand = { z: number; length: number; outer: number; inner: number }
export type CamGrid = { columns: number; rows: number; heights: number[] }
export type CamTool = {
  nose_radius?: number
  ball?: boolean
  id?: number
  diameter: number
  flute?: number
  feed: number
  plunge: number
  stickout?: number
  holder_diameter?: number
  holder_length?: number
}
export type CamCatalog = {
  stock: CamStock
  targets: {
    target: string
    kind: string
    count: number
    error: string
    diameter: number
    depth: number
    through: boolean
    seat: string
  }[]
}
export type CamOperation = Partial<CamGrid> & {
  source_id?: string
  chain?: { start: number; reverse: boolean }
  id?: number
  tool_id?: number
  suppressed?: boolean
  target?: string
  engagement?: number
  section_limit?: number
  profile?: { x: number; length: number }[]
  scallop?: number
  transition?: number
  allowance?: number
  lead?: number
  islands?: { x: number; y: number }[][]
  cutting?: { material?: string; feed?: number; plunge?: number }
  kind: string
  x?: number
  y?: number
  z?: number
  width?: number
  length?: number
  depth?: number
  step_down?: number
  step_over?: number
  points?: { x: number; y: number }[]
}
export type CamFixture = {
  x: number
  y: number
  z: number
  width: number
  length: number
  height: number
  id?: number
  shape?: 'box' | 'cylinder'
  role?: 'clamp' | 'locator' | 'support'
}
export type CamPoint = { x: number; y: number; z: number }
export type CamIncident = CamPoint & { at: number; op: number; pair: string; fixture: number }
export type CamLayout = {
  origin: CamPoint
  u: CamPoint
  v: CamPoint
  n: CamPoint
  keys: string[]
  contours: { row: number; points: CamPoint[] }[]
  aligned: boolean
}
export type CamJob = {
  placement?: CamPoint & { side: string }
  chuck?: {
    front: number
    grip: number
    grip_radius: number
    jaw_radius: number
    body_radius: number
    body_length: number
    advance?: number
  }
  review?: boolean
  near?: number
  material?: string
  machine: 'mill' | 'lathe' | 'laser' | 'plasma'
  stock: CamStock
  version?: number
  origin?: { x: number; y: number; z: number }
  tool: CamTool
  tools?: CamTool[]
  clearance: number
  operations: CamOperation[]
  resolution?: number
  fixtures?: CamFixture[]
  bands?: CamBand[]
  flip?: boolean
  travel?: { x: number; y: number; z: number; width: number; length: number; height: number }
}
export type CamCheckpoint = { op: number; at: number; removed: number; key: string; heights: number[] }
export type CamFrame = { at: number; op: number; tool: CamTool; heights: number[]; bands: CamBand[] }
export type CamCutMeasure = {
  entries: number
  reentries: number
  cut_mm: number
  peak_degrees: number
  mean_degrees: number
  above_target_mm: number
  recut_mm2: number
  removed_mm3: number
}
export type CamPlan = CamGrid & {
  setup?: {
    job: CamJob
    revision: string
    frame: string
    units: string
    interpolation: string
    checks: string
    time_basis: string
    limits: string
    algorithm: string
  }
  checkpoints: CamCheckpoint[]
  changes: { at: number; cells: number[]; z: number; depths?: number[] }[]
  engagement?: {
    measured: CamCutMeasure
    fixed: CamCutMeasure
    op: number
    passes: number
    entries: number
    skipped_mm: number
    cut_mm: number
    peak_degrees: number
    limited: boolean
  }[]
  surface?: {
    pitch: number
    cusp: number
    hybrid?: { steep: number; shallow: number; minimum_pitch: number }
    bounds?: {
      area: number
      scallop: number
      columns: number
      rows: number
      refined: boolean
      crest_min: number
      crest_max: number
      volume_min: number
      volume_max: number
      missed_min: number
      missed_max: number
      above_min: number
      above_max: number
      x: number
      y: number
      width: number
      length: number
      tiles: string
    }
  }
  turning_grip?: {
    start_front: number
    front: number
    back: number
    bar_tail: number
    checked_cuts: number
  }
  turning_bound: number
  turning_changes: { at: number; bands: CamBand[] }[]
  fixture_outlines?: { number: number; points: { x: number; y: number }[] }[]
  clearance_fixture?: {
    number: number
    id: number
    role: NonNullable<CamFixture['role']>
    shape: NonNullable<CamFixture['shape']>
    component: string
  }
  clearance_min: number
  clearance_pair: string
  clearance_move: number
  uncertainty: number
  warnings: string[]
  comparison: string
  residuals: number[]
  overcut_mm3: number
  max_overcut: number
  unknown_cells: number
  tooling: { op: number; at: number; end_at: number; operation_id: number; tool_id: number }[]
  path: {
    moves: {
      op: number
      kind: 'start' | 'rapid' | 'cut' | 'plunge'
      x: number
      y: number
      z: number
      feed: number
    }[]
  }
  bands: CamBand[]
  removed: number
  remaining: number
  removed_min: number
  removed_max: number
  rapid_mm: number
  cut_mm: number
  feed_minutes: number
  rest_mm3: number
  max_rest: number
  preview: string
}

export type AccessReport = {
  direction: Vector
  footprint: number
  total: number
  clear: number
  blocked: number
  side: number
  side_blocked: number
  back: number
  shadow?: AccessHit | null
  wall?: AccessHit | null
}
type DraftBand = { area: number; percent: number; facets: number; minimum: number; maximum: number }
export type DraftReport = {
  direction: Vector
  tolerance: number
  total: number
  positive: DraftBand
  neutral: DraftBand
  negative: DraftBand
}
type LimitEdge = {
  stop: number
  clear: number
  blocked: number
  reason: 0 | 1 | 2
  first: number
  second: number
}
export type ReachResult = {
  position: Vector
  distance: number
  changes: { index: number; key: 'spin' | 'travel' | 'cross_travel'; before: number; value: number }[]
}
export type DynamicsOptions = {
  settings?: Omit<JointDynamics, 'axis'>
  study?: boolean
  duration?: number
  samples?: number
  force?: number
  speed?: number
  gravity?: boolean
}
export type DynamicsReport = {
  dynamics: JointDynamics[]
  axis: number
  mass: number
  effective: number
  applied: number
  peak: number
  rows: { time: number; position: number; speed: number; gravity: number; energy: number; stop: number }[]
  csv: string
}
export type JointLimits = {
  axis: number
  current: number
  checks: number
  lower: LimitEdge
  upper: LimitEdge
  low_key: 'spin_min' | 'travel_min' | 'cross_min'
  high_key: 'spin_max' | 'travel_max' | 'cross_max'
  applicable: boolean
}
export type JointSweep = {
  axis: number
  first_hit: number
  affected: number
  rows: { position: number; pairs: number; first: number; second: number; volume: number }[]
  between: { position: number; pairs: number; first: number; second: number; volume: number }[]
  csv: string
}
export type SectionPlane = { reference: number } | { axis: number; percent: number; normal?: Vector }
export type WeldReport = {
  cope?: number
  section: string
  width: number
  height: number
  thickness: number
  roll: number
  material: string
  area: number
  length: number
  stock: number
  mass: number
  rows: {
    length: number
    stock: number
    start_angle: number
    end_angle: number
    volume: number
    mass: number
  }[]
  csv: string
}
export type SheetStock = {
  tab_count?: number
  bead_count?: number
  recognized: boolean
  converted: boolean
  refolded: boolean
  opening_count: number
  opening_area: number
  web_width: number
  blank_width: number
  blank_length: number
  thickness: number
  inside_radius: number
  outside_radius: number
  neutral_radius: number
  k_factor: number
  straight_length: number
  allowance: number
  folded_length: number
  blank_area: number
  blank_surface_area: number
  blank_volume: number
  folded_area: number
  folded_volume: number
  bends: {
    side: 'Left' | 'Right' | 'Left hem' | 'Right hem'
    angle: number
    flange: number
    inside_arc: number
    outside_arc: number
    allowance: number
    flat_start: number
    flat_center: number
    run_length?: number
    flat_end: number
    mid_x: number
    mid_y: number
    mid_z: number
  }[]
}
export type SectionCurves = {
  origin: Vector
  normal: Vector
  u: Vector
  v: Vector
  area: number
  perimeter: number
  centroid: { x: number; y: number }
  world_centroid: Vector
  moments: {
    uu: number
    vv: number
    uv: number
    polar: number
    principal_min: number
    principal_max: number
    angle_deg: number
  }
  loops: { points: { x: number; y: number }[]; signed_area: number; perimeter: number }[]
}
export type ModelEdge = { owner: number; code: number; segments: number[] }
export type FaceRef = { owner: number; code: number }

// Decode support_key from kernel/cad/features/face_support.blood for display. A curved
// region can have a triangle key without appearing in the planar frame table.
export function splitRegions(part: Part, features: Feature[]) {
  const regions = new Set<number>()
  if (part.assembly || !features.some((f) => f.shell_kind === 44 || f.shell_kind === 51)) return regions
  for (const key of part.mesh.faceKeys) {
    const owner = Math.floor((key - 129) / 64000)
    const kind = features[owner]?.shell_kind
    if (kind === 44 || kind === 51) regions.add(key)
  }
  return regions
}
export type EdgeComparison = {
  samples: number
  gap: number
  gap_at: number
  angle: number
  angle_at: number
  bend: number
  bend_at: number
}
export type CurvatureReport = {
  surface: boolean
  signed: boolean
  u: number
  v: number
  point: Vector
  axis: Vector
  k1: number
  k2: number
  radius1: number | null
  radius2: number | null
  direction1: Vector | null
  direction2: Vector | null
  mean: number
  gaussian: number
}
type AutoConstraintResult = {
  path: Feature['path']
  additions: NonNullable<Feature['constraints']>
  report: SketchReport
  max_shift: number
  limited: boolean
}
export type SketchReport = {
  degrees: number
  rigid: number
  internal: number
  rank: number
  equations: number
  redundant: number[]
  partial: number[]
}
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
  weighed?: { mass: number; center: [number, number, number]; density: number; mixed: boolean }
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
  cad_urdf(p: number, n: number, out: number, size: number): number
  cad_drawing_plot(p: number, n: number, format: number, out: number, size: number): number
  cad_plot_png(width: number, height: number, p: number, n: number, out: number, size: number): number
  cad_drawing_dxf(p: number, n: number, out: number, size: number): number
  cad_arrange_drawing(p: number, n: number, out: number, size: number): number
  cad_section_curves(p: number, n: number, kind: number, out: number, size: number): number
  cad_section(p: number, n: number, axis: number, percent: number): number
  cad_assembly(p: number, n: number): number
  cad_exploded(p: number, n: number, axis: number, separation: number): number
  cad_motion_link(
    p: number,
    n: number,
    index: number,
    driver: number,
    source: number,
    target: number,
    out: number,
    size: number,
  ): number
  cad_placements(p: number, n: number, out: number, size: number): number
  cad_solid_points(p: number, n: number, out: number, size: number): number
  cad_clearance(p: number, n: number, first: number, second: number, out: number, size: number): number
  cad_accessibility(p: number, n: number, out: number, size: number): number
  cad_cam_plan(p: number, n: number, out: number, size: number): number
  cad_cam_strategy: Kernel['cad_cam_plan']
  cad_cam_guide: Kernel['cad_cam_plan']
  cad_cam_channels: Kernel['cad_cam_plan']
  cad_cam_nest: Kernel['cad_cam_plan']
  cad_cam_wire: Kernel['cad_cam_plan']
  cad_cam_probe: Kernel['cad_cam_plan']
  cad_cam_mesh: Kernel['cad_cam_plan']
  cad_cam_process: Kernel['cad_cam_plan']
  cad_cam_chain: Kernel['cad_cam_plan']
  cad_cam_workcell: Kernel['cad_cam_plan']
  cad_cam_pilot: Kernel['cad_cam_plan']
  cad_cam_batch: Kernel['cad_cam_plan']
  cad_cam_replay: Kernel['cad_cam_plan']
  cad_cam_frame: Kernel['cad_cam_plan']
  cad_cam_layout: Kernel['cad_cam_plan']
  cad_cam_targets: Kernel['cad_cam_plan']
  cad_cam_setup: Kernel['cad_cam_plan']
  cad_cam_revision: Kernel['cad_cam_plan']
  cad_cam_model: Kernel['cad_cam_plan']
  cad_cam_part: Kernel['cad_cam_plan']
  cad_draft_analysis(p: number, n: number, out: number, size: number): number
  cad_as_built(p: number, n: number, out: number, size: number): number
  cad_rigid_group(p: number, n: number, out: number, size: number): number
  cad_reach_point(p: number, n: number, out: number, size: number): number
  cad_joint_dynamics(p: number, n: number, out: number, size: number): number
  cad_joint_limits(p: number, n: number, out: number, size: number): number
  cad_joint_sweep(p: number, n: number, out: number, size: number): number
  cad_identical_copies(p: number, n: number, out: number, size: number): number
  cad_interference(p: number, n: number, out: number, size: number): number
  cad_occurrence_report(p: number, n: number, index: number, out: number, size: number): number
  cad_inertia(p: number, n: number, assembly: number, out: number, size: number): number
  cad_compare_parts(p: number, n: number, out: number, size: number): number
  cad_interference_volume(p: number, n: number, out: number, size: number): number
  cad_rebase(
    p: number,
    n: number,
    index: number,
    parent: number,
    out: number,
    size: number,
    kind: number,
    driver: number,
  ): number
  cad_mass(volume: number, density: number): number
  cad_units(v: number, toMM: number): number
  cad_constraint_seed(p: number, n: number, out: number, size: number): number
  cad_plate_joints(p: number, n: number, out: number, size: number): number
  cad_instance_pattern(p: number, n: number, out: number, size: number): number
  cad_dimensions(p: number, n: number, out: number, size: number): number
  cad_sheet_continuity(
    p: number,
    n: number,
    first: number,
    side: number,
    second: number,
    target: number,
    flip: number,
    out: number,
    size: number,
  ): number
  cad_feature_curvature(
    p: number,
    n: number,
    row: number,
    u: number,
    v: number,
    out: number,
    size: number,
  ): number
  cad_curve_paths(p: number, n: number, row: number, out: number, size: number): number
  cad_resolve_sketches(p: number, n: number, out: number, size: number): number
  cad_analyze_sketch_link(p: number, n: number, index: number, out: number, size: number): number
  cad_analyze_spline(p: number, n: number, index: number, out: number, size: number): number
  cad_analyze_arc(p: number, n: number, index: number, out: number, size: number): number
  cad_airfoil(p: number, n: number, out: number, size: number): number
  cad_body_export: Kernel['cad_analytic_step']
  cad_body_report(p: number, n: number, out: number, size: number): number
  cad_timeline(p: number, n: number, out: number, size: number): number
  cad_auto_constrain(p: number, n: number, out: number, size: number): number
  cad_analyze_sketch(p: number, n: number, out: number, size: number): number
  cad_solve_sketch(p: number, n: number, out: number, size: number): number
  cad_turn_axis(p: number, n: number): number
  cad_outline(p: number, n: number, z: number, out: number, len: number): number
  cad_outlines(p: number, n: number, z: number, out: number, len: number): number
  cad_draw(kind: number, p: number, n: number, out: number, len: number): number
  cad_import_svg(p: number, len: number, out: number, size: number): number
  cad_import_dxf(p: number, len: number, out: number, size: number): number
  cad_import_step_assembly(p: number, len: number, out: number, size: number): number
  cad_assembly_3mf(p: number, n: number, out: number, size: number): number
  cad_assembly_step(p: number, n: number, stamp: number, len: number, out: number, size: number): number
  cad_import_stl(p: number, len: number, out: number, size: number): number
  cad_import_step(p: number, len: number, out: number, size: number): number
  cad_developed_dxf(p: number, len: number, out: number, size: number): number
  cad_recognize_sheet(p: number, len: number, out: number, size: number): number
  cad_weldment(
    p: number,
    n: number,
    index: number,
    piece: number,
    stamp: number,
    len: number,
    out: number,
    size: number,
  ): number
  cad_sheet_stock(p: number, len: number, index: number, out: number, size: number): number
  cad_bend_csv(p: number, len: number, index: number, out: number, size: number): number
  cad_pattern_dxf(p: number, len: number, out: number, size: number): number
  cad_svg(p: number, len: number, out: number, size: number): number
  cad_pattern_svg(p: number, len: number, out: number, size: number): number
  cad_dxf(p: number, len: number, out: number, size: number): number
  cad_iges(
    v: number,
    nv: number,
    t: number,
    nt: number,
    date: number,
    len: number,
    out: number,
    size: number,
  ): number
  cad_import_iges: Kernel['cad_import_step']
  cad_obj: Kernel['cad_stl']
  cad_glb: Kernel['cad_stl']
  cad_3mf: Kernel['cad_stl']
  cad_import_obj: Kernel['cad_import_step']
  cad_import_glb: Kernel['cad_import_step']
  cad_import_3mf: Kernel['cad_import_step']
  cad_stl(v: number, nv: number, t: number, nt: number, out: number, size: number): number
  cad_prism_step(p: number, n: number, stamp: number, len: number, out: number, size: number): number
  cad_sewn_step(p: number, n: number, stamp: number, len: number, out: number, size: number): number
  cad_fillet_prism_step(p: number, n: number, stamp: number, len: number, out: number, size: number): number
  cad_combine_step(p: number, n: number, stamp: number, len: number, out: number, size: number): number
  cad_patch_wires(p: number, n: number, out: number, size: number): number
  cad_planar_sheets(p: number, n: number, out: number, size: number): number
  cad_planar_step(
    p: number,
    n: number,
    index: number,
    stamp: number,
    len: number,
    out: number,
    size: number,
  ): number
  cad_sheet_iges: Kernel['cad_planar_step']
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
  cad_finish_grip(
    v: number,
    nv: number,
    t: number,
    nt: number,
    owners: number,
    count: number,
    owner: number,
    out: number,
    size: number,
  ): number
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
  'Limit reached. Check mesh size, 128 features, 512 generated instances or 32 assembly instances.',
  'Invalid parameters. Use integers for counts.',
  'Mesh construction failed.',
  'This operation requires a solid. Check the source part and any suppressed features.',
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
  'Check the shell, offset or sheet metal settings and the source solid.',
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
  'Check the mate type, motion limits and screw lead (at least 0.01 mm per turn). Four-bar and slider-crank links need a fixed base and a reachable, non-tangent joint. Cam followers need distinct tangent flanks and a guide crossing the base plus roller radius.',
]

errors[68] =
  'Choose a flat face and keep the entire opening and seat on solid material. Check the diameter, depth and angle.'
errors[69] = 'Use a nonzero direction or distinct reference points. Three points must form a triangle.'

errors[70] =
  'Choose compatible references that define a unique construction. Check the direction and spacing.'

errors[71] = 'Bounding stock requires a solid and clearance between 0 and 10,000 mm.'

errors[72] =
  'Choose an earlier compatible driver and a nonzero ratio. Gear and rack mates need an earlier revolute or gear on the same parent.'

errors[73] = 'Choose an earlier polyline sketch and a valid mirror edge.'
errors[74] = 'The sketch offset collapses or crosses an edge. Use a smaller nonzero distance.'

errors[75] = 'Select two different unsuppressed instances of a solid to measure clearance.'

errors[76] = 'Invalid parameter expression. Check earlier names, functions, units and arithmetic.'
errors[77] = 'Unsupported or repeated dimension. Use one parameter assignment per editable field.'

errors[82] =
  'Check the pattern source, counts, independent steps and sweep. Keep origins 0.01 mm apart and the assembly within 32 instances.'

errors[85] =
  'Choose a mirror plane and an earlier source. Detach the mirror mate before adding independent movement.'

errors[94] = 'Choose an active plane that cuts the solid into closed section contours.'

errors[97] =
  'Choose a straight-sided corner and a positive sketch fillet or dogbone radius. Dogbones need convex corners of 90° or more and clear cutter space. Leave 0.01 mm on both edges, avoid crossings and keep the outline within 96 points.'

errors[91] =
  'Choose a valid corner. Trim by at least 0.01 mm and leave both edges intact. Extensions must meet without crossing the sketch.'

errors[96] = 'Choose an earlier surface and use a signed thickness of 0.01–10,000 mm that changes the solid.'

errors[95] = 'Use a three-axis placement to preserve the full orientation.'

errors[99] = 'Use at least two unsuppressed instances and a separation from 0 to 10,000 mm.'

type BoundDimension = { index: number; key: string; value: number; constraint?: number }
type PlateJointOptions = {
  first: number
  others: number[]
  count?: number
  width?: number
  spacing?: number
  clearance?: number
  side_gap?: number
  end_gap?: number
  fingers?: boolean
  inverted?: boolean
  edge_offset?: number
  overhang?: number
  chamfer?: number
  jitter?: number
  seed?: number
  relief?: number
  bit?: number
  roots?: boolean
  short_side?: boolean
}

type InstancePattern = {
  source: number
  count: number
  rows?: number
  step_x?: number
  step_y?: number
  step_z?: number
  row_x?: number
  row_y?: number
  row_z?: number
  circular?: boolean
  center_x?: number
  center_y?: number
  sweep?: number
  rotate?: boolean
}

errors[79] =
  'Choose an earlier sketch on a parallel support, 2–64 copies, a start from 0 to 100% and a nonzero span within ±100%.'

errors[78] = 'Choose an available plane. An edge-on or collapsed projection cannot form a closed sketch.'

errors[81] =
  'A sketch pattern needs one source and 2–64 copies. Use a plain extrusion without a second pattern.'

errors[80] =
  'Choose a planar face and positive dimensions. Keep the full rib base on that face and clear of other material.'

errors[88] =
  'Use 1–16 letters, numbers, spaces or -./+ and keep the whole text on a planar face with material below it.'
errors[83] =
  'Choose separate closed sketches on one plane. Avoid touching or crossing contours. Select only filled regions. For recesses, leave material beneath every profile.'

errors[84] =
  'Choose a straight sketch edge and a nonzero arc height up to half its length. Avoid crossings and keep the outline within 96 points.'

errors[86] =
  'Select one planar face on a convex solid or vertical prism and a nonzero distance that preserves the neighboring faces.'
errors[87] =
  'Choose a different plane that preserves the selected face and its neighbors on a convex solid or vertical prism.'

errors[98] =
  'Check curve references, tangents and dimensions. Intersect sheets in one segment or fit a wrap on a single cylinder.'

errors[92] =
  'Choose an earlier point or parallel plane between 0.01 and 10,000 mm from the start of the extrusion.'

errors[89] =
  'Choose a straight edge on a closed sketch with 3–49 vertices. Use a nonzero spline offset and avoid crossings.'

errors[90] =
  'Choose a removable planar face, such as a chamfer. Its neighboring planes must enclose a convex solid.'

errors[93] = 'Choose one closed sketch or planar surface. The extension must preserve its outline.'

export async function startEngine(wasm: BufferSource) {
  const exactSources = new WeakMap<
    Pick<Part, 'mesh' | 'assembly'>,
    { data: Uint8Array; writer: Kernel['cad_analytic_step']; history?: boolean }
  >()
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
        ns === 26 || ns === 32
          ? { volume: measures[21], area: measures[22], centroid: [measures[23], measures[24], measures[25]] }
          : null,
      weighed:
        ns === 27 || ns === 32
          ? {
              mass: measures[ns - 6],
              center: [measures[ns - 5], measures[ns - 4], measures[ns - 3]],
              density: measures[ns - 2],
              mixed: !!measures[ns - 1],
            }
          : undefined,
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
      if (n <= 0 || n > size)
        throw new Error('Unable to encode this geometry. Check the profile and dimensions.')
      return new Uint8Array(e.memory.buffer, p, n).slice()
    })
  }
  function importDocument(
    bytes: Uint8Array,
    read: Kernel['cad_import_step'],
    message: string,
    inputLimit = 1_000_000,
  ) {
    const limit = 1_000_000
    if (!bytes.length || bytes.length > inputLimit) throw new Error(message)
    return sendBytes(bytes, (p, n) =>
      buffer(limit, (out) => {
        const size = read(p, n, out, limit)
        if (!size || size > limit) throw new Error(message)
        return new TextDecoder().decode(new Uint8Array(e.memory.buffer, out, size))
      }),
    )
  }
  function drawingDxf(
    features: Feature[],
    scale = 1,
    hidden = true,
    dimensions = false,
    instances?: Instance[],
    components?: ComponentPart[],
    section?: { axis: number; percent: number },
    frame?: { name: string; paper: string; revision?: string },
    annotation?: DrawingAnnotation,
    detail?: DrawingDetail,
    views?: DrawingView[],
    hole_table?: DrawingHoleTable,
  ) {
    if (views?.some((v) => [v.x, v.y, v.scale].some((x) => x !== undefined && !Number.isFinite(x))))
      throw new Error('Enter a valid view position and scale.')
    if (hole_table && [hole_table.x, hole_table.y].some((x) => x !== undefined && !Number.isFinite(x)))
      throw new Error('Enter a valid hole table position.')
    // JSON would encode a non-finite rim as null and silently pick the first one.
    if (annotation?.rim !== undefined && !Number.isFinite(annotation.rim))
      throw new Error('Enter a valid rim number.')
    return json(
      {
        features,
        scale,
        hidden,
        dimensions,
        instances,
        components,
        section,
        frame,
        annotation,
        detail,
        views,
        hole_table,
      },
      (p, n) => drawingOutput((at, size) => e.cad_drawing_dxf(p, n, at, size)),
    )
  }
  function arrangeDrawing(doc: Project, assembly: boolean, sheet: DrawingSheet): DrawingSheet {
    return json(
      {
        features: doc.features,
        instances: assembly ? doc.instances : undefined,
        components: assembly ? doc.components : undefined,
        sheets: [sheet],
      },
      (p, n) => {
        const result = drawingOutput((at, size) => e.cad_arrange_drawing(p, n, at, size))
        return JSON.parse(new TextDecoder().decode(result))
      },
    )
  }
  function drawingPlot(
    doc: Project,
    assembly: boolean,
    options: PlotOptions,
    format: 'pdf' | 'svg' | 'png' | 'print',
  ) {
    const { sheets, normal, roll, layout } = options
    const mode = { pdf: 0, svg: 1, png: 2, print: 3 }[format]
    return json(
      {
        features: doc.features,
        instances: assembly ? doc.instances : undefined,
        components: assembly ? doc.components : undefined,
        sheets,
        normal,
        roll,
        layout,
      },
      (p, n) => drawingOutput((at, size) => e.cad_drawing_plot(p, n, mode, at, size)),
    )
  }
  function plotPng(width: number, height: number, rgba: Uint8Array) {
    return sendBytes(rgba, (p, n) =>
      drawingOutput((at, size) => e.cad_plot_png(width, height, p, n, at, size)),
    )
  }
  function drawingOutput(write: (at: number, size: number) => number) {
    const first = 65536
    return buffer(first, (out) => {
      const count = write(out, first)
      if (count === -90016)
        throw new Error(
          'Cannot place the parts list and balloons. Use a view showing each member, shorter printable names or larger paper.',
        )
      if (count === -90015) throw new Error('Choose a nonzero view normal and a roll between −360° and 360°.')
      if (count === -90014)
        throw new Error(
          'The flat pattern needs a supported sheet metal history. Check the bends and openings.',
        )
      if (count === -90013)
        throw new Error(
          'Hole labels conflict. Enlarge the selected view or move a dimension, detail or section mark to another view.',
        )
      if (count === -90012)
        throw new Error(
          'Choose a part view, datum, order and unit for the hole table. Supply both coordinates or clear both.',
        )
      if (count === -90011)
        throw new Error(
          'Choose a face showing 1 to 24 complete round holes on one plate. Check the hole axes and any changes to the stock.',
        )
      if (count === -90010)
        throw new Error('Drawing views, labels or the table overlap. Move them apart or reduce the scale.')
      if (count === -90009)
        throw new Error(
          'Check view settings. Supply both coordinates or leave both blank. Use a scale from 0.001 to 100 and plain text for notes.',
        )
      if (count === -90006) throw new Error('Check the detail view, position, diameter and magnification.')
      if (count === -90007)
        throw new Error(
          'Detail B contains no drawing edges. Move its center, increase the diameter or show hidden edges.',
        )
      if (count === -90008)
        throw new Error(
          'Detail B would overlap another view. Move its center or reduce the diameter or scale.',
        )
      if (count === -90005)
        throw new Error(
          'Choose a complete visible circle for a diameter, or a visible circle or arc for a radius. Check the rim number and view orientation.',
        )
      if (count === -90004)
        throw new Error(
          'Assembly members overlap at this section. Move the section or adjust the placements.',
        )
      if (count === -90002)
        throw new Error(
          'Choose two distinct positions in this view. Check that each linked point is active and projects within the view.',
        )
      if (count === -90003)
        throw new Error(
          'Use nonnegative tolerances up to 10,000 mm with at most eight decimal places. The lower tolerance cannot exceed the dimension.',
        )
      if (count === -90001)
        throw new Error('The views do not fit on this sheet. Choose a smaller scale or a larger paper size.')
      if (count <= 0) throw new Error(errors[-count % 100] || 'Unable to write drawing views.')
      return count > first ? result(count, write) : new Uint8Array(e.memory.buffer, out, count).slice()
    })
  }
  function weldmentBytes(features: Feature[], index: number, material: string, piece: number) {
    if (
      !Number.isSafeInteger(index) ||
      index < 0 ||
      index >= features.length ||
      !Number.isSafeInteger(piece) ||
      piece < 0 ||
      piece > 64
    )
      throw new Error('Select an active structural member and piece.')
    const stamp = new TextEncoder().encode(new Date().toISOString())
    return json({ features, material }, (p, n) =>
      sendBytes(stamp, (at, len) =>
        result(262144, (out, size) => e.cad_weldment(p, n, index, piece, at, len, out, size)),
      ),
    )
  }
  function sheetBytes(features: Feature[], index: number, read: Kernel['cad_sheet_stock']) {
    if (!Number.isSafeInteger(index) || index < 0 || index >= features.length) throw new Error(errors[43])
    return json(features, (p, n) => {
      const write = (at: number, size: number) => read(p, n, index, at, size)
      const length = write(0, 0)
      if (!length || length > 1_000_000) throw new Error(errors[43])
      return result(length, write)
    })
  }
  function sectionBytes(features: Feature[], plane: SectionPlane, kind: number) {
    return json({ ...plane, features }, (p, n) =>
      buffer(8192, (out) => {
        const write = (at: number, size: number) => e.cad_section_curves(p, n, kind, at, size)
        const count = write(out, 8192)
        if (count < 0) throw new Error(errors[-count % 100])
        return count > 8192 ? result(count, write) : new Uint8Array(e.memory.buffer, out, count).slice()
      }),
    )
  }
  function sketchReport(write: (out: number, size: number) => number): SketchReport {
    // Up to 192 relation indices and five scalar counts.
    const size = 2048
    return buffer(size, (out) => {
      const count = write(out, size)
      if (count < 0) throw new Error(errors[-count])
      if (!count || count > size) throw new Error(errors[35])
      return JSON.parse(new TextDecoder().decode(new Uint8Array(e.memory.buffer, out, count)))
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
  function curveBytes(features: Feature[], row: number) {
    return json(features, (p, n) =>
      buffer(8192, (out) => {
        const write = (at: number, size: number) => e.cad_curve_paths(p, n, row, at, size)
        const count = write(out, 8192)
        if (count < 0) throw new Error(errors[-count % 100])
        return count > 8192 ? result(count, write) : new Uint8Array(e.memory.buffer, out, count).slice()
      }),
    )
  }
  function parameterValues(features: Feature[]): BoundDimension[] {
    if (!features.some((f) => f.parameters)) return []
    return json(features, (p, n) =>
      buffer(4096, (out) => {
        const write = (at: number, size: number) => e.cad_dimensions(p, n, at, size)
        const count = write(out, 4096)
        if (count < 0) {
          const f = features[Math.floor(-count / 100) - 1]
          throw new Error((f ? f.name + ' — ' : '') + errors[-count % 100])
        }
        const data = count > 4096 ? result(count, write) : new Uint8Array(e.memory.buffer, out, count)
        return JSON.parse(new TextDecoder().decode(data))
      }),
    )
  }
  // Preserve the authored expressions. Copy only the kernel's numeric results
  // into the cached values used by file storage and standalone profile queries.
  function resolveParameters(features: Feature[]): Feature[] {
    const links = parameterValues(features)
    if (!links.length) return features
    const out = features.slice()
    for (const { index, key, value, constraint } of links) {
      if (constraint) {
        const rules = out[index].constraints!.slice()
        rules[constraint - 1] = { ...rules[constraint - 1], value }
        out[index] = { ...out[index], constraints: rules }
      } else out[index] = { ...out[index], [key]: value }
    }
    return out
  }
  function build(
    fs: Feature[],
    instances?: Instance[],
    components?: ComponentPart[],
    material?: string,
    name?: string,
  ): Part | null {
    resultPart = null
    assembly = !!instances
    const source = instances ? { features: fs, instances, components, material } : fs
    const data = new TextEncoder().encode(JSON.stringify(source))
    const status = sendBytes(data, instances ? e.cad_assembly : e.cad_build)
    if (status) {
      const f = fs[Math.floor(status / 100) - 1]
      if (status === 33 && fs.some((row) => row.body_id))
        throw new Error('Keep bodies separate. Check for overlapping, touching or invalid geometry.')
      if (f && status % 100 === 47 && (f.body_id || f.target_body))
        throw new Error(f.name + ' — Choose a different body or move the body creator before this step.')
      if (f?.shell_kind === 2 && status % 100 === 22)
        throw new Error(
          f.name +
            ' — The rim chamfer cuts through the wall. Reduce the chamfer or increase the wall thickness.',
        )
      if (f?.shell_kind === 43 && status % 100 === 86)
        throw new Error(
          f.name +
            ' — Choose one exposed convex face without holes and a positive height. Spherical caps require a circular rim.',
        )
      if (f?.shell_kind === 39 && status % 100 === 86)
        throw new Error(
          f.name + ' — Pick a connected planar face. Use a signed distance of at least 0.01 mm.',
        )
      if (f?.shell_kind === 45 && status % 100 === 88)
        throw new Error(
          f.name +
            ' — Choose an open guide with room for each bend. Leave a bore of at least 0.01 mm with a wall below half the diameter, or use zero wall for a solid rod.',
        )
      if (f?.shell_kind === 50 && [49, 50].includes(status % 100))
        throw new Error(
          'The imported solid needs one closed, consistently oriented boundary without intersections.',
        )
      if (f?.shell_kind === 49 && status % 100 === 43)
        throw new Error(
          f.name +
            ' — Place up to 16 separate tabs within straight walls. Leave room for the tip clips, mounting holes and a shoulder on each side.',
        )
      if (f?.shell_kind === 48 && status % 100 === 43)
        throw new Error(
          f.name +
            ' — Leave a flat crown on both skins, use a nonzero depth and keep the foot clear of bends, openings, other beads and edges.',
        )
      if (f?.shell_kind === 41 && status % 100 === 43)
        throw new Error(
          f.name +
            ' — Use a converted flat plate and 1–16 straight legs. Leave room for the bend radius at each turn and keep openings on the web.',
        )
      if (f?.shell_kind === 40 && status % 100 === 86)
        throw new Error(
          f.name +
            ' — Keep the part convex with planar supports. Check the rotation axis and avoid collapsed walls.',
        )
      if (f?.shell_kind === 51 && status % 100 === 87)
        throw new Error(
          f.name +
            ' — Pick distinct edges or rims. Use a signed distance of at least 0.01 mm that fits inside the adjacent face.',
        )
      if (f?.shell_kind === 46 && status % 100 === 87)
        throw new Error(
          f.name +
            ' — Select planar walls on a convex part or a vertical prism without holes. Choose a neutral plane that crosses their extensions, a pull out of the plane and a draft angle that preserves every face.',
        )
      if (f?.transform === 5 && status % 100 === 46)
        throw new Error(
          f.name +
            ' — Use positive scale factors from 0.000001 through 10000. Keep the scaled part within modeling limits.',
        )
      if (f?.shell_kind === 27 && f.open_face === 5 && status % 100 === 43)
        throw new Error(
          f.name +
            ' — Use one complete rectangular face. Leave room for the corner posts, ribs and latches. Keep clearance positive and reduce draft if the wall or rib tip collapses.',
        )
      if (f?.shell_kind === 44 && status % 100 === 87)
        throw new Error(
          f.name +
            ' — Choose a tool that crosses each selected planar face and leaves two connected regions.',
        )
      if (f?.shell_kind === 38 && status % 100 === 68)
        throw new Error(
          f.name +
            ' — Use complete cells with positive webs and clearance from all edges and holes. Check the blind depth or choose a flat, parallel exit for through cuts.',
        )
      if ((f?.sketch_op === 16 || f?.sketch_op === 17) && status % 100 === 98)
        throw new Error(
          f.name +
            ' — Choose straight segments on one plane. Each contact must fall on the segment. If multiple circles fit, choose the center sides.',
        )
      if (f?.shell_kind === 37 && status % 100 === 44)
        throw new Error(
          f.name +
            ' — Use a simple closed path with distinct corners. Allow room for miters and ensure the section returns without twist.',
        )
      if (f?.datum === 64 && status % 100 === 55)
        throw new Error(
          f.name +
            ' — Choose adjacent trims on the same spline support. Leave no gap or overlap along the shared edge.',
        )
      if (f?.datum === 34 && f.trim_wires?.length && status % 100 === 55)
        throw new Error(
          f.name +
            ' — Check the UV loops. Keep openings inside the outer boundary and avoid touching or crossing edges.',
        )
      if (f?.datum === 63 && status % 100 === 55)
        throw new Error(
          f.name +
            ' — Choose opposite planar faces of one constant-thickness solid. Remove blind pockets, tapers or bevels first.',
        )
      if (f?.datum === 62 && status % 100 === 98)
        throw new Error(
          f.name +
            ' — Check X(t), Y(t) and Z(t). Use increasing t and avoid crossings. Shorten the interval if more than 64 segments are needed.',
        )
      if (f?.datum === 60 && status % 100 === 98)
        throw new Error(
          f.name +
            ' — Choose distinct coplanar circles or arcs. Try the other side or an external tangent. Both contacts must lie on the selected spans.',
        )
      if (f?.datum === 61 && status % 100 === 98)
        throw new Error(
          f.name +
            ' — Choose a smooth point on a planar guide. Avoid sharp corners and keep the length between 0.01 and 10,000 mm.',
        )
      if (f?.datum === 58 && status % 100 === 98)
        throw new Error(
          f.name +
            ' — Choose an endpoint on the guide plane, away from the tangent line. Keep the radius between 0.01 and 10,000 mm.',
        )
      if (f?.datum === 59 && status % 100 === 98)
        throw new Error(
          f.name +
            ' — Choose a point outside the circle in the same plane. Try the other tangent if contact falls outside the arc.',
        )
      if (f?.datum === 52 && status % 100 === 98)
        throw new Error(
          f.name +
            ' — Choose an open sketch and a nonzero distance. Reduce the offset if the guide folds or crosses itself.',
        )
      if (f?.shell_kind === 47 && status % 100 === 80)
        throw new Error(
          f.name +
            ' — Use coplanar open lines and attach each wall to the solid. Check depth, thickness, setbacks and draft.',
        )
      if (f?.shell_kind === 42 && status % 100 === 48)
        throw new Error(
          f.name + ' — Choose one interior point per bounded cell, away from faces. Leave a nonempty result.',
        )
      if (f?.shell_kind === 36 && status % 100 === 44)
        throw new Error(
          f.name + ' — Check the wall and path. Leave space for the miters and keep nonadjacent legs apart.',
        )
      if (f?.datum === 55 && status % 100 === 55)
        throw new Error(
          f.name +
            ' — Choose a pole on the source sheet, then change its position or weight. Reduce the change if the sheet folds.',
        )
      const reason =
        f?.datum >= 50 && f.datum <= 51 && status % 100 === 55
          ? f.datum === 50
            ? 'Choose an untrimmed sheet with curvature to smooth. Reduce the strength if the surface folds.'
            : 'Choose an interior handle and a nonzero displacement. Reduce the move if the surface folds.'
          : f?.datum >= 46 && f.datum <= 49 && status % 100 === 55
            ? f.datum === 49
              ? 'Choose a trimmed spline sheet.'
              : f.datum === 48
                ? 'Choose a supporting sheet and its transition. The contact must reach both ends.'
                : 'Choose two untrimmed sheets with a common edge. Check edge direction and reduce the radius or setbacks.'
            : f?.datum >= 42 && f.datum <= 45 && status % 100 === 55
              ? 'Choose compatible untrimmed sheets. Check the edge directions and reduce the tension or extension if the surface folds.'
              : f?.shell_kind === 29 && status % 100 === 45
                ? 'Thread requires a straight cylinder or bore. Keep the entire groove on one wall and leave space between turns.'
                : f?.shell_kind === 27 && status % 100 === 43
                  ? 'Check the selected face, wall, draft and clearance. Keep the full footprint on the face and leave a positive tip thickness.'
                  : f?.shell_kind === 28 && status % 100 === 43
                    ? 'Choose a positive wall thickness, draft from 0 to less than 89.9° and nonnegative clearance.'
                    : f?.shell_kind === 26 && status % 100 === 44
                      ? 'Choose 2–16 convex sketches on parallel planes in order, spaced at least 0.01 mm apart.'
                      : f?.shell_kind === 30 && status % 100 === 43
                        ? 'Choose an available flat wall before other edits. Use one pattern per wall, a pitch larger than the holes and clearance from edges and bends.'
                        : f?.shell_kind === 31 && status % 100 === 43
                          ? 'Unfold one sheet metal channel after perforations and before other operations. Limit blank width to 10,000 mm.'
                          : f?.shell_kind === 32 && status % 100 === 43
                            ? f.open_face === 1
                              ? 'Use up to eight axis-aligned rectangular cuts. Each must cross one complete bend with 0.01 mm of straight wall beyond both tangents.'
                              : 'Keep each through cut on a straight wall, clear of bends, edges and other openings. Use up to 64 circles, slots or rectangles.'
                            : f?.shell_kind === 33 && status % 100 === 43
                              ? 'Choose a thin rectangular plate or select Existing bends for an uncut folded channel. Set the K-factor from 0 to 0.5.'
                              : (f?.shell_kind === 34 || f?.shell_kind === 35) && status % 100 === 43
                                ? 'Choose an unused side and a bend of 1° to 170° in either direction. Leave a web and keep openings away from the bend.'
                                : errors[status % 100]
      throw new Error((f ? f.name + ' — ' : '') + reason)
    }
    const built = resultPart as Part | null
    if (built && !instances && fs.some((row) => row.body_id)) {
      const snapshot = new TextEncoder().encode(
        JSON.stringify({ name, material, features: fs, all_bodies: true }),
      )
      exactSources.set(built, { data: snapshot, writer: e.cad_body_export })
    } else if (built?.analytic)
      exactSources.set(built, {
        data,
        writer: e.cad_analytic_step,
        history: !instances,
      })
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
  function igesSurface(data: Uint8Array, index: number) {
    return sendBytes(data, (p, n) =>
      sendBytes(new TextEncoder().encode(new Date().toISOString()), (stamp, len) => {
        const write = (out: number, size: number) => e.cad_sheet_iges(p, n, index, stamp, len, out, size)
        const size = write(0, 0)
        return size ? result(size, write) : null
      }),
    )
  }
  function solidFile(
    { mesh, assembly }: Pick<Part, 'mesh' | 'assembly'>,
    format: 'stl' | 'iges' | 'obj' | 'glb' | '3mf' | 'step' | 'boundary',
  ) {
    const { vertProperties: v, triVerts: t } = mesh
    const stamp =
      format === 'step' || format === 'iges' ? new TextEncoder().encode(new Date().toISOString()) : null
    // Only assembly source IDs identify occurrences. Studio IDs identify features.
    const owners = (format === 'step' || format === 'boundary') && assembly ? mesh.source : null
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
          format === 'iges'
            ? e.cad_iges(p, v.length, q, t.length, date, stamp.length, out, size)
            : e.cad_step(p, v.length, q, t.length, at, owners?.length ?? 0, date, stamp.length, out, size)
        // Exchange records have variable length. Cap the initial allocation and retry at
        // the exact size returned by Blood if the file is larger.
        const capacity = Math.min(8 * 1024 * 1024, 8192 + v.byteLength * 16)
        const data = buffer(capacity, (out) => {
          const n = write(out, capacity)
          if (!n && format === 'iges')
            throw new Error('IGES export failed. Check the solid boundary and the 30 MB size limit.')
          if (!n) throw new Error('STEP export failed. Check for open, overlapping or degenerate faces.')
          return n > capacity ? n : new Uint8Array(e.memory.buffer, out, n).slice()
        })
        return typeof data === 'number' ? result(data, write) : data
      }
      if (format !== 'stl' && format !== 'step' && format !== 'iges') {
        const writer = e[`cad_${format}`]
        const write = (out: number, size: number) => writer(p, v.length, q, t.length, out, size)
        const count = write(0, 0)
        if (!count) throw new Error('Unable to export this mesh as ' + format.toUpperCase() + '.')
        return result(count, write)
      }
      return result(84 + (50 * t.length) / 3, (out, size) => e.cad_stl(p, v.length, q, t.length, out, size))
    })
  }
  function camOutput<T>(request: string | object, read: Kernel['cad_cam_plan']): T {
    // Preserve the original file text so the kernel can reject duplicate keys.
    const text = typeof request === 'string' ? request : JSON.stringify(request)
    return sendBytes(new TextEncoder().encode(text), (p, n) =>
      buffer(65536, (out) => {
        const write = (at: number, size: number) => read(p, n, at, size)
        const count = write(out, 65536)
        if (count <= 0) throw new Error(count === -12 ? 'CAM data limit exceeded.' : 'Invalid CAM input.')
        const bytes = count > 65536 ? result(count, write) : new Uint8Array(e.memory.buffer, out, count)
        const response = JSON.parse(new TextDecoder().decode(bytes))
        if (response.error) throw Object.assign(new Error(response.error), { event: response.event })
        return response
      }),
    )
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
    strategyCam(raw: string) {
      return camOutput<{
        kind: string
        qualified: boolean
        moves: {
          kind: string
          center: { x: number; y: number; z: number }
          pivot: { x: number; y: number; z: number }
          b: number
          c: number
          seconds: number
          error: number
        }[]
        seconds: number
        maximum: number
        minimum: number
        width: number
        sections: { at: number; actual: number; target: number; error: number }[]
        warnings: string[]
      }>(raw, e.cad_cam_strategy)
    },
    guideCam(raw: string) {
      return camOutput<{
        seconds: number
        maximum: number
        azimuth: number
        pocket?: {
          passes: number
          pitch: number
          width: number
          length: number
          inset: number
          margin: number
          low: number
          crest: number
        }
        sections: { x: number; y: number; height: number; low: number; high: number }[]
        qualified: boolean
        moves: {
          kind: string
          center: { x: number; y: number; z: number }
          pivot: { x: number; y: number; z: number }
          b: number
          c: number
          seconds: number
          error: number
        }[]
      }>(raw, e.cad_cam_guide)
    },
    camChannels(raw: string) {
      return camOutput<{
        seconds: number
        parts: number
        qualified: boolean
        runs: {
          id: number
          channel: number
          station: number
          gauge: number
          turret: number
          assembly: number
          steps: { at: number; x: number; y: number; z: number }[]
        }[]
        clearances: {
          first: number
          second: number
          start: number
          end: number
          at: number
          gap: number
          pair: string
        }[]
        trace: {
          id: number
          channel: number
          kind: string
          start: number
          end: number
          main: number
          sub: number
          support: number
          exposed: number
          remaining: number
          body: number
          resource: string
          moves: number
          revision: string
          removed: number
          removed_max: number
        }[]
        bodies: {
          id: number
          owner: string
          length: number
          bands: CamBand[]
          volume_min: number
          volume_max: number
        }[]
        holes: {
          body: number
          x: number
          radius: number
          angle: number
          removed: number
          removed_max: number
        }[]
        warnings: string[]
      }>(raw, e.cad_cam_channels)
    },
    nestCam(raw: string) {
      return camOutput<{
        snapshot?: {
          units: 'mm'
          job: string
          revision: string
          tool: { id: number; name: string; feed: number; head: number } & (
            | { process: 'router'; cutter: number; flute: number; step_down: number }
            | { process: 'laser' | 'plasma'; kerf: number }
          )
        }
        placements: {
          sheet: number
          part: number
          copy: number
          x: number
          y: number
          width: number
          length: number
          rotated: boolean
        }[]
        moves: { sheet: number; part: number; copy: number; kind: string; x: number; y: number; z: number }[]
        remnants: { sheet: number; x: number; y: number; width: number; length: number }[]
        stock: {
          sheet: number
          columns: number
          rows: number
          heights: number[]
          removed: number
          removed_min: number
          removed_max: number
        }[]
        utilization: number
        cut_mm: number
        feed_minutes: number
        warnings: string[]
      }>(raw, e.cad_cam_nest)
    },
    wireCam(raw: string) {
      return camOutput<{
        moves: { pass: number; kind: string; x: number; y: number; u: number; v: number }[]
        passes: { allowance: number; offset: number; cut_mm: number }[]
        cut_mm: number
        feed_minutes: number
        taper: number
        warnings: string[]
      }>(raw, e.cad_cam_wire)
    },
    probeCam(raw: string) {
      return camOutput<{
        within: boolean
        qualified: boolean
        applied: boolean
        records: { surface: number; z: number; gauge: number; delta: number; state: string }[]
        moves: CamPlan['path']['moves']
      }>(raw, e.cad_cam_probe)
    },
    meshCam(raw: string) {
      return camOutput<{
        vertices: number[]
        indices: number[]
        boundaries: number[][]
        closed: boolean
        volume: number
        welded: number
        dropped: number
        flipped: number
        filled: number
        warnings: string[]
        port?: {
          length: number
          from_a: number
          from_b: number
          overlap: number
          uncut: number
          uncut_start: number
          uncut_end: number
          complete: boolean
          sections: { at: number; clearance: number; a: boolean; b: boolean }[]
        }
      }>(raw, e.cad_cam_mesh)
    },
    processCam(raw: string) {
      return camOutput<{
        revision: string
        approved: boolean
        job: string
        report: CamPlan
        operations: {
          name: string
          tool: string
          id: number
          tool_id: number
          target: string
          kind: string
        }[]
      }>(raw, e.cad_cam_process)
    },
    chainCam(raw: string) {
      return camOutput<{
        points: { x: number; y: number }[]
        closed: boolean
        boundaries?: {
          number: number
          parent: number
          level: number
          orientation: 'cw' | 'ccw'
          points: { x: number; y: number }[]
          area: number
          length: number
        }[]
        net_area?: number
        margin?: number
        orientation: 'cw' | 'ccw' | 'open'
        length: number
        area: number
        job: string
        report: CamPlan
      }>(raw, e.cad_cam_chain)
    },
    workcellCam(raw: string) {
      return camOutput<{
        lower: number
        upper: number
        removed: number
        cuts: number[]
        remaining: number
        feed_mm: number
        nx: number
        ny: number
        nz: number
        removed_hex: string
        moves: {
          cut: number
          removed: number
          kind: string
          tip: { x: number; y: number; z: number }
          pivot: { x: number; y: number; z: number }
          b: number
          c: number
        }[]
      }>(raw, e.cad_cam_workcell)
    },
    pilotCam(job: CamJob | string, features: Feature[] = [], file?: string, profile = 'BF-XYZ-1') {
      return camOutput<{
        file: string
        revision: string
        events: number
        loads: number
        profile: string
        drift: number
        qualified: boolean
        receipt: {
          schema: number
          profile: string
          controller: string
          writer: string
          reader: string
          qualified: boolean
          revision: string
          file_blake3: string
          file_bytes: number
          events: number
          loads: number
          drift_mm: number
          drift_limit_mm: number
          limits: string
        }
        limits: string
      }>(
        { profile, job: typeof job === 'string' ? job : JSON.stringify(job), features, file },
        e.cad_cam_pilot,
      )
    },
    batchCam(raw: string): { reports: CamPlan[] } {
      return camOutput(raw, e.cad_cam_batch)
    },
    replayCam(
      job: CamJob | string,
      path: CamPlan['path'],
      features: Feature[] = [],
      checkpoint?: CamCheckpoint,
    ): CamPlan {
      return camOutput(
        { job: typeof job === 'string' ? job : JSON.stringify(job), path, features, checkpoint },
        e.cad_cam_replay,
      )
    },
    openReview(raw: string): CamPlan {
      return camOutput(raw, e.cad_cam_replay)
    },
    camFrame(job: CamJob | string, plan: CamPlan, at: number): CamFrame {
      const { columns, rows, path, changes, checkpoints, turning_changes } = plan
      return camOutput(
        {
          job: typeof job === 'string' ? job : JSON.stringify(job),
          at,
          columns,
          rows,
          path,
          changes,
          checkpoints,
          turning_changes,
        },
        e.cad_cam_frame,
      )
    },
    camLayout(job: CamJob, features: Feature[], attached: boolean, side?: string): CamLayout {
      return camOutput({ job: JSON.stringify(job), features, attached, side: side ?? '' }, e.cad_cam_layout)
    },
    camTargets(features: Feature[]): CamCatalog {
      return camOutput({ features }, e.cad_cam_targets)
    },
    camRevision(job: CamJob, features: Feature[], attached: boolean): SetupRevision {
      return camOutput({ job: JSON.stringify(job), features, attached }, e.cad_cam_revision)
    },
    readCamJob(raw: string): CamJob {
      return camOutput(raw, e.cad_cam_setup)
    },
    planCam(job: CamJob | string, features?: Feature[]): CamPlan {
      if (features) {
        const text = typeof job === 'string' ? job : JSON.stringify(job)
        return camOutput({ job: text, features }, e.cad_cam_part)
      }
      return camOutput(job, e.cad_cam_plan)
    },
    camTarget(features: Feature[], stock: CamStock, columns: number, rows: number): CamGrid {
      return camOutput({ features, stock, columns, rows }, e.cad_cam_model)
    },
    // Return the kernel's six-value records in pick order to BloodUI.
    classifyPoints(features: Feature[], picks: number[]) {
      const invalid =
        'Select active construction points on a valid solid. For a complex model, try fewer points.'
      if (
        !picks.length ||
        picks.length > features.length ||
        picks.some((i) => !Number.isSafeInteger(i) || i < 0 || i >= features.length)
      )
        throw new Error(invalid)
      const size = 6 * picks.length
      return json({ features, picks }, (p, n) =>
        buffer(8 * size, (out) => {
          if (e.cad_solid_points(p, n, out, size) !== size) throw new Error(invalid)
          return Array.from(new Float64Array(e.memory.buffer, out, size))
        }),
      )
    },
    clearance(
      features: Feature[],
      instances: Instance[],
      first: number,
      second: number,
      components?: ComponentPart[],
    ) {
      if (![first, second].every((i) => Number.isInteger(i) && i >= 0 && i < instances.length))
        throw new Error(errors[75])
      return json({ features, instances, components }, (p, n) =>
        buffer(64, (out) => {
          const code = e.cad_clearance(p, n, first, second, out, 8)
          if (code) throw new Error(errors[code % 100])
          const [distance, x, y, z, u, v, w, analytic] = new Float64Array(e.memory.buffer, out, 8)
          return { distance, first: { x, y, z }, second: { x: u, y: v, z: w }, analytic: !!analytic }
        }),
      )
    },
    accessibility(
      features: Feature[],
      {
        axis,
        reference,
        direction,
        reverse,
      }: { axis?: number; reference?: number; direction?: Vector; reverse?: boolean } = {},
    ): AccessReport {
      const invalid = 'Choose an active axis or a nonzero, finite tool direction.'
      // JSON would silently turn non-finite numbers into null and drop a requested axis.
      if ([axis, reference].some((n) => n !== undefined && !Number.isFinite(n))) throw new Error(invalid)
      if (direction !== undefined && ![direction?.x, direction?.y, direction?.z].every(Number.isFinite))
        throw new Error(invalid)
      return json({ features, axis, reference, direction, reverse }, (p, n) =>
        buffer(2048, (out) => {
          const count = e.cad_accessibility(p, n, out, 2048)
          if (count === -90101) throw new Error(invalid)
          if (count === -90103)
            throw new Error('Too many overlapping facets. Simplify the part or try another direction.')
          if (count <= 0) throw new Error(errors[-count % 100])
          if (count > 2048) throw new Error(errors[12])
          return JSON.parse(new TextDecoder().decode(new Uint8Array(e.memory.buffer, out, count)))
        }),
      )
    },
    draftAnalysis(
      features: Feature[],
      {
        axis,
        reference,
        reverse,
        tolerance,
      }: { axis?: number; reference?: number; reverse?: boolean; tolerance?: number } = {},
    ): DraftReport {
      const pullError = 'Choose a world axis or an active construction axis.'
      const toleranceError = 'Use a wall tolerance of at least 0° and less than 90°.'
      // JSON encodes non-finite values as null. Preserve invalid-input errors.
      if ([axis, reference].some((n) => n !== undefined && !Number.isFinite(n))) throw new Error(pullError)
      if (tolerance !== undefined && !Number.isFinite(tolerance)) throw new Error(toleranceError)
      return json({ features, axis, reference, reverse, tolerance }, (p, n) =>
        buffer(2048, (out) => {
          const count = e.cad_draft_analysis(p, n, out, 2048)
          if (count === -90101) throw new Error(pullError)
          if (count === -90102) throw new Error(toleranceError)
          if (count <= 0) throw new Error(errors[-count % 100])
          if (count > 2048) throw new Error(errors[12])
          return JSON.parse(new TextDecoder().decode(new Uint8Array(e.memory.buffer, out, count)))
        }),
      )
    },
    asBuilt(items: Instance[], options: AsBuiltOptions): Instance[] {
      const invalid = 'Choose a free moving instance, an earlier active anchor and a motion mate.'
      if (!Object.values(options).every(Number.isFinite)) throw new Error(invalid)
      return json({ ...options, items }, (p, n) =>
        buffer(1024, (out) => {
          const count = e.cad_as_built(p, n, out, 1024)
          if (count === -112) throw new Error(invalid)
          if (count === -111) throw new Error('A dependent placement would move. Detach that mate first.')
          if (count <= 0) throw new Error(errors[-count])
          if (count > 1024) throw new Error(errors[12])
          const updated = structuredClone(items)
          updated[options.index] = JSON.parse(
            new TextDecoder().decode(new Uint8Array(e.memory.buffer, out, count)),
          )
          return updated
        }),
      )
    },
    rigidGroup(items: Instance[], anchor: number, members: number[], release = false): Instance[] {
      const invalid = 'Choose an earlier anchor and at least one distinct later member.'
      if (![anchor, ...members].every((n) => n === n >>> 0)) throw new Error(invalid)
      return json({ items, anchor, members, release }, (p, n) =>
        buffer(8192, (out) => {
          const count = e.cad_rigid_group(p, n, out, 8192)
          if (count === -108) throw new Error(invalid)
          if (count === -109) throw new Error('Use an active anchor and only free, active members.')
          if (count === -110) throw new Error('Release only members of the selected rigid group.')
          if (count === -111) throw new Error('A dependent placement would move. Detach that mate first.')
          if (count <= 0) throw new Error(errors[-count])
          if (count > 8192) throw new Error(errors[12])
          const rows: Instance[] = JSON.parse(
            new TextDecoder().decode(new Uint8Array(e.memory.buffer, out, count)),
          )
          const updated = structuredClone(items)
          members.forEach((index, i) => (updated[index] = rows[i]))
          return updated
        }),
      )
    },
    reachPoint(items: Instance[], index: number, local: Vector, target: Vector): ReachResult {
      const invalid = 'Choose an active instance and enter coordinates within ±10,000 mm.'
      if (
        index !== index >>> 0 ||
        ![local.x, local.y, local.z, target.x, target.y, target.z].every(Number.isFinite)
      )
        throw new Error(invalid)
      return json({ items, index, local, target }, (p, n) =>
        buffer(4096, (out) => {
          const count = e.cad_reach_point(p, n, out, 4096)
          if (count === -104) throw new Error(invalid)
          if (count === -105) throw new Error('No active independent joints can move this instance.')
          if (count === -106)
            throw new Error(
              'No pose found within the joint limits. Try a closer target or another starting pose.',
            )
          if (count === -107) throw new Error('Use a chain with at most 24 independent coordinates.')
          if (count <= 0) throw new Error(errors[-count])
          if (count > 4096) throw new Error(errors[12])
          return JSON.parse(new TextDecoder().decode(new Uint8Array(e.memory.buffer, out, count)))
        }),
      )
    },
    jointDynamics(
      {
        features,
        instances,
        components,
        material,
      }: Pick<Project, 'features' | 'instances' | 'components' | 'material'>,
      driver: number,
      axis: number,
      { settings, study, duration, samples, force, speed, gravity }: DynamicsOptions = {},
    ): DynamicsReport {
      const invalid =
        'Choose an active independent coordinate, positive effort and speed limits, and nonnegative damping and friction. Check the initial speed and duration.'
      const values = [duration, samples, force, speed, ...Object.values(settings ?? {})]
      if (
        ![driver, axis].every((n) => n === n >>> 0) ||
        values.some((v) => v !== undefined && !Number.isFinite(v))
      )
        throw new Error(invalid)
      const request = {
        assembly: { features, instances, components, material },
        driver,
        axis,
        study,
        duration,
        samples,
        force,
        speed,
        gravity,
        settings: settings === undefined ? undefined : { ...settings, axis },
      }
      return json(request, (p, n) =>
        buffer(65536, (out) => {
          const write = (at: number, size: number) => e.cad_joint_dynamics(p, n, at, size)
          const count = write(out, 65536)
          if (count === -113) throw new Error(invalid)
          if (count === -114)
            throw new Error(
              'This drive moves a coupled follower. Save settings separately or use Joint sweep for linked motion.',
            )
          if (count === -115)
            throw new Error(
              'The motion is too fast or the inertia too small to resolve. Reduce duration or load.',
            )
          if (count <= 0) throw new Error(errors[-count])
          const data = count > 65536 ? result(count, write) : new Uint8Array(e.memory.buffer, out, count)
          return JSON.parse(new TextDecoder().decode(data))
        }),
      )
    },
    jointLimits(
      { features, instances, components }: Pick<Project, 'features' | 'instances' | 'components'>,
      driver: number,
      axis: number,
      samples: number,
    ): JointLimits {
      const invalid = 'Choose an independent active mate, two active instances and 2 to 101 samples per side.'
      if (![driver, axis, samples].every((n) => n === n >>> 0)) throw new Error(invalid)
      return json({ assembly: { features, instances, components }, driver, axis, samples }, (p, n) =>
        buffer(2048, (out) => {
          const count = e.cad_joint_limits(p, n, out, 2048)
          if (count === -100) throw new Error(invalid)
          if (count === -101)
            throw new Error('Reduce the samples or active instances to stay within 8,192 pair checks.')
          if (count === -102)
            throw new Error('Resolve interference in the current pose before finding limits.')
          if (count === -103)
            throw new Error('Could not verify the limits. Try a narrower range or more samples.')
          if (count <= 0) throw new Error(errors[-count])
          if (count > 2048) throw new Error(errors[12])
          return JSON.parse(new TextDecoder().decode(new Uint8Array(e.memory.buffer, out, count)))
        }),
      )
    },
    jointSweep(
      {
        features,
        instances,
        components,
      }: { features: Feature[]; instances: Instance[]; components?: ComponentPart[] },
      driver: number,
      axis: number,
      samples: number,
    ): JointSweep {
      const invalid = 'Choose an active motion mate and a whole number of samples from 2 to 101.'
      if (![driver, axis, samples].every(Number.isSafeInteger)) throw new Error(invalid)
      return json({ assembly: { features, instances, components }, driver, axis, samples }, (p, n) =>
        buffer(1024 * 1024, (out) => {
          const write = (at: number, size: number) => e.cad_joint_sweep(p, n, at, size)
          const count = write(out, 1024 * 1024)
          if (count === -100) throw new Error(invalid)
          if (count === -101)
            throw new Error('Reduce samples or active instances to stay within 8,192 pair checks.')
          if (count === -67)
            throw new Error('Check the limits of the driver and linked mates over the full sweep.')
          if (count < 0) throw new Error(errors[-count])
          const data =
            count > 1024 * 1024 ? result(count, write) : new Uint8Array(e.memory.buffer, out, count)
          return JSON.parse(new TextDecoder().decode(data))
        }),
      )
    },
    inspectOccurrence(
      {
        features,
        instances,
        components,
        material,
      }: Pick<Project, 'features' | 'instances' | 'components' | 'material'>,
      index: number,
    ): OccurrenceReport {
      if (!Number.isInteger(index) || index < 0 || index >= instances.length || instances[index].suppressed)
        throw new Error('Choose an active instance to inspect.')
      return json({ features, instances, components, material }, (p, n) =>
        buffer(4096, (out) => {
          const write = (addr: number, size: number) => e.cad_occurrence_report(p, n, index, addr, size)
          const count = write(out, 4096)
          if (count <= 0) throw new Error(errors[-count % 100])
          const data = count > 4096 ? result(count, write) : new Uint8Array(e.memory.buffer, out, count)
          return JSON.parse(new TextDecoder().decode(data))
        }),
      )
    },
    identicalCopies({
      features,
      instances,
      components,
      material,
    }: Pick<Project, 'features' | 'instances' | 'components' | 'material'>): CopyReport {
      return json({ features, instances, components, material }, (p, n) =>
        buffer(16384, (out) => {
          const write = (addr: number, size: number) => e.cad_identical_copies(p, n, addr, size)
          const count = write(out, 16384)
          if (count <= 0) throw new Error(errors[-count % 100])
          const data = count > 16384 ? result(count, write) : new Uint8Array(e.memory.buffer, out, count)
          return JSON.parse(new TextDecoder().decode(data))
        }),
      )
    },
    interference(features: Feature[], instances: Instance[], components?: ComponentPart[]) {
      // At most 32 occurrences. The report is a count and one triple per unordered pair.
      const size = 1 + 3 * 496
      return json({ features, instances, components }, (p, n) =>
        buffer(8 * size, (out) => {
          const code = e.cad_interference(p, n, out, size)
          if (code) throw new Error(errors[code % 100])
          const rows = new Float64Array(e.memory.buffer, out, size)
          return Array.from({ length: rows[0] }, (_, i) => ({
            first: rows[3 * i + 1],
            second: rows[3 * i + 2],
            volume: rows[3 * i + 3],
          }))
        }),
      )
    },
    principalInertia(
      {
        features,
        instances,
        components,
        material,
      }: { features: Feature[]; instances: Instance[]; components?: ComponentPart[]; material: string },
      assembly = false,
    ): InertiaReport {
      return json({ features, instances, components, material }, (p, n) =>
        buffer(4096, (out) => {
          const write = (addr: number, size: number) => e.cad_inertia(p, n, Number(assembly), addr, size)
          const count = write(out, 4096)
          if (count < 0) throw new Error(errors[-count % 100])
          const data = count > 4096 ? result(count, write) : new Uint8Array(e.memory.buffer, out, count)
          return JSON.parse(new TextDecoder().decode(data))
        }),
      )
    },
    compareParts(first: Feature[], second: Feature[]) {
      return json({ first, second, operation: 'intersection' }, (p, n) =>
        buffer(7 * 8, (out) => {
          const code = e.cad_compare_parts(p, n, out, 7)
          if (code) throw new Error(errors[code % 100])
          return Array.from(new Float64Array(e.memory.buffer, out, 7))
        }),
      )
    },
    interferenceVolume(first: Feature[], second: Feature[]) {
      return json({ first, second, operation: 'intersection' }, (p, n) =>
        buffer(8, (out) => {
          const code = e.cad_interference_volume(p, n, out, 1)
          if (code) throw new Error(errors[code % 100])
          return new Float64Array(e.memory.buffer, out, 1)[0]
        }),
      )
    },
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
    sectionCurves(features: Feature[], plane: SectionPlane): SectionCurves {
      return JSON.parse(new TextDecoder().decode(sectionBytes(features, plane, 0)))
    },
    urdf({ name, features, instances, components, material }: Project) {
      return json({ name, features, instances, components, material }, (p, n) =>
        buffer(65536, (out) => {
          const write = (at: number, size: number) => e.cad_urdf(p, n, at, size)
          const count = write(out, 65536)
          if (count === -91001)
            throw new Error(
              'URDF cannot represent this mirror, closed mechanism or cam follower. Suppress it before exporting.',
            )
          if (count === -91002)
            throw new Error(
              'URDF mesh coordinates lose precision in meters. Move the part closer to its local origin.',
            )
          if (count === -12) throw new Error('URDF export exceeds the 1 MiB input or 16 MiB package limit.')
          if (count <= 0)
            throw new Error(errors[-count % 100] || 'Unable to write URDF. Check active parts and joints.')
          return count > 65536 ? result(count, write) : new Uint8Array(e.memory.buffer, out, count).slice()
        }),
      )
    },
    arrangeDrawing,
    drawingPlot,
    plotPng,
    drawingDxf,
    sectionDxf: (features: Feature[], plane: SectionPlane) => sectionBytes(features, plane, 1),
    exploded: (
      features: Feature[],
      instances: Instance[],
      axis: number,
      separation: number,
      components?: ComponentPart[],
      material?: string,
    ): Part | null => {
      resultPart = null
      assembly = true
      if (!Number.isInteger(axis) || axis !== axis >>> 0) throw new Error(errors[99])
      const code = json({ features, instances, components, material }, (p, n) =>
        e.cad_exploded(p, n, axis, separation),
      )
      if (code) throw new Error(errors[code % 100])
      return resultPart
    },
    section: (fs: Feature[], axis: number, percent: number): Part | null => {
      resultPart = null
      assembly = false
      const code = json(fs, (p, n) => e.cad_section(p, n, axis, percent))
      if (code) throw new Error(errors[code % 100])
      return resultPart
    },
    finishGrip: ({ vertProperties: v, triVerts: t, source }: Part['mesh'], owner: number, seed: number[]) =>
      buffer(48 + v.byteLength + t.byteLength + source.byteLength, (out) => {
        const p = out + 48
        const q = p + v.byteLength
        const at = q + t.byteLength
        new Float64Array(e.memory.buffer, out, 3).set(seed)
        new Float64Array(e.memory.buffer, p, v.length).set(v)
        new Uint32Array(e.memory.buffer, q, t.length).set(t)
        new Uint32Array(e.memory.buffer, at, source.length).set(source)
        if (e.cad_finish_grip(p, v.length, q, t.length, at, source.length, owner, out, 6) !== 6) return
        return new Float64Array(e.memory.buffer, out, 6).slice()
      }),
    edgeLength: (segments: number[]) =>
      buffer(8 * segments.length, (p) => {
        new Float64Array(e.memory.buffer, p, segments.length).set(segments)
        return e.cad_edge_length(p, segments.length)
      }),
    rebase: (items: Instance[], index: number, parent: number, mate?: number, source = 0): Instance =>
      json(items, (p, n) =>
        buffer(80, (out) => {
          const status = e.cad_rebase(p, n, index, parent, out, 10, mate ?? items[index]?.mate ?? 0, source)
          if (status) throw new Error(errors[status])
          const [x, y, z, angle, kind, driver, drive_zero, reset, angle_x, angle_y] = new Float64Array(
            e.memory.buffer,
            out,
            10,
          )
          // A patch must explicitly clear old keys on detach or a change of type.
          const saved = mateFields.filter((k) => Object.hasOwn(items[index], k))
          return {
            x,
            y,
            z,
            angle,
            parent,
            ...(items[index].component === undefined ? {} : { component: items[index].component }),
            ...(items[index].appearance === undefined ? {} : { appearance: items[index].appearance }),
            ...(angle_x || items[index].angle_x !== undefined ? { angle_x } : {}),
            ...(angle_y || items[index].angle_y !== undefined ? { angle_y } : {}),
            ...(items[index].dynamics
              ? { dynamics: reset ? undefined : structuredClone(items[index].dynamics) }
              : {}),
            ...Object.fromEntries(saved.map((k) => [k, reset ? undefined : items[index][k]])),
            ...(kind ? { mate: kind } : {}),
            ...(driver ? { driver, drive_zero } : {}),
          }
        }),
      ),
    mass: e.cad_mass,
    units: (v: number, toMM: boolean) => e.cad_units(v, Number(toMM)),
    constraintSeed: (f: Feature) => pointQuery(f, e.cad_constraint_seed),
    motionLink(items: Instance[], index: number, driver = 0, source = 0, target = 0): Partial<Instance> {
      if (![index, driver, source, target].every((n) => n === n >>> 0)) throw new Error(errors[72])
      return json(items, (p, n) =>
        buffer(64, (out) => {
          const status = e.cad_motion_link(p, n, index, driver, source, target, out, 8)
          if (status) throw new Error(errors[status])
          const [id, from, to, ratio, zero, spin, travel, cross_travel] = new Float64Array(
            e.memory.buffer,
            out,
            8,
          )
          return {
            driver: id || undefined,
            link_source: from || undefined,
            link_target: to || undefined,
            ratio: id ? ratio : undefined,
            drive_zero: id ? zero : undefined,
            spin: spin || items[index].spin !== undefined ? spin : undefined,
            travel: travel || items[index].travel !== undefined ? travel : undefined,
            cross_travel: cross_travel || items[index].cross_travel !== undefined ? cross_travel : undefined,
          }
        }),
      )
    },
    placements(instances: Instance[], spatial = false): number[] {
      const size = instances.length * (spatial ? 6 : 4)
      return json(instances, (p, n) =>
        buffer(Math.max(8, 8 * size), (out) => {
          const status = e.cad_placements(p, n, out, size)
          if (status) throw new Error(errors[status])
          return Array.from(new Float64Array(e.memory.buffer, out, size))
        }),
      )
    },
    plateJoints(doc: Project, settings: PlateJointOptions, linked: number[] = []) {
      return json({ doc, settings, linked }, (p, n) =>
        buffer(16384, (out) => {
          const write = (addr: number, size: number) => e.cad_plate_joints(p, n, addr, size)
          const count = write(out, 16384)
          if (count < 0)
            throw new Error('Check the joint dimensions and enter whole numbers for counts and the seed.')
          const data = count > 16384 ? result(count, write) : new Uint8Array(e.memory.buffer, out, count)
          const plan: {
            tabs: number
            edits: { component: number; tools: Partial<Feature>[] }[]
            error: string
          } = JSON.parse(new TextDecoder().decode(data))
          if (plan.error) throw new Error(plan.error)
          return plan
        }),
      )
    },
    instancePattern(instances: Instance[], settings: InstancePattern): Instance[] {
      return json({ ...settings, instances }, (p, n) =>
        buffer(4096, (out) => {
          const write = (at: number, size: number) => e.cad_instance_pattern(p, n, at, size)
          const count = write(out, 4096)
          if (count < 0) throw new Error(errors[-count])
          const data = count > 4096 ? result(count, write) : new Uint8Array(e.memory.buffer, out, count)
          const copies: Instance[] = JSON.parse(new TextDecoder().decode(data))
          const { component, appearance } = instances[settings.source]
          for (const copy of copies) {
            if (component !== undefined) copy.component = component
            if (appearance !== undefined) copy.appearance = appearance
          }
          return copies
        }),
      )
    },
    parameterValues,
    resolveParameters,
    curvePaths(features: Feature[]): { index: number; vertices: number[] }[] {
      if (!features.some((f) => (f.datum >= 22 && f.datum <= 26) || f.datum === 62 || openSketch(f.datum)))
        return []
      return JSON.parse(new TextDecoder().decode(curveBytes(features, 0)))
    },
    continuity(
      features: Feature[],
      first: number,
      side: number,
      second: number,
      target: number,
      reverse = false,
    ): EdgeComparison {
      const unavailable = 'Choose valid edges on two different active sheets.'
      if (![first, side, second, target].every((x) => Number.isInteger(x) && x >= 0 && x <= 0xffffffff))
        throw new Error(unavailable)
      return json(features, (p, n) =>
        buffer(1024, (out) => {
          const write = (at: number, size: number) =>
            e.cad_sheet_continuity(p, n, first, side, second, target, +reverse, at, size)
          const count = write(out, 1024)
          if (count < 0) throw new Error('Continuity is undefined at a singular point on the edge.')
          if (!count) throw new Error(unavailable)
          const bytes = count > 1024 ? result(count, write) : new Uint8Array(e.memory.buffer, out, count)
          return JSON.parse(new TextDecoder().decode(bytes))
        }),
      )
    },
    curvature(features: Feature[], index: number, u: number, v = 0.5): CurvatureReport {
      const unavailable = 'Choose an active open guide or linked surface.'
      if (!Number.isInteger(index) || index < 0 || index >= features.length) throw new Error(unavailable)
      return json(features, (p, n) =>
        buffer(2048, (out) => {
          const write = (at: number, size: number) => e.cad_feature_curvature(p, n, index, u, v, at, size)
          const count = write(out, 2048)
          if (count === -1) throw new Error('Enter parameter values between 0 and 1.')
          if (count === -2) throw new Error('Outside the retained surface. Try another U or V.')
          if (count === -3) throw new Error('Curvature is undefined here. Choose a smooth location.')
          if (count <= 0) throw new Error(unavailable)
          const bytes = count > 2048 ? result(count, write) : new Uint8Array(e.memory.buffer, out, count)
          return JSON.parse(new TextDecoder().decode(bytes))
        }),
      )
    },
    curveDxf(features: Feature[], index: number) {
      if (!Number.isInteger(index) || index < 0 || index >= features.length) throw new Error(errors[98])
      return curveBytes(features, index + 1)
    },
    resolveSketches(features: Feature[]): Feature[] {
      features = resolveParameters(features)
      if (!features.some((f) => f.sketch_op || (f.sketch && f.profiles?.length))) return features
      const rows = json(features, (p, n) =>
        buffer(8192, (out) => {
          const write = (at: number, size: number) => e.cad_resolve_sketches(p, n, at, size)
          const count = write(out, 8192)
          if (count < 0) throw new Error(errors[-count % 100])
          const data = count > 8192 ? result(count, write) : new Uint8Array(e.memory.buffer, out, count)
          return JSON.parse(new TextDecoder().decode(data)) as (Partial<Feature> & { index: number })[]
        }),
      )
      const resolved = features.slice()
      for (const { index, ...profile } of rows) resolved[index] = { ...features[index], ...profile }
      return resolved
    },
    bodyReport(
      features: Feature[],
    ): { id: number; source: number; volume: number; area: number; centroid: Vector }[] {
      return json(features, (p, n) =>
        buffer(2048, (out) => {
          const write = (at: number, size: number) => e.cad_body_report(p, n, at, size)
          const count = write(out, 2048)
          if (count <= 0) throw new Error(errors[-count % 100] || 'Cannot evaluate the bodies in this part.')
          const bytes = count > 2048 ? result(count, write) : new Uint8Array(e.memory.buffer, out, count)
          return JSON.parse(new TextDecoder().decode(bytes))
        }),
      )
    },
    timeline(
      doc: Project,
      ids: number[],
      options: {
        after?: number
        folder?: string
        clipboard?: { features: Feature[]; sameTab: boolean }
        offset?: Vector
      } = {},
    ) {
      const { clipboard, after = 0, folder, offset } = options
      const features = clipboard?.features ?? doc.features
      let shared = 0
      if (clipboard?.sameTab) {
        while (
          shared < Math.min(features.length, doc.features.length) &&
          JSON.stringify(features[shared]) === JSON.stringify(doc.features[shared])
        )
          shared++
      }
      const payload = {
        features,
        ids,
        after,
        paste: !!clipboard,
        destination: clipboard ? doc.features.map((row) => row.parameters ?? '') : [],
        destination_bodies: clipboard ? doc.features.map((row) => row.body_id ?? 0) : [],
        count: doc.features.length,
        shared,
        ...offset,
      }
      const bytes = json(payload, (p, n) =>
        result(1024 * 1024, (ptr, size) => e.cad_timeline(p, n, ptr, size)),
      )
      const plan: {
        order: number[]
        links: number[]
        patches: Partial<Feature>[]
        selected: number
        error: string
      } = JSON.parse(new TextDecoder().decode(bytes))
      if (plan.error) throw new Error(plan.error)
      const next = structuredClone(doc)
      const block = plan.order.map((id, i) => {
        const row = Object.assign(structuredClone(features[id - 1]), plan.patches[i])
        if (clipboard) delete row.cam_id
        if (folder && ids.includes(id)) row.folder = folder
        return row
      })
      if (!clipboard) remapMetadata((id) => plan.links[id], next.configurations, next.drawing_sheets)
      next.features = clipboard ? next.features.concat(block) : block
      next.features = resolveParameters(next.features)
      return { doc: next, index: plan.selected - 1 }
    },
    autoConstrain(
      features: Feature[],
      index: number,
      options: { distance?: number; angle?: number; groups?: number } = {},
    ): AutoConstraintResult {
      if (!Number.isInteger(index) || index < 0 || index >= features.length) throw new Error(errors[35])
      return json({ ...options, features, index }, (p, n) =>
        buffer(8192, (out) => {
          const write = (at: number, size: number) => e.cad_auto_constrain(p, n, at, size)
          const count = write(out, 8192)
          if (count < 0) throw new Error(errors[-count % 100])
          const data = count > 8192 ? result(count, write) : new Uint8Array(e.memory.buffer, out, count)
          return JSON.parse(new TextDecoder().decode(data))
        }),
      )
    },
    analyzeSketch: (path: Feature['path'], constraints: Feature['constraints'] = []): SketchReport =>
      json({ path, constraints }, (p, n) =>
        sketchReport((out, size) => e.cad_analyze_sketch(p, n, out, size)),
      ),
    analyzeSketchLink(features: Feature[], index: number): SketchReport {
      if (!Number.isInteger(index) || index < 0 || index >= features.length) throw new Error(errors[35])
      return json(resolveParameters(features), (p, n) =>
        sketchReport((out, size) => e.cad_analyze_sketch_link(p, n, index, out, size)),
      )
    },
    analyzeSpline(features: Feature[], index: number): SketchReport {
      if (!Number.isInteger(index) || index < 0 || index >= features.length) throw new Error(errors[35])
      return json(resolveParameters(features), (p, n) =>
        sketchReport((out, size) => e.cad_analyze_spline(p, n, index, out, size)),
      )
    },
    analyzeArc(features: Feature[], index: number): SketchReport {
      if (!Number.isInteger(index) || index < 0 || index >= features.length) throw new Error(errors[35])
      return json(resolveParameters(features), (p, n) =>
        sketchReport((out, size) => e.cad_analyze_arc(p, n, index, out, size)),
      )
    },
    solveSketch: (path: Feature['path'], constraints: Feature['constraints'] = []) =>
      pointQuery({ path, constraints }, e.cad_solve_sketch),
    turnAxis: (f: Feature) => json(f, e.cad_turn_axis),
    outline: (f: Feature, z: number) =>
      json(f, (p, n) =>
        buffer(outlineCapacity(f) * 8, (out) => {
          const count = e.cad_outline(p, n, z, out, outlineCapacity(f))
          if (!count) throw new Error('Invalid sketch profile.')
          return new Float64Array(e.memory.buffer, out, count).slice()
        }),
      ),
    outlines: (f: Feature, z: number) =>
      json(f, (p, n) => {
        // One count followed by equal-length, independent XYZ contours.
        const capacity = 1 + outlineCapacity(f) * (f.nx === 1 && f.ny === 1 ? 1 : 64)
        return buffer(capacity * 8, (out) => {
          const length = e.cad_outlines(p, n, z, out, capacity)
          if (!length || length > capacity) throw new Error('Invalid sketch profile.')
          const values = new Float64Array(e.memory.buffer, out, length)
          const count = values[0]
          const stride = (length - 1) / count
          if (!Number.isInteger(stride) || stride % 3) throw new Error('Invalid sketch outlines.')
          return Array.from({ length: count }, (_, i) => values.slice(1 + i * stride, 1 + (i + 1) * stride))
        })
      }),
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
    obj: (part: Part) => solidFile(part, 'obj'),
    iges(part: Pick<Part, 'mesh' | 'assembly'>) {
      const source = exactSources.get(part)
      const spline = source?.history ? igesSurface(source.data, 0xffffffff) : null
      return spline ?? solidFile(part, 'iges')
    },
    glb: (part: Part) => solidFile(part, 'glb'),
    '3mf': (part: Part) => solidFile(part, '3mf'),
    stl: (part: Part) => solidFile(part, 'stl'),
    facetedStep: (part: Part) => solidFile(part, 'step'),
    step,
    boundary: (part: Part): PlanarBoundary =>
      JSON.parse(new TextDecoder().decode(solidFile(part, 'boundary'))),
    snap: e.cad_snap,
    distance: e.cad_distance,
    exportBody: ({ name, material, features }: Project, body: number, format: string) =>
      json({ name, material, features, body, format }, (p, n) =>
        sendBytes(new TextEncoder().encode(new Date().toISOString()), (stamp, len) => {
          const write = (out: number, size: number) => e.cad_body_export(p, n, stamp, len, out, size)
          const count = write(0, 0)
          if (!count) throw new Error('Choose an active body and a supported export format.')
          return result(count, write)
        }),
      ),
    assembly3mf: ({ name, material, features, components, instances }: Project) =>
      json({ name, material, features, components, instances }, (p, n) => {
        const write = (out: number, size: number) => e.cad_assembly_3mf(p, n, out, size)
        const count = write(0, 0)
        if (!count)
          throw new Error('Unable to export a 3MF assembly. Check names, component count and mesh contacts.')
        return result(count, write)
      }),
    assemblyStep: ({ name, material, features, components, instances }: Project) =>
      json({ name, material, features, components, instances }, (p, n) =>
        sendBytes(new TextEncoder().encode(new Date().toISOString()), (stamp, len) => {
          const write = (out: number, size: number) => e.cad_assembly_step(p, n, stamp, len, out, size)
          const count = write(0, 0)
          if (!count)
            throw new Error('Unable to export this STEP assembly. Check active parts and their placements.')
          return result(count, write)
        }),
      ),
    importStepAssembly: (bytes: Uint8Array) =>
      importDocument(
        bytes,
        e.cad_import_step_assembly,
        'Unable to open this STEP assembly. Choose a supported product hierarchy, or use Open for a flat model.',
        stepAssemblyLimit,
      ),
    importObj: (bytes: Uint8Array) =>
      importDocument(
        bytes,
        e.cad_import_obj,
        'Invalid or unsupported OBJ. Choose a closed mesh in millimeters up to 3 MB.',
        objInputLimit,
      ),
    importIges: (bytes: Uint8Array) =>
      importDocument(
        bytes,
        e.cad_import_iges,
        'Invalid or unsupported IGES. Choose a supported spline surface, sewn shell, primitive or planar solid up to 30 MB.',
        igesInputLimit,
      ),
    importGlb: (bytes: Uint8Array) =>
      importDocument(
        bytes,
        e.cad_import_glb,
        'Invalid or unsupported GLB. Choose a closed binary glTF mesh up to 1 MB.',
      ),
    import3mf: (bytes: Uint8Array) =>
      importDocument(
        bytes,
        e.cad_import_3mf,
        'Invalid or unsupported 3MF. Choose a closed model up to 6 MB.',
        mfInputLimit,
      ),
    importStl: (bytes: Uint8Array) =>
      importDocument(
        bytes,
        e.cad_import_stl,
        'Unsupported or invalid STL file. Choose a closed mesh in millimeters up to 2.25 MB for binary or 1 MB for text.',
        stlInputLimit,
      ),
    importStep: (bytes: Uint8Array) =>
      importDocument(
        bytes,
        e.cad_import_step,
        'Unsupported or invalid STEP file. Choose a supported prism, machined part, turned part, planar sheet or spline sheet in SI units.',
        stepInputLimit,
      ),
    airfoil(input: {
      text: string
      name: string
      chord: number
      format?: number
      pivot?: number
      x?: number
      y?: number
      angle?: number
      plane?: number
      flip?: boolean
      tolerance?: number
      deviation?: number
    }): Partial<Feature> {
      return json(input, (p, n) =>
        buffer(32768, (ptr) => {
          const size = e.cad_airfoil(p, n, ptr, 32768)
          if (!size)
            throw new Error(
              'Cannot form a closed airfoil. Check the coordinates, format, chord and point tolerances. The sketch can hold up to 96 corners.',
            )
          return JSON.parse(new TextDecoder().decode(new Uint8Array(e.memory.buffer, ptr, size)))
        }),
      )
    },
    importSvg: (bytes: Uint8Array) =>
      importDocument(
        bytes,
        e.cad_import_svg,
        'Unsupported or invalid SVG. Choose one simple profile or open guide without styles or extra artwork.',
      ),
    importDxf: (bytes: Uint8Array) =>
      importDocument(
        bytes,
        e.cad_import_dxf,
        'Unsupported or invalid DXF. Choose one planar circle, polyline, line, arc or cubic spline.',
      ),
    patchWires(features: Feature[]): {
      index: number
      nu: number
      nv: number
      trimmed: boolean
      wire_sizes: number[]
      traces: number[][]
    }[] {
      if (!features.some((row) => linkedSheet(row.datum))) return []
      return json(features, (p, n) =>
        buffer(65536, (out) => {
          const write = (at: number, size: number) => e.cad_patch_wires(p, n, at, size)
          const count = write(out, 65536)
          if (!count) throw new Error(errors[55])
          const data = count > 65536 ? result(count, write) : new Uint8Array(e.memory.buffer, out, count)
          return JSON.parse(new TextDecoder().decode(data))
        }),
      )
    },
    planarSheets(features: Feature[]): { index: number; vertices: number[]; area: number }[] {
      if (!features.some((row) => row.datum === 21)) return []
      return json(features, (p, n) =>
        buffer(8192, (out) => {
          const write = (at: number, size: number) => e.cad_planar_sheets(p, n, at, size)
          const count = write(out, 8192)
          if (!count) throw new Error(errors[93])
          const data = count > 8192 ? result(count, write) : new Uint8Array(e.memory.buffer, out, count)
          return JSON.parse(new TextDecoder().decode(data))
        }),
      )
    },
    sheetIges(features: Feature[], index: number) {
      if (!Number.isInteger(index) || index < 0 || index >= features.length) throw new Error(errors[93])
      const bytes = igesSurface(new TextEncoder().encode(JSON.stringify(features)), index)
      if (!bytes) throw new Error('Unable to export the spline support and its trim boundaries to IGES.')
      return bytes
    },
    sheetStep(features: Feature[], index: number) {
      if (!Number.isInteger(index) || index < 0 || index >= features.length) throw new Error(errors[93])
      return json(features, (p, n) =>
        sendBytes(new TextEncoder().encode(new Date().toISOString()), (stamp, len) => {
          const write = (out: number, size: number) => e.cad_planar_step(p, n, index, stamp, len, out, size)
          const size = write(0, 0)
          if (!size) throw new Error(errors[93])
          return result(size, write)
        }),
      )
    },
    developedDxf: (features: Feature[]) =>
      json(features, (p, n) =>
        result(1024 * 1024, (out, size) => {
          const bytes = e.cad_developed_dxf(p, n, out, size)
          if (!bytes)
            throw new Error(
              'Use plain through cuts contained in one flat wall of the sheet metal channel. Keep cuts clear of bends and edges.',
            )
          return bytes
        }),
      ),
    bendCsv: (features: Feature[], index: number) => sheetBytes(features, index, e.cad_bend_csv),
    recognizeSheet(features: Feature[]): SheetStock {
      return json(features, (p, n) => {
        const write = (at: number, size: number) => e.cad_recognize_sheet(p, n, at, size)
        const length = write(0, 0)
        if (!length || length > 1000000)
          throw new Error(
            'Choose one flat rectangular plate of uniform thickness with only through holes, slots or windows, or an uncut channel with one or two constant-radius bends.',
          )
        return JSON.parse(new TextDecoder().decode(result(length, write)))
      })
    },
    weldment(features: Feature[], index: number, material = 'Aluminum'): WeldReport {
      return JSON.parse(new TextDecoder().decode(weldmentBytes(features, index, material, 0)))
    },
    weldmentStep(features: Feature[], index: number, piece: number) {
      if (!piece) throw new Error('Choose a numbered piece.')
      return weldmentBytes(features, index, 'Aluminum', piece)
    },
    sheetStock(features: Feature[], index: number): SheetStock {
      return JSON.parse(new TextDecoder().decode(sheetBytes(features, index, e.cad_sheet_stock)))
    },
    svg: (f: Feature) => json(f, (p, n) => result(1024 * 1024, (out, size) => e.cad_svg(p, n, out, size))),
    patternSvg: (features: Feature[]) =>
      json(features, (p, n) => result(1024 * 1024, (out, size) => e.cad_pattern_svg(p, n, out, size))),
    patternDxf: (features: Feature[]) =>
      json(features, (p, n) => result(1024 * 1024, (out, size) => e.cad_pattern_dxf(p, n, out, size))),
    dxf: (f: Feature) => json(f, (p, n) => result(1024 * 1024, (out, size) => e.cad_dxf(p, n, out, size))),
  }
}
export type Engine = Awaited<ReturnType<typeof startEngine>>

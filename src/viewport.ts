import './origin.css'
import { dimensionArrow, type DimensionHandle } from './dimension-handle'
import * as T from 'three'
import { paintCam, type CamOverlay } from './cam-overlay'
import { render as workbench } from './panels'
import { additive, areaPicks, type Pick, type ScreenPoint } from './selection'
import { contact, createRenderer, displayMesh, grid, metal, materialTint } from './solid'
import { viewCube, dimension, dimensions, sketchAnchor, worldOrigin, type ProjectPoint } from './overlays'
import { splitRegions, type Part, type Engine, type ModelEdge, type Frame, type FaceRef } from './engine'
import { feature, type Project, type Feature } from './project'

const V = T.Vector3
const rad = Math.PI / 180
// The kernel supplies the axes. These matrices are only for drawing and cursor projection.
function screenBasis(frame: Frame) {
  return new T.Matrix4()
    .makeBasis(new V(...frame.u), new V(...frame.v), new V(...frame.normal))
    .setPosition(...(frame.origin as [number, number, number]))
}
function svgText(s: string) {
  return s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

const views: Record<string, number[]> = {
  Isometric: [34, 34],
  Dimetric: [20.705, 19.471],
  Trimetric: [25, 38],
  Top: [0, 90],
  Front: [0, 0],
  Right: [90, 0],
  Back: [180, 0],
  Left: [-90, 0],
  Bottom: [0, -90],
}
const darkLighting = new V(0.86, 0.837, 0.83)
type Tool = 'Box' | 'Lasso' | 'Select' | 'Measure' | 'Sketch' | 'Hole'
// A native mouse sequence can arrive without a matching PointerEvent.
type ViewInput = MouseEvent & { pointerType?: string; pointerId?: number }
type Interaction = {
  select(i: number, edge?: ModelEdge, add?: boolean, face?: number): void
  touchDrag(x: number, startX: number): boolean
  panDrag(dx: number): void
  area(picks: Pick[], add: boolean): void
  create(f: Partial<Feature>): void
  report(s: string): void
  context(e: MouseEvent, id: number, edge?: ModelEdge, kind?: string, face?: number): void
}
const get = (id: string) => document.getElementById(id)!

export class Viewport {
  canvas = get('scene') as HTMLCanvasElement
  renderer = createRenderer(this.canvas)
  camPick?: (i: number) => void
  camOverlay?: CamOverlay
  scene = new T.Scene()
  depth = new T.WebGLRenderTarget(1, 1, { depthTexture: new T.DepthTexture(1, 1) })
  depthMaterial = new T.MeshDepthMaterial()
  camera = new T.OrthographicCamera()
  grid = grid()
  private palette?: boolean
  private axes = [new T.Color(), new T.Color(), new T.Color()]
  dimension?: DimensionHandle
  referenceSheets = Array.from({ length: 3 }, () => {
    const face = new T.Mesh(
      new T.PlaneGeometry(2, 2),
      new T.MeshBasicMaterial({
        side: T.DoubleSide,
        transparent: true,
        opacity: 0.07,
        depthWrite: false,
      }),
    )
    const border = new T.LineSegments(
      new T.EdgesGeometry(face.geometry),
      new T.LineBasicMaterial({ transparent: true, opacity: 0.76, depthWrite: false }),
    )
    face.add(border)
    return Object.assign(face, { border })
  })
  solid = new T.Mesh(new T.BufferGeometry(), metal())
  line = new T.LineSegments(new T.BufferGeometry(), new T.LineBasicMaterial({ transparent: true }))
  shadow?: ReturnType<typeof contact>
  display?: ReturnType<typeof displayMesh>
  part: Part | null = null
  project!: Project
  private resolvedProfiles: (Feature & { corner_indices?: number[]; region_keys?: number[] })[] = []
  regionKeys(profile?: number) {
    return profile ? this.resolvedProfiles[profile - 1]?.region_keys : undefined
  }
  engine: Engine
  actions: Interaction
  assembly = false
  hidden = new Set<number>()
  revealed = new Set<number>()
  partHidden = false
  center = false
  previousPose?: ReturnType<Viewport['pose']>
  pose() {
    return {
      angle: this.angle,
      elevation: this.elevation,
      normal: this.normalFrame,
      view: this.view,
      zoom: this.zoom,
      target: this.target.clone(),
      extent: { ...this.extent },
    }
  }
  restore(p = this.previousPose) {
    if (!p) return false
    this.previousPose = this.pose()
    this.angle = p.angle
    this.elevation = p.elevation
    this.normalFrame = p.normal
    this.view = p.view
    this.zoom = p.zoom
    this.target.copy(p.target)
    this.extent = { ...p.extent }
    this.request()
    return true
  }
  resetVisibility() {
    this.partHidden = false
    this.hidden.clear()
    this.revealed.clear()
  }
  concealed(i: number) {
    if (this.hidden.has(i)) return true
    if (this.assembly || this.revealed.has(i)) return false
    if (this.patchWires.has(i))
      return this.project.features.some(
        (f, j) =>
          (!f.hidden && f.shell_kind === 16 && f.profiles?.includes(i + 1)) ||
          (this.patchWires.has(j) &&
            (((f.datum === 34 || f.datum === 38 || f.datum === 64) && f.profiles?.includes(i + 1)) ||
              ([43, 45, 48, 49, 50, 51, 55].includes(f.datum) && f.profiles?.[0] === i + 1))),
      )
    if (this.project.features[i]?.datum === 21)
      return this.project.features.some(
        (f) =>
          !f.hidden &&
          ((f.shell_kind === 15 && f.reference === i + 1) ||
            (f.shell_kind === 16 && f.profiles?.includes(i + 1))),
      )
    return (
      !!this.project.features[i]?.sketch &&
      this.project.features.some(
        (f) =>
          !f.hidden &&
          (f.profile === i + 1 || f.profiles?.includes(i + 1) || (f.datum === 21 && f.reference === i + 1)),
      )
    )
  }
  zoomSelection() {
    const points = new T.Box3()
    const vertex = new V()
    const include = (buffer: ArrayLike<number>, i: number) =>
      points.expandByPoint(vertex.fromArray(buffer, i))
    const index = this.selected
    const profile = this.profiles.get(index)
    const patch = this.patchWires.get(index)
    const curve = this.curves.get(index)
    if (patch) {
      for (const line of patch) for (let i = 0; i < line.length; i += 3) include(line, i)
    } else if (curve) {
      for (let i = 0; i < curve.length; i += 3) include(curve, i)
    } else if (profile) {
      for (const line of profile) for (let i = 0; i < line.length; i += 3) include(line, i)
    } else if (this.display) {
      const positions = this.display.geometry.getAttribute('position')
      this.display.sources.forEach((owner, i) => {
        if (owner === index) include(positions.array, i * 3)
      })
    }
    if (points.isEmpty()) return false
    this.previousPose = this.pose()
    points.getCenter(this.target)
    const span = Math.max(1, points.getSize(vertex).length())
    this.extent = { x: span, y: span }
    this.zoom = 1
    this.request()
    return true
  }
  plane = false
  sketchRef = -1
  showPlanes = false
  onSketch = false
  private sketchFace?: number
  setSketchMode(active: boolean, support?: FaceRef) {
    this.onSketch = active
    let key: number | undefined
    if (active && support) {
      for (const [id, { face }] of this.frames) {
        if (face?.owner === support.owner && face.code === support.code) {
          key = id
          break
        }
      }
    }
    if (this.sketchFace === key) return
    this.sketchFace = key
    this.highlightPicks()
  }
  frames = new Map<number, Frame>()
  normalFrame?: Frame
  inspecting = false
  editing = false
  waitingEdge = false
  pickingAxis = false
  pickingProfile = false
  finishEdges?: ModelEdge[]
  referenceEdges: ModelEdge[] = []
  chosenEdge?: ModelEdge
  hotEdge?: ModelEdge
  patchGrids: { index: number; nu: number; nv: number; trimmed: boolean; wire_sizes: number[] }[] = []
  patchWires = new Map<number, number[][]>()
  curves = new Map<number, number[]>()
  profiles = new Map<number, Float64Array[]>()
  picks: Pick[] = []
  faceKey(patch = this.picks.at(-1)?.face) {
    if (this.assembly || patch == null) return
    const key = this.part?.mesh.faceKeys[patch]
    if (key && this.frames.get(key)?.face) return key
  }
  get selected() {
    return this.picks.at(-1)?.id ?? -1
  }
  set selected(id: number) {
    this.setPicks(id === -1 ? [] : [{ id }])
  }
  setPicks(picks: Pick[]) {
    this.picks = picks
    this.chosenEdge = picks.at(-1)?.edge
    this.highlightPicks()
  }
  private highlightPicks() {
    if (!this.display) return
    const { picks, sketchFace } = this
    const { sources, patches, highlight } = this.display
    const rows = new Set(picks.filter((p) => !p.edge && p.face == null).map((p) => p.id))
    const faces = new Set(picks.map((p) => p.face))
    const all = rows.has(-2)
    for (let i = 0; i < patches.length; i++) {
      const on = all || rows.has(sources[i * 3]) || faces.has(patches[i])
      const support = sketchFace != null && this.part?.mesh.faceKeys[i] === sketchFace
      highlight.array.fill(on ? 1 : support ? 2 : 0, i * 3, i * 3 + 3)
    }
    highlight.needsUpdate = true
  }
  get selectingArea() {
    return this.mode === 'Box' || this.mode === 'Lasso'
  }
  marquee: ScreenPoint[] = []
  private marqueeKind = ''
  cancelDrag!: () => void
  mode: Tool = 'Select'
  shape = 0
  view = 'Isometric'
  snap = true
  dims = true
  showGrid = true
  style = 'Shaded + edges'
  pitch = 1
  angle = 34
  elevation = 34
  target = new V()
  size = 120
  scale = 1
  zoom = 1
  width = 1
  height = 1
  points: T.Vector3[] = []
  cursor?: T.Vector3
  extent = { x: 160, y: 95 }
  scheduled = false
  constructor(engine: Engine, actions: Interaction) {
    this.engine = engine
    this.actions = actions
    this.scene.add(this.solid, this.line, this.grid, ...this.referenceSheets)
    this.camera.up.set(0, 0, 1)
    this.installInput()
    new ResizeObserver(() => this.resize()).observe(this.canvas)
  }
  show(project: Project, part: Part | null, selected: number, fit: boolean) {
    this.chosenEdge = undefined
    this.hoverEdge()
    this.project = project
    this.frames = part?.frames ?? this.engine.frames
    this.profiles.clear()
    this.patchWires.clear()
    this.patchGrids = []
    if (!this.assembly)
      for (const { index, nu, nv, trimmed, wire_sizes, traces } of this.engine.patchWires(project.features)) {
        this.patchWires.set(index, traces)
        this.patchGrids.push({ index, nu, nv, trimmed, wire_sizes })
      }
    this.curves.clear()
    if (!this.assembly)
      for (const path of this.engine.curvePaths(project.features)) this.curves.set(path.index, path.vertices)
    this.resolvedProfiles = this.assembly ? [] : this.engine.resolveSketches(project.features)
    if (!this.assembly)
      this.resolvedProfiles.forEach((f, i) => {
        const frame = this.frames.get(i)
        if (f.sketch && !f.hidden && frame && !frame.error) {
          // The source wires are already transformed to world coordinates.
          if (f.profiles?.length) {
            this.profiles.set(
              i,
              f.profiles.flatMap((key) => this.profiles.get(key - 1) ?? []),
            )
            return
          }
          const loops = this.engine.outlines(f, 0)
          const m = screenBasis(frame)
          for (const line of loops)
            for (let j = 0; j < line.length; j += 3)
              new V().fromArray(line, j).applyMatrix4(m).toArray(line, j)
          this.profiles.set(i, loops)
        }
      })
    if (!this.assembly)
      for (const sheet of this.engine.planarSheets(project.features))
        this.profiles.set(sheet.index, [new Float64Array(sheet.vertices)])
    this.part = part
    this.line.geometry.dispose()
    this.solid.geometry.dispose()
    if (this.shadow) {
      this.scene.remove(this.shadow)
      this.shadow.geometry.dispose()
      this.shadow.material.map?.dispose()
      this.shadow.material.dispose()
      this.shadow = undefined
    }
    this.display = undefined
    if (part) {
      const regions = splitRegions(part, project.features)
      const d = (this.display = displayMesh(part, this.assembly ? this.hidden : undefined, regions))
      this.solid.geometry = d.geometry
      this.line.geometry = d.edgeGeometry
      this.size = Math.max(...part.box.max.map((v, i) => v - part.box.min[i]))
      this.shadow = contact(part, this.size)
      this.scene.add(this.shadow)
    } else this.size = 120
    this.selected = selected
    this.points = []
    this.setHover(-1)
    if (fit) this.fit()
    else this.request()
  }
  resize() {
    this.width = this.canvas.clientWidth || 1
    this.height = this.canvas.clientHeight || 1
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.setSize(this.width, this.height, false)
    this.depth.setSize(this.canvas.width, this.canvas.height)
    this.fitScale()
    this.request()
  }
  // Reserve the bottom sheet on phones when framing a live preview.
  bottomInset() {
    return (this.editing || this.inspecting) && matchMedia('(max-width: 560px)').matches
      ? this.height * 0.4
      : 0
  }
  // At intermediate widths the panel is still beside the drawing. Keep
  // the target centered in the remaining space, even when drawing a sketch.
  private sideInset() {
    if (!(this.editing || this.inspecting) || this.bottomInset()) return 0
    if (this.width <= 700) return 260
    if (this.inspecting || ((this.part || this.profiles.size) && !this.onSketch)) return 200
    return 0
  }
  // Screen position of the camera target, shared by projection and cursor zoom.
  cameraCenter(): ScreenPoint {
    const gutter = this.sideInset() / 2
    const inset = (this.part ? Math.min(7, this.height * 0.01) : 0) + this.bottomInset() / 2
    return [this.width / 2 + gutter, this.height / 2 - inset]
  }
  fitScale() {
    const { width: w, height: h } = this
    const sideInset = this.sideInset()
    const available = w - sideInset
    let width =
      (this.editing || this.inspecting) && !this.bottomInset()
        ? Math.max(w - 400, available * 0.72)
        : available * 0.72
    if (this.editing && sideInset) {
      const panel = get('properties')
      const space = (w + sideInset) / 2 - (panel.offsetLeft + panel.offsetWidth)
      // Leave room for the depth guide (29px), half its label (10.5px) and an 8px gap.
      width = Math.min(width, Math.max(1, 2 * (space - 48)))
    }
    const height = Math.min(h * 0.63, Math.max(h - 224, h * 0.46), (h - this.bottomInset()) * 0.78)
    this.scale = Math.min(width / this.extent.x, height / this.extent.y)
    if (this.part && this.showPlanes && !this.editing && !this.assembly)
      this.scale = Math.min(this.scale, (0.31 * Math.min(w, h)) / this.size)
  }
  fit() {
    const a = this.angle * rad,
      b = this.elevation * rad
    const right = new V(Math.cos(a), Math.sin(a), 0)
    const up = new V(-Math.sin(a) * Math.sin(b), Math.cos(a) * Math.sin(b), Math.cos(b))
    if (this.normalFrame) {
      right.fromArray(this.normalFrame.u)
      up.fromArray(this.normalFrame.v)
    }
    const part = this.part
    this.target.set(0, 0, 0)
    this.extent = { x: 160, y: 95 }
    if (!part && this.profiles.size && this.mode !== 'Sketch') {
      const bounds = new T.Box3().expandByPoint(new V())
      for (const loops of this.profiles.values())
        for (const line of loops)
          for (let i = 0; i < line.length; i += 3) bounds.expandByPoint(new V().fromArray(line, i))
      bounds.getCenter(this.target)
      const size = bounds.getSize(new V())
      this.extent = {
        x: Math.max(1, Math.abs(right.x) * size.x + Math.abs(right.y) * size.y + Math.abs(right.z) * size.z),
        y: Math.max(1, Math.abs(up.x) * size.x + Math.abs(up.y) * size.y + Math.abs(up.z) * size.z),
      }
    }
    if (part) {
      this.target
        .fromArray(part.box.min)
        .add(new V(...part.box.max))
        .multiplyScalar(0.5)
      const verts = part.mesh.vertProperties,
        pos = new V()
      const bounds = new T.Box2(),
        point = new T.Vector2()
      for (let i = 0; i < verts.length; i += 3) {
        pos.fromArray(verts, i).sub(this.target)
        bounds.expandByPoint(point.set(pos.dot(right), pos.dot(up)))
      }
      if (this.onSketch) {
        // Include both the projected world and sketch origins when fitting an offset part.
        const support = this.frames.get(this.sketchRef)
        for (const origin of [[0, 0, 0], support?.origin ?? []]) {
          if (!origin.length) continue
          pos.fromArray(origin).sub(this.target)
          bounds.expandByPoint(point.set(pos.dot(right), pos.dot(up)))
        }
      }
      const mid = bounds.getCenter(point)
      this.target.addScaledVector(right, mid.x).addScaledVector(up, mid.y)
      this.extent = bounds.getSize(point)
    }
    this.zoom = 1
    this.fitScale()
    this.request()
  }
  normal(index: number) {
    const frame = this.frames.get(index)
    if (!frame || frame.error) return this.orient('Top', true)
    if (index < 0) return this.orient(['Top', 'Front', 'Right'][-index - 1], true)
    this.normalFrame = frame
    const [x, y, z] = frame.normal
    this.angle = Math.atan2(x, -y) / rad
    this.elevation = Math.asin(T.MathUtils.clamp(z, -1, 1)) / rad
    this.view = 'Normal'
    this.fit()
    if (!this.part) this.target.fromArray(frame.origin)
    this.request()
  }
  orient(name: string, fit = false) {
    this.previousPose = this.pose()
    this.normalFrame = undefined
    this.view = name
    ;[this.angle, this.elevation] = views[name]
    if (fit) this.fit()
    this.request()
  }
  setTool(mode: Tool, shape = 0) {
    this.hoverEdge()
    this.mode = mode
    this.marquee = []
    this.canvas.classList.toggle('selecting-area', this.selectingArea)
    this.points = []
    this.cursor = undefined
    this.shape = shape
    this.coordinates()
    this.setHover(-1)
    this.canvas.style.cursor = mode === 'Select' ? 'default' : 'crosshair'

    this.request()
  }
  setHover(id: number) {
    const u = this.solid.material.uniforms.hover
    if (u.value !== id) {
      u.value = id
      this.request()
    }
  }
  request() {
    if (this.scheduled) return
    this.scheduled = true
    requestAnimationFrame(() => {
      this.scheduled = false
      this.render()
    })
  }
  render() {
    if (!this.project) return
    this.fitScale()
    const { width: w, height: h, camera: cam, angle, elevation, renderer: r, scene, part } = this
    const a = angle * rad,
      b = elevation * rad,
      px = this.zoom * this.scale
    const range = Math.max(this.size * 8, 1000)
    const dir = new V(Math.sin(a) * Math.cos(b), -Math.cos(a) * Math.cos(b), Math.sin(b))
    // Orbit can cross either pole. Grid and shadow visibility depend on
    // the actual viewing direction, even when the camera is upside down.
    const altitude = Math.asin(dir.z) / rad
    cam.position.copy(this.target).addScaledVector(dir, range / 2)
    cam.up.set(-Math.sin(a) * Math.sin(b), Math.cos(a) * Math.sin(b), Math.cos(b))
    if (this.normalFrame) cam.up.fromArray(this.normalFrame.v)
    cam.lookAt(this.target)
    const [cx, cy] = this.cameraCenter()
    Object.assign(cam, {
      left: -cx / px,
      right: (w - cx) / px,
      top: cy / px,
      bottom: (cy - h) / px,
      near: 0,
      far: range,
    })
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    const dark = document.documentElement.dataset.theme === 'dark'
    if (this.palette !== dark) {
      this.palette = dark
      const style = getComputedStyle(document.documentElement)
      // These shaders write display RGB directly, just like the sketch axes.
      const tint = (token: string) =>
        new T.Color().setStyle(style.getPropertyValue(token).trim()).convertLinearToSRGB()
      this.solid.material.uniforms.selectionColor.value.copy(tint('--accent'))
      this.grid.material.uniforms.gridColor.value.copy(tint('--muted'))
      this.axes.forEach((color, i) => {
        color.setStyle(style.getPropertyValue('--axis-' + 'xyz'[i]).trim())
        const sheet = this.referenceSheets[2 - i]
        sheet.material.color.copy(color)
        sheet.border.material.color.copy(color)
      })
    }
    const m = this.solid.material,
      u = m.uniforms
    const { components, instances, material } = this.project
    u.mixed.value = !!(part?.assembly && (components?.length || instances.some((row) => row.appearance)))
    if (u.mixed.value) {
      // Keep suppressed and hidden slots so owner IDs still match visible triangles.
      instances.forEach(({ component, appearance }, i) => {
        const finish = appearance ?? components?.[(component ?? 0) - 1]?.material ?? material
        const tint = u.occurrenceTint.value[i].fromArray(materialTint[finish])
        if (dark) tint.multiply(darkLighting)
      })
    } else {
      u.tint.value.fromArray(materialTint[material])
      if (dark) u.tint.value.multiply(darkLighting)
    }
    u.res.value.set(this.canvas.width, this.canvas.height)
    u.pixel.value = 1 / (px * r.getPixelRatio())
    u.range.value = range
    u.ao.value = this.size * 0.085
    this.solid.visible = !!part
    this.line.visible = this.grid.visible = false
    for (const sheet of this.referenceSheets) sheet.visible = false
    if (this.shadow) this.shadow.visible = false
    if (part && !this.partHidden && this.display?.sources.length) {
      scene.overrideMaterial = this.depthMaterial
      r.setRenderTarget(this.depth)
      r.render(scene, cam)
      r.setRenderTarget(null)
      scene.overrideMaterial = null
      u.depthMap.value = this.depth.depthTexture
      this.line.visible = this.style !== 'Shaded'
      this.line.material.color.setHex(dark ? (this.style === 'X-ray' ? 0xb8c8dc : 0x151a21) : 0x273343)
      this.line.material.opacity = this.style === 'X-ray' ? 0.52 : dark ? 0.88 : 0.69
      this.line.material.depthTest = this.style !== 'X-ray'
      this.line.renderOrder = 2
      this.solid.visible = this.style !== 'X-ray'
      if (this.shadow)
        this.shadow.visible = altitude > 1 && this.solid.visible && (!this.assembly || !this.hidden.size)
    } else this.solid.visible = false
    const g = this.grid
    const sketchFrame = this.onSketch ? this.frames.get(this.sketchRef) : undefined
    g.visible = (this.mode === 'Sketch' || this.showGrid) && (!!sketchFrame || Math.abs(altitude) > 0.3)
    g.scale.setScalar((Math.max(w, h) / px) * 200 + this.size * 4)
    g.rotation.set(0, 0, 0)
    g.position.set(0, 0, part?.box.min[2] ?? 0)
    if (sketchFrame) {
      g.position.fromArray(sketchFrame.origin)
      g.quaternion.setFromRotationMatrix(screenBasis(sketchFrame))
      g.visible = true
    }
    let spacing = 10
    while (spacing * px > 36) spacing /= 2
    while (spacing * px < 18) spacing *= 2
    // Grid coordinates follow the support, e.g. Front is X/Z and Right is Y/Z.
    const axisTint = (dir: number[]) => {
      const axis = dir.findIndex((value) => Math.abs(value) > 0.99999)
      return axis >= 0 ? this.axes[axis] : this.axes[2]
    }
    g.material.uniforms.uColor.value.copyLinearToSRGB(axisTint(sketchFrame?.u ?? [1, 0, 0]))
    g.material.uniforms.vColor.value.copyLinearToSRGB(axisTint(sketchFrame?.v ?? [0, 1, 0]))
    g.material.uniforms.pitch.value = spacing
    g.material.uniforms.sketch.value = !!sketchFrame
    g.material.uniforms.pixelRatio.value = r.getPixelRatio()
    g.material.uniforms.fade.value = sketchFrame ? 1 : Math.min(1, Math.abs(altitude) / 15)
    if (part && !this.assembly && !this.editing && (this.showPlanes || this.plane)) {
      this.referenceSheets.forEach((sheet, axis) => {
        const ref = -1 - axis
        const basis = this.frames.get(ref)
        if (!basis) return
        sheet.visible = true
        sheet.position.fromArray(basis.origin)
        sheet.quaternion.setFromRotationMatrix(screenBasis(basis))
        const size = 1.12 * this.size
        sheet.scale.set(size, size * 0.78, 1)
        sheet.material.opacity = this.plane && this.sketchRef === ref ? 0.17 : 0.06
      })
    }
    r.render(scene, cam)
    this.overlays()
    paintCam(this, this.camOverlay)
  }
  projectPoint: ProjectPoint = (point) => {
    const p = point.clone().project(this.camera)
    return [((p.x + 1) * this.width) / 2, ((1 - p.y) * this.height) / 2]
  }
  overlays() {
    const { part, project, projectPoint: pp, selected: i, points, mode } = this
    const f = this.assembly ? undefined : project.features[i]
    let svg = ''
    if (!this.assembly && mode !== 'Sketch' && !this.onSketch) {
      const drawPlane = (index: number, name: string, active: boolean, defaultPlane: boolean) => {
        const frame = this.frames.get(index)
        if (!frame || frame.error) return
        const mat = screenBasis(frame)
        const span = part ? this.size * (defaultPlane ? 1.12 : 0.8) : 62
        const h = part ? span * 0.78 : 40
        const pos = (x: number, y: number, z = 0) => pp(new V(x, y, z).applyMatrix4(mat))
        const path = [pos(-span, -h), pos(span, -h), pos(span, h), pos(-span, h)]
        const visible = path.filter(([x, y]) => x > 0 && x < this.width - 44 && y > 22 && y < this.height)
        const anchor = (visible.length ? visible : path).reduce((p, q) => (p[1] < q[1] ? p : q))
        const [x, y] = anchor
        const action = defaultPlane
          ? 'data-act="' + ['plane', 'front', 'right-view'][-index - 1] + '"'
          : 'data-act="feature" data-index="' + index + '"'
        const classes = [
          'datum',
          active ? 'picked' : '',
          part ? 'wire' : '',
          defaultPlane ? 'principal' : 'construction',
          this.editing ? 'passive' : '',
        ].join(' ')
        const sheet = this.patchWires.get(index)
        if (sheet) {
          const traces = sheet.map((line) => {
            const pts = []
            for (let j = 0; j < line.length; j += 3) {
              const [x, y] = pp(new V().fromArray(line, j))
              pts.push({ x, y })
            }
            return pts
          })
          const mark = workbench('patch-mark', { name, traces })
          svg += '<g class="' + classes + '" ' + action + '>' + mark + '</g>'
          return
        }
        const curve = this.curves.get(index)
        if (curve) {
          const projected = []
          for (let j = 0; j < curve.length; j += 3) {
            const [x, y] = pp(new V().fromArray(curve, j))
            projected.push({ x, y })
          }
          const mark = workbench('curve-mark', { name, projected })
          svg += '<g class="' + classes + '" ' + action + '>' + mark + '</g>'
          return
        }
        const kind = project.features[index]?.datum
        if (kind >= 3) {
          const length = span * (kind === 5 ? 0.32 : 0.8)
          const projected = [
            pos(0, 0),
            pos(length, 0),
            pos(0, length),
            pos(0, 0, length),
            pos(0, 0, -length),
          ].map(([x, y]) => ({ x, y }))
          const mark = workbench('reference-mark', { name, ready: active, tool_id: kind, projected })
          if (mark !== 'plane') {
            svg += '<g class="' + classes + '" ' + action + '>' + mark + '</g>'
            return
          }
        }
        svg +=
          '<g class="' +
          classes +
          '" ' +
          action +
          '><polygon points="' +
          path.join(' ') +
          '"/><text x="' +
          (x + 5) +
          '" y="' +
          (y - 6) +
          '">' +
          svgText(name) +
          '</text>'
        if (!defaultPlane && active) {
          const start = pos(0, 0),
            end = pos(0, 0, span * 0.45)
          const dx = end[0] - start[0],
            dy = end[1] - start[1]
          svg +=
            '<path d="M' +
            start +
            'L' +
            end +
            '"/><circle cx="' +
            start[0] +
            '" cy="' +
            start[1] +
            '" r="3"/>'
          if (Math.hypot(dx, dy) > 8)
            svg +=
              '<path class="normal-tip" transform="translate(' +
              end +
              ') rotate(' +
              Math.atan2(dy, dx) / rad +
              ')" d="M0 0l-10 -4v8Z"/>'
        }
        svg += '</g>'
      }
      if ((!project.features.length || this.plane || this.showPlanes) && !this.editing) {
        for (const axis of [2, 1, 0])
          drawPlane(
            -1 - axis,
            ['Top', 'Front', 'Right'][axis],
            this.plane && this.sketchRef === -1 - axis,
            true,
          )
      }
      project.features.forEach((row, j) => {
        if (
          row.datum &&
          row.datum !== 21 &&
          !row.hidden &&
          (!this.hidden.has(j) || this.editing) &&
          (!this.concealed(j) || this.editing || this.picks.some((p) => p.id === j)) &&
          (!this.editing || i === j)
        )
          drawPlane(
            j,
            row.name,
            this.picks.some((p) => p.id === j),
            false,
          )
      })
      if (f && this.pickingAxis && part && this.editing) {
        const axis = part.edges.find((edge) => edge.owner === f.reference - 1 && edge.code === f.edge)
        if (axis) svg += this.outlineEdge(axis, 'chosen-edge')
      }
    }
    for (const [index, loops] of this.profiles) {
      const active = this.picks.some((p) => p.id === index) || (this.editing && f?.profile === index + 1)
      if (this.concealed(index) && (!active || (this.hidden.has(index) && !this.editing))) continue
      for (const outline of loops) {
        const coords = []
        for (let j = 0; j < outline.length; j += 3) coords.push(pp(new V().fromArray(outline, j)))
        svg +=
          '<polygon data-region="' +
          index +
          '" class="region ' +
          (active ? 'picked' : '') +
          (this.editing && !this.pickingProfile ? ' passive' : '') +
          '" points="' +
          coords.join(' ') +
          '"/>'
      }
    }
    if (this.editing && f?.sketch && f.shape === 4 && !f.hidden && f.sketch_op !== 4) {
      // Arc labels refer to the original chord endpoints, even when the
      // preceding row already displays a sampled arc.
      let source = f.sketch_op >= 5 ? f.reference - 1 : i
      while (f.sketch_op === 5 && project.features[source]?.sketch_op === 5) {
        const parent = project.features[source].reference - 1
        if (parent >= source) break
        source = parent
      }
      // A radius or tangent may move actual corners away from the seed.
      const corners = this.resolvedProfiles[i]?.corner_indices
      const vertices = this.profiles.get(corners ? i : source)?.[0]
      if (vertices) {
        const projected = []
        for (let j = 0; j < vertices.length; j += 3) {
          if (corners && !corners.includes(j / 3)) continue
          const [x, y] = pp(new V().fromArray(vertices, j))
          projected.push({ x, y })
        }
        svg += workbench('vertex-labels', { projected })
      }
    }
    if (
      f &&
      !f.sketch_op &&
      !f.profiles?.length &&
      !f.constraints?.length &&
      this.picks.length === 1 &&
      !f.hidden &&
      mode === 'Select' &&
      this.dims &&
      f.sketch
    )
      if (this.frames.has(i))
        svg += dimensions(f, 0, (p) => pp(p.applyMatrix4(screenBasis(this.frames.get(i)!))))
    if (
      part &&
      f &&
      this.picks.length === 1 &&
      this.picks[0].face == null &&
      !this.chosenEdge &&
      !f.datum &&
      !f.dress &&
      !f.shell_kind &&
      !f.sketch &&
      !f.profile &&
      !f.hidden &&
      this.dims &&
      mode === 'Select' &&
      !part.inactive.has(i)
    ) {
      const end = part.planes[i + 1]
      svg = dimensions(f, end, pp)
    }
    if (part && this.center) {
      const [x, y] = pp(new V(...(part.weighed?.center ?? part.analytic?.centroid ?? part.centroid)))
      svg +=
        '<g class="center-mark" transform="translate(' +
        x +
        ' ' +
        y +
        ')"><circle r="8"/><path d="M0 -13V13M-13 0H13"/><text x="16" y="4">Center of mass</text></g>'
    }
    const origin = worldOrigin(this.camera, pp(new V()), !!part && !this.onSketch)
    svg += mode === 'Sketch' ? this.sketchOverlay(origin) : origin
    const start = points[0]
    if (mode === 'Measure' && start && this.cursor) {
      const end = points[1] ?? this.cursor
      const a = pp(start),
        b = pp(end)
      const delta = end.clone().sub(start)
      const d = this.engine.distance(delta.x, delta.y, delta.z)
      svg += `<circle class="dot" cx="${a[0]}" cy="${a[1]}" r="4"/>`
      svg +=
        dimension(a, b, -25, d.toFixed(3) + ' mm') + `<circle class="dot" cx="${b[0]}" cy="${b[1]}" r="4"/>`
      if (points.length === 2)
        this.actions.report(
          `${d.toFixed(3)} mm · ΔX ${delta.x.toFixed(2)}   ΔY ${delta.y.toFixed(2)}   ΔZ ${delta.z.toFixed(2)}`,
        )
    }
    if (this.finishEdges) {
      for (const edge of this.referenceEdges) svg += this.outlineEdge(edge, 'reference-edge')
    } else if (this.editing && this.chosenEdge) svg += this.outlineEdge(this.chosenEdge, 'reference-edge')
    else if (mode === 'Select' || this.selectingArea) {
      for (const { edge } of this.picks) if (edge) svg += this.outlineEdge(edge, 'chosen-edge')
    }
    if (this.hotEdge && !this.picks.some((p) => p.edge === this.hotEdge))
      svg += this.outlineEdge(this.hotEdge, 'hover-edge')
    if (this.marquee.length)
      svg +=
        '<polygon class="selection-path ' + this.marqueeKind + '" points="' + this.marquee.join(' ') + '"/>'
    if (f && this.dimension && this.editing)
      svg += dimensionArrow(this, this.dimension, f, this.resolvedProfiles[f.profile - 1])
    get('guides').innerHTML = svg
    get('cube').innerHTML = viewCube(this.camera)
    get('zoom-level').textContent = Math.round(this.zoom * 100) + '%'
    get('view-name').textContent = this.view
  }
  private sketchOverlay(origin: string) {
    const { cursor, points, shape } = this
    const support = this.frames.get(this.sketchRef)
    if (!support) return origin
    const basis = screenBasis(support)
    const project: ProjectPoint = (p) => this.projectPoint(p.clone().applyMatrix4(basis))
    if (support.face || this.project.features[this.sketchRef]?.face) {
      const [x, y] = project(new V())
      origin += `<path class="face-center" d="M${x - 6} ${y}h12M${x} ${y - 6}v12"/>`
    }
    const start = points[0]
    if (this.snap && cursor && !cursor.x && !cursor.y && (!start || start.x || start.y)) {
      const [x, y] = project(cursor)
      origin += `<circle class="sketch-snap" cx="${x}" cy="${y}" r="11"/>`
    }
    if (!start) return origin
    let svg = ''
    if (shape === 4) {
      const corners = points.map(project)
      svg += corners
        .slice(1)
        .map(([x, y]) => `<circle class="dot" cx="${x}" cy="${y}" r="3"/>`)
        .join('')
      if (cursor) corners.push(project(cursor))
      svg += '<polygon class="preview" points="' + corners.join(' ') + '"/>'
      this.actions.report(points.length + ' corners · Enter to close · Backspace to undo')
    } else if (cursor && !start.equals(cursor)) {
      try {
        // Preview the same kernel outline that the second click will commit.
        const profile = this.engine.draw(shape, [start, cursor])
        const outline = this.engine.outline(feature(profile), 0)
        const corners = []
        for (let j = 0; j < outline.length; j += 3) corners.push(project(new V().fromArray(outline, j)))
        svg += '<polygon class="preview" points="' + corners.join(' ') + '"/>'
        const w = profile.width.toFixed(2)
        const size = shape === 1 || shape === 3 ? 'Ø ' + w : w + ' × ' + profile.length.toFixed(2)
        this.actions.report(size + ' mm · Click to finish')
      } catch (error) {
        this.actions.report((error as Error).message)
      }
    } else {
      this.actions.report('First point anchored · Click to finish · Backspace to undo')
    }
    return svg + origin + sketchAnchor(project(start))
  }
  zoomBy(factor: number, x = 0, y = 0) {
    const next = T.MathUtils.clamp(this.zoom * factor, 0.08, 40)
    this.pan(x * (this.zoom / next - 1), y * (this.zoom / next - 1))
    this.zoom = next
    this.request()
  }
  pan(x: number, y: number) {
    const diff = new V(-x, y, 0).applyQuaternion(this.camera.quaternion)
    this.target.addScaledVector(diff, 1 / (this.scale * this.zoom))
    this.request()
  }
  private orbitPivot() {
    if (!this.part || this.partHidden) return
    const { min, max } = this.part.box
    const center = new V(...min).lerp(new V(...max), 0.5)
    const screen = center.clone().project(this.camera)
    if (Math.abs(screen.x) > 1 || Math.abs(screen.y) > 1) return
    // Keep the visible model center at the same pixel throughout the turn.
    const offset = this.target.clone().sub(center).applyQuaternion(this.camera.quaternion.clone().invert())
    return { center, offset }
  }
  // Pixel-space hit slop stays constant at every zoom. Test occlusion along
  // the exact candidate ray even if the pointer is just outside the contour.
  nearestEdge(e: ViewInput, ray: T.Ray) {
    if (
      this.assembly ||
      this.partHidden ||
      this.mode !== 'Select' ||
      !this.part ||
      (this.editing && !this.waitingEdge)
    )
      return
    const a = new V(),
      b = new V(),
      onRay = new V(),
      point = new V()
    const probe = new T.Raycaster()
    let best = ((e.pointerType === 'touch' ? 14 : 7) / (this.scale * this.zoom)) ** 2
    let chosen: ModelEdge | undefined
    let depth = Infinity
    for (const edge of this.finishEdges ?? this.part.edges) {
      if (this.pickingAxis && (edge.owner >= this.selected || edge.code > 64)) continue
      const line = edge.segments
      for (let i = 0; i < line.length; i += 6) {
        a.fromArray(line, i)
        b.fromArray(line, i + 3)
        const d = ray.distanceSqToSegment(a, b, onRay, point)
        if (d > best + 1e-9) continue
        const z = onRay.distanceTo(ray.origin)
        if (d >= best - 1e-9 && z >= depth) continue
        if (this.style !== 'X-ray') {
          probe.set(point.clone().sub(onRay).add(ray.origin), ray.direction)
          probe.far = z - Math.max(this.size * 1e-5, 1e-5)
          if (probe.intersectObject(this.solid, false).length) continue
        }
        best = d
        depth = z
        chosen = edge
      }
    }
    return chosen
  }
  outlineEdge(edge: ModelEdge, style: string) {
    const line = edge.segments
    let path = ''
    for (let i = 0; i < line.length; i += 6) {
      path +=
        'M' +
        this.projectPoint(new V().fromArray(line, i)) +
        'L' +
        this.projectPoint(new V().fromArray(line, i + 3))
    }
    return '<path class="edge-highlight ' + style + '" data-edge="' + edge.code + '" d="' + path + '"/>'
  }
  hoverEdge(edge?: ModelEdge) {
    if (this.hotEdge === edge) return
    this.hotEdge = edge
    if (this.mode === 'Select') this.canvas.style.cursor = edge ? 'pointer' : 'default'
    this.request()
  }
  // Sketch input is local to its support. The readout always uses the same
  // world axes as the origin marker, including on offset and angled planes.
  coordinates(point?: T.Vector3) {
    const frame = this.mode === 'Sketch' && point ? this.frames.get(this.sketchRef) : undefined
    const p = point && frame ? point.clone().applyMatrix4(screenBasis(frame)) : point
    const number = (n = 0) => n.toFixed(2).replace(/^-0\.00$/, '0.00')
    const label = `X ${number(p?.x)} Y ${number(p?.y)} Z ${number(p?.z)}`
    const output = get('coords')
    if (output.textContent !== label) output.textContent = label
  }
  pick(e: ViewInput) {
    const r = this.canvas.getBoundingClientRect()
    const x = e.clientX - r.left,
      y = e.clientY - r.top
    const ray = new T.Raycaster()
    ray.setFromCamera(new T.Vector2((x / this.width) * 2 - 1, 1 - (y / this.height) * 2), this.camera)
    const hit =
      this.part && !this.partHidden && this.mode !== 'Sketch'
        ? ray.intersectObject(this.solid, false)[0]
        : null
    const id = hit ? this.display!.sources[hit.faceIndex! * 3] : -1
    const z = this.mode === 'Sketch' ? 0 : (this.part?.box.max[2] ?? 0)
    const support = this.mode === 'Sketch' ? this.frames.get(this.sketchRef) : undefined
    const plane = support
      ? new T.Plane().setFromNormalAndCoplanarPoint(new V(...support.normal), new V(...support.origin))
      : new T.Plane(new V(0, 0, 1), -z)
    const p =
      (this.mode !== 'Sketch' && hit ? hit.point : ray.ray.intersectPlane(plane, new V())) ??
      this.target.clone()
    if (support) {
      p.applyMatrix4(screenBasis(support).invert())
      p.z = 0
      // The origin is a distinct picking target with a constant screen radius,
      // including on offset planes where local zero differs from world zero.
      const [ox, oy] = this.projectPoint(new V(...support.origin))
      if (this.snap && Math.hypot(x - ox, y - oy) <= (e.pointerType === 'touch' ? 16 : 9)) p.set(0, 0, 0)
    }
    if (this.snap && this.mode !== 'Measure') {
      p.x = this.engine.snap(p.x, this.pitch)
      p.y = this.engine.snap(p.y, this.pitch)
    }
    return { id, p, hit, edge: this.nearestEdge(e, ray.ray) }
  }
  closeOutline() {
    if (this.points.length < 3) {
      this.actions.report('Add at least three corners.')
      return
    }
    this.draw(this.points)
  }
  draw(pts: T.Vector3[]) {
    const path = pts.map(({ x, y }) => ({ x, y }))
    try {
      this.actions.create(this.engine.draw(this.shape, path))
    } catch (err) {
      this.actions.report((err as Error).message)
    }
  }
  click(e: ViewInput) {
    const { p, id, hit, edge } = this.pick(e)
    this.coordinates(p)
    if (this.mode === 'Select') {
      const face = hit && !edge && !this.assembly ? this.display?.patches[hit.faceIndex!] : undefined
      return this.actions.select(edge?.owner ?? id, edge, additive(e), face)
    }
    if (this.mode === 'Hole') {
      if (!hit) return this.actions.report('Pick a point on the part to drill through Z.')
      const ref = this.project.features.findLastIndex(
        (f, i) =>
          !f.datum &&
          f.shell_kind !== 51 &&
          !f.dress &&
          !f.sketch &&
          !f.cut &&
          !f.hidden &&
          Math.abs(this.part!.planes[i + 1] - p.z) < 1e-5,
      )
      return this.actions.create({
        shape: 1,
        width: 8,
        cut: true,
        through: true,
        x: p.x,
        y: p.y,
        ...(ref < 0 ? {} : { reference: ref + 1 }),
      })
    }
    if (this.mode === 'Measure') {
      if (this.points.length === 2) this.points = []
      this.points.push(p)
      this.cursor = p
      this.request()
      if (this.points.length === 1) this.actions.report('Pick the second point')
    } else if (this.mode === 'Sketch') {
      if (this.shape === 4) {
        if (this.points.length >= 3 && this.points[0].distanceTo(p) * this.scale * this.zoom < 9)
          this.closeOutline()
        else if (this.points.length >= 96) this.actions.report('96 corners · Press Enter to close')
        else {
          this.points.push(p)
          this.cursor = p
          this.request()
        }
        return
      }
      if (!this.points.length) {
        this.points = [p]
        this.cursor = p
        this.request()
        return
      }
      this.draw([this.points[0], p])
    }
  }
  installInput() {
    const canvas = this.canvas
    const guides = get('guides')
    const indicator = get('mouse-action')
    let press:
      | {
          start: ViewInput
          last: ViewInput
          button: number
          gesture: string
          dragged: boolean
          draft?: { point: T.Vector3; hint: string }
          angle: number
          elevation: number
          pivot?: ReturnType<Viewport['orbitPivot']>
        }
      | undefined
    const touch = new Map<number, ViewInput>()
    let navigating = false
    let holdTimer = 0
    let heldPointer: number | undefined
    const point = (e: MouseEvent): ScreenPoint => {
      const r = canvas.getBoundingClientRect()
      return [e.clientX - r.left, e.clientY - r.top]
    }
    const trace = (e: ViewInput, gesture: string) => {
      const [x, y] = point(e)
      const [x0, y0] = this.marquee[0]
      if (gesture === 'box') {
        const leftward = x < x0
        if (this.marquee.length === 1 || leftward !== this.marquee[1][0] < x0) {
          this.marqueeKind = workbench('box-direction', { pointer: { leftward } })
          indicator.textContent = workbench('mouse-action', { name: this.marqueeKind })
        }
        this.marquee = [
          [x0, y0],
          [x, y0],
          [x, y],
          [x0, y],
        ]
      } else this.marquee.push([x, y])
      this.request()
    }
    canvas.oncontextmenu = (e) => e.preventDefault()
    guides.addEventListener('contextmenu', (e) => {
      // Android can also send a native menu event during the same hold.
      if (e.pointerType !== 'touch' || !touch.has(e.pointerId)) return
      e.preventDefault()
      e.stopPropagation()
    })
    canvas.onauxclick = guides.onauxclick = (e) => {
      if (e.button === 1) e.preventDefault()
    }
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const [x, y] = point(e)
      const [cx, cy] = this.cameraCenter()
      // Some browsers map Shift + wheel to a horizontal scroll.
      const delta = e.deltaY || (e.shiftKey ? e.deltaX : 0)
      const step = e.deltaMode ? 0.045 : 0.0016
      this.zoomBy(Math.exp(-delta * step), x - cx, y - cy)
    }
    canvas.onwheel = guides.onwheel = wheel
    const action = (e: ViewInput, button: number, drag: boolean, hold = false) => {
      const underCursor =
        drag && button === 0 && (e.ctrlKey || e.metaKey) && e.target === canvas ? this.pick(e) : undefined
      const pointer = {
        button,
        shift: e.shiftKey,
        ctrl: e.ctrlKey,
        meta: e.metaKey,
        alt: e.altKey,
        empty: !!underCursor && !underCursor.hit && !underCursor.edge,
        preview: this.editing || this.onSketch || this.waitingEdge,
        touch: e.pointerType === 'touch',
        contacts: touch.size,
        hold,
        drag,
      }
      const gesture = workbench('viewport-gesture', { mode: this.mode, pointer })
      if (drag && (!e.pointerType || e.pointerType === 'mouse'))
        indicator.textContent = workbench('mouse-action', { name: gesture, pointer })
      return gesture
    }
    const moved = (from: ViewInput, to: ViewInput) =>
      Math.hypot(to.clientX - from.clientX, to.clientY - from.clientY) >
      (from.pointerType === 'touch' ? 8 : 4)
    const reset = () => {
      clearTimeout(holdTimer)
      // A drag can become a pinch before its first sketch point is committed.
      if (press?.draft && this.points[0] === press.draft.point) {
        this.points = []
        this.cursor = undefined
        this.actions.report(press.draft.hint)
        this.request()
      }
      press = undefined
      indicator.textContent = ''
      if (this.marquee.length) {
        this.marquee = []
        this.request()
      }
    }
    const cancel = () => {
      touch.clear()
      heldPointer = undefined
      reset()
    }
    this.cancelDrag = cancel
    window.addEventListener('blur', cancel)
    // Without pointer capture, a release outside the window may never arrive.
    document.documentElement.addEventListener('mouseleave', () => {
      if (press?.button !== 1) return
      const id = press.start.pointerId
      if (id == null || !canvas.hasPointerCapture(id)) reset()
    })
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) cancel()
    })
    const cancelPointer = (e: PointerEvent) => {
      touch.delete(e.pointerId)
      if (press?.start.pointerId === e.pointerId) reset()
    }
    // A guide can disappear on redraw before the browser cancels its touch.
    window.addEventListener('pointercancel', cancelPointer, true)
    canvas.onlostpointercapture = cancelPointer
    const capture = (id: number) => {
      try {
        canvas.setPointerCapture(id)
      } catch (err) {
        // Window listeners can still finish the drag if capture is unavailable.
        if (!(err instanceof DOMException || err instanceof TypeError)) throw err
      }
    }
    const context = (start: ViewInput, e: ViewInput) => {
      if (start.target !== canvas) {
        const guide = (start.target as Element).closest<SVGElement>('[data-index],[data-region]')
        return this.actions.context(e, Number(guide?.dataset.index ?? guide?.dataset.region ?? -1))
      }
      const { id, edge, hit } = this.pick(e)
      const face = hit && !edge && !this.assembly ? this.display?.patches[hit.faceIndex!] : undefined
      this.actions.context(e, edge?.owner ?? id, edge, face == null ? '' : 'face', face)
    }
    // Chrome sends a click after the held finger lifts. Don't dismiss the
    // menu or activate the plane underneath it with that same press.
    get('work').addEventListener('click', (e) => {
      if (heldPointer == null || e.pointerId !== heldPointer) return
      heldPointer = undefined
      e.stopPropagation()
    })
    const down = (e: ViewInput, button = e.button) => {
      indicator.textContent = ''
      heldPointer = undefined
      if (button === 1 || e.pointerType === 'touch') e.preventDefault()
      if (e.pointerType === 'touch' && e.pointerId != null) {
        if (press && press.start.pointerType !== 'touch') return
        touch.set(e.pointerId, e)
        if (touch.size > 1) {
          reset()
          // SVG guides are replaced on redraw. Keep both fingers on the canvas.
          for (const id of touch.keys()) capture(id)
          if (touch.size === 2) navigating = action(e, button, true) === 'pan-zoom'
          return
        }
      } else touch.clear()
      // A single touch on a guide retains implicit capture for its native click.
      if (e.pointerId != null && (!touch.size || e.target === canvas)) capture(e.pointerId)
      if (press) reset()
      const gesture = action(e, button, true)
      press = {
        start: e,
        last: e,
        button,
        gesture,
        dragged: false,
        angle: this.angle,
        elevation: this.elevation,
      }
      if (touch.size) {
        holdTimer = window.setTimeout(() => {
          if (press?.start !== e || press.dragged || action(e, button, false, true) !== 'context') return
          heldPointer = e.pointerId
          press = undefined
          context(e, e)
        }, 500)
      }
      if (gesture === 'draw' && !this.points.length) this.cursor = this.pick(e).p
    }
    canvas.onpointerdown = down
    // A mouse drag can start as a PointerEvent and continue as MouseEvents
    // without a pointer id. Never merge two pointers or a touch with a mouse.
    const mouse = (e: ViewInput) => !e.pointerType || e.pointerType === 'mouse'
    const matchesPress = (e: ViewInput) =>
      press &&
      (press.start.pointerId === e.pointerId ||
        (press.button === 1 &&
          mouse(press.start) &&
          mouse(e) &&
          (press.start.pointerId == null || e.pointerId == null)))
    const move = (e: ViewInput) => {
      if (e.pointerId != null && touch.has(e.pointerId)) {
        const previous = touch.get(e.pointerId)!
        // Keep the first finger current even before a second one lands.
        touch.set(e.pointerId, e)
        if (touch.size === 2 && navigating) {
          const [a, b] = touch.values()
          const other = a === e ? b : a
          const distance = (p: ViewInput) => Math.hypot(p.clientX - other.clientX, p.clientY - other.clientY)
          const before = distance(previous)
          const after = distance(e)
          const [x, y] = point(previous)
          const [u, v] = point(other)
          const [cx, cy] = this.cameraCenter()
          if (before && after) this.zoomBy(after / before, (x + u) / 2 - cx, (y + v) / 2 - cy)
          // Each pointer event moves just one end of the pair.
          this.pan((e.clientX - previous.clientX) / 2, (e.clientY - previous.clientY) / 2)
        }
        if (!press) return
      }
      if (press) {
        const { start, last, button } = press
        if (!press.dragged) {
          if (button === 1) {
            if (e.clientX === start.clientX && e.clientY === start.clientY) return
          } else if (!moved(start, e)) return
          if (start.pointerType === 'touch' && start.target !== canvas && e.pointerId != null)
            capture(e.pointerId)
          // Resolve camera modifiers at first motion, then keep that action until release.
          if (
            (button === 1 || button === 2) &&
            (e.shiftKey !== start.shiftKey || e.ctrlKey !== start.ctrlKey || e.metaKey !== start.metaKey)
          )
            press.gesture = action(e, button, true)
          press.dragged = true
          if (press.gesture === 'orbit' || press.gesture === 'snap-orbit') press.pivot = this.orbitPivot()
          if (press.gesture === 'area' || press.gesture === 'box') {
            this.marquee = [point(start)]
            this.marqueeKind = press.gesture
          }
        }
        const { gesture } = press
        const dx = e.clientX - last.clientX,
          dy = e.clientY - last.clientY
        press.last = e
        // An active distance handle can consume a one-finger drag. A second
        // contact already reset the press and is handled by pan/zoom above.
        if (start.pointerType === 'touch' && this.actions.touchDrag(e.clientX, start.clientX)) return
        if (this.marquee.length) return trace(e, gesture)
        if (gesture === 'pan') {
          this.actions.panDrag(dx)
          return this.pan(dx, dy)
        }
        if (gesture === 'zoom') return this.zoomBy(Math.exp(-dy * 0.01))
        if (gesture === 'orbit' || gesture === 'snap-orbit') {
          // Use the whole displacement so small moves accumulate across snap boundaries.
          this.angle = press.angle - (e.clientX - start.clientX) * 0.4
          this.elevation = (press.elevation + (e.clientY - start.clientY) * 0.4) % 360
          if (gesture === 'snap-orbit') {
            const pointer = { azimuth: this.angle * rad, elevation: this.elevation * rad }
            const [x, y, z] = workbench('snap-view', { pointer }).split(',').map(Number)
            this.angle = x || y ? Math.atan2(x, -y) / rad : Math.round(this.angle / 90) * 90
            this.elevation = Math.atan2(z, Math.hypot(x, y)) / rad
          }
          if (press.pivot) {
            const { center, offset } = press.pivot
            const rotation = new T.Euler((90 - this.elevation) * rad, 0, this.angle * rad, 'ZXY')
            this.target.copy(offset).applyEuler(rotation).add(center)
          }
          this.normalFrame = undefined
          this.view = 'Custom'
          this.hoverEdge()
          this.setHover(-1)
          return this.request()
        }
        if (gesture !== 'draw') return
        if (!this.points.length && this.shape !== 4) {
          const point = this.pick(start).p
          press.draft = { point, hint: get('message').querySelector('span')!.textContent }
          this.points = [point]
        }
      }
      const { p, id, edge } = this.pick(e)
      this.coordinates(p)
      if (!press && this.mode === 'Select') {
        this.hoverEdge(edge)
        this.setHover(edge || this.waitingEdge ? -1 : id)
      }
      this.cursor = p
      if (this.points.length || this.mode === 'Sketch') this.request()
    }
    // Only the first press and last release generate pointerdown/up. Between
    // those events the browser reports button changes through pointermove.
    const masks = [1, 4, 2, 8, 16]
    const trackMove = (e: ViewInput) => {
      if (press && !matchesPress(e)) return
      // A second button pressed over a captured dimension is reported as
      // a move on the SVG. Transfer that drag to the camera.
      if (!press && e.target === guides && mouse(e) && e.button === 1 && e.buttons & 4) return down(e, 1)
      if (!press && e.target !== canvas && !(e.pointerId != null && touch.has(e.pointerId))) return
      if (mouse(e)) {
        if (e.buttons & 4 && press?.button !== 1 && (press || e.button === 1)) return down(e, 1)
        // A plain move may carry an empty or stale button mask. Only a
        // change to the middle button itself can release it during a chord.
        if (press?.button === 1) {
          if (e.type === 'pointermove' && e.button === 1 && e.buttons !== 0 && !(e.buttons & 4))
            return reset()
          return move(e)
        }
        // A queued move on macOS may already report zero held buttons.
        if (
          press &&
          e.buttons === 0 &&
          e.button === -1 &&
          e.pointerId != null &&
          canvas.hasPointerCapture(e.pointerId)
        )
          return
        if (press && !(e.buttons & masks[press.button])) return reset()
      }
      move(e)
    }
    window.addEventListener('pointermove', trackMove, true)
    guides.addEventListener('pointerdown', (e) => {
      if (e.button === 1 || e.button === 2) return down(e)
      const target = (e.target as SVGElement).closest<SVGElement>('.datum,[data-region]')
      if (e.button !== 0 || !target) return
      if (e.pointerType === 'touch') return down(e)
      // Keep clicks on their plane or sketch. Transfer capture to the canvas
      // only after crossing the drag threshold, before the guides redraw.
      target.setPointerCapture(e.pointerId)
      const track = (ev: PointerEvent) => {
        if (ev.pointerId !== e.pointerId) return
        if (ev.buttons & 4) return down(ev, 1)
        if (!(ev.buttons & 1) || !moved(e, ev)) return
        down(e)
        move(ev)
      }
      target.addEventListener('pointermove', track)
      target.addEventListener('lostpointercapture', () => target.removeEventListener('pointermove', track), {
        once: true,
      })
    })
    const up = (e: ViewInput) => {
      if (e.pointerId != null) touch.delete(e.pointerId)
      if (!press || !matchesPress(e)) return
      const { start: down, button, last } = press
      if (e.button !== button) return reset()
      if (
        (e.clientX !== last.clientX || e.clientY !== last.clientY) &&
        (button === 1 || button === 2 || press.gesture === 'box' || press.gesture === 'orbit')
      )
        move(e)
      const end = press.dragged ? press.gesture : action(down, button, false)
      clearTimeout(holdTimer)
      press = undefined
      indicator.textContent = ''
      if (end === 'context') return context(down, e)
      if (end === 'pick' && down.target !== canvas) return
      if ((end === 'box' || end === 'area') && this.marquee.length) {
        if (end === 'area') trace(e, end)
        const targets = areaPicks(
          this.marquee,
          this.renderer,
          this.camera,
          this.assembly,
          this.partHidden ? undefined : this.display,
          get('guides'),
          this.marqueeKind === 'window',
        )
        reset()
        return this.actions.area(targets, additive(down))
      }
      if (end === 'pick' || end === 'draw') this.click(e)
    }
    window.addEventListener('pointerup', up, true)
    // Some mouse utilities send only MouseEvents, even after pointerdown.
    const mouseDown = (e: MouseEvent) => {
      if (e.button === 1) e.preventDefault()
      if (!press && !touch.size && (e.target === canvas || e.button === 1 || e.button === 2)) down(e)
    }
    canvas.onmousedown = guides.onmousedown = mouseDown
    window.addEventListener(
      'mousemove',
      (e) => {
        if (!press || (press.start.pointerId != null && press.button !== 1)) return
        // Compatibility events round the just-processed pointer coordinates
        // down to whole pixels. Keep the original subpixel position.
        const { last } = press
        if (
          last.pointerId != null &&
          Math.floor(last.clientX) === e.clientX &&
          Math.floor(last.clientY) === e.clientY
        )
          return
        trackMove(e)
      },
      true,
    )
    window.addEventListener(
      'mouseup',
      (e) => {
        if (press && (press.start.pointerId == null || (press.button === 1 && e.button === 1))) up(e)
      },
      true,
    )
    guides.addEventListener('pointermove', (e) => {
      if (!press) this.coordinates(this.pick(e).p)
    })
    guides.addEventListener('pointerleave', () => this.coordinates())
    canvas.onpointerleave = () => {
      this.coordinates()
      if (this.mode === 'Sketch') {
        this.cursor = undefined
        this.request()
      }
      this.hoverEdge()
      this.setHover(-1)
    }
  }
}

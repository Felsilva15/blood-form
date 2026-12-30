import * as T from 'three'
import { displayMesh, metal, contact, materialTint } from './solid.ts'
import type { Preview } from './gallery-bridge.ts'

// Use one shared WebGL context. Thumbnails are snapshots of unmodified
// Blood buffers. The detail canvas can orbit without re-evaluating a part.
export function renderer() {
  const r = new T.WebGLRenderer({ antialias: true, alpha: true })
  const depth = new T.WebGLRenderTarget(1, 1)
  depth.depthTexture = new T.DepthTexture(1, 1)
  const finish = metal()
  const ink = new T.LineBasicMaterial({ color: 0x293744, transparent: true, opacity: 0.7 })
  const porcelain = new T.MeshStandardMaterial({ color: 0x78a7ca, side: T.DoubleSide, roughness: 0.65 })
  const sand = new T.MeshStandardMaterial({ color: 0xe3b26c, side: T.DoubleSide, roughness: 0.65 })
  const stroke = new T.MeshBasicMaterial({
    color: 0x21425d,
    wireframe: true,
    transparent: true,
    opacity: 0.3,
  })
  const contour = new T.LineBasicMaterial({ color: 0xff5220, depthTest: false, transparent: true })
  const plain = new T.MeshBasicMaterial()
  const stage = new T.Scene()
  const camera = new T.OrthographicCamera()
  const light = new T.DirectionalLight(0xffffff, 2.1)
  light.position.set(-2, -3, 5)
  stage.add(light, new T.HemisphereLight(0xf4faff, 0xb7c0d2, 1.8))

  return function prepare(
    view: Preview,
    material: keyof typeof materialTint = 'Aluminum',
    occurrences?: (keyof typeof materialTint)[],
  ) {
    const tint = new T.Vector3(0.92, 0.97, 1.02).multiply(new T.Vector3(...materialTint[material]))
    const body = 'mesh' in view
    const group = new T.Group()
    const g = body ? displayMesh(view) : null
    const geometry = g?.geometry ?? new T.BufferGeometry()
    if (!('mesh' in view)) {
      geometry.setAttribute('position', new T.Float32BufferAttribute(view.vertProperties, 3))
      geometry.setIndex(new T.BufferAttribute(view.triVerts, 1))
      geometry.computeVertexNormals()
    }
    geometry.computeBoundingBox()
    const bounds = geometry.boundingBox!.clone()
    const shapes = [geometry]
    if ('secondMesh' in view && view.secondMesh) {
      const other = new T.BufferGeometry()
      other.setAttribute('position', new T.Float32BufferAttribute(view.secondMesh.vertProperties, 3))
      other.setIndex(new T.BufferAttribute(view.secondMesh.triVerts, 1))
      other.computeVertexNormals()
      other.computeBoundingBox()
      bounds.union(other.boundingBox!)
      shapes.push(other)
      group.add(new T.Mesh(other, sand), new T.Mesh(other, stroke))
    }
    const center = bounds.getCenter(new T.Vector3())
    const size = bounds.getSize(new T.Vector3()).length()
    const model = new T.Mesh(geometry, body ? finish : porcelain)
    const lines = g ? new T.LineSegments(g.edgeGeometry, ink) : new T.Mesh(geometry, stroke)
    const shadow = body ? contact(view, size) : null
    group.add(model, lines)
    const sections: T.BufferGeometry[] = []
    if ('sectionLines' in view)
      for (const line of view.sectionLines ?? []) {
        const trace = new T.BufferGeometry().setFromPoints(line.map((p) => new T.Vector3(p.x, p.y, p.z)))
        const curve = new T.Line(trace, contour)
        curve.renderOrder = 1
        group.add(curve)
        sections.push(trace)
      }
    if (shadow) group.add(shadow)
    group.position.copy(center).multiplyScalar(-1)
    function draw(canvas: HTMLCanvasElement, azimuth: number, elevation: number) {
      const width = Math.round(canvas.clientWidth * 2),
        height = Math.round(canvas.clientHeight * 2)
      if (!width || !height) return
      stage.add(group)
      r.setSize(width, height, false)
      camera.position
        .set(
          Math.sin(azimuth) * Math.cos(elevation),
          -Math.cos(azimuth) * Math.cos(elevation),
          Math.sin(elevation),
        )
        .multiplyScalar(3 * size)
      camera.up.set(0, 0, 1)
      camera.lookAt(0, 0, 0)
      camera.updateMatrixWorld()
      // Fit thumbnails to the actual projected silhouette, leaving space for the contact shadow.
      // The orbit inspector uses a constant scale so the part stays steady as the view turns.
      const projection = new T.Box3()
      if (canvas.id !== 'inspect') {
        const point = new T.Vector3()
        for (const shape of shapes) {
          const positions = shape.getAttribute('position')
          for (let i = 0; i < positions.count; i++)
            projection.expandByPoint(
              point.fromBufferAttribute(positions, i).sub(center).applyMatrix4(camera.matrixWorldInverse),
            )
        }
      }
      const span = projection.getSize(new T.Vector3())
      const mid = projection.getCenter(new T.Vector3())
      const half =
        canvas.id === 'inspect'
          ? size * 0.57 * Math.max(1, height / width)
          : Math.max(span.y * 0.63, (span.x * 0.64 * height) / width)
      const extent = (half * width) / height
      Object.assign(camera, {
        left: mid.x - extent,
        right: mid.x + extent,
        top: mid.y + half,
        bottom: mid.y - half,
        near: size,
        far: 5 * size,
      })
      camera.updateProjectionMatrix()
      if (body) {
        lines.visible = false
        shadow!.visible = false
        depth.setSize(width, height)
        r.setRenderTarget(depth)
        stage.overrideMaterial = plain
        r.render(stage, camera)
        stage.overrideMaterial = null
        r.setRenderTarget(null)
        lines.visible = true
        shadow!.visible = elevation > 0
        const u = finish.uniforms
        u.pixel.value = (2 * half) / height
        u.range.value = 4 * size
        u.res.value.set(width, height)
        u.depthMap.value = depth.depthTexture
        u.ao.value = 0.053 * size
        u.tint.value.copy(tint)
        u.mixed.value = !!occurrences?.length
        occurrences?.forEach((finish, index) => {
          u.occurrenceTint.value[index].set(0.92, 0.97, 1.02).multiply(new T.Vector3(...materialTint[finish]))
        })
      }
      r.render(stage, camera)
      canvas.width = width
      canvas.height = height
      canvas.getContext('2d')!.drawImage(r.domElement, 0, 0)
      stage.remove(group)
    }
    return {
      draw,
      dispose() {
        for (const section of sections) section.dispose()
        for (const shape of shapes) shape.dispose()
        g?.edgeGeometry.dispose()
        shadow?.material.map?.dispose()
        shadow?.material.dispose()
        shadow?.geometry.dispose()
      },
    }
  }
}

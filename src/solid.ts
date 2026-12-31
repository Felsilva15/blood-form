import * as T from 'three'
import type { Part } from './engine.ts'

// Some devices can allocate a WebGL 2 drawing buffer only without multisampling.
export function createRenderer(canvas = document.createElement('canvas')) {
  const context =
    canvas.getContext('webgl2', { alpha: true, antialias: true }) ??
    canvas.getContext('webgl2', { alpha: true, antialias: false })
  if (!context)
    throw new Error('WebGL 2 is unavailable. Open this page directly in a browser that supports WebGL 2.')
  return new T.WebGLRenderer({
    canvas,
    context,
    alpha: true,
    antialias: context.getContextAttributes()?.antialias,
  })
}

// Split normals on machined edges while keeping each curved wall smooth.
// Keep the original triangle order for picking and the untouched mesh for export.
export function displayMesh(
  part: Pick<Part, 'assembly' | 'mesh'>,
  hidden?: Set<number>,
  regions?: Set<number>,
) {
  const { mesh } = part
  // Hide triangles only in the display buffers. Preserve Blood's original
  // occurrence IDs for picking, and keep mass and export on the full mesh.
  const visible = hidden?.size ? mesh.source.filter((owner) => !hidden.has(owner)) : mesh.source
  const ids = hidden?.size
    ? mesh.triVerts.filter((_, i) => !hidden.has(mesh.source[Math.floor(i / 3)]))
    : mesh.triVerts
  const vertices: T.Vector3[] = []
  for (let i = 0; i < mesh.vertProperties.length; i += 3)
    vertices.push(new T.Vector3().fromArray(mesh.vertProperties, i))
  const faces: T.Vector3[] = []
  const adjacent = vertices.map(() => [] as T.Vector3[])
  const sources = new Float32Array(ids.length)
  visible.forEach((id, i) => sources.fill(id, i * 3, i * 3 + 3))
  // Group triangles only across existing smoothed display seams for picking.
  // These transient IDs never leave the renderer or change the Blood mesh.
  const patches = Uint32Array.from(visible, (_, i) => i)
  const patch = (i: number) => {
    while (patches[i] !== i) i = patches[i] = patches[patches[i]]
    return i
  }
  const edges = new Map<number, number>()
  const lines: number[] = []
  for (let i = 0; i < ids.length; i += 3) {
    const normal = T.Triangle.getNormal(
      vertices[ids[i]],
      vertices[ids[i + 1]],
      vertices[ids[i + 2]],
      new T.Vector3(),
    )
    faces.push(normal)
    for (let k = 0; k < 3; k++) {
      const a = ids[i + k],
        b = ids[i + ((k + 1) % 3)]
      adjacent[a].push(normal)
      const edge = Math.min(a, b) * vertices.length + Math.max(a, b)
      const other = edges.get(edge)
      if (other == null) {
        edges.set(edge, i)
        continue
      }
      // A face split or edge offset can leave both sides of the seam flat.
      // Use the same kernel support IDs for the visible line and the hit patches.
      const key = mesh.faceKeys[i / 3]
      const neighbor = mesh.faceKeys[other / 3]
      const sameFace = part.assembly || key === neighbor
      if (normal.dot(faces[other / 3]) < 0.965 || (!sameFace && regions?.has(key) && regions.has(neighbor))) {
        lines.push(...vertices[a].toArray(), ...vertices[b].toArray())
      } else if (sameFace && sources[i] === sources[other]) patches[patch(i / 3)] = patch(other / 3)
    }
  }
  for (let i = 0; i < patches.length; i++) patches[i] = patch(i)
  const pos = new Float32Array(ids.length * 3),
    normals = pos.slice()
  const sum = new T.Vector3()
  ids.forEach((id, i) => {
    vertices[id].toArray(pos, i * 3)
    const n = faces[Math.floor(i / 3)]
    sum.set(0, 0, 0)
    for (const m of adjacent[id]) if (m.dot(n) >= 0.965) sum.add(m)
    sum.normalize().toArray(normals, i * 3)
  })
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.BufferAttribute(pos, 3))
  geometry.setAttribute('normal', new T.BufferAttribute(normals, 3))
  geometry.setAttribute('owner', new T.BufferAttribute(sources, 1))
  const edgeGeometry = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(lines, 3))
  const highlight = new T.BufferAttribute(new Uint8Array(ids.length), 1)
  geometry.setAttribute('highlight', highlight)
  return { geometry, edgeGeometry, sources, patches, highlight }
}

export const materialTint = {
  Aluminum: [1, 1, 1],
  Steel: [0.78, 0.82, 0.88],
  Brass: [1.1, 0.86, 0.49],
  Graphite: [0.45, 0.46, 0.49],
}

// Blood assigns assembly owner IDs in document order, up to 32 occurrences.
const occurrenceLimit = 32

export function metal() {
  return new T.ShaderMaterial({
    uniforms: {
      tint: { value: new T.Vector3(1, 1, 1) },
      mixed: { value: false },
      occurrenceTint: { value: Array.from({ length: occurrenceLimit }, () => new T.Vector3()) },
      selectionColor: { value: new T.Color() },
      depthMap: { value: null as T.DepthTexture | null },
      res: { value: new T.Vector2() },
      pixel: { value: 1 },
      range: { value: 1 },
      ao: { value: 7 },
      hover: { value: -1 },
    },
    polygonOffset: true,
    polygonOffsetUnits: 1,
    polygonOffsetFactor: 1,
    vertexShader: `
      attribute float owner, highlight;
      uniform bool mixed;
      uniform vec3 tint, occurrenceTint[${occurrenceLimit}];
      varying float feature, picked;
      varying vec3 n, world, finish;
      void main(){
        finish=mixed ? occurrenceTint[int(owner)] : tint;
        feature=owner;
        picked=highlight;
        world=normal;
        n=normalMatrix*normal;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying float feature, picked;
      varying vec3 n, world, finish;
      uniform vec3 selectionColor;
      uniform float hover, pixel, range, ao;
      uniform vec2 res;
      uniform sampler2D depthMap;
      // Orthographic reconstruction in view space. Occlusion is limited
      // to nearby surfaces, so deep bores do not darken the outer walls.
      float occlusion(vec3 N){
        float sum=0.;
        vec2 dir=vec2(.8,.6);
        for(int i=0;i<32;i++){
          float r=(float(i)+1.)/32.;
          vec2 d=dir*ao*(.04+.96*r*r);
          vec2 uv=(gl_FragCoord.xy+d/pixel)/res;
          float dz=(gl_FragCoord.z-texture2D(depthMap,uv).r)*range;
          vec3 v=vec3(d,dz);
          float l=length(v);
          float facing=max(0.,dot(v,N)/l-.085);
          sum+=facing*(1.-smoothstep(.0,ao*1.65,l));
          dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
        }
        return clamp(1.-sum*.064,.42,1.);
      }
      void main(){
        vec3 N=normalize(n);
        vec3 W=normalize(world);
        float top=max(W.z,0.);
        float key=dot(N, normalize(vec3(-.54,.71,.55)));
        float band=N.x*.91-N.y*.16;
        float high=.155*exp(-45.*pow(abs(band+.31),2.))+.195*exp(-34.*pow(abs(band-.76),2.));
        float dark=.090*exp(-60.*pow(abs(band-.36),2.));
        float satin=.54+.21*key+.040*N.z-.075*N.x+(high-dark)*(1.-top);
        satin=mix(satin,.855+.065*key,top*top);
        satin+=.09*pow(1.-abs(N.z),3.);
        vec3 color=vec3(satin-.044,satin-.009,satin+.034)*finish;
        color*=occlusion(N);
        if(abs(feature-999.)<.1) color=mix(color,vec3(1.,.49,.1),.62);
        // Use a lighter tint under the sketch grid than on a selected face.
        if(picked > .5) color=mix(color,selectionColor,picked > 1.5 ? .16 : .44);
        if(picked < .5 && abs(feature-hover)<.1) color=mix(color,vec3(1.,.41,.08),.36);
        gl_FragColor=vec4(color,1.);
      }`,
  })
}

export function grid() {
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    uniforms: {
      pitch: { value: 10 },
      gridColor: { value: new T.Color() },
      fade: { value: 1 },
      sketch: { value: false },
      pixelRatio: { value: 1 },
      uColor: { value: new T.Color() },
      vColor: { value: new T.Color() },
    },
    vertexShader: `varying vec2 xy;
      uniform bool sketch;
      void main(){
        xy=position.xy*vec2(length(modelMatrix[0].xyz),length(modelMatrix[1].xyz));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        // The background grid follows the camera without being clipped by
        // its near and far planes. Only a sketch grid has a support depth.
        if(!sketch) gl_Position.z=gl_Position.w;
      }`,
    fragmentShader: `varying vec2 xy;
      uniform float pitch, fade, pixelRatio;
      uniform vec3 gridColor, uColor, vColor;
      uniform bool sketch;

      // One CSS pixel of coverage measured perpendicular to each projected line.
      // Fade compressed subdivisions independently at grazing view angles.
      float lines(vec2 p, vec2 period) {
        vec2 d=abs(fract(p+.5)-.5)*period;
        vec2 ink=clamp(.5*pixelRatio+.5-d,0.,1.)*smoothstep(3.,10.,period/pixelRatio);
        return max(ink.x,ink.y);
      }
      void main(){
        vec2 p=xy/pitch;
        vec2 dx=dFdx(p), dy=dFdy(p);
        vec2 period=inversesqrt(max(dx*dx+dy*dy,vec2(1e-12)));
        vec3 col=gridColor;
        float minor=lines(p,period), major=lines(p/5.,period*5.);
        float a=max(minor*.058,major*.12);
        if(sketch){
          a*=1.5;
          vec2 axes=abs(p)*period;
          float ink=clamp(.65*pixelRatio+.5-min(axes.x,axes.y),0.,1.);
          col=mix(col,axes.x<axes.y?vColor:uColor,ink);
          a=max(a,.4*ink);
        }
        gl_FragColor=vec4(col,a*fade);
      }`,
  })
  return new T.Mesh(new T.PlaneGeometry(1, 1), mat)
}

export function contact(part: Pick<Part, 'box' | 'mesh'>, size: number) {
  const mask = document.createElement('canvas')
  const n = (mask.width = mask.height = 512)
  const ctx = mask.getContext('2d')!
  const { mesh, box } = part
  const span = size * 1.35
  const cx = (box.min[0] + box.max[0]) / 2,
    cy = (box.min[1] + box.max[1]) / 2
  const v = mesh.vertProperties
  // Accumulate the silhouette in small batches. A single filtered path can
  // spend seconds resolving overlapping triangles in a detailed assembly.
  let batch = 0
  ctx.beginPath()
  for (let i = 0; i < mesh.triVerts.length; i += 3) {
    const a = mesh.triVerts[i] * 3,
      b = mesh.triVerts[i + 1] * 3,
      c = mesh.triVerts[i + 2] * 3
    if ((v[b] - v[a]) * (v[c + 1] - v[a + 1]) >= (v[c] - v[a]) * (v[b + 1] - v[a + 1])) continue
    for (let k = 0; k < 3; k++) {
      const idx = mesh.triVerts[i + k] * 3
      const x = n * (0.5 + (v[idx] - cx) / span),
        y = n * (0.5 - (v[idx + 1] - cy) / span)
      if (!k) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.closePath()
    if (++batch === 256) {
      ctx.fill()
      ctx.beginPath()
      batch = 0
    }
  }
  if (batch) ctx.fill()
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = n
  const shadow = canvas.getContext('2d')!
  shadow.filter = 'blur(11px)'
  shadow.drawImage(mask, 0, 0)
  const m = new T.Mesh(
    new T.PlaneGeometry(span, span),
    new T.MeshBasicMaterial({
      map: new T.CanvasTexture(canvas),
      color: 0x35475a,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
    }),
  )
  m.position.set(cx, cy, box.min[2] - size * 0.012)
  return m
}

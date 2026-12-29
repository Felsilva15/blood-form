import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { startEngine, type Part } from '../src/engine.ts'
import { feature } from '../src/project.ts'
import { housing } from './fixtures.ts'

const engine = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
const block = feature({ width: 60, length: 30, depth: 10 })

// Walk only the entities reachable from each exported solid. Check that every
// boundary has a reversed neighbor and integrate the loops, including holes.
function checkStep(part: Part, solidCount: number) {
  const text = new TextDecoder().decode(part.analytic ? engine.facetedStep(part) : engine.step(part))
  assert.match(text, /^ISO-10303-21;\nHEADER;/)
  assert.match(text, /FILE_SCHEMA\(\('AUTOMOTIVE_DESIGN'\)\)/)
  assert.match(text, /SI_UNIT\(\.MILLI\.,\.METRE\.\)/)
  assert.match(text, /ENDSEC;\nEND-ISO-10303-21;\n$/)
  const entities = new Map<string, string>()
  for (const [, id, body] of text.matchAll(/(#\d+)\s*=\s*([^;]+);/g)) {
    assert(!entities.has(id))
    entities.set(id, body)
  }
  const refs = (body: string): string[] => body.match(/#\d+/g) ?? []
  for (const body of entities.values()) for (const id of refs(body)) assert(entities.has(id), id)
  function get(id: string, type: string) {
    const body = entities.get(id)!
    assert(body?.startsWith(type + '('), id + ' expected ' + type)
    return body
  }
  const shape = [...entities.values()].find((s) => s.startsWith('ADVANCED_BREP_SHAPE_REPRESENTATION('))!
  const solids = refs(shape).filter((id) =>
    /^(MANIFOLD_SOLID_BREP|BREP_WITH_VOIDS)\(/.test(entities.get(id)!),
  )
  assert.equal(solids.length, solidCount)
  let volume = 0
  const limits = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]
  function checkShell(id: string, sign: number) {
    const edges = new Set<string>()
    const shell = get(id, 'CLOSED_SHELL')
    for (const face of refs(shell)) {
      const ids = refs(get(face, 'ADVANCED_FACE'))
      get(ids.pop()!, 'PLANE')
      let outer = 0
      for (const bound of ids) {
        const type = entities.get(bound)!.startsWith('FACE_OUTER_BOUND(') ? 'FACE_OUTER_BOUND' : 'FACE_BOUND'
        if (type === 'FACE_OUTER_BOUND') outer++
        const segments = refs(get(refs(get(bound, type))[0], 'EDGE_LOOP')).map((id) => {
          const oriented = get(id, 'ORIENTED_EDGE')
          const edge = refs(oriented)[0]
          const [a, b, line] = refs(get(edge, 'EDGE_CURVE'))
          get(line, 'LINE')
          const forward = oriented.endsWith('.T.)')
          const key = edge + ' ' + (forward ? '+' : '-')
          assert(!edges.has(key))
          edges.add(key)
          return forward ? [a, b] : [b, a]
        })
        const loop = segments.map(([a, b], i) => {
          assert.equal(b, segments[(i + 1) % segments.length][0])
          return refs(get(a, 'VERTEX_POINT'))[0]
        })
        assert.equal(new Set(loop).size, loop.length)
        assert(loop.length >= 3)
        const points = loop.map((key) => {
          const p = get(key, 'CARTESIAN_POINT').split('(').pop()!.split(')')[0].split(',').map(Number)
          assert.equal(p.length, 3)
          p.forEach((v, k) => {
            assert(Number.isFinite(v))
            limits[k] = Math.min(limits[k], v)
            limits[k + 3] = Math.max(limits[k + 3], v)
          })
          return p
        })
        const [a] = points
        for (let i = 2; i < points.length; i++) {
          const b = points[i - 1],
            c = points[i]
          volume +=
            (sign *
              (a[0] * (b[1] * c[2] - b[2] * c[1]) +
                a[1] * (b[2] * c[0] - b[0] * c[2]) +
                a[2] * (b[0] * c[1] - b[1] * c[0]))) /
            6
        }
      }
      assert.equal(outer, 1)
    }
    for (const edge of edges) assert(edges.has(edge.slice(0, -1) + (edge.endsWith('+') ? '-' : '+')))
  }
  for (const id of solids) {
    const [outer, ...voids] = refs(entities.get(id)!)
    checkShell(outer, 1)
    for (const key of voids) {
      const oriented = get(key, 'ORIENTED_CLOSED_SHELL')
      assert(oriented.endsWith('.F.)'))
      checkShell(refs(oriented)[0], -1)
    }
  }
  assert(Math.abs(volume - part.volume) < 1e-5, `${volume} vs ${part.volume}`)
  ;[...part.box.min, ...part.box.max].forEach((n, i) => assert(Math.abs(limits[i] - n) < 1e-7))
  return text
}

test('STEP combines planar triangles and preserves through holes and finished edges', () => {
  const box = checkStep(engine.build([block])!, 1)
  assert.equal(box.match(/=ADVANCED_FACE\(/g)?.length, 6)
  assert.equal(box.match(/=EDGE_CURVE\(/g)?.length, 12)
  const bore = feature({ shape: 1, width: 6, reference: 1, cut: true, through: true })
  const drilled = checkStep(engine.build([block, bore])!, 1)
  assert.equal(drilled.match(/=FACE_BOUND\(/g)?.length, 2)
  checkStep(engine.build(housing().features)!, 1)
})

test('STEP keeps fastened occurrences separate in world coordinates and skips suppressed instances', () => {
  const a = { x: 100, y: 20, z: 3, angle: 90 }
  const b = { x: 70, y: 0, z: 10, angle: 15, parent: 1 }
  checkStep(engine.build([block], [a, b, { ...a, suppressed: true }])!, 2)
})

test('STEP attaches enclosed cavities to the correct solid in each occurrence', () => {
  const voids = feature({ width: 5, length: 4, depth: 2, z: 5, cut: true, nx: 2, dx: 12 })
  const first = { x: 0, y: 0, z: 0, angle: 0 }
  const p = engine.build([block, voids], [first, { ...first, x: 3 }])!
  assert(Math.abs(p.volume - 2 * (18000 - 2 * 5 * 4 * 2)) < 1e-6)
  const text = checkStep(p, 2)
  assert.equal(text.match(/=BREP_WITH_VOIDS\('Solid \d+',#\d+,\(#\d+,#\d+\)\)/g)?.length, 2)
  assert.equal(text.match(/=ORIENTED_CLOSED_SHELL\('',\*,#\d+,\.F\.\)/g)?.length, 4)
  assert.equal(text.match(/=CLOSED_SHELL\(/g)?.length, 6)
})

test('STEP rejects open, reversed, non-manifold and degenerate topology', () => {
  const p = engine.build([block])!
  const { vertProperties: v, triVerts: t } = p.mesh
  function reject(triVerts: Uint32Array, vertProperties = v) {
    assert.throws(() => engine.step({ ...p, mesh: { ...p.mesh, vertProperties, triVerts } }), /STEP/)
  }
  reject(t.slice(3))
  reject(t.slice(1))
  reject(t.with(0, 0xffffffff))
  reject(t.with(0, t[1]))
  reject(t.with(0, t[1]).with(1, t[0]))
  reject(t.slice().reverse())
  reject(new Uint32Array([...t, ...t]))
  reject(t, v.with(0, NaN))
  reject(
    t,
    v.map((n, i) => (i % 3 === 2 ? 0 : n)),
  )
  checkStep(p, 1)
})

// Fail closed on new kernel imports or runtime packages. Geometry belongs
// to the authored Blood package, never to a host callback or renderer.
import { readFileSync, readdirSync } from 'node:fs'
import { strict as assert } from 'node:assert'
const file = (p) => readFileSync(p, 'utf8')
assert.deepEqual(
  Object.keys(JSON.parse(file('package.json')).dependencies).sort(),
  ['lucide', 'three'],
  'Review runtime dependencies under AGENTS.md before adding anything.',
)
assert.equal(file('scripts/imports.txt').trim(), 'cad_receive')
assert.equal(
  file('kernel/package.blood').replaceAll(/\s+/g, ''),
  'Package{name:"bloodform"version:"0.1.0"ffi:Ffi{symbols:["cad_*"]}}',
)
const source = readdirSync('kernel', { recursive: true })
  .filter((s) => s.endsWith('.blood'))
  .map((s) => file('kernel/' + s))
  .join('\n')
assert.deepEqual(source.match(/extern\s+service\s+\w+/g), ['extern service Display'])
assert(!/\b(?:std\.os|std\.sys|std\.Unsafe|std\.ffi)\b|@c_fn/.test(source))
const compiled = new WebAssembly.Module(readFileSync('src/bloodform.wasm'))
assert.deepEqual(WebAssembly.Module.imports(compiled), [
  { module: 'env', name: 'cad_receive', kind: 'function' },
])
const functions = new Set(
  WebAssembly.Module.exports(compiled)
    .filter((entry) => entry.kind === 'function')
    .map((entry) => entry.name),
)
for (const name of [
  'cad_build',
  'cad_cam_plan',
  'cad_cam_layout',
  'cad_cam_strategy',
  'cad_cam_guide',
  'cad_cam_channels',
  'cad_cam_nest',
  'cad_cam_wire',
  'cad_cam_probe',
  'cad_cam_mesh',
  'cad_cam_process',
  'cad_cam_chain',
  'cad_cam_workcell',
  'cad_cam_pilot',
  'cad_cam_replay',
  'cad_cam_frame',
  'cad_cam_batch',
  'cad_cam_setup',
  'cad_cam_revision',
  'cad_cam_model',
  'cad_cam_part',
  'cad_cam_targets',
  'cad_gallery_count',
  'cad_gallery_run',
  'cad_gallery_batch',
]) {
  assert(functions.has(name), 'Missing Blood kernel entry point ' + name)
}
assert(
  !/from\s+['"](?!\.\/project\.ts)/.test(file('src/engine.ts')),
  'Only the declaration of the project format belongs in the transport adapter.',
)
console.log('Blood CAD and CAM kernel verified · output-only ABI')

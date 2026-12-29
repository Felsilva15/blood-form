import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { posix, sep } from 'node:path'

const read = (file) => readFileSync(file, 'utf8')
const registry = JSON.parse(read('ui/registry.json'))
const sources = readdirSync('ui/src', { recursive: true })
  .filter((file) => file.endsWith('.blood'))
  .map((file) => posix.join('src', file.split(sep).join('/')))
assert.deepEqual(
  sources.sort(),
  Object.keys(registry.sha256).sort(),
  'Review changes to BloodUI registry sources',
)
for (const file of sources) {
  const hash = createHash('sha256')
    .update(readFileSync('ui/' + file))
    .digest('hex')
  assert.equal(hash, registry.sha256[file], 'Unexpected BloodUI change in ' + file)
}
assert.match(read('ui/package.blood'), /name: "ui", source: \.Blood/)
assert.match(read('ui/package.lock'), /path: "pkg\/ui"/)
// Require all visible workbench controls to use the BloodUI DOM adapter.
for (const file of readdirSync('ui').filter((file) => file.endsWith('.blood') && file !== 'dom.blood')) {
  const source = read('ui/' + file)
  assert.doesNotMatch(source, /<(button|select|textarea|details|kbd)\b|<input(?! hidden type=\\"file)/, file)
}

const module = new WebAssembly.Module(readFileSync('src/workbench.wasm'))
assert.deepEqual(WebAssembly.Module.imports(module), [])
assert(WebAssembly.Module.exports(module).some((e) => e.name === 'ui_render' && e.kind === 'function'))
assert(WebAssembly.Module.exports(module).some((e) => e.name === 'ui_gallery' && e.kind === 'function'))
assert.match(readFileSync('src/panels.ts', 'utf8'), /workbench\.wasm\?url/)
assert.doesNotMatch(readFileSync('index.html', 'utf8'), /<(?:button|canvas|aside|header|nav)\b/)
console.log('Blood workbench verified · %d BloodUI sources · standalone UI module', sources.length)

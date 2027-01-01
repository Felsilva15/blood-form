import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

const dir = process.argv[2]
const require = createRequire(join(dir, 'package.json'))
const manifest = require('./package.json')
const { languages, grammars } = manifest.contributes
assert.equal(manifest.publisher, 'anomalyco')
assert.equal(manifest.name, 'blood')
assert.equal(manifest.main, undefined)
assert.equal(manifest.browser, undefined)
assert.equal(manifest.scripts, undefined)
assert.ok(languages.some(({ id, extensions }) => id === 'blood' && extensions.includes('.blood')))
const { scopeName, path } = grammars.find(({ language }) => language === 'blood')
const tm = require('vscode-textmate')
const onig = require('vscode-oniguruma')
await onig.loadWASM(readFileSync(require.resolve('vscode-oniguruma/release/onig.wasm')))
const registry = new tm.Registry({
  onigLib: Promise.resolve(onig),
  loadGrammar: async () => tm.parseRawGrammar(readFileSync(join(dir, path), 'utf8'), path),
})
const grammar = await registry.loadGrammar(scopeName)

function checkLine(source, expected) {
  const { tokens } = grammar.tokenizeLine(source, tm.INITIAL)
  for (const [part, scope] of Object.entries(expected)) {
    const i = source.indexOf(part)
    const token = tokens.find(({ startIndex, endIndex }) => startIndex <= i && i < endIndex)
    assert.equal(token?.scopes.at(-1), scope + '.blood', part)
  }
}

checkLine('priv fn viewport_gesture(mode:str,p:ViewportPointer) -> str {', {
  priv: 'storage.modifier',
  fn: 'storage.type',
  viewport_gesture: 'entity.name.function',
  str: 'support.type.primitive',
  ViewportPointer: 'entity.name.type',
  '->': 'keyword.operator',
})
checkLine('if p.button==2 { return "orbit" } // drag', {
  if: 'keyword.control',
  2: 'constant.numeric',
  orbit: 'string.quoted.double',
  drag: 'comment.line.double-slash',
})
checkLine('@derive(Copy, std.Json)', { derive: 'entity.name.attribute' })
checkLine('let text = "${show(Row { x: 0xffu64 })} $label"', {
  show: 'entity.name.function',
  '0xffu64': 'constant.numeric',
  $label: 'variable.interpolation',
})
checkLine('let raw = r#"// $value"#', { $value: 'string.quoted.double.raw' })

// Carry the TextMate state across lines, as the editor does. An unterminated
// scope can turn the remainder of an otherwise valid file into a single color.
const cwd = new URL('../../../', import.meta.url)
const files = globSync(['kernel/**/*.blood', 'ui/*.blood', 'ui/src/**/*.blood'], { cwd })
for (const area of ['cad', 'cam', 'shared', 'gallery']) {
  assert.ok(files.some((file) => file.startsWith(`kernel/${area}/`)), `No kernel/${area} sources`)
}
assert.ok(files.includes('ui/commands.blood'))
for (const file of files) {
  let state = tm.INITIAL
  for (const line of readFileSync(new URL(file, cwd), 'utf8').split(/\r?\n/)) {
    state = grammar.tokenizeLine(line, state).ruleStack
  }
  assert.equal(state.depth, 1, file)
}
registry.dispose()
console.log('Verified Blood highlighting in ' + files.length + ' files')

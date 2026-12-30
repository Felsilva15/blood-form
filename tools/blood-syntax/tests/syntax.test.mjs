import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import '../github/blood.js'

const { tokenizeLine } = globalThis.BloodSyntax
function check(text, state) {
  const result = tokenizeLine(text, state)
  assert.equal(result.tokens.map((t) => t.text).join(''), text)
  return result
}
function values(text, kind) {
  return check(text)
    .tokens.filter((t) => t.kind === kind)
    .map((t) => t.text)
}

test('Blood declarations, labels, and receiver methods', () => {
  const line = '@derive(Copy) priv fn Line.total(p: view Line) -> f64 { p.qty.to_f64() }'
  assert.deepEqual(values(line, 'attribute'), ['@derive'])
  assert.deepEqual(values(line, 'keyword'), ['priv', 'fn', 'view'])
  assert.deepEqual(values(line, 'type'), ['Copy', 'Line', 'Line', 'f64'])
  assert.deepEqual(values(line, 'field'), ['p', 'qty'])
  assert.deepEqual(values(line, 'function'), ['total', 'to_f64'])
  assert.deepEqual(values('namespace shop.cart', 'namespace'), ['shop', 'cart'])
  assert.deepEqual(values('pub fn twice<T>(x: T) -> T { x }', 'function'), ['twice'])
  assert.deepEqual(values('drag:bool=true', 'constant'), ['true'])
  assert.deepEqual(values('a.view() == x.move', 'keyword'), [])
})

test('typed numbers, inclusive ranges, and scientific notation', () => {
  const code = 'for k in 0..=42u64 { x= -1.5e-7f64 + 2.0f64.sqrt() } // 123'
  assert.deepEqual(values(code, 'number'), ['0', '42u64', '1.5e-7f64', '2.0f64'])
  assert.ok(values(code, 'operator').includes('..='))
  assert.deepEqual(values(code, 'comment'), ['// 123'])
  assert.deepEqual(values('assert p.0 == 123_456i32 && true', 'number'), ['0', '123_456i32'])
})

test('comments, escapes and nested interpolation stay in their own scopes', () => {
  const line = '"https://site/$$$name.${keycap("${x + 3}")} \\"<tag>\\"" // 中文'
  assert.deepEqual(values(line, 'comment'), ['// 中文'])
  assert.deepEqual(values(line, 'function'), ['keycap'])
  assert.deepEqual(values(line, 'interpolation'), ['$name', '${', '${', '}', '}'])
  assert.deepEqual(values(line, 'escape'), ['$$', '\\"', '\\"'])
  assert.deepEqual(check(line).state, [])
  assert.deepEqual(check('"${if p { "a" } else { "b" }}"').state, [])
  assert.deepEqual(values('/// "fn" ${0}', 'keyword'), [])
})

test('raw strings span lines without bleeding between left and right diff contexts', () => {
  const first = check('let doc=r##"a"#')
  const left = check('// $name <script>"## + page()', first.state)
  const right = check('} ${let x} //', first.state)
  assert.deepEqual(left.state, [])
  assert.deepEqual(
    left.tokens.filter((t) => t.kind === 'function').map((t) => t.text),
    ['page'],
  )
  assert.deepEqual(right.state, first.state)
  assert.ok(right.tokens.every((t) => t.kind === 'string'))
  assert.deepEqual(check('end"##', right.state).state, [])
})

test('every Blood source in the checkout round-trips and ends outside string literals', () => {
  const root = fileURLToPath(new URL('../../../', import.meta.url))
  for (const folder of ['kernel', 'ui']) {
    const dir = join(root, folder)
    for (const name of readdirSync(dir, { recursive: true }).filter(
      (n) => n.endsWith('.blood') && !n.startsWith('.blood/'),
    )) {
      let state
      for (const line of readFileSync(join(dir, name), 'utf8').split('\n')) {
        state = check(line, state).state
      }
      assert.deepEqual(state, [], name)
    }
  }
})

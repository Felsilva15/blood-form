import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { chromium } from '@playwright/test'

const extension = fileURLToPath(new URL('../github/', import.meta.url))
const manifest = JSON.parse(readFileSync(extension + 'manifest.json', 'utf8'))

// Load the same scripts as the manifest, using local fixtures for GitHub's
// React commit/blob views and its HTML PR view. No account or network needed.
test('GitHub highlights only Blood, retains inline markup and updates lazy rows', async (t) => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' })
  t.after(() => browser.close())
  const page = await browser.newPage()
  await page.route('**/*', (route) => route.fulfill({ contentType: 'text/html', body: '<main></main>' }))
  await page.goto('https://github.com/example/repo/commit/id')
  const [script] = manifest.content_scripts
  assert.deepEqual(script.matches, ['https://github.com/*'])
  assert.equal(manifest.permissions, undefined)
  const html = `
    <table data-diff-anchor="a" aria-label="Diff for: ui/commands.blood">
      <tr><td><code>1</code></td><td><code>1</code></td><td>
        <code class="diff-text"><div class="diff-text-inner">priv fn f<span class="x">oo</span>() {</div></code>
      </td></tr>
      <tr><td><code></code></td><td><code>2</code></td><td>
        <code class="diff-text addition"><span class="diff-text-marker">+</span><div class="diff-text-inner">return true</div></code>
      </td></tr>
    </table>
    <table data-diff-anchor="b" aria-label="Diff for: ui/commands.blood.ts">
      <tr><td><code>1</code></td><td><code>1</code></td><td>
        <code class="diff-text"><div class="diff-text-inner">fn skip_me()</div></code>
      </td></tr>
    </table>
    <button>Review</button>
  `
  const main = page.locator('main')
  await main.evaluate((el, html) => {
    el.innerHTML = html
  }, html)
  const before = await main.innerHTML()
  for (const path of script.css) await page.addStyleTag({ path: extension + path })
  for (const path of script.js) await page.addScriptTag({ path: extension + path })
  const words = (kind) =>
    page.evaluate((kind) => {
      return Array.from(CSS.highlights.get('blood-' + kind) ?? [], (r) => {
        const range = document.createRange()
        range.setStart(r.startContainer, r.startOffset)
        range.setEnd(r.endContainer, r.endOffset)
        return range.toString()
      })
    }, kind)
  const redraw = () =>
    page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    )
  assert.deepEqual(await words('function'), ['foo'])
  assert.deepEqual(await words('keyword'), ['priv', 'fn', 'return'])
  assert.equal(await main.innerHTML(), before)
  const color = () =>
    page
      .locator('.diff-text-inner')
      .first()
      .evaluate((el) => getComputedStyle(el, '::highlight(blood-keyword)').color)
  const light = await color()
  await page.evaluate(() => (document.documentElement.dataset.colorMode = 'dark'))
  assert.notEqual(await color(), light)
  await page.locator('span.x').evaluate((el) => (el.firstChild.data = 'ast'))
  await redraw()
  assert.deepEqual(await words('function'), ['fast'])

  // Split PR rows can start a raw string on one side and ordinary code
  // on the other. A hidden hunk must stop the raw string carrying over.
  await main.evaluate((el) => {
    el.innerHTML = `<div class="js-file" data-tagsearch-path="ui/a.blood">
    <table data-diff-anchor="c"><tbody></tbody></table></div>`
  })
  await redraw()
  assert.deepEqual(await words('function'), [])
  await page.locator('tbody').evaluate((el) => {
    for (const [n, left, right] of [
      [1, 'r#"start', 'true'],
      [2, 'if', 'false'],
      [10, 'else', 'return'],
    ]) {
      const row = el.insertRow()
      for (const text of [left, right]) {
        row.insertCell().dataset.lineNumber = n
        const cell = row.insertCell()
        cell.className = 'blob-code js-file-line'
        const span = cell.appendChild(document.createElement('span'))
        span.className = 'blob-code-inner'
        span.textContent = text
      }
    }
  })
  await redraw()
  assert.deepEqual(await words('constant'), ['true', 'false'])
  assert.deepEqual(await words('string'), ['r#"', 'start', 'if'])
  assert.deepEqual(await words('keyword'), ['else', 'return'])

  await main.evaluate((el) => {
    history.pushState({}, '', '/example/repo/blob/main/ui/a.blood')
    el.innerHTML =
      '<div class="react-code-lines"><div class="react-code-text" id="LC1">fn display()</div></div>'
  })
  await redraw()
  assert.deepEqual(await words('function'), ['display'])
  // Navigation between two files containing identical text can reuse the DOM.
  await page.evaluate(() => history.pushState({}, '', '/example/repo/blob/main/ui/file.ts'))
  await redraw()
  assert.deepEqual(await words('function'), [])
})

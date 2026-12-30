import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync, readFileSync, symlinkSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import test from 'node:test'
import { chromium } from '@playwright/test'

test('offline source and diff reader uses real Git offsets, exact text and no requests', async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'blood-review-test-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const git = (...args) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Test',
        '-c',
        'user.email=test@example.invalid',
        '-c',
        'commit.gpgSign=false',
        ...args,
      ],
      { cwd },
    )
  const output = join(cwd, 'review.html')
  const cli = fileURLToPath(new URL('../review.mjs', import.meta.url))
  const build = (...args) =>
    execFileSync(process.execPath, [cli, ...args, '--out', output], { cwd, stdio: 'pipe' })
  const write = (name, text) => writeFileSync(join(cwd, name), text)
  git('init', '-q')
  const long = '// context\n'.repeat(55)
  const before = 'priv fn old() {\n    return 2\n}\n' + long + 'const OLD = 1\n'
  const code =
    'priv fn changed() {\n    let msg = "</script><script>window.oops=true</script>"\n    return 3\n}\n' +
    long +
    'const NEW = 1'
  write('a.blood', before)
  write('same.blood', 'namespace sample\n')
  write('deleted.blood', 'let old = 10\n')
  write('private.txt', 'sensitive contents')
  symlinkSync('private.txt', join(cwd, 'link.blood'))
  git('add', '.')
  git('commit', '-qm', 'initial')
  write('a.blood', code)
  write('new.blood', 'let new = 30\n')
  unlinkSync(join(cwd, 'deleted.blood'))
  git('add', '.')
  git('commit', '-qm', '</script><script>window.oops=true</script>')
  build()
  assert.ok(!readFileSync(output, 'utf8').includes('sensitive contents'))
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' })
  t.after(() => browser.close())
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (!r.url().startsWith('file:')) errors.push(r.url())
  })
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(output).href)
  const view = (mode) => page.locator('[data-mode="' + mode + '"]').click()
  const rows = (selector) => page.locator(selector).allTextContents()
  const source = () => rows('#code code')
  assert.equal(await page.locator('#changes small').textContent(), '3')
  assert.equal(await page.locator('#all small').textContent(), '4')
  assert.deepEqual(await rows('.cell:nth-child(odd) code'), before.trimEnd().split('\n'))
  assert.deepEqual(await rows('.cell:nth-child(even) code'), code.split('\n'))
  await page.click('#next')
  assert.ok(await page.locator('#code').evaluate((e) => e.scrollTop > 0))
  await page.click('#previous')
  assert.equal(await page.locator('#code').evaluate((e) => e.scrollTop), 0)
  await view('unified')
  assert.deepEqual(await rows('.cell:not(.del) code'), code.split('\n'))
  await view('source')
  assert.deepEqual(await source(), code.split('\n'))
  assert.equal(await page.evaluate(() => window.oops), undefined)
  await page.locator('#symbols button').last().click()
  assert.equal(await page.locator('.jumped code').textContent(), 'const NEW = 1')
  const color = () =>
    page
      .locator('.blood-keyword')
      .first()
      .evaluate((e) => getComputedStyle(e).color)
  const dark = await color()
  await page.click('#theme')
  assert.notEqual(await color(), dark)
  await view('split')
  await page.locator('[title="deleted.blood"]').click()
  assert.deepEqual(await rows('.cell.del code'), ['let old = 10'])
  await page.locator('[title="new.blood"]').click()
  assert.deepEqual(await rows('.cell.add code'), ['let new = 30'])
  await page.click('#all')
  await page.keyboard.press('/')
  await page.keyboard.type('same')
  await page.keyboard.press('Enter')
  assert.deepEqual(await source(), ['namespace sample'])
  assert.equal(await page.locator('[data-mode=split]').isDisabled(), true)
  await page
    .locator('#local')
    .setInputFiles({ name: 'external.blood', mimeType: 'text/plain', buffer: Buffer.from('fn foo() {}\n') })
  await page.locator('#name[title="Local/external.blood"]').waitFor({ timeout: 2000 })
  assert.deepEqual(await source(), ['fn foo() {}'])
  assert.equal(await page.locator('#code .blood-function').textContent(), 'foo')
  write('a.blood', 'test "tiny" { assert true }\n')
  write('untracked.blood', 'not tracked')
  build('--worktree')
  await page.setViewportSize({ width: 390, height: 810 })
  await page.reload()
  assert.equal(await page.locator('#all small').textContent(), '3')
  assert.equal(await page.locator('[data-mode=unified]').getAttribute('aria-pressed'), 'true')
  assert.equal(await page.locator('#sidebar').isVisible(), false)
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
  assert.deepEqual(await rows('.cell.add code'), ['test "tiny" { assert true }'])
  build('HEAD^')
  await page.reload()
  assert.equal(await page.locator('#changes small').textContent(), '3')
  assert.deepEqual(errors, [])
  write('review.html', 'not generated')
  assert.throws(() => build())
  assert.equal(readFileSync(output, 'utf8'), 'not generated')
})

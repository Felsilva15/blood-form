import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('the repository commit hook enforces conventional subjects and breaking footers', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'commit-check-'))
  try {
    const file = join(dir, 'message')
    const check = () => execFileSync('sh', ['.githooks/commit-msg', file], { stdio: 'pipe' })
    for (const valid of [
      'fix(cam): validate a saved setup',
      'feat!: change the job format',
      'docs: describe the editor\n\nBody\n\nBREAKING CHANGE: migrate saved jobs',
      'chore(ci): publish the site\n# comment',
    ]) {
      await writeFile(file, valid)
      check()
    }
    for (const invalid of [
      '',
      'Add setup editor',
      'fix:missing space',
      'feat( ): scope',
      'feat:   ',
      'a: x\nmissing blank',
      'fix: x\n\nbreaking change: missing uppercase',
    ]) {
      await writeFile(file, invalid)
      assert.throws(check)
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

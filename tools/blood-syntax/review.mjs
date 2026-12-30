// Build a self-contained, read-only review from Git. Source files never run.
import { execFileSync } from 'node:child_process'
import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const usage = 'Usage: node tools/blood-syntax/review.mjs [revision | --worktree] [--out review.html]'
const args = process.argv.slice(2)
if (args.includes('--help')) {
  console.log(usage)
  process.exit(0)
}
let output = resolve(here, 'dist/BloodReview.html')
const to = args.indexOf('--out')
if (to >= 0 && args[to + 1]) output = resolve(args.splice(to, 2)[1])
const working = args[0] === '--worktree'
if (args.length > 1 || (!working && args[0]?.startsWith('-')) || !/\.html$/i.test(output))
  throw new Error(usage)
const signature = '<!doctype html>\n<!-- Blood Review -->'
if (
  existsSync(output) &&
  (!lstatSync(output).isFile() || !readFileSync(output, 'utf8').startsWith(signature))
)
  throw new Error('Choose a new output path. This is not a generated Blood review.')

const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trimEnd()
const git = (...args) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
const commit = git(
  'rev-parse',
  '--verify',
  '--end-of-options',
  (working ? 'HEAD' : args[0] || 'HEAD') + '^{commit}',
).trim()
const parent = working ? commit : git('show', '-s', '--format=%P', commit).trim().split(' ')[0]
const after = working ? null : commit
function paths(rev) {
  if (!rev) return new Set()
  // Only regular, tracked files. Never follow a symlink into unrelated local data.
  const listing = git('ls-tree', '-rz', rev)
  return new Set(
    listing
      .split('\0')
      .filter((entry) => entry.startsWith('100') && entry.endsWith('.blood'))
      .map((entry) => entry.slice(entry.indexOf('\t') + 1)),
  )
}
const oldNames = paths(parent)
const newNames = working
  ? new Set(
      git('ls-files', '-z', '--cached', '--', '*.blood')
        .split('\0')
        .filter((name) => name && lstatSync(resolve(root, name), { throwIfNoEntry: false })?.isFile()),
    )
  : paths(after)
const files = []
const lineCount = (text) => (text === '' ? 0 : text.split('\n').length - Number(text.endsWith('\n')))
for (const path of new Set([...newNames, ...oldNames])) {
  const source = newNames.has(path)
    ? working
      ? readFileSync(resolve(root, path), 'utf8')
      : git('cat-file', 'blob', after + ':' + path)
    : null
  const before = oldNames.has(path) ? git('cat-file', 'blob', parent + ':' + path) : null
  const file = { path, source }
  if (source !== before) {
    file.before = before
    if (source === null || before === null) {
      file.hunks = [[0, lineCount(before ?? ''), 0, lineCount(source ?? '')]]
    } else {
      const diff = git(
        '--literal-pathspecs',
        'diff',
        '--text',
        '--no-color',
        '--no-ext-diff',
        '--no-textconv',
        '--no-renames',
        '-U0',
        parent,
        ...(working ? [] : [after]),
        '--',
        path,
      )
      // Git counts from one except for empty ranges. Store zero-based offsets on both sides.
      file.hunks = Array.from(
        diff.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm),
        ([, l, del = '1', r, add = '1']) => [+l - Number(+del !== 0), +del, +r - Number(+add !== 0), +add],
      )
    }
  }
  files.push(file)
}
const data = {
  repo: basename(root),
  base: parent.slice(0, 7),
  revision: working ? 'Working tree' : commit.slice(0, 7),
  title: working ? 'Uncommitted changes' : git('show', '-s', '--format=%s', commit).trim(),
  files,
}
const read = (name) => readFileSync(resolve(here, name), 'utf8')
const markup = read('viewer/index.html')
  .replace('/* styles */', () => read('github/colors.css') + '\n' + read('viewer/style.css'))
  .replace('/* scripts */', () => read('github/blood.js') + '\n;\n' + read('viewer/review.js'))
  .replace('/* snapshot */', () => JSON.stringify(data).replaceAll('<', '\\u003c'))
mkdirSync(dirname(output), { recursive: true })
writeFileSync(output, signature + '\n' + markup)
console.log(
  `${files.length} Blood files · ${files.filter((f) => f.hunks).length} changed · ${data.revision}\n${output}`,
)

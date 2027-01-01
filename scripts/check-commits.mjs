import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const header = /^[a-z][a-z0-9_-]*(?:\([^()\r\n]+\))?!?: \S/i

export function problem(text) {
  const lines = text.replaceAll('\r\n', '\n').split('\n')
  if (!header.test(lines[0]) || /\(\s*\)/.test(lines[0].split(': ')[0]))
    return 'Use type(scope): description, for example feat(cam): save tool assignments'
  if (lines[1]?.trim()) return 'Leave a blank line after the subject.'
  for (let i = 2; i < lines.length; i++) {
    if (/^breaking[ -]change:/i.test(lines[i]) && !/^BREAKING[ -]CHANGE: \S/.test(lines[i]))
      return 'Use BREAKING CHANGE: followed by a description.'
  }
  return ''
}

function validate(name, text) {
  const error = problem(text)
  if (error) {
    console.error(name + ' — ' + error)
    process.exitCode = 1
  }
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' })
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [mode, start, end] = process.argv.slice(2)
  if (mode === '--file' && start) {
    const message = readFileSync(start, 'utf8')
    validate(
      'Commit message',
      execFileSync('git', ['stripspace', '--strip-comments'], { input: message, encoding: 'utf8' }),
    )
  } else if (mode === '--range' && start && end) {
    const resolve = (ref) => git('rev-parse', '--verify', '--end-of-options', ref + '^{commit}').trim()
    const ids = git('rev-list', resolve(start) + '..' + resolve(end))
      .trim()
      .split('\n')
      .filter(Boolean)
    for (const id of ids) validate(id, git('show', '-s', '--format=%B', id))
    if (!process.exitCode) console.log('Conventional commits verified · ' + ids.length)
  } else {
    throw new Error('Use --file <message> or --range <base> <head>')
  }
}

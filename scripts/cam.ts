import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { readProject } from '../src/project.ts'

const args = process.argv.slice(2)
if (!args.length || args.length > 2 || args[0] === '--help') {
  console.log('Usage: pnpm cam <job.json> [part.bloodform]\nWrites a JSON simulation report to stdout.')
  if (args[0] !== '--help') process.exitCode = 2
} else {
  try {
    const engine = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
    const part = args[1] ? readProject(await readFile(args[1], 'utf8')) : undefined
    if (part?.start_in_assembly || part?.instances.length || part?.components?.length)
      throw new Error('CAM requires a single part. Assembly machining is unavailable.')
    const report = engine.planCam(await readFile(args[0], 'utf8'), part?.features)
    process.stdout.write(JSON.stringify(report) + '\n')
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}

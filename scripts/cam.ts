import { readFile } from 'node:fs/promises'
import { startEngine } from '../src/engine.ts'
import { checkStock } from '../src/workplan.ts'
import { readProject } from '../src/project.ts'

const args = process.argv.slice(2)
const batch = args[0] === '--batch'
const saved = args[0] === '--project'
if (!args.length || args.length > 2 || ((batch || saved) && !args[1]) || args[0] === '--help') {
  console.log(
    'Usage: pnpm cam <job.json> [part.bloodform]\n       pnpm cam --project <part.bloodform>\n       pnpm cam --batch <manifest.json>\nWrites a JSON simulation report to stdout.',
  )
  if (args[0] !== '--help') process.exitCode = 2
} else {
  try {
    const engine = await startEngine(await readFile(new URL('../src/bloodform.wasm', import.meta.url)))
    if (batch) {
      const results = engine.batchCam(await readFile(args[1], 'utf8'))
      process.stdout.write(JSON.stringify(results) + '\n')
    } else {
      const part = args[1] ? readProject(await readFile(args[1], 'utf8')) : undefined
      if (part?.start_in_assembly || part?.instances.length || part?.components?.length)
        throw new Error('CAM requires a single part. Assembly machining is unavailable.')
      const setup = saved ? part?.manufacturing : undefined
      if (saved && !setup) throw new Error('No saved manufacturing setup.')
      const raw = setup ? setup.job : await readFile(args[0], 'utf8')
      if (setup?.parent && part)
        checkStock(
          engine,
          part,
          setup.parent,
          engine.camLayout(engine.readCamJob(raw), part.features, setup.part),
        )
      const report = engine.planCam(raw, setup && !setup.part ? undefined : part?.features)
      process.stdout.write(JSON.stringify(report) + '\n')
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}

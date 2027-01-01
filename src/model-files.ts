import { type Engine, stepAssemblyLimit, stepInputLimit } from './engine'
import { igesInputLimit, mfInputLimit, objInputLimit, readProject, stlInputLimit } from './project'

// The picker and drop target share the same byte limits and Blood readers.
export async function readModelFile(
  engine: Engine,
  input: HTMLInputElement,
  file: File,
  retain?: (source: File) => void,
) {
  const ext = file.name.match(/\.([^.]+)$/)?.[1].toLowerCase() ?? ''
  const assembly = input.id === 'open-step-assembly'
  const importing = input.id === 'import-model' || input.id === 'insert-model'
  // The browser's accept filter is only a hint. A model with an unknown
  // suffix must never be interpreted as a native JSON project.
  if (importing && !input.accept.split(',').includes('.' + ext))
    throw new Error('Unsupported model format. Choose ' + input.accept.replaceAll(',', ', ') + '.')
  const readers = new Map<string, [(bytes: Uint8Array) => string, number]>([
    ['step', [engine.importStep, stepInputLimit]],
    ['stp', [engine.importStep, stepInputLimit]],
    ['dxf', [engine.importDxf, 1_000_000]],
    ['svg', [engine.importSvg, 1_000_000]],
    ['stl', [engine.importStl, stlInputLimit]],
    ['obj', [engine.importObj, objInputLimit]],
    ['glb', [engine.importGlb, 1_000_000]],
    ['iges', [engine.importIges, igesInputLimit]],
    ['igs', [engine.importIges, igesInputLimit]],
    ['3mf', [engine.import3mf, mfInputLimit]],
  ])
  const [reader, limit] = assembly
    ? [engine.importStepAssembly, stepAssemblyLimit]
    : (readers.get(ext) ?? [undefined, 1_000_000])
  if (file.size > limit) {
    const format = assembly || ext === 'stp' ? 'STEP' : ext.toUpperCase()
    throw new Error(
      (reader ? format + ' file' : 'Project') + ' exceeds the ' + limit / 1_000_000 + ' MB size limit.',
    )
  }
  if (!reader) return readProject(await file.text())
  const bytes = new Uint8Array(await file.arrayBuffer())
  const doc = readProject(reader(bytes))
  if (input.id === 'import-model' && ['step', 'stp', 'dxf'].includes(ext))
    retain?.(new File([bytes], file.name, { type: 'application/octet-stream' }))
  if (importing) {
    const stem = file.name
      .slice(0, -ext.length - 1)
      .replace(/[\x00-\x1f]/g, ' ')
      .trim()
    // Project and component names are limited to 64 UTF-16 code units.
    const name = stem
      .slice(0, 64)
      .replace(/[\ud800-\udbff]$/, '')
      .trimEnd()
    if (name) doc.name = name
  }
  return doc
}

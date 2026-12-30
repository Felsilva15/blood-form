import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { galleryKernel } from '../src/gallery-bridge.ts'
import { readProject } from '../src/project.ts'

const cases = { 'Six-bar crosshead': 446, 'Narrow travel stop': 447 }

export async function motionProject(title: keyof typeof cases) {
  const gallery = await galleryKernel(await readFile(resolve('src/bloodform.wasm')))
  const project = readProject(new TextDecoder().decode(gallery.read(cases[title], 3)))
  if (project.name !== title) throw new Error('Unexpected gallery project for ' + title)
  return project
}

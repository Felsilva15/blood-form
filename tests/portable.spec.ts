import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

for (const name of ['BloodForm', 'KernelGallery']) {
  test(`${name} embeds both compiled modules for offline use`, async () => {
    const html = await readFile(`dist/${name}.html`, 'utf8')
    for (const module of ['bloodform', 'workbench']) {
      const bytes = await readFile(`src/${module}.wasm`)
      const url = 'data:application/wasm;base64,' + bytes.toString('base64')
      expect(html.includes(url), `${name} must embed ${module}.wasm`).toBe(true)
    }
  })
}

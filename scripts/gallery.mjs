// Produce the offline report without a server, accounts, or an external asset directory.
import { build } from 'vite'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

const { output } = await build({
  configFile: false,
  root: 'gallery',
  publicDir: false,
  build: {
    write: false,
    // Both Blood modules must remain available from file:// as the kernel grows.
    assetsInlineLimit: (path, bytes) => path.endsWith('.wasm') || bytes.length < 4_000_000,
    chunkSizeWarningLimit: 2800,
    rolldownOptions: { output: { codeSplitting: false } },
  },
})
const script = output.find((item) => item.type === 'chunk' && item.isEntry)?.code
const css = output.find((item) => item.fileName.endsWith('.css'))?.source
const html = output.find((item) => item.fileName === 'index.html')?.source
if (!script || !css || !html || (script.match(/data:application\/wasm/g) ?? []).length < 2)
  throw new Error('Missing offline gallery assets.')
const notices = (await readFile('public/THIRD-PARTY-NOTICES.txt', 'utf8'))
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
const report = String(html)
  .replace(/<link rel="stylesheet"[^>]+>/, () => '<style>' + css + '</style>')
  .replace(/<script type="module"[^>]+><\/script>/, () => '')
  .replace(
    '</body>',
    () =>
      '<script type="module">' +
      script.replace(/<\/script/gi, '<\\/script') +
      '</script><pre hidden>' +
      notices +
      '</pre></body>',
  )
await mkdir('dist', { recursive: true })
await writeFile('dist/KernelGallery.html', report)

import { agentPlugin } from './scripts/agent.ts'
import { defineConfig } from 'vite'
import { readFileSync, writeFileSync } from 'node:fs'

// Keep a fully local, double-clickable build. No server or runtime CDN.
export default defineConfig({
  build: {
    // Both Blood modules must remain available from file:// as the kernel grows.
    assetsInlineLimit: (path, bytes) => path.endsWith('.wasm') || bytes.length < 4_000_000,
    chunkSizeWarningLimit: 2100,
    rolldownOptions: { output: { codeSplitting: false } },
  },
  plugins: [
    agentPlugin(),
    {
      name: 'portable-html',
      apply: 'build',
      closeBundle() {
        const html = readFileSync('dist/index.html', 'utf8')
        const load = (path: string) => readFileSync('dist/' + path, 'utf8')
        const app = html
          .replace(
            /<link rel="stylesheet"[^>]+href="\/([^"]+)"[^>]*>/g,
            (_, path) => '<style>' + load(path) + '</style>',
          )
          .replace(
            /<script type="module"[^>]+src="\/([^"]+)"[^>]*><\/script>/g,
            (_, path) =>
              '<script type="module">' + load(path).replace(/<\/script/gi, '<\\/script') + '</script>',
          )
        if ((app.match(/data:application\/wasm/g) ?? []).length < 2 || app.includes('="/assets/'))
          throw new Error('Missing portable assets')
        const notices = load('THIRD-PARTY-NOTICES.txt').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
        writeFileSync(
          'dist/BloodForm.html',
          app.replace('</body>', () => '<pre hidden>' + notices + '</pre></body>'),
        )
      },
    },
  ],
})

import { defineConfig } from '@playwright/test'
export default defineConfig({
  testMatch: '**/tests/*.spec.ts',
  workers: 1,
  use: {
    channel: process.env.BROWSER_CHANNEL || 'chrome',
    launchOptions: { args: ['--enable-unsafe-swiftshader'] },
    viewport: { width: 1366, height: 850 },
    screenshot: 'only-on-failure',
  },
})

import { defineConfig } from '@playwright/test'
const baseURL = 'http://127.0.0.1:14873'
export default defineConfig({
  testDir: './e2e',
  workers: 1,
  timeout: 25000,
  use: { baseURL, channel: process.env.CI ? undefined : 'chrome', screenshot: 'only-on-failure' },
  webServer: { command: 'node e2e/service.mjs', url: baseURL + '/api/state', reuseExistingServer: false },
})

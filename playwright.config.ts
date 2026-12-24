import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  workers: 1,
  use: {
    baseURL: 'http://localhost:1420',
    channel: process.env.PW_CHANNEL || 'msedge',
    viewport: { width: 1360, height: 840 },
  },
  webServer: { command: 'pnpm dev', url: 'http://localhost:1420', reuseExistingServer: true },
})

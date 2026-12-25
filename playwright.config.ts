import { defineConfig } from '@playwright/test'

// Own port, so tests never touch an app that is already open on 5173.
const PORT = 5199

export default defineConfig({
  testDir: 'tests',
  timeout: 60_000,
  workers: 1, // rendering needs the memory
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel: 'chrome',
    viewport: { width: 1600, height: 900 },
  },
  webServer: {
    command: `npm run build && npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
  },
})

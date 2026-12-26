import { defineConfig } from '@playwright/test'

// Own port, so tests never touch an app that is already open on 5173.
const PORT = Number(process.env.TEST_PORT ?? 5199)
// `npm test` checks the source. Set PORTABLE_APP to an extracted "app" folder to check that.
const portable = process.env.PORTABLE_APP

/** The tests read the English texts. */
const inEnglish = (port: number) => ({
  origin: `http://localhost:${port}`,
  localStorage: [{ name: 'language', value: 'en' }],
})

export default defineConfig({
  testDir: 'tests',
  timeout: 60_000,
  workers: 1, // rendering needs the memory
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel: 'chrome',
    viewport: { width: 1600, height: 900 },
    storageState: { cookies: [], origins: [inEnglish(PORT), inEnglish(PORT + 1)] },
  },
  webServer: [
    {
      command: portable
        ? `"${portable}/node.exe" "${portable}/server.mjs" --no-open`
        : `npm run build && npx vite preview --port ${PORT} --strictPort`,
      env: { PORT: String(PORT) },
      url: `http://localhost:${PORT}`,
    },
    // The website for phones, for website.spec.ts.
    {
      command: `npx vite build --mode web && npx vite preview --mode web --port ${PORT + 1} --strictPort`,
      url: `http://localhost:${PORT + 1}`,
    },
  ],
})

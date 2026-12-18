import { defineConfig } from '@playwright/test'

const port = Number(process.env.E2E_PORT || 3100)
const dbPath = process.env.E2E_DB_PATH || '/tmp/e2e.db'

// The suite is self-contained: it builds the app with the built-in (custom) backend as the
// default (NEXT_PUBLIC_* values are inlined at build time), starts it against a fresh SQLite
// file, and tears it down afterwards. Set E2E_REUSE_SERVER=1 to reuse a server on the port.
export default defineConfig({
  testDir: './tests/e2e',
  timeout: 45_000,
  retries: 0,
  workers: 2,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${port}`, trace: 'retain-on-failure' },
  projects: [
    { name: 'mobile', use: { browserName: 'chromium', viewport: { width: 375, height: 812 } } },
    { name: 'desktop', use: { browserName: 'chromium', viewport: { width: 1280, height: 800 } } },
  ],
  webServer: {
    command:
      `rm -f ${dbPath} ${dbPath}-wal ${dbPath}-shm && ` +
      `NEXT_PUBLIC_BACKEND=custom pnpm exec next build && ` +
      `CUSTOM_DB_PATH=${dbPath} CUSTOM_COOKIE_SECURE=false pnpm exec next start -p ${port}`,
    url: `http://localhost:${port}`,
    reuseExistingServer: !!process.env.E2E_REUSE_SERVER,
    timeout: 300_000,
  },
})

import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './e2e', workers: 1, fullyParallel: false, retries: 0,
  timeout: 60000, expect: { timeout: 15000 }, reporter: 'line',
  use: { baseURL: 'http://localhost:4200', channel: 'chrome', headless: true,
    trace: 'off', screenshot: 'off', video: 'off' }
});

import { defineConfig } from '@playwright/test';

// The whole stack on its own ports and its own database, so a run never touches the development data.
const [web, api, sim] = [5190, 4110, 8110];
const url = `http://localhost:${web}`;
const env = {
  ...process.env, NODE_ENV: 'test', TEST_RATE_FACTOR: '50', HOST: '127.0.0.1', PORT: `${api}`, SIM_PORT: `${sim}`, APP_URL: url, CORS_ORIGINS: url, TRUST_PROXY: '0', LOG_LEVEL: 'warn',
  MONGO_URI: process.env.E2E_MONGO_URI ?? 'mongodb://127.0.0.1:27017/neocity_test_e2e', SIM_SERVICE_URL: `http://127.0.0.1:${sim}`, SMTP_URL: '', REDIS_URL: '', AI_PROVIDER: 'local', DEMO_MODE: 'true', REGISTRATION_ENABLED: 'true', COOKIE_SECURE: 'false', API_URL: `http://127.0.0.1:${api}`,
};
const server = (command, port, path, cwd) => ({ command, url: `http://127.0.0.1:${port}${path}`, cwd, env, timeout: 120e3, reuseExistingServer: false, stdout: 'ignore', stderr: 'pipe' });

export default defineConfig({
  testDir: 'e2e', timeout: 60e3, expect: { timeout: 12e3 }, workers: process.env.CI ? 1 : 4, retries: process.env.CI ? 1 : 0, forbidOnly: Boolean(process.env.CI),
  reporter: [['list'], ['html', { open: 'never' }], ...(process.env.CI ? [['github']] : [])], // names each failure on the run's page
  use: {
    baseURL: url, viewport: { width: 1440, height: 900 }, trace: 'retain-on-failure', screenshot: 'only-on-failure',
    // CHROME_PATH uses a browser that is already installed instead of `npx playwright install chromium`.
    launchOptions: { executablePath: process.env.CHROME_PATH || undefined, args: process.env.CI ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : ['--enable-gpu', '--ignore-gpu-blocklist'] },
  },
  webServer: [
    server('node scripts/run-sim.mjs', sim, '/health', '..'),
    server('npm run seed && node --env-file-if-exists=../.env src/server.js', api, '/health/ready', '../backend'),
    server(`npx vite build --logLevel warn && npx vite preview --port ${web} --host 127.0.0.1`, web, '/', '.'),
  ],
});

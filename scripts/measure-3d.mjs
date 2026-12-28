// Measures the 3D explorer at each graphics setting: GPU-synced frame time, draw calls and triangles.
// Needs the development servers (npm run dev). Usage: node scripts/measure-3d.mjs [url]
// CHROME_PATH picks an installed browser. A headless browser on the integrated GPU is the slow case.
import { chromium } from '@playwright/test';

const url = process.argv[2] ?? 'http://localhost:5180';
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit', ...(process.env.GPU === 'high' ? ['--force_high_performance_gpu'] : [])] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, baseURL: url });
await page.request.post('/api/v1/auth/demo');
const started = Date.now();
await page.goto('/app/city');
await page.waitForFunction(() => window.__city && window.__cityStore);
await page.getByText('Building the city').waitFor({ state: 'hidden' });
console.log(`City ready after ${Date.now() - started} ms (development build)`);
for (const quality of ['low', 'medium', 'high', 'ultra']) {
  await page.evaluate((q) => window.__cityStore.setState({ quality: q }), quality);
  await page.waitForTimeout(3000);
  console.log(await page.evaluate(async (q) => {
    const { gl } = window.__city;
    const context = gl.getContext();
    const pixel = new Uint8Array(4);
    // Reading a pixel waits for the GPU, so this is the real cost of a frame and not just of submitting it.
    const frame = () => new Promise((ok) => requestAnimationFrame(() => { context.readPixels(0, 0, 1, 1, context.RGBA, context.UNSIGNED_BYTE, pixel); ok(); }));
    for (let i = 0; i < 10; i++) await frame();
    const from = performance.now();
    for (let i = 0; i < 60; i++) await frame();
    const ms = (performance.now() - from) / 60;
    gl.info.autoReset = false; gl.info.reset(); await frame(); await frame();
    const { calls, triangles } = gl.info.render; gl.info.autoReset = true;
    const info = context.getExtension('WEBGL_debug_renderer_info');
    return `${q.padEnd(7)} ${ms.toFixed(1)} ms/frame, ${Math.round(calls / 2)} draw calls, ${(triangles / 2e6).toFixed(2)} M triangles (all passes)  ${context.getParameter(info.UNMASKED_RENDERER_WEBGL).slice(0, 60)}`;
  }, quality));
}
await browser.close();

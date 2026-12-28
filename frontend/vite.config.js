import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const api = process.env.API_URL ?? 'http://127.0.0.1:4100';
const proxy = { '/api': api, '/socket.io': { target: api, ws: true } };

// `vite preview` answers with the same security headers as Nginx, so the browser tests cover them.
const nginx = readFileSync(new URL('../infrastructure/nginx/security-headers.conf', import.meta.url), 'utf8');
const headers = Object.fromEntries([...nginx.matchAll(/^add_header (\S+) "(.*)" always;$/gm)].map(([, name, value]) => [name, value]));

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) }, dedupe: ['three', 'react', 'react-dom'] },
  server: { port: 5180, strictPort: true, proxy },
  preview: { port: 5180, strictPort: true, proxy, headers },
  build: {
    chunkSizeWarningLimit: 1100, // three.js is one chunk, loaded only by pages that show the city
    rolldownOptions: { output: { codeSplitting: { groups: [
      { name: 'three', test: /node_modules[\\/](three|@react-three|postprocessing|n8ao|camera-controls|three-stdlib|maath)[\\/]/ },
      { name: 'charts', test: /node_modules[\\/](recharts|d3-|victory)/ },
    ] } } },
  },
  test: { environment: 'jsdom', setupFiles: ['tests/setup.js'], include: ['tests/**/*.test.{js,jsx}'], css: false },
});

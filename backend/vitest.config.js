import { defineConfig } from 'vitest/config';

export default defineConfig({ test: { setupFiles: ['tests/setup.js'], globalSetup: ['tests/global.js'], testTimeout: 20e3, hookTimeout: 40e3, maxWorkers: 4 } });

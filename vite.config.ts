/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

export default defineConfig({
  base: '/info/',
  build: {
    outDir: 'dist',
  },
  test: {
    // Unit and spec tests. Browser tests live in tests/e2e and run with Playwright.
    include: ['tests/unit/**/*.test.ts'],
    environment: 'happy-dom',
  },
});

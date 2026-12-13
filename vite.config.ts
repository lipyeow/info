/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { SITE, VISUAL } from './src/content/site.js';
import { siteContent } from './src/content/vite-plugin.js';

// `--mode visual` builds the test-only page for the screenshot tests: the real
// components and CSS, with frozen sample content (tests/visual/) in place of the
// site's content. It builds to dist-visual/ and is never deployed.

export default defineConfig(({ mode }) => {
  const visual = mode === 'visual';
  return {
    base: '/info/',
    publicDir: visual ? 'tests/visual/public' : 'public',
    build: {
      outDir: visual ? 'dist-visual' : 'dist',
    },
    plugins: [siteContent(visual ? VISUAL : SITE)],
    test: {
      // Unit and spec tests. Browser tests live in tests/e2e and run with Playwright.
      include: ['tests/unit/**/*.test.ts'],
      environment: 'happy-dom',
    },
  };
});

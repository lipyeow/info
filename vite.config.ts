/// <reference types="vitest/config" />
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

// `--mode visual` builds the test-only page for the screenshot tests: the real
// components and CSS, with frozen sample content (tests/visual/) in place of the
// site's content. It builds to dist-visual/ and is never deployed.
const VISUAL_SPEC = fileURLToPath(new URL('./tests/visual/frozen-spec.ts', import.meta.url));
const REAL_SPEC = fileURLToPath(new URL('./src/app-spec.ts', import.meta.url));

/** Resolve every import of src/app-spec.ts to the frozen spec instead. */
function frozenSpec(): Plugin {
  return {
    name: 'frozen-spec',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (!importer || !source.endsWith('app-spec.js')) return null;
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      return resolved?.id === REAL_SPEC ? VISUAL_SPEC : null;
    },
  };
}

export default defineConfig(({ mode }) => {
  const visual = mode === 'visual';
  return {
    base: '/info/',
    publicDir: visual ? 'tests/visual/public' : 'public',
    build: {
      outDir: visual ? 'dist-visual' : 'dist',
    },
    plugins: visual ? [frozenSpec()] : [],
    test: {
      // Unit and spec tests. Browser tests live in tests/e2e and run with Playwright.
      include: ['tests/unit/**/*.test.ts'],
      environment: 'happy-dom',
    },
  };
});

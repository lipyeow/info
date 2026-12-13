/// <reference types="vitest/config" />
import { existsSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { ContentError, loadPage } from './src/content/load.js';
import {
  renderHead,
  renderLlmsFullTxt,
  renderLlmsTxt,
  renderStaticContent,
} from './src/content/publish.js';
import { SITE, VISUAL } from './src/content/site.js';

// `--mode visual` builds the test-only page for the screenshot tests: the real
// components and CSS, with frozen sample content (tests/visual/) in place of the
// site's content. It builds to dist-visual/ and is never deployed.

/** Every file under `dir`, recursively. */
function filesIn(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? filesIn(join(dir, entry.name)) : [join(dir, entry.name)],
  );
}

const VIRTUAL_ID = 'virtual:site-content';
const RESOLVED_ID = '\0' + VIRTUAL_ID;

/**
 * Serve the content (YAML in `contentDir`, checked against the tables' data in `dataDir`)
 * as the module virtual:site-content. A problem in the content fails the build, and in
 * the dev server shows in the error overlay; an edit reloads the page.
 *
 * For search engines and AI agents (wiki/agents.md), it also writes a static copy of the
 * content and the <head> tags into index.html, and adds llms.txt and llms-full.txt.
 */
function siteContent(dirs: { contentDir: string; dataDir: string }): Plugin {
  const watched = [dirs.contentDir, dirs.dataDir];
  const isWatched = (file: string) =>
    watched.some((dir) => !relative(dir, resolve(file)).startsWith('..'));
  const page = () => loadPage(dirs.contentDir, dirs.dataDir);
  const llmsFiles = () => {
    const p = page();
    return {
      'llms.txt': renderLlmsTxt(p, dirs.dataDir),
      'llms-full.txt': renderLlmsFullTxt(p, dirs.dataDir),
    };
  };
  return {
    name: 'site-content',
    resolveId(source) {
      return source === VIRTUAL_ID ? RESOLVED_ID : null;
    },
    load(id) {
      if (id !== RESOLVED_ID) return null;
      // So `vite build --watch` rebuilds when content or data changes.
      for (const file of watched.flatMap(filesIn)) this.addWatchFile(file);
      try {
        return `export default ${JSON.stringify(page().spec)};`;
      } catch (err) {
        if (err instanceof ContentError) this.error(err.message);
        throw err;
      }
    },
    // Runs after Vite's own HTML processing, so it leaves the added links and images alone.
    transformIndexHtml(html) {
      const p = page();
      return html
        .replace('<!-- site-head -->', renderHead(p))
        .replace('<!-- static-content -->', renderStaticContent(p, dirs.dataDir));
    },
    generateBundle() {
      for (const [fileName, source] of Object.entries(llmsFiles())) {
        this.emitFile({ type: 'asset', fileName, source });
      }
    },
    configureServer(server) {
      // Serve llms.txt and llms-full.txt in the dev server too.
      server.middlewares.use((req, res, next) => {
        const name = req.url?.split('?')[0].replace(server.config.base, '');
        const files = llmsFiles() as Record<string, string>;
        if (!name || !(name in files)) return next();
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end(files[name]);
      });
      server.watcher.add(watched);
      const reload = (file: string) => {
        if (!isWatched(file)) return;
        const graph = server.environments.client.moduleGraph;
        const mod = graph.getModuleById(RESOLVED_ID);
        if (mod) graph.invalidateModule(mod);
        server.ws.send({ type: 'full-reload' });
      };
      server.watcher.on('add', reload);
      server.watcher.on('change', reload);
      server.watcher.on('unlink', reload);
      server.watcher.on('addDir', reload);
      server.watcher.on('unlinkDir', reload);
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
    plugins: [siteContent(visual ? VISUAL : SITE)],
    test: {
      // Unit and spec tests. Browser tests live in tests/e2e and run with Playwright.
      include: ['tests/unit/**/*.test.ts'],
      environment: 'happy-dom',
    },
  };
});

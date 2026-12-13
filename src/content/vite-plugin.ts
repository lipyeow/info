// The Vite plugin that turns the content files into the page: see wiki/content-format.md
// and wiki/agents.md. Used by vite.config.ts.
import { existsSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import type { Plugin } from 'vite';
import { ContentError, loadPage, type SitePage } from './load.js';
import { fillIndexHtml, renderLlmsFullTxt, renderLlmsTxt } from './publish.js';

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
export function siteContent(dirs: { contentDir: string; dataDir: string }): Plugin {
  const watched = [dirs.contentDir, dirs.dataDir];
  const isWatched = (file: string) =>
    watched.some((dir) => !relative(dir, resolve(file)).startsWith('..'));
  // Loaded once per build, or until a file changes in the dev server. (A ContentError isn't
  // kept, so the next request tries again.)
  let cached: SitePage | undefined;
  const page = () => (cached ??= loadPage(dirs.contentDir, dirs.dataDir));
  let serving = false;
  const LLMS_FILES: Record<string, (p: SitePage) => string> = {
    'llms.txt': (p) => renderLlmsTxt(p, dirs.dataDir),
    'llms-full.txt': (p) => renderLlmsFullTxt(p, dirs.dataDir),
  };
  return {
    name: 'site-content',
    configResolved(config) {
      serving = config.command === 'serve';
    },
    buildStart() {
      cached = undefined;
    },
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
      try {
        return fillIndexHtml(html, page(), dirs.dataDir);
      } catch (err) {
        // In the dev server, still serve the page (without the static copy), so the content
        // module's error reaches the error overlay. A build fails.
        if (!(serving && err instanceof ContentError)) throw err;
        return html.replace('<!-- site-head -->', '').replace('<!-- static-content -->', '');
      }
    },
    generateBundle() {
      for (const [fileName, render] of Object.entries(LLMS_FILES)) {
        this.emitFile({ type: 'asset', fileName, source: render(page()) });
      }
    },
    configureServer(server) {
      // Serve llms.txt and llms-full.txt in the dev server too.
      // Only these two addresses load the content here; every other request passes through,
      // so a content problem still reaches the error overlay.
      server.middlewares.use((req, res, next) => {
        const path = req.url?.split('?')[0] ?? '';
        const name = path.startsWith(server.config.base)
          ? path.slice(server.config.base.length)
          : '';
        const render = Object.prototype.hasOwnProperty.call(LLMS_FILES, name)
          ? LLMS_FILES[name]
          : undefined;
        if (!render) return next();
        try {
          const text = render(page());
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          res.end(text);
        } catch (err) {
          next(err);
        }
      });
      server.watcher.add(watched);
      const reload = (file: string) => {
        if (!isWatched(file)) return;
        cached = undefined;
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

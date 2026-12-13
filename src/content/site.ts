// Where the content lives, for Node code: the Vite plugin, tests and scripts.
// The page itself gets the content from the Vite plugin (virtual:site-content).
import { join } from 'node:path';
import type { UpdateComponentsMessage } from '../a2ui/types.js';
import { loadContent, loadPage, type SitePage } from './load.js';

const ROOT = join(import.meta.dirname, '../..');

/** The site's content and table data. */
export const SITE = {
  contentDir: join(ROOT, 'content'),
  dataDir: join(ROOT, 'public/data'),
};

/** The frozen sample content the screenshot tests use (`vite build --mode visual`). */
export const VISUAL = {
  contentDir: join(ROOT, 'tests/visual/content'),
  dataDir: join(ROOT, 'tests/visual/public/data'),
};

/** The site's content as A2UI's flat spec. Throws a ContentError listing any problems. */
export function loadSiteContent(): UpdateComponentsMessage {
  return loadContent(SITE.contentDir, SITE.dataDir);
}

/** The frozen sample content as A2UI's flat spec. */
export function loadVisualContent(): UpdateComponentsMessage {
  return loadContent(VISUAL.contentDir, VISUAL.dataDir);
}

/** The site's content and site.yaml's `about`. */
export function loadSitePage(): SitePage {
  return loadPage(SITE.contentDir, SITE.dataDir);
}

// Check the site's content (content/*.yaml) and the screenshot tests' sample content
// (tests/visual/content/), and print every problem with its file, line and column.
// Exits with 1 if there are any. See wiki/content-format.md.
import { ContentError } from '../src/content/load.js';
import { loadSiteContent, loadVisualContent } from '../src/content/site.js';

let failed = false;
for (const [name, load] of [
  ['content/', loadSiteContent],
  ['tests/visual/content/', loadVisualContent],
] as const) {
  try {
    load();
    console.log(`${name}: no problems`);
  } catch (err) {
    if (!(err instanceof ContentError)) throw err;
    failed = true;
    console.error(err.problems.join('\n'));
  }
}
process.exit(failed ? 1 : 0);

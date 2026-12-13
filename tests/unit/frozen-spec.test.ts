// Checks the frozen sample content used by the screenshot tests (tests/visual/), so
// it stays valid as the components change. See tests/visual/content/.
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { A2UIComponent, DataTableComponent } from '../../src/a2ui/types.js';
import { checkTableFields, validateSpec } from '../../src/a2ui/validate.js';
import { loadVisualContent } from '../../src/content/site.js';

const PUBLIC_DIR = join(import.meta.dirname, '../visual/public');
const frozenSpec = loadVisualContent();
const components: A2UIComponent[] = frozenSpec.updateComponents.components;

/** The file in tests/visual/public that a /info/... URL is served from. */
const localFile = (url: string) => join(PUBLIC_DIR, url.replace(/^\/info\//, ''));

describe('frozen visual spec', () => {
  it('has no structural problems', () => {
    expect(validateSpec(frozenSpec)).toEqual([]);
  });

  it('uses every component type the site supports', () => {
    const used = new Set(components.map((c) => c.component));
    expect([...used].sort()).toEqual(
      [
        'Chat',
        'Column',
        'DataTable',
        'Heading',
        'Image',
        'Markdown',
        'RichContent',
        'Row',
        'Section',
        'Tabs',
      ].sort(),
    );
  });

  it('only uses local images and data, so screenshots never depend on the network', () => {
    const urls = components.flatMap((c) =>
      c.component === 'Image' ? [c.src] : c.component === 'DataTable' ? [c.dataUrl] : [],
    );
    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) {
      expect(url).toMatch(/^\/info\//);
      expect(existsSync(localFile(url)), url).toBe(true);
    }
  });

  it.each(
    components
      .filter((c): c is DataTableComponent => c.component === 'DataTable')
      .map((t) => [t.id, t] as const),
  )('%s columns match its data keys', (_, t) => {
    const rows = JSON.parse(readFileSync(localFile(t.dataUrl), 'utf8'));
    expect(
      checkTableFields(
        t.id,
        t.colspecs.map((c) => c.field),
        rows,
      ),
    ).toEqual([]);
  });
});

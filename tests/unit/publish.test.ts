// What the build writes for search engines and AI agents (src/content/publish.ts): the
// static copy of the content in index.html, the <head> tags, llms.txt and llms-full.txt.
// Checked against the real content and data, so they can't silently miss anything.
import { describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { marked } from 'marked';
import type { A2UIComponent, DataTableComponent, TabsComponent } from '../../src/a2ui/types.js';
import type { SitePage } from '../../src/content/load.js';
import {
  htmlToText,
  renderHead,
  renderLlmsFullTxt,
  renderLlmsTxt,
  renderStaticContent,
} from '../../src/content/publish.js';
import { SITE, loadSitePage } from '../../src/content/site.js';
import { rowsOf } from '../spec-helpers.js';

const page = loadSitePage();
const components = page.spec.updateComponents.components;
const tabs = components.find((c): c is TabsComponent => c.component === 'Tabs')!.tabs;
const tables = components.filter((c): c is DataTableComponent => c.component === 'DataTable');
const ofType = <K extends A2UIComponent['component']>(type: K) =>
  components.filter((c) => c.component === type) as Extract<A2UIComponent, { component: K }>[];

/** Text with whitespace collapsed, for comparing rendered text. */
const squash = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();

const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');

describe('static copy of the content', () => {
  const doc = parse(renderStaticContent(page, SITE.dataDir));
  const root = doc.querySelector('#static-content')!;
  const text = squash(root.textContent);

  it('has one section per tab, in order, with its title', () => {
    expect([...root.querySelectorAll('main > section')].map((s) => s.id)).toEqual(
      tabs.map((t) => t.child),
    );
    expect([...root.querySelectorAll('main > section > h2')].map((h) => h.textContent)).toEqual(
      tabs.map((t) => t.title),
    );
    expect([...root.querySelectorAll('nav a')].map((a) => a.getAttribute('href'))).toEqual(
      tabs.map((t) => `#${t.child}`),
    );
  });

  it('has the header, every heading and every Markdown block', () => {
    const shown = (html: string) => squash(parse(html).body.textContent);
    for (const c of ofType('RichContent')) expect(text).toContain(shown(c.htmlContent));
    for (const c of ofType('Heading')) expect(text).toContain(shown(c.text));
    for (const c of ofType('Markdown')) {
      const rendered = parse(marked.parse(c.content, { async: false })).body.textContent;
      expect(text).toContain(squash(rendered));
    }
  });

  it.each(tables.map((t) => [t.id, t] as const))('has every row of %s', (_, t) => {
    const table = root.querySelector(`table#${t.id}`)!;
    expect([...table.querySelectorAll('th')].map((th) => th.textContent)).toEqual(
      t.colspecs.map((c) => c.title),
    );
    const rows = rowsOf(t);
    const shown = [...table.querySelectorAll('tbody tr')];
    expect(shown).toHaveLength(rows.length);
    // Every plain cell shows its value; every link cell links to prefix + value.
    rows.forEach((row, i) => {
      const cells = shown[i].querySelectorAll('td');
      t.colspecs.forEach((col, j) => {
        const value = row[col.field];
        const link = cells[j].querySelector('a');
        if (col.link && value) {
          expect(link?.getAttribute('href')).toBe((col.link.prefix ?? '') + String(value));
        } else {
          expect(cells[j].textContent).toBe(
            value === null || value === undefined ? '' : String(value),
          );
        }
      });
    });
  });

  it('has every image, loaded lazily', () => {
    const images = [...root.querySelectorAll('img')];
    expect(images.map((i) => i.getAttribute('src'))).toEqual(ofType('Image').map((c) => c.src));
    for (const img of images) expect(img.getAttribute('loading')).toBe('lazy');
  });

  it('links to llms.txt and every data file', () => {
    const links = [...root.querySelectorAll('footer a')].map((a) => a.getAttribute('href'));
    expect(links).toEqual(['llms.txt', 'llms-full.txt', ...tables.map((t) => t.dataUrl)]);
  });

  it('escapes table values, which are plain text', () => {
    const dir = mkdtempSync(join(tmpdir(), 'publish-'));
    try {
      writeFileSync(join(dir, 'x.json'), JSON.stringify([{ a: '<script>alert(1)</script>' }]));
      const fake: SitePage = {
        about: { name: 'N', description: 'D', url: 'https://example.com/info/' },
        spec: {
          version: 'v0.11',
          updateComponents: {
            surfaceId: 'main',
            components: [
              { id: 'root', component: 'Column', children: ['header', 'tabs'] },
              { id: 'header', component: 'Row', children: [] },
              { id: 'tabs', component: 'Tabs', tabs: [{ title: 'T', child: 'tab-t' }] },
              { id: 'tab-t', component: 'Column', children: ['x'] },
              {
                id: 'x',
                component: 'DataTable',
                dataUrl: '/info/data/x.json',
                label: 'X',
                colspecs: [{ title: 'A', field: 'a' }],
                options: {},
              },
            ],
          },
        },
      };
      const html = renderStaticContent(fake, dir);
      expect(html).not.toContain('<script>');
      expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('<head> tags', () => {
  const head = renderHead(page);
  const doc = parse(`<head>${head}</head>`);
  const meta = (selector: string) => doc.querySelector(selector)?.getAttribute('content');

  it('describe the page from site.yaml "about"', () => {
    expect(meta('meta[name=description]')).toBe(page.about.description);
    expect(meta('meta[property="og:title"]')).toBe(page.about.name);
    expect(meta('meta[property="og:url"]')).toBe(page.about.url);
    expect(doc.querySelector('link[rel=canonical]')?.getAttribute('href')).toBe(page.about.url);
  });

  it("use the header photo's full address as the preview image", () => {
    const photo = ofType('Image').find((c) => c.id === 'header-img')!;
    expect(meta('meta[property="og:image"]')).toBe(new URL(photo.src, page.about.url).href);
  });

  it('include structured data about the person', () => {
    const script = doc.querySelector('script[type="application/ld+json"]')!;
    expect(script.textContent).not.toContain('<');
    const data = JSON.parse(script.textContent!);
    expect(data['@type']).toBe('ProfilePage');
    expect(data.mainEntity).toMatchObject({
      '@type': 'Person',
      name: page.about.name,
      description: page.about.description,
      url: page.about.url,
      sameAs: page.about.sameAs,
    });
  });
});

describe('llms.txt', () => {
  const text = renderLlmsTxt(page, SITE.dataDir);

  it('starts with the name and the description', () => {
    const lines = text.split('\n');
    expect(lines[0]).toMatch(new RegExp(`^# ${page.about.name}`));
    expect(lines[2]).toBe(`> ${page.about.description}`);
  });

  it('links to llms-full.txt and every data file, by full address', () => {
    expect(text).toContain(`](${page.about.url}llms-full.txt)`);
    for (const t of tables) {
      expect(text).toContain(`](${new URL(t.dataUrl, page.about.url).href}): `);
      expect(text).toContain(`${rowsOf(t).length} rows`);
    }
  });
});

describe('llms-full.txt', () => {
  const text = renderLlmsFullTxt(page, SITE.dataDir);

  it('has every tab and heading, in order', () => {
    const headings = text.split('\n').filter((l) => /^#{2,6} /.test(l));
    const expected = tabs.flatMap((t) => [
      `## ${t.title}`,
      ...components
        .filter(
          (c): c is Extract<A2UIComponent, { component: 'Heading' }> => c.component === 'Heading',
        )
        .filter((c) => c.id.startsWith(`${t.child.slice('tab-'.length)}.`))
        .map((c) => `${'#'.repeat(c.level + 1)} ${htmlToText(c.text)}`),
    ]);
    expect(headings).toEqual(expected);
  });

  it('has every Markdown block as written', () => {
    for (const c of ofType('Markdown')) expect(text).toContain(c.content);
  });

  it.each(tables.map((t) => [t.id, t] as const))('has every row of %s as a table', (_, t) => {
    const start = text.indexOf(`**${htmlToText(t.label)}**`);
    expect(start).toBeGreaterThan(-1);
    const block = text.slice(start).split('\n\n')[1];
    // Header, rule, then one line per row.
    expect(block.split('\n')).toHaveLength(rowsOf(t).length + 2);
  });
});

describe('htmlToText', () => {
  it('keeps links as Markdown, turns breaks into lines and decodes entities', () => {
    expect(htmlToText('<h1>A&nbsp;&amp;&nbsp;B</h1><a href="https://x.y/">link</a><br/>next')).toBe(
      'A & B\n[link](https://x.y/)\nnext',
    );
  });
});

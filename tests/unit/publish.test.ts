// What the build writes for search engines and AI agents (src/content/publish.ts): the
// static copy of the content in index.html, the <head> tags, llms.txt and llms-full.txt.
// Checked against the real content and data, so they can't silently miss anything, and
// against small made-up pages for the edge cases.
import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { marked } from 'marked';
import type {
  A2UIComponent,
  ColSpec,
  DataTableComponent,
  TabsComponent,
} from '../../src/a2ui/types.js';
import type { SitePage } from '../../src/content/load.js';
import type { About } from '../../src/content/schema.js';
import {
  fillIndexHtml,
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
/** What the page shows of some HTML. */
const shown = (html: string) => squash(parse(html).body.textContent);
const OMITTED = /<span\b[^>]*data-static="omit"[^>]*>[\s\S]*?<\/span>/g;

// ── Made-up pages for edge cases ─────────────────────────────────────────

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/**
 * A page with one tab holding `blocks`, and the data files in `data` (name -> rows).
 * Returns the page and its data folder.
 */
function fakePage(
  blocks: A2UIComponent[],
  data: Record<string, unknown[]> = {},
  about: Partial<About> = {},
): { page: SitePage; dataDir: string } {
  const dataDir = mkdtempSync(join(tmpdir(), 'publish-'));
  dirs.push(dataDir);
  for (const [file, rows] of Object.entries(data)) {
    writeFileSync(join(dataDir, file), JSON.stringify(rows));
  }
  return {
    dataDir,
    page: {
      about: { name: 'N', description: 'D', url: 'https://example.com/info/', ...about },
      spec: {
        version: 'v0.11',
        updateComponents: {
          surfaceId: 'main',
          components: [
            { id: 'root', component: 'Column', children: ['header', 'tabs'] },
            { id: 'header', component: 'Row', children: [] },
            { id: 'tabs', component: 'Tabs', tabs: [{ title: 'T', child: 'tab-t' }] },
            { id: 'tab-t', component: 'Column', children: blocks.map((b) => b.id) },
            ...blocks,
          ],
        },
      },
    },
  };
}

const fakeTable = (id: string, file: string, colspecs: ColSpec[]): DataTableComponent => ({
  id,
  component: 'DataTable',
  dataUrl: `/info/data/${file}`,
  label: 'Label.',
  colspecs,
  options: {},
});

// ── Static copy ──────────────────────────────────────────────────────────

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

  it('has the header (without what it marks to omit), every heading and every Markdown block', () => {
    for (const c of ofType('RichContent')) {
      expect(text).toContain(shown(c.htmlContent.replace(OMITTED, '')));
    }
    for (const c of ofType('Heading')) expect(text).toContain(shown(c.text));
    for (const c of ofType('Markdown')) {
      expect(text).toContain(shown(marked.parse(c.content, { async: false })));
    }
  });

  it('leaves out the email address, which the header marks data-static="omit"', () => {
    expect(ofType('RichContent').some((c) => c.htmlContent.includes('gmail'))).toBe(true);
    expect(text).not.toContain('gmail');
    expect(root.innerHTML).not.toContain('data-static');
  });

  it.each(tables.map((t) => [t.id, t] as const))('has every row of %s', (_, t) => {
    const table = root.querySelector(`table#${t.id}`)!;
    expect([...table.querySelectorAll('th')].map((th) => th.textContent)).toEqual(
      t.colspecs.map((c) => c.title),
    );
    const rows = rowsOf(t);
    const shownRows = [...table.querySelectorAll('tbody tr')];
    expect(shownRows).toHaveLength(rows.length);
    // Every plain cell shows its value; every link cell links to prefix + value.
    rows.forEach((row, i) => {
      const cells = shownRows[i].querySelectorAll('td');
      t.colspecs.forEach((col, j) => {
        const value = row[col.field];
        const link = cells[j].querySelector('a');
        if (col.link && value) {
          expect(link?.getAttribute('href')).toBe((col.link.prefix ?? '') + String(value));
        } else if (col.link) {
          expect(cells[j].textContent).toBe('');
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

  it('leaves out marked content wherever it is, even inside code', () => {
    const marked = (where: string) => `${where} <span data-static="omit">secret</span>`;
    const table = { ...fakeTable('x', 'x.json', [{ title: 'A', field: 'a' }]), label: marked('L') };
    const { page: p, dataDir } = fakePage(
      [
        { id: 'h', component: 'Heading', text: marked('H'), level: 2 },
        { id: 'm', component: 'Markdown', content: `\`${marked('code')}\`` },
        { id: 'r', component: 'RichContent', htmlContent: marked('R') },
        table,
      ],
      { 'x.json': [] },
    );
    for (const out of [
      renderStaticContent(p, dataDir),
      renderLlmsFullTxt(p, dataDir),
      renderLlmsTxt(p, dataDir),
    ]) {
      expect(out).not.toContain('secret');
    }
  });

  it('escapes table values, which are plain text', () => {
    const { page: p, dataDir } = fakePage(
      [fakeTable('x', 'x.json', [{ title: 'A', field: 'a' }])],
      { 'x.json': [{ a: '<script>alert(1)</script>' }] },
    );
    const html = renderStaticContent(p, dataDir);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it("moves Markdown headings down a level, under the tab's <h2>", () => {
    const { page: p, dataDir } = fakePage([
      { id: 'm', component: 'Markdown', content: '# One\n\n## Two\n\n###### Six' },
    ]);
    const html = renderStaticContent(p, dataDir);
    expect(html).toContain('<h2>One</h2>');
    expect(html).toContain('<h3>Two</h3>');
    expect(html).toContain('<h6>Six</h6>');
  });

  it("doesn't link empty, 0 or false values, like the table on the page", () => {
    const { page: p, dataDir } = fakePage(
      [fakeTable('x', 'x.json', [{ title: 'P', field: 'p', link: { prefix: 'https://h/' } }])],
      { 'x.json': [{ p: 0 }, { p: false }, { p: '' }, { p: null }, { p: 'a.pdf' }] },
    );
    const links = [...parse(renderStaticContent(p, dataDir)).querySelectorAll('td a')];
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['https://h/a.pdf']);
  });

  it('lists a data file used by two tables once', () => {
    const cols = [{ title: 'A', field: 'a' }];
    const { page: p, dataDir } = fakePage(
      [fakeTable('x', 'x.json', cols), fakeTable('y', 'x.json', cols)],
      { 'x.json': [{ a: 1 }] },
    );
    const footer = parse(renderStaticContent(p, dataDir)).querySelector('footer')!;
    expect(footer.querySelectorAll('a[href$="x.json"]')).toHaveLength(1);
    expect(renderLlmsTxt(p, dataDir).match(/x\.json/g)).toHaveLength(1);
  });
});

// ── <head> and index.html ────────────────────────────────────────────────

describe('<head> tags', () => {
  const doc = parse(`<head>${renderHead(page)}</head>`);
  const meta = (selector: string) => doc.querySelector(selector)?.getAttribute('content');

  it('describe the page from site.yaml "about"', () => {
    expect(meta('meta[name=description]')).toBe(page.about.description);
    expect(meta('meta[property="og:title"]')).toBe(page.about.name);
    expect(meta('meta[property="og:site_name"]')).toBe(page.about.name);
    expect(meta('meta[property="og:url"]')).toBe(page.about.url);
    expect(meta('meta[name="twitter:card"]')).toBe('summary');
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
    expect(data.mainEntity).toEqual({
      '@type': 'Person',
      name: page.about.name,
      alternateName: page.about.alternateName,
      description: page.about.description,
      url: page.about.url,
      image: meta('meta[property="og:image"]'),
      homeLocation: { '@type': 'Place', name: page.about.location },
      sameAs: page.about.sameAs,
    });
  });

  it('leave out empty optional fields, and escape "<" in the structured data', () => {
    const { page: p } = fakePage([], {}, { sameAs: [], description: 'A </script> B' });
    const head = renderHead(p);
    const data = JSON.parse(/<script type="application\/ld\+json">(.*)<\/script>/.exec(head)![1]);
    expect(data.mainEntity).not.toHaveProperty('sameAs');
    expect(data.mainEntity).not.toHaveProperty('alternateName');
    expect(data.mainEntity.description).toBe('A </script> B');
    expect(head.match(/<\/script>/g)).toHaveLength(1);
  });
});

describe('fillIndexHtml', () => {
  const html = '<head><!-- site-head --></head><body><!-- static-content --></body>';

  it('fills both placeholders', () => {
    const out = fillIndexHtml(html, page, SITE.dataDir);
    expect(out).not.toContain('<!-- site-head -->');
    expect(out).not.toContain('<!-- static-content -->');
    expect(out).toContain('<div id="static-content">');
    expect(out).toContain('<meta name="description"');
  });

  it('inserts "$" sequences in the content as written', () => {
    const { page: p, dataDir } = fakePage(
      [{ id: 'm', component: 'Markdown', content: "Costs $$5, $& and $' and $`" }],
      {},
      { description: 'Price $& and $$' },
    );
    const out = fillIndexHtml(html, p, dataDir);
    expect(out).toContain('content="Price $&amp; and $$"');
    expect(out).toContain('Costs $$5, $&amp; and $&#39; and $`');
  });

  it('fails clearly if index.html has lost a placeholder', () => {
    expect(() => fillIndexHtml('<head></head>', page, SITE.dataDir)).toThrow(
      'index.html has no <!-- site-head -->',
    );
  });
});

// ── llms.txt ─────────────────────────────────────────────────────────────

describe('llms.txt', () => {
  const text = renderLlmsTxt(page, SITE.dataDir);

  it('starts with the name and the description', () => {
    const lines = text.split('\n');
    expect(lines[0]).toMatch(new RegExp(`^# ${page.about.name}`));
    expect(lines[2]).toBe(`> ${page.about.description}`);
  });

  it('links to llms-full.txt and every data file, by full address', () => {
    expect(text).toContain(`](<${page.about.url}llms-full.txt>)`);
    for (const t of tables) {
      expect(text).toContain(`](<${new URL(t.dataUrl, page.about.url).href}>): `);
      expect(text).toContain(`${rowsOf(t).length} rows`);
    }
  });

  it('lists the profile links as named links', () => {
    for (const url of page.about.sameAs ?? []) {
      expect(text).toContain(`](<${url}>)`);
    }
    expect(text).not.toMatch(/^- </m);
  });

  it('escapes brackets in table names', () => {
    const table = {
      ...fakeTable('x', 'x.json', [{ title: 'A', field: 'a' }]),
      label: '[1] Talks.',
    };
    const { page: p, dataDir } = fakePage([table], { 'x.json': [] });
    expect(renderLlmsTxt(p, dataDir)).toContain(
      '- [\\[1\\] Talks](<https://example.com/info/data/x.json>): T tab, 0 rows, JSON',
    );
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

  it('has the text of every Markdown block', () => {
    // As read: headings and links may be rewritten, but every word is there.
    const all = shown(marked.parse(text, { async: false }));
    for (const c of ofType('Markdown')) {
      expect(all).toContain(shown(marked.parse(c.content.replace(OMITTED, ''), { async: false })));
    }
  });

  it('leaves out the email address, which the header marks data-static="omit"', () => {
    expect(text).not.toContain('gmail');
    expect(text).not.toContain('data-static');
    // The text around it is still there.
    expect(text).toContain('Dublin, CA, USA');
  });

  it('leaves out marked content in Markdown and captions, the same as the static copy', () => {
    const { page: p, dataDir } = fakePage([
      {
        id: 'm',
        component: 'Markdown',
        content: 'Keep <span data-static="omit">secret</span> this',
      },
      {
        id: 'i',
        component: 'Image',
        src: '/info/a.png',
        caption: 'A <span data-static="omit">secret</span>',
      },
    ]);
    const out = renderLlmsFullTxt(p, dataDir);
    expect(out).not.toContain('secret');
    expect(out).toContain('Keep  this');
    expect(renderStaticContent(p, dataDir)).not.toContain('secret');
  });

  it.each(tables.map((t) => [t.id, t] as const))('has every row of %s, value by value', (_, t) => {
    const start = text.indexOf(
      `(${rowsOf(t).length} rows; JSON: ${new URL(t.dataUrl, page.about.url).href})`,
    );
    expect(start).toBeGreaterThan(-1);
    const lines = text.slice(start).split('\n\n')[1].split('\n');
    const rows = rowsOf(t);
    // Header, rule, then one line per row.
    expect(lines).toHaveLength(rows.length + 2);
    rows.forEach((row, i) => {
      for (const col of t.colspecs) {
        const value = row[col.field];
        if (value === null || value === undefined || value === '') continue;
        const expected = col.link
          ? `(<${(col.link.prefix ?? '') + String(value)}>)`
          : String(value)
              .replace(/\|/g, '\\|')
              .replace(/\s*\n\s*/g, ' ');
        expect(lines[i + 2]).toContain(expected);
      }
    });
  });

  it('moves Markdown headings down a level and makes relative links absolute', () => {
    const { page: p, dataDir } = fakePage([
      {
        id: 'm',
        component: 'Markdown',
        content: [
          '# One',
          '',
          'Two',
          '---',
          '',
          "See [cv](/info/cv.pdf), [talk](talk.pdf), <a href='/info/x'>x</a>, [ext](https://e/) and `[a](/info/y)`.",
          '',
          '````',
          '```',
          '# not a heading',
          '```',
          '````',
        ].join('\n'),
      },
    ]);
    const out = renderLlmsFullTxt(p, dataDir);
    expect(out).toContain('\n## One\n');
    expect(out).toContain('\n### Two\n');
    expect(out).toContain('[cv](https://example.com/info/cv.pdf)');
    expect(out).toContain('[talk](https://example.com/info/talk.pdf)');
    expect(out).toContain("<a href='https://example.com/info/x'>");
    expect(out).toContain('[ext](https://e/)');
    expect(out).toContain('`[a](/info/y)`');
    expect(out).toContain('\n# not a heading\n');
  });

  it('keeps a table row on one line, whatever its values and links hold', () => {
    const { page: p, dataDir } = fakePage(
      [
        fakeTable('x', 'x.json', [
          { title: 'A', field: 'a' },
          { title: 'P', field: 'p', link: { prefix: 'https://h/' } },
        ]),
      ],
      { 'x.json': [{ a: 'one | two\nthree', p: 'file name (v2)|x.pdf' }] },
    );
    const row = renderLlmsFullTxt(p, dataDir)
      .split('\n')
      .find((l) => l.startsWith('| one'))!;
    expect(row).toBe(
      '| one \\| two three | [file name (v2)\\|x.pdf](<https://h/file name (v2)%7Cx.pdf>) |',
    );
  });
});

// ── htmlToText ───────────────────────────────────────────────────────────

describe('htmlToText', () => {
  it('turns breaks and blocks into lines, and keeps links as Markdown', () => {
    expect(htmlToText('<h1>A&nbsp;&amp;&nbsp;B</h1><a href="https://x.y/">link</a><br/>next')).toBe(
      'A & B\n[link](<https://x.y/>)\nnext',
    );
  });

  it('reads hrefs in double, single or no quotes', () => {
    expect(htmlToText(`<a href='https://a/'>a</a> <a href=https://b/>b</a>`)).toBe(
      '[a](<https://a/>) [b](<https://b/>)',
    );
  });

  it('decodes named and numeric entities', () => {
    expect(htmlToText('a&mdash;b &#8212; &#x27;c&rsquo; &unknown;')).toBe("a—b — 'c’ &unknown;");
  });

  it("uses an image's alt text, also inside a link", () => {
    expect(htmlToText('<a href="https://x/"><img src="p.png" alt="Photo"></a>')).toBe(
      '[Photo](<https://x/>)',
    );
  });

  it('escapes brackets in link text, and drops scripts, styles and comments', () => {
    expect(
      htmlToText('<style>p{}</style><script>x()</script><!-- c --><a href="https://x/">[1]</a>'),
    ).toBe('[\\[1\\]](<https://x/>)');
  });

  it("turns numbers that aren't characters into U+FFFD instead of failing", () => {
    expect(htmlToText('a&#1114112;b&#xD800;c&#0;d&#xFFFFFFFF;e&#99999999999999999999;f')).toBe(
      'a\uFFFDb\uFFFDc\uFFFDd\uFFFDe\uFFFDf',
    );
  });

  it("isn't confused by its own marker character in the content", () => {
    expect(htmlToText('x \uE0000\uE000 &#xE000;0&#xE000; <a href="https://l/">l</a>')).toBe(
      'x 0 \uFFFD0\uFFFD [l](<https://l/>)',
    );
  });

  it("decodes an image's alt text once", () => {
    expect(htmlToText('<img alt="x &lt;y&gt; z"> <img alt="&amp;amp;">')).toBe('x <y> z &amp;');
  });

  it('resolves relative links against a base address', () => {
    expect(htmlToText('<a href="/info/cv.pdf">cv</a>', 'https://example.com/info/')).toBe(
      '[cv](<https://example.com/info/cv.pdf>)',
    );
  });
});

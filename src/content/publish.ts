// What the build writes for search engines and AI agents, which mostly read a page's HTML
// without running its JavaScript (see wiki/agents.md):
//
// - renderStaticContent(): every tab's content, and every table's rows, as plain HTML for
//   index.html. The app hides it as the page starts, and removes it when it mounts.
// - renderHead(): the page's description, canonical address, link-preview (Open Graph) tags,
//   and structured data (JSON-LD) about the site's owner.
// - renderLlmsTxt() and renderLlmsFullTxt(): the llms.txt convention, as Markdown.
//
// Everything comes from the content files (via loadPage) and the data files, so it can't
// drift from the page. Plain Node code, called by the Vite plugin.
import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { marked } from 'marked';
import type {
  A2UIComponent,
  ColSpec,
  DataTableComponent,
  ImageComponent,
  TabsComponent,
} from '../a2ui/types.js';
import { childIdsOf } from '../a2ui/validate.js';
import type { SitePage } from './load.js';

type Row = Record<string, unknown>;

/** The content and data the outputs are made from. */
class Source {
  readonly byId: Map<string, A2UIComponent>;
  readonly tabs: TabsComponent;

  constructor(
    readonly page: SitePage,
    private dataDir: string,
  ) {
    const components = page.spec.updateComponents.components;
    this.byId = new Map(components.map((c) => [c.id, c]));
    this.tabs = components.find((c): c is TabsComponent => c.component === 'Tabs')!;
  }

  get(id: string): A2UIComponent {
    return this.byId.get(id)!;
  }

  /** The header's components, in order. */
  header(): A2UIComponent[] {
    return childIdsOf(this.get('header')).map((id) => this.get(id));
  }

  /** Every component below `id` (excluding it), in page order. */
  below(id: string): A2UIComponent[] {
    return childIdsOf(this.get(id)).flatMap((child) => [this.get(child), ...this.below(child)]);
  }

  /** Every table on the page, in order, with the tab it is on. */
  tables(): { tab: string; table: DataTableComponent }[] {
    return this.tabs.tabs.flatMap((t) =>
      [this.get(t.child), ...this.below(t.child)]
        .filter((c): c is DataTableComponent => c.component === 'DataTable')
        .map((table) => ({ tab: t.title, table })),
    );
  }

  rows(table: DataTableComponent): Row[] {
    return JSON.parse(readFileSync(join(this.dataDir, basename(table.dataUrl)), 'utf8'));
  }

  /** An absolute URL for a site path such as /info/data/pubs.json. */
  absolute(path: string): string {
    return new URL(path, this.page.about.url).href;
  }
}

// ── Text helpers ──────────────────────────────────────────────────────────

const ENTITIES: Record<string, string> = {
  '&nbsp;': ' ',
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
};

/** Escape text for HTML. */
function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Plain text (with Markdown links) from a snippet of HTML. */
export function htmlToText(html: string): string {
  return html
    .replace(/<a\s[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href, text) => {
      const label = htmlToText(text);
      return label ? `[${label}](${href})` : href;
    })
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&[a-z#0-9]+;/gi, (e) => ENTITIES[e.toLowerCase()] ?? e)
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** The link a cell shows, or undefined if the column has no link or the cell is empty. */
function cellLink(col: ColSpec, value: unknown): { href: string; text: string } | undefined {
  if (!col.link || value === null || value === undefined || value === '') return undefined;
  return { href: (col.link.prefix ?? '') + String(value), text: col.link.text || String(value) };
}

// ── Static HTML ───────────────────────────────────────────────────────────

/**
 * The whole page's content as plain HTML, inside <div id="static-content">. Tab titles are
 * <h2>, so the content's own headings move down one level.
 */
export function renderStaticContent(page: SitePage, dataDir: string): string {
  const src = new Source(page, dataDir);
  const html = (c: A2UIComponent): string => {
    switch (c.component) {
      case 'Column':
      case 'Section':
      case 'Row':
        return `<div>${childIdsOf(c)
          .map((id) => html(src.get(id)))
          .join('\n')}</div>`;
      case 'Heading': {
        const level = Math.min(c.level + 1, 6);
        return `<h${level}>${c.text}</h${level}>`;
      }
      case 'Markdown':
        return marked.parse(c.content, { async: false });
      case 'RichContent':
        return `<div>${c.htmlContent}</div>`;
      case 'Image':
        return image(c);
      case 'DataTable':
        return table(c, src.rows(c), src.absolute(c.dataUrl));
      case 'Chat':
        return '<p>This tab is a chatbot that answers questions about this site. It needs JavaScript, and an LLM endpoint and API key of your own.</p>';
      case 'Tabs':
        return '';
    }
  };

  const { about } = page;
  const files = src
    .tables()
    .map(({ table }) => `<a href="${esc(table.dataUrl)}">${esc(basename(table.dataUrl))}</a>`);
  return [
    '<div id="static-content">',
    `<header>${src.header().map(html).join('\n')}</header>`,
    '<nav><ul>',
    ...src.tabs.tabs.map((t) => `<li><a href="#${esc(t.child)}">${esc(t.title)}</a></li>`),
    '</ul></nav>',
    '<main>',
    ...src.tabs.tabs.map(
      (t) => `<section id="${esc(t.child)}"><h2>${esc(t.title)}</h2>\n${html(src.get(t.child))}</section>`,
    ),
    '</main>',
    `<footer><p>About ${esc(about.name)}, also as Markdown: <a href="llms.txt">llms.txt</a>, ` +
      `<a href="llms-full.txt">llms-full.txt</a>. Table data: ${files.join(', ')}.</p></footer>`,
    '</div>',
  ].join('\n');
}

function image(c: ImageComponent): string {
  const alt = c.alt ?? htmlToText(c.caption ?? '');
  const img = `<img src="${esc(c.src)}" alt="${esc(alt)}" loading="lazy">`;
  return c.caption ? `<figure>${img}<figcaption>${c.caption}</figcaption></figure>` : img;
}

function table(c: DataTableComponent, rows: Row[], dataUrl: string): string {
  const head = c.colspecs.map((col) => `<th>${esc(col.title)}</th>`).join('');
  const body = rows
    .map((row) => {
      const cells = c.colspecs.map((col) => {
        const value = row[col.field];
        const link = cellLink(col, value);
        return `<td>${link ? `<a href="${esc(link.href)}">${esc(link.text)}</a>` : esc(value)}</td>`;
      });
      return `<tr>${cells.join('')}</tr>`;
    })
    .join('\n');
  return [
    `<table id="${esc(c.id)}">`,
    `<caption>${c.label} (${rows.length} rows; <a href="${esc(dataUrl)}">JSON</a>)</caption>`,
    `<thead><tr>${head}</tr></thead>`,
    `<tbody>\n${body}\n</tbody>`,
    '</table>',
  ].join('\n');
}

// ── <head> ────────────────────────────────────────────────────────────────

/** Tags for <head>: description, canonical address, link previews and structured data. */
export function renderHead(page: SitePage): string {
  const src = new Source(page, '');
  const { about } = page;
  const photo = src.header().find((c): c is ImageComponent => c.component === 'Image');
  const image = photo ? src.absolute(photo.src) : undefined;

  const person: Record<string, unknown> = {
    '@type': 'Person',
    name: about.name,
    ...(about.alternateName && { alternateName: about.alternateName }),
    description: about.description,
    url: about.url,
    ...(image && { image }),
    ...(about.location && { homeLocation: { '@type': 'Place', name: about.location } }),
    ...(about.sameAs && { sameAs: about.sameAs }),
  };
  const jsonLd = { '@context': 'https://schema.org', '@type': 'ProfilePage', mainEntity: person };
  // "<" can't appear in a <script>'s text as is: it could close the element.
  const json = JSON.stringify(jsonLd).replace(/</g, '\\u003c');

  return [
    `<meta name="description" content="${esc(about.description)}" />`,
    `<link rel="canonical" href="${esc(about.url)}" />`,
    `<meta property="og:type" content="profile" />`,
    `<meta property="og:title" content="${esc(about.name)}" />`,
    `<meta property="og:description" content="${esc(about.description)}" />`,
    `<meta property="og:url" content="${esc(about.url)}" />`,
    ...(image ? [`<meta property="og:image" content="${esc(image)}" />`] : []),
    `<link rel="alternate" type="text/markdown" href="llms-full.txt" title="This page as Markdown" />`,
    `<script type="application/ld+json">${json}</script>`,
  ].join('\n    ');
}

// ── llms.txt ──────────────────────────────────────────────────────────────

/** A short Markdown summary with links, following the llms.txt convention (llmstxt.org). */
export function renderLlmsTxt(page: SitePage, dataDir: string): string {
  const src = new Source(page, dataDir);
  const { about } = page;
  const name = about.alternateName ? `${about.name} (${about.alternateName})` : about.name;
  const lines = [
    `# ${name}`,
    '',
    `> ${about.description}`,
    '',
    `This is ${about.name}'s home page, ${about.url}. It has these tabs: ` +
      `${src.tabs.tabs.map((t) => t.title).join(', ')}.`,
    '',
    '## Content',
    '',
    `- [Full content as Markdown](${src.absolute('llms-full.txt')}): every tab, with every table's rows`,
    `- [Home page](${about.url})`,
    '',
    '## Data',
    '',
    ...src
      .tables()
      .map(
        ({ tab, table }) =>
          `- [${htmlToText(table.label)}](${src.absolute(table.dataUrl)}): ${tab} tab, ` +
          `${src.rows(table).length} rows, JSON`,
      ),
  ];
  if (about.sameAs?.length) {
    lines.push('', '## Elsewhere', '', ...about.sameAs.map((url) => `- <${url}>`));
  }
  return lines.join('\n') + '\n';
}

/** The whole page as Markdown: every tab's content, and every table's rows. */
export function renderLlmsFullTxt(page: SitePage, dataDir: string): string {
  const src = new Source(page, dataDir);
  const { about } = page;
  const markdown = (c: A2UIComponent): string[] => {
    switch (c.component) {
      case 'Column':
      case 'Section':
      case 'Row':
        return childIdsOf(c).flatMap((id) => markdown(src.get(id)));
      case 'Heading':
        return [`${'#'.repeat(Math.min(c.level + 1, 6))} ${htmlToText(c.text)}`];
      case 'Markdown':
        return [c.content];
      case 'RichContent':
        return [htmlToText(c.htmlContent)];
      case 'Image': {
        const caption = c.caption ? htmlToText(c.caption) : '';
        return [`![${c.alt ?? caption}](${src.absolute(c.src)})${caption ? `\n\n${caption}` : ''}`];
      }
      case 'DataTable':
        return [markdownTable(c, src.rows(c), src.absolute(c.dataUrl))];
      case 'Chat':
        return ['This tab is a chatbot that answers questions about this site.'];
      case 'Tabs':
        return [];
    }
  };

  const parts = [
    `# ${about.alternateName ? `${about.name} (${about.alternateName})` : about.name}`,
    `> ${about.description}`,
    `Source: ${about.url}`,
    ...src.header().flatMap((c) => (c.component === 'Image' ? [] : markdown(c))),
    ...src.tabs.tabs.flatMap((t) => [`## ${t.title}`, ...markdown(src.get(t.child))]),
  ];
  return parts.map((p) => p.trim()).join('\n\n') + '\n';
}

function markdownTable(c: DataTableComponent, rows: Row[], dataUrl: string): string {
  const cell = (text: string) => text.replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ');
  const header = `| ${c.colspecs.map((col) => cell(col.title)).join(' | ')} |`;
  const rule = `|${c.colspecs.map(() => ' --- |').join('')}`;
  const body = rows.map((row) => {
    const cells = c.colspecs.map((col) => {
      const value = row[col.field];
      const link = cellLink(col, value);
      return link ? `[${cell(link.text)}](${link.href})` : cell(String(value ?? ''));
    });
    return `| ${cells.join(' | ')} |`;
  });
  return [
    `**${htmlToText(c.label)}** (${rows.length} rows; JSON: ${dataUrl})`,
    '',
    header,
    rule,
    ...body,
  ].join('\n');
}

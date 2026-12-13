// What the build writes for search engines and AI agents, which mostly read a page's HTML
// without running its JavaScript (see wiki/agents.md):
//
// - renderStaticContent(): every tab's content, and every table's rows, as plain HTML for
//   index.html. The app hides it as the page starts, and removes it when it mounts.
// - renderHead(): the page's description, canonical address, link-preview (Open Graph) tags,
//   and structured data (JSON-LD) about the site's owner.
// - renderLlmsTxt() and renderLlmsFullTxt(): the llms.txt convention, as Markdown.
// - fillIndexHtml(): puts the first two into index.html.
//
// Everything comes from the content files (via loadPage) and the data files, so it can't
// drift from the page. Plain Node code, called by the Vite plugin.
import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { Lexer, Marked } from 'marked';
import type {
  A2UIComponent,
  ColSpec,
  DataTableComponent,
  ImageComponent,
  TabsComponent,
} from '../a2ui/types.js';
import { childIdsOf } from '../a2ui/validate.js';
import type { SitePage } from './load.js';
import { omit } from './omit.js';

type Row = Record<string, unknown>;

/** Markdown to HTML for the static copy: headings one level down, under the tab's <h2>. */
const staticMarked = new Marked({
  walkTokens(token) {
    if (token.type === 'heading') token.depth = Math.min(token.depth + 1, 6);
  },
});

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

  /** Each data file once, with the first table that uses it. */
  dataFiles(): { tab: string; table: DataTableComponent }[] {
    const seen = new Set<string>();
    return this.tables().filter(({ table }) => !seen.has(table.dataUrl) && seen.add(table.dataUrl));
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

const NAMED_ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  mdash: '—',
  ndash: '–',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  middot: '·',
  bull: '•',
  copy: '©',
  reg: '®',
  trade: '™',
};

/** htmlToText's marker character (private use), which content can't produce. */
const MARK = '\uE000';

/**
 * Decode HTML entities: the common named ones, and every numeric one. A number that isn't a
 * character (or is htmlToText's marker) becomes U+FFFD, as browsers show it.
 */
function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (entity, name: string) => {
    if (name[0] === '#') {
      const code = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
      if (code === 0xa0) return ' ';
      const valid =
        Number.isInteger(code) && code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff);
      return valid && String.fromCodePoint(code) !== MARK ? String.fromCodePoint(code) : '\uFFFD';
    }
    return NAMED_ENTITIES[name.toLowerCase()] ?? entity;
  });
}

/** Escape text for HTML. */
function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** A Markdown link that survives any text and address: [text](<address>). */
function markdownLink(text: string, href: string): string {
  const label = text.replace(/([\\[\]])/g, '\\$1');
  const destination = href.replace(/[<>]/g, encodeURIComponent).replace(/\|/g, '%7C');
  return `[${label}](<${destination}>)`;
}

/** An attribute's value from a tag's source, quoted with " or ', or unquoted. */
function attribute(tag: string, name: string): string | undefined {
  const match = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
  return match ? decodeEntities(match[1] ?? match[2] ?? match[3]) : undefined;
}

/**
 * Plain text, with Markdown links, from a snippet of HTML. Relative link addresses are
 * resolved against `base` when it is given.
 */
export function htmlToText(html: string, base?: string): string {
  const resolve = (href: string) => {
    if (!base) return href;
    try {
      return new URL(href, base).href;
    } catch {
      return href;
    }
  };
  // Links and image descriptions are set aside as numbered markers while tags are removed and
  // entities decoded: a Markdown link's <address> looks like a tag, and both are already plain
  // text. Then they are put back. (The input's own marker characters are dropped first.)
  const kept: string[] = [];
  const keep = (text: string) => `${MARK}${kept.push(text) - 1}${MARK}`;
  const text = decodeEntities(
    html
      .replaceAll(MARK, '')
      .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, '')
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi, (_, attrs: string, inner: string) => {
        const href = attribute(` ${attrs}`, 'href');
        const label = htmlToText(inner);
        return href ? keep(markdownLink(label || href, resolve(href))) : keep(label);
      })
      .replace(/<img\b[^>]*>/gi, (tag) => keep((attribute(tag, 'alt') ?? '').replace(/\s+/g, ' ').trim()))
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|h[1-6]|li|tr)\s*>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  );
  return text
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .replace(new RegExp(`${MARK}(\\d+)${MARK}`, 'g'), (_, i: string) => kept[Number(i)]);
}

/** A URL scheme such as https: or mailto:, at the start of an address. */
const SCHEME = /^[a-z][a-z\d+.-]*:/i;

/**
 * Markdown or HTML with relative link and image addresses made absolute, except inside code
 * spans (`...`). Addresses with a scheme, and #fragments, are left alone.
 */
function absoluteLinks(text: string, absolute: (path: string) => string): string {
  const fix = (address: string) => (SCHEME.test(address) || address.startsWith('#') ? address : absolute(address));
  return text.replace(
    /(`+)[\s\S]*?\1|(\]\()(?!<)([^)\s]+)|\b(href|src)=(["'])(.*?)\5/gi,
    (match, _ticks, open?: string, address?: string, name?: string, quote?: string, value?: string) => {
      if (open) return `${open}${fix(address!)}`;
      if (name) return `${name}=${quote}${fix(value!)}${quote}`;
      return match;
    },
  );
}

/**
 * Markdown for llms-full.txt, from a Markdown block of the page: headings one level down
 * (under the tab's "##"), and relative links and images made absolute. It uses the same
 * parser as the page, so code blocks, and headings underlined with === or ---, are read the
 * same way. Headings inside lists and quotes keep their level.
 */
function shiftMarkdown(markdown: string, absolute: (path: string) => string): string {
  return new Lexer()
    .lex(markdown)
    .map((token) => {
      if (token.type === 'code') return token.raw;
      if (token.type === 'heading') {
        const level = Math.min(token.depth + 1, 6);
        const after = /\n*$/.exec(token.raw)![0];
        return `${'#'.repeat(level)} ${absoluteLinks(token.text, absolute)}${after}`;
      }
      return absoluteLinks(token.raw, absolute);
    })
    .join('');
}

/**
 * The link a cell shows, or undefined if the column has no link or the cell is empty. Like the
 * table on the page (src/components/data-table.ts), an empty, 0 or false value isn't linked.
 */
function cellLink(col: ColSpec, value: unknown): { href: string; text: string } | undefined {
  if (!col.link || !value) return undefined;
  return { href: (col.link.prefix ?? '') + String(value), text: col.link.text || String(value) };
}


// ── Static HTML ───────────────────────────────────────────────────────────

/**
 * The whole page's content as plain HTML, inside <div id="static-content">. Tab titles are
 * <h2>, so the content's own headings (Heading components, and Markdown headings) move down
 * one level.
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
        return `<h${level}>${omit(c.text)}</h${level}>`;
      }
      case 'Markdown':
        return staticMarked.parse(omit(c.content), { async: false });
      case 'RichContent':
        return `<div>${omit(c.htmlContent)}</div>`;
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
    .dataFiles()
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
  ]
    .join('\n');
}

function image(c: ImageComponent): string {
  const caption = c.caption && omit(c.caption);
  const alt = c.alt ?? htmlToText(caption ?? '');
  const img = `<img src="${esc(c.src)}" alt="${esc(alt)}" loading="lazy">`;
  return caption ? `<figure>${img}<figcaption>${caption}</figcaption></figure>` : img;
}

function table(c: DataTableComponent, rows: Row[], dataUrl: string): string {
  const head = c.colspecs.map((col) => `<th>${esc(col.title)}</th>`).join('');
  const body = rows
    .map((row) => {
      const cells = c.colspecs.map((col) => {
        const value = row[col.field];
        const link = cellLink(col, value);
        if (link) return `<td><a href="${esc(link.href)}">${esc(link.text)}</a></td>`;
        return `<td>${col.link ? '' : esc(value)}</td>`;
      });
      return `<tr>${cells.join('')}</tr>`;
    })
    .join('\n');
  return [
    `<table id="${esc(c.id)}">`,
    `<caption>${omit(c.label)} (${rows.length} rows; <a href="${esc(dataUrl)}">JSON</a>)</caption>`,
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
    ...(about.sameAs?.length && { sameAs: about.sameAs }),
  };
  const jsonLd = { '@context': 'https://schema.org', '@type': 'ProfilePage', mainEntity: person };
  // "<" can't appear in a <script>'s text as is: it could close the element.
  const json = JSON.stringify(jsonLd).replace(/</g, '\\u003c');

  return [
    `<meta name="description" content="${esc(about.description)}" />`,
    `<link rel="canonical" href="${esc(about.url)}" />`,
    `<meta property="og:type" content="profile" />`,
    `<meta property="og:site_name" content="${esc(about.name)}" />`,
    `<meta property="og:title" content="${esc(about.name)}" />`,
    `<meta property="og:description" content="${esc(about.description)}" />`,
    `<meta property="og:url" content="${esc(about.url)}" />`,
    ...(image ? [`<meta property="og:image" content="${esc(image)}" />`] : []),
    `<meta name="twitter:card" content="summary" />`,
    `<link rel="alternate" type="text/markdown" href="llms-full.txt" title="This page as Markdown" />`,
    `<script type="application/ld+json">${json}</script>`,
  ].join('\n    ');
}

/**
 * index.html with the <head> tags and the static copy in place of its two placeholders.
 * The text is inserted as is: a string replacement would treat "$&", "$$" and the like in the
 * content as special patterns.
 */
export function fillIndexHtml(html: string, page: SitePage, dataDir: string): string {
  const put = (text: string, placeholder: string, value: string) => {
    const at = text.indexOf(placeholder);
    if (at === -1) throw new Error(`index.html has no ${placeholder}`);
    return text.slice(0, at) + value + text.slice(at + placeholder.length);
  };
  return put(
    put(html, '<!-- site-head -->', renderHead(page)),
    '<!-- static-content -->',
    renderStaticContent(page, dataDir),
  );
}

// ── llms.txt ──────────────────────────────────────────────────────────────

/** "Scientific articles I have (co-)authored" from a table's label. */
const tableName = (table: DataTableComponent) =>
  htmlToText(omit(table.label)).replace(/[.:;]+$/, '');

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
    `- ${markdownLink('Full content as Markdown', src.absolute('llms-full.txt'))}: every tab, with every table's rows`,
    `- ${markdownLink('Home page', about.url)}`,
    '',
    '## Data',
    '',
    ...src
      .dataFiles()
      .map(
        ({ tab, table }) =>
          `- ${markdownLink(tableName(table), src.absolute(table.dataUrl))}: ${tab} tab, ` +
          `${src.rows(table).length} rows, JSON`,
      ),
  ];
  if (about.sameAs?.length) {
    const label = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '');
    lines.push('', '## Elsewhere', '', ...about.sameAs.map((url) => `- ${markdownLink(label(url), url)}`));
  }
  return lines.join('\n') + '\n';
}

/** The whole page as Markdown: every tab's content, and every table's rows. */
export function renderLlmsFullTxt(page: SitePage, dataDir: string): string {
  const src = new Source(page, dataDir);
  const { about } = page;
  const absolute = (path: string) => src.absolute(path);
  const markdown = (c: A2UIComponent): string[] => {
    switch (c.component) {
      case 'Column':
      case 'Section':
      case 'Row':
        return childIdsOf(c).flatMap((id) => markdown(src.get(id)));
      case 'Heading':
        return [`${'#'.repeat(Math.min(c.level + 1, 6))} ${htmlToText(omit(c.text), about.url)}`];
      case 'Markdown':
        return [shiftMarkdown(omit(c.content), absolute)];
      case 'RichContent':
        return [htmlToText(omit(c.htmlContent), about.url)];
      case 'Image': {
        const caption = c.caption ? htmlToText(omit(c.caption), about.url) : '';
        const alt = (c.alt ?? caption).replace(/([\\[\]])/g, '\\$1');
        return [`![${alt}](<${absolute(c.src)}>)${caption ? `\n\n${caption}` : ''}`];
      }
      case 'DataTable':
        return [markdownTable(c, src.rows(c), absolute(c.dataUrl))];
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
  // A cell is one line, and "|" would end it.
  const cell = (text: string) => text.replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ');
  const header = `| ${c.colspecs.map((col) => cell(col.title)).join(' | ')} |`;
  const rule = `|${c.colspecs.map(() => ' --- |').join('')}`;
  const body = rows.map((row) => {
    const cells = c.colspecs.map((col) => {
      const value = row[col.field];
      const link = cellLink(col, value);
      if (link) return cell(markdownLink(link.text, link.href));
      return col.link || value === null || value === undefined ? '' : cell(String(value));
    });
    return `| ${cells.join(' | ')} |`;
  });
  return [`**${tableName(c)}** (${rows.length} rows; JSON: ${dataUrl})`, '', header, rule, ...body].join(
    '\n',
  );
}

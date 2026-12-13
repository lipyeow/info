# Search engines and AI agents

The page is built by JavaScript in the browser (Lit), so its HTML on its own used to hold no
content: just `<div id="app"></div>`. Most AI crawlers, and the tools that ChatGPT, Claude,
Perplexity and others use to read a link, don't run JavaScript, so they saw nothing. (Google's
crawler does run it.)

The build now gives them the content in four ways. All of it comes from the content files and
the data files, through `src/content/publish.ts`, so it can't drift from the page.

| Output | Where | What it holds |
|---|---|---|
| Static copy of the content | `index.html`, in `<div id="static-content">` | Every tab as a `<section>` (the tab title as `<h2>`; the content's headings, including those in Markdown, one level lower), the header, and every table with **all** its rows as a real `<table>`, plus links to the data files and `llms.txt` |
| `<head>` tags | `index.html` | `<meta name="description">`, `<link rel="canonical">`, Open Graph tags for link previews (site name, title, description, address, header photo), `twitter:card`, a link to `llms-full.txt`, and JSON-LD structured data: a schema.org `ProfilePage` whose `mainEntity` is a `Person` (name, other name, description, address, photo, location, `sameAs` profile links) |
| `llms.txt` | `/info/llms.txt` | A short Markdown summary following the [llms.txt](https://llmstxt.org) convention: the name, the description, the tabs, and links to `llms-full.txt`, each data file (with its row count) and the profile links |
| `llms-full.txt` | `/info/llms-full.txt` | The whole page as Markdown: the header, each tab's text and headings (Markdown headings one level lower, under the tab's `##`), image captions, and every table with all its rows. Links are full addresses |

The description, the name and the links come from `about` in `content/site.yaml`, which the
content author writes ([content-format.md](content-format.md#contentsiteyaml)). Nothing there is
shown on the page itself.

## Leaving something out of the static copy

Content wrapped in `<span data-static="omit">…</span>` (in `RichContent`, Markdown, a heading or
a caption) shows on the page as usual but is left out of the static copy in `index.html` and of
`llms-full.txt`. The header uses it for the email address and the separator after it, so the
address isn't in what the build writes for crawlers and AI agents. The span can't contain another
`<span>`. (`llms.txt` holds no page content.)

The address is still in the app's JavaScript, since the page shows it.

## Visitors see no difference

- An inline script at the top of `index.html` adds the class `js` to `<html>` in any browser
  that will run the app (one that supports JavaScript modules), and `.js #static-content` is
  hidden by an inline style. So the static copy never shows, not even before the app's
  script loads.
- If a script fails to load or throws before the app mounts, the same inline script removes
  the class again, so the visitor sees the static copy instead of a blank page. It ignores
  images and stylesheets that fail to load.
- When the app mounts, `src/main.ts` removes the static copy, so it doesn't stay in the page.
- In a browser with JavaScript off, the static copy is what the visitor sees: unstyled, but
  complete and readable.
- Its images use `loading="lazy"`, so hidden images aren't downloaded twice.
- The screenshot tests, and a comparison of the real site's screenshots before and after,
  show no change.

## Cost

`index.html` grows from under 1 kB to about 52 kB (14 kB compressed), almost all of it table
rows. It is one request, cached like the rest of the site.

## How it is built

- The `site-content` plugin (`src/content/vite-plugin.ts`, used by `vite.config.ts`) loads the
  content once per build, for the app and these outputs alike (in the dev server, again after a
  file changes):
  - `transformIndexHtml` calls `fillIndexHtml()`, which puts the tags and the copy in place of
    `<!-- site-head -->` and `<!-- static-content -->` in `index.html`, as written (a `$` in the
    content is kept). It runs after Vite's own HTML processing, so Vite doesn't try to bundle
    the images and links in the static copy.
  - `generateBundle` writes `llms.txt` and `llms-full.txt` into `dist/`.
  - In the dev server, a small middleware serves both files, and the page includes the static
    copy and the `<head>` tags, as in the build. Only those two addresses load the content in
    the middleware. If the content has a mistake, the page is served without the copy, so the
    error overlay shows the mistake.
- Link cells match the table on the page: an empty, `0` or `false` value isn't linked. A data
  file used by two tables is listed once.
- `llms-full.txt` writes links as `[text](<address>)`, so spaces, brackets and `|` in an
  address or its text don't break the link or the table row.
- Table values are escaped, because they are plain text. Markdown, `RichContent`, headings,
  captions and table labels are inserted as written, as they are on the page (the content
  author is responsible for that HTML; see [content-format.md](content-format.md#the-contract)).
- The JSON-LD is written with `<` escaped, so the text can't close its `<script>` element.

## What isn't covered

- No `robots.txt` or sitemap. Both would belong at the domain root, `lipyeow.github.io`, which
  is served from a different repo. Without a `robots.txt`, all crawlers are allowed.
- JSON-LD describes the person, not each publication. The publications are in the static copy,
  `llms-full.txt` and `pubs.json`.
- Whether a given AI product reads `llms.txt` is up to that product; the static copy is what
  makes the content visible to all of them.

## Tests

- `tests/unit/publish.test.ts`, against the real content and data, and small made-up pages:
  - the static copy has every tab, heading, Markdown block, image and table row (value by
    value, with link columns linking to the right address), leaves out the email address, and
    escapes table values;
  - Markdown headings move down a level; empty, `0` and `false` values aren't linked; a shared
    data file is listed once;
  - the `<head>` tags and JSON-LD match `about`, and leave out empty fields;
  - `fillIndexHtml()` keeps `$` sequences as written;
  - `llms.txt` links every data file and profile;
  - `llms-full.txt` has every tab, heading, Markdown block and table row, value by value,
    leaves out the email address, and keeps a row on one line whatever its values hold;
  - `htmlToText()`: quoting styles, entities, images in links, brackets, scripts and styles.
- `tests/unit/vite-plugin.test.ts` runs the plugin in a real dev server on a small content
  folder: it fills `index.html` and serves both files, and with a content mistake it still
  serves the page and reports the mistake.
- `tests/e2e/agents.spec.ts`, against the built site:
  - the raw HTML, fetched without a browser, holds the copy and the structured data, but not
    the email address;
  - a browser with JavaScript off shows every tab, heading and table row;
  - `llms.txt` and `llms-full.txt` are served as text;
  - with JavaScript, the copy is hidden while the app's script loads, and removed once it
    mounts; if the script fails to load, the copy shows.

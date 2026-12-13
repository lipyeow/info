# Search engines and AI agents

The page is built by JavaScript in the browser (Lit), so its HTML on its own used to hold no
content: just `<div id="app"></div>`. Most AI crawlers, and the tools that ChatGPT, Claude,
Perplexity and others use to read a link, don't run JavaScript, so they saw nothing. (Google's
crawler does run it.)

The build now gives them the content in four ways. All of it comes from the content files and
the data files, through `src/content/publish.ts`, so it can't drift from the page.

| Output | Where | What it holds |
|---|---|---|
| Static copy of the content | `index.html`, in `<div id="static-content">` | Every tab as a `<section>` (the tab title as `<h2>`, the content's headings one level lower), the header, and every table with **all** its rows as a real `<table>`, plus links to the data files and `llms.txt` |
| `<head>` tags | `index.html` | `<meta name="description">`, `<link rel="canonical">`, Open Graph tags for link previews (title, description, address, header photo), a link to `llms-full.txt`, and JSON-LD structured data: a schema.org `ProfilePage` whose `mainEntity` is a `Person` (name, other name, description, address, photo, location, `sameAs` profile links) |
| `llms.txt` | `/info/llms.txt` | A short Markdown summary following the [llms.txt](https://llmstxt.org) convention: the name, the description, the tabs, and links to `llms-full.txt` and every data file (with its row count) |
| `llms-full.txt` | `/info/llms-full.txt` | The whole page as Markdown: the header, each tab's text and headings, image captions, and every table with all its rows |

The description, the name and the links come from `about` in `content/site.yaml`, which the
content author writes ([content-format.md](content-format.md#contentsiteyaml)). Nothing there is
shown on the page itself.

## Visitors see no difference

- An inline script at the top of `index.html` adds the class `js` to `<html>` in any browser
  that will run the app (one that supports JavaScript modules), and `.js #static-content` is
  hidden by an inline style. So the static copy never shows, not even before the app's
  script loads.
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

- The `site-content` plugin in `vite.config.ts` loads the content once more for these outputs:
  - `transformIndexHtml` replaces `<!-- site-head -->` and `<!-- static-content -->` in
    `index.html`. It runs after Vite's own HTML processing, so Vite doesn't try to bundle the
    images and links in the static copy.
  - `generateBundle` writes `llms.txt` and `llms-full.txt` into `dist/`.
  - In the dev server, a small middleware serves both files, and the page includes the static
    copy and the `<head>` tags, as in the build.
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

- `tests/unit/publish.test.ts`, against the real content and data:
  - the static copy has every tab, heading, Markdown block, image and table row (value by
    value, with link columns linking to the right address), and escapes table values;
  - the `<head>` tags and JSON-LD match `about`;
  - `llms.txt` links every data file;
  - `llms-full.txt` has every tab, heading, Markdown block and table row.
- `tests/e2e/agents.spec.ts`, against the built site:
  - the raw HTML, fetched without a browser, holds the content and every table row;
  - a browser with JavaScript off shows the static copy;
  - `llms.txt` and `llms-full.txt` are served as text;
  - with JavaScript, the copy is hidden before the app's script runs and removed once it
    mounts.

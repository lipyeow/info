# Architecture

## Overview

The site is a static, client-side single-page app. The page's layout and text are written as
YAML in `content/` ([content-format.md](content-format.md)). At build time the loader checks
them and turns them into a flat spec, and a generic renderer turns that spec into Lit templates. There is no
server; the only network calls are for JSON data files and, in the Chat UI tab, an LLM endpoint
the visitor chooses.

```
index.html
  └─ src/main.ts
       ├─ registers custom elements (data-table, rich-content, a2ui-chat, a2ui-tabs-host)
       ├─ imports global, data-table and chat CSS
       └─ mounts <app-root> into #app
            └─ new A2UIRenderer(appSpec).render()
                 └─ renderComponent('root') → recursive, by id
```

## The spec (`appSpec`)

`src/app-spec.ts` exports `appSpec`, typed as `UpdateComponentsMessage`. It re-exports the module
`virtual:site-content`, which the `site-content` plugin (`src/content/vite-plugin.ts`) builds by calling
`loadContent()` (`src/content/load.ts`) on `content/` and `public/data/`:

```ts
{
  version: 'v0.11',
  updateComponents: {
    surfaceId: 'main',
    components: A2UIComponent[]   // a flat list; parents point to children by id
  }
}
```

The format follows the A2UI idea of a flat list of components that refer to each other by id.
The site uses its own set of component types (see [components.md](components.md)).

The components link up into this tree:

```
root (Column)
├── header (Row)
│   ├── header-img (Image)
│   └── header-bio (RichContent)
└── tabs (Tabs)
    ├── tab-computer-scientist  (Column): intro, education list, publications table
    ├── tab-educator            (Column): intro, students table, courses table
    ├── tab-software-engineer   (Column): intro, patents list, projects table
    ├── tab-martial-artist      (Column): intro and three Sections (image floated beside text)
    └── tab-chat-ui             (Chat)
```

Each tab comes from `content/tabs/<name>.yaml`, and its panel's id is `tab-<name>`. Components
inside a tab have generated ids such as `martial-artist.1.0`, unless the content gives one (the
tables and the header components do). The list is in page order: each parent before its
children, so the chatbot reads the content top to bottom.

`npm run dump-spec` prints `appSpec` as JSON, as the flat list.

## Content loader (`src/content/`)

- `schema.ts` defines every component's fields with Zod. It is the single source of truth: the
  types in `src/a2ui/types.ts` are derived from it with `import type` (except the containers',
  whose only fields are child ids), so Zod stays out of the page's bundle.
- `load.ts` exports `loadContent(contentDir, dataDir, options?)` (options: `base`, the site's
  URL path, and `root`, which paths in messages are relative to). It is plain Node code: it
  parses the YAML
  (keeping positions), validates, checks the data files, assigns ids, flattens the tree, and runs
  `validateSpec()`. On problems it throws a `ContentError` listing all of them as
  `file:line:col: message`.
- `site.ts` has the folder paths and `loadSiteContent()` / `loadVisualContent()`, used by the
  tests and scripts (Playwright and `tsx` don't run Vite plugins).
- The plugin watches `content/` and `public/data/` in the dev server and reloads the page on a
  change; a content problem shows in the dev server's error overlay and fails `npm run build`.

## Renderer (`src/a2ui/renderer.ts`)

- The constructor builds a `Map<id, component>`.
- `render()` starts at `root`.
- `renderChildById(id)` looks up a child by id.
- `renderComponent()` is a `switch` on `component`, with one `renderX()` method per type.
- `Tabs` is rendered as `<a2ui-tabs-host>`, which receives the renderer itself. That lets it
  render each panel's child by id.

The README lists what happens with duplicate ids, missing ids and unknown types.

## Elements

| Element | File | Has state | Notes |
|---|---|---|---|
| `<app-root>` | `src/main.ts` | No | Holds the renderer |
| `<a2ui-tabs-host>` | `src/a2ui/tabs-host.ts` | Active tab index | Renders every panel and shows only the active one. So every table fetches its data when the page loads. The active tab isn't in the URL, so a reload goes back to the first tab. |
| `<data-table>` | `src/components/data-table.ts` | Data, sorting, grouping, search | Fetches `dataUrl` once; see [data.md](data.md) |
| `<rich-content>` | `src/components/rich-content.ts` | No | Renders `htmlContent` as raw HTML |
| `<a2ui-chat>` | `src/components/chat.ts` | Connection, messages, streaming | See [chat.md](chat.md) |

Every element overrides `createRenderRoot() { return this; }`, so it renders to **light DOM**.
This is deliberate: the global stylesheets in `src/styles/` can then style everything without
shadow DOM parts or CSS variables. New elements must do the same, and should use the same
`@customElement` and `@property` decorators as the existing ones.

## Styling

- `src/styles/global.css` starts with the color palette: CSS variables (`--color-*`) for
  background, text, borders, the olive-green accent (links, headings, active tab, buttons), a
  muted gold highlight used only for decorative rules, and error states. All stylesheets use
  these variables, so changing a value there recolors the whole site. Text colors meet WCAG AA
  contrast against the backgrounds they appear on.
- `src/styles/global.css` also covers page layout, the header row, tabs, `Section` clearfix,
  Markdown and the responsive rules (`@media (max-width: 768px)`).
- `src/styles/data-table.css` and `src/styles/chat.css` cover their elements.
- The font (Open Sans) is loaded from Google Fonts in `index.html`.

## Build and deploy

- `vite.config.ts` sets `base: '/info/'` because the site is served from a repo sub-path. Vite
  rewrites the script URL in `index.html`, but the favicon link is hard-coded with `/info/`.
- `npm run build` runs `tsc` (type-check only, `noEmit`; it checks `src/`, `tests/`, `scripts/` and
  both config files) and then `vite build` into `dist/`. Files in `public/` are copied as is.
- The `site-content` plugin also writes a static copy of the content and the `<head>` tags
  (description, link previews, JSON-LD) into `index.html`, and adds `llms.txt` and
  `llms-full.txt`, for search engines and AI agents that don't run JavaScript. The app hides
  and removes the copy, so visitors don't see it. See [agents.md](agents.md).
- `npm run deploy` runs `npm run test:all` (type-check, lint, all tests), builds, then publishes
  `dist/` to the `gh-pages` branch with the `gh-pages` package.

## Known limitations

- The Martial Artist images and the publication PDFs are served from a separate site at
  `https://lipyeow.github.io/home/` and are not in this repo.
- `public/img/lipyeow-20210926-b.jpg`, `-c.jpg` and `-d.jpg` are not used anywhere. The header
  uses `public/img/lipyeow-headshot.jpg` through the site-relative path `/info/img/...`, so it
  also shows in the local preview.
- `public/data/education.json` is not used by any component. The education list is written as
  Markdown in the spec.
- Some `TableOptions` fields have no effect (see [components.md](components.md#tableoptions)).

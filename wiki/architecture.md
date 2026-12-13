# Architecture

## Overview

The site is a static, client-side single-page app. The page's layout and text are defined as
data in `src/app-spec.ts`. A generic renderer turns that data into Lit templates. There is no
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

`src/app-spec.ts` exports `appSpec`, typed as `UpdateComponentsMessage`:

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
    ├── tab-panel-0  Computer Scientist (Column): intro, education list, publications table
    ├── tab-panel-1  Educator (Column): intro, students table, courses table
    ├── tab-panel-2  Software Engineer (Column): intro, patents list, projects table
    ├── tab-panel-3  Martial Artist (Column): intro and three Sections (image floated beside text)
    └── tab-panel-4  Chat UI (Chat)
```

`npm run dump-spec` prints `appSpec` as JSON, as the flat list.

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
- `npm run deploy` runs `npm run test:all` (type-check, lint, all tests), builds, then publishes
  `dist/` to the `gh-pages` branch with the `gh-pages` package.

## Known limitations

- Several URLs point at the live site rather than this repo's files:
  - every `DataTable.dataUrl` (see [data.md](data.md));
  - the Martial Artist images and the publication PDFs, which are served from a separate site
    at `https://lipyeow.github.io/home/` and are not in this repo.
- `public/img/lipyeow-20210926-b.jpg`, `-c.jpg` and `-d.jpg` are not used anywhere. The header
  uses `public/img/lipyeow-headshot.jpg` through the site-relative path `/info/img/...`, so it
  also shows in the local preview.
- `public/data/education.json` is not used by any component. The education list is written as
  Markdown in the spec.
- Some `TableOptions` fields have no effect (see [components.md](components.md#tableoptions)).

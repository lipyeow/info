# lipyeow.github.io/info

Source for Lipyeow Lim's personal homepage, served from GitHub Pages at
<https://lipyeow.github.io/info/>.

The page has a header (photo and short bio) and five tabs: **Computer Scientist**, **Educator**,
**Software Engineer**, **Martial Artist** and **Chat UI**. The whole page is described in one
typed spec (`appSpec`, in `src/app-spec.ts`). A small renderer turns the spec into
[Lit](https://lit.dev) templates and custom elements. It is a static site built with [Vite](https://vite.dev)
and has no backend.

> **Audience:** people and coding agents. Agents should read [Quick facts](#quick-facts) and
> [Working in this repo](#working-in-this-repo-rules-for-coding-agents) before changing
> anything. Design specs and reference material are in [`wiki/`](wiki/README.md).

## Quick facts

| | |
|---|---|
| Stack | TypeScript, Lit 3, Vite 6, `@tanstack/lit-table`, `marked` |
| Node | Version pinned in `.nvmrc` (run `nvm use`). Old Node versions such as 14 fail to build. |
| Page content | `src/app-spec.ts` |
| Table data | `public/data/*.json` |
| Verify a change | `npm run build` (runs `tsc` then `vite build`). There is no automated test suite. |
| Deploy | `npm run deploy` updates the live site. See [Deployment](#deployment). |

## Getting started

```sh
nvm use            # pick up the Node version in .nvmrc
npm install
npm run dev        # http://localhost:5173/info/
```

| Script | What it does |
|---|---|
| `npm run dev` | Vite dev server with hot reload |
| `npm run build` | Type-check with `tsc`, then build to `dist/` |
| `npm run typecheck` | Type-check only |
| `npm run preview` | Serve `dist/` at `http://localhost:4173/info/` |
| `npm run dump-spec` | Print `appSpec` (the flat component list) as JSON |
| `npm run deploy` | Build, then push `dist/` to the `gh-pages` branch |

## Project structure

```
.
├── index.html              Vite entry HTML; loads src/main.ts
├── vite.config.ts          base: '/info/' (the GitHub Pages sub-path)
├── tsconfig.json
├── package.json
├── .nvmrc                  Node version
├── public/                 Copied unchanged into dist/
│   ├── data/*.json         Rows for the DataTable components
│   ├── img/                Images
│   └── favicon.ico
├── src/
│   ├── main.ts             Registers components and styles, mounts <app-root>
│   ├── app-spec.ts         The spec: every component, its content and layout
│   ├── a2ui/
│   │   ├── types.ts        Component interfaces and the A2UIComponent union
│   │   ├── renderer.ts     Spec → Lit templates, one method per component type
│   │   └── tabs-host.ts    <a2ui-tabs-host> element
│   ├── components/
│   │   ├── data-table.ts   <data-table>: sort, search, group, CSV export
│   │   ├── rich-content.ts <rich-content>: raw HTML
│   │   └── chat.ts         <a2ui-chat>: the chatbot; the visitor brings their own LLM key
│   └── styles/             global.css, data-table.css, chat.css
├── scripts/
│   └── dump-spec.ts        Used by `npm run dump-spec` (not type-checked by the build)
└── wiki/                   Specs and design docs (start at wiki/README.md)
```

## How it works

```
src/app-spec.ts ──► A2UIRenderer ──► Lit templates and custom elements ──► DOM
  (flat list of          (walks from           <data-table> fetches public/data/*.json
   components,            the 'root' id)       <a2ui-chat> calls an LLM endpoint
   linked by id)
```

- The spec is a flat array of components. Each one has a unique `id`, and parents list their
  children by `id`. Rendering starts at the component whose `id` is `root`.
- There are 10 component types: `Column`, `Row`, `Section`, `Tabs`, `Heading`, `Markdown`,
  `RichContent`, `Image`, `DataTable` and `Chat`. Their fields are listed in
  [`wiki/components.md`](wiki/components.md).
- In these docs, a *component* is an entry in the spec and an *element* is a custom HTML tag
  such as `<data-table>`.

For more detail, see [`wiki/architecture.md`](wiki/architecture.md).

## Common tasks

| Task | Where |
|---|---|
| Change text, headings or images | `src/app-spec.ts` |
| Add a publication, student, course or project | `public/data/*.json` (keys are listed in [`wiki/data.md`](wiki/data.md)) |
| Add a tab | Add an entry to the `tabs` array in `app-spec.ts`, plus a new panel component and its children |
| Change styling | `src/styles/*.css` |
| Change the chatbot's instructions | `_extractSiteContent()` in `src/components/chat.ts` ([`wiki/chat.md`](wiki/chat.md)) |
| Add a new component type | Follow the steps in [`wiki/components.md`](wiki/components.md#adding-a-component-type) |

Example: add a paragraph under a heading.

```ts
// 1. Define the component in the components array of src/app-spec.ts
{ id: 'cs-new-note', component: 'Markdown', content: 'Some **new** text.' },
// 2. Add its id to the parent's children array
{ id: 'tab-panel-0', component: 'Column', children: ['cs-intro', 'cs-new-note', /* … */] },
```

## Working in this repo (rules for coding agents)

**Spec rules**. The compiler can't check these, so check them yourself:
- Every `id` must be unique. A duplicate silently replaces the earlier component.
- Every `id` listed in `children` or `tabs[].child` must exist. A missing `id` does not fail the
  build. Instead the page shows `Error: component "<id>" not found`. An unknown `component` type
  shows `Unknown component: <type>` in the same way.
- A component that no parent refers to is not shown on the page, but the chatbot still reads its
  text (and fetches its data, for a `DataTable`).
- A floated `Image` must be inside a `Section`, not a `Column`, because flexbox ignores floats.
- `DataTable.colspecs[].field` must match the keys in its JSON file.

**Things to know**:
- Tables load their data from the **live site**, so local edits to `public/data/` don't show
  until you deploy. See [`wiki/data.md`](wiki/data.md).
- These are inserted as raw HTML without sanitizing: `Markdown`, `RichContent`, `Heading` text,
  `Image` captions, `DataTable` labels, and the chatbot's replies. Only put trusted content in the
  spec.
- The chatbot stores the visitor's API key in `sessionStorage` only. Never hard-code keys or
  endpoints that need a key.
- New elements follow the existing Lit pattern (`@customElement`, `@property`, light DOM). The
  decorators rely on `experimentalDecorators` and `useDefineForClassFields: false` in
  `tsconfig.json`.

**Workflow**:
- After any change, run `npm run build`. It must pass with no TypeScript errors.
- For visual changes, run `npm run preview` and check every tab you touched. Also check a
  width of 768px or less, where the header stacks and images become full-width.
- Don't run `npm run deploy` or push to `gh-pages` unless asked, because that updates the
  public site.
- Don't commit `dist/`, `node_modules/` or generated `appspec.json`. `.gitignore` already
  excludes them.
- Put new design decisions and specs in `wiki/`, and keep this README brief.

## Deployment

`npm run deploy` builds the site and uses [`gh-pages`](https://www.npmjs.com/package/gh-pages) to
push `dist/` to the `gh-pages` branch. GitHub Pages must be set to serve from **`gh-pages` /
root**. The `base: '/info/'` setting in `vite.config.ts` must match the repo name.

## License

See [LICENSE](LICENSE).

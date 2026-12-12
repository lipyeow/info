# Code Overview

> **Audience:** people and coding agents. People can read top to bottom. Agents should start with
> [Quick facts](#quick-facts) and [Notes for coding agents](#notes-for-coding-agents), and treat
> the tables as a map of the files. All paths are relative to the repo root.

## Quick facts

- **Active code:** `v2/`. Make changes there unless the task names v1 (the repo root).
- **Content source of truth:** `v2/src/app-spec.ts` (layout and text) and `v2/public/data/*.json` (table rows).
- **Build and type-check:** `cd v2 && npm install && npm run build`. This runs `tsc` then `vite build`. There is no automated test suite.
- **Dev server:** `cd v2 && npm run dev`, then open `http://localhost:5173/info/`.
- **Deploy:** `cd v2 && npm run deploy`. This publishes `dist/` to the `gh-pages` branch, so it is outward-facing.
- **Node version:** see `v2/.nvmrc`.

This repository holds the source for a personal homepage served on GitHub Pages at
<https://lipyeow.github.io/info/>. The page has a header (photo and short bio) and a set of
tabs: **Computer Scientist**, **Educator**, **Software Engineer**, **Martial Artist** and **Chat UI**.

The repo contains **two implementations** of the same site:

| Version | Location | Stack | Status |
|---|---|---|---|
| v1 | repo root (`src/`, `public/`) | React 16, Material-UI, Recoil, material-table (Create React App) | Legacy |
| v2 | `v2/` | TypeScript, Lit web components, Vite, TanStack Table, marked | Current |

Both versions follow the same core idea: **the page is described declaratively by a spec, and a
generic renderer turns the spec into UI.** Content changes go into the spec, and the rendering code
changes only when a new kind of component is needed.

```
  spec (content + layout)  ──►  renderer  ──►  UI components  ──►  browser
                                                    │
                                                    └── fetch JSON data / call LLM endpoint
```

---

## v2 (current): `v2/`

### How it fits together

1. `index.html` loads `src/main.ts`.
2. `main.ts` registers the custom elements and stylesheets, then mounts `<app-root>`.
3. `<app-root>` hands `src/app-spec.ts` to the **A2UI renderer** (`src/a2ui/renderer.ts`).
4. The renderer starts at the `root` component and walks the tree. Each component is a flat
   object with an `id`, and parents refer to their children by `id`. The renderer emits Lit HTML
   for each node.
5. Components that keep their own state (tabs, tables, chat) are Lit custom elements in
   `src/components/` and `src/a2ui/tabs-host.ts`.

### Key pieces

| Path | Role |
|---|---|
| `src/app-spec.ts` | **All page content and layout.** A flat list of typed components (A2UI v0.11 `updateComponents` message). |
| `src/a2ui/types.ts` | TypeScript interfaces for each component type and the `A2UIComponent` union. |
| `src/a2ui/renderer.ts` | Turns the spec into Lit templates, with one render method per component type. |
| `src/a2ui/tabs-host.ts` | `<a2ui-tabs-host>`: the tab bar and tab switching. |
| `src/components/data-table.ts` | `<data-table>`: fetches rows from a JSON URL and supports sort, group, search and CSV export (TanStack Table). |
| `src/components/rich-content.ts` | `<rich-content>`: renders raw HTML, for content that is hard to express otherwise. |
| `src/components/chat.ts` | `<a2ui-chat>`: a chat client where the visitor supplies their own key. It sends the site content to an OpenAI-compatible endpoint and streams the reply. |
| `src/styles/*.css` | Global layout, table and chat styles. |
| `public/data/*.json` | Table data (publications, students, teaching, projects, education). |
| `public/img/` | Static images. |
| `dump-spec.ts` | Prints the spec as JSON (`npx tsx dump-spec.ts`). |

Component types: `Column`, `Row`, `Section`, `Tabs`, `Heading`, `Markdown`, `RichContent`,
`Image`, `DataTable`, `Chat`.

### Design notes

- **Light DOM everywhere.** Components override `createRenderRoot()` so `global.css` applies
  without shadow-DOM workarounds.
- **Data is separate from layout.** A `DataTable` names a JSON file in `public/data/` and fetches
  it at runtime.
- **The chat has no server.** The API key, endpoint and model are kept in `sessionStorage`. The
  system prompt is built from the spec's text plus all table JSON (see `_extractSiteContent()` and
  `_buildSystemPrompt()` in `chat.ts`).
- **The site is static.** `vite build` writes `dist/` with `base: '/info/'`, and `npm run deploy`
  pushes it to the `gh-pages` branch.

For detailed instructions (editing content, adding tabs or component types, running locally,
deploying), see [`v2/README.md`](../v2/README.md).

---

## v1 (legacy): repo root

The original Create React App version follows the same spec-driven approach:

| Path | Role |
|---|---|
| `src/index.js` | Mounts `<App>` inside `RecoilRoot` and passes it `app_spec`. |
| `src/appSpec.js` | The page spec: a tree of `widgets` (`text`, `image`, `tabcontainer`, `table`, …), with most content as inline HTML. |
| `src/App.js` | Lays out the top-level widgets in a Material-UI `Grid`. |
| `src/Widget.js` | Dispatches on `wspec.type` to the matching component (`TabContainer`, `DataTable`, `QueryForm`, `TextInput`, `Menu`, `MyButton`, or plain text/image). |
| `src/state.js` | Builds a Recoil atom from the spec that holds per-widget state such as table data and query settings. |
| `src/DataTable.js` | Table widget based on `material-table`. |
| `src/queries.js`, `MyButton.js`, `QueryForm.js` | Experimental query widgets that call a local GraphQL backend through Apollo. They are not used by the live site. |
| `src/data.js` | Inline education data. |

Scripts: `npm start` (dev server), `npm run build`, and `npm run deploy` (to `gh-pages`).

---

## Where to make common changes (v2)

| I want to… | Edit |
|---|---|
| Change text, headings or images | `v2/src/app-spec.ts` |
| Add a publication, student, course or project | `v2/public/data/*.json` |
| Add a tab | `tabs` entry and a new panel in `v2/src/app-spec.ts` |
| Change the look | `v2/src/styles/*.css` |
| Change how the chatbot behaves | `_extractSiteContent()` in `v2/src/components/chat.ts` |
| Add a new component type | `types.ts`, then `renderer.ts`, then optionally a new element in `components/` |

---

## Notes for coding agents

### Rules the spec must follow (`v2/src/app-spec.ts`)

- Every component needs a **unique `id`**. The renderer stores them in a `Map`, so a duplicate
  `id` silently replaces the earlier one.
- There must be a component with `id: 'root'`, because rendering starts there.
- Every `id` named in `children` or in `tabs[].child` must exist. A missing `id` does **not**
  fail the build. Instead the page shows `Error: component "<id>" not found` at runtime, so check
  references by hand.
- A component is only rendered if a parent refers to it. An `id` that nothing points to is dead
  content.
- A floated `Image` must sit inside a `Section`, not a `Column`, because a flex column ignores
  floats.
- `DataTable` column `field` values must match the keys in its JSON file under `public/data/`.
- The `component` string must match a member of the `A2UIComponent` union in
  `v2/src/a2ui/types.ts`. `tsc` enforces this.

### Adding a component type (all steps are required)

1. Add an interface in `v2/src/a2ui/types.ts` and add it to the `A2UIComponent` union.
2. Add a `case` in `renderComponent()` and a `renderX()` method in `v2/src/a2ui/renderer.ts`.
3. If the component has its own state, add a Lit element in `v2/src/components/`. It must use
   light DOM (`createRenderRoot() { return this; }`), and you must import it in `v2/src/main.ts`.
4. Add CSS in `v2/src/styles/`. A new stylesheet also needs an import in `main.ts`.

### Checking a change

- Run `cd v2 && npm run build`. It must finish with no TypeScript errors.
- To check the resolved spec, run `cd v2 && npx tsx dump-spec.ts`, which prints JSON to stdout.
- For visual changes, run `npm run preview` (serves `http://localhost:4173/info/`) and check
  each affected tab. The manual checklist is in `v2/README.md`, under "Testing Locally".

### Things to avoid

- Don't commit build output or dependencies: `build/`, `v2/dist/`, `node_modules/`,
  `v2/node_modules/`, and the generated `appspec.json` files. The root `.gitignore` already
  excludes them.
- Don't run `npm run deploy` unless the user asks for it.
- Don't hard-code API keys. The chat reads them only from what the visitor enters
  (`sessionStorage`).
- `RichContent`, `Markdown`, `Heading` text and `Image` captions all go into the page without
  sanitizing (`unsafeHTML`), so put only trusted content in the spec.
- v1 code under `src/` is legacy. Its GraphQL helpers point at `127.0.0.1:4000` and do not work on
  the live site.

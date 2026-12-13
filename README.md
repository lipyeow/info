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
| Stack | TypeScript 6, Lit 3, Vite 8, `@tanstack/lit-table` 9, `marked` 18 |
| Node | 26 (LTS), pinned in `.nvmrc` and required by `engines` in `package.json`. Run `nvm use` (or `nvm install` the first time). |
| Page content | `src/app-spec.ts` |
| Table data | `public/data/*.json` |
| Verify a change | `npm test` (fast unit and spec checks), then `npm run test:e2e` (browser tests). See [Testing](#testing). |
| Deploy | `npm run deploy` updates the live site. See [Deployment](#deployment). |

## Getting started

```sh
nvm use            # pick up the Node version in .nvmrc (nvm install, the first time)
npm install        # also installs the git hooks (see "Code quality" below)
npm run dev        # http://localhost:5173/info/
```

npm 11 (bundled with Node 26) skips install scripts until you approve them, and warns about
`fsevents` and `simple-git-hooks`. You don't need to approve them: the build, preview and dev
server work without `fsevents`, and the `prepare` script installs the git hooks anyway.

| Script | What it does |
|---|---|
| `npm run dev` | Vite dev server with hot reload |
| `npm run build` | Type-check with `tsc`, then build to `dist/` |
| `npm run typecheck` | Type-check only |
| `npm run lint` | ESLint, then check formatting with Prettier |
| `npm run format` | Fix formatting with Prettier, then fix what ESLint can |
| `npm run preview` | Serve `dist/` at `http://localhost:4173/info/` |
| `npm test` | Unit and spec tests (Vitest), in a few seconds |
| `npm run test:e2e` | Browser tests and screenshot comparisons (Playwright) against a fresh build |
| `npm run test:e2e:update` | Re-create the screenshot baselines after an intended visual change |
| `npm run test:all` | Type-check, lint, then both kinds of tests |
| `npm run dump-spec` | Print `appSpec` (the flat component list) as JSON |
| `npm run deploy` | Run `test:all`, build, then push `dist/` to the `gh-pages` branch |

## Project structure

```
.
├── index.html              Vite entry HTML; loads src/main.ts
├── vite.config.ts          base: '/info/' (the GitHub Pages sub-path)
├── tsconfig.json
├── eslint.config.js        Lint rules (TypeScript, Lit)
├── .prettierrc.json        Formatting; .prettierignore skips Markdown and public/
├── package.json            Also holds the git hook and lint-staged settings
├── .nvmrc                  Node version (26)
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
├── tests/
│   ├── spec-helpers.ts     Reads expected values from the spec and data
│   ├── unit/               Vitest: spec checks, renderer, helpers
│   ├── e2e/                Playwright: browser tests and screenshot baselines
│   └── visual/             Frozen sample content for the screenshot tests (never deployed)
├── playwright.config.ts
├── scripts/
│   ├── dump-spec.ts        Used by `npm run dump-spec`
│   └── git-hook.sh         Runs each git hook with the Node version in .nvmrc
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
| Change colors | The palette variables (`--color-*`) at the top of `src/styles/global.css` |
| Change other styling | `src/styles/*.css` |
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

**Spec rules**. The compiler can't check these; `npm test` does (`src/a2ui/validate.ts`):
- Every `id` must be unique. A duplicate silently replaces the earlier component.
- Every `id` listed in `children` or `tabs[].child` must exist. A missing `id` does not fail the
  build. Instead the page shows `Error: component "<id>" not found`. An unknown `component` type
  shows `Unknown component: <type>` in the same way.
- Every component must be reachable from `root`, through exactly one parent. A component that
  nothing refers to is not shown on the page, but the chatbot still reads its text (and fetches
  its data, for a `DataTable`).
- A floated `Image` must be inside a `Section`, not a `Column` or `Row`, because flexbox ignores
  floats.
- `DataTable.colspecs[].field` must match the keys in its JSON file.
- A `DataTable` can group by one column only (one `defaultGroupOrder`).

**Things to know**:
- Tables load their data from the **live site**, so local edits to `public/data/` don't show
  until you deploy. See [`wiki/data.md`](wiki/data.md).
- These are inserted as raw HTML without sanitizing: `Markdown`, `RichContent`, `Heading` text,
  `Image` captions, `DataTable` labels, and the chatbot's replies. Only put trusted content in the
  spec.
- The chatbot stores the visitor's API key in `sessionStorage` only. Never hard-code keys or
  endpoints that need a key.
- Use the `--color-*` variables from `src/styles/global.css` for every color. Don't hard-code
  hex values in CSS.
- New elements follow the existing Lit pattern (`@customElement`, `@property`, light DOM). The
  decorators rely on `experimentalDecorators` and `useDefineForClassFields: false` in
  `tsconfig.json`.

**Workflow**:
- After any change, run `npm run test:all`. It must pass: type-check, lint and every test.
- Never skip the git hooks (`--no-verify`). If a hook fails, fix the problem.
- Don't reformat Markdown with Prettier; the docs are wrapped by hand.
- If a screenshot test fails, look at the diff (see [Testing](#testing)). Update the baselines
  only if the change was intended, and say so in the commit message.
- When you add a feature, add a test for it: spec or helper logic in `tests/unit/`, page
  behavior in `tests/e2e/site.spec.ts`.
- Don't run `npm run deploy` or push to `gh-pages` unless asked, because that updates the
  public site.
- Don't commit `dist/`, `node_modules/` or generated `appspec.json`. `.gitignore` already
  excludes them.
- Put new design decisions and specs in `wiki/`, and keep this README brief.

## Code quality

- **Type checking:** `tsc` in `strict` mode, plus `noUnusedLocals`, `noUnusedParameters` and
  `noFallthroughCasesInSwitch`. It checks `src/`, `tests/`, `scripts/` and the config files.
  TypeScript stays on 6.0 (`~6.0.3`) until `typescript-eslint` supports 7; its current release
  requires TypeScript below 6.1.
- **Linting:** ESLint with the recommended JavaScript, `typescript-eslint` and Lit rules
  (`eslint.config.js`).
- **Formatting:** Prettier (`.prettierrc.json`): single quotes, 100-character lines. It formats
  TypeScript, CSS, HTML and JSON, but not Markdown or `public/`.
- **Git hooks**, installed by `npm install` (through `simple-git-hooks`):

  | Hook | Runs | Time |
  |---|---|---|
  | pre-commit | ESLint `--fix` and Prettier on the staged files only (`lint-staged`) | 1–2 s |
  | pre-push | `npm run typecheck` and `npm test` | about 5 s |

  The browser tests are too slow for a hook. `npm run deploy` runs them instead.
  `scripts/git-hook.sh` runs each hook with the Node version in `.nvmrc` (through nvm), because
  git uses whatever `node` comes first on `PATH`. To install the hooks again after changing them
  in `package.json`, run `npx simple-git-hooks`.

## Testing

| Layer | Tool | Where | What it covers |
|---|---|---|---|
| Spec checks | Vitest | `tests/unit/spec.test.ts` | The real spec, against every rule above; images have alt text or a caption; data files are well-formed |
| Unit tests | Vitest + happy-dom | `tests/unit/*.test.ts` | The spec checker itself; the renderer (Markdown, Heading, Row/Column/Section, Image, Tabs, error cases, tab switching); `toStyleString` |
| Browser tests | Playwright | `tests/e2e/site.spec.ts`, `phone.spec.ts` | Header, tabs, tables (every row shown once, sorting, search, grouping, links, CSV export), the chatbot against a fake endpoint, phone layout |
| Content contract | Playwright | `tests/e2e/content-contract.spec.ts` | The few facts that must never change by accident: the name, photo and résumé link; the five tabs; the four tables; the chatbot |
| Screenshots | Playwright | `tests/e2e/visual.spec.ts` | Every tab of a test-only page (the real components and CSS with frozen sample content from `tests/visual/`), desktop and phone, compared with baselines in `tests/e2e/__screenshots__/` |

The tests read their expected values from `src/app-spec.ts` and `public/data`, so content
edits (new rows, reworded text, most renamed headings) need no test changes. The screenshots
use frozen sample content, so content edits don't change them either. The one exception is the
content contract, which you update when you change the site's structure on purpose (including
renaming a tab, the name, or a table's heading). Update the screenshot baselines after a change
to styles or components.

The browser tests never use the network. Requests to the live site are answered from local
files, so tables read `public/data/`. Google Fonts is stubbed, so screenshots use the system
font. Details are in [`wiki/testing.md`](wiki/testing.md).

**When a screenshot test fails:** Playwright saves the expected image, the actual image and a
diff in `test-results/`. If the change is intended, run `npm run test:e2e:update` and review the
new baselines before committing them.

## Deployment

Always test with a local preview first, then deploy to GitHub Pages.

### 1. Test locally (preview)

```sh
nvm use
npm run test:all   # unit, spec and browser tests; must all pass
npm run build      # type-check and build into dist/
npm run preview    # serve dist/ at http://localhost:4173/info/
```

The tests cover most of the list below automatically. The preview serves the same files that
will be deployed, under the same `/info/` path. Do a final look, especially at anything the tests
can't judge, such as whether a design change looks right:

- [ ] The header shows the photo on the left and the bio on the right.
- [ ] All five tabs open and show their content.
- [ ] Tables load, sort, search and export CSV. On the Educator tab, courses are grouped by title.
- [ ] Martial Artist tab: the images float beside the text, and each section starts below the
      previous image.
- [ ] Chat UI tab: connect, send a message, see the reply stream in, then disconnect. This needs
      an endpoint and API key of your own. (The tests use a fake endpoint.)
- [ ] At a width of 768px or less, the header stacks and images become full-width.
- [ ] The browser console shows no errors.

**Testing data edits:** the tests read `public/data/*.json` directly, so they check your edits.
But in the preview, tables and the chatbot load their data from the live site, so the preview
won't show edits to `public/data/*.json`. To test them, temporarily change the
`dataUrl` values in `src/app-spec.ts` to `/info/data/<file>.json` and rebuild. Change them back
before you deploy or commit.

### 2. Deploy to GitHub Pages

```sh
npm run deploy     # type-check, lint, run all tests, build, then push dist/ to gh-pages
```

Then open <https://lipyeow.github.io/info/> and check it. GitHub Pages usually updates within a
minute or two; refresh hard if you still see the old version.

- **One-time setup:** in the repo's GitHub settings (Settings → Pages), GitHub Pages must serve
  from the **`gh-pages` branch, root (`/`)**.
- `base: '/info/'` in `vite.config.ts` must match the repo name.
- The `gh-pages` branch holds only build output. Don't edit it by hand.
- Deploy from a committed state, so you know what is live.

**Rolling back:** check out the last good commit, deploy it, then return to your branch:

```sh
git checkout <good-commit>
npm install && npm run deploy
git checkout -
```

## License

See [LICENSE](LICENSE).

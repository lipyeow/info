# lipyeow.github.io/info

Source for Lipyeow Lim's personal homepage, served from GitHub Pages at
<https://lipyeow.github.io/info/>.

The page has a header (photo and short bio) and five tabs: **Computer Scientist**, **Educator**,
**Software Engineer**, **Martial Artist** and **Chat UI**. The content and layout are written in
YAML under `content/`, one file per tab ([`wiki/content-format.md`](wiki/content-format.md)).
The build checks them and turns them into a typed spec (`appSpec`), and a small renderer turns
the spec into [Lit](https://lit.dev) templates and custom elements. It is a static site built with [Vite](https://vite.dev)
and has no backend.

> **Audience:** people and coding agents. Agents should read [Quick facts](#quick-facts) and
> [Working in this repo](#working-in-this-repo-rules-for-coding-agents) before changing
> anything. Design specs and reference material are in [`wiki/`](wiki/README.md).

## Quick facts

| | |
|---|---|
| Stack | TypeScript 6, Lit 3, Vite 8, `@tanstack/lit-table` 9, `marked` 18 |
| Node | 26 (LTS), pinned in `.nvmrc` and required by `engines` in `package.json`. Run `nvm use` (or `nvm install` the first time). |
| Page content | `content/` (YAML; the format is in [`wiki/content-format.md`](wiki/content-format.md)) |
| Table data | `public/data/*.json` |
| For AI agents | The build writes the content into `index.html` as plain HTML, with structured data, plus `/info/llms.txt` and `/info/llms-full.txt`. See [`wiki/agents.md`](wiki/agents.md). |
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
| `npm run check-content` | Check `content/` and list every problem, with file, line and column |
| `npm run dump-spec` | Print `appSpec`, the content as the page receives it (a flat component list), as JSON |
| `npm run deploy` | Run `test:all`, build, then push `dist/` to the `gh-pages` branch |

## Project structure

```
.
├── index.html              Vite entry HTML; loads src/main.ts
├── vite.config.ts          base: '/info/' (the GitHub Pages sub-path)
├── tsconfig.json
├── eslint.config.js        Lint rules (TypeScript, Lit)
├── .prettierrc.json        Formatting; .prettierignore skips Markdown, public/ and content/
├── package.json            Also holds the git hook and lint-staged settings
├── .nvmrc                  Node version (26)
├── content/                The page's content and layout, in YAML
│   ├── site.yaml           The header and the order of the tabs
│   └── tabs/*.yaml         One file per tab
├── public/                 Copied unchanged into dist/
│   ├── data/*.json         Rows for the DataTable components
│   ├── img/                Images
│   └── favicon.ico
├── src/
│   ├── main.ts             Registers components and styles, mounts <app-root>
│   ├── app-spec.ts         Exports appSpec, the content loaded by the Vite plugin
│   ├── content/
│   │   ├── schema.ts       Every component's fields (Zod): the single source of truth
│   │   ├── load.ts         Reads content/, checks it, and builds the flat spec
│   │   ├── publish.ts      Static HTML, <head> tags and llms.txt for search engines and AI agents
│   │   ├── omit.ts         <span data-static="omit">: content left out of those
│   │   ├── vite-plugin.ts  The Vite plugin: serves the content to the app, fills index.html
│   │   └── site.ts         Content folder paths, and loaders for Node code
│   ├── a2ui/
│   │   ├── types.ts        Component types (derived from the schema) and the A2UIComponent union
│   │   ├── validate.ts     Structural checks on the flat spec
│   │   ├── renderer.ts     Spec → Lit templates, one method per component type
│   │   └── tabs-host.ts    <a2ui-tabs-host> element
│   ├── components/
│   │   ├── data-table.ts   <data-table>: sort, search, group, CSV export
│   │   ├── rich-content.ts <rich-content>: raw HTML
│   │   └── chat.ts         <a2ui-chat>: the chatbot; the visitor brings their own LLM key
│   └── styles/             global.css, data-table.css, chat.css
├── tests/
│   ├── spec-helpers.ts     Reads expected values from the content and data
│   ├── unit/               Vitest: content loader, spec checks, renderer, helpers
│   ├── e2e/                Playwright: browser tests and screenshot baselines
│   └── visual/             Frozen sample content for the screenshot tests (never deployed)
├── playwright.config.ts
├── scripts/
│   ├── check-content.ts    Used by `npm run check-content`
│   ├── dump-spec.ts        Used by `npm run dump-spec`
│   └── git-hook.sh         Runs each git hook with the Node version in .nvmrc
└── wiki/                   Specs and design docs (start at wiki/README.md)
```

## How it works

```
content/*.yaml ──► loader ──► appSpec ──► A2UIRenderer ──► Lit templates and elements ──► DOM
  (a nested tree    (checks,    (flat list of   (walks from    <data-table> fetches /info/data/*.json
   per tab)          at build)   components,     the 'root' id) <a2ui-chat> calls an LLM endpoint
                                 linked by id)
```

- The content files are a nested tree: one file per tab, read top to bottom. The loader
  (`src/content/load.ts`, run by the Vite plugin in `src/content/vite-plugin.ts`) checks them and flattens them.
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
| Change text, headings or images | `content/tabs/<tab>.yaml`, or `content/site.yaml` for the header |
| Add a publication, student, course or project | `public/data/*.json` (keys are listed in [`wiki/data.md`](wiki/data.md)) |
| Add a tab | A new file in `content/tabs/`, and its name in `tabs` in `content/site.yaml`. Update the content contract too (see [Testing](#testing)) |
| Change colors | The palette variables (`--color-*`) at the top of `src/styles/global.css` |
| Change other styling | `src/styles/*.css` |
| Change the chatbot's instructions | `_extractSiteContent()` in `src/components/chat.ts` ([`wiki/chat.md`](wiki/chat.md)) |
| Add a new component type | Follow the steps in [`wiki/components.md`](wiki/components.md#adding-a-component-type) |

Example: add a paragraph under a heading. In the tab's file, write it where it should appear:

```yaml
  - component: Heading
    level: 2
    text: Education

  - component: Markdown
    content: |
      Some **new** text.
```

## Working in this repo (rules for coding agents)

**Content rules**. The format and every check are in
[`wiki/content-format.md`](wiki/content-format.md). The checks run whenever the content is
loaded (`npm run check-content`, `npm run dev`, `npm run build`, `npm test`, and the pre-commit
hook), and a problem stops the build with its file, line and column. Among them:
- Field names and types follow `src/content/schema.ts`; unknown fields are errors.
- Ids are optional (except on a `DataTable`) and unique; the rest are generated from position.
- A floated `Image` must be inside a `Section`, because flexbox ignores floats.
- A `DataTable` names a file in `public/data/` (`data: <file>.json`), its columns must be keys in
  that file, and it can group by one column only.
- `src/a2ui/validate.ts` checks the flat spec's structure (ids, references, reachability) after
  loading. It can't fail for content the loader built, so a failure there is a loader bug.

**Things to know**:
- These are inserted as raw HTML without sanitizing: `Markdown`, `RichContent`, `Heading` text,
  `Image` captions, `DataTable` labels, and the chatbot's replies. Only put trusted content in
  `content/`.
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
  TypeScript, CSS, HTML and JSON, but not Markdown, `public/` or `content/`.
- **Git hooks**, installed by `npm install` (through `simple-git-hooks`):

  | Hook | Runs | Time |
  |---|---|---|
  | pre-commit | ESLint `--fix` and Prettier on the staged files only (`lint-staged`); `npm run check-content` when content YAML or a data file is staged | 1–2 s |
  | pre-push | `npm run typecheck` and `npm test` | about 5 s |

  The browser tests are too slow for a hook. `npm run deploy` runs them instead.
  `scripts/git-hook.sh` runs each hook with the Node version in `.nvmrc` (through nvm), because
  git uses whatever `node` comes first on `PATH`. To install the hooks again after changing them
  in `package.json`, run `npx simple-git-hooks`.

## Testing

| Layer | Tool | Where | What it covers |
|---|---|---|---|
| Content loader | Vitest | `tests/unit/content-load.test.ts` | Every content check with its message, the YAML rules, trimming, id generation and order |
| Spec checks | Vitest | `tests/unit/spec.test.ts` | The real content as the page receives it; images have alt text or a caption; data files are well-formed |
| For AI agents | Vitest, Playwright | `tests/unit/publish.test.ts`, `tests/unit/vite-plugin.test.ts`, `tests/e2e/agents.spec.ts` | The static copy, `<head>` tags and `llms.txt` hold every tab, heading and table row, but not the email address; the raw HTML has them without JavaScript; visitors never see the copy unless the app's script fails |
| Unit tests | Vitest + happy-dom | `tests/unit/*.test.ts` | The spec checker itself; the renderer (Markdown, Heading, Row/Column/Section, Image, Tabs, error cases, tab switching); `toStyleString` |
| Browser tests | Playwright | `tests/e2e/site.spec.ts`, `phone.spec.ts` | Header, tabs, tables (every row shown once, sorting, search, grouping, links, CSV export), the chatbot against a fake endpoint, phone layout |
| Content contract | Playwright | `tests/e2e/content-contract.spec.ts` | The few facts that must never change by accident: the name, photo and résumé link; the five tabs; the four tables; the chatbot |
| Screenshots | Playwright | `tests/e2e/visual.spec.ts` | Every tab of a test-only page (the real components and CSS with frozen sample content from `tests/visual/`), desktop and phone, compared with baselines in `tests/e2e/__screenshots__/` |

The tests read their expected values from `content/` and `public/data`, so content
edits (new rows, reworded text, most renamed headings) need no test changes. The screenshots
use frozen sample content, so content edits don't change them either. The one exception is the
content contract, which you update when you change the site's structure on purpose (including
renaming a tab, the name, or a table's heading). Update the screenshot baselines after a change
to styles or components.

The browser tests never use the network. The page reads its tables and images from the local
server, and the photos it shows from a separate site are answered with a local stand-in. Google
Fonts is stubbed, so screenshots use the system font. Details are in [`wiki/testing.md`](wiki/testing.md).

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

**Data edits** to `public/data/*.json` show in the preview and in `npm run dev`, because tables
and the chatbot read the site's own `/info/data/` files.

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

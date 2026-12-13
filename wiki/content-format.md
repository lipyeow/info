# Content format

This page is the contract between whoever writes the site's content and the code that renders
it. It says where content lives, how to write it, what the checks catch, and what may change.

## Goals

- Content and layout live in YAML files under `content/`, separate from the code.
- One file per tab, written as a nested tree, so a file reads top to bottom like its tab.
- No component ids or `children` id lists to keep in sync by hand.
- Mistakes are reported with the file, line and column, and stop the build.
- After the move, the page looks exactly as it does today.

## Files

```
content/
├── site.yaml                 The header and the order of the tabs
└── tabs/
    ├── computer-scientist.yaml
    ├── educator.yaml
    ├── software-engineer.yaml
    ├── martial-artist.yaml
    └── chat-ui.yaml
public/
├── data/*.json               Table rows, one file per table (see data.md)
└── img/                      Images served by this site (unchanged)
```

A content edit touches only `content/`, `public/data/` and `public/img/`.

### `content/site.yaml`

```yaml
# About the site's owner, for search engines and AI agents. Not shown on the page.
about:
  name: Lipyeow Lim
  alternateName: 林立耀
  description: >-
    Computer scientist, educator and software engineer by profession, and a martial
    artist by avocation. Based in Dublin, CA, USA.
  url: https://lipyeow.github.io/info/
  location: Dublin, CA, USA
  sameAs:
    - https://www.linkedin.com/in/lipyeowlim

# Shown above the tabs: side by side on desktop, stacked on phones.
header:
  - component: Image
    id: header-img
    src: /info/img/lipyeow-headshot.jpg
    alt: Lipyeow Lim
    height: 180px
    margin: 8px 4em 0 4em
  - component: RichContent
    id: header-bio
    htmlContent: |
      <h1>Lipyeow Lim, Ph.D. &nbsp; &nbsp; 林立耀 </h1>
      ...

# The tabs, in order. Each name is a file in content/tabs/ (without .yaml).
tabs:
  - computer-scientist
  - educator
  - software-engineer
  - martial-artist
  - chat-ui
```

| Field | Required | Meaning |
|---|---|---|
| `about` | yes | Who the site is about, for search engines and AI agents ([agents.md](agents.md)); not shown on the page. Fields: `name` and `description` (required text), `url` (required: the site's full address, ending in `/`), and optional `alternateName`, `location` and `sameAs` (a list of profile links). The description becomes the page's `<meta name="description">` and link-preview text, so keep it to a sentence or two |
| `header` | yes | One or more components, shown side by side above the tabs. The header's styling is designed for an `Image` followed by a `RichContent`; other combinations work but aren't tested |
| `tabs` | yes | Tab file names, in display order. Each must exist in `content/tabs/`, and every file there must be listed |

### Tab files: `content/tabs/<name>.yaml`

`<name>` uses lowercase letters, digits and hyphens (`software-engineer`), and can't be
`header` (see [Ids](#ids)). `content/tabs/` holds only these `.yaml` files: any other file or
folder there is an error.

A tab file has a `title`, the text on the tab button: non-empty text, unique across tabs. The rest is one of
two shapes:

**A stack of blocks** (most tabs). Give `children`; they are shown top to bottom. Don't write
`component` for the tab itself. This example is abridged from the Software Engineer tab:

```yaml
title: Software Engineer
children:
  - component: Markdown
    content: |
      _My first serious software engineering endeavor was writing a
      linux kernel module ..._

  - component: Heading
    level: 2
    text: Patents

  - component: Markdown
    content: |
      - A list of [my patents](https://patents.google.com/?inventor=Lipyeow+Lim&status=GRANT) (~29) on Google Patents.

  - component: Heading
    level: 2
    text: Projects

  - component: DataTable
    id: swe-projects
    label: <i>Interesting projects I have worked on.</i>
    data: projects.json          # a file in public/data/
    colspecs:
      - { title: Dates, field: display_date, cellStyle: { minWidth: 100px } }
      - { title: Title, field: title, cellStyle: { minWidth: 140px } }
    options:
      search: true
      exportButton: true
      padding: dense
```

**A single component** (the Chat UI tab). Write the component's fields directly. It can be any
component except `DataTable`, `Column` and `Section`; put those under `children`. It has no `id`.

```yaml
title: Chat UI
component: Chat
model: gpt-4o-mini
storageKeyPrefix: a2ui-chat
```

## Components

The component types and their fields are the ones in [components.md](components.md), with these
differences:

1. **Children are written in place.** `Column` and `Section` take `children` as a list of
   components, not of ids. `children` can't be empty. They can be nested.
2. **No `Tabs` or `Row`.** The build makes the tab bar from `site.yaml`, and the header row from
   `header`. (`Row` always gets the header's styling, so it isn't a general row.)
3. **`id` is optional**, except on `DataTable`. See [Ids](#ids).

| Component | Fields |
|---|---|
| `Column` | `children` |
| `Section` | `children`. Use it to wrap a floated `Image` and the text beside it |
| `Heading` | `level` (a number, 1–6), `text` |
| `Markdown` | `content` |
| `RichContent` | `htmlContent` |
| `Image` | `src`, and `alt` or `caption` (or both); optional `float` (`left` or `right`), `width`, `height`, `margin`, `border` |
| `DataTable` | `id`, `data`, `label`, `colspecs`, `options` (see [components.md](components.md#colspec)). `data` is the name of a file in `public/data/`, such as `projects.json`; it replaces `dataUrl` |
| `Chat` | optional `model`, `storageKeyPrefix` |

Notes for content authors:

- `Image.src` for an image in `public/img/` starts with `/info/img/`, because the site is served
  under `/info/`.
- In `DataTable.options`, `paging`, `filtering`, `headerStyle` and `tableLayout` are accepted
  but have no effect ([components.md](components.md) explains).
- A table's rows live in `public/data/<file>.json`, and `data: <file>.json` names that file.
  The build turns it into the address `/info/data/<file>.json`, so the live site reads its own
  copy, and `npm run dev` and the preview show your local edits straight away.
- A new table needs its data file in `public/data/` and a row in [data.md](data.md).

### Ids

- Give an `id` only where something refers to a component by name. Today that is every
  `DataTable` (the tests and [data.md](data.md) use their ids) and the header's `header-bio`
  (the tests use it). Keep `header-img` as well, for symmetry.
- An id is lowercase letters, digits and hyphens: `swe-projects`. It must be unique across all
  files.
- `root`, `header`, `tabs`, `app`, `static-content` and every id starting with `tab-` are
  reserved for the build and the page.
- Components without an `id` get one from their position, joined with dots, which an
  author's id can never contain. A tab can't be named `header`, so a tab's generated ids never
  match the header's:

  | Where | Generated id |
  |---|---|
  | The whole page, the header row, the tab bar | `root`, `header`, `tabs` |
  | A tab's panel (its stack, or its single component) | `tab-<name>`, e.g. `tab-software-engineer` |
  | The `i`th header component (from 0) | `header.<i>` |
  | The `i`th block of a tab, and its children | `<name>.<i>`, `<name>.<i>.<j>`, e.g. `martial-artist.1.0` |

  These change when content moves, so nothing may depend on them.

## Writing YAML

- **Text values are trimmed.** Leading and trailing spaces and line breaks are removed from
  every text value. So `|` is safe to use: its final line break doesn't reach the page.
- **Use `|` for Markdown and RichContent bodies** (`content`, `htmlContent`), even a single
  line. It keeps line breaks and needs no quoting.
- **If in doubt, quote it.** A short value needs quotes when it:
  - starts with `*`, `&`, `!`, `[`, `{`, `#`, `@`, `%`, `` ` ``, `|`, `>`, `'` or `"`;
  - contains `: ` or ` #` (YAML silently drops everything from ` #` on: `text: C #1` becomes
    `C`);
  - is `true`, `false`, `null` or `~` and should be text.

  For example `label: "<i>Note: rows are grouped</i>"`.
- **Yes or no is `true` or `false`.** `search: yes` is the text "yes", which the check rejects.
- **Numbers.** `level` and `defaultGroupOrder` must be plain whole numbers (`2`, not `2.0`).
  Where a field expects text, a number is accepted and kept exactly as written, so
  `border: 1`, `text: 2020` and `text: 3.10` all work (the last stays "3.10", not "3.1").
- **Text can't be empty** where it is required: `Heading.text`, `Markdown.content`,
  `RichContent.htmlContent`, `Image.src`, `DataTable.label`, and each column's `title` and
  `field`. Optional text may be empty, as in `link: { text: "" }`.
- **Leaving something out of the static copy.** Wrap it in `<span data-static="omit">…</span>`
  (in `htmlContent`, Markdown, a heading, a caption or a table label) to show it on the page but
  leave it out of what the build writes for search engines and AI agents (the copy in
  `index.html`, `llms.txt` and `llms-full.txt`). Write it exactly so: no other attributes,
  double quotes, and no `<span>` inside; the check rejects anything else. The header uses it for
  the email address. See [agents.md](agents.md).
- **No invisible characters.** Non-breaking and other special spaces, zero-width characters,
  soft hyphens, line separators and the controls that change text direction are rejected,
  because nobody can see them in the file. That includes ones written as escapes in quoted
  text (`"\u00a0"`). Write `&nbsp;` in Markdown or HTML instead.
- **Indent with spaces, never tabs.** Indentation is structure: a block indented under the wrong
  parent moves into that parent. The checks catch most such mistakes, but not all, so look at
  the result.
- **Comments** (`# ...` on their own line) are allowed and ignored.
- **Not allowed:** more than one document in a file (`---`), anchors and aliases (`&name`,
  `*name`), tags (`!name`), and duplicate keys.
- **Markdown tip:** for a paragraph that is all italics, use `_..._`, not `*...*`. With `*...*`,
  bold text that ends right before punctuation, as in `(**Inc.**)`, stops the italics from
  closing, and the asterisks show on the page.

## What the checks catch

Every check runs whenever the content is loaded: `npm run check-content`, `npm run dev`,
`npm run build`, `npm test`, and the pre-commit hook when a file in `content/` is committed. The
pre-push hook and `npm run deploy` run `npm test`. Each run reports every problem in every file,
with its file, line and column, then stops.

A few problems hide others until they are fixed, because what follows them can't be read: a file
that isn't valid YAML, or uses an alias, isn't checked further; and when a component's fields
are wrong, checks that need those fields (such as its columns against the data) wait. Its
children, id and data file are still checked, and if `site.yaml` can't be read, every file in
`content/tabs/` still is.

| Check | Example message |
|---|---|
| The YAML parses | `content/tabs/educator.yaml:14:5: All sequence items must start at the same column` |
| No tabs, anchors, aliases or extra documents | `content/tabs/educator.yaml:9:1: Tabs are not allowed as indentation` |
| Every component type exists | `content/tabs/educator.yaml:20:5: unknown component "Tabel"` |
| No unknown fields (catches typos) | `content/tabs/educator.yaml:31:5: unknown field "colspec" in DataTable` |
| Required fields are present, with the right types | `content/tabs/educator.yaml:12:12: Heading "level" must be a number from 1 to 6` |
| No invisible characters | `content/site.yaml:13:30: non-breaking space; write &nbsp; instead` |
| `data-static` is written exactly `<span data-static="omit">…</span>` | `content/site.yaml:34:13: write data-static exactly as <span data-static="omit">…</span>, with no other <span> inside` |
| Ids are well formed, unique and not reserved | `content/tabs/educator.yaml:22:9: id "swe-projects" is already used in content/tabs/software-engineer.yaml:41:9` |
| Every `DataTable` has an id | `content/tabs/educator.yaml:20:5: DataTable needs an "id"` |
| `site.yaml` and `content/tabs/` agree, and tab titles are unique | `content/tabs/teacher.yaml is not listed in content/site.yaml "tabs"` |
| Images have `alt` or `caption` | `content/tabs/martial-artist.yaml:8:9: Image needs "alt" or "caption"` |
| A floated `Image` is inside a `Section` | `content/tabs/martial-artist.yaml:8:9: a floated Image must be inside a Section` |
| A `DataTable` groups by at most one column | `content/tabs/educator.yaml:20:5: DataTable groups by 2 columns; only one is supported` |
| A table's `data` file exists in `public/data/` and is a list of rows | `content/tabs/educator.yaml:22:11: data file "teachng.json" is not in public/data/` |
| Table columns match their data file | `content/tabs/educator.yaml:27:36: column "titel" is not in teaching.json` |
| Tab titles and required text aren't empty | `content/tabs/educator.yaml:1:8: "title" must not be empty` |
| `site.yaml` has `about`, with the right fields | `content/site.yaml:9:8: about "url" must be the site's full address, ending in "/"` |
| A tab isn't named `header` | `content/site.yaml:19:5: the tab name "header" is reserved for the header` |

`npm run check-content` is the quickest way to see the report: one list, nothing else.

After loading, `validateSpec()` (`src/a2ui/validate.ts`) still runs on the result. Its
reference, reachability, single-parent and cycle checks can't fail for content built from these
files, so a failure there means a bug in the loader, not in the content.

The browser tests then check that the page shows what the content says
([testing.md](testing.md)).

## The contract

**The content author can rely on:**

- The file layout, component types and field names on this page. A change to any of them updates
  this page and converts the existing `content/` files in the same change.
- Every check above running before anything is built or deployed.
- Content edits needing no change to code or to the screenshot tests. The one exception is the
  content contract, `tests/e2e/content-contract.spec.ts`: renaming or adding a tab, changing the
  name in the header, or renaming a table's heading fails it, and the contract must be updated in
  the same change.
- Formatting of `content/` being left alone: no formatter rewrites these files.

**The content author is responsible for:**

- HTML and Markdown being safe. They are inserted into the page as written, so only use HTML you
  wrote or trust: a script or event handler in it would run for every visitor. The
  [README](../README.md#working-in-this-repo-rules-for-coding-agents) lists where this applies.
- Looking at the result with `npm run dev` (or `npm run build && npm run preview`), because the
  checks can't judge wording or appearance.

## Implementation

For the coding agent that builds this.

- **Loader:** `src/content/load.ts` exports `loadContent(contentDir, dataDir, options?)`
  (options: `base`, default `/info/`; `root`, the folder that paths in messages are relative to,
  default the working directory). It is plain
  Node code (no Vite), returning the flat `UpdateComponentsMessage` or throwing a `ContentError`
  that lists every problem. It parses with the `yaml` package (YAML 1.2 core schema), keeping
  each node's position (`LineCounter` and node ranges) so errors carry `file:line:col`; trims
  text, converts numbers in text fields, validates, assigns ids, runs the data-file and
  `validateSpec()` checks, and flattens the tree. A table's `data: <file>.json` is checked
  against `<dataDir>/<file>.json` and becomes `dataUrl: /info/data/<file>.json` in the flat spec
  (the base path `/info/` matches `base` in `vite.config.ts`). The renderer and the chatbot keep
  reading `dataUrl`, so neither changes.
- **Flattening:** depth-first, each parent before its children: `root`, `header`, the header
  components, `tabs`, then each tab's panel followed by its contents. That was the order of
  the hand-written spec before the move, and the chatbot relies on it (it reads components in
  list order).
- **Schema:** `src/content/schema.ts`, with Zod, is the single source of truth for every
  component's fields. The flat types of the components without children in `src/a2ui/types.ts`,
  and `ColSpec` and `TableOptions`, are derived from it (`z.output`, imported with
  `import type`), so the schema and the types can't drift apart and Zod stays out of the page's
  bundle. `Column`, `Section`, `Row` and `Tabs` keep small hand-written flat types: their only
  fields are child ids, which the content files don't have (children are written in place, and
  `Row` and `Tabs` are made by the build).
- **Numbers as text:** before validation, a number whose written form its value doesn't keep
  (`3.10`, `007`, `1e3`, very long digits) is passed on as the text written, so a text field keeps
  it exactly and a number field rejects it.
- **Who calls what:**
  - The page: `src/app-spec.ts` re-exports the virtual module `virtual:site-content` as
    `appSpec`, so `src/main.ts` and `src/components/chat.ts` are unchanged.
    `src/content/virtual.d.ts` declares the module's type.
  - Node code loads the content directly, because Playwright and `tsx` don't run Vite
    plugins. `src/content/site.ts` holds the folder paths and `loadSiteContent()` /
    `loadVisualContent()`, used by `tests/spec-helpers.ts` (and through it
    `tests/unit/spec.test.ts`), `tests/unit/frozen-spec.test.ts`, `tests/e2e/visual.spec.ts`,
    `scripts/dump-spec.ts` and `scripts/check-content.ts` (`npm run check-content`, which checks
    both `content/` and `tests/visual/content/`).
- **Vite plugin** (`src/content/vite-plugin.ts`, used by `vite.config.ts`): active in every
  mode. It serves `virtual:site-content` by calling `loadContent()` with `content/` and
  `public/data/`, or in `--mode visual` with `tests/visual/content/` and
  `tests/visual/public/data/` (replacing today's `app-spec.js` redirect). It adds both folders to the dev server's watcher and invalidates the module when a
  file or folder is added, removed or changed, which reloads the page; for `vite build --watch`
  it registers every file in them. It turns a `ContentError` into a build error, shown in the
  dev server's overlay.
- **Tooling:** `content/` and `tests/visual/content/` are in `.prettierignore`. lint-staged runs
  `npm run check-content` once when a content YAML file or a data file (`public/data/*.json`, or
  its frozen copy) is staged. Deleting a file doesn't trigger it, but the pre-push `npm test`
  catches the result. Dev dependencies: `yaml`, `zod`,
  and `tsx` (runs the scripts).
- **Screenshot tests:** the frozen content moves from `tests/visual/frozen-spec.ts` to
  `tests/visual/content/` in this format; `tests/visual/public/` stays.

### Migration (done)

The steps the move from `src/app-spec.ts` followed. The acceptance checks passed: the loaded
spec matched the old one after the mapping below (for the site and the frozen content), and
all 10 real-site screenshots were identical to the pixel.

1. Build the loader, schema and plugin, with unit tests for every check above (including the
   example messages), the YAML rules, trimming, id generation and flattening order.
2. Before converting, save today's spec: `npm run dump-spec > old-spec.json` (outside the repo).
3. Convert `src/app-spec.ts` to `content/` once:
   - Keep the ids named under [Ids](#ids). Tab panels are renamed (`tab-panel-0` …
     `tab-panel-4` become `tab-computer-scientist` … `tab-chat-ui`); the remaining ids become
     generated ones.
   - Write `&nbsp;` for the header's non-breaking spaces.
   - Keep `storageKeyPrefix: a2ui-chat` on the Chat tab.
   - Replace each `dataUrl: https://lipyeow.github.io/info/data/<file>.json` with
     `data: <file>.json`.
4. **Acceptance:**
   - `loadContent()` deep-equals the saved spec once ids are mapped from old to new, strings are
     trimmed, non-breaking spaces are written as `&nbsp;`, and each live `dataUrl` is replaced by
     `/info/data/<file>.json`. (This also proves the chatbot reads the same text in the same
     order.)
   - Screenshots of every tab of the real site, desktop and phone, are pixel-identical before
     and after, with `public/data/` the same as the deployed data.
   - After the first deploy, every table on the live site loads (its own `/info/data/` copy
     instead of the absolute address), and the chatbot's prompt includes all the data files.
   - `npm run test:all` passes. The test changes are limited to the files under "Who calls
     what".
5. Update the README, [architecture.md](architecture.md), [chat.md](chat.md),
   [components.md](components.md), [data.md](data.md) and [testing.md](testing.md) to point at
   `content/`, the new panel ids and `data:`. In data.md, the "Tables read the live site"
   section goes, since local edits now show in development. In `tests/e2e/fixtures.ts`, the
   route that answers live-site data requests from `public/data/` is no longer needed, because
   the page asks its own server. Then remove the **Proposed** label from this page.

# Content format

**Proposed.** Nothing on this page is implemented yet. Today the content lives in
`src/app-spec.ts`; see [components.md](components.md).

This page is the contract between whoever writes the site's content and the code that renders
it. It says where content lives, how it is written, what the build checks, and what may change
without notice.

## Goals

- Content and layout live in YAML files under `content/`, separate from the code.
- One file per tab, written as a nested tree, so a file reads top to bottom like its tab.
- No component ids or `children` id lists to keep in sync by hand.
- Every mistake the build can detect stops the build with a message that names the file and the
  place in it.
- The page, and the text the chatbot receives, are exactly the same as with `src/app-spec.ts`.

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
├── data/*.json               Table rows (unchanged; see data.md)
└── img/                      Images served by this site (unchanged)
```

A content edit touches only `content/`, `public/data/` and `public/img/`.

### `content/site.yaml`

```yaml
# Shown above the tabs: left to right on desktop, stacked on phones.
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
      <h1>Lipyeow Lim, Ph.D.</h1>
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
| `header` | yes | A list of components, shown in a row above the tabs |
| `tabs` | yes | Tab file names, in display order. Each must exist, and each file in `content/tabs/` must be listed |

### Tab files: `content/tabs/<name>.yaml`

A tab file is one component with an added `title`, which is the text on the tab button.

Most tabs are a stack of blocks. Leave out `component` and give `children`; the blocks are shown
top to bottom (a `Column`):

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
      - A list of [my patents](https://patents.google.com/...) (~29) on Google Patents.

  - component: Heading
    level: 2
    text: Projects

  - component: DataTable
    id: swe-projects
    label: <i>Some of the software projects I have worked on.</i>
    dataUrl: https://lipyeow.github.io/info/data/projects.json
    colspecs:
      - { title: Dates, field: display_date, cellStyle: { minWidth: 100px } }
      - { title: Title, field: title }
    options:
      search: true
      padding: dense
```

A tab that is a single component names it directly:

```yaml
title: Chat UI
component: Chat
model: gpt-4o-mini
```

## Components

The component types and their fields are the ones in [components.md](components.md), with two
differences:

1. **Children are written in place.** `Column`, `Row` and `Section` take `children` as a list of
   components, not of ids. `Tabs` is not written by hand: the build makes it from `site.yaml`.
2. **`id` is optional**, except on `DataTable`.

| Component | Fields |
|---|---|
| `Column` | `children` |
| `Row` | `children` (inside a tab; the header is its own row) |
| `Section` | `children`. Use it to wrap a floated `Image` and the text beside it |
| `Heading` | `level` (1–6), `text` |
| `Markdown` | `content` |
| `RichContent` | `htmlContent` |
| `Image` | `src`, and `alt` or `caption`; optional `float` (`left`, `right`), `width`, `height`, `margin`, `border` |
| `DataTable` | `id`, `dataUrl`, `label`, `colspecs`, `options` (see [components.md](components.md#colspec-srccomponentsdata-tablets)) |
| `Chat` | optional `model`, `storageKeyPrefix` |

### Ids

- Give an `id` only where something refers to a component by name. Today that is every
  `DataTable` (the tests and [data.md](data.md) use their ids) and the header's `header-img` and
  `header-bio` (the tests use them).
- Ids must be unique across all files. Use lowercase words joined by hyphens.
- A component without an `id` gets one from its position, such as `software-engineer.2` (the
  third block of that tab) or `martial-artist.1.0`. These change when content moves, so nothing
  may depend on them.

## Writing YAML

- **Use a block scalar (`|`) for every Markdown and HTML value**, even a single line. It keeps
  line breaks, needs no quoting, and avoids YAML's special characters. In particular, a plain
  value that starts with `*` (Markdown italics) is a YAML error.
- **Quote short values that YAML would misread**: anything starting with `*`, `&`, `!`, `[`,
  `{`, `#`, `@`, `%`, `` ` `` or `|`, or containing `: `. For example
  `label: "<i>Note: rows are grouped</i>"`.
- **Numbers stay numbers.** `level: 2` is a number. A `text` or `title` that looks like a number
  must be quoted (`text: "2020"`).
- **Indentation is structure.** A block indented under the wrong parent moves into that parent.
  The checks below catch most such mistakes, but not every one; look at the preview.
- **Comments** (`# ...`) are allowed anywhere and are ignored.
- **Markdown tip:** for a paragraph that is all italics, use `_..._`, not `*...*`. With `*...*`,
  bold text that ends right before punctuation, as in `(**Inc.**)`, stops the italics from
  closing, and the asterisks show on the page.

## What the build checks

`npm run build`, `npm run dev`, `npm test` and the git hooks all load `content/` the same way and
stop on the first file with problems, listing all problems in that file.

| Check | Example message |
|---|---|
| The YAML parses | `content/tabs/educator.yaml:14:3: bad indentation of a sequence entry` |
| Every component type exists | `content/tabs/educator.yaml: children[2]: unknown component "Tabel"` |
| No unknown fields (catches typos) | `content/tabs/educator.yaml: children[4]: unknown field "colspec"` |
| Required fields are present, with the right types | `content/tabs/educator.yaml: children[1]: "level" must be a number from 1 to 6` |
| Ids are unique | `duplicate id "swe-projects" (content/tabs/software-engineer.yaml and content/tabs/educator.yaml)` |
| Every `DataTable` has an id | `content/tabs/educator.yaml: children[4]: a DataTable needs an "id"` |
| `site.yaml` and `content/tabs/` agree | `content/tabs/teacher.yaml is not listed in site.yaml "tabs"` |
| Images have `alt` or `caption` | `content/tabs/martial-artist.yaml: children[1].children[0]: an Image needs "alt" or "caption"` |
| A floated `Image` is inside a `Section` | as today ([README](../README.md#working-in-this-repo-rules-for-coding-agents)) |
| A `DataTable` groups by at most one column | as today |
| Table columns match their data file | as today, in `npm test` |

The browser tests then check that the page shows what the content says
([testing.md](testing.md)). The content contract (`tests/e2e/content-contract.spec.ts`) still
fails if you rename a tab, the name, or a table's heading; update it in the same change.

## The contract

**The content author can rely on:**

- The file layout, the component types and their field names on this page. A change to any of
  them updates this page and converts the existing `content/` files in the same change.
- Every listed check running before anything is built or deployed.
- Content edits never requiring changes to code or to the screenshot tests.

**The content author is responsible for:**

- Keeping HTML and Markdown trustworthy. They are inserted without sanitizing (the
  [README](../README.md#working-in-this-repo-rules-for-coding-agents) lists where).
- Keeping `dataUrl` pointing at the live site, as [data.md](data.md) explains.
- Checking the result in the preview (`npm run build && npm run preview`), because the checks
  cannot judge wording or appearance.

## Implementation

For the coding agent that builds this.

- **Loader:** `src/content/load.ts` exports `loadContent(dir): UpdateComponentsMessage`. It
  reads the files with the `yaml` package, validates them, assigns ids, and flattens the tree
  into A2UI's flat component list. Order is depth-first, parents before children, the same
  order as `src/app-spec.ts` today: the chatbot reads components in list order.
- **Flattened ids:** `root` (Column of the header row and the tabs), `header` (the Row),
  `tabs` (the Tabs), and one panel per tab, `tab-<name>`.
- **Schema:** the authoring format is defined once with Zod in `src/content/schema.ts`. Errors
  are reported with the file name and path, as in the table above. Zod runs only at build and
  test time, so it adds nothing to the page's bundle.
- **Types:** `src/a2ui/types.ts` stays the flat A2UI format the renderer uses. The schema's leaf
  fields (`Image`, `Heading` and so on) are shared with it, so the two can't drift apart.
- **Build:** a Vite plugin serves the loaded spec as a virtual module (`virtual:site-content`),
  watches `content/` for the dev server, and fails the build on any error. `src/app-spec.ts`
  shrinks to re-exporting it as `appSpec`, so the renderer, chatbot, tests and
  `npm run dump-spec` keep importing `appSpec` unchanged.
- **Screenshot tests:** the frozen content moves to `tests/visual/content/` in the same format.
  `--mode visual` points the plugin at that folder, replacing the current `app-spec.js` redirect.
- **Dependencies:** `yaml` and `zod`, both dev dependencies.

### Migration

1. Build the loader, schema and plugin, with unit tests: every check in the table above, id
   generation, flattening order, and error messages.
2. Convert `src/app-spec.ts` to `content/` once, keeping the ids named under [Ids](#ids). Other
   ids become generated ones.
3. **Acceptance:** with both versions built, for every tab the rendered `#app` HTML must be
   identical, and the chatbot's system prompt must be identical. All existing tests pass
   unchanged, except where a test or doc names a component id that is now generated.
4. Update the README, [architecture.md](architecture.md), [components.md](components.md),
   [data.md](data.md) and [testing.md](testing.md) to point at `content/`, and remove the
   **Proposed** label from this page.

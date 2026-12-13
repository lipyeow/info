# Component reference

Source of truth: `src/content/schema.ts` for the fields (the types in `src/a2ui/types.ts` are
derived from it) and `src/a2ui/renderer.ts` for the output.

This page describes the flat spec the renderer receives, where every component has
`id: string` (unique) and `component: '<Type>'`, and parents list their children by id. In the
content files, children are written in place, most ids are generated, and `Row` and `Tabs` are
made by the build: see [content-format.md](content-format.md).

## Layout

| Type | Fields | Renders as | Notes |
|---|---|---|---|
| `Column` | `children: string[]` | `<div class="a2ui-column">` (flex column) | Floats inside it don't work |
| `Row` | `children: string[]` | `<div class="header-row">` (flex row) | Not a general-purpose row: every `Row` gets the header's styling (it wraps, the first child keeps its size, the last child has `min-width: 280px`) and stacks at 768px or less |
| `Section` | `children: string[]` | `<div class="a2ui-section">` (block flow with clearfix) | Use it for any floated `Image` |
| `Tabs` | `tabs: { title: string; child: string }[]` | `<a2ui-tabs-host>` | Each `child` is one panel's id |

## Content

| Type | Fields | Renders as | Notes |
|---|---|---|---|
| `Heading` | `level: 1–6`, `text` | `<hN>` | `text` is inserted as raw HTML |
| `Markdown` | `content` | `<div class="a2ui-markdown">` | Parsed with `marked.parse()`; raw HTML is allowed |
| `RichContent` | `htmlContent` | `<rich-content>` | Raw HTML. Use it only when Markdown can't express the content |
| `Image` | `src`, `alt?`, `caption?`, `float?: 'left'｜'right'`, `width?`, `height?`, `margin?`, `border?` | `<figure><img>` with an optional `<figcaption>` | See below |

`Image` fields in detail:

- `float`, `margin`: CSS on the `<figure>`.
- `width`: CSS width on both the `<figure>` and the `<img>`.
- `height`: CSS height on the `<img>` only.
- `border`: the HTML `border` attribute on the `<img>` (for example `'1'`), not CSS.
- `caption`: raw HTML.

## Interactive

| Type | Fields | Renders as | Notes |
|---|---|---|---|
| `DataTable` | `dataUrl`, `label` (raw HTML), `colspecs: ColSpec[]`, `options: TableOptions` | `<data-table>` | In content files, `data: <file>.json` instead of `dataUrl`. See below and [data.md](data.md) |
| `Chat` | `model?` (default `gpt-4o-mini`), `storageKeyPrefix?` (default `a2ui-chat`) | `<a2ui-chat>` | See [chat.md](chat.md) |

### `ColSpec`

| Field | Effect |
|---|---|
| `title` | Column header text |
| `field` | Key in each JSON row |
| `cellStyle?` | Inline CSS on the column's cells. Keys may be camelCase (`minWidth`) or CSS names (`'min-width'`) |
| `defaultSort?: 'asc'｜'desc'` | Starting sort. If several columns set it, only the first is used |
| `defaultGroupOrder?: number` | Marks the column to group by. Applies only when `options.grouping` is set; only one column may set it |
| `link?: { prefix?, text? }` | Renders the cell as a link to `prefix + value`. If `text` is empty, the link text is the value |

### `TableOptions`

| Field | Status |
|---|---|
| `search` | Implemented: a case-insensitive substring search across all columns |
| `exportButton` | Implemented: "Export CSV" downloads `export.csv` with every row in file order. It ignores the current search and sort |
| `grouping` | Implemented, for **one** column: the column with `defaultGroupOrder` (the spec checks reject more than one). It moves to the front of the table. Groups start expanded; clicking a group header collapses or expands it, and that choice is kept while searching. When sorted, groups are ordered by their largest value in the sort column (e.g. most recent year). The grouping can't be changed in the page |
| `maxBodyHeight` | Implemented: scrolls the table body |
| `padding: 'dense'｜'normal'` | Implemented |
| `paging`, `filtering`, `headerStyle`, `tableLayout` | Accepted for compatibility but **not implemented** |

## Adding a component type

1. **Schema and type:** add the fields to `leafSchemas` in `src/content/schema.ts` (a component
   with children needs `containerSchemas` and handling in `src/content/load.ts`). Then add
   `XComponent` to `src/a2ui/types.ts`, derived from the schema like the others, and add it to the
   `A2UIComponent` union. Add the type to the component table in
   [content-format.md](content-format.md).
2. **Render:** add `case 'X':` to `renderComponent()` and a `renderX()` method in
   `src/a2ui/renderer.ts`.
3. **Element (optional):** if the component has state or a lifecycle, create a Lit element in
   `src/components/`. Make it light DOM (`createRenderRoot() { return this; }`) and import it in
   `src/main.ts`.
4. **Styles:** add CSS to `src/styles/global.css`, or put it in a new file and import that in
   `main.ts`.
5. **Chatbot (optional):** if the new type holds text that the chatbot should know about, handle
   it in `_extractSiteContent()` in `src/components/chat.ts`.
6. **Screenshots:** add an example to `tests/visual/content/` and update the baselines
   ([testing.md](testing.md#screenshots-use-frozen-content)).
7. **Docs:** update this page.
8. **Verify:** add tests (see [testing.md](testing.md#adding-a-test)), run `npm test` and
   `npm run test:e2e`, then check it by eye with `npm run dev`.

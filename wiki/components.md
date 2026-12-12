# Component reference

Source of truth: `src/a2ui/types.ts` for the fields and `src/a2ui/renderer.ts` for the output.
Every component has `id: string` (unique) and `component: '<Type>'`.

## Layout

| Type | Fields | Renders as | Notes |
|---|---|---|---|
| `Column` | `children: string[]` | `<div class="a2ui-column">` (flex column) | Floats inside it don't work |
| `Row` | `children: string[]` | `<div class="header-row">` (flex row) | Currently used only for the header; stacks on narrow screens |
| `Section` | `children: string[]` | `<div class="a2ui-section">` (block flow with clearfix) | Use it for any floated `Image` |
| `Tabs` | `tabs: { title: string; child: string }[]` | `<a2ui-tabs-host>` | Each `child` is one panel's id |

## Content

| Type | Fields | Renders as | Notes |
|---|---|---|---|
| `Heading` | `level: 1–6`, `text` | `<hN>` | `text` is inserted as raw HTML |
| `Markdown` | `content` | `<div class="a2ui-markdown">` | Parsed with `marked.parse()`; raw HTML is allowed |
| `RichContent` | `htmlContent` | `<rich-content>` | Raw HTML. Use it only when Markdown can't express the content |
| `Image` | `src`, `alt?`, `caption?`, `float?: 'left'｜'right'`, `width?`, `height?`, `margin?`, `border?` | `<figure><img>` with an optional `<figcaption>` | `caption` is raw HTML |

## Interactive

| Type | Fields | Renders as | Notes |
|---|---|---|---|
| `DataTable` | `dataUrl`, `label` (HTML), `colspecs: ColSpec[]`, `options: TableOptions` | `<data-table>` | See below and [data.md](data.md) |
| `Chat` | `model?` (default `gpt-4o-mini`), `storageKeyPrefix?` (default `a2ui-chat`) | `<a2ui-chat>` | See [chat.md](chat.md) |

### `ColSpec` (`src/components/data-table.ts`)

| Field | Effect |
|---|---|
| `title` | Column header text |
| `field` | Key in each JSON row |
| `cellStyle?` | Inline CSS applied to cells, for example `{ minWidth: '350px' }` |
| `defaultSort?: 'asc'｜'desc'` | Starting sort. The first column with this field wins |
| `defaultGroupOrder?: number` | Starting group-by order. Applies only when `options.grouping` is set |
| `link?: { prefix?, text? }` | Renders the cell as a link to `prefix + value`. If `text` is empty, the link text is the value |

### `TableOptions`

| Field | Status |
|---|---|
| `search` | Implemented: global search box |
| `exportButton` | Implemented: "Export CSV" (`export.csv`) |
| `grouping` | Implemented |
| `maxBodyHeight` | Implemented: scrolls the table body |
| `padding: 'dense'｜'normal'` | Implemented |
| `paging`, `filtering`, `headerStyle`, `tableLayout` | Accepted but **ignored** (left over from v1's material-table) |

## Adding a component type

1. **Type:** add `interface XComponent extends ComponentBase { component: 'X'; … }` in
   `src/a2ui/types.ts`, and add it to the `A2UIComponent` union.
2. **Render:** add `case 'X':` to `renderComponent()` and a `renderX()` method in
   `src/a2ui/renderer.ts`.
3. **Element (optional):** if the component has state or a lifecycle, create a Lit element in
   `src/components/`. Make it light DOM (`createRenderRoot() { return this; }`) and import it in
   `src/main.ts`.
4. **Styles:** add CSS to `src/styles/global.css`, or put it in a new file and import that in
   `main.ts`.
5. **Chat (optional):** if the new type holds text that the chatbot should know about, handle it
   in `_extractSiteContent()` in `src/components/chat.ts`.
6. **Docs:** update this page.
7. **Verify:** run `npm run build`, then use the component in `app-spec.ts` and check it with
   `npm run dev`.

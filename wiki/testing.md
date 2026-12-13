# Testing

The tests have two layers. Vitest runs fast checks in Node. Playwright drives a real browser
against the production build.

```sh
npm test               # Vitest: unit and spec tests (seconds)
npm run test:e2e       # Playwright: builds the site (port 4174) and the visual page (port 4175),
                       # then runs the browser and screenshot tests
npm run test:all       # type-check, lint, then both; `npm run deploy` runs this first
```

## Expected values come from the content

Tests don't copy content into themselves. `tests/spec-helpers.ts` reads expected values from
`content/` (through `loadSiteContent()`, so it sees the same flat spec as the page) and
`public/data`:

| Helper | Gives |
|---|---|
| `tabs` | Tab titles and panel ids |
| `subtree`, `ofType` | The components under a tab |
| `tabOf` | Which tab a component is on |
| `dataTables`, `rowsOf` | Each table and its data rows |
| `displayedColumns` | Column order, with grouped columns first |
| `searchTermFor`, `searchMatches` | A search term and its expected match count |

So routine content edits need **no test changes**: adding or removing rows, rewording text,
renaming most headings, adding sections, swapping photos. A test fails only when the page stops
showing what the content says. The one exception is the **content contract** (below), which fails
when you rename a tab, the name, or a table's heading.

The trade-off: a derived test can't notice content removed *by accident*, because the content is
both the source and the expectation. That is the job of
**`tests/e2e/content-contract.spec.ts`**. It holds a few facts written out by hand:

- the name in the header
- the five tabs, in order
- the four tables, each identified by its tab and heading
- the chatbot on the Chat UI tab

If a contract test fails, either something was removed by mistake, or the structure changed
on purpose. In the second case, update the contract in the same commit and say so in the
commit message.

The screenshot tests don't use the real content at all; see
[Screenshots use frozen content](#screenshots-use-frozen-content).

## Unit and spec tests (`tests/unit/`, Vitest)

Configured in the `test` section of `vite.config.ts`. They run in a simulated browser
(happy-dom), so Lit elements can render.

| File | What it checks |
|---|---|
| `content-load.test.ts` | The content loader (`src/content/load.ts`), on small content folders written to a temporary directory: every check in [content-format.md](content-format.md#what-the-checks-catch) with its message and position, the YAML rules, trimming, numbers as text, id generation, `data:` to `dataUrl`, and flattening order |
| `spec.test.ts` | The real content as loaded, and `public/data`: `validateSpec()` finds no problems, every image has alt text or a caption, each `DataTable.dataUrl` names a file in `public/data`, every column field appears in the data, and every data file is a non-empty array of flat objects |
| `validate.test.ts` | The checker in `src/a2ui/validate.ts`, using small hand-made specs: missing root, duplicate ids, missing children (including tab panels), unreachable components, two parents, cycles, a floated image outside a Section, a table grouped by two columns |
| `publish.test.ts` | What the build writes for search engines and AI agents (`src/content/publish.ts`), against the real content and data: the static copy has every tab, heading, Markdown block, image and table row; table values are escaped; the copy and `llms-full.txt` leave out what the content marks `data-static="omit"` (the email address); the `<head>` tags and JSON-LD match `about`; `llms.txt` and `llms-full.txt` have every tab, heading, data file and row, value by value; and edge cases on made-up pages (`$` in content, marked content in every field and inside code, Markdown headings and links, empty link values, `htmlToText` entities and markers). See [agents.md](agents.md) |
| `vite-plugin.test.ts` | The `site-content` plugin in a real dev server, on a small content folder: it fills `index.html` and serves `llms.txt`; with a content mistake it still serves the page, so the error overlay shows the mistake |
| `renderer.test.ts` | `A2UIRenderer` output for Markdown, Heading, Row, Column, Section, Image and Tabs; the inline error cases; tab switching; and `toStyleString()`. RichContent, DataTable and Chat are covered by the browser tests |

`src/a2ui/validate.ts` sits in `src/` rather than `tests/`, so `tsc` type-checks it with the app
and the site could use it later. It exports:

- `validateSpec(spec)` returns a list of problems. An empty list means the spec is valid.
- `checkTableFields(tableId, fields, rows)` checks that each column field appears in at least
  one data row.

## Browser tests (`tests/e2e/`, Playwright)

Configured in `playwright.config.ts`:

- **Server:** Playwright always runs `npm run build && vite preview --port 4174 --strictPort`, so
  the tests check the current code. If port 4174 is busy, the run fails rather than testing
  whatever is running there.
- **Browser:** the installed **Google Chrome** (`channel: 'chrome'`). Playwright's bundled
  Chromium doesn't support older macOS versions such as macOS 13. Chrome must be installed; on
  Linux (e.g. CI), install it with `npx playwright install chrome`.
- **Timeouts:** each action (click, fill) fails after 5 seconds, so a missing element fails fast.
- **Projects:**
  - `desktop` (1280×900) runs `site.spec.ts` and `content-contract.spec.ts` on the real site.
  - `phone` (Pixel 7) runs `phone.spec.ts` on the real site.
  - `visual-desktop` and `visual-phone` run `visual.spec.ts` on the visual page (port 4175).

### Shared setup (`fixtures.ts`)

Every test imports `test` and `expect` from `./fixtures.js`, not from `@playwright/test`. The
fixture does four things:

1. **Keeps the tests off the network.** The page reads its data and images from the local
   server (`/info/...`), so the tests check this repo's files. Requests for
   `https://lipyeow.github.io/home/**` (the Martial Artist photos, from another repo) get a
   stand-in photo. Any *other* request that leaves the local server is blocked and fails the
   test, so the tests can't quietly start depending on the network. Route new external
   resources here.
2. **Stubs Google Fonts.** Text renders in the system fallback font, so screenshots don't
   depend on a web font loading.
3. **Fails the test on any console error or uncaught exception.** A test that triggers an
   error on purpose must remove it from the `consoleErrors` fixture. The chatbot 429 test does
   this.
4. **Provides helpers:** `openSite(page)` and `openTab(page, title)`.

### What the tests cover

- `site.spec.ts`, for whatever the spec contains:
  - **Header:** the bio text and links, and the photo.
  - **Tabs:** every tab opens and shows its headings, Markdown blocks, tables and images, and
    the images load.
  - **Tables:** each table gets the checks that match its options:
    - every row appears exactly once, with its values (compared with the data file)
    - column titles and order, and the footer count
    - the default sort and reversing it; for grouped tables, rows within each group and groups
      by their largest value
    - search with matches, and with no matches
    - grouping, collapsing and expanding, and that a group collapsed during a search stays the
      only collapsed one after the search is cleared
    - every link column's URLs
    - CSV export: every row in file order, every value, quoting
  - **Chatbot:** against a fake OpenAI-style endpoint (`page.route`, including the CORS
    preflight). It checks:
    - the request: key, model and `stream`
    - the system prompt: every heading, every Markdown block and every data file
    - the streamed Markdown reply
    - `sessionStorage` until Disconnect
    - the 429 error message
- `content-contract.spec.ts`: the hand-written facts above.
- `agents.spec.ts`: the raw HTML (fetched without a browser) holds the copy and the structured
  data, but not the email address; with JavaScript off the static copy shows every tab, heading
  and table row; `llms.txt` and `llms-full.txt` are served; with JavaScript, the copy is hidden
  while the app's script loads and removed once it mounts, and shows if the script fails to
  load or throws.
- `phone.spec.ts`: no sideways page scrolling on any tab; a stacked header with a 180px centered
  portrait; other images fill the width.
- `visual.spec.ts`: a full-page screenshot of every tab of the visual page, desktop and phone.

### Screenshots use frozen content

The screenshot tests check styling and layout (colors, spacing, fonts, the phone layout), not
content. So they run on a test-only page with fixed sample content, not on the real site:

- `tests/visual/content/` is small content, in the same YAML format as `content/`, with
  invented placeholder text. It shows every
  component type and style the site uses: the header, Markdown with links and lists, headings,
  a plain table and a grouped table, floated images with and without captions, and the chatbot.
- `tests/visual/public/` holds its data files and placeholder SVG images.
- `vite build --mode visual` (see `vite.config.ts`) builds the real components and CSS with
  that content in place of `content/`, and that folder in place of `public/`, into
  `dist-visual/`. It is never deployed.
- `tests/unit/frozen-spec.test.ts` checks that the frozen content is valid, uses every component
  type, matches its data, and loads nothing from the network.

So editing the real site's content never changes a screenshot; changing a style or a component
does. When you add a component type or a new style, add an example to the frozen content (the unit
test fails until you do, for a new component type) and update the baselines.

### Screenshot baselines

- Baselines are stored in `tests/e2e/__screenshots__/visual.spec.ts/`. Each file is named
  `<tab>-<project>-<platform>.png`.
- The platform is in the name because fonts render differently on each operating system. The
  baselines in the repo were made on macOS (`darwin`). On Linux, for example in CI, run
  `npm run test:e2e:update` once to create Linux baselines.
- A test fails if more than 10 pixels differ (`maxDiffPixels: 10`). The frozen page renders
  identically on every run, so the limit can be this tight: underlining one short word changes
  about 23 pixels, and would fail.
- Google Chrome updates itself, and a new version can render text slightly differently. If
  every screenshot fails at once after a Chrome update, with no site change, check the diffs and
  update the baselines.
- On failure, `test-results/` holds the expected image, the actual image and a diff. It also
  holds a trace, which you can open with `npx playwright show-trace <path>`.

## Adding a test

| Change | Add a test in |
|---|---|
| New component type | `renderer.test.ts` (output and fields), plus `site.spec.ts` if it is interactive |
| New spec rule | `validate.ts`, with a failing and a passing case in `validate.test.ts` |
| New table option | `site.spec.ts`, under `tables`. Read the option from the spec, as the existing checks do |
| Something that must never disappear | `content-contract.spec.ts` |
| Layout change for phones | `phone.spec.ts` |
| New content rule | The check in `src/content/load.ts`, its message and position in `content-load.test.ts`, and a row in the checks table of [content-format.md](content-format.md#what-the-checks-catch) |
| New component type or style | An example in `tests/visual/content/`, then update the baselines |
| Any style or component change | Run `npm run test:e2e:update`, then review the new baselines |

## Known gaps

- The sort-order check compares values only for number columns; for text columns it checks the
  sort indicator.
- The screenshots only cover what the frozen content shows. A style that only the real content
  triggers (for example an unusually long word in a table) isn't covered.
- Screenshots use the system font, not Open Sans. A broken web-font link wouldn't be caught.
- The Martial Artist photos and publication PDFs come from another site and are replaced with
  a stand-in, so broken links to them aren't caught.
- There is no CI. The tests run when someone runs them, in the git hooks (unit tests only), and
  before every `npm run deploy`.

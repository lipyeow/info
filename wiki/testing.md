# Testing

The tests have two layers. Vitest runs fast checks in Node. Playwright drives a real browser
against the production build.

```sh
npm test               # Vitest: unit and spec tests (seconds)
npm run test:e2e       # Playwright: builds, serves on port 4174, runs browser + screenshot tests
npm run test:all       # both; `npm run deploy` runs this first
```

## Expected values come from the spec

Tests don't copy content into themselves. `tests/spec-helpers.ts` reads expected values from
`src/app-spec.ts` and `public/data`:

| Helper | Gives |
|---|---|
| `tabs` | Tab titles and panel ids |
| `subtree`, `ofType` | The components under a tab |
| `tabOf` | Which tab a component is on |
| `dataTables`, `rowsOf` | Each table and its data rows |
| `displayedColumns` | Column order, with grouped columns first |
| `searchTermFor`, `searchMatches` | A search term and its expected match count |

So adding rows, rewording text, renaming headings, adding sections or swapping photos needs
**no test changes**. A test fails only when the page stops showing what the spec says.

The trade-off: a derived test can't notice content removed *by accident*, because the spec is
both the source and the expectation. That is the job of
**`tests/e2e/content-contract.spec.ts`**. It holds a few facts written out by hand:

- the name in the header
- the five tabs, in order
- the four tables, each identified by its tab and heading
- the chatbot on the Chat UI tab

If a contract test fails, either something was removed by mistake, or the structure changed
on purpose. In the second case, update the contract in the same commit and say so in the
commit message.

The screenshot tests are the exception. They compare full pages, so any visible content change
fails them, and the baselines must then be updated (see below).

## Unit and spec tests (`tests/unit/`, Vitest)

Configured in the `test` section of `vite.config.ts`. They run in a simulated browser
(happy-dom), so Lit elements can render.

| File | What it checks |
|---|---|
| `spec.test.ts` | The real `appSpec` and `public/data`: `validateSpec()` finds no problems, alt text on images, each `DataTable.dataUrl` names a file in `public/data`, every column field appears in the data, and every data file is a non-empty array of flat objects |
| `validate.test.ts` | The checker in `src/a2ui/validate.ts`, using small hand-made specs: missing root, duplicate ids, missing children (including tab panels), unreachable components, two parents, cycles |
| `renderer.test.ts` | `A2UIRenderer` output for each component type, the inline error cases, tab switching, and `toStyleString()` |

`src/a2ui/validate.ts` sits in `src/` rather than `tests/`, so `tsc` type-checks it with the app
and the site could use it later. It exports:

- `validateSpec(spec)` returns a list of problems. An empty list means the spec is valid.
- `checkTableFields(tableId, fields, rows)` checks that each column field appears in at least
  one data row.

## Browser tests (`tests/e2e/`, Playwright)

Configured in `playwright.config.ts`:

- **Server:** Playwright runs `npm run build && vite preview --port 4174`. If a server is already
  running on that port, it reuses it, except in CI.
- **Browser:** the installed **Google Chrome** (`channel: 'chrome'`). Playwright's bundled
  Chromium doesn't support older macOS versions such as macOS 13. Chrome must be installed.
- **Projects:**
  - `desktop` (1280×900) runs `site.spec.ts`, `content-contract.spec.ts` and `visual.spec.ts`.
  - `phone` (Pixel 7) runs `phone.spec.ts` and `visual.spec.ts`.

### Shared setup (`fixtures.ts`)

Every test imports `test` and `expect` from `./fixtures.js`, not from `@playwright/test`. The
fixture does four things:

1. **Serves the live site from local files.** Requests are redirected as follows:

   | Request | Served from |
   |---|---|
   | `https://lipyeow.github.io/info/data/*.json` | `public/data/` |
   | `https://lipyeow.github.io/info/img/*` | `public/img/` |
   | `https://lipyeow.github.io/home/**` (Martial Artist photos, from another repo) | a stand-in photo |

   So the tests check this repo's data, not the deployed data, and never need the network.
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
    - every row appears exactly once
    - column titles and order, and the footer count
    - the default sort, and reversing it with a header click
    - search
    - grouping and collapsing
    - every link column's URLs
    - CSV export
  - **Chatbot:** against a fake OpenAI-style endpoint (`page.route`, including the CORS
    preflight). It checks:
    - the request: key, model and `stream`
    - the system prompt: every heading, every Markdown block and every data file
    - the streamed Markdown reply
    - `sessionStorage` until Disconnect
    - the 429 error message
- `content-contract.spec.ts`: the hand-written facts above.
- `phone.spec.ts`: no sideways page scrolling on any tab; a stacked header with a 180px centered
  portrait; other images fill the width.
- `visual.spec.ts`: a full-page screenshot of every tab on both projects.

### Screenshot baselines

- Baselines are stored in `tests/e2e/__screenshots__/visual.spec.ts/`. Each file is named
  `<tab>-<project>-<platform>.png`.
- The platform is in the name because fonts render differently on each operating system. The
  baselines in the repo were made on macOS (`darwin`). On Linux, for example in CI, run
  `npm run test:e2e:update` once to create Linux baselines.
- A test fails if more than 1% of pixels differ (`maxDiffPixelRatio: 0.01`).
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
| Any visual change | Run `npm run test:e2e:update`, then review the new baselines |

## Known gaps

- Screenshot tests fail on any visible content change, so content edits need
  `npm run test:e2e:update` and a review of the new baselines.
- Screenshots use the system font, not Open Sans. A broken web-font link wouldn't be caught.
- The Martial Artist photos and publication PDFs come from another site and are replaced with
  a stand-in, so broken links to them aren't caught.
- There is no CI yet. The tests run only when someone runs them, and before every
  `npm run deploy`.

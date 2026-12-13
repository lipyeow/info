# Data files

Table rows live in `public/data/*.json`. Each file is an array of flat objects. Vite copies them
into `dist/data/`, so they are served at `https://lipyeow.github.io/info/data/<file>.json`.

## Tables read the live site

Every `DataTable.dataUrl` in `src/app-spec.ts` is an absolute URL to the live site, and the
chatbot fetches the same URLs. So when you run `npm run dev` or `npm run preview`, tables and the
chatbot show the **deployed** data, not your edited files. To test local edits, temporarily set
`dataUrl` to `/info/data/<file>.json`, and change it back before you commit.

## Files

| File | Used by (component id, tab) | Keys | Shown as columns |
|---|---|---|---|
| `pubs.json` | `cs-pubs`, Computer Scientist | `year`, `venue`, `venue_long`, `title`, `authors`, `pdf` | year (sorted newest first), venue, title, authors, pdf (link, prefix `https://lipyeow.github.io/home/`) |
| `students.json` | `edu-students`, Educator | `year`, `degree`, `name`, `thesis`, `major`, `institution` | year, degree, name, thesis |
| `teaching.json` | `edu-teaching`, Educator | `year`, `semester`, `num`, `title`, `level`, `url`, `school` | year (newest first), semester, num, title (grouped), level, url (link) |
| `projects.json` | `swe-projects`, Software Engineer | `display_date`, `start_date`, `end_date`, `title`, `role`, `affiliation`, `desc` | display_date, title, role, affiliation, desc |
| `education.json` | *(nothing)* | `year`, `month`, `degree`, `major`, `institution`, `sub-institution`, `thesis`, `advisor`, `committee`, `gpa` | none |

## Rules

- A key that no `colspecs[].field` refers to is not shown in the table. The chatbot still sees
  it, because it sends the whole JSON file to the LLM.
- To add a column, add the key to the rows **and** add a `ColSpec` to the matching `DataTable` in
  `src/app-spec.ts`.
- Keep the files valid JSON (no comments or trailing commas). If a fetch or parse fails, the
  table is empty and the chatbot leaves that file out without warning.
- Values are shown as plain text; HTML in them is not rendered. Only the table's `label` (in the
  spec) is raw HTML.

# Data files

Table rows live in `public/data/*.json`. Each file is an array of flat objects. Vite copies them
into `dist/data/`, so they are served at `https://lipyeow.github.io/info/data/<file>.json`.

> **Important:** the `DataTable` components in `src/app-spec.ts` use the absolute production
> URLs. Edits to these files don't show in `npm run dev` until you deploy, unless you
> temporarily point `dataUrl` at `/info/data/<file>.json`.

| File | Used by (component id, tab) | Keys | Shown as columns |
|---|---|---|---|
| `pubs.json` | `cs-pubs`, Computer Scientist | `year`, `venue`, `venue_long`, `title`, `authors`, `pdf` | year (sorted newest first), venue, title, authors, pdf (link, prefix `https://lipyeow.github.io/home/`) |
| `students.json` | `edu-students`, Educator | `year`, `degree`, `name`, `thesis`, `major`, `institution` | year, degree, name, thesis |
| `teaching.json` | `edu-teaching`, Educator | `year`, `semester`, `num`, `title`, `level`, `url`, `school` | year (newest first), semester, num, title (grouped), level, url (link) |
| `projects.json` | `swe-projects`, Software Engineer | `display_date`, `start_date`, `end_date`, `title`, `role`, `affiliation`, `desc` | display_date, title, role, affiliation, desc |
| `education.json` | *(nothing)* | `year`, `month`, `degree`, `major`, `institution`, `sub-institution`, `thesis`, `advisor`, `committee`, `gpa` | none |

## Rules

- A key that no `colspecs[].field` refers to is not shown in the table. The chat still sees it,
  because it sends the whole JSON file to the LLM.
- To add a column, add the key to the rows **and** add a `ColSpec` to the matching `DataTable` in
  `src/app-spec.ts`.
- Keep the files valid JSON (no comments or trailing commas). If a fetch or parse fails, the
  table is empty and the chat leaves that file out without warning.
- Values may contain HTML, which is rendered as is.

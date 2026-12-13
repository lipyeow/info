// Frozen sample content for the screenshot tests (tests/e2e/visual.spec.ts).
//
// The visual build (`vite build --mode visual`, see vite.config.ts) uses this file
// in place of src/app-spec.ts, and tests/visual/public/ in place of public/. So the
// screenshots show the real components and CSS with fixed placeholder content:
// they catch styling and layout changes, and editing the real site's content never
// changes them. This page is never deployed.
//
// Keep it small, but show every component type and style the site uses. When you
// add a component type or a new style, add an example here and update the baselines
// (npm run test:e2e:update).
import type { UpdateComponentsMessage } from '../../src/a2ui/types.js';
import type { ColSpec, TableOptions } from '../../src/components/data-table.js';

export const appSpec: UpdateComponentsMessage = {
  version: 'v0.11',
  updateComponents: {
    surfaceId: 'main',
    components: [
      { id: 'root', component: 'Column', children: ['header', 'tabs'] },

      // ── Header: portrait and bio, laid out like the real site ──
      { id: 'header', component: 'Row', children: ['header-img', 'header-bio'] },
      {
        id: 'header-img',
        component: 'Image',
        src: '/info/img/portrait.svg',
        alt: 'Placeholder portrait',
        height: '180px',
        margin: '8px 4em 0 4em',
      },
      {
        id: 'header-bio',
        component: 'RichContent',
        htmlContent: `
<h1>Sample Name, Ph.D. \u00a0 \u00a0 示例</h1>
<i>A one-line description of what this person does by profession</i>
<div align="right"><i> -- and a second line, aligned right.</i></div>

<br/>
Sample City, CA, USA
\u00a0 ⬥
<a href="https://example.com/resume.pdf">Résumé (pdf)</a>
\u00a0 ⬥
name at example dot com
\u00a0 ⬥
<a href="https://example.com/profile">example.com/profile</a>`,
      },

      {
        id: 'tabs',
        component: 'Tabs',
        tabs: [
          { title: 'Text and Table', child: 'tab-text' },
          { title: 'Grouped Table', child: 'tab-grouped' },
          { title: 'Image Sections', child: 'tab-images' },
          { title: 'Chat UI', child: 'tab-chat' },
        ],
      },

      // ── Tab: Markdown, headings and a plain table ──
      {
        id: 'tab-text',
        component: 'Column',
        children: ['text-intro', 'text-heading', 'text-list', 'papers-heading', 'papers'],
      },
      {
        id: 'text-intro',
        component: 'Markdown',
        content: `*An italic introduction with a [link in running text](https://example.com/a)
that wraps onto a second line on narrower screens, followed by **bold text** and
\`inline code\`.*

A second paragraph with [another link](https://example.com/b) in the middle of a sentence.`,
      },
      { id: 'text-heading', component: 'Heading', level: 2, text: 'A Section Heading' },
      {
        id: 'text-list',
        component: 'Markdown',
        content: `- A list item with a [link](https://example.com/c) (~12) and trailing text.
- A second item, long enough to wrap on a phone screen, with a [longer link text](https://example.com/d).
- **Bold** start, then plain text.`,
      },
      { id: 'papers-heading', component: 'Heading', level: 2, text: 'A Plain Table' },
      {
        id: 'papers',
        component: 'DataTable',
        label: '<i>A table with search, export, sorting and a link column.</i>',
        dataUrl: '/info/data/papers.json',
        colspecs: [
          { title: 'Year', field: 'year', defaultSort: 'desc' },
          { title: 'Venue', field: 'venue' },
          { title: 'Title', field: 'title', cellStyle: { minWidth: '350px' } },
          { title: 'Authors', field: 'authors' },
          { title: 'pdf', field: 'pdf', link: { prefix: 'https://example.com/', text: 'pdf' } },
        ] as ColSpec[],
        options: {
          search: true,
          paging: false,
          exportButton: true,
          maxBodyHeight: '70vh',
          padding: 'dense',
        } as TableOptions,
      },

      // ── Tab: a grouped table ──
      {
        id: 'tab-grouped',
        component: 'Column',
        children: ['grouped-intro', 'courses-heading', 'courses'],
      },
      {
        id: 'grouped-intro',
        component: 'Markdown',
        content: '*A short introduction above a grouped table.*',
      },
      { id: 'courses-heading', component: 'Heading', level: 2, text: 'A Grouped Table' },
      {
        id: 'courses',
        component: 'DataTable',
        label: '<i>Rows grouped by title; groups ordered by most recent year.</i>',
        dataUrl: '/info/data/courses.json',
        colspecs: [
          { title: 'Year', field: 'year', defaultSort: 'desc' },
          { title: 'Semester', field: 'semester' },
          { title: 'Course', field: 'num' },
          { title: 'Title', field: 'title', defaultGroupOrder: 0 },
          { title: 'Level', field: 'level' },
          { title: 'Website', field: 'url', link: { text: '' } },
        ] as ColSpec[],
        options: {
          search: true,
          paging: false,
          exportButton: true,
          maxBodyHeight: '50vh',
          padding: 'dense',
          grouping: true,
        } as TableOptions,
      },

      // ── Tab: sections with floated images and captions ──
      {
        id: 'tab-images',
        component: 'Column',
        children: ['images-intro', 'section-a', 'section-b'],
      },
      {
        id: 'images-intro',
        component: 'Markdown',
        content: '*An introduction above two sections, each with a floated image.*',
      },
      { id: 'section-a', component: 'Section', children: ['img-a', 'heading-a', 'text-a'] },
      {
        id: 'img-a',
        component: 'Image',
        src: '/info/img/landscape.svg',
        float: 'left',
        width: '500px',
        margin: '0 1em 1em 0',
        border: '1',
        caption: '<i>Caption: a placeholder image floated left, with a border.</i>',
      },
      { id: 'heading-a', component: 'Heading', level: 2, text: 'A Section with an Image' },
      {
        id: 'text-a',
        component: 'Markdown',
        content: `Text that flows beside the floated image. It includes a
[link](https://example.com/e) and enough words to wrap over several lines, so the
screenshot shows how text wraps around the image and where the section ends.

A second paragraph, to show paragraph spacing next to an image.`,
      },
      { id: 'section-b', component: 'Section', children: ['img-b', 'heading-b', 'text-b'] },
      {
        id: 'img-b',
        component: 'Image',
        src: '/info/img/landscape.svg',
        float: 'right',
        width: '360px',
        margin: '0 0 1em 1em',
        alt: 'Placeholder landscape',
      },
      { id: 'heading-b', component: 'Heading', level: 2, text: 'An Image Floated Right' },
      {
        id: 'text-b',
        component: 'Markdown',
        content: 'A shorter section with the image on the right and no caption.',
      },

      // ── Tab: the chatbot (shows its connect form) ──
      {
        id: 'tab-chat',
        component: 'Chat',
        model: 'gpt-4o-mini',
        storageKeyPrefix: 'a2ui-chat',
      },
    ],
  },
};

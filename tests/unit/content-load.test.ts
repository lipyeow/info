// The content loader (src/content/load.ts): the YAML rules, every check in
// wiki/content-format.md with its message, trimming, id generation and flattening order.
// Each test writes a small content folder to a temporary directory.
import { afterEach, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { ContentError, loadContent, loadPage } from '../../src/content/load.js';
import type { A2UIComponent } from '../../src/a2ui/types.js';

const SITE = `header:
  - component: Image
    id: header-img
    src: /info/img/me.jpg
    alt: Me
  - component: RichContent
    id: header-bio
    htmlContent: |
      <h1>Name</h1>
tabs:
  - educator
  - chat-ui
`;

// Appended to every site.yaml the tests write (after any tabs a test adds), unless the
// text contains "# no-about".
const ABOUT = `about:
  name: Sample Name
  description: A sample site.
  url: https://example.com/info/
`;

const EDUCATOR = `title: Educator
children:
  - component: Heading
    level: 2
    text: Courses

  - component: DataTable
    id: edu-teaching
    label: <i>Courses</i>
    data: teaching.json
    colspecs:
      - { title: Year, field: year }
      - { title: Title, field: title }
    options:
      search: true
`;

const CHAT = `title: Chat UI
component: Chat
model: gpt-4o-mini
`;

const ROWS = JSON.stringify([{ year: 2010, title: 'Databases' }]);

type Files = Record<string, string | null>;

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** Write the base content with `changes` applied (null deletes a file), then load it. */
function load(changes: Files = {}) {
  const root = mkdtempSync(join(tmpdir(), 'content-'));
  dirs.push(root);
  const files: Files = {
    'content/site.yaml': SITE,
    'content/tabs/educator.yaml': EDUCATOR,
    'content/tabs/chat-ui.yaml': CHAT,
    'public/data/teaching.json': ROWS,
    ...changes,
  };
  for (const [path, text] of Object.entries(files)) {
    if (text === null) continue;
    mkdirSync(dirname(join(root, path)), { recursive: true });
    const withAbout = path === 'content/site.yaml' && !text.includes('# no-about');
    const ended = text.endsWith('\n') || text === '' ? text : text + '\n';
    writeFileSync(join(root, path), withAbout ? ended + ABOUT : text);
  }
  mkdirSync(join(root, 'content/tabs'), { recursive: true });
  return loadPage(join(root, 'content'), join(root, 'public/data'), { root }).spec;
}

/** The problems reported for the base content with `changes` applied. */
function problems(changes: Files): string[] {
  try {
    load(changes);
  } catch (err) {
    if (err instanceof ContentError) return err.problems;
    throw err;
  }
  return [];
}

/** The educator tab with `extra` appended to its children. */
const educatorWith = (extra: string) => EDUCATOR + '\n' + extra;

const byId = (components: A2UIComponent[]) => new Map(components.map((c) => [c.id, c]));

describe('loading valid content', () => {
  it('builds the flat spec in page order: root, header, tabs, then each tab', () => {
    const spec = load();
    expect(spec.version).toBe('v0.11');
    expect(spec.updateComponents.surfaceId).toBe('main');
    expect(spec.updateComponents.components.map((c) => c.id)).toEqual([
      'root',
      'header',
      'header-img',
      'header-bio',
      'tabs',
      'tab-educator',
      'educator.0',
      'edu-teaching',
      'tab-chat-ui',
    ]);
    const c = byId(spec.updateComponents.components);
    expect(c.get('root')).toEqual({
      id: 'root',
      component: 'Column',
      children: ['header', 'tabs'],
    });
    expect(c.get('header')).toEqual({
      id: 'header',
      component: 'Row',
      children: ['header-img', 'header-bio'],
    });
    expect(c.get('tabs')).toEqual({
      id: 'tabs',
      component: 'Tabs',
      tabs: [
        { title: 'Educator', child: 'tab-educator' },
        { title: 'Chat UI', child: 'tab-chat-ui' },
      ],
    });
    expect(c.get('tab-educator')).toEqual({
      id: 'tab-educator',
      component: 'Column',
      children: ['educator.0', 'edu-teaching'],
    });
    expect(c.get('tab-chat-ui')).toEqual({
      id: 'tab-chat-ui',
      component: 'Chat',
      model: 'gpt-4o-mini',
    });
  });

  it('turns "data: <file>.json" into a dataUrl under the site', () => {
    const table = byId(load().updateComponents.components).get('edu-teaching');
    expect(table).toMatchObject({ dataUrl: '/info/data/teaching.json' });
    expect(table).not.toHaveProperty('data');
  });

  it('flattens nested children depth-first, each parent before its children', () => {
    const spec = load({
      'content/tabs/educator.yaml': `title: Educator
children:
  - component: Markdown
    content: Intro
  - component: Section
    children:
      - component: Image
        src: /info/img/a.jpg
        alt: A
        float: left
      - component: Column
        children:
          - component: Heading
            level: 3
            text: Deep
  - component: Markdown
    content: After
`,
    });
    const components = spec.updateComponents.components;
    expect(components.map((c) => c.id).slice(5)).toEqual([
      'tab-educator',
      'educator.0',
      'educator.1',
      'educator.1.0',
      'educator.1.1',
      'educator.1.1.0',
      'educator.2',
      'tab-chat-ui',
    ]);
    expect(byId(components).get('educator.1')).toEqual({
      id: 'educator.1',
      component: 'Section',
      children: ['educator.1.0', 'educator.1.1'],
    });
  });

  it('generates header ids from position when none is given', () => {
    const spec = load({ 'content/site.yaml': SITE.replace('    id: header-img\n', '') });
    expect(spec.updateComponents.components[2].id).toBe('header.0');
  });

  it('trims text, so the final line break of "|" never reaches the page', () => {
    const spec = load({
      'content/tabs/educator.yaml': educatorWith(`  - component: Markdown
    content: |

      Some *text*
      on two lines

  - component: Heading
    level: 2
    text: "  spaced  "
`),
    });
    const c = byId(spec.updateComponents.components);
    expect(c.get('educator.2')).toMatchObject({ content: 'Some *text*\non two lines' });
    expect(c.get('educator.3')).toMatchObject({ text: 'spaced' });
  });

  it('accepts numbers where text is expected, and turns them into text', () => {
    const spec = load({
      'content/tabs/educator.yaml': educatorWith(`  - component: Heading
    level: 2
    text: 2020
`),
    });
    expect(byId(spec.updateComponents.components).get('educator.2')).toMatchObject({
      text: '2020',
    });
  });

  it('leaves out optional fields that are not given', () => {
    const table = byId(load().updateComponents.components).get('edu-teaching');
    expect(Object.keys(table!).sort()).toEqual(
      ['colspecs', 'component', 'dataUrl', 'id', 'label', 'options'].sort(),
    );
  });

  it('ignores comments', () => {
    expect(() => load({ 'content/site.yaml': '# The site\n' + SITE })).not.toThrow();
  });
});

describe('YAML rules', () => {
  it('reports syntax errors with their position', () => {
    expect(
      problems({
        'content/tabs/educator.yaml': `title: Educator
children:
  - component: Heading
    level: 2
    text: Courses
   - component: Markdown
`,
      }),
    ).toEqual([
      expect.stringMatching(
        /^content\/tabs\/educator\.yaml:\d+:\d+: All sequence items must start at the same column$/,
      ),
    ]);
  });

  it('rejects tabs used as indentation', () => {
    const found = problems({
      'content/tabs/educator.yaml': 'title: Educator\nchildren:\n\t- component: Heading\n',
    });
    expect(found).toContainEqual(
      'content/tabs/educator.yaml:3:1: Tabs are not allowed as indentation',
    );
  });

  it('rejects more than one document in a file', () => {
    expect(problems({ 'content/tabs/chat-ui.yaml': CHAT + '---\ntitle: Other\n' })).toEqual([
      'content/tabs/chat-ui.yaml:4:1: only one document per file (remove the "---")',
    ]);
  });

  it('rejects anchors and aliases', () => {
    const found = problems({
      'content/tabs/educator.yaml': educatorWith(`  - component: Heading
    level: &two 2
    text: Again
  - component: Heading
    level: *two
    text: Twice
`),
    });
    expect(found).toEqual([
      'content/tabs/educator.yaml:18:12: anchors ("&two") are not allowed',
      'content/tabs/educator.yaml:21:12: aliases ("*two") are not allowed',
    ]);
  });

  it('rejects duplicate keys', () => {
    expect(problems({ 'content/tabs/chat-ui.yaml': CHAT + 'model: other\n' })).toEqual([
      expect.stringMatching(/^content\/tabs\/chat-ui\.yaml:4:1: Map keys must be unique/),
    ]);
  });

  it('treats "yes" as text, so a boolean field rejects it', () => {
    expect(
      problems({ 'content/tabs/educator.yaml': EDUCATOR.replace('search: true', 'search: yes') }),
    ).toEqual([
      'content/tabs/educator.yaml:15:15: DataTable "options.search" must be true or false',
    ]);
  });

  it('reports an empty file', () => {
    expect(problems({ 'content/tabs/chat-ui.yaml': '' })).toEqual([
      'content/tabs/chat-ui.yaml: file is empty',
    ]);
    expect(problems({ 'content/tabs/chat-ui.yaml': '# nothing yet\n' })).toEqual([
      'content/tabs/chat-ui.yaml: file is empty',
    ]);
  });

  it('rejects tags, which YAML accepts but this format does not', () => {
    expect(
      problems({
        'content/tabs/educator.yaml': EDUCATOR.replace('text: Courses', 'text: !foo Courses'),
      }),
    ).toEqual([expect.stringMatching(/^content\/tabs\/educator\.yaml:5:11: .*!foo/)]);
  });
});

describe('the checks, with the messages in wiki/content-format.md', () => {
  it('every component type exists', () => {
    expect(
      problems({
        'content/tabs/educator.yaml': educatorWith('  - component: Tabel\n    id: t\n'),
      }),
    ).toEqual(['content/tabs/educator.yaml:17:16: unknown component "Tabel"']);
  });

  it('no unknown fields (catches typos)', () => {
    expect(
      problems({
        'content/tabs/educator.yaml': EDUCATOR.replace('    colspecs:', '    colspec:'),
      }),
    ).toEqual([
      'content/tabs/educator.yaml:7:5: DataTable needs a "colspecs"',
      'content/tabs/educator.yaml:11:5: unknown field "colspec" in DataTable',
    ]);
  });

  it('no unknown fields inside nested fields either', () => {
    expect(
      problems({
        'content/tabs/educator.yaml': EDUCATOR.replace('field: year }', 'field: year, sort: asc }'),
      }),
    ).toEqual(['content/tabs/educator.yaml:12:37: unknown field "sort" in DataTable colspecs[0]']);
  });

  it('required fields are present', () => {
    expect(
      problems({ 'content/tabs/educator.yaml': EDUCATOR.replace('    id: edu-teaching\n', '') }),
    ).toEqual(['content/tabs/educator.yaml:7:5: DataTable needs an "id"']);
  });

  it('fields have the right types', () => {
    expect(
      problems({ 'content/tabs/educator.yaml': EDUCATOR.replace('level: 2', 'level: 7') }),
    ).toEqual(['content/tabs/educator.yaml:4:12: Heading "level" must be a number from 1 to 6']);
    expect(
      problems({ 'content/tabs/educator.yaml': EDUCATOR.replace('level: 2', 'level: "2"') }),
    ).toEqual(['content/tabs/educator.yaml:4:12: Heading "level" must be a number from 1 to 6']);
  });

  it('fields with a fixed set of values reject others', () => {
    expect(
      problems({
        'content/tabs/educator.yaml': EDUCATOR.replace('search: true', 'padding: tight'),
      }),
    ).toEqual([
      'content/tabs/educator.yaml:15:16: DataTable "options.padding" must be one of: dense, normal',
    ]);
  });

  it('children must not be empty', () => {
    expect(problems({ 'content/tabs/educator.yaml': 'title: Educator\nchildren: []\n' })).toEqual([
      'content/tabs/educator.yaml:2:11: "children" must be a list of one or more components',
    ]);
  });

  it('no invisible characters', () => {
    const nbsp = String.fromCharCode(0xa0);
    const zeroWidth = String.fromCharCode(0x200b);
    expect(
      problems({
        'content/site.yaml': SITE.replace('<h1>Name</h1>', `<h1>Lipyeow${nbsp}Lim</h1>`),
        'content/tabs/educator.yaml': EDUCATOR.replace(
          'text: Courses',
          `text: Cour${zeroWidth}ses`,
        ),
      }),
    ).toEqual([
      'content/site.yaml:9:18: non-breaking space; write &nbsp; instead',
      'content/tabs/educator.yaml:5:15: invisible character U+200B; remove it',
    ]);
  });

  it('ids are well formed', () => {
    expect(
      problems({
        'content/tabs/educator.yaml': EDUCATOR.replace('id: edu-teaching', 'id: Edu_Teaching'),
      }),
    ).toEqual([
      'content/tabs/educator.yaml:8:9: DataTable "id" must be lowercase letters, digits and hyphens, e.g. "swe-projects"',
    ]);
  });

  it('ids are unique across files', () => {
    expect(
      problems({
        'content/tabs/chat-ui.yaml': null,
        'content/site.yaml': SITE.replace('id: header-bio', 'id: edu-teaching'),
      }),
    ).toEqual([
      'content/site.yaml:12:5: tab "chat-ui" has no file content/tabs/chat-ui.yaml',
      'content/tabs/educator.yaml:8:9: id "edu-teaching" is already used in content/site.yaml:7:9',
    ]);
  });

  it('reports a reserved id once, even when it is used twice', () => {
    expect(
      problems({
        'content/tabs/educator.yaml': educatorWith(
          '  - component: Markdown\n    id: root\n    content: x\n',
        ).replace('  - component: Heading\n', '  - component: Heading\n    id: root\n'),
      }),
    ).toEqual([
      'content/tabs/educator.yaml:4:9: id "root" is reserved (root, header, tabs, app, static-content and tab-... are used by the build)',
      'content/tabs/educator.yaml:19:9: id "root" is reserved (root, header, tabs, app, static-content and tab-... are used by the build)',
    ]);
  });

  it('ids are not reserved', () => {
    for (const id of ['root', 'header', 'tabs', 'app', 'static-content', 'tab-x']) {
      expect(
        problems({
          'content/tabs/educator.yaml': EDUCATOR.replace('id: edu-teaching', `id: ${id}`),
        }),
      ).toEqual([
        `content/tabs/educator.yaml:8:9: id "${id}" is reserved (root, header, tabs, app, static-content and tab-... are used by the build)`,
      ]);
    }
  });

  it('every file in content/tabs/ is listed in site.yaml', () => {
    expect(problems({ 'content/tabs/teacher.yaml': CHAT.replace('Chat UI', 'Teacher') })).toEqual([
      'content/tabs/teacher.yaml is not listed in content/site.yaml "tabs"',
    ]);
  });

  it('content/tabs/ holds only .yaml tab files', () => {
    expect(
      problems({ 'content/tabs/notes.txt': 'hi', 'content/tabs/old/educator.yaml': EDUCATOR }),
    ).toEqual([
      'content/tabs/notes.txt: only .yaml tab files are allowed in content/tabs/',
      'content/tabs/old: folders are not allowed in content/tabs/',
    ]);
  });

  it('every listed tab has a file, once', () => {
    expect(
      problems({ 'content/site.yaml': SITE + '  - teacher\n  - educator\n  - Bad_Name\n' }),
    ).toEqual([
      'content/site.yaml:13:5: tab "teacher" has no file content/tabs/teacher.yaml',
      'content/site.yaml:14:5: tab "educator" is listed twice',
      'content/site.yaml:15:5: a tab name is lowercase letters, digits and hyphens, e.g. "educator"',
    ]);
  });

  it('tab titles are unique', () => {
    expect(problems({ 'content/tabs/chat-ui.yaml': CHAT.replace('Chat UI', 'Educator') })).toEqual([
      'content/tabs/chat-ui.yaml:1:8: tab title "Educator" is already used in content/tabs/educator.yaml:1:8',
    ]);
  });

  it('site.yaml has about, with the right fields', () => {
    expect(problems({ 'content/site.yaml': '# no-about\n' + SITE })).toEqual([
      'content/site.yaml:2:1: site.yaml needs "about"',
    ]);
    expect(
      problems({
        'content/site.yaml':
          '# no-about\n' + SITE + 'about:\n  name: X\n  url: example.com\n  email: x@example.com\n',
      }),
    ).toEqual([
      'content/site.yaml:15:3: about needs a "description"',
      'content/site.yaml:16:8: about "url" must be the site\'s full address, ending in "/"',
      'content/site.yaml:17:3: unknown field "email" in about',
    ]);
  });

  it('returns about with the page', () => {
    const root = mkdtempSync(join(tmpdir(), 'content-'));
    dirs.push(root);
    for (const [path, text] of Object.entries({
      'content/site.yaml': SITE + ABOUT,
      'content/tabs/educator.yaml': EDUCATOR,
      'content/tabs/chat-ui.yaml': CHAT,
      'public/data/teaching.json': ROWS,
    })) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), text);
    }
    const page = loadPage(join(root, 'content'), join(root, 'public/data'), { root });
    expect(page.about).toEqual({
      name: 'Sample Name',
      description: 'A sample site.',
      url: 'https://example.com/info/',
    });
  });

  it('site.yaml has a header and tabs, and nothing else', () => {
    expect(
      problems({ 'content/site.yaml': 'tabs:\n  - educator\n  - chat-ui\nfooter: x\n' }),
    ).toEqual([
      'content/site.yaml:4:1: unknown field "footer" in site.yaml',
      'content/site.yaml:1:1: site.yaml needs "header"',
    ]);
  });

  it('images have alt or caption', () => {
    expect(problems({ 'content/site.yaml': SITE.replace('    alt: Me\n', '') })).toEqual([
      'content/site.yaml:2:5: Image needs "alt" or "caption"',
    ]);
  });

  it('a floated image is inside a Section', () => {
    expect(
      problems({
        'content/tabs/educator.yaml': educatorWith(`  - component: Image
    src: /info/img/a.jpg
    caption: A
    float: left
`),
      }),
    ).toEqual(['content/tabs/educator.yaml:17:5: a floated Image must be inside a Section']);
  });

  it('a DataTable groups by at most one column', () => {
    expect(
      problems({
        'content/tabs/educator.yaml': EDUCATOR.replace(
          '{ title: Year, field: year }',
          '{ title: Year, field: year, defaultGroupOrder: 1 }',
        ).replace(
          '{ title: Title, field: title }',
          '{ title: Title, field: title, defaultGroupOrder: 0 }',
        ),
      }),
    ).toEqual([
      'content/tabs/educator.yaml:7:5: DataTable groups by 2 columns; only one is supported',
    ]);
  });

  it("a table's data file exists in public/data/", () => {
    expect(
      problems({ 'content/tabs/educator.yaml': EDUCATOR.replace('teaching.json', 'teachng.json') }),
    ).toEqual([
      'content/tabs/educator.yaml:10:11: data file "teachng.json" is not in public/data/',
    ]);
  });

  it('data names a .json file, not a path or URL', () => {
    expect(
      problems({
        'content/tabs/educator.yaml': EDUCATOR.replace(
          'data: teaching.json',
          'data: https://lipyeow.github.io/info/data/teaching.json',
        ),
      }),
    ).toEqual([
      'content/tabs/educator.yaml:10:11: DataTable "data" must be the name of a .json file in public/data/, e.g. "pubs.json"',
    ]);
  });

  it("a table's data file is valid JSON holding a list of rows", () => {
    expect(problems({ 'public/data/teaching.json': '[{"year": 2010,' })).toEqual([
      expect.stringMatching(
        /^content\/tabs\/educator\.yaml:10:11: data file "teaching\.json" is not valid JSON: /,
      ),
    ]);
    expect(problems({ 'public/data/teaching.json': '{"year": 2010}' })).toEqual([
      'content/tabs/educator.yaml:10:11: data file "teaching.json" must be a non-empty list of rows (objects)',
    ]);
  });

  it('table columns match their data file', () => {
    expect(
      problems({ 'content/tabs/educator.yaml': EDUCATOR.replace('field: title', 'field: titel') }),
    ).toEqual(['content/tabs/educator.yaml:13:32: column "titel" is not in teaching.json']);
  });
});

describe('names and text', () => {
  it('reserves the tab name "header", whose generated ids would collide with the header', () => {
    expect(
      problems({
        'content/site.yaml': SITE.replace('  - chat-ui', '  - header'),
        'content/tabs/header.yaml': CHAT,
        'content/tabs/chat-ui.yaml': null,
      }),
    ).toEqual(['content/site.yaml:12:5: the tab name "header" is reserved for the header']);
  });

  it('keeps numbers in text fields exactly as written', () => {
    const spec = load({
      'content/tabs/educator.yaml': educatorWith(`  - component: Heading
    level: 3
    text: 3.10
  - component: Heading
    level: 3
    text: 007
  - component: Heading
    level: 3
    text: 12345678901234567890
  - component: Heading
    level: 3
    text: 1e3
`),
    });
    const texts = spec.updateComponents.components
      .filter((c) => c.component === 'Heading')
      .map((c) => (c as { text: string }).text);
    expect(texts).toEqual(['Courses', '3.10', '007', '12345678901234567890', '1e3']);
  });

  it('accepts only plain whole numbers where a number is expected', () => {
    expect(
      problems({ 'content/tabs/educator.yaml': EDUCATOR.replace('level: 2', 'level: 2.0') }),
    ).toEqual(['content/tabs/educator.yaml:4:12: Heading "level" must be a number from 1 to 6']);
  });

  it('requires a tab title to be non-empty text', () => {
    expect(problems({ 'content/tabs/chat-ui.yaml': CHAT.replace('Chat UI', "'   '") })).toEqual([
      'content/tabs/chat-ui.yaml:1:8: "title" must not be empty',
    ]);
    expect(problems({ 'content/tabs/chat-ui.yaml': CHAT.replace('Chat UI', 'true') })).toEqual([
      'content/tabs/chat-ui.yaml:1:8: "title" must be text',
    ]);
    const spec = load({ 'content/tabs/chat-ui.yaml': CHAT.replace('Chat UI', '2020') });
    expect(byId(spec.updateComponents.components).get('tabs')).toMatchObject({
      tabs: [{ title: 'Educator' }, { title: '2020' }],
    });
  });

  it('requires text in required text fields, but allows empty optional ones', () => {
    expect(
      problems({ 'content/tabs/educator.yaml': EDUCATOR.replace('text: Courses', "text: ''") }),
    ).toEqual(['content/tabs/educator.yaml:5:11: Heading "text" must not be empty']);
    expect(() =>
      load({
        'content/tabs/educator.yaml': EDUCATOR.replace(
          '{ title: Title, field: title }',
          '{ title: Title, field: title, link: { text: "" } }',
        ),
      }),
    ).not.toThrow();
  });

  it('finds invisible characters written as escapes, and other invisible characters', () => {
    expect(
      problems({
        'content/tabs/educator.yaml': EDUCATOR.replace('text: Courses', 'text: "Cour\\u00a0ses"'),
      }),
    ).toEqual(['content/tabs/educator.yaml:5:11: non-breaking space; write &nbsp; instead']);
    for (const code of [0xad, 0x2028, 0x202e, 0x2066]) {
      const ch = String.fromCharCode(code);
      const hex = code.toString(16).toUpperCase().padStart(4, '0');
      expect(
        problems({
          'content/tabs/educator.yaml': EDUCATOR.replace('text: Courses', `text: Cour${ch}ses`),
        }),
      ).toEqual([`content/tabs/educator.yaml:5:15: invisible character U+${hex}; remove it`]);
    }
  });

  it('data-static is written exactly <span data-static="omit">…</span>', () => {
    const MESSAGE =
      'write data-static exactly as <span data-static="omit">…</span>, with no other <span> inside';
    const withText = (text: string) =>
      problems({
        'content/tabs/educator.yaml': EDUCATOR.replace('text: Courses', `text: '${text}'`),
      });
    expect(withText('A <span data-static="omit">secret</span> B')).toEqual([]);
    for (const text of [
      'A <span data-static=omit>secret</span>',
      'A <span data-static="omit ">secret</span>',
      'A <span title="x>y" data-static="omit">secret</span>',
      'A <span data-static="omit"><span>x</span> secret</span>',
      'A <span data-static="omit">secret',
      'A <SPAN DATA-STATIC="omit">secret</SPAN>',
    ]) {
      const at = 12 + text.toLowerCase().indexOf('data-static');
      expect(withText(text), text).toEqual([`content/tabs/educator.yaml:5:${at}: ${MESSAGE}`]);
    }
  });

  it('uses the base path for table data URLs', () => {
    const root = mkdtempSync(join(tmpdir(), 'content-'));
    dirs.push(root);
    for (const [path, text] of Object.entries({
      'content/site.yaml': SITE + ABOUT,
      'content/tabs/educator.yaml': EDUCATOR,
      'content/tabs/chat-ui.yaml': CHAT,
      'public/data/teaching.json': ROWS,
    })) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), text);
    }
    const spec = loadContent(join(root, 'content'), join(root, 'public/data'), {
      root,
      base: '/other/',
    });
    expect(byId(spec.updateComponents.components).get('edu-teaching')).toMatchObject({
      dataUrl: '/other/data/teaching.json',
    });
  });
});

describe('malformed input', () => {
  it('reports a list item that is not a component', () => {
    expect(problems({ 'content/tabs/educator.yaml': educatorWith('  - just text\n') })).toEqual([
      'content/tabs/educator.yaml:17:5: expected a component (a set of fields starting with "component:")',
    ]);
  });

  it('reports children that are missing or not a list', () => {
    expect(problems({ 'content/tabs/educator.yaml': 'title: Educator\nchildren:\n' })).toEqual([
      'content/tabs/educator.yaml:2:10: "children" must be a list of one or more components',
    ]);
    expect(
      problems({
        'content/tabs/educator.yaml': educatorWith('  - component: Section\n    children: x\n'),
      }),
    ).toEqual(['content/tabs/educator.yaml:18:15: Section "children" must be a list']);
  });

  it('reports a tab file that is a list or text instead of fields', () => {
    expect(problems({ 'content/tabs/chat-ui.yaml': '- a\n- b\n' })).toEqual([
      'content/tabs/chat-ui.yaml:1:1: a tab file needs "title" and either "children" or "component"',
    ]);
    expect(problems({ 'content/tabs/chat-ui.yaml': 'hello\n' })).toEqual([
      'content/tabs/chat-ui.yaml:1:1: a tab file needs "title" and either "children" or "component"',
    ]);
  });

  it('reports a missing site.yaml, and still checks the tab files', () => {
    expect(
      problems({ 'content/site.yaml': null, 'content/tabs/chat-ui.yaml': CHAT + 'colour: red\n' }),
    ).toEqual([
      'content/site.yaml: file not found',
      'content/tabs/chat-ui.yaml:4:1: unknown field "colour" in Chat',
    ]);
  });

  it('reports a missing tabs folder', () => {
    expect(
      problems({ 'content/tabs/educator.yaml': null, 'content/tabs/chat-ui.yaml': null }),
    ).toEqual([
      'content/site.yaml:11:5: tab "educator" has no file content/tabs/educator.yaml',
      'content/site.yaml:12:5: tab "chat-ui" has no file content/tabs/chat-ui.yaml',
    ]);
  });

  it('reports a tab name that is not text, and empty header and tabs lists', () => {
    expect(problems({ 'content/site.yaml': SITE + '  - 5\n' })).toEqual([
      'content/site.yaml:13:5: a tab name is lowercase letters, digits and hyphens, e.g. "educator"',
    ]);
    expect(problems({ 'content/site.yaml': 'header: []\ntabs: []\n' })).toEqual([
      'content/site.yaml:1:9: "header" must be a list of one or more components',
      'content/site.yaml:2:7: "tabs" must be a list of one or more tab file names',
      'content/tabs/chat-ui.yaml is not listed in content/site.yaml "tabs"',
      'content/tabs/educator.yaml is not listed in content/site.yaml "tabs"',
    ]);
  });
});

describe('tab files', () => {
  it('need a title', () => {
    expect(problems({ 'content/tabs/chat-ui.yaml': 'component: Chat\n' })).toEqual([
      'content/tabs/chat-ui.yaml:1:1: a tab file needs "title"',
    ]);
  });

  it('have children or a component, not both', () => {
    expect(
      problems({ 'content/tabs/chat-ui.yaml': CHAT + 'children:\n  - component: Chat\n' }),
    ).toEqual([
      'content/tabs/chat-ui.yaml:1:1: a tab file has either "children" (a stack of blocks) or "component" (one component), not both',
    ]);
    expect(problems({ 'content/tabs/chat-ui.yaml': 'title: Chat UI\n' })).toEqual([
      'content/tabs/chat-ui.yaml:1:1: a tab file needs "children" (a stack of blocks) or "component"',
    ]);
  });

  it("can't be a single DataTable, Column or Section", () => {
    for (const type of ['Column', 'Section']) {
      expect(
        problems({ 'content/tabs/chat-ui.yaml': `title: Chat UI\ncomponent: ${type}\n` }),
      ).toEqual([
        `content/tabs/chat-ui.yaml:2:12: a whole tab can't be a ${type}; put it under "children"`,
      ]);
    }
    expect(
      problems({ 'content/tabs/chat-ui.yaml': 'title: Chat UI\ncomponent: DataTable\nid: t\n' }),
    ).toEqual([
      `content/tabs/chat-ui.yaml:2:12: a whole tab can't be a DataTable; put it under "children"`,
    ]);
  });

  it('a single-component tab has no id', () => {
    expect(problems({ 'content/tabs/chat-ui.yaml': CHAT + 'id: chat\n' })).toEqual([
      'content/tabs/chat-ui.yaml:4:5: a single-component tab has no "id" (it is the tab panel)',
    ]);
  });

  it('a single-component tab has only its component fields besides the title', () => {
    expect(problems({ 'content/tabs/chat-ui.yaml': CHAT + 'colour: red\n' })).toEqual([
      'content/tabs/chat-ui.yaml:4:1: unknown field "colour" in Chat',
    ]);
  });

  it('a stack tab has only title and children', () => {
    expect(problems({ 'content/tabs/educator.yaml': 'icon: x\n' + EDUCATOR })).toEqual([
      'content/tabs/educator.yaml:1:1: unknown field "icon" in a tab file',
    ]);
  });
});

describe('components the build makes', () => {
  it.each(['Row', 'Tabs'])("%s can't be written in content files", (type) => {
    expect(
      problems({
        'content/tabs/educator.yaml': educatorWith(`  - component: ${type}\n    children: []\n`),
      }),
    ).toEqual([
      expect.stringMatching(
        new RegExp(`^content/tabs/educator\\.yaml:17:16: "${type}" can't be used in content files`),
      ),
    ]);
  });
});

describe('reporting', () => {
  it('reports every problem in every file at once', () => {
    const found = problems({
      'content/site.yaml': SITE.replace('    alt: Me\n', ''),
      'content/tabs/educator.yaml': EDUCATOR.replace('level: 2', 'level: 9').replace(
        'field: title',
        'field: titel',
      ),
      'content/tabs/chat-ui.yaml': CHAT + 'colour: red\n',
    });
    expect(found).toEqual([
      'content/site.yaml:2:5: Image needs "alt" or "caption"',
      'content/tabs/educator.yaml:4:12: Heading "level" must be a number from 1 to 6',
      'content/tabs/educator.yaml:13:32: column "titel" is not in teaching.json',
      'content/tabs/chat-ui.yaml:4:1: unknown field "colour" in Chat',
    ]);
  });

  it('checks the children of a container whose own fields are wrong', () => {
    expect(
      problems({
        'content/tabs/educator.yaml': educatorWith(`  - component: Section
    colr: 1
    children:
      - component: Foo
`),
      }),
    ).toEqual([
      'content/tabs/educator.yaml:18:5: unknown field "colr" in Section',
      'content/tabs/educator.yaml:20:20: unknown component "Foo"',
    ]);
  });

  it("checks a component's id and data file even when its other fields are wrong", () => {
    expect(
      problems({
        'content/tabs/educator.yaml': educatorWith(`  - component: DataTable
    id: edu-teaching
    label: Again
    data: nope.json
    colspecs: []
    options: {}
`),
      }),
    ).toEqual([
      'content/tabs/educator.yaml:21:15: DataTable "colspecs" must not be empty',
      'content/tabs/educator.yaml:18:9: id "edu-teaching" is already used in content/tabs/educator.yaml:8:9',
      'content/tabs/educator.yaml:20:11: data file "nope.json" is not in public/data/',
    ]);
  });

  it('still checks the tab files when site.yaml does not parse', () => {
    expect(
      problems({
        'content/site.yaml': 'header: [\n',
        'content/tabs/chat-ui.yaml': CHAT + 'colour: red\n',
      }),
    ).toEqual([
      expect.stringMatching(/^content\/site\.yaml:\d+:\d+: /),
      'content/tabs/chat-ui.yaml:4:1: unknown field "colour" in Chat',
    ]);
  });

  it('throws a ContentError whose message lists the problems', () => {
    expect(() => load({ 'content/tabs/chat-ui.yaml': CHAT + 'colour: red\n' })).toThrowError(
      /Content has 1 problem\(s\):\ncontent\/tabs\/chat-ui\.yaml:4:1: unknown field "colour" in Chat/,
    );
  });
});

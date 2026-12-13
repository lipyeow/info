// Loads the site's content from YAML files and turns it into A2UI's flat component list.
// See wiki/content-format.md for the format and every check below.
//
// Plain Node code (no Vite), so the Vite plugin, tests and scripts can all call it.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import {
  LineCounter,
  isMap,
  isScalar,
  isSeq,
  parseAllDocuments,
  visit,
  type Document,
  type Node as YamlNode,
  type YAMLMap,
} from 'yaml';
import type { z } from 'zod';
import type { A2UIComponent, UpdateComponentsMessage } from '../a2ui/types.js';
import { validateSpec } from '../a2ui/validate.js';
import {
  DATA_FILE_PATTERN,
  ID_PATTERN,
  aboutSchema,
  type About,
  containerSchemas,
  leafSchemas,
  requiredText,
} from './schema.js';
import { misusedOmit } from './omit.js';

/** Thrown when the content has problems. `problems` lists every one, as "file:line:col: message". */
export class ContentError extends Error {
  constructor(public readonly problems: string[]) {
    super(`Content has ${problems.length} problem(s):\n${problems.join('\n')}`);
    this.name = 'ContentError';
  }
}

export interface LoadOptions {
  /** The URL path the site is served under (vite.config.ts `base`). */
  base?: string;
  /** Paths in messages are shown relative to this folder. Default: the working directory. */
  root?: string;
}

// Characters nobody can see in a file: spaces that aren't plain spaces, zero-width and
// formatting characters, line separators, and the controls that change text direction.
// Non-breaking spaces have an HTML spelling, &nbsp;.
const NBSP = 0xa0;
const INVISIBLE = new Set([
  NBSP,
  0xad, // soft hyphen
  0x61c, // Arabic letter mark
  0x200b,
  0x200c,
  0x200d,
  0x200e,
  0x200f, // zero-width characters and direction marks
  0x2028,
  0x2029, // line and paragraph separators
  0x202a,
  0x202b,
  0x202c,
  0x202d,
  0x202e, // direction embeddings and overrides
  0x202f, // narrow no-break space
  0x2060,
  0x2061,
  0x2062,
  0x2063,
  0x2064, // word joiner and invisible operators
  0x2066,
  0x2067,
  0x2068,
  0x2069, // direction isolates
  0xfeff, // zero-width no-break space (byte order mark)
]);

/** The first invisible character in `text`: its code and its index in UTF-16 units. */
function findInvisible(text: string): { code: number; index: number } | undefined {
  let index = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0)!;
    if (INVISIBLE.has(code)) return { code, index };
    index += ch.length;
  }
  return undefined;
}

/**
 * Ids the build uses: for its own components, and in the page (#app, and #static-content
 * for search engines and AI agents, where tables keep their ids).
 */
const RESERVED_IDS = new Set(['root', 'header', 'tabs', 'app', 'static-content']);
const isReservedId = (id: string) => RESERVED_IDS.has(id) || id.startsWith('tab-');

/** Everything the content files describe: the page (as the flat spec) and `about`. */
export interface SitePage {
  spec: UpdateComponentsMessage;
  about: About;
}

/**
 * Load `contentDir` (site.yaml and tabs/*.yaml), checking table columns against the JSON
 * files in `dataDir`. Returns the flat A2UI spec and site.yaml's `about`, or throws a
 * ContentError listing every problem in every file.
 */
export function loadPage(
  contentDir: string,
  dataDir: string,
  { base = '/info/', root = process.cwd() }: LoadOptions = {},
): SitePage {
  return new Loader(contentDir, dataDir, base, root).load();
}

/** Like loadPage(), returning only the flat A2UI spec. */
export function loadContent(
  contentDir: string,
  dataDir: string,
  options: LoadOptions = {},
): UpdateComponentsMessage {
  return loadPage(contentDir, dataDir, options).spec;
}

/** A parsed YAML file, with what's needed to report positions. */
interface SourceFile {
  path: string; // as shown in messages: relative to the loader's `root`
  text: string;
  lines: LineCounter;
  doc?: Document;
}

class Loader {
  private problems: string[] = [];
  private components: A2UIComponent[] = [];
  private ids = new Map<string, string>(); // explicit id -> where it was defined
  private titles = new Map<string, string>(); // tab title -> where it was defined
  private headerIds: string[] = [];
  private about: About | undefined;
  private tabsDir: string;
  private tabsPath: string;

  constructor(
    private contentDir: string,
    private dataDir: string,
    private base: string,
    private root: string,
  ) {
    this.tabsDir = join(contentDir, 'tabs');
    this.tabsPath = this.shown(this.tabsDir);
  }

  load(): SitePage {
    const site = this.parse(join(this.contentDir, 'site.yaml'));
    // If site.yaml can't be read, still check every tab file, so one run reports everything.
    const tabNames = site?.doc ? this.loadSite(site) : this.tabFiles();

    const tabItems: { title: string; child: string }[] = [];
    const tabsRoot = { id: 'tabs', component: 'Tabs' as const, tabs: tabItems };
    const tabComponents: A2UIComponent[][] = [];
    for (const name of tabNames) {
      const file = this.parse(join(this.tabsDir, `${name}.yaml`));
      if (!file?.doc) continue;
      const before = this.components.length;
      const title = this.loadTab(file, name);
      tabComponents.push(this.components.splice(before));
      if (title !== undefined) tabItems.push({ title, child: `tab-${name}` });
    }

    // Order: root, header, header components, tabs, then each tab's panel and contents.
    const headerComponents = this.components;
    this.components = [
      { id: 'root', component: 'Column', children: ['header', 'tabs'] },
      { id: 'header', component: 'Row', children: this.headerIds },
      ...headerComponents,
      tabsRoot,
      ...tabComponents.flat(),
    ];

    if (this.problems.length > 0) throw new ContentError(this.problems);

    const spec: UpdateComponentsMessage = {
      version: 'v0.11',
      updateComponents: { surfaceId: 'main', components: this.components },
    };
    // Can't fail for content built from these files: a failure is a bug in this loader.
    const internal = validateSpec(spec);
    if (internal.length > 0) {
      throw new ContentError(internal.map((p) => `internal error in src/content/load.ts: ${p}`));
    }
    return { spec, about: this.about! };
  }

  // ── Files ────────────────────────────────────────────────────────────

  /** Read and parse one YAML file, recording syntax and YAML-feature problems. */
  private parse(absPath: string): SourceFile | undefined {
    const path = this.shown(absPath);
    if (!existsSync(absPath)) {
      this.problems.push(`${path}: file not found`);
      return undefined;
    }
    const text = readFileSync(absPath, 'utf8');
    const lines = new LineCounter();
    const file: SourceFile = { path, text, lines };
    const docs = parseAllDocuments(text, {
      lineCounter: lines,
      prettyErrors: false,
      uniqueKeys: true,
      version: '1.2',
      schema: 'core',
    });
    if (!Array.isArray(docs) || docs.length === 0) {
      this.problems.push(`${path}: file is empty`);
      return file;
    }
    if (docs.length > 1) {
      const at = docs[1].range[0];
      this.report(file, at, 'only one document per file (remove the "---")');
    }
    const doc = docs[0];
    const yamlMessage = (message: string) =>
      message.replace(/\s+at line \d+, column \d+[\s\S]*$/, '');
    for (const err of doc.errors) this.report(file, err.pos[0], yamlMessage(err.message));
    if (doc.errors.length > 0) return file;
    // Warnings are things YAML accepts but this format doesn't, such as tags ("!foo").
    for (const warning of doc.warnings) {
      this.report(file, warning.pos[0], yamlMessage(warning.message));
    }

    let aliases = false;
    const anchor = (node: YamlNode) => {
      if (!node.anchor) return;
      // The node's range starts at its value; the anchor is written just before it.
      const at = text.lastIndexOf(`&${node.anchor}`, node.range?.[0]);
      this.report(file, at, `anchors ("&${node.anchor}") are not allowed`);
    };
    visit(doc, {
      Alias: (_, node) => {
        aliases = true;
        this.report(file, node.range?.[0], `aliases ("*${node.source}") are not allowed`);
      },
      Collection: (_, node) => anchor(node),
      Scalar: (_, node) => {
        anchor(node);
        if (typeof node.value !== 'string' || !node.range) return;
        const source = text.slice(node.range[0], node.range[1]);
        if (misusedOmit(node.value) !== undefined) {
          this.report(
            file,
            node.range[0] + Math.max(source.search(/data-static/i), 0),
            'write data-static exactly as <span data-static="omit">…</span>, with no other <span> inside',
          );
        }
        // Check the value, so characters written as escapes in quoted text are caught too.
        const found = findInvisible(node.value);
        if (!found) return;
        // Point at the character if it is written as is; otherwise at the value's start.
        const written = findInvisible(source);
        const at = node.range[0] + (written?.index ?? 0);
        const message =
          found.code === NBSP
            ? 'non-breaking space; write &nbsp; instead'
            : `invisible character U+${found.code.toString(16).toUpperCase().padStart(4, '0')}; remove it`;
        this.report(file, at, message);
      },
    });
    // An alias stands for a value written elsewhere, so the rest of this file can't be
    // checked in place. It is checked once the alias is removed.
    if (aliases) return file;
    file.doc = doc;
    return file;
  }

  /** The .yaml files in the tabs folder, as tab names, sorted. */
  private tabFiles(): string[] {
    if (!existsSync(this.tabsDir)) return [];
    return readdirSync(this.tabsDir)
      .filter((f) => f.endsWith('.yaml') && statSync(join(this.tabsDir, f)).isFile())
      .map((f) => f.slice(0, -'.yaml'.length))
      .sort();
  }

  /** site.yaml: the header components and the tab order. Returns the tab file names. */
  private loadSite(site: SourceFile): string[] {
    const root = site.doc!.contents;
    if (!isMap(root)) {
      this.report(site, root?.range?.[0] ?? 0, 'site.yaml must have "about", "header" and "tabs"');
      return this.tabFiles();
    }
    this.checkKeys(site, root, ['about', 'header', 'tabs'], 'site.yaml');

    const about = root.get('about', true);
    if (about === undefined) this.report(site, root.range?.[0], 'site.yaml needs "about"');
    else if (!isMap(about)) this.report(site, about.range?.[0], '"about" must be a set of fields');
    else this.about = this.validate(site, about, aboutSchema, 'about');

    const header = root.get('header', true);
    if (header === undefined) this.report(site, root.range?.[0], 'site.yaml needs "header"');
    else if (!isSeq(header) || header.items.length === 0) {
      this.report(site, header.range?.[0], '"header" must be a list of one or more components');
    } else {
      header.items.forEach((item, i) => {
        const id = this.component(site, item as YamlNode, `header.${i}`, 'header');
        if (id) this.headerIds.push(id);
      });
    }

    const tabs = root.get('tabs', true);
    const names: string[] = [];
    const listed = new Set<string>();
    if (tabs === undefined) this.report(site, root.range?.[0], 'site.yaml needs "tabs"');
    else if (!isSeq(tabs) || tabs.items.length === 0) {
      this.report(site, tabs.range?.[0], '"tabs" must be a list of one or more tab file names');
    } else {
      for (const item of tabs.items) {
        const at = (item as YamlNode).range?.[0];
        const name = isScalar(item) ? item.value : undefined;
        if (typeof name === 'string') listed.add(name);
        if (typeof name !== 'string' || !ID_PATTERN.test(name)) {
          this.report(
            site,
            at,
            'a tab name is lowercase letters, digits and hyphens, e.g. "educator"',
          );
        } else if (name === 'header') {
          // The header's components get the ids header.0, header.1, ..., as a tab's would.
          this.report(site, at, 'the tab name "header" is reserved for the header');
        } else if (names.includes(name)) {
          this.report(site, at, `tab "${name}" is listed twice`);
        } else if (!existsSync(join(this.tabsDir, `${name}.yaml`))) {
          this.report(site, at, `tab "${name}" has no file ${this.tabsPath}/${name}.yaml`);
        } else names.push(name);
      }
    }

    // Every file in the tabs folder must be a listed .yaml file.
    if (existsSync(this.tabsDir)) {
      for (const entry of readdirSync(this.tabsDir).sort()) {
        const where = `${this.tabsPath}/${entry}`;
        if (statSync(join(this.tabsDir, entry)).isDirectory()) {
          this.problems.push(`${where}: folders are not allowed in ${this.tabsPath}/`);
        } else if (!entry.endsWith('.yaml')) {
          this.problems.push(`${where}: only .yaml tab files are allowed in ${this.tabsPath}/`);
        } else if (isSeq(tabs) && !listed.has(entry.slice(0, -'.yaml'.length))) {
          this.problems.push(`${where} is not listed in ${site.path} "tabs"`);
        }
      }
    }
    return names;
  }

  /** A tab file. Adds its panel and contents to this.components; returns its title. */
  private loadTab(file: SourceFile, name: string): string | undefined {
    const root = file.doc!.contents;
    if (!isMap(root)) {
      this.report(
        file,
        root?.range?.[0] ?? 0,
        'a tab file needs "title" and either "children" or "component"',
      );
      return undefined;
    }

    const titleNode = root.get('title', true) as YamlNode | undefined;
    let title: string | undefined;
    if (titleNode === undefined) this.report(file, root.range?.[0], 'a tab file needs "title"');
    else {
      const result = requiredText.safeParse(toPlain(titleNode, file.text));
      if (!result.success) {
        this.report(file, titleNode.range?.[0], `"title" ${describe(result.error.issues[0])}`);
      } else {
        title = result.data;
        const other = this.titles.get(title);
        if (other) {
          this.report(file, titleNode.range?.[0], `tab title "${title}" is already used in ${other}`);
        } else this.titles.set(title, this.where(file, titleNode.range?.[0]));
      }
    }

    const panelId = `tab-${name}`;
    const hasChildren = root.has('children');
    const hasComponent = root.has('component');
    if (hasChildren && hasComponent) {
      this.report(
        file,
        root.range?.[0],
        'a tab file has either "children" (a stack of blocks) or "component" (one component), not both',
      );
      return title;
    }
    if (hasChildren) {
      this.checkKeys(file, root, ['title', 'children'], 'a tab file');
      const panel = { id: panelId, component: 'Column' as const, children: [] as string[] };
      this.components.push(panel);
      panel.children = this.children(file, root.get('children', true) as YamlNode, name, 'Column');
      return title;
    }
    if (hasComponent) {
      const type = root.get('component');
      if (type === 'DataTable' || type === 'Column' || type === 'Section') {
        const typeNode = root.get('component', true) as YamlNode | undefined;
        this.report(
          file,
          typeNode?.range?.[0],
          `a whole tab can't be a ${type}; put it under "children"`,
        );
        return title;
      }
      if (root.has('id')) {
        const idNode = root.get('id', true) as YamlNode | undefined;
        this.report(
          file,
          idNode?.range?.[0],
          'a single-component tab has no "id" (it is the tab panel)',
        );
      }
      // Check the component's fields; "title" belongs to the tab, and "id" was reported above.
      this.component(file, root, panelId, 'tab', { forcedId: panelId, omit: ['title', 'id'] });
      return title;
    }
    this.report(
      file,
      root.range?.[0],
      'a tab file needs "children" (a stack of blocks) or "component"',
    );
    return title;
  }

  // ── Components ───────────────────────────────────────────────────────

  /** A list of child components. Returns their ids. */
  private children(
    file: SourceFile,
    node: YamlNode | undefined,
    prefix: string,
    parent: string,
  ): string[] {
    if (!isSeq(node) || node.items.length === 0) {
      this.report(file, node?.range?.[0], '"children" must be a list of one or more components');
      return [];
    }
    const ids: string[] = [];
    node.items.forEach((item, i) => {
      const id = this.component(file, item as YamlNode, `${prefix}.${i}`, parent);
      if (id) ids.push(id);
    });
    return ids;
  }

  /**
   * One component (and, for containers, its children). Appends it to this.components and
   * returns its id, or undefined if it has problems. Even then, everything that can still be
   * checked is (its children, its id, its data file), so one run reports every problem.
   */
  private component(
    file: SourceFile,
    node: YamlNode | undefined,
    generatedId: string,
    parent: string,
    { forcedId, omit = [] }: { forcedId?: string; omit?: string[] } = {},
  ): string | undefined {
    const at = node?.range?.[0];
    if (!isMap(node)) {
      this.report(file, at, 'expected a component (a set of fields starting with "component:")');
      return undefined;
    }
    const type = node.get('component');
    if (type === undefined) {
      this.report(file, at, 'a component needs "component", e.g. "component: Markdown"');
      return undefined;
    }
    const typeAt = (node.get('component', true) as YamlNode).range?.[0];
    if (type === 'Row' || type === 'Tabs') {
      this.report(
        file,
        typeAt,
        `"${type}" can't be used in content files (the ${type === 'Row' ? 'header row' : 'tab bar'} comes from site.yaml)`,
      );
      return undefined;
    }

    if (type === 'Column' || type === 'Section') {
      const values = this.validate(file, node, containerSchemas[type], type, omit);
      const childrenNode = node.get('children', true) as YamlNode | undefined;
      if (!values) {
        // The fields are wrong, but the children can still be checked.
        this.registerId(file, node);
        if (isSeq(childrenNode)) this.children(file, childrenNode, generatedId, type);
        return undefined;
      }
      const id = forcedId ?? this.id(file, node, values.id, generatedId);
      const container: { id: string; component: typeof type; children: string[] } = {
        id,
        component: type,
        children: [],
      };
      this.components.push(container);
      container.children = this.children(file, childrenNode, generatedId, type);
      return id;
    }

    if (typeof type !== 'string' || !(type in leafSchemas)) {
      this.report(file, typeAt, `unknown component "${String(type)}"`);
      return undefined;
    }
    const leafType = type as keyof typeof leafSchemas;
    const values = this.validate(file, node, leafSchemas[leafType], leafType, omit);
    if (!values) {
      this.registerId(file, node);
      if (leafType === 'DataTable') this.checkRawData(file, node);
      return undefined;
    }
    const id = forcedId ?? this.id(file, node, values.id, generatedId);

    if (leafType === 'Image') {
      const image = values as z.output<typeof leafSchemas.Image>;
      if (image.alt === undefined && image.caption === undefined) {
        this.report(file, at, 'Image needs "alt" or "caption"');
      }
      if (image.float !== undefined && parent !== 'Section') {
        this.report(file, at, 'a floated Image must be inside a Section');
      }
    }

    if (leafType === 'DataTable') {
      const table = values as z.output<typeof leafSchemas.DataTable>;
      const grouped = table.colspecs.filter((c) => c.defaultGroupOrder !== undefined).length;
      if (grouped > 1) {
        this.report(file, at, `DataTable groups by ${grouped} columns; only one is supported`);
      }
      this.checkData(file, node, table.data, table.colspecs.map((c) => c.field));
      const { data, ...rest } = table;
      this.components.push({ ...rest, id, dataUrl: `${this.base}data/${data}` });
      return id;
    }

    this.components.push({ ...(values as object), id } as A2UIComponent);
    return id;
  }

  /** Validate a component's fields with its schema; report problems at their positions. */
  private validate<T extends z.ZodType>(
    file: SourceFile,
    node: YAMLMap,
    schema: T,
    type: string,
    omit: string[] = [],
  ): z.output<T> | undefined {
    const input = toPlain(node, file.text) as Record<string, unknown>;
    for (const key of omit) delete input[key];
    const result = schema.safeParse(input);
    if (result.success) return stripUndefined(result.data);

    for (const issue of result.error.issues) {
      const path = issue.path as (string | number)[];
      if (issue.code === 'unrecognized_keys') {
        const context = path.length > 0 ? ` ${formatPath(path)}` : '';
        for (const key of issue.keys) {
          const owner = path.length ? node.getIn(path, true) : node;
          const keyNode = isMap(owner)
            ? owner.items.find((p) => isScalar(p.key) && String(p.key.value) === key)?.key
            : undefined;
          this.report(
            file,
            (keyNode as YamlNode | undefined)?.range?.[0] ?? node.range?.[0],
            `unknown field "${key}" in ${type}${context}`,
          );
        }
        continue;
      }
      const parentPath = path.slice(0, -1);
      const last = path[path.length - 1];
      const parentValue = valueAt(input, parentPath);
      if (last !== undefined && isRecord(parentValue) && !(String(last) in parentValue)) {
        const owner = parentPath.length ? (node.getIn(parentPath, true) as YamlNode) : node;
        const where = parentPath.length ? ` ${formatPath(parentPath)}` : '';
        const article = /^[aeiou]/i.test(String(last)) ? 'an' : 'a';
        this.report(file, owner?.range?.[0], `${type}${where} needs ${article} "${String(last)}"`);
        continue;
      }
      const valueNode = path.length ? (node.getIn(path, true) as YamlNode | undefined) : node;
      const field = path.length ? ` "${formatPath(path)}"` : '';
      this.report(
        file,
        valueNode?.range?.[0] ?? node.range?.[0],
        `${type}${field} ${describe(issue)}`,
      );
    }
    return undefined;
  }

  /** The component's id: its own (checked for reserved names and uniqueness) or generated. */
  private id(file: SourceFile, node: YAMLMap, own: string | undefined, generated: string): string {
    if (own === undefined) return generated;
    const at = (node.get('id', true) as YamlNode | undefined)?.range?.[0];
    if (isReservedId(own)) {
      this.report(
        file,
        at,
        `id "${own}" is reserved (root, header, tabs, app, static-content and tab-... are used by the build)`,
      );
      return own;
    }
    const other = this.ids.get(own);
    if (other) this.report(file, at, `id "${own}" is already used in ${other}`);
    else this.ids.set(own, this.where(file, at));
    return own;
  }

  /** For a component with other problems: still check its id, if it is well formed. */
  private registerId(file: SourceFile, node: YAMLMap) {
    const own = node.get('id');
    if (typeof own === 'string' && ID_PATTERN.test(own)) this.id(file, node, own, own);
  }

  /** For a DataTable with other problems: still check its data file and the columns it can. */
  private checkRawData(file: SourceFile, node: YAMLMap) {
    const data = node.get('data');
    if (typeof data !== 'string' || !DATA_FILE_PATTERN.test(data)) return;
    const colspecs = node.get('colspecs', true);
    const fields = isSeq(colspecs)
      ? colspecs.items.map((c) => (isMap(c) ? c.get('field') : undefined))
      : [];
    this.checkData(file, node, data, fields);
  }

  /**
   * A table's data file exists, is a list of rows, and has every column the table shows.
   * `fields[i]` is the field of colspecs[i]; non-text entries are skipped.
   */
  private checkData(file: SourceFile, node: YAMLMap, data: string, fields: unknown[]) {
    const dataAt = (node.get('data', true) as YamlNode | undefined)?.range?.[0];
    const dataPath = join(this.dataDir, data);
    if (!existsSync(dataPath)) {
      this.report(file, dataAt, `data file "${data}" is not in ${this.shown(this.dataDir)}/`);
      return;
    }
    let rows: unknown;
    try {
      rows = JSON.parse(readFileSync(dataPath, 'utf8'));
    } catch (err) {
      this.report(file, dataAt, `data file "${data}" is not valid JSON: ${(err as Error).message}`);
      return;
    }
    if (!Array.isArray(rows) || rows.length === 0 || !rows.every(isRecord)) {
      this.report(file, dataAt, `data file "${data}" must be a non-empty list of rows (objects)`);
      return;
    }
    const keys = new Set(rows.flatMap((r) => Object.keys(r)));
    const colspecs = node.get('colspecs', true);
    fields.forEach((field, i) => {
      if (typeof field !== 'string' || keys.has(field)) return;
      const colNode = isSeq(colspecs) ? (colspecs.items[i] as YamlNode) : undefined;
      const fieldNode = isMap(colNode)
        ? (colNode.get('field', true) as YamlNode | undefined)
        : undefined;
      this.report(file, fieldNode?.range?.[0] ?? dataAt, `column "${field}" is not in ${data}`);
    });
  }

  /** Report fields of a map other than `allowed`. */
  private checkKeys(file: SourceFile, map: YAMLMap, allowed: string[], what: string) {
    for (const pair of map.items) {
      const key = isScalar(pair.key) ? pair.key.value : undefined;
      if (typeof key !== 'string' || !allowed.includes(key)) {
        this.report(
          file,
          (pair.key as YamlNode | null)?.range?.[0],
          `unknown field "${String(key)}" in ${what}`,
        );
      }
    }
  }

  // ── Reporting ────────────────────────────────────────────────────────

  /** A path as shown in messages. */
  private shown(path: string): string {
    return relative(this.root, path) || path;
  }

  private where(file: SourceFile, offset: number | undefined): string {
    if (offset === undefined) return file.path;
    const { line, col } = file.lines.linePos(offset);
    return `${file.path}:${line}:${col}`;
  }

  private report(file: SourceFile, offset: number | undefined, message: string) {
    this.problems.push(`${this.where(file, offset)}: ${message}`);
  }
}

/**
 * A YAML node as plain data, for the schema. A number written in a way that its value
 * doesn't keep (3.10, 007, 0x10, 1e3, .inf, or digits past what a number holds exactly)
 * is passed on as the text written, so a text field keeps it exactly and a number field
 * rejects it. Plain numbers such as 2 or 2020 stay numbers.
 */
function toPlain(node: unknown, text: string): unknown {
  if (isMap(node)) {
    const out: Record<string, unknown> = {};
    for (const pair of node.items) {
      const key = isScalar(pair.key) ? String(pair.key.value) : String(pair.key);
      out[key] = toPlain(pair.value, text);
    }
    return out;
  }
  if (isSeq(node)) return node.items.map((item) => toPlain(item, text));
  if (isScalar(node)) {
    if (typeof node.value === 'number' && node.range) {
      const written = text.slice(node.range[0], node.range[1]);
      if (written !== String(node.value)) return written;
    }
    return node.value;
  }
  return node ?? null;
}

/** The value at `path` inside plain data. */
function valueAt(value: unknown, path: (string | number)[]): unknown {
  return path.reduce<unknown>(
    (v, key) => (isRecord(v) || Array.isArray(v) ? (v as Record<string, unknown>)[key] : undefined),
    value,
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** "colspecs[0].field" for a Zod path. */
function formatPath(path: (string | number)[]): string {
  return path.map((p, i) => (typeof p === 'number' ? `[${p}]` : i === 0 ? p : `.${p}`)).join('');
}

const TYPE_NAMES: Record<string, string> = {
  boolean: 'true or false',
  number: 'a number',
  string: 'text',
  array: 'a list',
  object: 'a set of fields',
};

/** A plain-language version of a Zod issue. */
function describe(issue: z.core.$ZodIssue): string {
  switch (issue.code) {
    case 'invalid_type':
      return `must be ${TYPE_NAMES[issue.expected] ?? issue.expected}`;
    case 'invalid_value':
      return `must be one of: ${issue.values.map(String).join(', ')}`;
    case 'too_small':
      return issue.origin === 'array' ? 'must not be empty' : issue.message;
    case 'invalid_union':
      return issue.message.startsWith('Invalid input') ? 'must be text' : issue.message;
    default:
      return issue.message;
  }
}

/** Drop fields whose value is undefined, so optional fields are absent rather than undefined. */
function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) return value.map(stripUndefined) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => [k, stripUndefined(v)]),
    ) as T;
  }
  return value;
}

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
import { ID_PATTERN, containerSchemas, leafSchemas } from './schema.js';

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

// Invisible characters nobody can see in a file. Non-breaking spaces have an HTML spelling.
const NBSP = 0xa0;
const INVISIBLE = new Set([NBSP, 0x200b, 0x200c, 0x200d, 0x2060, 0x202f, 0xfeff]);

/**
 * Load `contentDir` (site.yaml and tabs/*.yaml), checking table columns against the JSON
 * files in `dataDir`. Returns the flat A2UI spec, or throws a ContentError listing every
 * problem in every file.
 */
export function loadContent(
  contentDir: string,
  dataDir: string,
  { base = '/info/', root = process.cwd() }: LoadOptions = {},
): UpdateComponentsMessage {
  return new Loader(contentDir, dataDir, base, root).load();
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

  constructor(
    private contentDir: string,
    private dataDir: string,
    private base: string,
    private root: string,
  ) {}

  load(): UpdateComponentsMessage {
    const site = this.parse(join(this.contentDir, 'site.yaml'));
    const tabNames = site?.doc ? this.loadSite(site) : [];

    const tabItems: { title: string; child: string }[] = [];
    const tabsRoot = { id: 'tabs', component: 'Tabs' as const, tabs: tabItems };
    const tabComponents: A2UIComponent[][] = [];
    for (const name of tabNames) {
      const file = this.parse(join(this.contentDir, 'tabs', `${name}.yaml`));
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
    return spec;
  }

  // ── Files ────────────────────────────────────────────────────────────

  /** Read and parse one YAML file, recording syntax and YAML-feature problems. */
  private parse(absPath: string): SourceFile | undefined {
    const path = relative(this.root, absPath) || absPath;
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
    for (const err of doc.errors) {
      this.report(file, err.pos[0], err.message.replace(/\s+at line \d+, column \d+[\s\S]*$/, ''));
    }
    if (doc.errors.length > 0) return file;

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
        const chars = [...text.slice(node.range[0], node.range[1])];
        const index = chars.findIndex((ch) => INVISIBLE.has(ch.codePointAt(0)!));
        if (index === -1) return;
        const code = chars[index].codePointAt(0)!;
        const offset = chars.slice(0, index).join('').length;
        const message =
          code === NBSP
            ? 'non-breaking space; write &nbsp; instead'
            : `invisible character U+${code.toString(16).toUpperCase().padStart(4, '0')}; remove it`;
        this.report(file, node.range[0] + offset, message);
      },
    });
    // An alias's value can't be checked in place, so the rest of this file isn't checked.
    if (aliases) return file;
    file.doc = doc;
    return file;
  }

  /** site.yaml: the header components and the tab order. Returns the tab file names. */
  private loadSite(site: SourceFile): string[] {
    const root = site.doc!.contents;
    if (!isMap(root)) {
      this.report(site, root?.range?.[0], 'site.yaml must have "header" and "tabs"');
      return [];
    }
    this.checkKeys(site, root, ['header', 'tabs'], 'site.yaml');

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

    const tabsDir = join(this.contentDir, 'tabs');
    const tabsPath = relative(this.root, tabsDir) || tabsDir;
    const tabs = root.get('tabs', true);
    const names: string[] = [];
    if (tabs === undefined) this.report(site, root.range?.[0], 'site.yaml needs "tabs"');
    else if (!isSeq(tabs) || tabs.items.length === 0) {
      this.report(site, tabs.range?.[0], '"tabs" must be a list of one or more tab file names');
    } else {
      for (const item of tabs.items) {
        const at = (item as YamlNode).range?.[0];
        const name = isScalar(item) ? item.value : undefined;
        if (typeof name !== 'string' || !ID_PATTERN.test(name)) {
          this.report(
            site,
            at,
            'a tab name is lowercase letters, digits and hyphens, e.g. "educator"',
          );
        } else if (names.includes(name)) {
          this.report(site, at, `tab "${name}" is listed twice`);
        } else if (!existsSync(join(tabsDir, `${name}.yaml`))) {
          this.report(site, at, `tab "${name}" has no file ${tabsPath}/${name}.yaml`);
        } else names.push(name);
      }
    }

    // Every file in content/tabs/ must be a listed .yaml file.
    const sitePath = site.path;
    if (existsSync(tabsDir)) {
      for (const entry of readdirSync(tabsDir).sort()) {
        const full = join(tabsDir, entry);
        if (statSync(full).isDirectory()) {
          this.problems.push(`${tabsPath}/${entry}: folders are not allowed in ${tabsPath}/`);
        } else if (!entry.endsWith('.yaml')) {
          this.problems.push(
            `${tabsPath}/${entry}: only .yaml tab files are allowed in ${tabsPath}/`,
          );
        } else if (!names.includes(entry.slice(0, -5)) && isSeq(tabs)) {
          const listed = tabs.items.some((t) => isScalar(t) && t.value === entry.slice(0, -5));
          if (!listed)
            this.problems.push(`${tabsPath}/${entry} is not listed in ${sitePath} "tabs"`);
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
        root?.range?.[0],
        'a tab file needs "title" and either "children" or "component"',
      );
      return undefined;
    }

    const titleNode = root.get('title', true);
    let title: string | undefined;
    if (titleNode === undefined) this.report(file, root.range?.[0], 'a tab file needs "title"');
    else if (
      !isScalar(titleNode) ||
      typeof titleNode.value === 'object' ||
      titleNode.value === ''
    ) {
      this.report(file, titleNode.range?.[0], '"title" must be text');
    } else {
      title = String(titleNode.value).trim();
      const where = this.where(file, titleNode.range?.[0]);
      const other = this.titles.get(title);
      if (other)
        this.report(file, titleNode.range?.[0], `tab title "${title}" is already used in ${other}`);
      else this.titles.set(title, where);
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
      // Validate the component without the tab's own fields.
      const copy = root.clone() as YAMLMap;
      copy.delete('title');
      copy.delete('id');
      this.component(file, copy, panelId, 'tab', panelId);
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
   * returns its id, or undefined if it has problems.
   */
  private component(
    file: SourceFile,
    node: YamlNode | undefined,
    generatedId: string,
    parent: string,
    forcedId?: string,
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
      const values = this.validate(file, node, containerSchemas[type], type);
      if (!values) return undefined;
      const id = forcedId ?? this.id(file, node, values.id, generatedId);
      const index = this.components.length;
      this.components.push({ id, component: type, children: [] });
      const childIds = this.children(
        file,
        node.get('children', true) as YamlNode,
        generatedId,
        type,
      );
      (this.components[index] as { children: string[] }).children = childIds;
      return id;
    }

    if (typeof type !== 'string' || !(type in leafSchemas)) {
      this.report(file, typeAt, `unknown component "${String(type)}"`);
      return undefined;
    }
    const leafType = type as keyof typeof leafSchemas;
    const values = this.validate(file, node, leafSchemas[leafType], leafType);
    if (!values) return undefined;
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
      this.checkData(file, node, table);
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
  ): z.output<T> | undefined {
    const input = node.toJSON();
    const result = schema.safeParse(input);
    if (result.success) return stripUndefined(result.data);

    for (const issue of result.error.issues) {
      const path = issue.path as (string | number)[];
      if (issue.code === 'unrecognized_keys') {
        const context = path.length > 0 ? ` ${formatPath(path)}` : '';
        for (const key of issue.keys) {
          const owner = path.length ? node.getIn(path, true) : node;
          const keyNode = isMap(owner)
            ? owner.items.find((p) => isScalar(p.key) && p.key.value === key)?.key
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

  /** The component's id: its own (checked for format, reserved names and uniqueness) or generated. */
  private id(file: SourceFile, node: YAMLMap, own: string | undefined, generated: string): string {
    if (own === undefined) return generated;
    const at = (node.get('id', true) as YamlNode | undefined)?.range?.[0];
    if (own === 'root' || own === 'header' || own === 'tabs' || own.startsWith('tab-')) {
      this.report(
        file,
        at,
        `id "${own}" is reserved (root, header, tabs and tab-... are used by the build)`,
      );
    }
    const other = this.ids.get(own);
    if (other) this.report(file, at, `id "${own}" is already used in ${other}`);
    else this.ids.set(own, this.where(file, at));
    return own;
  }

  /** A table's data file exists, is a list of rows, and has every column the table shows. */
  private checkData(
    file: SourceFile,
    node: YAMLMap,
    table: z.output<typeof leafSchemas.DataTable>,
  ) {
    const dataAt = (node.get('data', true) as YamlNode | undefined)?.range?.[0];
    const dataPath = join(this.dataDir, table.data);
    const shownDir = (relative(this.root, this.dataDir) || this.dataDir) + '/';
    if (!existsSync(dataPath)) {
      this.report(file, dataAt, `data file "${table.data}" is not in ${shownDir}`);
      return;
    }
    let rows: unknown;
    try {
      rows = JSON.parse(readFileSync(dataPath, 'utf8'));
    } catch (err) {
      this.report(
        file,
        dataAt,
        `data file "${table.data}" is not valid JSON: ${(err as Error).message}`,
      );
      return;
    }
    if (
      !Array.isArray(rows) ||
      rows.length === 0 ||
      rows.some((r) => !r || typeof r !== 'object' || Array.isArray(r))
    ) {
      this.report(
        file,
        dataAt,
        `data file "${table.data}" must be a non-empty list of rows (objects)`,
      );
      return;
    }
    const keys = new Set(rows.flatMap((r) => Object.keys(r as object)));
    const colspecs = node.get('colspecs', true);
    table.colspecs.forEach((col, i) => {
      if (keys.has(col.field)) return;
      const colNode = isSeq(colspecs) ? (colspecs.items[i] as YamlNode) : undefined;
      const fieldNode = isMap(colNode)
        ? (colNode.get('field', true) as YamlNode | undefined)
        : undefined;
      this.report(
        file,
        fieldNode?.range?.[0] ?? dataAt,
        `column "${col.field}" is not in ${table.data}`,
      );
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

  private where(file: SourceFile, offset: number | undefined): string {
    if (offset === undefined) return file.path;
    const { line, col } = file.lines.linePos(offset);
    return `${file.path}:${line}:${col}`;
  }

  private report(file: SourceFile, offset: number | undefined, message: string) {
    this.problems.push(`${this.where(file, offset)}: ${message}`);
  }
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

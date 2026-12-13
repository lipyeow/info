// Read expected values from the content (content/*.yaml) and the data files (public/data),
// so tests check that the page shows what the spec says, without copying content into tests.
// The deliberate exceptions are in tests/e2e/content-contract.spec.ts.
import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { loadSiteContent } from '../src/content/site.js';
import { childIdsOf } from '../src/a2ui/validate.js';
import type {
  A2UIComponent,
  DataTableComponent,
  HeadingComponent,
  ImageComponent,
  MarkdownComponent,
  TabsComponent,
} from '../src/a2ui/types.js';

// Playwright doesn't run Vite plugins, so load the content as the plugin does.
export const appSpec = loadSiteContent();
export const components = appSpec.updateComponents.components;
const byId = new Map(components.map((c) => [c.id, c]));

export function component<T extends A2UIComponent = A2UIComponent>(id: string): T {
  const c = byId.get(id);
  if (!c) throw new Error(`No component "${id}" in the spec`);
  return c as T;
}

/** Every component in the subtree below (and including) `id`, in page order. */
export function subtree(id: string): A2UIComponent[] {
  const c = component(id);
  return [c, ...childIdsOf(c).flatMap(subtree)];
}

/** Components of one type below `id`. */
export function ofType<K extends A2UIComponent['component']>(
  id: string,
  type: K,
): Extract<A2UIComponent, { component: K }>[] {
  return subtree(id).filter((c) => c.component === type) as Extract<
    A2UIComponent,
    { component: K }
  >[];
}

export const tabsComponent = components.find((c) => c.component === 'Tabs') as TabsComponent;

/** The tabs, in order: title and the id of the panel component. */
export const tabs = tabsComponent.tabs.map((t) => ({ title: t.title, panelId: t.child }));

/** The title of the tab that contains component `id`. */
export function tabOf(id: string): string {
  const tab = tabs.find((t) => subtree(t.panelId).some((c) => c.id === id));
  if (!tab) throw new Error(`Component "${id}" is not inside any tab`);
  return tab.title;
}

export const dataTables = components.filter(
  (c): c is DataTableComponent => c.component === 'DataTable',
);
export const headings = components.filter((c): c is HeadingComponent => c.component === 'Heading');
export const markdowns = components.filter(
  (c): c is MarkdownComponent => c.component === 'Markdown',
);
export const images = components.filter((c): c is ImageComponent => c.component === 'Image');

const DATA_DIR = join(import.meta.dirname, '../public/data');

/** The rows of a table's data file, read from public/data. */
export function rowsOf(t: DataTableComponent): Record<string, unknown>[] {
  return JSON.parse(readFileSync(join(DATA_DIR, basename(t.dataUrl)), 'utf8'));
}

/**
 * Column titles in the order the table shows them. Grouped columns move to the
 * front (TanStack's default), in group order.
 */
export function displayedColumns(t: DataTableComponent) {
  const grouped = t.options.grouping
    ? t.colspecs
        .filter((c) => c.defaultGroupOrder !== undefined)
        .sort((a, b) => a.defaultGroupOrder! - b.defaultGroupOrder!)
    : [];
  return [...grouped, ...t.colspecs.filter((c) => !grouped.includes(c))];
}

/** Rows that the table's search box should keep for `term` (case-insensitive substring). */
export function searchMatches(t: DataTableComponent, term: string): number {
  const needle = term.toLowerCase();
  return rowsOf(t).filter((r) =>
    t.colspecs.some((c) =>
      String(r[c.field] ?? '')
        .toLowerCase()
        .includes(needle),
    ),
  ).length;
}

/**
 * A search term that matches some rows but not all: the word (5+ letters) in the
 * table's shown columns that matches the most rows short of all of them, so the test
 * exercises real filtering. Returns undefined if no word qualifies.
 */
export function searchTermFor(t: DataTableComponent): string | undefined {
  const total = rowsOf(t).length;
  const words = new Set(
    rowsOf(t).flatMap((r) =>
      t.colspecs.flatMap((c) => String(r[c.field] ?? '').match(/[A-Za-z]{5,}/g) ?? []),
    ),
  );
  return [...words]
    .map((w) => ({ w, n: searchMatches(t, w) }))
    .filter(({ n }) => n > 0 && n < total)
    .sort((a, b) => b.n - a.n || a.w.localeCompare(b.w))[0]?.w;
}

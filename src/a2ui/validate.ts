import type { A2UIComponent, UpdateComponentsMessage } from './types.js';

/**
 * Checks the spec for mistakes the TypeScript compiler can't catch.
 * Returns a list of human-readable problems; an empty list means the spec is valid.
 *
 * - every id is unique
 * - a component with id 'root' exists
 * - every id in `children` and `tabs[].child` refers to an existing component
 * - every component is reachable from 'root' (otherwise it is never shown)
 * - no component is reachable through more than one parent, and there are no cycles
 * - a floated Image sits in a Section (flex layouts like Column and Row ignore floats)
 * - a DataTable groups by at most one column (nested groups aren't supported)
 *
 * Data-file checks (DataTable columns vs. JSON keys) need file access, so they
 * live in `checkTableFields` below and take the rows as input.
 */
export function validateSpec(spec: UpdateComponentsMessage): string[] {
  const problems: string[] = [];
  const components = spec.updateComponents.components;
  const byId = new Map<string, A2UIComponent>();

  for (const comp of components) {
    if (byId.has(comp.id)) {
      problems.push(`Duplicate id "${comp.id}"`);
    }
    byId.set(comp.id, comp);
  }

  if (!byId.has('root')) {
    problems.push('No component with id "root"');
    return problems;
  }

  // Walk the tree from root, checking references, reachability and cycles.
  const parentOf = new Map<string, string>();
  const visit = (id: string, path: string[]) => {
    const comp = byId.get(id)!;
    for (const childId of childIdsOf(comp)) {
      if (!byId.has(childId)) {
        problems.push(`"${comp.id}" refers to missing component "${childId}"`);
        continue;
      }
      if (path.includes(childId)) {
        problems.push(`Cycle: ${[...path, childId].join(' → ')}`);
        continue;
      }
      const existingParent = parentOf.get(childId);
      if (existingParent !== undefined) {
        problems.push(
          `"${childId}" has more than one parent ("${existingParent}" and "${comp.id}")`,
        );
        continue;
      }
      parentOf.set(childId, comp.id);
      visit(childId, [...path, childId]);
    }
  };
  visit('root', ['root']);

  for (const comp of components) {
    if (comp.id !== 'root' && !parentOf.has(comp.id)) {
      problems.push(`"${comp.id}" is not reachable from "root", so it is never shown`);
    }
    if (comp.component === 'Image' && comp.float) {
      const parent = byId.get(parentOf.get(comp.id) ?? '');
      if (parent && parent.component !== 'Section') {
        problems.push(
          `Floated image "${comp.id}" is in a ${parent.component}; put it in a Section, or floats won't work`,
        );
      }
    }
    if (comp.component === 'DataTable') {
      const groupCols = comp.colspecs.filter((c) => c.defaultGroupOrder !== undefined);
      if (groupCols.length > 1) {
        problems.push(
          `"${comp.id}" groups by ${groupCols.length} columns; only one grouping column is supported`,
        );
      }
    }
  }

  return problems;
}

/** The ids a component refers to as children. */
export function childIdsOf(comp: A2UIComponent): string[] {
  switch (comp.component) {
    case 'Column':
    case 'Row':
    case 'Section':
      return comp.children;
    case 'Tabs':
      return comp.tabs.map((t) => t.child);
    default:
      return [];
  }
}

/**
 * Checks that every column of a DataTable names a key that appears in at
 * least one row of its data. Returns problems in the same form as validateSpec.
 */
export function checkTableFields(
  tableId: string,
  fields: string[],
  rows: Record<string, unknown>[],
): string[] {
  if (!Array.isArray(rows) || rows.length === 0) {
    return [`"${tableId}": data has no rows`];
  }
  const keys = new Set(rows.flatMap((r) => Object.keys(r)));
  return fields
    .filter((f) => !keys.has(f))
    .map((f) => `"${tableId}": column field "${f}" is not a key in any data row`);
}

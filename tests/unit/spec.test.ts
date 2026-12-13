// Checks the real site spec (src/app-spec.ts) and data files (public/data/*.json).
// These catch the mistakes TypeScript can't: broken ids, unreachable components,
// and table columns that don't match their data.
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { appSpec } from '../../src/app-spec.js';
import { checkTableFields, validateSpec } from '../../src/a2ui/validate.js';
import { components, dataTables as tables, rowsOf } from '../spec-helpers.js';

const DATA_DIR = join(import.meta.dirname, '../../public/data');

describe('app spec', () => {
  it('has no structural problems', () => {
    expect(validateSpec(appSpec)).toEqual([]);
  });

  it('gives every image alt text or a caption', () => {
    const missing = components
      .filter((c) => c.component === 'Image')
      .filter((c) => 'src' in c && !c.alt && !c.caption)
      .map((c) => c.id);
    expect(missing).toEqual([]);
  });
});

describe('data tables', () => {
  it.each(tables.map((t) => [t.id, t] as const))('%s points at a file in public/data', (_, t) => {
    expect(t.dataUrl).toMatch(/\/info\/data\/[\w-]+\.json$/);
    const files = readdirSync(DATA_DIR);
    expect(files).toContain(basename(t.dataUrl));
  });

  it.each(tables.map((t) => [t.id, t] as const))('%s columns match its data keys', (_, t) => {
    const fields = t.colspecs.map((c) => c.field);
    expect(checkTableFields(t.id, fields, rowsOf(t))).toEqual([]);
  });
});

describe('data files', () => {
  const files = readdirSync(DATA_DIR).filter((f) => f.endsWith('.json'));

  // Values must be plain strings, numbers or booleans (null means "empty").
  it.each(files)('%s is a non-empty array of flat objects', (file) => {
    const rows = JSON.parse(readFileSync(join(DATA_DIR, file), 'utf8'));
    expect(Array.isArray(rows)).toBe(true);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(typeof row).toBe('object');
      for (const value of Object.values(row)) {
        if (value !== null) expect(['string', 'number', 'boolean']).toContain(typeof value);
      }
    }
  });
});

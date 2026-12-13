// Tests for the spec checker itself, using small hand-made specs.
import { describe, expect, it } from 'vitest';
import { checkTableFields, validateSpec } from '../../src/a2ui/validate.js';
import type { A2UIComponent, UpdateComponentsMessage } from '../../src/a2ui/types.js';

function spec(...components: A2UIComponent[]): UpdateComponentsMessage {
  return { version: 'v0.11', updateComponents: { surfaceId: 'test', components } };
}
const md = (id: string): A2UIComponent => ({ id, component: 'Markdown', content: id });

describe('validateSpec', () => {
  it('accepts a valid tree', () => {
    const s = spec(
      { id: 'root', component: 'Column', children: ['a', 'tabs'] },
      md('a'),
      { id: 'tabs', component: 'Tabs', tabs: [{ title: 'T', child: 'b' }] },
      md('b')
    );
    expect(validateSpec(s)).toEqual([]);
  });

  it('reports a missing root', () => {
    expect(validateSpec(spec(md('a')))).toEqual(['No component with id "root"']);
  });

  it('reports duplicate ids', () => {
    const s = spec({ id: 'root', component: 'Column', children: ['a'] }, md('a'), md('a'));
    expect(validateSpec(s)).toContain('Duplicate id "a"');
  });

  it('reports a missing child, including tab panels', () => {
    const s = spec(
      { id: 'root', component: 'Column', children: ['nope', 'tabs'] },
      { id: 'tabs', component: 'Tabs', tabs: [{ title: 'T', child: 'gone' }] }
    );
    expect(validateSpec(s)).toEqual([
      '"root" refers to missing component "nope"',
      '"tabs" refers to missing component "gone"',
    ]);
  });

  it('reports unreachable components', () => {
    const s = spec({ id: 'root', component: 'Column', children: [] }, md('orphan'));
    expect(validateSpec(s)).toEqual([
      '"orphan" is not reachable from "root", so it is never shown',
    ]);
  });

  it('reports a component with two parents', () => {
    const s = spec(
      { id: 'root', component: 'Column', children: ['x', 'y'] },
      { id: 'x', component: 'Section', children: ['shared'] },
      { id: 'y', component: 'Section', children: ['shared'] },
      md('shared')
    );
    expect(validateSpec(s)).toEqual(['"shared" has more than one parent ("x" and "y")']);
  });

  it('reports cycles', () => {
    const s = spec(
      { id: 'root', component: 'Column', children: ['loop'] },
      { id: 'loop', component: 'Section', children: ['root'] }
    );
    expect(validateSpec(s)).toEqual(['Cycle: root → loop → root']);
  });
});

describe('checkTableFields', () => {
  it('accepts fields present in at least one row', () => {
    expect(checkTableFields('t', ['a', 'b'], [{ a: 1 }, { b: 2 }])).toEqual([]);
  });

  it('reports unknown fields', () => {
    expect(checkTableFields('t', ['a', 'z'], [{ a: 1 }])).toEqual([
      '"t": column field "z" is not a key in any data row',
    ]);
  });

  it('reports empty data', () => {
    expect(checkTableFields('t', ['a'], [])).toEqual(['"t": data has no rows']);
  });
});

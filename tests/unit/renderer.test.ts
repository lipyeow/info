// Renders small specs into a simulated DOM (happy-dom) and checks the HTML output.
import { describe, expect, it } from 'vitest';
import { render } from 'lit';
import { A2UIRenderer } from '../../src/a2ui/renderer.js';
import '../../src/a2ui/tabs-host.js';
import type { A2UIComponent } from '../../src/a2ui/types.js';
import { toStyleString } from '../../src/components/data-table.js';

async function renderSpec(...components: A2UIComponent[]): Promise<HTMLElement> {
  const renderer = new A2UIRenderer({
    version: 'v0.11',
    updateComponents: { surfaceId: 'test', components },
  });
  const container = document.createElement('div');
  document.body.replaceChildren(container);
  render(renderer.render(), container);
  // Let custom elements (e.g. <a2ui-tabs-host>) finish rendering.
  await Promise.all(
    [...container.querySelectorAll('*')]
      .map((el) => (el as Partial<{ updateComplete: Promise<unknown> }>).updateComplete)
      .filter(Boolean),
  );
  return container;
}

const root = (...children: string[]): A2UIComponent => ({
  id: 'root',
  component: 'Column',
  children,
});

describe('A2UIRenderer', () => {
  it('shows an error when there is no root', async () => {
    const el = await renderSpec({ id: 'x', component: 'Markdown', content: 'hi' });
    expect(el.textContent).toContain('Error: no root component found');
  });

  it('shows an inline error for a missing child id', async () => {
    const el = await renderSpec(root('missing'));
    expect(el.textContent).toContain('Error: component "missing" not found');
  });

  it('shows an inline error for an unknown component type', async () => {
    const bogus = { id: 'b', component: 'Bogus' } as unknown as A2UIComponent;
    const el = await renderSpec(root('b'), bogus);
    expect(el.textContent).toContain('Unknown component: Bogus');
  });

  it('renders Markdown to HTML', async () => {
    const el = await renderSpec(root('m'), {
      id: 'm',
      component: 'Markdown',
      content: 'Some **bold** and a [link](https://example.com).',
    });
    const md = el.querySelector('.a2ui-markdown')!;
    expect(md.querySelector('strong')?.textContent).toBe('bold');
    expect(md.querySelector('a')?.getAttribute('href')).toBe('https://example.com');
  });

  it('renders a Heading at the requested level', async () => {
    const el = await renderSpec(root('h'), {
      id: 'h',
      component: 'Heading',
      level: 3,
      text: 'Title',
    });
    expect(el.querySelector('h3')?.textContent).toBe('Title');
  });

  it('renders Row, Column and Section with their classes', async () => {
    const el = await renderSpec(
      root('r', 's'),
      { id: 'r', component: 'Row', children: [] },
      { id: 's', component: 'Section', children: [] },
    );
    expect(el.querySelector('.a2ui-column > .header-row')).not.toBeNull();
    expect(el.querySelector('.a2ui-column > .a2ui-section')).not.toBeNull();
  });

  it('renders an Image with its styles, alt text and caption', async () => {
    const el = await renderSpec(root('i'), {
      id: 'i',
      component: 'Image',
      src: '/img/x.jpg',
      alt: 'A photo',
      float: 'left',
      width: '200px',
      height: '100px',
      caption: '<i>Caption</i>',
    });
    const fig = el.querySelector('figure.a2ui-image') as HTMLElement;
    const img = fig.querySelector('img') as HTMLImageElement;
    expect(fig.getAttribute('style')).toBe('float:left;width:200px');
    expect(img.getAttribute('style')).toBe('width:200px;height:100px');
    expect(img.getAttribute('alt')).toBe('A photo');
    expect(fig.querySelector('figcaption i')?.textContent).toBe('Caption');
  });

  it('renders Tabs with the first tab active and switches on click', async () => {
    const el = await renderSpec(
      root('tabs'),
      {
        id: 'tabs',
        component: 'Tabs',
        tabs: [
          { title: 'One', child: 'p1' },
          { title: 'Two', child: 'p2' },
        ],
      },
      { id: 'p1', component: 'Markdown', content: 'first' },
      { id: 'p2', component: 'Markdown', content: 'second' },
    );
    const host = el.querySelector('a2ui-tabs-host')!;
    const buttons = [...host.querySelectorAll('.tab-bar button')] as HTMLButtonElement[];
    expect(buttons.map((b) => b.textContent!.trim())).toEqual(['One', 'Two']);
    expect(host.querySelector('.tab-panel.active')!.textContent).toContain('first');

    buttons[1].click();
    await (host as unknown as { updateComplete: Promise<unknown> }).updateComplete;
    expect(host.querySelector('.tab-panel.active')!.textContent).toContain('second');
    expect(buttons[1].classList.contains('active')).toBe(true);
  });
});

describe('toStyleString', () => {
  it('converts camelCase keys to CSS names', () => {
    expect(toStyleString({ minWidth: '350px', backgroundColor: 'red' })).toBe(
      'min-width:350px;background-color:red',
    );
  });

  it('keeps CSS names as they are', () => {
    expect(toStyleString({ 'max-width': '1px' })).toBe('max-width:1px');
  });

  it('returns an empty string for no styles', () => {
    expect(toStyleString(undefined)).toBe('');
  });
});

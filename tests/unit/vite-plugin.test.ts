// @vitest-environment node
// The site-content Vite plugin (src/content/vite-plugin.ts) in a real dev server, on a small
// content folder: it fills index.html, serves llms.txt, and with a content mistake still lets
// every other request through, so the error reaches the overlay.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createServer, type ViteDevServer } from 'vite';
import { siteContent } from '../../src/content/vite-plugin.js';

const INDEX = `<!doctype html>
<html><head><title>T</title><!-- site-head --></head>
<body><div id="app"></div><!-- static-content --></body></html>
`;

const site = (name: string) => `about:
  name: "${name}"
  description: A sample site.
  url: https://example.com/info/
header:
  - component: Markdown
    content: Hello
tabs:
  - chat
`;

const CHAT = 'title: Chat UI\ncomponent: Chat\n';

/** A dev server on a temporary folder with index.html and the given site name. */
async function devServer(
  name: string,
): Promise<{ server: ViteDevServer; url: string; root: string }> {
  const root = mkdtempSync(join(tmpdir(), 'plugin-'));
  const files = {
    'index.html': INDEX,
    'content/site.yaml': site(name),
    'content/tabs/chat.yaml': CHAT,
    'public/data/.keep': '',
  };
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  const server = await createServer({
    configFile: false,
    root,
    base: '/info/',
    logLevel: 'silent',
    server: { port: 0, host: '127.0.0.1' },
    plugins: [
      siteContent({ contentDir: join(root, 'content'), dataDir: join(root, 'public/data') }),
    ],
  });
  await server.listen();
  const address = server.httpServer!.address() as { port: number };
  return { server, root, url: `http://127.0.0.1:${address.port}/info/` };
}

describe('with valid content', () => {
  let dev: Awaited<ReturnType<typeof devServer>>;
  beforeAll(async () => {
    dev = await devServer('Sample Name');
  });
  afterAll(async () => {
    await dev.server.close();
    rmSync(dev.root, { recursive: true, force: true });
  });

  it('fills index.html with the <head> tags and the static copy', async () => {
    const html = await (await fetch(dev.url)).text();
    expect(html).toContain('<meta name="description" content="A sample site." />');
    expect(html).toContain('<div id="static-content">');
    expect(html).not.toContain('<!-- static-content -->');
  });

  it.each(['llms.txt', 'llms-full.txt', 'llms.txt?v=2'])('serves %s as text', async (file) => {
    const response = await fetch(dev.url + file);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/plain; charset=utf-8');
    expect(await response.text()).toMatch(/^# Sample Name\n/);
  });

  it('serves only those two files, and only under the base path', async () => {
    // Other addresses get the dev server's usual answer (the page), not llms.txt.
    for (const url of [dev.url + 'other.txt', dev.url.replace('/info/', '/') + 'llms.txt']) {
      expect(await (await fetch(url)).text()).not.toMatch(/^# Sample Name/);
    }
  });
});

describe('with a content mistake', () => {
  let dev: Awaited<ReturnType<typeof devServer>>;
  beforeAll(async () => {
    dev = await devServer('');
  });
  afterAll(async () => {
    await dev.server.close();
    rmSync(dev.root, { recursive: true, force: true });
  });

  it('still serves the page (without the static copy) and the dev client', async () => {
    const page = await fetch(dev.url);
    expect(page.status).toBe(200);
    expect(await page.text()).not.toContain('static-content');
    expect((await fetch(dev.url + '@vite/client')).status).toBe(200);
  });

  it('reports the mistake from the content module, which the overlay shows', async () => {
    const response = await fetch(dev.url + '@id/__x00__virtual:site-content');
    expect(response.status).toBe(500);
    expect(await response.text()).toContain('must not be empty');
  });

  it('fails llms.txt with the same error', async () => {
    const response = await fetch(dev.url + 'llms.txt');
    expect(response.status).toBe(500);
  });
});

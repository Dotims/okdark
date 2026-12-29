import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServers } from '../../../harness/server.mjs';

describe('fixture server', () => {
  let root;
  let servers;

  beforeAll(async () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'okdark-server-'));
    fs.mkdirSync(path.join(root, 'F00-test'));
    fs.writeFileSync(path.join(root, 'F00-test/index.html'), `<p>${'x'.repeat(600)}</p>`);
    fs.writeFileSync(path.join(root, 'F00-test/a.css'), 'p{color:red}');
    fs.writeFileSync(
      path.join(root, 'F00-test/big.css.mjs'),
      `export default ['a', 'b'].map((name) => '.' + name + '{color:blue}').join('')`,
    );
    fs.writeFileSync(
      path.join(root, 'F00-test/headers.json'),
      JSON.stringify({ 'a.css': { 'Access-Control-Allow-Origin': '*' } }),
    );
    const pages = new Map([['/made/up.html', '<p>made up</p>']]);
    servers = await startServers({ root, ports: [0, 0], pages });
  });

  afterAll(async () => {
    await servers.close();
    fs.rmSync(root, { recursive: true });
  });

  it('serves the same files on two origins', async () => {
    expect(servers.a).not.toBe(servers.b);
    for (const origin of [servers.a, servers.b]) {
      const res = await fetch(`${origin}/F00-test/a.css`);
      expect(res.headers.get('content-type')).toMatch(/^text\/css/);
      expect(await res.text()).toBe('p{color:red}');
    }
  });

  it('serves index.html for a folder', async () => {
    const res = await fetch(`${servers.a}/F00-test/`);
    expect(res.headers.get('content-type')).toMatch(/^text\/html/);
  });

  it('serves what a script writes in place of a file that is not there', async () => {
    const res = await fetch(`${servers.a}/F00-test/big.css`);
    expect(res.headers.get('content-type')).toMatch(/^text\/css/);
    expect(await res.text()).toBe('.a{color:blue}.b{color:blue}');
  });

  it('serves a page that is in no file', async () => {
    const res = await fetch(`${servers.a}/made/up.html`);
    expect(res.headers.get('content-type')).toMatch(/^text\/html/);
    expect(await res.text()).toBe('<p>made up</p>');
  });

  it('adds the headers of headers.json to the named file only', async () => {
    const css = await fetch(`${servers.a}/F00-test/a.css`);
    const html = await fetch(`${servers.a}/F00-test/index.html`);
    expect(css.headers.get('access-control-allow-origin')).toBe('*');
    expect(html.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('delays a response', async () => {
    const start = performance.now();
    await (await fetch(`${servers.a}/F00-test/a.css?delay=120`)).text();
    expect(performance.now() - start).toBeGreaterThanOrEqual(115);
  });

  it('streams a page in chunks with pauses', async () => {
    const start = performance.now();
    const res = await fetch(`${servers.a}/__slow-html/F00-test/?chunks=4&pause=40`);
    const reader = res.body.getReader();
    const first = await reader.read();
    const firstAt = performance.now() - start;
    let rest = '';
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      rest += new TextDecoder().decode(part.value);
    }
    expect(new TextDecoder().decode(first.value).length).toBeLessThan(400);
    expect(rest.endsWith('</p>')).toBe(true);
    expect(performance.now() - start - firstAt).toBeGreaterThan(80);
  });

  it('does not leave the fixture folder', async () => {
    expect((await fetch(`${servers.a}/%2e%2e%2f%2e%2e%2fetc/passwd`)).status).toBe(404);
    expect((await fetch(`${servers.a}/missing.css`)).status).toBe(404);
  });
});

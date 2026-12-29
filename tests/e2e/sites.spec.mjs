// The report on real pages (harness/sites.mjs, docs/TESTING.md section 10).
import fs from 'node:fs';
import http from 'node:http';
import { expect, test } from '@playwright/test';
import { watchTexts } from '../../harness/bench/source.mjs';
import { engineSettled } from '../../harness/capture.mjs';
import { loadFixtures } from '../../harness/expect.mjs';
import { startServers } from '../../harness/server.mjs';
import { visitSites } from '../../harness/sites.mjs';
import { openVariant } from '../../harness/variants.mjs';

const PAGE = `<!doctype html>
<title>late</title>
<style>p { color: #222 }</style>
<p>text</p>
<script>
addEventListener('load', () => {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = 'never.css';
  document.head.append(link);
});
</script>`;

/** Its page asks for a style sheet that begins and never ends. */
const server = http.createServer((request, response) => {
  const isSheet = request.url.endsWith('.css');
  response.writeHead(200, { 'content-type': isSheet ? 'text/css' : 'text/html' });
  if (isSheet) response.write('p { color: #111 }');
  else response.end(PAGE);
});

test('it has the 2 ratios of a page, and a style sheet that never ends does not hold it up', async () => {
  test.setTimeout(50_000);
  const servers = await startServers();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const pictures = [];
  const log = (line) => line.endsWith('.jpg') && pictures.push(line);
  try {
    const urls = [
      servers.a + loadFixtures(['F03'], 'M9')[0].url,
      `http://127.0.0.1:${server.address().port}/`,
    ];
    const [plain, late] = await visitSites(urls, ['okdark'], log);
    // the text is that of the bench: 1.02 times
    expect(plain[5]).toMatch(/^1\.0\d\/\d+\.\d\d$/);
    expect(late.slice(2, 6)).toEqual([
      expect.stringMatching(/%$/),
      expect.anything(),
      '0/0/0',
      '-',
    ]);
  } finally {
    for (const picture of pictures) fs.rmSync(picture);
    server.closeAllConnections();
    await Promise.all([servers.close(), new Promise((resolve) => server.close(resolve))]);
  }
});

const PLACES = `<!doctype html>
<title>places</title>
<link rel="preload" as="style" href="file.css">
<link rel="stylesheet" href="file.css">
<style>p { color: #002 }</style>
<style id="empty"></style>
<style type="text/template">no css</style>
<p>text</p>
<x-a></x-a>
<x-a></x-a>
<script>
document.querySelector('#empty').sheet.insertRule('p { color: rgb(0, 0, 3); }');
const built = new CSSStyleSheet();
built.replaceSync('p { color: rgb(0, 0, 4); }');
document.adoptedStyleSheets = [built];
for (const host of document.querySelectorAll('x-a')) {
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = '<style>p { color: #005 }</style><p>text</p>';
  root.adoptedStyleSheets = [built];
}
</script>`;

test('it knows the text of every style sheet of a page once, and none of ours', async () => {
  const pages = new Map([
    ['/places.html', PLACES],
    ['/file.css', 'p { color: #001 }'],
  ]);
  const servers = await startServers({ pages });
  const browser = await openVariant('okdark');
  try {
    const page = await browser.context.newPage();
    const texts = watchTexts(page);
    await page.goto(`${servers.a}/places.html`);
    const { status } = await engineSettled(page);
    expect(status.counts.ok).toBe(5);
    expect(await texts()).toEqual({
      linked: ['p { color: #001 }'],
      inline: [
        'p { color: #002 }',
        'p { color: rgb(0, 0, 3); }',
        'p { color: rgb(0, 0, 4); }',
        'p { color: #005 }',
      ],
    });
  } finally {
    await browser.close();
    await servers.close();
  }
});

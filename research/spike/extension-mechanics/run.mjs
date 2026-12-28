// Loads the tiny extension in ./ext against the page in ./site and prints what each mechanism reported.
// Serves ./site on 8931 and 8932 (second origin for the cross-origin sheet) while it runs.
import fs from 'fs';
import http from 'http';
import { chromium, CHROME } from '../_env.mjs';
import path from 'path';
import { fileURLToPath } from 'url';
import os from 'os';
const lab = path.dirname(fileURLToPath(import.meta.url));
const types = { html: 'text/html', css: 'text/css', js: 'text/javascript' };
const serve = (port) => http.createServer((q, r) => { const f = path.join(lab, 'site', path.basename(q.url.split('?')[0]) || 'index.html'); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': types[f.split('.').pop()] || 'text/plain' }); r.end(fs.readFileSync(f)); }).listen(port, '127.0.0.1');
const servers = [serve(8931), serve(8932)];
const dir = fs.mkdtempSync(`${os.tmpdir()}/okdark-spike-ext-`);
const ctx = await chromium.launchPersistentContext(dir, { executablePath: CHROME, headless: true, args: ['--mute-audio', `--disable-extensions-except=${lab}/ext`, `--load-extension=${lab}/ext`], viewport: { width: 800, height: 600 } });
await new Promise(r => setTimeout(r, 2000));
for (let i = 0; i < 3; i++) {
  const p = await ctx.newPage();
  await p.goto('http://127.0.0.1:8931/index.html', { waitUntil: 'load' }); await p.waitForTimeout(700);
  const r = await p.evaluate(() => ({ dm: JSON.parse(sessionStorage.getItem('__dm_top') || '{}'), bodyBg: getComputedStyle(document.body).backgroundColor, h1: getComputedStyle(document.getElementById('h')).color, inner: getComputedStyle(window.__closedRoot.querySelector('.inner')).backgroundColor, pageSees: window.__pageSees, nodesInHead: document.head.children.length, htmlAttrs: document.documentElement.attributes.length }));
  console.log(JSON.stringify(r));
  await p.close();
}
await ctx.close(); fs.rmSync(dir, { recursive: true, force: true });
for (const x of servers) x.close();

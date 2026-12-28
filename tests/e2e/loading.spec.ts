import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { launchWithExtension } from '../../harness/extension.mjs';
import { startServers } from '../../harness/server.mjs';

// A sheet that imports a slow one: its rules must not be painted before they are mirrored.

const FILES = {
  'index.html': `<!doctype html><title>t</title><link rel="stylesheet" href="a.css">
<style>@import "c.css?delay=160"; h1 { color: #123 }</style>
<h1>Title</h1><div class="card">Card</div><div class="side">Side</div><div class="foot">Foot</div>
<script>
  // a size that changes in a frame is reported in the same frame, right before it is painted
  window.painted = [];
  const card = document.querySelector('.card');
  const parts = ['.card', '.side', '.foot'].map((name) => document.querySelector(name));
  const look = () => painted.push(parts.map((part) => getComputedStyle(part).backgroundColor).join(' '));
  new ResizeObserver(look).observe(card);
  let width = 300;
  const tick = () => {
    card.style.width = \`\${(width ^= 1)}px\`;
    requestAnimationFrame(tick);
  };
  tick();
</script>`,
  'a.css': '@import "b.css?delay=120"; .card { background: #fdfdfd }',
  'b.css': 'body { background: #fff } .side { background: #eef }',
  'c.css': '.foot { background: #efe }',
};

test('rules of an imported sheet are dark in the first frame that shows them', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'okdark-loading-'));
  for (const [name, text] of Object.entries(FILES)) fs.writeFileSync(path.join(root, name), text);
  const servers = await startServers({ root, ports: [0, 0] });
  const ext = await launchWithExtension();
  try {
    const light = [];
    for (let i = 0; i < 8; i++) {
      const page = await ext.context.newPage();
      const cdp = await ext.context.newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      await page.goto(`${servers.a}/`, { waitUntil: 'load' });
      await expect.poll(() => page.evaluate(() => window.painted.length)).toBeGreaterThan(3);
      const frames = await page.evaluate(() => window.painted);
      light.push(...frames.filter((frame) => /rgb\((?:2\d\d, ){2}2\d\d\)/.test(frame)));
      await page.close();
    }
    expect(light).toEqual([]);
  } finally {
    await ext.close();
    await servers.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

declare global {
  interface Window {
    /** Background colours of the page in every frame. */
    painted: string[];
  }
}

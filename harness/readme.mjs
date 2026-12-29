// Makes the picture of README.md: a few fixtures as they are and, beside them, with okdark.
// usage: node harness/readme.mjs [folder]   (after a build for tests: OKDARK_PROBE=1 pnpm exec wxt build)
import fs from 'node:fs';
import path from 'node:path';
import { capture } from './capture.mjs';
import { loadFixtures } from './expect.mjs';
import { startServers } from './server.mjs';
import { openVariant } from './variants.mjs';

const OUT = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, '../docs'));
// a form, dark parts that stay, gradients and drawings
const PAGES = ['F04', 'F12', 'F22'];
const SIZE = { width: 900, height: 520 };
const GAP = 12;

const fixtures = loadFixtures(PAGES);
const servers = await startServers();
try {
  const shots = {};
  for (const variant of ['okdark', 'none']) {
    const browser = await openVariant(variant);
    try {
      for (const fixture of fixtures) {
        const { png, problem } = await capture(browser, { ...fixture, viewport: SIZE }, servers.a);
        if (problem) throw new Error(`${fixture.id}: ${problem}`);
        shots[`${fixture.id} ${variant}`] = `data:image/png;base64,${png.toString('base64')}`;
      }
      // the last browser is the one that joins the pictures
      if (variant === 'none') await join(browser.context, shots);
    } finally {
      await browser.close();
    }
  }
} finally {
  await servers.close();
}

async function join(context, shots) {
  const page = await context.newPage();
  const height = fixtures.length * (SIZE.height + GAP) - GAP;
  await page.setViewportSize({ width: 2 * SIZE.width + GAP, height });
  const pictures = fixtures.flatMap(({ id }) => [shots[`${id} none`], shots[`${id} okdark`]]);
  await page.setContent(
    `<style>body{margin:0;display:grid;grid-template-columns:1fr 1fr;gap:${GAP}px;background:#777}img{display:block}</style>${pictures.map((src) => `<img src="${src}">`).join('')}`,
  );
  await page.evaluate(() => Promise.all([...document.images].map((image) => image.decode())));
  const file = path.join(OUT, 'before-after.jpg');
  await page.screenshot({ path: file, type: 'jpeg', quality: 86 });
  console.log(`${file}, ${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
}

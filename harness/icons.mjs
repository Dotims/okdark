// node harness/icons.mjs: draws the toolbar icons in public/ from the mark in src/ui/dimmer/mark.ts.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { ICONS, MARK_GREY, MARK_RED } from '../src/ui/dimmer/mark.ts';

const out = path.resolve(import.meta.dirname, '../public');
const browser = await chromium.launch({ args: ['--mute-audio'] });
try {
  const page = await browser.newPage();
  for (const [name, { grid, margin, on, off }] of Object.entries(ICONS)) {
    const size = Number(name);
    const side = size - 2 * margin;
    for (const [folder, d, colour] of [
      ['icon', on, MARK_RED],
      ['icon-off', off, MARK_GREY],
    ]) {
      await page.setContent(
        `<body style="margin:${margin}px"><svg xmlns="http://www.w3.org/2000/svg" style="display:block" width="${side}" height="${side}" viewBox="0 0 ${grid} ${grid}"><path fill="${colour}" d="${d}"/></svg>`,
      );
      const png = await page.screenshot({
        omitBackground: true,
        clip: { x: 0, y: 0, width: size, height: size },
      });
      fs.writeFileSync(path.join(out, folder, `${size}.png`), png);
    }
  }
} finally {
  await browser.close();
}

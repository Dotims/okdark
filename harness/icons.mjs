// node harness/icons.mjs: draws the toolbar icons in public/ with the pen of src/ui/words/pen.ts.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { PENS } from '../src/ui/inks.ts';
import { ICON, ICON_GREY, ICON_STROKES } from '../src/ui/words/pen.ts';

const out = path.resolve(import.meta.dirname, '../public');
// the Chrome Web Store asks for a drawing of 96 px in the middle of the large one
const MARGINS = { 16: 0, 32: 0, 48: 0, 128: 16 };
const browser = await chromium.launch({ args: ['--mute-audio'] });
try {
  const page = await browser.newPage();
  for (const [name, margin] of Object.entries(MARGINS)) {
    const size = Number(name);
    const side = size - 2 * margin;
    for (const [folder, width, colour] of [
      ['icon', ICON_STROKES.on, PENS.dark],
      ['icon-off', ICON_STROKES.off, ICON_GREY],
    ]) {
      await page.setContent(
        `<body style="margin:${margin}px"><svg xmlns="http://www.w3.org/2000/svg" style="display:block" width="${side}" height="${side}" viewBox="0 0 64 64" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">${ICON.map((d) => `<path d="${d}"/>`).join('')}</svg>`,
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

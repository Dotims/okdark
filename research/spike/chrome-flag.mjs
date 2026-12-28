import fs from 'fs';
import { chromium, CHROME, SPIKE } from './_env.mjs';
const bin = process.argv[2] && process.argv[2] !== '-' ? process.argv[2] : CHROME;
for (const [label, args, meta] of [['flag off', [], ''], ['flag on', ['--enable-features=WebContentsForceDark'], ''], ['flag on + meta only light', ['--enable-features=WebContentsForceDark'], 'only light'], ['flag on + root css only light', ['--enable-features=WebContentsForceDark'], 'CSS']]) {
  const b = await chromium.launch({ executablePath: bin, headless: true, args: ['--mute-audio', ...args] });
  const p = await b.newPage({ viewport: { width: 820, height: 120 } });
  await p.goto('file://' + SPIKE + '/chrome-flag.html');
  if (meta === 'only light') await p.evaluate(() => { const m = document.createElement('meta'); m.name = 'color-scheme'; m.content = 'only light'; document.head.append(m); });
  if (meta === 'CSS') await p.addStyleTag({ content: ':root{color-scheme:only light !important}' });
  await p.waitForTimeout(300);
  const probe = await p.evaluate(() => getComputedStyle(document.getElementById('probe')).backgroundColor);
  const png = (await p.screenshot()).toString('base64');
  const px = await p.evaluate(async (png) => { const img = new Image(); img.src = 'data:image/png;base64,' + png; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0); const at = (x) => [...g.getImageData(x, 90, 1, 1).data].slice(0, 3).join(','); return { a: at(190), b: at(390), c: at(590), d: at(790) }; }, png);
  console.log(label.padEnd(30), 'probe(canvas):', probe.padEnd(20), 'pixels:', JSON.stringify(px));
  await b.close();
}

// Walk time of the reference engine in the page's main world and in an isolated world (where a content script runs).
// usage: [DM_ENGINE=/path/to/another/engine.js] node bench-world.mjs <url>     DM_ENGINE adds a second engine to compare
import fs from 'fs';
import { chromium, CHROME, SPIKE, isolatedWorld } from './_env.mjs';
const url = process.argv[2];
const engines = { current: fs.readFileSync(SPIKE + '/ref-engine.js', 'utf8') };
if (process.env.DM_ENGINE) engines.other = fs.readFileSync(process.env.DM_ENGINE, 'utf8');
const b = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--mute-audio'] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'light', locale: 'pl-PL' });
const page = await ctx.newPage();
await page.goto(url, { waitUntil: 'load', timeout: 45000 });
await page.waitForTimeout(1500);
// 7 walks of every readable sheet, median and minimum
const bench = `(() => { const sheets = [...document.styleSheets].filter((s) => { try { return s.cssRules.length >= 0; } catch { return false; } }); const runs = []; let bytes = 0; for (let k = 0; k < 7; k++) { const t = performance.now(); bytes = 0; for (const s of sheets) bytes += window.__dmWalk(s).length; runs.push(performance.now() - t); } runs.sort((x, y) => x - y); return { sheets: sheets.length, mirrorKB: Math.round(bytes / 1024), medianMs: +runs[3].toFixed(1), minMs: +runs[0].toFixed(1) }; })()`;
const run = await isolatedWorld(ctx, page);
console.log(url);
for (let round = 0; round < 2; round++) {
  for (const [name, engine] of Object.entries(engines)) {
    await page.evaluate(engine);
    console.log(`${name} main     `, JSON.stringify(await page.evaluate(bench)));
    await run(engine + '\n;0');
    console.log(`${name} isolated `, JSON.stringify(await run(bench)));
  }
}
await b.close();

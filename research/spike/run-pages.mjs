// usage: [DM_SCHEME=light] [DM_PARAMS='{"M":0.5}'] [DM_ENGINE=/path/to/another/engine.js] [DR_EXT=/path/to/unpacked/darkreader] node run-pages.mjs <mode: orig|poc|dr|native> <outdir> <url...>
//   orig = page as is, poc = reference engine, dr = Dark Reader (needs DR_EXT), native = Chrome's own force-dark flag
import fs from 'fs';
import { chromium, CHROME, SPIKE as lab, sheetBodies, isolatedWorld } from './_env.mjs';
import os from 'os';
const [mode, outdir, ...urls] = process.argv.slice(2);
const drExt = process.env.DR_EXT || `${lab}/dr-ext`;
const args = ['--mute-audio', '--no-first-run', '--no-default-browser-check'];
if (mode === 'native') args.push('--enable-features=WebContentsForceDark');
if (mode === 'dr') args.push(`--disable-extensions-except=${drExt}`, `--load-extension=${drExt}`);
const userDataDir = fs.mkdtempSync(`${os.tmpdir()}/okdark-spike-${mode}-`);
fs.mkdirSync(outdir, { recursive: true });
const ctx = await chromium.launchPersistentContext(userDataDir, { executablePath: CHROME, headless: true, args, viewport: { width: 1280, height: 900 }, colorScheme: process.env.DM_SCHEME || 'dark', locale: 'pl-PL', ignoreDefaultArgs: mode === 'dr' ? ['--disable-extensions'] : [] });
const engine = fs.readFileSync(process.env.DM_ENGINE || `${lab}/ref-engine.js`, "utf8"); // DM_ENGINE: compare two engine versions
if (mode === 'dr') await new Promise(r => setTimeout(r, 2500)); // let the extension boot
const slug = u => u.replace(/^https?:\/\//, '').replace(/[^a-z0-9]+/gi, '_').slice(0, 60);
for (const url of urls) {
  const page = await ctx.newPage();
  const row = { url, mode };
  const bodies = mode === 'poc' ? sheetBodies(page) : null; // the text of the sheets the browser loads: this script fetches nothing itself
  try {
    const t0 = Date.now();
    await page.goto(url, { waitUntil: 'load', timeout: 45000 });
    await page.waitForTimeout(mode === 'dr' ? 3500 : 1500);
    row.loadMs = Date.now() - t0;
    if (mode === 'poc') {
      const run = await isolatedWorld(ctx, page); // like the content script: page scripts cannot reach the engine or the sheet texts
      if (process.env.DM_PARAMS) await run(`window.__dmParamOverride = ${JSON.stringify(JSON.parse(process.env.DM_PARAMS))}; 0`);
      await run(engine + '\n;0');
      row.res = await run(`window.__dmApply(${JSON.stringify(await bodies())})`);
      await page.waitForTimeout(1500); // the page's own colour transitions run when the mirror arrives after paint (rossmann.pl: 0.9 s)
    }
    await page.screenshot({ path: `${outdir}/${slug(url)}__${mode}.png` });
    row.ok = true;
  } catch (e) { row.err = String(e).slice(0, 160); }
  console.log(JSON.stringify(row));
  await page.close();
}
await ctx.close();
fs.rmSync(userDataDir, { recursive: true, force: true });

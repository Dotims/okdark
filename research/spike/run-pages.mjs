// usage: [DM_SCHEME=light] [DM_PARAMS='{"M":0.5}'] [DM_ENGINE=/path/to/another/engine.js] [DR_EXT=/path/to/unpacked/darkreader] node run-pages.mjs <mode: orig|poc|dr|native> <outdir> <url...>
//   orig = page as is, poc = reference engine, dr = Dark Reader (needs DR_EXT), native = Chrome's own force-dark flag
import fs from 'fs';
import { chromium, CHROME } from './_env.mjs';
import { SPIKE as lab } from './_env.mjs';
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
  try {
    const t0 = Date.now();
    await page.goto(url, { waitUntil: 'load', timeout: 45000 });
    await page.waitForTimeout(mode === 'dr' ? 3500 : 1500);
    row.loadMs = Date.now() - t0;
    if (mode === 'poc') {
      if (process.env.DM_PARAMS) await page.evaluate((p) => { window.__dmParamOverride = p; }, JSON.parse(process.env.DM_PARAMS));
      await page.evaluate(engine);
      // cross-origin sheets: fetch text from node (the extension's service worker would do this)
      const blockedHrefs = await page.evaluate(() => { const out = new Set(); const visit = (s) => { if (s.href) out.add(s.href); try { for (const r of s.cssRules) if (r.styleSheet) visit(r.styleSheet); } catch {} }; for (const s of document.styleSheets) visit(s); return [...out]; });
      const extra = [];
      for (const href of blockedHrefs) { try { const r = await ctx.request.get(href, { timeout: 15000 }); if (r.ok()) extra.push({ href, css: await r.text() }); } catch {} }
      row.res = await page.evaluate((extra) => window.__dmApply(extra), extra);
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

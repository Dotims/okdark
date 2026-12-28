import fs from 'fs';
import { chromium, CHROME, SPIKE, sheetBodies, isolatedWorld } from './_env.mjs';
const url = process.argv[2];
const b = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--mute-audio'] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark', locale: 'pl-PL' });
const page = await ctx.newPage();
const bodies = sheetBodies(page); // the text of the sheets the browser loads: this script fetches nothing itself
await page.goto(url, { waitUntil: 'load', timeout: 45000 }); await page.waitForTimeout(1500);
const run = await isolatedWorld(ctx, page); // like the content script: page scripts cannot reach the engine or the sheet texts
await run(fs.readFileSync(SPIKE + '/ref-engine.js', 'utf8') + '\n;0');
const measure = (sheets) => {
  const texts = [...document.styleSheets].map((s) => s.href && (sheets.find((x) => x.href === s.href) || {}).css).filter(Boolean);
  texts.push([...document.querySelectorAll('style')].map((s) => s.textContent).join('\n'));
  const css = texts.join('\n'); const out = { cssKB: Math.round(css.length / 1024) };
  const mk = () => { const s = new CSSStyleSheet(); const t = performance.now(); s.replaceSync(css); out.parseMs = +(performance.now() - t).toFixed(1); return s; };
  const flat = (rules, acc) => { for (const r of rules) { acc.push(r); if (r.cssRules && r.cssRules.length) flat(r.cssRules, acc); } return acc; };
  let s = mk(); let t = performance.now(); let all = flat(s.cssRules, []); out.rules = all.length; out.T0_flatten = +(performance.now() - t).toFixed(1);
  t = performance.now(); let n = 0; for (const r of all) if (r.selectorText) n++; out.T1_selectorText = +(performance.now() - t).toFixed(1); out.styleRules = n;
  s = mk(); all = flat(s.cssRules, []); t = performance.now(); let len = 0; for (const r of all) if (r.style) len += r.style.cssText.length; out.T2_styleCssText = +(performance.now() - t).toFixed(1);
  s = mk(); all = flat(s.cssRules, []); t = performance.now(); len = 0; for (const r of all) len += r.cssText.length; out.T2b_ruleCssText = +(performance.now() - t).toFixed(1);
  s = mk(); all = flat(s.cssRules, []); const RE = /color|background|border|outline|fill|stroke|shadow|gradient/; t = performance.now(); let hits = 0; for (const r of all) if (r.style && RE.test(r.style.cssText)) hits++; out.T3_prefilter = +(performance.now() - t).toFixed(1); out.prefilterHits = hits;
  s = mk(); all = flat(s.cssRules, []); t = performance.now(); let props = 0; for (const r of all) if (r.style) { const st = r.style; for (let i = 0; i < st.length; i++) { st.getPropertyValue(st[i]); props++; } } out.T4_allLonghands = +(performance.now() - t).toFixed(1); out.longhands = props;
  s = mk(); t = performance.now(); const m = window.__dmWalk(s, location.href); out.T5_pocWalk = +(performance.now() - t).toFixed(1); out.mirrorKB = Math.round(m.length / 1024);
  t = performance.now(); const ms = new CSSStyleSheet(); ms.replaceSync(m); out.T6_mirrorParse = +(performance.now() - t).toFixed(1);
  // text-level scan cost for comparison (what a string tokenizer would at least pay)
  t = performance.now(); let c = 0; const re = /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|var\(/gi; while (re.exec(css)) c++; out.T7_regexScanText = +(performance.now() - t).toFixed(1); out.colorTokens = c;
  t = performance.now(); let h = 0; for (let i = 0; i < css.length; i++) h = (Math.imul(h, 31) + css.charCodeAt(i)) | 0; out.T8_hashText = +(performance.now() - t).toFixed(1);
  return out;
};
const res = await run(`(${measure})(${JSON.stringify(await bodies())})`);
console.log(url); console.log(JSON.stringify(res, null, 0));
await b.close();

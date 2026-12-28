// Hostile text in every place where page text reaches our sheets. A fixed seed gives the same cases every run.
// usage: [DM_ENGINE=/path/to/another/engine.js] [SEED=1] [CASES=6000] [SHOW=5] node fuzz-hostile.mjs
// A case fails when a mirror holds a rule or a property the page does not account for, or when the rule
// written after the hostile one is lost.
import fs from 'fs';
import { chromium, CHROME, SPIKE } from './_env.mjs';
const engine = fs.readFileSync(process.env.DM_ENGINE || SPIKE + '/ref-engine.js', 'utf8');
const CASES = +(process.env.CASES || 6000); const SHOW = +(process.env.SHOW || 5); const BATCH = 100;
let seed = +(process.env.SEED || 1); const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x80000000;
const pick = (a) => a[Math.floor(rnd() * a.length)];
const RULE = 'ZZ{color:rgb(1 2 3)}'; // ZZ becomes a selector that belongs to one case only
const PIECES = ['"', "'", '\\', '/*', '*/', '(', ')', '[', ']', '{', '}', ';', ':', ',', ' ', '!important', '\n', '\r', '\f', '\u0000', '\ud800', 'url(', '\\75rl(', '#url(', 'var(', 'var(--q', 'env(', '--q', '#fff', 'red', 'ZZ', '@media', '\\ ', '\\"', "\\'", '\\}', '\\;',
  `]){} ${RULE} y[a="`, `))) } ${RULE} x{`, `} ${RULE} x{`, `; } ${RULE} x{`, `var(") } ${RULE} x{ , " y)`, `var(') } ${RULE} x{ , ' y)`, `is(a), html:has(&) ${RULE}`, ';position:fixed;', '"open', "'open", '(open', '{open', '\\'];
const WRAPS = [(h) => h, (h) => h, (h) => `var(--q, ${h})`, (h) => `var(${h})`, (h) => `url(${h})`, (h) => `url("${h}")`, (h) => `url('${h}')`, (h) => `"${h}"`, (h) => `'${h}'`, (h) => `#fff ${h}`, (h) => `${h} #fff`, (h) => `rgb(${h})`, (h) => `env(e, ${h})`];
const esc = (h) => [...h].map((c) => (/[a-zA-Z0-9]/.test(c) ? c : c < ' ' || c > '~' ? '' : '\\' + c)).join(''); // every other character escaped: an odd but valid name
const bare = (h) => h.replace(/["'\n\r\f\\]/g, ''); // may sit inside a quoted string of the page
// where the hostile text goes. css: text of a <style>; attr: attributes of a table cell; media: attribute of the <style>.
const PLACES = [
  (h) => ({ attr: { style: `color:#333;${h}` } }),
  (h) => ({ attr: { style: `${h};color:#333` } }),
  (h, i) => ({ attr: { style: `color:#333;--z${i}:#fff ${h}` } }),
  (h) => ({ attr: { style: `color:#333;background-color:env(e, ${h}` } }),
  (h) => ({ attr: { bgcolor: `#fff${h}` } }),
  (h) => ({ attr: { bgcolor: h } }),
  (h, i) => ({ css: `.c${i}{--z${i}: #fff ${h}; color: var(--z${i})}` }),
  (h, i) => ({ css: `.c${i}{color:#333;--z${i}: ${h}}` }),
  (h, i) => ({ css: `.c${i}{color: var(--u${i}, ${h})}` }),
  (h, i) => ({ css: `.c${i}{color: env(e${i}, ${h})}` }),
  (h, i) => ({ css: `.c${i}{content:"${bare(h)}"; background: var(--q); background-color:#fff}` }),
  (h, i) => ({ css: `.c${i}{background: ${h}; background: var(--q); background-color:#fff}` }),
  (h, i) => ({ css: `.c${i}{border: ${h} solid; border: var(--q) solid; border-top-color:#333}` }),
  (h, i) => ({ css: `.c${i}{--n${esc(h)}: #fff; color:#333}` }),
  (h, i) => ({ css: `.c${i}{color: var(--n${esc(h)}, #333); --z${i}: var(--n${esc(h)})}` }),
  (h, i) => ({ css: `.c${i}{--z${i}: url('${h.replace(/['\n\r\f]/g, '')}') #fff}` }),
  (h, i) => ({ css: `@property --n${esc(h)} {syntax:'*';inherits:false;initial-value:#fff}` }),
  (h, i) => ({ css: `@property --p${i} {syntax:'*';inherits:false;initial-value:#fff ${h}}` }),
  (h, i) => ({ css: `@keyframes k${i}{to{color:#333;--z:${h}}}` }),
  (h, i) => ({ css: `@keyframes k${esc(h)}{to{color:#333}}` }),
  (h, i) => ({ css: `@media ${h}{.c${i}{color:#333}}` }),
  (h, i) => ({ css: `@supports ${h}{.c${i}{color:#333}}` }),
  (h, i) => ({ css: `@container ${h}{.c${i}{color:#333}}` }),
  (h, i) => ({ css: `@layer l${esc(h)}{.c${i}{color:#333}}` }),
  (h, i) => ({ css: `@scope (${h}){.c${i}{color:#333}}` }),
  (h, i) => ({ css: `.c${i}[a="${bare(h)}"]{color:#333}` }),
  (h, i) => ({ css: `.c${i}.x${esc(h)}{color:#333}` }),
  (h, i) => ({ css: `.c${i}:is(${h}){color:#333}` }),
  (h, i) => ({ css: `.c${i}{color:#333}`, media: h }),
  // the hostile text ends the sheet: whatever it left open stays open
  (h, i) => ({ css: `.c${i}{color:#333;--z${i}: ${h}` }),
  (h, i) => ({ css: `.c${i}{color: env(e${i}, ${h}` }),
  (h, i) => ({ css: `@keyframes k${i}{to{color:#333;--z:${h}` }),
  (h, i) => ({ css: `@property --p${i} {syntax:'*';inherits:false;initial-value:#fff ${h}` }),
];
const b = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--mute-audio'] });
const page = await (await b.newContext({ colorScheme: 'dark' })).newPage();
let failed = 0, done = 0, errors = 0, unclosed = 0; const shown = []; const byPlace = {};
for (let start = 0; start < CASES; start += BATCH) {
  const cases = [];
  for (let i = start; i < Math.min(CASES, start + BATCH); i++) {
    let h = ''; const n = 1 + Math.floor(rnd() * 7); for (let k = 0; k < n; k++) h += pick(PIECES);
    h = pick(WRAPS)(h).replaceAll('ZZ', 'zz' + i); const place = Math.floor(rnd() * PLACES.length); cases.push({ i, place, ...PLACES[place](h, i) });
  }
  await page.goto('file://' + SPIKE + '/fuzz.html');
  await page.evaluate((cases) => { // built through the DOM, so every character arrives as it is
    const add = (tag, text, attrs = {}) => { const el = document.createElement(tag); if (text) el.textContent = text; for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); document.body.append(el); return el; };
    add('style', ':root{--q:#0d6efd}');
    for (const c of cases) {
      if (c.css) { add('style', c.css + `\n.s${c.i}{color:#343a40}`, c.media === undefined ? {} : { media: c.media }); add('p', 'x', { class: 'c' + c.i }); add('p', 'x', { class: 's' + c.i, id: 's' + c.i }); }
      else { const row = add('table').insertRow(); const cell = row.insertCell(); for (const [k, v] of Object.entries(c.attr)) cell.setAttribute(k, v); const s = row.insertCell(); s.id = 's' + c.i; s.setAttribute('style', `color:#343a40;--s:${c.i}`); }
    }
  }, cases);
  await page.evaluate(engine);
  const res = await page.evaluate((cases) => {
    const applied = window.__dmApply([]);
    const norm = (t) => t.toWellFormed().replaceAll('\\0 ', '\ufffd'); // half a surrogate pair in page text (the browser writes it as \0) reads as U+FFFD in ours
    const key = (r) => norm(r.selectorText ?? r.constructor.name + ':' + (r.conditionText ?? r.name ?? r.keyText ?? ''));
    const have = new Map(); const medias = new Set(); let registered = 0; // what the page has, nesting flattened
    const count = (rules) => { for (const r of rules) { have.set(key(r), (have.get(key(r)) || 0) + 1); if (r.constructor.name === 'CSSPropertyRule') registered++; if (r.cssRules && r.cssRules.length) count(r.cssRules); } };
    for (const s of document.styleSheets) { count(s.cssRules); if (s.media.mediaText) medias.add(norm('CSSMediaRule:' + s.media.mediaText)); }
    const OURS = /^(--.*|color|background-color|background-image|accent-color|caret-color|fill|stroke|stop-color|flood-color|lighting-color|color-scheme|box-shadow|text-shadow|scrollbar-color|outline-color|column-rule-color|text-decoration-color|text-emphasis-color|-webkit-text-fill-color|-webkit-text-stroke-color|border-(top|right|bottom|left|block-start|block-end|inline-start|inline-end)-color)$/;
    const foreign = [];
    const check = (rules, top, frames) => { for (const r of rules) { const k = key(r); let ok = false;
      if ((have.get(k) || 0) > 0) { have.set(k, have.get(k) - 1); ok = true; }
      else if (top && medias.has(k)) ok = true; // the media attribute of a sheet, written around its mirror
      else if (top && /^(:root|:where\(:root\)|CSSPropertyRule:--dm-(clip|g))$/.test(k)) ok = true; // the engine's own base sheet
      else if (top && k === ':root, :host' && registered-- > 0) ok = true; // companions of a registered property
      else if (top && /^:where\(/.test(k)) { try { ok = !!document.querySelector(r.selectorText); } catch { ok = false; } } // a rule for an attribute: it must be one selector that matches
      if (!ok) foreign.push('rule ' + k.slice(0, 110));
      if (r.style && !frames) for (const p of r.style) if (!OURS.test(p)) foreign.push('property ' + p + ' in ' + k.slice(0, 80));
      if (r.cssRules && r.cssRules.length) check(r.cssRules, false, frames || r.constructor.name === 'CSSKeyframesRule'); } };
    for (const text of window.__dmMirrorTexts) { const s = new CSSStyleSheet(); s.replaceSync(text); check(s.cssRules, true, false); }
    const lost = []; // the rule after the hostile one must still be mirrored
    for (const c of cases) { const there = !c.css || [...document.styleSheets].some((s) => (!s.media.mediaText || matchMedia(s.media.mediaText).matches) && [...s.cssRules].some((r) => r.selectorText === '.s' + c.i)); if (there && getComputedStyle(document.getElementById('s' + c.i)).color !== 'rgb(192, 199, 207)') lost.push(c.i); }
    return { foreign, lost, errors: applied.errors, unclosed: applied.stats.unclosed || 0 };
  }, cases);
  done += cases.length; errors += res.errors.length; unclosed += res.unclosed;
  for (const c of cases) if (res.lost.includes(c.i)) { failed++; byPlace[c.place] = (byPlace[c.place] || 0) + 1; if (shown.length < SHOW) shown.push({ why: 'rule after it lost', place: c.place, text: c.css || c.attr }); }
  if (res.foreign.length) { failed++; if (shown.length < SHOW) shown.push({ why: 'not from the page', what: res.foreign.slice(0, 3), batch: start }); }
  if (res.errors.length && shown.length < SHOW) shown.push({ why: 'engine error', errors: res.errors.slice(0, 2) });
}
for (const s of shown) console.log(JSON.stringify(s).slice(0, 700));
console.log(`${done} cases, ${failed} failed, ${errors} engine errors, ${unclosed} declarations or blocks refused` + (failed ? ', lost by place ' + JSON.stringify(byPlace) : ''));
await b.close(); process.exit(failed || errors ? 1 : 0);

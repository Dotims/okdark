// Controls drawn with CSS (ticks, switches, arrows, images written into the style sheet): contrast of each mark
// against what is behind it, before and after the reference engine, and one side-by-side picture.
// usage: node controls.mjs <outdir>
import fs from 'fs';
import { chromium, CHROME, SPIKE } from './_env.mjs';

const out = process.argv[2];
if (!out) { console.error('usage: node controls.mjs <outdir>'); process.exit(2); }
fs.mkdirSync(out, { recursive: true });
const engine = fs.readFileSync(SPIKE + '/ref-engine.js', 'utf8');

// [name, kind, mark, behind]; a colour source is [selector, pseudo, property] or a literal colour
const PROBES = [
  ['white tick on blue, rotation in the same block', 'ink', ['#ant', '::after', 'border-bottom-color'], ['#ant', '', 'background-color']],
  ['white tick on blue, W3Schools pattern', 'ink', ['#w3', '::after', 'border-bottom-color'], ['#w3', '', 'background-color']],
  ['dark tick on a white box', 'ink', ['#dk', '::after', 'border-bottom-color'], ['#dk', '', 'background-color']],
  ['black chevron, rotation in another class', 'ink', ['#chev', '', 'border-bottom-color'], ['body', '', 'background-color']],
  ['white chevron on a blue button', 'ink', ['#chevw', '', 'border-bottom-color'], ['#btn', '', 'background-color']],
  ['switch off: knob on track', 'shape', ['#sw', '::before', 'background-color'], ['#sw', '', 'background-color']],
  ['switch on: knob on track', 'shape', ['#swon', '::before', 'background-color'], ['#swon', '', 'background-color']],
  ['radio dot on blue', 'shape', ['#rd', '::after', 'background-color'], ['#rd', '', 'background-color']],
  ['black tooltip: arrow equals bubble', 'match', ['#tip', '::after', 'border-top-color'], ['#tip', '', 'background-color']],
  ['grey tooltip: arrow equals bubble', 'match', ['#tipg', '::after', 'border-top-color'], ['#tipg', '', 'background-color']],
  ['white popover: arrow equals bubble', 'match', ['#pop', '::after', 'border-top-color'], ['#pop', '', 'background-color']],
  ['dark caret on the page', 'ink', ['#caret', '', 'border-top-color'], ['body', '', 'background-color']],
  ['white caret on a dark bar', 'ink', ['#caretw', '', 'border-top-color'], ['#nav', '', 'background-color']],
  ['grey triangle (select2 pattern)', 'ink', ['#s2', '', 'border-top-color'], ['body', '', 'background-color']],
  ['spinner arc on its ring', 'shape', ['#spin', '', 'border-top-color'], ['#spin', '', 'border-right-color']],
  ['select arrow (data URI SVG)', 'ink', ['#sel', 'svg', 'stroke'], ['#sel', '', 'background-color']],
  ['check mark (data URI SVG) on blue', 'ink', ['#chk', 'svg', 'stroke'], ['#chk', '', 'background-color']],
  ['radio dot (data URI SVG) on blue', 'ink', ['#rdi', 'svg', 'fill'], ['#rdi', '', 'background-color']],
  ['close icon (data URI SVG)', 'ink', ['#x', 'svg', 'fill'], ['body', '', 'background-color']],
  ['mask icon, colour in the same block', 'ink', ['#mk', '', 'background-color'], ['body', '', 'background-color']],
  ['mask icon, colour in another class', 'ink', ['#mk2', '', 'background-color'], ['body', '', 'background-color']],
  ['field text on field', 'ink', ['#fc', '', 'color'], ['#fc', '', 'background-color']],
  ['disabled field text on field', 'ink', ['#fcd', '', 'color'], ['#fcd', '', 'background-color']],
];

const measure = (probes) => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1; const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const lum = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
  const page = rgba(getComputedStyle(document.body).backgroundColor);
  const read = ([sel, pseudo, prop]) => {
    const el = document.querySelector(sel);
    if (pseudo === 'svg') { // paint of that kind inside the element's data URI background
      const m = /url\("data:image\/svg\+xml[^,]*,([^"]*)"\)/.exec(getComputedStyle(el).backgroundImage); const svg = m ? decodeURIComponent(m[1]) : '';
      const re = new RegExp(prop + "=['\"]([^'\"]+)['\"]"); const p = re.exec(svg.replace(/<svg\b[^>]*>/i, '')) || re.exec(svg); return p ? p[1] : 'transparent'; // a shape's own paint first, then the root's
    }
    return getComputedStyle(el, pseudo || null).getPropertyValue(prop);
  };
  return probes.map(([name, kind, mark, behind]) => {
    const b = over(rgba(read(behind)), page); const m = over(rgba(read(mark)), b); const x = lum(m), y = lum(b);
    return { name, kind, cr: +((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)).toFixed(2), mark: read(mark) };
  });
};

const b = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--mute-audio'] });
const res = {}; const shots = [];
for (const mode of ['original', 'engine']) {
  const page = await b.newPage({ viewport: { width: 900, height: 520 }, colorScheme: 'light' });
  await page.goto('file://' + SPIKE + '/controls.html', { waitUntil: 'load' });
  if (mode === 'engine') { await page.evaluate(engine); const r = await page.evaluate(() => window.__dmApply([])); if (r.errors.length) console.log('errors', JSON.stringify(r.errors)); await page.waitForTimeout(200); }
  res[mode] = await page.evaluate(measure, PROBES);
  shots.push((await page.screenshot()).toString('base64'));
  await page.close();
}
// ink: at least 3, or not below the original. shape: at least 1.25. match: at most 1.1
let bad = 0;
console.log('kind   before  after  verdict  probe');
res.engine.forEach((r, i) => {
  const before = res.original[i].cr;
  const ok = r.kind === 'match' ? r.cr <= 1.1 : r.kind === 'shape' ? r.cr >= 1.25 : r.cr >= Math.min(3, before);
  if (!ok) bad++;
  console.log(`${r.kind.padEnd(6)} ${String(before).padStart(6)} ${String(r.cr).padStart(6)}  ${ok ? 'ok  ' : 'POOR'}     ${r.name}   [${r.mark}]`);
});
console.log(`\n${res.engine.length - bad} of ${res.engine.length} acceptable`);
const page = await b.newPage({ viewport: { width: 900, height: 1080 } });
await page.setContent(`<body style="margin:0;background:#333;font:600 13px sans-serif;color:#fff">${['ORIGINAL', 'REFERENCE ENGINE'].map((t, i) => `<div style="padding:4px 8px">${t}</div><img src="data:image/png;base64,${shots[i]}" style="display:block;width:900px">`).join('')}</body>`);
await page.screenshot({ path: `${out}/controls-before-after.jpg`, type: 'jpeg', quality: 85, fullPage: true });
await b.close();

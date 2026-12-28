import { chromium, CHROME } from './_env.mjs';
const bin = process.argv[2] && process.argv[2] !== '-' ? process.argv[2] : CHROME; const N = +(process.argv[3] || 6000);
const b = await chromium.launch({ executablePath: bin, headless: true, args: ['--mute-audio'] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });

const FN = `@function --dm-bg(--c <color>) returns <color> { result: oklch(from var(--c) min(l, var(--pa) + var(--pk) * (1 - l) + var(--pm) * c) calc(c * 0.8) h / alpha); }
@function --dm-fg(--c <color>) returns <color> { result: oklch(from var(--c) max(l, 0.93 - 0.45 * l) min(c, 0.17) h / alpha); }
@function --dm-bd(--c <color>) returns <color> { result: oklch(from var(--c) calc(0.62 - 0.34 * l) calc(c * 0.8) h / alpha); }
:root{--pa:0.2;--pk:0.6;--pm:0.8}`;
const FNCONST = FN.replaceAll('var(--pa)', '0.2').replaceAll('var(--pk)', '0.6').replaceAll('var(--pm)', '0.8');
const bgC = c => `oklch(from ${c} min(l, 0.2 + 0.6 * (1 - l) + 0.8 * c) calc(c * 0.8) h / alpha)`;
const bgV = c => `oklch(from ${c} min(l, var(--pa) + var(--pk) * (1 - l) + var(--pm) * c) calc(c * 0.8) h / alpha)`;
const fgC = c => `oklch(from ${c} max(l, 0.93 - 0.45 * l) min(c, 0.17) h / alpha)`;
const bdC = c => `oklch(from ${c} calc(0.62 - 0.34 * l) calc(c * 0.8) h / alpha)`;

async function run(variant) {
  const p = await ctx.newPage();
  const cdp = await ctx.newCDPSession(p);
  await cdp.send('Performance.enable');
  await p.setContent('<!doctype html><html><head></head><body></body></html>');
  const res = await p.evaluate(async ({ N, variant, FN, FNCONST }) => {
    const hex = n => '#' + n.toString(16).padStart(6, '0');
    const cols = []; let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let i = 0; i < N; i++) {
      const bg = hex((200 + Math.floor(rnd() * 55)) << 16 | (200 + Math.floor(rnd() * 55)) << 8 | (200 + Math.floor(rnd() * 55)));
      const fg = hex(Math.floor(rnd() * 90) << 16 | Math.floor(rnd() * 90) << 8 | Math.floor(rnd() * 90));
      const bd = hex((170 + Math.floor(rnd() * 60)) << 16 | (170 + Math.floor(rnd() * 60)) << 8 | (170 + Math.floor(rnd() * 60)));
      cols.push([bg, fg, bd]);
    }
    let base = ':root{' + cols.map((c, i) => `--b${i}:${c[0]};--f${i}:${c[1]};--d${i}:${c[2]}`).join(';') + '}\n';
    base += cols.map((c, i) => `.e${i}{background-color:${c[0]};color:${c[1]};border:1px solid ${c[2]}}`).join('\n');
    const st = document.createElement('style'); st.textContent = base + '\nhtml.t *{outline-offset:0}\n.t2 *{outline-offset:1px}'; document.head.append(st);
    const frag = document.createDocumentFragment();
    for (let i = 0; i < N; i++) { const d = document.createElement('div'); d.className = 'e' + i; d.textContent = 'x' + i; d.style.cssText = 'display:inline-block;width:40px;height:14px;font:10px monospace;overflow:hidden'; frag.append(d); }
    document.body.append(frag);
    document.body.offsetHeight;
    const bgC = c => `oklch(from ${c} min(l, 0.2 + 0.6 * (1 - l) + 0.8 * c) calc(c * 0.8) h / alpha)`;
    const bgV = c => `oklch(from ${c} min(l, var(--pa) + var(--pk) * (1 - l) + var(--pm) * c) calc(c * 0.8) h / alpha)`;
    const fgC = c => `oklch(from ${c} max(l, 0.93 - 0.45 * l) min(c, 0.17) h / alpha)`;
    const bdC = c => `oklch(from ${c} calc(0.62 - 0.34 * l) calc(c * 0.8) h / alpha)`;
    let css = '';
    if (variant === 'none') css = '';
    else if (variant === 'fn-literal') css = FN + cols.map((c, i) => `.e${i}{background-color:--dm-bg(${c[0]});color:--dm-fg(${c[1]});border-color:--dm-bd(${c[2]})}`).join('\n');
    else if (variant === 'fn-const-literal') css = FNCONST + cols.map((c, i) => `.e${i}{background-color:--dm-bg(${c[0]});color:--dm-fg(${c[1]});border-color:--dm-bd(${c[2]})}`).join('\n');
    else if (variant === 'fn-var') css = FN + cols.map((c, i) => `.e${i}{background-color:--dm-bg(var(--b${i}));color:--dm-fg(var(--f${i}));border-color:--dm-bd(var(--d${i}))}`).join('\n');
    else if (variant === 'rcs-const') css = cols.map((c, i) => `.e${i}{background-color:${bgC(c[0])};color:${fgC(c[1])};border-color:${bdC(c[2])}}`).join('\n');
    else if (variant === 'rcs-varparam') css = ':root{--pa:0.2;--pk:0.6;--pm:0.8}' + cols.map((c, i) => `.e${i}{background-color:${bgV(c[0])};color:${fgC(c[1])};border-color:${bdC(c[2])}}`).join('\n');
    else if (variant === 'rcs-var') css = cols.map((c, i) => `.e${i}{background-color:${bgC(`var(--b${i})`)};color:${fgC(`var(--f${i})`)};border-color:${bdC(`var(--d${i})`)}}`).join('\n');
    else if (variant === 'literal') {
      // precomputed: evaluate via a scratch element once (not timed)
      const probe = document.createElement('div'); document.body.append(probe);
      const out = [];
      for (let i = 0; i < N; i++) { probe.style.backgroundColor = bgC(cols[i][0]); probe.style.color = fgC(cols[i][1]); probe.style.borderColor = bdC(cols[i][2]); const cs = getComputedStyle(probe); out.push([cs.backgroundColor, cs.color, cs.borderTopColor]); }
      probe.remove();
      css = out.map((c, i) => `.e${i}{background-color:${c[0]};color:${c[1]};border-color:${c[2]}}`).join('\n');
    }
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    window.__css = css; return { cssLen: css.length };
  }, { N, variant, FN, FNCONST });
  const m0 = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
  const t = await p.evaluate(async () => {
    const t0 = performance.now();
    const sh = new CSSStyleSheet(); sh.replaceSync(window.__css);
    const t1 = performance.now();
    document.adoptedStyleSheets = [sh];
    getComputedStyle(document.body.lastElementChild).color; document.body.offsetHeight;
    const t2 = performance.now();
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const t3 = performance.now();
    // full recalc x5
    const full = [];
    for (let k = 0; k < 5; k++) { const a = performance.now(); document.documentElement.classList.toggle('t'); getComputedStyle(document.body.lastElementChild).color; document.body.offsetHeight; full.push(performance.now() - a); }
    // param change x3 (only meaningful for var-param variants)
    const par = [];
    for (let k = 0; k < 3; k++) { const a = performance.now(); document.documentElement.style.setProperty('--pa', k % 2 ? '0.2' : '0.22'); getComputedStyle(document.body.lastElementChild).color; document.body.offsetHeight; par.push(performance.now() - a); }
    full.sort((x, y) => x - y); par.sort((x, y) => x - y);
    return { parse: t1 - t0, apply: t2 - t1, frames: t3 - t2, fullRecalcMed: full[2], paramMed: par[1], sample: getComputedStyle(document.querySelector('.e5')).backgroundColor };
  });
  const m1 = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
  await p.close();
  return { variant, cssKB: +(res.cssLen / 1024).toFixed(0), parse: +t.parse.toFixed(1), apply: +t.apply.toFixed(1), fullRecalc: +t.fullRecalcMed.toFixed(1), paramChange: +t.paramMed.toFixed(1), recalcStyleTotal: +((m1.RecalcStyleDuration - m0.RecalcStyleDuration) * 1000).toFixed(0), heapMB: +(m1.JSHeapUsedSize / 1048576).toFixed(1), sample: t.sample };
}
const variants = ['none', 'literal', 'fn-const-literal', 'fn-literal', 'rcs-const', 'rcs-varparam', 'fn-var', 'rcs-var'];
const rows = [];
for (const v of variants) { const runs = []; for (let i = 0; i < 3; i++) runs.push(await run(v)); runs.sort((a, b) => a.apply - b.apply); rows.push(runs[1]); }
console.table(rows);
await b.close();

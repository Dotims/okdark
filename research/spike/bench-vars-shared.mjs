import { chromium, CHROME } from './_env.mjs';
const bin = process.argv[2] && process.argv[2] !== '-' ? process.argv[2] : CHROME; const N = +(process.argv[3] || 6000);
const b = await chromium.launch({ executablePath: bin, headless: true, args: ['--mute-audio'] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
async function run(variant) {
  const p = await ctx.newPage();
  await p.setContent('<!doctype html><html><head></head><body></body></html>');
  const t = await p.evaluate(async ({ N, variant }) => {
    const hex = n => '#' + n.toString(16).padStart(6, '0');
    const cols = []; let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let i = 0; i < N; i++) cols.push([hex((200 + Math.floor(rnd() * 55)) << 16 | (200 + Math.floor(rnd() * 55)) << 8 | (200 + Math.floor(rnd() * 55))), hex(Math.floor(rnd() * 90) << 16 | Math.floor(rnd() * 90) << 8 | Math.floor(rnd() * 90)), hex((170 + Math.floor(rnd() * 60)) << 16 | (170 + Math.floor(rnd() * 60)) << 8 | (170 + Math.floor(rnd() * 60)))]);
    // realistic: 60 design tokens on root, every element uses var() tokens (site's own CSS is var-based)
    const T = 60;
    let base = ':root{--pa:0.2;--pk:0.6;--pm:0.8;--tick:0;' + Array.from({ length: T }, (_, i) => `--b${i}:${cols[i][0]};--f${i}:${cols[i][1]};--d${i}:${cols[i][2]}`).join(';') + '}\n';
    base += cols.map((c, i) => `.e${i}{background-color:var(--b${i % T});color:var(--f${i % T});border:1px solid var(--d${i % T})}`).join('\n');
    const st = document.createElement('style'); st.textContent = base + '\nhtml.t *{outline-offset:0}'; document.head.append(st);
    const frag = document.createDocumentFragment();
    for (let i = 0; i < N; i++) { const d = document.createElement('div'); d.className = "e" + (i % 300); d.textContent = 'x' + i; d.style.cssText = 'display:inline-block;width:40px;height:14px;font:10px monospace;overflow:hidden'; frag.append(d); }
    document.body.append(frag); document.body.offsetHeight;
    const bgC = c => `oklch(from ${c} min(l, 0.2 + 0.6 * (1 - l) + 0.8 * c) calc(c * 0.8) h / alpha)`;
    const bgV = c => `oklch(from ${c} min(l, var(--pa) + var(--pk) * (1 - l) + var(--pm) * c) calc(c * 0.8) h / alpha)`;
    const fgC = c => `oklch(from ${c} max(l, 0.93 - 0.45 * l) min(c, 0.17) h / alpha)`;
    const bdC = c => `oklch(from ${c} calc(0.62 - 0.34 * l) calc(c * 0.8) h / alpha)`;
    let css = '';
    if (variant === 'rcs-var') css = cols.map((c, i) => `.e${i}{background-color:${bgC(`var(--b${i % T})`)};color:${fgC(`var(--f${i % T})`)};border-color:${bdC(`var(--d${i % T})`)}}`).join('\n');
    if (variant === 'rcs-var-varparam') css = cols.map((c, i) => `.e${i}{background-color:${bgV(`var(--b${i % T})`)};color:${fgC(`var(--f${i % T})`)};border-color:${bdC(`var(--d${i % T})`)}}`).join('\n');
    if (variant === 'companion') { // role companions on root computed once: use sites just var()
      css = ':root{' + Array.from({ length: T }, (_, i) => `--b${i}--dmbg:${bgC(`var(--b${i})`)};--f${i}--dmfg:${fgC(`var(--f${i})`)};--d${i}--dmbd:${bdC(`var(--d${i})`)}`).join(';') + '}\n' + cols.map((c, i) => `.e${i}{background-color:var(--b${i % T}--dmbg);color:var(--f${i % T}--dmfg);border-color:var(--d${i % T}--dmbd)}`).join('\n');
    }
    if (variant === 'registered') { // registered <color> companions: computed once at root, inherited as computed colors
      css = Array.from({ length: T }, (_, i) => `@property --b${i}--r{syntax:'<color>';inherits:true;initial-value:transparent}@property --f${i}--r{syntax:'<color>';inherits:true;initial-value:transparent}@property --d${i}--r{syntax:'<color>';inherits:true;initial-value:transparent}`).join('') + ':root{' + Array.from({ length: T }, (_, i) => `--b${i}--r:${bgC(`var(--b${i})`)};--f${i}--r:${fgC(`var(--f${i})`)};--d${i}--r:${bdC(`var(--d${i})`)}`).join(';') + '}\n' + cols.map((c, i) => `.e${i}{background-color:var(--b${i % T}--r);color:var(--f${i % T}--r);border-color:var(--d${i % T}--r)}`).join('\n');
    }

    if (variant === 'comp-literal-fallback' || variant === 'comp-literal-nofallback') {
      const probe = document.createElement('div'); document.body.append(probe); const pre = [];
      for (let i = 0; i < T; i++) { probe.style.backgroundColor = bgC(cols[i][0]); probe.style.color = fgC(cols[i][1]); probe.style.borderColor = bdC(cols[i][2]); const cs = getComputedStyle(probe); pre.push([cs.backgroundColor, cs.color, cs.borderTopColor]); }
      probe.remove();
      const fb = variant === 'comp-literal-fallback';
      css = ':root{' + pre.map((c, i) => `--b${i}--dmbg:${c[0]};--f${i}--dmfg:${c[1]};--d${i}--dmbd:${c[2]}`).join(';') + '}\n' + cols.map((c, i) => `.e${i}{background-color:var(--b${i % T}--dmbg${fb ? ',' + bgC(`var(--b${i % T})`) : ''});color:var(--f${i % T}--dmfg${fb ? ',' + fgC(`var(--f${i % T})`) : ''});border-color:var(--d${i % T}--dmbd${fb ? ',' + bdC(`var(--d${i % T})`) : ''})}`).join('\n');
    }
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const t0 = performance.now();
    const sh = new CSSStyleSheet(); sh.replaceSync(css); const t1 = performance.now();
    document.adoptedStyleSheets = [sh]; getComputedStyle(document.body.lastElementChild).color; document.body.offsetHeight; const t2 = performance.now();
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const med = a => a.sort((x, y) => x - y)[Math.floor(a.length / 2)];
    const full = []; for (let k = 0; k < 7; k++) { const a = performance.now(); document.documentElement.classList.toggle('t'); getComputedStyle(document.body.lastElementChild).color; document.body.offsetHeight; full.push(performance.now() - a); }
    const tick = []; for (let k = 0; k < 7; k++) { const a = performance.now(); document.documentElement.style.setProperty('--tick', String(k)); getComputedStyle(document.body.lastElementChild).color; document.body.offsetHeight; tick.push(performance.now() - a); }
    const tok = []; for (let k = 0; k < 7; k++) { const a = performance.now(); document.documentElement.style.setProperty('--b3', k % 2 ? '#ffffff' : '#fafafa'); getComputedStyle(document.body.lastElementChild).color; document.body.offsetHeight; tok.push(performance.now() - a); }
    return { variant, cssKB: Math.round(css.length / 1024), parse: +(t1 - t0).toFixed(1), apply: +(t2 - t1).toFixed(1), fullRecalc: +med(full).toFixed(1), rootVarTick: +med(tick).toFixed(1), tokenChange: +med(tok).toFixed(1), sample: getComputedStyle(document.querySelector('.e5')).backgroundColor };
  }, { N, variant });
  await p.close(); return t;
}
const rows = [];
for (const v of ['var-baseline','rcs-var','comp-literal-fallback','comp-literal-nofallback']) { const runs = []; for (let i = 0; i < 3; i++) runs.push(await run(v)); runs.sort((a, b) => a.rootVarTick - b.rootVarTick); rows.push(runs[1]); }
console.table(rows);
await b.close();

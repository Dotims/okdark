// contrast study on "designer" pairs + validation of the same-block pair rule
const BASE = { A: 0.182, K: 0.6, M: 0.5, BC: 0.8, T: 0.93, S: 0.3, FC: 0.17, FU: 10 };
const toLin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGam = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const clamp01 = (x) => Math.min(1, Math.max(0, x));
function rgb2oklch(r, g, b) { r = toLin(r / 255); g = toLin(g / 255); b = toLin(b / 255); const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b); const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s; return [L, Math.hypot(A, B), Math.atan2(B, A)]; }
function oklch2rgb(L, C, h) { const a = C * Math.cos(h), b = C * Math.sin(h); const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3; return [toGam(clamp01(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s)), toGam(clamp01(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s)), toGam(clamp01(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s))].map((x) => Math.round(x * 255)); }
const mk = (P) => ({
  bg(c) { const [L, C, h] = rgb2oklch(...c); let top = P.A + P.K * (1 - L) + P.M * C; if (P.CAP) top = Math.min(top, Math.max(P.CAP, 0)); const d = Math.max(0, L - top); return oklch2rgb(Math.min(L, top), C * (1 - Math.min(1 - P.BC, d)), h); },
  fg(c) { const [L, C, h] = rgb2oklch(...c); const low = P.T - P.S * L; const u = Math.max(0, L - low); return oklch2rgb(Math.max(L, low), Math.min(C, P.FC + P.FU * u), h); },
});
const lum = (c) => 0.2126 * toLin(c[0] / 255) + 0.7152 * toLin(c[1] / 255) + 0.0722 * toLin(c[2] / 255);
const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
let seed = 987654321; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff; const col = () => [Math.floor(rnd() * 256), Math.floor(rnd() * 256), Math.floor(rnd() * 256)];
// designer pairs: background random; text random with contrast >= 4.5 (both polarities as they occur)
const pairs = []; while (pairs.length < 60000) { const b = col(), f = col(); if (cr(f, b) >= 4.5) pairs.push([f, b]); }
// pair rule: keep bg', move fg' lightness until min(orig, 4.5) is met
function pairFix(E, f, b) { const b2 = E.bg(b); let f2 = E.fg(f); const want = Math.min(cr(f, b), 4.5); if (cr(f2, b2) >= want) return [f2, b2, 0];
  const [L, C, h] = rgb2oklch(...f2); let best = f2, bestC = cr(f2, b2);
  for (const dir of [1, -1]) for (let i = 1; i <= 40; i++) { const L2 = L + dir * i * 0.025; if (L2 < 0 || L2 > 1) break; const k = Math.max(0, 1 - i / 40); const c2 = oklch2rgb(L2, C * (dir > 0 ? Math.min(1, (1 - L2) * 6) : 1), h); const v = cr(c2, b2); if (v >= want) return [c2, b2, dir]; if (v > bestC) { bestC = v; best = c2; } }
  return [best, b2, 2]; }
function study(name, P) { const E = mk(P); let lt45 = 0, lt3 = 0, sum = 0, fixedFail = 0, fixedUsed = 0, flipped = 0; const cls = { light: [0, 0, 0], mid: [0, 0, 0], dark: [0, 0, 0] };
  for (const [f, b] of pairs) { const r2 = cr(E.fg(f), E.bg(b)); sum += Math.log(r2); if (r2 < 4.5) lt45++; if (r2 < 3) lt3++; const Lb = rgb2oklch(...b)[0]; const k = Lb >= 0.8 ? 'light' : Lb >= 0.55 ? 'mid' : 'dark'; cls[k][0]++; if (r2 < 4.5) cls[k][1]++; if (r2 < 3) cls[k][2]++;
    const [f3, b3, how] = pairFix(E, f, b); if (how) fixedUsed++; if (how === -1) flipped++; if (cr(f3, b3) < 4.5 - 1e-9) fixedFail++; }
  const pc = (x, n) => +(100 * x / n).toFixed(1); const n = pairs.length;
  console.log(name.padEnd(26), 'below4.5:', String(pc(lt45, n)).padStart(5) + '%', ' below3:', String(pc(lt3, n)).padStart(5) + '%', ' geoMean:', Math.exp(sum / n).toFixed(2), ' | bgLight(L>=.8):', pc(cls.light[1], cls.light[0]) + '/' + pc(cls.light[2], cls.light[0]), ' bgMid:', pc(cls.mid[1], cls.mid[0]) + '/' + pc(cls.mid[2], cls.mid[0]), ' bgDark:', pc(cls.dark[1], cls.dark[0]) + '/' + pc(cls.dark[2], cls.dark[0]), ' | pairRule used:', pc(fixedUsed, n) + '%', 'flipped to dark text:', pc(flipped, n) + '%', 'still<4.5:', fixedFail); }
console.log('pairs:', pairs.length, '(all >= 4.5 before). columns per class = % below 4.5 / % below 3');
study('defaults (M 0.5, S 0.3)', BASE);
study('old (M 0.8, S 0.45)', { ...BASE, M: 0.8, S: 0.45 });
study('M 0.5, S 0.45', { ...BASE, S: 0.45 });
study('M 0.3, S 0.3', { ...BASE, M: 0.3 });
// named real-world pairs
const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)); const E = mk(BASE);
const named = [['#000000', '#ffffff', 'black on white'], ['#212529', '#f8f9fa', 'bootstrap body on light'], ['#6c757d', '#ffffff', 'muted on white'], ['#0d6efd', '#ffffff', 'link blue on white'], ['#ffffff', '#0d6efd', 'white on bs primary'], ['#000000', '#ffc107', 'black on amber'], ['#ffffff', '#198754', 'white on bs success'], ['#ffffff', '#dc3545', 'white on bs danger'], ['#000000', '#0dcaf0', 'black on bs info'], ['#664d03', '#fff3cd', 'bs alert warning'], ['#58151c', '#f8d7da', 'bs alert danger'], ['#0a3622', '#d1e7dd', 'bs alert success'], ['#333333', '#ff00ff', 'dark grey on magenta'], ['#000000', '#ff0000', 'black on red'], ['#333333', '#ff0000', 'dark grey on red'], ['#930710', '#07e508', 'dark red on lime'], ['#000080', '#ffff00', 'navy on yellow'], ['#ffff00', '#000080', 'yellow on navy'], ['#800000', '#ffe4c4', 'maroon on bisque'], ['#ffffff', '#ff8800', 'white on orange'], ['#000000', '#00ff00', 'black on lime'], ['#444444', '#90ee90', 'grey on lightgreen'], ['#555555', '#dddddd', 'grey on light grey'], ['#ffffff', '#808080', 'white on mid grey'], ['#000000', '#808080', 'black on mid grey']];
console.log('\nnamed pairs (current params): before -> after -> after pair rule');
for (const [f, b, n] of named) { const F = hex(f), B = hex(b); const [f3, b3, how] = pairFix(E, F, B); console.log(n.padEnd(26), cr(F, B).toFixed(2).padStart(6), '->', cr(E.fg(F), E.bg(B)).toFixed(2).padStart(6), '->', cr(f3, b3).toFixed(2).padStart(6), how ? (how === -1 ? '(dark text)' : how === 2 ? '(best effort)' : '(lighter text)') : '', ' bg', `rgb(${E.bg(B)})`, 'fg', `rgb(${f3})`); }

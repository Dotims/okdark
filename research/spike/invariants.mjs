// numeric check of the invariants claimed in docs/COLOR.md
const P = { A: 0.182, K: 0.6, M: 0.5, BC: 0.8, T: 0.93, S: 0.3, FC: 0.17, FU: 10, B0: 0.62, B1: 0.34, DC: 0.8, BW: 10 };
const toLin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGam = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const clamp01 = (x) => Math.min(1, Math.max(0, x));
function rgb2oklch(r, g, b) { r = toLin(r); g = toLin(g); b = toLin(b); const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b); const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s; return [L, Math.hypot(A, B), Math.atan2(B, A)]; }
function oklch2rgb(L, C, h) { const a = C * Math.cos(h), b = C * Math.sin(h); const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3; return [toGam(clamp01(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s)), toGam(clamp01(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s)), toGam(clamp01(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s))]; }
const ROLE = {
  bg([L, C, h]) { const top = P.A + P.K * (1 - L) + P.M * C; const d = Math.max(0, L - top); return [Math.min(L, top), C * (1 - Math.min(1 - P.BC, d)), h]; },
  fg([L, C, h]) { const low = P.T - P.S * L; const u = Math.max(0, L - low); return [Math.max(L, low), Math.min(C, P.FC + P.FU * u), h]; },
  bd([L, C, h]) { const inv = P.B0 - P.B1 * L; const top = P.A + P.K * (1 - L) + P.M * C; const w = Math.min(1, C * P.BW); const d = Math.max(0, L - top); return [inv + w * Math.max(0, Math.min(L, top) - inv), C * (P.DC + w * (1 - Math.min(1 - P.BC, d) - P.DC)), h]; },
};
const byte = (x) => Math.round(x * 255);
const apply = (rgb, role) => oklch2rgb(...ROLE[role](rgb2oklch(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255))).map(byte);
const lum = (rgb) => { const [r, g, b] = rgb.map((v) => toLin(v / 255)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff; const col = () => [Math.floor(rnd() * 256), Math.floor(rnd() * 256), Math.floor(rnd() * 256)];
const N = 200000; const out = {};
// identity
let idBg = 0, idBgBad = 0, idFg = 0, idFgBad = 0, maxBgL = 0, minFgL = 1, idemBg = 0, idemFg = 0, idemBgMax = 0, idemFgMax = 0;
for (let i = 0; i < N; i++) { const c = col(); const [L, C] = rgb2oklch(c[0] / 255, c[1] / 255, c[2] / 255);
  const b = apply(c, 'bg'), f = apply(c, 'fg');
  if (L <= P.A + P.K * (1 - L) + P.M * C) { idBg++; if (b.some((v, k) => v !== c[k])) idBgBad++; }
  const low = P.T - P.S * L; if (L >= low && C <= P.FC + P.FU * (L - low)) { idFg++; if (f.some((v, k) => v !== c[k])) idFgBad++; }
  maxBgL = Math.max(maxBgL, ROLE.bg(rgb2oklch(c[0] / 255, c[1] / 255, c[2] / 255))[0]); minFgL = Math.min(minFgL, ROLE.fg(rgb2oklch(c[0] / 255, c[1] / 255, c[2] / 255))[0]);
  const b2 = apply(b, 'bg'), f2 = apply(f, 'fg'); const db = Math.max(...b2.map((v, k) => Math.abs(v - b[k]))), df = Math.max(...f2.map((v, k) => Math.abs(v - f[k])));
  if (db > 1) idemBg++; if (df > 1) idemFg++; idemBgMax = Math.max(idemBgMax, db); idemFgMax = Math.max(idemFgMax, df); }
out.identity = { bgUnchangedCases: idBg, bgNotBitIdentical: idBgBad, fgUnchangedCases: idFg, fgNotBitIdentical: idFgBad };
out.bounds = { maxBgLightness: +maxBgL.toFixed(4), minFgLightness: +minFgL.toFixed(4) };
out.idempotence = { bgOver1: idemBg, bgMaxDiff: idemBgMax, fgOver1: idemFg, fgMaxDiff: idemFgMax, of: N };
// contrast: dark text on lighter background
let pairs = 0, below = 0, worst = 9, worstCase = null, below3 = 0, origOk = 0, newFailOk = 0; const hist = {};
for (let i = 0; i < N; i++) { const fg = col(), bg = col(); if (lum(fg) >= lum(bg)) continue; const r = contrast(fg, bg); if (r < 1.5) continue; pairs++;
  const r2 = contrast(apply(fg, 'fg'), apply(bg, 'bg')); const need = Math.min(r, 4.5); const q = r2 / need; if (q < 1) { below++; if (q < worst) { worst = q; worstCase = { fg, bg, before: +r.toFixed(2), after: +r2.toFixed(2) }; } }
  if (r >= 4.5) { origOk++; if (r2 < 4.5) newFailOk++; if (r2 < 3) below3++; } }
out.contrastDarkOnLight = { pairs, belowMinOfOriginalAnd4_5: below, share: +(below / pairs).toFixed(4), worstRatioToTarget: +worst.toFixed(3), worstCase, originallyAtLeast4_5: origOk, ofThoseNowBelow4_5: newFailOk, ofThoseNowBelow3: below3 };
// light text on darker background (already dark designs, buttons)
let p2 = 0, b2 = 0, w2 = 9, wc2 = null, ok2 = 0, f2 = 0, f3 = 0;
for (let i = 0; i < N; i++) { const fg = col(), bg = col(); if (lum(fg) <= lum(bg)) continue; const r = contrast(fg, bg); if (r < 1.5) continue; p2++;
  const r2 = contrast(apply(fg, 'fg'), apply(bg, 'bg')); const need = Math.min(r, 4.5); const q = r2 / need; if (q < 1) { b2++; if (q < w2) { w2 = q; wc2 = { fg, bg, before: +r.toFixed(2), after: +r2.toFixed(2) }; } } if (r >= 4.5) { ok2++; if (r2 < 4.5) f2++; if (r2 < 3) f3++; } }
out.contrastLightOnDark = { pairs: p2, belowMinOfOriginalAnd4_5: b2, share: +(b2 / p2).toFixed(4), worstRatioToTarget: +w2.toFixed(3), worstCase: wc2, originallyAtLeast4_5: ok2, ofThoseNowBelow4_5: f2, ofThoseNowBelow3: f3 };
// border role: lightness range, and where it equals the background role (vivid borders keep up with vivid fills)
let minBdL = 1, maxBdL = 0, vivid = 0, vividSame = 0, vividLower = 0, grey = 0, greyInv = 0;
for (let i = 0; i < N; i++) { const c = col(); const lch = rgb2oklch(c[0] / 255, c[1] / 255, c[2] / 255); const [L, C] = lch; const d = ROLE.bd(lch), b = ROLE.bg(lch);
  minBdL = Math.min(minBdL, d[0]); maxBdL = Math.max(maxBdL, d[0]);
  if (C >= 1 / P.BW) { vivid++; if (d[0] < b[0] - 1e-9) vividLower++; if (b[0] >= P.B0 - P.B1 * L && apply(c, 'bd').every((v, k) => v === apply(c, 'bg')[k])) vividSame++; } }
for (let v = 0; v < 256; v++) { grey++; const lch = rgb2oklch(v / 255, v / 255, v / 255); if (Math.abs(ROLE.bd(lch)[0] - (P.B0 - P.B1 * lch[0])) < 1e-6) greyInv++; }
out.border = { minLightness: +minBdL.toFixed(4), maxLightness: +maxBdL.toFixed(4), vividColours: vivid, vividDarkerThanBackgroundRole: vividLower, vividIdenticalToBackgroundRole: vividSame, greys: grey, greysOnTheInvertedLine: greyInv };
// continuity: how far a step of 0.001 in L or in C moves the result (OKLCH, before the sRGB clip), and that hue passes through
const cont = {}; let hueMoved = 0;
for (const role of ['bg', 'fg', 'bd']) { let dLL = 0, dLC = 0, dCL = 0, dCC = 0;
  for (let i = 0; i < N; i++) { const c = col(); const [L, C, h] = rgb2oklch(c[0] / 255, c[1] / 255, c[2] / 255); const o = ROLE[role]([L, C, h]), a = ROLE[role]([L + 0.001, C, h]), b = ROLE[role]([L, C + 0.001, h]);
    dLL = Math.max(dLL, Math.abs(a[0] - o[0])); dLC = Math.max(dLC, Math.abs(a[1] - o[1])); dCL = Math.max(dCL, Math.abs(b[0] - o[0])); dCC = Math.max(dCC, Math.abs(b[1] - o[1])); if (o[2] !== h) hueMoved++; }
  cont[role] = { stepInL_movesL: +dLL.toFixed(5), stepInL_movesC: +dLC.toFixed(5), stepInC_movesL: +dCL.toFixed(5), stepInC_movesC: +dCC.toFixed(5) }; }
out.continuity = { step: 0.001, ...cont, hueChangedByARole: hueMoved };
console.log(JSON.stringify(out, null, 1));

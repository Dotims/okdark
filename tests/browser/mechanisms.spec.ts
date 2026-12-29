import { expect, test } from '@playwright/test';
import { engineSource, pageUrl } from './engine.ts';

type Check = { name: string; pass: boolean; got: string; want: string };

test.use({ viewport: { width: 900, height: 900 }, colorScheme: 'dark' });

/** Runs in the page after the engine was applied. `before` is the outerHTML from before that. */
const runChecks = (before: string): Check[] => {
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const px = (color: string | null) => {
    cv.clearRect(0, 0, 1, 1);
    cv.fillStyle = '#000';
    cv.fillStyle = color!;
    cv.fillRect(0, 0, 1, 1);
    return [...cv.getImageData(0, 0, 1, 1).data];
  };
  const read = (id: string, prop: string, pseudo?: string) =>
    getComputedStyle(document.getElementById(id)!, pseudo).getPropertyValue(prop);
  const cs = (id: string, prop: string) => read(id, prop);
  const after = (id: string, prop: string) => read(id, prop, '::after');
  const near = (a: number[], b: number[], tol = 2) => a.every((x, i) => Math.abs(x - b[i]!) <= tol);
  const first = (value: string) =>
    /rgba?\([^)]*\)|oklch\([^)]*\)|color\([^)]*\)/.exec(value)?.[0] ?? 'rgba(1,2,3,0.5)';
  const L = (text: string, role: DmRole) => window.__dmLiteral(text, role)!;
  const mirrors = window.__dmMirrorTexts.join('\n');

  const out: Check[] = [];
  const t = (name: string, pass: boolean, got = '', want = '') =>
    out.push({ name, pass, got: got.slice(0, 200), want: want.slice(0, 80) });
  const eq = (name: string, id: string, prop: string, src: string, role: DmRole, tol?: number) => {
    const got = cs(id, prop);
    t(name, near(px(first(got)), px(L(src, role)), tol), got, L(src, role));
  };
  const same = (id: string, src: string, role: DmRole = 'fg', prop = 'color') =>
    near(px(first(cs(id, prop))), px(L(src, role)));
  const svgOf = (id: string) => {
    const value = cs(id, 'background-image');
    const body = /url\("data:image\/svg\+xml[^,]*,([^"]*)"\)/.exec(value)?.[1];
    try {
      return body === undefined ? value : decodeURIComponent(body);
    } catch {
      return value;
    }
  };

  eq('T1 literal background', 't1', 'background-color', '#fff', 'bg');
  eq('T1 literal text', 't1', 'color', '#000', 'fg');
  eq('T1 literal border', 't1', 'border-top-color', '#ddd', 'bd');
  eq('T2 variable as background', 't2', 'background-color', '#fff', 'bg');
  eq('T2 variable as text', 't2', 'color', '#111', 'fg');
  t(
    'T2 literal companion keeps rgb() serialisation',
    cs('t2', 'background-color').startsWith('rgb('),
    cs('t2', 'background-color'),
    'rgb(...)',
  );
  eq('T3 background: var(colour)', 't3', 'background-color', '#fff', 'bg');
  eq('T3b background: var(gradient) stops', 't3b', 'background-image', '#fff', 'bg');
  t(
    'T3b colour stays transparent',
    px(cs('t3b', 'background-color'))[3] === 0,
    cs('t3b', 'background-color'),
    'transparent',
  );
  eq('T4 background: var(colour + image) colour', 't4', 'background-color', '#fff', 'bg');
  t(
    'T4 image kept',
    cs('t4', 'background-image').includes('url('),
    cs('t4', 'background-image'),
    'url(...)',
  );
  t(
    'T5 background: var(image only) image kept',
    cs('t5', 'background-image').includes('url('),
    cs('t5', 'background-image'),
    'url(...)',
  );
  t(
    'T6 sprite position not reset',
    cs('t6', 'background-position') === '-20px 0px' &&
      cs('t6', 'background-image').includes('url('),
    cs('t6', 'background-position'),
    '-20px 0px',
  );
  eq('T7 gradient with variable stop', 't7', 'background-image', '#fff', 'bg');
  {
    const got = px(cs('t8', 'background-color'));
    t(
      'T8 rgb(var(--triplet) / .5)',
      near(got.slice(0, 3), px(L('#fff', 'bg')).slice(0, 3), 4) && Math.abs(got[3]! - 128) <= 2,
      cs('t8', 'background-color'),
      'dark, alpha .5',
    );
  }
  eq('T9 Tailwind alpha variable', 't9', 'background-color', '#fff', 'bg');
  t(
    'T9 uses the literal fast path',
    /rgb\(\d+ \d+ \d+ \/ var\(--tw-bg-opacity\)\)/.test(mirrors) &&
      !mirrors.includes('from rgb(255 255 255 / var(--tw-bg-opacity))'),
    /\.t9\{[^}]*\}/.exec(mirrors)?.[0],
    'rgb(r g b / var())',
  );
  eq('T10 inset white shadow', 't10', 'box-shadow', '#fff', 'bg');
  t(
    'T10b dark shadow untouched',
    near(px(first(cs('t10b', 'box-shadow'))), px('rgba(0,0,0,.3)'), 3),
    cs('t10b', 'box-shadow'),
    'rgba(0,0,0,.3)',
  );
  eq('T10c shadow from variable', 't10c', 'box-shadow', '#fff', 'bg');
  {
    const [r, g, b] = px(cs('t11', 'background-color'));
    t(
      'T11 keyframes mirrored, other properties kept',
      r! + g! + b! < 160 && cs('t11', 'transform').startsWith('matrix(1.5'),
      `${cs('t11', 'background-color')} ${cs('t11', 'transform')}`,
      'dark + matrix(1.5, ...)',
    );
  }
  eq('T12 cascade layers', 't12', 'background-color', '#ff0', 'bg');
  eq('T13 !important order', 't13', 'background-color', '#fff', 'bg');
  eq('T14 inline style background', 't14', 'background-color', '#fff', 'bg');
  eq('T14 inline style text', 't14', 'color', '#000', 'fg');
  eq('T15 bgcolor attribute', 't15', 'background-color', '#ffffff', 'bg');
  t(
    'T16 default SVG fill follows text colour',
    near(px(cs('p1', 'fill')), px(cs('s1', 'color'))),
    cs('p1', 'fill'),
    cs('s1', 'color'),
  );
  t('T16 fill="none" icon stays unfilled', cs('p2', 'fill') === 'none', cs('p2', 'fill'), 'none');
  eq('T16 inherited fill wins over default', 'p3', 'fill', '#ff0000', 'fg');
  eq('T16 fill attribute black', 'p4', 'fill', '#000000', 'fg');
  eq('T16 fill attribute white stays', 'p5', 'fill', '#ffffff', 'fg');
  eq('T17 gradient text gets ink colours', 't17', 'background-image', '#111', 'fg');
  eq('T17b plain gradient keeps background role', 't17b', 'background-image', '#111', 'bg');
  eq('T17c toggle does not leak to children', 't17c', 'background-image', '#111', 'bg');
  t(
    'T18 color-scheme: light flipped',
    cs('t18', 'color-scheme') === 'dark',
    cs('t18', 'color-scheme'),
    'dark',
  );
  t('T19 print-only rules skipped', !/\.t19\s*\{/.test(mirrors));
  t(
    'T20 dark colours untouched',
    near(px(cs('t20', 'background-color')), px('#101418'), 1) &&
      near(px(cs('t20', 'color')), px('#e6e6e6'), 1),
    `${cs('t20', 'background-color')} ${cs('t20', 'color')}`,
    '#101418 #e6e6e6',
  );
  eq('T21 nesting', 't21', 'background-color', '#fff', 'bg');
  eq('T21b @supports + @container', 't21b', 'color', '#000', 'fg');
  eq('T22 @property initial value', 't22', 'background-color', '#fff', 'bg');
  eq('T23 border: 1px solid var()', 't23', 'border-top-color', '#ddd', 'bd');
  eq('T23b border: var(whole shorthand)', 't23b', 'border-top-color', '#ddd', 'bd');
  t(
    'T24 transparent kept',
    px(cs('t24', 'background-color'))[3] === 0,
    cs('t24', 'background-color'),
    'transparent',
  );
  eq('T25 variable alias chain', 't25', 'background-color', '#fff', 'bg');
  t(
    'T25 alias keeps rgb()',
    cs('t25', 'background-color').startsWith('rgb('),
    cs('t25', 'background-color'),
    'rgb(...)',
  );
  eq('T26 background: var() no-repeat', 't26', 'background-color', '#fff', 'bg');
  eq('T27 oklch() literal', 't27', 'color', 'oklch(0.2 0.1 250)', 'fg');
  eq('T27 hsl() literal', 't27', 'background-color', 'hsl(210 40% 98%)', 'bg');
  eq('T28 color-mix() with variable', 't28', 'background-color', '#808080', 'bg', 3);
  eq('T29 var() fallback only', 't29', 'background-color', '#fff', 'bg');
  {
    const got = after('t32', 'background-image');
    const stops = got.match(/(rgba?\([^)]*\)|oklch\([^)]*\))/g) ?? [];
    t(
      'T32 shorthand lost by CSSOM, recovered from source (gradient)',
      stops.length === 2 && near(px(stops[1]!), px(L('#fff', 'bg'))),
      got,
      L('#fff', 'bg'),
    );
  }
  eq('T33 lost border shorthand recovered', 't33', 'border-left-color', '#ddd', 'bd');
  eq('T34 lost background shorthand recovered', 't34', 'background-color', '#fff', 'bg');
  eq(
    'T35 recovered shorthand does not override explicit longhand',
    't35',
    'border-bottom-color',
    '#000',
    'bd',
  );
  eq('T35 other sides recovered', 't35', 'border-top-color', '#ddd', 'bd');

  t(
    'T36 data URI SVG: dark arrow becomes light',
    svgOf('t36').includes(L('#343a40', 'fg')),
    svgOf('t36'),
    L('#343a40', 'fg'),
  );
  t(
    'T36 arrow position kept',
    cs('t36', 'background-position') === '100% 50%' &&
      cs('t36', 'background-repeat') === 'no-repeat',
    `${cs('t36', 'background-position')} ${cs('t36', 'background-repeat')}`,
    '100% 50% no-repeat',
  );
  eq('T36 background under the arrow', 't36', 'background-color', '#fff', 'bg');
  t(
    'T36b white check mark stays white',
    svgOf('t36b').includes(L('#fff', 'fg')),
    svgOf('t36b'),
    L('#fff', 'fg'),
  );
  t(
    'T36c base64 SVG held by a variable',
    svgOf('t36c').includes(L('#343a40', 'fg')),
    svgOf('t36c'),
    L('#343a40', 'fg'),
  );
  eq('T37 mask icon: background colour is ink', 't37', 'background-color', '#222', 'fg');
  eq(
    'T37b same colour without a mask stays a background',
    't37b',
    'background-color',
    '#222',
    'bg',
  );
  t(
    'T36d data URI SVG with more than 3 colours is left alone',
    svgOf('t36d').includes('#ed2939') && svgOf('t36d').includes('#222222'),
    svgOf('t36d'),
    'original colours',
  );

  eq(
    'T38 border equal to the own background continues it',
    't38',
    'border-top-color',
    '#212529',
    'bg',
  );
  eq(
    'T38b border equal to the own text colour is ink',
    't38b',
    'border-top-color',
    '#343a40',
    'fg',
  );
  t(
    'T38c border on an own background that stays is kept',
    cs('t38c', 'border-top-color') === 'rgb(255, 255, 255)',
    cs('t38c', 'border-top-color'),
    'rgb(255, 255, 255)',
  );
  eq('T39 rotated border (tick, chevron) is ink', 't39', 'border-bottom-color', '#333', 'fg');
  eq(
    'T39b the same border without rotation is a border',
    't39b',
    'border-bottom-color',
    '#333',
    'bd',
  );
  t(
    'T40 arrow of ::after equals a black bubble',
    near(px(after('t40', 'border-top-color')), px(cs('t40', 'background-color')), 0),
    after('t40', 'border-top-color'),
    cs('t40', 'background-color'),
  );
  t(
    'T40b arrow of ::after equals a white bubble',
    near(px(after('t40b', 'border-top-color')), px(cs('t40b', 'background-color')), 0) &&
      near(px(cs('t40b', 'background-color')), px(L('#fff', 'bg'))),
    after('t40b', 'border-top-color'),
    cs('t40b', 'background-color'),
  );
  t(
    'T41 line inside a surface that stays is kept',
    cs('t41', 'border-top-color') === 'rgb(255, 255, 255)',
    cs('t41', 'border-top-color'),
    'rgb(255, 255, 255)',
  );
  t(
    'T41 dot inside a surface that stays is kept',
    cs('t41d', 'background-color') === 'rgb(255, 255, 255)',
    cs('t41d', 'background-color'),
    'rgb(255, 255, 255)',
  );
  eq('T41b line inside a surface that flips is a border', 't41b', 'border-top-color', '#fff', 'bd');
  eq('T42 thin shape: background is a line', 't42', 'background-color', '#333', 'bd');
  eq(
    'T42b the same colour on a tall box is a background',
    't42b',
    'background-color',
    '#333',
    'bg',
  );
  eq('T43 vivid border equals a vivid fill', 't43', 'border-top-color', '#0d6efd', 'bg');
  t(
    'T43 vivid border role equals background role',
    L('#0d6efd', 'bd') === L('#0d6efd', 'bg') &&
      L('#dc3545', 'bd') === L('#dc3545', 'bg') &&
      L('#888888', 'bd') !== L('#888888', 'bg'),
    `${L('#0d6efd', 'bd')} ${L('#dc3545', 'bd')}`,
    `${L('#0d6efd', 'bg')} ${L('#dc3545', 'bg')}`,
  );
  t(
    'T44 variable named as a background continues a surface',
    near(px(cs('t44', 'border-top-color')), [0, 0, 0, 255], 1),
    cs('t44', 'border-top-color'),
    'rgb(0, 0, 0)',
  );
  eq('T44b any other variable is a border', 't44b', 'border-top-color', '#000', 'bd');
  eq(
    'T39c rotated box with its own background keeps a border',
    't39c',
    'border-top-color',
    '#ddd',
    'bd',
  );
  eq(
    'T42c thin shape that repeats its text colour is still a line',
    't42c',
    'background-color',
    '#ccc',
    'bd',
  );
  t(
    'T40c surface found without the trailing pseudo-class',
    near(px(after('t40c', 'border-top-color')), [0, 0, 0, 255], 0),
    after('t40c', 'border-top-color'),
    'rgb(0, 0, 0)',
  );
  t(
    'T41c a background inside a feature query does not define the surface',
    cs('t41c', 'border-top-color') === 'rgb(255, 255, 255)',
    cs('t41c', 'border-top-color'),
    'rgb(255, 255, 255)',
  );

  t(
    'T36e data URI SVG without any paint gets a light fill on its root',
    svgOf('t36e').includes(`<svg fill="${L('#000', 'fg')}"`),
    svgOf('t36e'),
    `<svg fill="${L('#000', 'fg')}"`,
  );
  t(
    'T36f currentColor inside a data URI SVG is black, so it becomes light',
    svgOf('t36f').includes(`stroke='${L('#000', 'fg')}'`) && svgOf('t36f').includes("fill='none'"),
    svgOf('t36f'),
    L('#000', 'fg'),
  );
  t(
    'T36g data URI icon inside a var() background shorthand',
    svgOf('t36g').includes(L('#343a40', 'fg')),
    svgOf('t36g'),
    L('#343a40', 'fg'),
  );
  eq('T36g colour of that shorthand', 't36g', 'background-color', '#fff', 'bg');
  t(
    'T36g position of that shorthand kept',
    cs('t36g', 'background-position') === '100% 50%',
    cs('t36g', 'background-position'),
    '100% 50%',
  );
  t(
    'T36h data URI SVG more than 3 times wider than high is left alone',
    svgOf('t36h').includes('#212529'),
    svgOf('t36h'),
    'original colour',
  );
  t(
    'T38d the same selector with a background in another block is the own background',
    cs('t38d', 'border-top-color') === 'rgb(255, 255, 255)',
    cs('t38d', 'border-top-color'),
    'rgb(255, 255, 255)',
  );
  t(
    'T36i dark badge with a white glyph: the badge becomes light, the glyph dark',
    svgOf('t36i').includes(`fill='${L('#212529', 'fg')}'`) &&
      svgOf('t36i').includes(`fill='${L('#fff', 'bg')}'`),
    svgOf('t36i'),
    `${L('#212529', 'fg')} and ${L('#fff', 'bg')}`,
  );
  t(
    'T36j a translucent dark paint does not flip the white glyph',
    svgOf('t36j').includes(`fill='${L('#fff', 'fg')}'`) && !svgOf('t36j').includes(L('#fff', 'bg')),
    svgOf('t36j'),
    L('#fff', 'fg'),
  );
  t(
    'T36k white plate with a glyph that names no paint: plate dark, glyph light',
    svgOf('t36k').includes(`<svg fill="${L('#000', 'fg')}"`) &&
      svgOf('t36k').includes(`fill='${L('#fff', 'bg')}'`),
    svgOf('t36k'),
    `root fill ${L('#000', 'fg')}, plate ${L('#fff', 'bg')}`,
  );
  t(
    'T36l paints inside a mask stay, and no fill is added to the root',
    svgOf('t36l').includes("fill='#000'") &&
      svgOf('t36l').includes("fill='#fff'") &&
      svgOf('t36l').includes(`fill='${L('#343a40', 'fg')}'`) &&
      !svgOf('t36l').includes('<svg fill='),
    svgOf('t36l'),
    `mask paints kept, ${L('#343a40', 'fg')}`,
  );

  eq(
    'T14c a page rule with !important still beats the inline style',
    't14c',
    'color',
    '#ff0000',
    'fg',
  );
  eq('T19b @media not print is mirrored', 't19b', 'background-color', '#fff', 'bg');
  eq(
    'T19c a media list with one screen query is mirrored',
    't19c',
    'background-color',
    '#fff',
    'bg',
  );
  t('T19d @media only print is skipped', !mirrors.includes('t19d'));
  t(
    'T18b color-scheme: inherit is copied, so it still beats an earlier mirrored value',
    cs('t18b', 'color-scheme') === 'dark' && /\.t18b\s*\{\s*color-scheme:\s*inherit/.test(mirrors),
    cs('t18b', 'color-scheme'),
    'inherit in the mirror',
  );
  eq('T45 @scope with a prelude is mirrored', 't45', 'background-color', '#fff', 'bg');
  t(
    'T45b @scope without a prelude is not mirrored and is counted (limit L2)',
    cs('t45b', 'background-color') === 'rgb(255, 255, 255)' && window.__dmStats.unscoped === 1,
    `${cs('t45b', 'background-color')} unscoped ${window.__dmStats.unscoped}`,
    'rgb(255, 255, 255) unscoped 1',
  );

  // hostile text: each rule keeps to itself
  t(
    'T46 an inline style with a form feed gets its rule and adds no rule of its own',
    same('t46', '#333') && same('t46p', '#343a40') && same('t46n', '#343a41'),
    `${cs('t46', 'color')} probe ${cs('t46p', 'color')} next ${cs('t46n', 'color')}`,
    `${L('#333', 'fg')} probe ${L('#343a40', 'fg')}`,
  );
  eq('T46b an inline style with a carriage return gets its rule', 't46b', 'color', '#343a40', 'fg');
  eq(
    'T46c a presentational attribute with a form feed gets its rule',
    't46c',
    'background-color',
    '#ffffff',
    'bg',
  );
  eq(
    'T47 url() with an escaped quote stays one string: the rule after it is mirrored',
    't47',
    'color',
    '#343a40',
    'fg',
  );
  t(
    'T47b the argument of url() is unescaped before it is resolved',
    cs('t47b', '--t47b--dmbgi').includes('/image.png")'),
    cs('t47b', '--t47b--dmbgi'),
    '.../image.png")',
  );
  t(
    'T48 an escaped space at the end of a custom property stays whole',
    // a colour that stays is written the way the page has written it
    ['#fff', L('#fff', 'fg')].some((text) => cs('t48', '--t48--dmfg').trim().startsWith(text)) &&
      same('t48', '#343a40'),
    JSON.stringify(cs('t48', '--t48--dmfg')),
    `${L('#fff', 'fg')} \\ `,
  );
  eq(
    'T49 text inside a string is never read as a lost declaration',
    't49',
    'border-right-color',
    '#0d6efd',
    'bd',
  );
  t(
    'T49b a lost declaration is written only when its text is whole',
    same('t49p', '#343a40') && same('t49n', '#343a40'),
    `probe ${cs('t49p', 'color')} next ${cs('t49n', 'color')}`,
    L('#343a40', 'fg'),
  );
  t(
    'T50 a custom property name is written escaped',
    same('t50p', '#343a40') && same('t50', '#343a40'),
    `probe ${cs('t50p', 'color')} next ${cs('t50', 'color')}`,
    L('#343a40', 'fg'),
  );
  t(
    'T51 raw text that ends open is not written and is counted',
    same('t51', '#343a40') && window.__dmStats.unclosed === 4,
    `${cs('t51', 'color')} unclosed ${window.__dmStats.unclosed}`,
    `${L('#343a40', 'fg')} unclosed 4 (T51, T54, T55, T56)`,
  );
  t(
    'T52 a declaration the browser refused is never recovered from the source',
    same('t52p', '#343a40') && same('t52', '#343a40'),
    `probe ${cs('t52p', 'color')} next ${cs('t52', 'color')}`,
    L('#343a40', 'fg'),
  );
  t(
    'T53 the name of a registered property is written escaped',
    same('t53p', '#343a40') && same('t53', '#fff', 'bg', 'background-color'),
    `probe ${cs('t53p', 'color')} background ${cs('t53', 'background-color')}`,
    `${L('#343a40', 'fg')} background ${L('#fff', 'bg')}`,
  );
  t(
    'T54 a value that ends open inside env() is not written: the next inline rule is mirrored',
    same('t54n', '#343a42') && same('t54', '#333'),
    `${cs('t54', 'color')} next ${cs('t54n', 'color')}`,
    `${L('#333', 'fg')} next ${L('#343a42', 'fg')}`,
  );
  eq(
    'T55 a keyframe whose last declaration ends open keeps its closed declarations',
    't55',
    'color',
    '#343a40',
    'fg',
  );
  t(
    'T56 a <!-- before url( is a token of its own: text that ends open behind it is not written',
    same('t56n', '#343a43') && same('t56', '#333'),
    `${cs('t56', 'color')} next ${cs('t56n', 'color')}`,
    `${L('#333', 'fg')} next ${L('#343a43', 'fg')}`,
  );
  t('T30 no DOM changes', document.documentElement.outerHTML === before);
  return out;
};

test('118 mechanism checks', async ({ page }) => {
  await page.goto(pageUrl('mechanisms.html'));
  const before = await page.evaluate(() => document.documentElement.outerHTML);
  await page.evaluate(await engineSource());
  const applied = await page.evaluate(() => window.__dmApply([]));
  const checks = await page.evaluate(runChecks, before);

  await page.emulateMedia({ media: 'print' });
  const printed = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  checks.push({
    name: 'T31 printing keeps the original colours',
    pass: printed === 'rgb(255, 255, 255)',
    got: printed,
    want: 'rgb(255, 255, 255)',
  });

  const failed = checks.filter(({ pass }) => !pass);
  const report = failed.map(({ name, got, want }) => `${name}\n  got:  ${got}\n  want: ${want}`);
  console.log(`${checks.length - failed.length} of ${checks.length}`, applied.stats);
  expect(report, `${failed.length} of ${checks.length} checks fail`).toEqual([]);
  expect(new Set(checks.map(({ name }) => name)).size, 'checks that ran').toBe(118);
  expect(applied.errors).toEqual([]);
  expect(applied.stats).toMatchObject({ unclosed: 4, asked: 4 });
});

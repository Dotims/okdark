// The text of huge.css: 20 000 style rules, one on each line, the same every time.
// In 1000 of them is about what the 18 000 rules of github.com have: 340 definitions of custom properties with a
// colour, 240 with a var(), 1280 var() in all, 330 declarations of a colour, 1550 other ones, 50 characters of selector
// for each rule, and 3 of 4 rules without a colour.
const RULES = 20_000;

/** Numbers from 0 to 1 that depend on the seed and on nothing else (mulberry32). */
export function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** Colours whose channels are at least `from` and less than `from + range`. */
export const colours = (next) => (from, range) =>
  `#${[0, 0, 0].map(() => (from + Math.floor(next() * range)).toString(16).padStart(2, '0')).join('')}`;

const next = random(54);
const colour = colours(next);
const below = (n) => Math.floor(next() * n);
const pick = (list) => list[below(list.length)];

const HUES = 'neutral blue green yellow orange red purple pink coral teal'.split(' ');
const USES = 'accent success attention severe danger open closed done sponsors default'.split(' ');
const SIZES = [2, 4, 6, 8, 12, 16];

/** 10 steps for each hue, from the lightest to the darkest, and in a dark theme the other way round. */
const scales = (isDark) =>
  HUES.flatMap((hue) =>
    Array.from({ length: 10 }, (_, step) => {
      const depth = isDark ? 9 - step : step;
      return `--base-color-${hue}-${step}:${colour(238 - depth * 24, 18)}`;
    }),
  );
const roles = () =>
  USES.flatMap((use, i) => [
    `--bgColor-${use}-muted:var(--base-color-${HUES[i]}-0)`,
    `--bgColor-${use}-emphasis:var(--base-color-${HUES[i]}-6)`,
    `--fgColor-${use}:var(--base-color-${HUES[i]}-7)`,
    `--borderColor-${use}-muted:var(--base-color-${HUES[i]}-2)`,
  ]);
const sizes = SIZES.map((size) => `--base-size-${size}:${size / 16}rem`);

const surface = () => `var(--bgColor-${pick(USES)}-muted)`;
const ink = () => `var(--fgColor-${pick(USES)})`;
const line = () => `var(--borderColor-${pick(USES)}-muted)`;
const length = () => {
  const size = pick(SIZES);
  return pick([`${size}px`, `var(--base-size-${size})`, `var(--base-size-${size},${size / 16}rem)`]);
};

const LAYOUT = [
  () => `margin-block-start:${length()}`,
  () => `padding-inline:${length()}`,
  () => `padding-block:${length()} ${length()}`,
  () => `gap:${length()}`,
  () => `border-radius:${length()}`,
  () => `min-block-size:${length()}`,
  () => `font-weight:${pick([400, 500, 600])}`,
  () => `line-height:${pick(['1.25', '1.4', '20px'])}`,
  () => 'min-width:0',
  () => 'overflow-wrap:anywhere',
  () => 'flex:1 1 auto',
  () => 'justify-content:space-between',
  () => 'position:relative',
  () => 'text-align:start',
];
/** Declarations without a colour, in the order of the list. */
const layout = (count) => {
  const from = below(LAYOUT.length - count);
  return LAYOUT.slice(from, from + count)
    .map((declaration) => declaration())
    .join(';');
};

const PARTS = 'header title icon leadingVisual trailingAction list footer caption divider'.split(' ');

/** One component, the way a design system writes it: its own properties take their values from the theme. */
function component(i) {
  const own = `--component-${i}`;
  const part = (name) => `.prc-Component-module__${name}-${i}`;
  const root = part('root');
  const variant = () => `${root}[data-variant=${pick(USES)}]:not([aria-disabled=true])`;
  return [
    `${root}{${own}-bgColor-rest:${surface()};${own}-bgColor-hover:${colour(205, 50)};${own}-fgColor-rest:${ink()};${own}-borderColor-rest:${line()};${own}-borderColor-focus:${colour(120, 80)};${own}-shadow-rest:0 1px 0 ${colour(170, 60)};${own}-padding:${pick(SIZES)}px;display:grid;grid-template-columns:auto 1fr;gap:${length()} var(--base-size-8);padding:var(${own}-padding,.5rem) 12px;border-radius:6px;background-color:var(${own}-bgColor-rest,var(--bgColor-default-muted));color:var(${own}-fgColor-rest);border:1px solid var(${own}-borderColor-rest)}`,
    `${root}:hover:not([aria-disabled=true]),${root}[aria-expanded=true]{background-color:var(${own}-bgColor-hover);box-shadow:var(${own}-shadow-rest)}`,
    `${root}:focus-visible:not([data-inactive]){outline:2px solid var(${own}-borderColor-focus,var(--borderColor-accent-muted));outline-offset:-2px}`,
    `${variant()}{${own}-bgColor-rest:${surface()};${own}-bgColor-hover:${colour(200, 50)};${own}-fgColor-rest:${colour(20, 80)};${own}-borderColor-rest:${colour(180, 50)}}`,
    `${variant()}{${own}-bgColor-rest:var(${own}-bgColor-muted,${surface()});${own}-bgColor-hover:${colour(200, 50)};${own}-fgColor-rest:${ink()};${own}-borderColor-rest:${colour(180, 50)}}`,
    `${root}[data-size=small]{${own}-padding:4px;font-size:.75rem;${layout(2)}}`,
    `${part('description')}{color:${i % 3 ? `var(--fgColor-default,${colour(60, 60)})` : colour(60, 60)};font-size:.75rem;line-height:1.5}`,
    ...PARTS.map((name) => `${part(name)}{${layout(3)}}`),
    `${root}[data-size=large] ${part(pick(PARTS))}{${layout(2)}}`,
    `${root}[data-size=small] ${part(pick(PARTS))}{${layout(2)}}`,
    `@media screen and (min-width:${pick(['34rem', '48rem', '63.25rem', '80rem'])}){\n${root}{grid-template-columns:auto minmax(0,1fr) auto;${layout(1)}}`,
    `${part('title')}{font-size:${pick(['1rem', '1.125rem', '1.25rem'])};letter-spacing:-.01em}`,
    `${root}[data-size=large] ${part('footer')}{${layout(2)}}\n}`,
    `${part('list')}:empty,${part('footer')}:empty{display:none!important}`,
  ];
}

const SIDES = '-top -right -bottom -left -inline -block'.split(' ');
/** Classes that say one thing. */
const utilities = (i) => [
  `.m${pick(SIDES)}-${i}{margin${pick(SIDES)}:${length()}!important}`,
  `.p${pick(SIDES)}-${i}{padding${pick(SIDES)}:${length()}!important}`,
  `.bg-${i}{background-color:${i % 4 ? surface() : colour(190, 60)}!important}`,
  `.fg-${i}{color:var(--component-${i}-fgColor-rest,${ink()})!important}`,
];

const css = [
  `:root{--page:#f3f5f9;--page-ink:#26303d;${[...scales(false), ...roles(), ...sizes].join(';')}}`,
  'body{margin:0;background:var(--page);color:var(--page-ink);font:14px/1.45 system-ui,sans-serif}',
  `[data-theme=dark]{${[...scales(true), ...roles()].join(';')}}`,
  `@media (prefers-contrast:more){\n:root{${scales(false).join(';')}}\n}`,
];
for (let i = 0; css.length < RULES; i++) {
  css.push(...component(i), ...utilities(i));
  // in the middle of it: what the text gets its colour from is defined at the end
  if (i === 400) css.push('.half-way{background:#fff1d6;color:var(--late-ink)}');
}
css.length = RULES - 2;
css.push(':root{--late-ink:#7a3d00;--late-line:#7cc49a}');
css.push('.very-last{background:#e2f6e9;color:#14532d;border:1px solid var(--late-line)}');

export default css.join('\n');

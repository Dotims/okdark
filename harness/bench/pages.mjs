// The pages of the bench that are no fixtures, by path. The texts are made once and are the same every time.
import fs from 'node:fs';
import path from 'node:path';
import { colours, random } from '../../tests/fixtures/F54-huge-css/huge.css.mjs';
import { loadFixtures } from '../expect.mjs';
import { FIXTURES } from '../server.mjs';

const read = (file) => fs.readFileSync(path.join(FIXTURES, file), 'utf8');

const RULES = 5000;
/** Enough of them for a style recalculation that can be timed. */
const ELEMENTS = 5000;

const list = (count, make) => Array.from({ length: count }, (_, i) => make(i));
const rem = (i) => `${(i % 7) / 4 + 0.25}rem`;
const colour = colours(random(7));
const light = () => colour(205, 50);
const ink = () => colour(10, 90);
const line = () => colour(160, 60);

/** Every colour is written where it is used. */
const literal = () =>
  list(
    RULES,
    (i) =>
      `.c${i}{padding:${rem(i)};background-color:${light()};color:${ink()};border:1px solid ${line()};border-radius:4px}`,
  );

const TOKENS = 500;
/** Every colour comes from a custom property, and every third rule has one of its own. */
const variable = () => [
  `:root{${list(TOKENS, (i) => `--ground-${i}:${light()};--ink-${i}:${ink()};--line-${i}:${line()}`).join(';')}}`,
  ...list(RULES - 1, (i) => {
    const token = (name, step) => `var(--${name}-${(i * step) % TOKENS})`;
    const [own, ground] =
      i % 3
        ? ['', token('ground', 7)]
        : [`--own-${i}:${token('ground', 3)};`, `var(--own-${i},#fff)`];
    return `.c${i}{${own}padding:${rem(i)};background-color:${ground};color:${token('ink', 11)};border:1px solid ${token('line', 13)};border-radius:4px}`;
  }),
];

const GROUPS = RULES / 4;
/** 4 style rules that belong together, and every fifth group in a layer and a condition. */
const nested = () =>
  list(GROUPS, (i) => {
    const css = `.c${i}{padding:${rem(i)};background-color:${light()};color:${ink()};
&:hover,&:focus-within{background-color:${light()};& .icon{fill:${ink()}}}
@media (min-width:${300 + (i % 9) * 50}px){border:1px solid ${line()}}
&::after{background-color:${line()}}}`;
    return i % 5 ? css : `@layer parts{@supports (display:grid){${css}}}`;
  });

const sheets = { literal, variable, nested };
/** The 3 style sheets of 5000 rules. */
export const KINDS = Object.keys(sheets);

/** The style of everything in it is computed anew when the class of `main` changes. */
const page = (name, sheet, body) => `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>${name}</title>
<link rel="stylesheet" href="${sheet}">
<style>.again * { outline-offset: 0 }</style>
<main>${body}</main>
</html>`;

const paragraphs = (classes) =>
  list(ELEMENTS, (i) => `<p class="c${i % classes}">${i}</p>`).join('');

/** So many new inline colours at once. */
export const INLINE = 2600;

const HUGE = 'F54-huge-css';
/** The page of F54, as often as it takes to get as many elements. */
function crowd() {
  const [, content] = /<main[^>]*>([^]*)<\/main>/.exec(read(`${HUGE}/index.html`));
  return content.repeat(Math.ceil(ELEMENTS / content.match(/<\w/g).length));
}

/**
 * `fill` shows new elements, each with a colour that no other one has. One was there before, as on most pages. The
 * processor has slept until then: it is made busy first, or the engine would be timed while it wakes up.
 */
const COLOURS = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>inline</title>
<style>i { display: inline-block; width: 12px; height: 12px }</style>
<i style="background-color: #fff8e0"></i>
<main></main>
<script>
window.fill = (count) => {
  const awake = performance.now() + 30;
  while (performance.now() < awake);
  const tone = (i) => \`rgb(\${255 - (i >> 8)}, \${255 - (i & 255)}, 230)\`;
  document.querySelector('main').innerHTML =
    Array.from({ length: count }, (_, i) => \`<i style="background-color: \${tone(i)}"></i>\`).join('');
};
</script>
</html>`;

/** F03 without the wait for its style sheet, in which the processor would go to sleep. */
const AT_ONCE = read('F03-forms-bootstrap4/index.html').replace('?delay=300', '');

export const PAGES = new Map([
  ['/F03-forms-bootstrap4/', AT_ONCE],
  ['/bench/inline.html', COLOURS],
  ['/bench/crowd.html', page('crowd', `/${HUGE}/huge.css`, crowd())],
  ...KINDS.flatMap((name) => [
    [
      `/bench/${name}.html`,
      page(name, `${name}.css`, paragraphs(name === 'nested' ? GROUPS : RULES)),
    ],
    [`/bench/${name}.css`, sheets[name]().join('\n')],
  ]),
]);

/** The path of a fixture by its id, or of a page of the bench by its name. */
export const pathOf = (name) =>
  PAGES.has(`/bench/${name}.html`) ? `/bench/${name}.html` : loadFixtures([name], 'M9')[0].url;

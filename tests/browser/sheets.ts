import fs from 'node:fs';
import { createRequire } from 'node:module';
import { compile } from 'tailwindcss';

const require = createRequire(import.meta.url);
const read = (file: string) => fs.readFileSync(require.resolve(file), 'utf8');

/** The whole of Bootstrap 5, from its npm package. */
export const bootstrap = () => read('bootstrap/dist/css/bootstrap.css');

/** What a big site gets from Tailwind 4: the whole palette, variants, opacities and arbitrary values. */
export async function tailwind(): Promise<string> {
  const source = read('tailwindcss/index.css');
  const palette = [...source.matchAll(/--color-([a-z]+-\d+):/g)].map(([, name]) => name!);
  const some = palette.filter((name) => /-(100|500|900)$/.test(name));
  const everywhere = ['bg', 'text', 'border', 'ring', 'fill', 'stroke', 'outline', 'decoration'];
  const often = ['accent', 'caret', 'divide', 'placeholder', 'shadow', 'from', 'via', 'to'];
  const variants = [
    'hover',
    'focus-visible',
    'group-hover',
    'dark',
    'dark:hover:sm',
    'md',
    'max-lg',
    '@md',
    'before',
    'data-[state=open]',
    'supports-[display:grid]',
    '[&>svg]',
    'starting',
    'not-first',
  ];
  const { build } = await compile(source);
  return build([
    ...palette.flatMap((name) => everywhere.map((utility) => `${utility}-${name}`)),
    ...some.flatMap((name) => often.map((utility) => `${utility}-${name}`)),
    ...some.flatMap((name) => variants.map((variant) => `${variant}:bg-${name}`)),
    ...some.flatMap((name) => ['bg', 'text', 'inset-ring'].map((u) => `${u}-${name}/50`)),
    ...['sm', 'md', 'lg', 'xl', '2xl'].flatMap((size) => [`shadow-${size}`, `${size}:p-4`]),
    ...['r', 'tr', 'b', 'bl'].map((side) => `bg-linear-to-${side}`),
    "bg-[url('/img/a_b.png')]",
    'bg-[#1da1f2]',
    'bg-[rgb(1_2_3/0.5)]',
    'bg-[color:var(--brand)]',
    'text-[#1da1f2]/40',
    'shadow-[inset_0_0_10px_#fff,0_1px_2px_var(--brand)]',
    '[--x:#fff]',
    'scheme-light',
    'text-transparent',
    'bg-clip-text',
    'animate-pulse',
  ]);
}

/** Everything the other two have little of: nesting, layers, scopes, containers, keyframes, lost shorthands. */
export function generated(groups = 300): string {
  const css = [
    '@namespace svg url(http://www.w3.org/2000/svg);',
    '@layer base, components;',
    ':root{--ink:#222;--paper:#fdfdfd;--line:1px solid #ddd}',
  ];
  for (let i = 0; i < groups; i++) {
    const colour = (k: number) =>
      `#${((Math.imul(i * 8 + k + 1, 0x9e3779b1) >>> 8) & 0xffffff).toString(16).padStart(6, '0')}`;
    css.push(
      `.card-${i}{color:${colour(0)};background:${colour(1)} url("img/${i}.png") no-repeat;border:var(--line);
        &:hover{background-color:${colour(2)};& > .icon{fill:${colour(3)}}}
        accent-color:${colour(4)};
        @media (width >= ${300 + i}px){color:${colour(5)};.row &{outline-color:${colour(6)}}caret-color:${colour(7)}}
        --card-${i}:${colour(1)}}`,
      `@layer base{.link-${i}{text-decoration:underline ${colour(0)};color:var(--card-${i},${colour(1)})}}`,
      `@layer components.part-${i % 9}{.btn-${i}{background:var(--paper);background-size:cover;border:1px solid var(--ink);border-top-width:2px}}`,
      `@layer{.plain-${i}{color:${colour(2)}}}`,
      `@scope (.scope-${i}) to (.limit > *){:scope{background-color:${colour(3)}}img{border:1px solid ${colour(4)}}}`,
      `@container side-${i} (min-width:${200 + i}px) and (max-width:${900 + i}px){.box-${i}{box-shadow:inset 0 0 0 1px ${colour(5)},0 1px 2px rgb(0 0 0/.2)}}`,
      `@supports (display:grid) and (not (display:inline-${i})){@media screen,print and (orientation:landscape){.grid-${i}::before{content:"{;}";border-bottom:2px solid ${colour(6)}}}}`,
      `@keyframes fade-${i}{from{background-color:${colour(0)};transform:scale(1)}40%,60%{color:var(--ink)}to{background-color:${colour(1)};opacity:.5}}`,
      `@property --tone-${i}{syntax:'<color>';inherits:false;initial-value:${colour(2)}}`,
      `@starting-style{.dialog-${i}{background-image:linear-gradient(${i}deg,${colour(3)},var(--paper) 40%,transparent)}}`,
      `svg|a.i-${i}[href*="}"]:not(.x\\:y,:nth-child(2n + 1 of li)){stroke:${colour(4)};color:color-mix(in oklab,${colour(5)} 30%,white)}`,
    );
  }
  return css.join('\n');
}

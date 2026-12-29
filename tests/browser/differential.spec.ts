import { expect, type Page, test } from '@playwright/test';
import { applyTo, engineSource, type Mutant, mutantSource, referenceSource } from './engine.ts';

// docs/REWRITE-RULES.md section 2
const TRACKED = [
  'background-color',
  'accent-color',
  'color',
  '-webkit-text-fill-color',
  '-webkit-text-stroke-color',
  'caret-color',
  'text-decoration-color',
  'text-emphasis-color',
  'fill',
  'stroke',
  'stop-color',
  'flood-color',
  'lighting-color',
  'border-top-color',
  'border-right-color',
  'border-bottom-color',
  'border-left-color',
  'border-block-start-color',
  'border-block-end-color',
  'border-inline-start-color',
  'border-inline-end-color',
  'outline-color',
  'column-rule-color',
  'background-image',
  'box-shadow',
  'text-shadow',
  'scrollbar-color',
  'color-scheme',
  'background-clip',
];
const PSEUDOS = ['', '::before', '::after'];

/** A computed value: its colours as sRGB numbers from 0 to 1, and the text around them. */
type Value = { text: string; colours: number[][] };
type Recording = {
  elements: string[];
  /** Index into `values`, by element, pseudo-element and property. */
  cells: number[];
  values: Value[];
  errors: string[];
};

/** Runs in the page. */
const snapshot = ({ props, pseudos }: { props: string[]; pseudos: string[] }) => {
  const all = [...document.querySelectorAll('*')];
  const texts = new Map<string, number>();
  const cells: number[] = [];
  for (const el of all) {
    for (const pseudo of pseudos) {
      const style = getComputedStyle(el, pseudo || null);
      for (const prop of props) {
        const text = style.getPropertyValue(prop);
        if (!texts.has(text)) texts.set(text, texts.size);
        cells.push(texts.get(text)!);
      }
    }
  }
  const probe = document.body.appendChild(document.createElement('div'));
  const toSrgb = (colour: string) => {
    probe.style.color = '';
    probe.style.color = `color(from ${colour} srgb r g b / alpha)`;
    if (!probe.style.color) throw new Error(`the browser cannot read ${colour}`);
    const numbers = getComputedStyle(probe)
      .color.match(/-?[\d.]+(?:e-?\d+)?/g)!
      .map(Number);
    return numbers.length === 3 ? [...numbers, 1] : numbers;
  };
  const decode = (all: string, body: string) => {
    try {
      return `svg(${decodeURIComponent(body)})`;
    } catch {
      return all;
    }
  };
  const values = [...texts.keys()].map((text) => {
    const colours: number[][] = [];
    const rest = text
      .replace(/url\("data:image\/svg\+xml[^,]*,([^"]*)"\)/g, decode)
      .replace(/\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]*\)/g, (colour) => {
        colours.push(toSrgb(colour));
        return '<colour>';
      });
    return { text: rest, colours };
  });
  probe.remove();
  const elements = all.map((el, i) => `${el.localName}${el.id && `#${el.id}`} (${i})`);
  return { elements, cells, values };
};

async function record(page: Page, file: string, engine: string): Promise<Recording> {
  const { errors } = await applyTo(page, file, engine);
  const shot = await page.evaluate(snapshot, { props: TRACKED, pseudos: PSEUDOS });
  return { ...shot, errors };
}

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const isClose = (a: number, b: number) => Math.abs(clamp(a) - clamp(b)) <= 1 / 255 + 1e-6;
const isSame = (a: Value, b: Value) =>
  a.text === b.text &&
  a.colours.every((colour, i) => colour.every((x, k) => isClose(x, b.colours[i]![k]!)));
const show = ({ text, colours }: Value) => {
  let next = 0;
  const bytes = () => colours[next++]!.map((x, k) => (k < 3 ? +(x * 255).toFixed(1) : x)).join(' ');
  return text.replaceAll('<colour>', () => `(${bytes()})`).slice(0, 160);
};

type Difference = { where: string; prop: string; change: string };

/** The computed values of `b` that are more than 1/255 away from those of `a`. */
function differences(a: Recording, b: Recording): Difference[] {
  expect(b.elements).toEqual(a.elements);
  return a.cells.flatMap((cell, i) => {
    const [was, is] = [a.values[cell]!, b.values[b.cells[i]!]!];
    if (isSame(was, is)) return [];
    const inElement = i % (PSEUDOS.length * TRACKED.length);
    const element = a.elements[Math.floor(i / (PSEUDOS.length * TRACKED.length))]!;
    const pseudo = PSEUDOS[Math.floor(inElement / TRACKED.length)]!;
    const prop = TRACKED[inElement % TRACKED.length]!;
    return [{ where: element + pseudo, prop, change: `${show(was)} became ${show(is)}` }];
  });
}

/** One line per element and change: what follows `color` changes with it. */
const report = (found: Difference[]) =>
  [...Map.groupBy(found, ({ where, change }) => `${where}: ${change}`)].map(([line, same]) => {
    const others = same.length > 1 ? ` and ${same.length - 1} more` : '';
    return `${line} in ${same[0]!.prop}${others}`;
  });

/**
 * Where the engine is meant to differ from the reference: a mask icon coloured by another rule, and
 * a ring that is drawn with a shadow (R28).
 */
const BETTER: Record<string, string[]> = {
  'mechanisms.html': [],
  'palettes.html': [],
  'controls.html': [
    'span#rd2 (24): (18 18 18 1) 0px 0px 0px 4px, (4 101 239 1) 0px 0px 0px 5px became (22 22 22 1) 0px 0px 0px 4px, (4 101 239 1) 0px 0px 0px 5px in box-shadow',
    'span#mk2 (45): (33 37 41 1) became (201 207 212 1) in background-color',
    'input (54): (4 101 239 0.25098) 0px 0px 0px 4px became (13 110 253 0.25098) 0px 0px 0px 4px in box-shadow',
  ],
};

for (const [file, better] of Object.entries(BETTER)) {
  test(`${file} computes to the same values as with the reference engine`, async ({ page }) => {
    const wanted = await record(page, file, referenceSource());
    const got = await record(page, file, await engineSource());
    const found = differences(wanted, got);
    console.log(
      `${wanted.elements.length} elements, ${wanted.cells.length} values, ${wanted.values.length} distinct, ${found.length} differ`,
    );
    expect(report(found).slice(0, 20), `${found.length} values differ`).toEqual(better);
    expect({ wanted: wanted.errors, got: got.errors }).toEqual({ wanted: [], got: [] });
  });
}

const CHANGED: (Mutant & { inPseudo: boolean })[] = [
  {
    name: 'a border lightness of 0.63 in place of 0.62',
    file: 'src/core/color/roles.ts',
    from: 'B0: 0.62',
    to: 'B0: 0.63',
    inPseudo: false,
  },
  {
    name: 'no surface from the originating element of ::before and ::after (R48)',
    file: 'research/spike/ref-engine.js',
    from: "let s = sel.replace(/::?(?:before|after)$/i, '');",
    to: 'let s = sel;',
    inPseudo: true,
  },
];

for (const change of CHANGED) {
  test(`the comparison notices ${change.name}`, async ({ page }) => {
    const wanted = await record(page, 'mechanisms.html', referenceSource());
    const got = await record(page, 'mechanisms.html', await mutantSource(change));
    const found = differences(wanted, got);
    console.log(`${found.length} values differ, first: ${report(found)[0]}`);
    expect(found.length).toBeGreaterThan(0);
    expect(found.every(({ where }) => where.includes('::'))).toBe(change.inPseudo);
  });
}

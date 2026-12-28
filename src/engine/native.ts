import { parseColor } from '../core/color/parse.ts';
import type { Verdict } from '../core/settings/schema.ts';
import { isOurs, ownSheet } from './own.ts';

// Is the page dark by itself (docs/RUNTIME.md section 10)?

/** Kept in a dark page: only what the page left to the browser gets dark. */
export const NATIVE = ':where(:root){color-scheme:dark}';

/** Without it a computed value is the start of a transition (P31). caret-color shows the canvas. */
const STILL = `*,*::before,*::after{transition:none!important}
:root{caret-color:canvas!important}`;

const GRID = 5;
const SOLID = 0.5;

/** Lightness of a computed colour that hides what is below it, or null. */
function solid(text: string): number | null {
  const color = parseColor(text);
  return color && color[3] >= SOLID ? color[0] : null;
}

const background = (element: Element) => solid(getComputedStyle(element).backgroundColor);

/** The first thing with a background under a point of the window. */
function lightnessAt(x: number, y: number): number | null {
  for (const element of document.elementsFromPoint(x, y)) {
    const found = background(element);
    if (found !== null) return found;
  }
  return null;
}

/** The verdict on the page as it is now. */
export function look(): Verdict | 'mixed' {
  const { body, documentElement } = document;
  const canvas = solid(getComputedStyle(documentElement).caretColor) ?? 1;
  const ground = background(body) ?? background(documentElement) ?? canvas;
  if (ground > 0.6) return 'light';
  const ink = solid(getComputedStyle(body).color) ?? 0;
  if (ground >= 0.35 || ink <= 0.6) return 'mixed';
  let dark = 0;
  for (let i = 0; i < GRID * GRID; i++) {
    const x = ((i % GRID) + 0.5) / GRID;
    const y = (Math.floor(i / GRID) + 0.5) / GRID;
    if ((lightnessAt(x * innerWidth, y * innerHeight) ?? ground) < 0.4) dark++;
  }
  return dark >= 0.7 * GRID * GRID ? 'dark' : 'mixed';
}

/** Looks at the page as it is without us. Nothing is painted in between. */
export function measure(): Verdict | 'mixed' {
  const now = Array.from(document.adoptedStyleSheets);
  const still = ownSheet(STILL);
  document.adoptedStyleSheets = [...now.filter((sheet) => !isOurs(sheet)), still];
  try {
    return look();
  } finally {
    document.adoptedStyleSheets = [...now, still];
    // applied while transitions are off, so the page does not animate back
    void getComputedStyle(document.documentElement).color;
    document.adoptedStyleSheets = now;
  }
}

/** Where a running transition ends, or the value as it is. */
function settled(element: Element, property: 'color' | 'backgroundColor'): string {
  const name = property === 'color' ? 'color' : 'background-color';
  const running = element
    .getAnimations()
    .find((one) => one instanceof CSSTransition && one.transitionProperty === name);
  const end = (running?.effect as KeyframeEffect | undefined)?.getKeyframes().at(-1)?.[property];
  return typeof end === 'string' ? end : getComputedStyle(element)[property];
}

/** Changes when the page switches its theme. Cheap: it switches nothing. */
export function groundKey(): string {
  const { body, documentElement } = document;
  if (!body) return '';
  return [
    settled(body, 'backgroundColor'),
    settled(documentElement, 'backgroundColor'),
    settled(body, 'color'),
    getComputedStyle(documentElement).colorScheme,
  ].join();
}

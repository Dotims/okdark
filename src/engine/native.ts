import { inverted } from '../core/color/oklch.ts';
import { parseColor } from '../core/color/parse.ts';
import type { Role } from '../core/color/roles.ts';
import { ONLY_DARK } from '../core/rewrite/declarations.ts';
import { isTurning, TURNS } from '../core/rewrite/filters.ts';
import type { Verdict } from '../core/settings/schema.ts';
import type { Render } from '../core/template/slots.ts';
import { real } from './form.ts';
import { isOurs, ownSheet } from './own.ts';
import { freshStyle, isVisible, STILL } from './style.ts';

// Is the page dark by itself (docs/RUNTIME.md section 10)?

/** Kept in a dark page: only what the page left to the browser gets dark. */
export const NATIVE = ':where(:root){color-scheme:dark}';

const GRID = 5;
const SOLID = 0.5;
/** Below: a dark ground. */
const DARK = 0.35;
/** Above: a light ground, or light letters. */
const LIGHT = 0.6;

/** Lightness of a computed colour that hides what is below it, or null. */
function solid(text: string): number | null {
  const color = parseColor(text);
  return color && color[3] >= SOLID ? color[0] : null;
}

const background = (element: Element) => solid(getComputedStyle(element).backgroundColor);

/**
 * The first thing with a background under a point of the window. `canvas`: the body, when the
 * browser paints its ground below everything.
 */
function lightnessAt(x: number, y: number, canvas: Element | null): number | null {
  for (const element of document.elementsFromPoint(x, y)) {
    if (element === canvas) continue;
    const found = background(element);
    if (found !== null) return found;
  }
  return null;
}

/** So many parts of the page are looked at, and so many places outside the window. */
const MAX_PARTS = 500;
const MAX_PLACES = 200;

/** What has no box can hold something that has one, as far down as this. */
const MAX_BOXLESS = 3;

/** `width`: its share of the width of the window. */
type WidePart = { top: number; bottom: number; width: number; lightness: number };

/**
 * Parts in the body that fill half the width of the window or more. What lies on another one comes
 * after it. Only what is shown is asked for its style: the rest can be in a part that is skipped.
 * What is in a part can be out of the flow: one without an area says nothing about it, and what is
 * in a low one is looked at last, and only a few levels down.
 */
function* wideParts(): Generator<WidePart> {
  type Part = [part: Element, boxless: number];
  const stack: Part[] = [[document.body, 0]];
  const low: Part[] = [];
  for (let i = 0; i < MAX_PARTS; i++) {
    const next = stack.pop() ?? low.shift();
    if (!next) return;
    const [part, above] = next;
    const isShown = isVisible(part, { opacityProperty: true, visibilityProperty: true });
    let boxless = isShown ? 0 : above + 1;
    let isLow = false;
    if (isShown) {
      const { top, bottom, left, right } = real(part).getBoundingClientRect();
      const isEmpty = top === bottom || left === right;
      const width = (Math.min(right, innerWidth) - Math.max(left, 0)) / innerWidth;
      const isWide = width >= 0.5;
      if (!isWide && !isEmpty) continue;
      isLow = !isEmpty && bottom - top < innerHeight / 4;
      if (isLow) boxless = above + 1;
      const isPart = isWide && !isEmpty && !isLow && part !== document.body;
      const lightness = isPart ? background(part) : null;
      if (lightness !== null) yield { top, bottom, width, lightness };
    }
    if (boxless > MAX_BOXLESS) continue;
    const { children, shadowRoot } = real(part);
    const inner = [...(shadowRoot?.children ?? []), ...children].slice(0, MAX_PARTS);
    if (isLow) for (const one of inner) low.push([one, boxless]);
    else for (const one of inner.reverse()) stack.push([one, boxless]);
  }
}

/**
 * Can the page be scrolled to where half of the window is light? What is in view now does not count,
 * and neither does a light card with enough dark around it.
 */
function isLightElsewhere(shown: (lightness: number) => number): boolean {
  const parts = [...wideParts()];
  const start = Math.min(0, ...parts.map(({ top }) => top));
  const end = Math.max(0, ...parts.map(({ bottom }) => bottom));
  const step = Math.max(innerHeight / 8, (end - start) / MAX_PLACES);
  // how much of the width is light, at each place in the last window
  const shares: number[] = [];
  for (let y = start + step / 2; y < end; y += step) {
    let share = 0;
    for (const { top, bottom, width, lightness } of parts) {
      if (y < top || y >= bottom) continue;
      share = shown(lightness) > LIGHT ? Math.max(share, width) : Math.max(0, share - width);
    }
    shares.push(y > 0 && y < innerHeight ? 0 : share);
    if (shares.length > 1 && shares.length * step > innerHeight) shares.shift();
    if (shares.reduce((sum, one) => sum + one, 0) * step >= innerHeight / 2) return true;
  }
  return false;
}

const stylesOfAll = () =>
  [document.documentElement, document.body].filter(Boolean).map((one) => getComputedStyle(one));

/** Has the page a filter over everything that turns dark and light around? */
const isTurned = () => stylesOfAll().filter(({ filter }) => isTurning(filter)).length === 1;
/** The same while our mirrors are there: they take such a filter away. */
const mayBeTurned = () => stylesOfAll().some((style) => style.getPropertyValue(TURNS));

/** The verdict on the page as it is now. */
export function look(): Verdict | 'mixed' {
  freshStyle();
  const { body, documentElement } = document;
  const { caretColor, colorScheme } = getComputedStyle(documentElement);
  const shown = isTurned() ? inverted : (lightness: number) => lightness;
  const ground = shown(background(body) ?? background(documentElement) ?? solid(caretColor) ?? 1);
  const ink = shown(solid(getComputedStyle(body).color) ?? 0);
  // light letters on a light ground: in a page that says it is dark that is only its edge
  const isEdge = ground > LIGHT && ink > LIGHT && ONLY_DARK.test(colorScheme);
  if (ground > LIGHT && !isEdge) return 'light';
  if ((ground >= DARK && !isEdge) || ink <= LIGHT) return 'mixed';
  // below everything, unless the root has a ground of its own
  const canvas = background(documentElement) === null ? body : null;
  let dark = 0;
  for (let i = 0; i < GRID * GRID; i++) {
    const x = ((i % GRID) + 0.5) / GRID;
    const y = (Math.floor(i / GRID) + 0.5) / GRID;
    const found = lightnessAt(x * innerWidth, y * innerHeight, canvas);
    if ((found === null ? ground : shown(found)) < 0.4) dark++;
  }
  if (dark < 0.7 * GRID * GRID) return 'mixed';
  return isLightElsewhere(shown) ? 'mixed' : 'dark';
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

/**
 * Do the colours that the mirrors have made tell that the page is not dark by itself? Then nobody
 * has to switch them off to see it. `names`: custom properties with colours in them. `says`: may
 * the page say that it is dark. `isNight`: the system does. False: not known.
 */
export function isSurelyLight(
  { sourcesOf }: Render,
  names: Iterable<string>,
  says: boolean,
  isNight: boolean,
): boolean {
  freshStyle();
  if (mayBeTurned()) return false;
  const { body, documentElement } = document;
  const style = getComputedStyle(body);
  let values: string[] | undefined;
  const isFrom = (role: Role, made: string, fits: (lightness: number) => boolean) => {
    values ??= Array.from(names, (name) => style.getPropertyValue(name)).filter(parseColor);
    const sources = sourcesOf(role, made, values).map(solid);
    return sources.length > 0 && sources.every((one) => one !== null && fits(one));
  };
  const grounds = [body, documentElement].map((element) => settled(element, 'backgroundColor'));
  const ground = grounds.find((text) => solid(text) !== null);
  if (!says && (ground ? isFrom('bg', ground, (lightness) => lightness >= DARK) : !isNight)) {
    return true;
  }
  // nobody writes in dark letters on a dark ground
  return isFrom('fg', settled(body, 'color'), (lightness) => lightness <= LIGHT);
}

/** `turns`: the page is what it is by turning all its colours around. */
type Found = { verdict: Verdict | 'mixed'; turns: boolean };

/** Looks at the page as it is without us. Nothing is painted in between. */
export function measure(): Found {
  const now = Array.from(document.adoptedStyleSheets);
  const still = ownSheet(STILL);
  document.adoptedStyleSheets = [...now.filter((sheet) => !isOurs(sheet)), still];
  try {
    return { verdict: look(), turns: isTurned() };
  } finally {
    document.adoptedStyleSheets = [...now, still];
    // applied while transitions are off, so the page does not animate back
    freshStyle();
    document.adoptedStyleSheets = now;
  }
}

/** Changes when the page switches its theme. Cheap: it switches nothing. */
export function groundKey(): string {
  const { body, documentElement } = document;
  if (!body) return '';
  freshStyle();
  return [
    settled(body, 'backgroundColor'),
    settled(documentElement, 'backgroundColor'),
    settled(body, 'color'),
    getComputedStyle(documentElement).colorScheme,
    isTurned() || mayBeTurned(),
  ].join();
}

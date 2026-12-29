import { parseColor } from '../core/color/parse.ts';
import type { Role } from '../core/color/roles.ts';
import { ONLY_DARK } from '../core/rewrite/declarations.ts';
import type { Verdict } from '../core/settings/schema.ts';
import type { Render } from '../core/template/slots.ts';
import { isOurs, ownSheet } from './own.ts';
import { freshStyle, STILL } from './style.ts';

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
  freshStyle();
  const { body, documentElement } = document;
  const { caretColor, colorScheme } = getComputedStyle(documentElement);
  const ground = background(body) ?? background(documentElement) ?? solid(caretColor) ?? 1;
  const ink = solid(getComputedStyle(body).color) ?? 0;
  // light letters on a light ground: in a page that says it is dark that is only its edge
  const isEdge = ground > LIGHT && ink > LIGHT && ONLY_DARK.test(colorScheme);
  if (ground > LIGHT && !isEdge) return 'light';
  if ((ground >= DARK && !isEdge) || ink <= LIGHT) return 'mixed';
  let dark = 0;
  for (let i = 0; i < GRID * GRID; i++) {
    const x = ((i % GRID) + 0.5) / GRID;
    const y = (Math.floor(i / GRID) + 0.5) / GRID;
    if ((lightnessAt(x * innerWidth, y * innerHeight) ?? ground) < 0.4) dark++;
  }
  return dark >= 0.7 * GRID * GRID ? 'dark' : 'mixed';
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
  ].join();
}

import { type Rgb, rgbOf } from '../core/color/contrast.ts';
import { type Color, parseColor } from '../core/color/parse.ts';
import { real } from './form.ts';
import { currentRender, hasOwnHalves } from './sheets.ts';
import { isVisible } from './style.ts';
import { isLifted } from './written.ts';

// What an element of the page lies on (docs/RUNTIME.md section 16).

export type Ground = {
  /** The element that paints it. null: the canvas. */
  element: Element | null;
  rgb: Rgb;
  /** Does it look as on the page? null: that is not known. */
  isKept: boolean | null;
};

/** A colour that hides what is below it, or null. */
export function solid(text: string): Color | null {
  const color = parseColor(text);
  return color && color[3] > 0.5 ? color : null;
}

export function parentOf(element: Element): Element | null {
  const { assignedSlot, parentElement, parentNode } = real(element);
  return assignedSlot ?? parentElement ?? (parentNode as Partial<ShadowRoot> | null)?.host ?? null;
}

export const isIn = (element: Element, container: Element) => real(container).contains(element);

/** Memos of one look: what an element paints, was a colour as dark on the page, what is where. */
let paints = new Map<Element, Ground | null>();
let answers = new Map<string, boolean | null>();
let places = new Map<Element, { ground: Ground; isSeen: boolean }>();
/** Parts that stay where they are while the page is scrolled: they come to lie on other things. */
let floating = new Set<Element>();
/** What lay below an element when it could be seen, and is nothing that the element is in. */
let below = new WeakMap<Element, Element>();
/** What white becomes. */
let darkest: Color;
let canvas: Ground;

export function startLook() {
  darkest = parseColor(currentRender().made('bg', '#fff'))!;
  canvas = { element: null, rgb: rgbOf(darkest), isKept: false };
}

/** Gives back the floating parts that were met. */
export function endLook(): Set<Element> {
  const met = floating;
  [paints, answers, places, floating] = [new Map(), new Map(), new Map(), new Set()];
  return met;
}
export const forgetGrounds = () => (below = new WeakMap());

/** Is it from an expression of a page with light-dark()? A light page has shown the other half. */
const isHalf = (text: string) => hasOwnHalves() && text.startsWith('oklch(');

/** Was a background about as dark on the page? null: that cannot be told from the colour. */
function wasAsDark(text: string): boolean | null {
  let answer = answers.get(text);
  if (answer !== undefined) return answer;
  const [lightness = 0] = parseColor(text) ?? [];
  if (isHalf(text)) answer = null;
  else if (lightness > 0.5 || lightness < darkest[0] - 0.003) answer = true;
  else {
    const sources = currentRender().sourcesOf('bg', text, []).map(parseColor);
    const same = sources.filter((source) => source![0] - lightness < 0.06).length;
    answer = !sources.length || (same && same < sources.length) ? null : same > 0;
  }
  answers.set(text, answer);
  return answer;
}

/** The same for all colours of a background. `ink`: the text on it tells when they do not. */
export function isAsBefore(texts: string[], ink: string): boolean | null {
  const [first = null, ...others] = new Set(texts.map(wasAsDark));
  if (first !== null && !others.length) return first;
  if (isLifted(ink)) return false;
  return (!isHalf(ink) && (parseColor(ink)?.[0] ?? 0) >= 0.94) || null;
}

export const COLOR = /(?:rgba?|oklch|oklab|lab|lch|color)\([^()]*\)/g;
const PICTURE = 'img,video,canvas';
/** Ours: a light picture with black on it, and a copy for a dark ground. */
const OURS = /cross-fade|url\("?(?:data|blob):/;
const PHOTO: Rgb = [128, 128, 128];
const DIMMED: Rgb = [60, 60, 60];

const mean = (colors: Color[]): Rgb =>
  rgbOf([colors.reduce((sum, [l]) => sum + l, 0) / colors.length, 0, 0, 1]);

function lookAtPaint(element: Element): Ground | null {
  const style = getComputedStyle(element);
  if (/fixed|sticky/.test(style.position)) floating.add(element);
  if (real(element).matches(PICTURE)) {
    const isDimmed = /brightness|invert/.test(style.filter);
    return { element, rgb: isDimmed ? DIMMED : PHOTO, isKept: !isDimmed };
  }
  const { backgroundColor, backgroundImage: image, color } = style;
  const fill = solid(backgroundColor);
  if (image.includes('url(') && (!fill || style.backgroundSize.includes('cover'))) {
    const isOurs = OURS.test(image);
    return { element, rgb: isOurs ? DIMMED : PHOTO, isKept: isOurs ? null : true };
  }
  const stops = (image.match(COLOR) ?? []).filter(solid);
  if (stops.length) {
    const rgb = mean(stops.map((stop) => solid(stop)!));
    return { element, rgb, isKept: isAsBefore(stops, color) };
  }
  return fill && { element, rgb: rgbOf(fill), isKept: isAsBefore([backgroundColor], color) };
}

/** What an element paints behind what is in it, or null. */
function paintOf(element: Element): Ground | null {
  let paint = paints.get(element);
  if (paint === undefined) paints.set(element, (paint = lookAtPaint(element)));
  return paint;
}

/** Everything at a point of the window, also what is in the same shadow root as an element. */
const stackAt = (x: number, y: number, element: Element) =>
  (element.getRootNode() as Document | ShadowRoot).elementsFromPoint(x, y);

/** What is painted at a point of the window by something that is not in `except`. */
export function paintAt(x: number, y: number, except: Element): Ground | null {
  for (const element of stackAt(x, y, except)) {
    const paint = isIn(element, except) ? null : paintOf(element);
    if (paint) return paint;
  }
  return null;
}

/** Does an element reach as far as this box? */
function isAround(element: Element, { left, top, right, bottom }: DOMRect): boolean {
  const box = real(element).getBoundingClientRect();
  return (
    box.left < left + 2 && box.top < top + 2 && box.right > right - 2 && box.bottom > bottom - 2
  );
}

/** What lies below an element, or null where that cannot be seen now and was not before. */
function groundBelow(element: Element, outer: Ground): Ground | null {
  const box = element.getBoundingClientRect();
  const stack = stackAt(box.left + box.width / 2, box.top + box.height / 2, element);
  const from = stack.findIndex((one) => isIn(one, element));
  if (from < 0) {
    const known = below.get(element);
    return known && isVisible(known) ? (paintOf(known) ?? outer) : null;
  }
  for (const other of stack.slice(from)) {
    if (other === outer.element) break;
    if (isIn(other, element) || isIn(element, other) || !isAround(other, box)) continue;
    const paint = paintOf(other);
    if (!paint) continue;
    below.set(element, other);
    return paint;
  }
  below.delete(element);
  return outer;
}

/** What an element is painted on by the ones that it is in. */
function above(element: Element): Ground {
  let ground: Ground | null = null;
  for (let at = parentOf(element); at && !ground; at = parentOf(at)) ground = paintOf(at);
  return ground ?? canvas;
}

/**
 * What an element lies on. The page can have put it on something that it is not in: `isSeen` is
 * false when that was not looked for, because the element is not in view.
 */
export function groundOf(element: Element): { ground: Ground; isSeen: boolean } {
  let place = places.get(element);
  if (!place) {
    const outer = above(element);
    const seen = groundBelow(element, outer);
    places.set(element, (place = { ground: seen ?? outer, isSeen: !!seen }));
  }
  return place;
}

/** Does an element lie on a ground that is as on the page? Asked without looking below it. */
export const isOnKept = (element: Element) =>
  (places.get(element)?.ground ?? above(element)).isKept;

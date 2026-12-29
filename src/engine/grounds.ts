import { contrast, type Rgb, rgbOf } from '../core/color/contrast.ts';
import { type Color, parseColor } from '../core/color/parse.ts';
import { real } from './form.ts';
import { shownIn } from './images.ts';
import { currentRender, hasOwnHalves } from './sheets.ts';
import { isSkipped, isVisible, parentOf } from './style.ts';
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

export const isIn = (element: Element, container: Element) => real(container).contains(element);
export const boxOf = (element: Element) => real(element).getBoundingClientRect();

/** `isSeen`: it was looked for below the element too, or there is nothing else. */
type Place = { ground: Ground; isSeen: boolean };
type Box = {
  element: Element;
  isKept: boolean | null;
  left: number;
  top: number;
  right: number;
  bottom: number;
};
/** Memos of one look: what an element paints, was a colour as dark on the page, what is where. */
let paints = new Map<Element, Ground | null>();
let answers = new Map<string, Answer>();
let places = new Map<Element, Place>();
/** What the walks have met that is painted, and the boxes of it: of all, and without what changed. */
let painted: Element[] = [];
let boxes: Box[] | null = null;
let staying: Box[] | null = null;
/** So many elements a look still walks over, and whether it leaves none out. */
let left = 0;
let isWhole = false;
/** Parts that stay where they are while the page is scrolled: they come to lie on other things. */
let floating = new Set<Element>();
/** What lay below an element when it could be seen, and is nothing that the element is in. */
let below = new WeakMap<Element, Element>();
/** What white becomes. */
let darkest: Color;
/** The text colour of the page. One that has set none has the white of our dark scheme. */
let pageInk = '';
let canvas: Ground;

const MAX_WALKED = 10000;
const MAX_DEPTH = 1000;

/** `isAll`: everything is walked over before the first question about a ground. */
export function startLook(isAll: boolean) {
  darkest = parseColor(currentRender().made('bg', '#fff'))!;
  pageInk = getComputedStyle(document.body ?? document.documentElement).color;
  canvas = { element: null, rgb: rgbOf(darkest), isKept: false };
  [left, isWhole] = [MAX_WALKED, isAll];
}

/** Gives back the floating parts that were met. */
export function endLook(): Set<Element> {
  const met = floating;
  [paints, answers, places] = [new Map(), new Map(), new Map()];
  [painted, boxes, staying, floating] = [[], null, null, new Set()];
  return met;
}
export const forgetGrounds = () => (below = new WeakMap());

/** Darker than what white becomes: no colour of a background that is ours. */
export const isDarker = (lightness: number) => lightness < darkest[0] - 0.003;

/** Is it a light colour that stays? Any other one has no mirror yet. */
const isStable = (text: string, lightness: number) =>
  Math.abs(parseColor(currentRender().made('bg', text))![0] - lightness) < 0.02;

/** Is it from an expression of a page with light-dark()? A light page has shown the other half. */
const isHalf = (text: string) => hasOwnHalves() && text.startsWith('oklch(');

/** null: that cannot be told from the colour. 'both': the page has one that was and one that was not. */
type Answer = boolean | 'both' | null;

/** Was a background about as dark on the page? */
function wasAsDark(text: string): Answer {
  let answer = answers.get(text);
  if (answer !== undefined) return answer;
  const [lightness = 0] = parseColor(text) ?? [];
  if (isHalf(text)) answer = null;
  else if (isDarker(lightness)) answer = true;
  else if (lightness > 0.5) answer = isStable(text, lightness) || null;
  else {
    const sources = currentRender().sourcesOf('bg', text, []).map(parseColor);
    const same = sources.filter((source) => source![0] - lightness < 0.06).length;
    if (!sources.length) answer = null;
    else answer = same && same < sources.length ? 'both' : same > 0;
  }
  answers.set(text, answer);
  return answer;
}

/** The colour that a ground had on the page, as far as that is known: a strong one gets darker. */
export function pageColorOf({ element, rgb }: Ground): Rgb {
  const text = element ? getComputedStyle(element).backgroundColor : '';
  const lightness = parseColor(text)?.[0] ?? 0;
  const sources = text.startsWith('rgb') ? currentRender().sourcesOf('bg', text, []) : [];
  const same = sources.map(parseColor).find((one) => Math.abs(one![0] - lightness) < 0.06);
  return same ? rgbOf(same) : rgb;
}

/** The same for all colours of a background. `ink`: the text on it tells when they do not. */
export function isAsBefore(texts: string[], ink: string): boolean | null {
  const [first = null, ...others] = new Set(texts.map(wasAsDark));
  if (typeof first === 'boolean' && !others.length) return first;
  if (isLifted(ink)) return false;
  if (ink !== pageInk && !isHalf(ink) && (parseColor(ink)?.[0] ?? 0) >= 0.94) return true;
  // most of a page that is not left alone was light
  return first === 'both' && !others.length ? false : null;
}

export const COLOR = /(?:rgba?|oklch|oklab|lab|lch|color)\([^()]*\)/g;
const PICTURE = /^(?:img|video|canvas)$/;
const PHOTO: Rgb = [128, 128, 128];
const DIMMED: Rgb = [60, 60, 60];

const mean = (colors: Color[]): Rgb =>
  rgbOf([colors.reduce((sum, [l]) => sum + l, 0) / colors.length, 0, 0, 1]);

function lookAtPaint(element: Element): Ground | null {
  const style = getComputedStyle(element);
  if (/fixed|sticky/.test(style.position)) floating.add(element);
  if (PICTURE.test(element.localName)) {
    const isDimmed = /brightness|invert/.test(style.filter);
    return { element, rgb: isDimmed ? DIMMED : PHOTO, isKept: !isDimmed };
  }
  const { backgroundColor, backgroundImage: image, color } = style;
  const fill = solid(backgroundColor);
  if (image.includes('url(') && (!fill || style.backgroundSize.includes('cover'))) {
    const what = shownIn(image);
    if (what === 'page') return { element, rgb: PHOTO, isKept: true };
    // there is nothing behind the lines of a drawing
    if (what !== 'ink') return { element, rgb: DIMMED, isKept: null };
  }
  const stops = (image.match(COLOR) ?? []).filter(solid);
  if (stops.length) {
    const rgb = mean(stops.map((stop) => solid(stop)!));
    return { element, rgb, isKept: isAsBefore(stops, color) };
  }
  return fill && { element, rgb: rgbOf(fill), isKept: isAsBefore([backgroundColor], color) };
}

/** What an element paints behind what is in it, or null. */
export function paintOf(element: Element): Ground | null {
  let paint = paints.get(element);
  if (paint === undefined) paints.set(element, (paint = lookAtPaint(element)));
  return paint;
}

// ---- everything at once ----

/** Elements in the same place with the same name, classes, id and inline style. They look alike. */
export type Kind = {
  name: string;
  id: string;
  style: string | null;
  /** null: it was the top of a walk. */
  parent: Kind | null;
  /** The kinds in it, by their classes. */
  inside: Map<string | null, Kind[]>;
  /** The first ones, what the first of all paints, and what it is painted on. */
  alike: Element[];
  paint: Ground | null;
  outer: Ground;
  /** So many of them were not shown before the first one that is. */
  hidden: number;
};
const MAX_ALIKE = 12;
/** So many of a kind that is not shown are told about. */
const MAX_HIDDEN = 3;
const SILENT = /^(?:script|style|template|link|meta|noscript|source|datalist)$/;

/** What is in them is no part of the page, or is looked at as one. */
const CLOSED = /^(?:svg|img|video|canvas|iframe|object|embed|select|script|style|template)$/;

/** It has no box, but what is in it has. `isIn`: what it is in is shown. */
function isWrapper(element: Element, isIn: boolean): boolean {
  const parent = parentOf(element);
  if (parent && !isIn && !isVisible(parent)) return false;
  return !isSkipped(element) && getComputedStyle(element).display === 'contents';
}

/**
 * Walks over elements and everything in them, and asks only the first of each kind what it paints.
 * `onHidden` gets the parts that are not shown.
 */
export function walk(tops: Iterable<Element>, onHidden: (top: Element) => void): Kind[] {
  const kinds: Kind[] = [];
  type Around = { parent: Kind | null; same: Kind['inside']; ground: Ground; depth: number };
  const visit = (element: Element, { parent, same: around, ground, depth }: Around) => {
    if (left-- <= 0 || depth > MAX_DEPTH) return void (isWhole = false);
    const plain = real(element);
    const { localName: name, id } = plain;
    const [names, style] = [plain.getAttribute('class'), plain.getAttribute('style')];
    let same = around.get(names);
    if (!same) around.set(names, (same = []));
    let kind = same.find((one) => one.name === name && one.id === id && one.style === style);
    if (!kind) {
      const inside: Kind['inside'] = new Map();
      kind = { name, id, style, parent, inside, alike: [], paint: null, outer: ground, hidden: 0 };
      same.push(kind);
    }
    if (!kind.alike.length) {
      if (!isVisible(element) && (kind.hidden || !isWrapper(element, !!parent))) {
        if (kind.hidden++ < MAX_HIDDEN && !SILENT.test(name)) onHidden(element);
        return;
      }
      kind.paint = paintOf(element);
      // in a slot it is painted on what the shadow root of its parent has there
      kind.outer = plain.assignedSlot ? above(element) : ground;
      kinds.push(kind);
    } else if (!paints.has(element) && !PICTURE.test(name)) {
      paints.set(element, kind.paint && { ...kind.paint, element });
    }
    if (kind.alike.length < MAX_ALIKE) kind.alike.push(element);
    if (kind.paint) painted.push(element);
    if (CLOSED.test(name)) return;
    const own = paints.get(element) ?? (plain.assignedSlot ? above(element) : ground);
    const inner = { parent: kind, same: kind.inside, ground: own, depth: depth + 1 };
    for (let at = plain.firstElementChild; at; at = real(at).nextElementSibling) visit(at, inner);
  };
  const places = new Map<Node | null, Around>();
  for (const top of tops) {
    const { parentNode } = real(top);
    let around = places.get(parentNode);
    if (!around) {
      around = { parent: null, same: new Map(), ground: above(top), depth: 0 };
      places.set(parentNode, around);
    }
    visit(top, around);
  }
  return kinds;
}

const middleOf = ({ left, top, width, height }: DOMRect) =>
  [left + width / 2, top + height / 2] as const;

const hostOf = (element: Element): Element | undefined =>
  (real(element).getRootNode() as Partial<ShadowRoot>).host;

/** Is an element in another one, also one outside of its shadow root? */
export function isWithin(element: Element, container: Element): boolean {
  for (let at: Element | undefined = element; at; at = hostOf(at)) {
    if (isIn(at, container)) return true;
  }
  return false;
}

/** Are they in different parts of the page, so that only their places tell what is on top? */
const areApart = (one: Element, other: Element) => !isWithin(one, other) && !isIn(other, one);

/** A layer for the pointer that has no opacity yet is a ground only for what is in it. */
const isSeen = (element: Element) => isVisible(element, { opacityProperty: true });

/** The boxes of what is painted. `isAll`: also of what is dark because of us. */
function boxesOf(isAll: boolean): Box[] {
  const known = isAll ? boxes : staying;
  if (known) return known;
  const all: Box[] = [];
  for (const element of painted) {
    const { isKept } = paintOf(element) ?? { isKept: false };
    // of what is skipped no box may be asked for
    if ((!isAll && isKept === false) || !isSeen(element)) continue;
    // plain numbers: they are read very often
    const { left, top, right, bottom } = boxOf(element);
    all.push({ element, isKept, left, top, right, bottom });
  }
  if (isAll) boxes = all;
  else staying = all;
  return all;
}

/**
 * Is there nothing at the middle of an element that could be another ground for it than the one
 * that it is in? On what changed only something counts that did not.
 */
function isAlone(element: Element, box: DOMRect, outer: Ground): boolean {
  const [x, y] = middleOf(box);
  return !boxesOf(outer.isKept !== false).some(
    ({ element: other, left, top, right, bottom }) =>
      left <= x && right >= x && top <= y && bottom >= y && areApart(element, other),
  );
}

/** A dark sheet over the whole window, below a dialog: the page is not on it. */
const isBackdrop = ({ element, left, top, right, bottom }: Box) =>
  floating.has(element) && (right - left) * (bottom - top) > 0.8 * innerWidth * innerHeight;

/** Does something that stays and that an element is not in lie behind a part of it, or on it? */
export function isOverKept(element: Element): boolean {
  const all = boxesOf(false);
  if (!all.length) return false;
  const { left, top, right, bottom } = boxOf(element);
  return all.some((box) => {
    if (!box.isKept || box.left >= right || box.right <= left) return false;
    if (box.top >= bottom || box.bottom <= top || !areApart(element, box.element)) return false;
    const order = real(element).compareDocumentPosition(box.element);
    return !(order & Node.DOCUMENT_POSITION_FOLLOWING && isBackdrop(box));
  });
}

// ---- one element ----

/** Everything at a point of the window, also what is in the same shadow root as an element. */
const stackAt = (x: number, y: number, element: Element) =>
  (real(element).getRootNode() as Document | ShadowRoot).elementsFromPoint(x, y);

/** What is painted at a point of the window by something that is not in `except`. */
export function paintAt(x: number, y: number, except: Element): Ground | null {
  for (const element of stackAt(x, y, except)) {
    const paint = isIn(element, except) ? null : paintOf(element);
    if (paint) return paint;
  }
  return null;
}

/** Does a box go on above or below it in what turned dark, like a tab and its page? */
export function isJoined(box: Element, fill: Rgb): boolean {
  const { left, width, top, bottom } = boxOf(box);
  return [top - 2, bottom + 2].some((y) => {
    const next = paintAt(left + width / 2, y, box);
    return next?.isKept === false && contrast(next.rgb, fill) < 1.02;
  });
}

/** Does an element reach as far as this box? */
export function isAround(element: Element, { left, top, right, bottom }: DOMRect): boolean {
  const box = boxOf(element);
  return (
    box.left < left + 2 && box.top < top + 2 && box.right > right - 2 && box.bottom > bottom - 2
  );
}

/** What lies below an element, or null where that cannot be seen now and was not before. */
function groundBelow(element: Element, outer: Ground): Ground | null {
  const box = boxOf(element);
  if (isWhole && isAlone(element, box, outer)) {
    below.delete(element);
    return outer;
  }
  const stack = stackAt(...middleOf(box), element);
  const from = stack.findIndex((one) => isIn(one, element));
  if (from < 0) {
    const known = below.get(element);
    return known && isVisible(known) ? (paintOf(known) ?? outer) : null;
  }
  for (const other of stack.slice(from)) {
    if (other === outer.element) break;
    if (isIn(other, element) || isIn(element, other) || !isAround(other, box)) continue;
    const paint = isSeen(other) ? paintOf(other) : null;
    if (!paint) continue;
    below.set(element, other);
    return paint;
  }
  below.delete(element);
  return outer;
}

/** What an element is painted on by the ones that it is in. */
export function above(element: Element): Ground {
  let ground: Ground | null = null;
  for (let at = parentOf(element); at && !ground; at = parentOf(at)) ground = paintOf(at);
  return ground ?? canvas;
}

/**
 * What an element lies on. The page can have put it on something that it is not in: `isSeen` is
 * false when that was not looked for, because the element is not in view.
 */
export function groundOf(element: Element): Place {
  let place = places.get(element);
  if (!place) {
    const outer = above(element);
    const seen = groundBelow(element, outer);
    places.set(element, (place = { ground: seen ?? outer, isSeen: !!seen }));
  }
  return place;
}

/** What stays and is on most sides of something that hangs over the edge of it, or null. */
export function groundBeside(element: Element): Ground | null {
  const box = boxOf(element);
  const [x, y] = middleOf(box);
  const sides = [
    paintAt(x, box.top - 2, element),
    paintAt(x, box.bottom + 2, element),
    paintAt(box.left - 2, y, element),
    paintAt(box.right + 2, y, element),
  ].filter((side) => side?.isKept);
  const ground = sides.length > 2 && sides.find((side) => !isIn(element, side!.element!));
  if (!ground) return null;
  places.set(element, { ground, isSeen: true });
  return ground;
}

/** Does an element lie on a ground that is as on the page? null: not known without a look at it. */
export function isOnKept(element: Element): boolean | null {
  const place = places.get(element);
  const { isKept } = place?.ground ?? above(element);
  if (isKept !== false || place?.isSeen) return isKept;
  return isWhole && !isOverKept(element) ? false : null;
}

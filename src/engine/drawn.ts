import { contrast, over, type Rgb, rgbOf } from '../core/color/contrast.ts';
import { type Color, parseColor } from '../core/color/parse.ts';
import { printColor, type Role } from '../core/color/roles.ts';
import { TURNS } from '../core/rewrite/filters.ts';
import { real } from './form.ts';
import {
  boxOf,
  COLOR,
  type Ground,
  groundBeside,
  groundOf,
  isAround,
  isDarker,
  isJoined,
  isOverKept,
  type Kind,
  paintOf,
  PICTURE,
  solid,
} from './grounds.ts';
import { changeOf } from './images.ts';
import { currentRender } from './sheets.ts';
import { isSkipped, parentOf, styleOf } from './style.ts';

// What a page draws on a ground that stays (docs/RUNTIME.md section 16): lines, dots, labels and
// logos. It has the right colours for that ground, and a light line would go dark on it.

export type Form =
  /** It keeps the colours of the page, and so does everything in it. */
  | 'whole'
  /** Only the element itself keeps them. */
  | 'box'
  | '::before'
  | '::after'
  /** Its lines keep the colours that they have now, whatever becomes of its ground. */
  | 'edge'
  /** The same for its fill, of which only a rim is seen. */
  | 'rim'
  /** A drawing that was hardly seen on a light ground. */
  | 'faint'
  /** Its picture, or the one of a part of it, is the one of the page. */
  | 'picture';
export type Shape = { form: Form; element: Element; ground: Ground; picture?: Picture };
/** `isPlate`: it is light from edge to edge. */
export type Picture = { part: '' | '::before' | '::after'; isPlate: boolean };

/** A label is not larger than this, and has few elements in it. A light panel is not kept. */
const MAX_TALL = 72;
export const MAX_AREA = 19200;
const MAX_INSIDE = 8;
/** So many of a kind are waited for that are not in view. */
const MAX_WAITING = 3;
/** So thin a box is a line, however long. */
const THIN = 4;
/** Chroma of a colour that says something, also after the background role has taken a part of it. */
export const STRONG = 0.07;

const isSmall = ({ width, height }: DOMRect) =>
  Math.min(width, height) <= THIN || (height <= MAX_TALL && width * height <= MAX_AREA);

// ---- colours ----

const ROLES: Role[] = ['bg', 'bd', 'fg'];
const print = ([l, c, h, alpha]: Color) => printColor([l, c, h], alpha);
/** Answers of one look: the engine meets more colours all the time. */
let answers = new Map<string, boolean>();

/** Can a computed colour be one of ours? Then the page had another one. */
function isOurs(text: string): boolean {
  let answer = answers.get(text);
  if (answer !== undefined) return answer;
  const [lightness, , , alpha] = parseColor(text) ?? [0.5, 0, 0, 1];
  if (alpha < 0.04 || isDarker(lightness)) answer = false;
  // the browser has made it from an expression, or it is a stop: those are not remembered
  else if (!text.startsWith('rgb') || (alpha <= 0.5 && lightness < 0.5)) answer = true;
  else {
    const isOther = (source: string) => print(parseColor(source)!) !== text;
    const render = currentRender();
    answer = ROLES.some((role) => render.sourcesOf(role, text, []).some(isOther));
  }
  answers.set(text, answer);
  return answer;
}

const SIDES = ['top', 'right', 'bottom', 'left'];

/** The sides of a box that have a line, and the colour of each. */
export function linesOf(style: CSSStyleDeclaration): [name: string, color: string][] {
  // most have none
  if (style.borderWidth === '0px') return [];
  return SIDES.filter((side) => parseFloat(style.getPropertyValue(`border-${side}-width`)) >= 0.5)
    .map((side) => `border-${side}-color`)
    .map((name) => [name, style.getPropertyValue(name)]);
}

/** The colours of the rings around a box, and of what is drawn in its background. */
function colorsOf(style: CSSStyleDeclaration): string[] {
  const { boxShadow, backgroundImage } = style;
  const ring = style.outlineStyle === 'none' ? '' : style.outlineColor;
  const drawn = [boxShadow, backgroundImage.includes('url(') ? '' : backgroundImage, ring];
  return drawn.join(' ').match(COLOR) ?? [];
}

/** Did a fill that is seen change? */
function isTurned({ backgroundColor }: CSSStyleDeclaration, paint: Ground | null): boolean {
  if (paint) return paint.isKept === false;
  return (parseColor(backgroundColor)?.[3] ?? 0) > 0.1 && isOurs(backgroundColor);
}

// ---- drawings ----

const PARTS = 'path,rect,circle,ellipse,polygon,polyline,line,text,use,stop';
const MAX_PARTS = 12;

/** The colours in a drawing, of the parts that are not written alike. */
function* paintsOf(drawing: Element): Generator<string> {
  const met = new Set<string>();
  for (const part of drawing.querySelectorAll(PARTS)) {
    const names = [part, part.parentElement!].map((one) =>
      ['fill', 'stroke', 'class', 'style'].map((name) => one.getAttribute(name)).join('|'),
    );
    if (met.has(names.join())) continue;
    if (met.size === MAX_PARTS) return;
    met.add(names.join());
    const { fill, stroke, stopColor } = styleOf(part);
    for (const text of part.localName === 'stop' ? [stopColor] : [fill, stroke]) {
      if (/^[a-z]+\([^#"]*\)$/.test(text)) yield text;
    }
  }
}

/**
 * Were all paints of a drawing nearly the colour of the light ground it was on? One in just that
 * colour is on something else, that nobody has found.
 */
function isFaint(drawing: Element, { rgb }: Ground): boolean {
  const [r, g, b] = rgb;
  const sources = currentRender().sourcesOf('bg', `rgb(${r}, ${g}, ${b})`, []);
  const grounds = sources.map((source) => rgbOf(parseColor(source)!));
  let count = 0;
  for (const text of paintsOf(drawing)) {
    const color = parseColor(text);
    if (!color || color[0] < 0.8) return false;
    const step = Math.min(...grounds.map((ground) => contrast(over(color, ground), ground)));
    if (step < 1.004 || step > 1.2) return false;
    count++;
  }
  return count > 0;
}

/** All colours that a shape is drawn with now. */
export function colorsIn({ form, element }: Shape): string[] {
  if (element.localName === 'svg') return [...paintsOf(element)];
  const style = styleOf(element, form.startsWith('::') ? form : null);
  return [style.backgroundColor, ...linesOf(style).map(([, color]) => color), ...colorsOf(style)];
}

// ---- pictures ----

type Part = [part: Picture['part'], style: CSSStyleDeclaration];

/** Where a kind shows a picture of ours. With a light panel among them everything stays ours. */
function picturesOf({ name, alike }: Kind, parts: (Part | null)[]): Picture[] {
  const pictures: Picture[] = [];
  // a rule for an <img> is for all like it
  for (const element of name === 'img' ? alike : alike.slice(0, 1)) {
    for (const [part, style] of parts.filter((one) => one !== null)) {
      const image = name === 'img' ? (element as HTMLImageElement) : undefined;
      const change = changeOf(image ? getComputedStyle(image) : style, image);
      if (!change) continue;
      const isPlate = change === 'light';
      if (isPlate && !isSmall(boxOf(element))) return [];
      pictures.push({ part, isPlate });
    }
  }
  return pictures;
}

// ---- one kind ----

const PSEUDO = ['::before', '::after'] as const;

/** Is only a rim of a box seen, because of what is in it? */
function isRim(element: Element, { width, height }: DOMRect): boolean {
  const covers: Element[] = [];
  let open = width * height;
  for (const one of [...real(element).querySelectorAll('*')].slice(0, 60)) {
    if (covers.some((cover) => cover.contains(one)) || isSkipped(one) || !paintOf(one)) continue;
    covers.push(one);
    const box = boxOf(one);
    open -= box.width * box.height;
  }
  return covers.length > 0 && open < 0.4 * width * height && open <= MAX_AREA;
}

const isStrong = ([r, g, b]: Rgb) => {
  const color = parseColor(`rgb(${r}, ${g}, ${b})`);
  return !!color && color[1] >= STRONG;
};

/** Is a ::before or ::after about as large as its element? */
export function isCover({ content, width, height }: CSSStyleDeclaration, element: Element) {
  if (content === 'none') return false;
  const box = boxOf(element);
  return parseFloat(width) > 0.8 * box.width && parseFloat(height) > 0.8 * box.height;
}

const FIELDS = 'input,select,textarea';
function isPlain(element: Element): boolean {
  const plain = real(element);
  if (plain.matches(FIELDS) || plain.querySelector(FIELDS)) return false;
  return plain.querySelectorAll('*').length <= MAX_INSIDE;
}

type Page = {
  /** Is an element in the care of the rules for buttons? `isKept`: with everything in it. */
  isButton(element: Element, isKept: boolean): boolean;
  /** Has an element looked at when it is in view. */
  wait(element: Element): void;
};

/** What is drawn on grounds that stay, one of each kind. It gives a list for every kind. */
export function* shapesIn(kinds: Kind[], page: Page): Generator<Shape[]> {
  /** Kinds that are taken care of with everything in them. */
  const closed = new Set<Kind>();
  answers = new Map();
  for (const kind of kinds) yield shapesOf(kind, page, closed);
}

/** What the elements of one kind draw. */
function shapesOf(kind: Kind, { isButton, wait }: Page, closed: Set<Kind>): Shape[] {
  const shapes: Shape[] = [];
  const { name, alike, parent, paint, outer } = kind;
  const [element] = alike as [Element];
  if ((parent && closed.has(parent)) || isButton(element, true)) {
    closed.add(kind);
    return shapes;
  }
  const isOver = !outer.isKept && isOverKept(element);
  const isOn = !!outer.isKept || isOver;
  let place: Omit<Shape, 'form'> | null | undefined;
  /** One of them that is seen, and what is below it, when that stays and goes all around it. */
  const below = () => {
    if (place !== undefined) return place;
    place = null;
    let unseen = 0;
    for (const one of alike) {
      const { ground, isSeen } = groundOf(one);
      if (!isSeen) {
        if (unseen++ < MAX_WAITING) wait(one);
        continue;
      }
      const base = ground.element;
      const isIn = !base || base === document.body || isAround(base, boxOf(one));
      if (ground.isKept && isIn) place = { element: one, ground };
      break;
    }
    return place;
  };
  const add = (form: Form, at: Omit<Shape, 'form'> | null) => at && shapes.push({ form, ...at });
  const style = styleOf(element);
  // what the page turns around with a filter has the other lightness from us, without the filter
  const isTurnedAround = (one = style) => one.getPropertyValue(TURNS) !== '';
  const around = parentOf(element);

  if (name === 'svg') {
    if (isOn) {
      if (!isTurnedAround() && below() && [...paintsOf(element)].some(isOurs))
        add('whole', below());
    } else if (outer.isKept === false && isFaint(element, outer)) {
      add('faint', { element, ground: outer });
    }
    return shapes;
  }
  // of what turned dark on a dark page only a rim counts
  const mayBeRim = !!paint && isStrong(paint.rgb) && !!real(element).firstElementChild;
  if (!isOn && !paint?.isKept && !mayBeRim) return shapes;
  const isPicture = PICTURE.test(name);
  const parts: (Part | null)[] = isPicture
    ? []
    : PSEUDO.map((name) => {
        const part = styleOf(element, name);
        return part.content === 'none' ? null : [name, part];
      });
  const fill = style.backgroundColor;
  // also for one whose lines are kept already: a picture can come later
  const isFilled = name !== 'img' && !!solid(fill);
  const mayShow = isFilled ? paint?.isKept : isOn;
  const pictures = mayShow ? picturesOf(kind, [['', style], ...parts]) : [];
  // its own filter is given back with it, not the one of what it is in
  if (pictures.length && !(around && isTurnedAround(getComputedStyle(around)))) {
    const at = isFilled ? { element, ground: paint! } : below();
    if (at) for (const picture of pictures) shapes.push({ form: 'picture', ...at, picture });
    if (name === 'img') return shapes;
  }
  if (style.colorScheme === 'light' || isTurnedAround()) return shapes;
  // when it is a colour that stays the rule changes nothing
  const isUnknown = isFilled && paint?.isKept === null && !fill.startsWith('rgb');
  const isPlate =
    isUnknown ||
    isTurned(style, paint) ||
    (!paint && parts.some((part) => part && isTurned(part[1], null) && isCover(part[1], element)));
  const box = boxOf(element);
  if (isPlate) {
    const isLabel = isOn && isSmall(box) && isPlain(element) && !isButton(element, false);
    const at = isLabel ? (below() ?? (isOver && besideOf(alike))) : null;
    if (at && !isJoined(at.element, paint?.rgb ?? [0, 0, 0])) {
      add('whole', at);
      closed.add(kind);
    } else if (paint && isStrong(paint.rgb) && isRim(element, box)) {
      add('rim', { element, ground: outer });
    }
    return shapes;
  }
  if (paint?.isKept === null) return shapes;
  const hasLine = linesOf(style).some(([, color]) => isOurs(color));
  if (hasLine && !isPicture && (box.width > innerWidth / 2 || !isOn)) {
    // a bar can get another ground while the page is scrolled
    add('edge', paint ? { element, ground: paint } : below());
  } else if (isOn && (hasLine || colorsOf(style).some(isOurs)) && below()) {
    const isLabel = isSmall(box) && isPlain(element) && !isPicture;
    add(isLabel ? 'whole' : 'box', below());
    if (isLabel) {
      closed.add(kind);
      return shapes;
    }
  }
  for (const part of parts) {
    if (!part || part[1].colorScheme === 'light') continue;
    const [form, look] = part as [Form, CSSStyleDeclaration];
    const size = { width: parseFloat(look.width), height: parseFloat(look.height) } as DOMRect;
    const colors = [...linesOf(look).map(([, color]) => color), ...colorsOf(look)];
    const isDrawn = isTurned(look, null) ? isSmall(size) : colors.some(isOurs);
    if (isDrawn) add(form, paint ? { element, ground: paint } : isOn ? below() : null);
  }
  return shapes;
}

/** One of them that hangs over the edge of something that stays. */
function besideOf(alike: Element[]): Omit<Shape, 'form'> | null {
  for (const element of alike) {
    const ground = groundBeside(element);
    if (ground) return { element, ground };
  }
  return null;
}

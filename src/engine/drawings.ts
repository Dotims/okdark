import { parseColor } from '../core/color/parse.ts';
import type { Color } from '../core/color/parse.ts';
import { stays } from '../core/color/roles.ts';
import type { Gate } from '../core/rewrite/gate.ts';
import { isDark, isPale, isPicture, isVivid, PAINTS } from '../core/rewrite/paints.ts';
import { isCode, isFlag, type Shape, type Sides, spans } from '../core/rewrite/shapes.ts';
import { attribute } from './attributes.ts';
import { real } from './form.ts';

// What an inline SVG is, by its paints together: an icon, a chart or a picture (R43 and R44).
// The root of the drawing gets switches that every paint inside listens to (otherPaints()).

const FLIP = '--dm--flip:;--dm--mixed:';
const KEEP = '--dm--flip:initial;--dm--mixed:;--dm--keep:;--dm--line:';

/** What these rules are for, and texts: they say what a drawing is. */
export const TELLING = 'svg text,svg style,mask,pattern,svg[preserveAspectRatio="none"]';
/** Rules that every root with drawings needs. */
export const DRAWINGS = [
  // brightness, not colour. Shapes without a paint are black in it, unless the drawing names one
  `:where(mask){${KEEP}}`,
  `:where(mask:not([fill],[fill] *)){fill:#000}`,
  `:where(pattern){${FLIP}}`,
  // stretched to its box: the edge of a section, so it takes part in the colour of surfaces
  `:where(svg[preserveAspectRatio="none"]){${FLIP};--dm--keep:}`,
];

/** The outermost svg around an element, or the symbol: it is painted where it is used. */
export function drawingOf(element: Element): Element | null {
  const symbol = element.closest('symbol');
  if (symbol) return symbol;
  const root = element.closest('svg');
  const around = root?.parentElement;
  return (around && drawingOf(real(around))) ?? root;
}

const HIDDEN = 'mask,mask *,clipPath,clipPath *';
const UNSEEN = `${HIDDEN},defs *,pattern *,marker *`;
const PAINTED = ':is([fill],[stroke],[stop-color],[style])';
const SHAPES = ':is(path,rect,circle,ellipse,polygon,polyline,text,image,use)';
const BARS = 'rect,path,circle,ellipse,polygon,g:not(:has(text))';
const TEXTLESS = ':not(:has(text))';
const BLACK: Color = [0, 0, 0, 1];
/** How many elements of a large drawing are looked at. */
const LOOKS = 100;

/** A colour, and the selector text that its root needs to have this paint. */
type Paint = { color: Color; at: string };

function inside(root: Element, selector: string, hidden: string): SVGElement[] {
  const symbols = root.localName === 'symbol' ? '' : ',symbol,symbol *';
  const found: SVGElement[] = [];
  for (const element of root.querySelectorAll(`${selector}:not(${hidden}${symbols})`)) {
    if (element instanceof SVGElement) found.push(element);
    if (found.length === LOOKS) break;
  }
  return found;
}

/** The paint that an element names itself, and the selector text for it. */
const own = (element: Element, name: string): [text: string, selector: string | null] => {
  const inline = (element as SVGElement).style.getPropertyValue(name);
  if (inline) return [inline, attribute('style', element.getAttribute('style')!)];
  const text = element.getAttribute(name)?.trim() ?? '';
  return [text, text && attribute(name, element.getAttribute(name)!)];
};

/** The fill of a shape, also one it inherits. Null: none, or not known. */
function fillOf(shape: Element, root: Element): Paint | null {
  let path = '';
  for (let at = shape; ; at = real(at.parentElement!)) {
    const [text, selector] = own(at, 'fill');
    const here = at === root ? '' : at.localName;
    if (text) {
      const color = /^currentcolor$/i.test(text) ? BLACK : parseColor(text);
      const whole = `${here}${selector}${path}`;
      return color && selector ? { color, at: here ? `:has(${whole})` : whole } : null;
    }
    if (at === root) return { color: BLACK, at: `:not([fill])${path && `:has(${path})`}` };
    path = `>${here}:not([fill])${path}`;
  }
}

/** Every paint in a drawing once: of attributes, inline styles and the classes of its own <style>. */
function paintsOf(root: Element): Paint[] {
  const paints: Paint[] = [];
  const add = (text: string, at: string | null) => {
    const color = /^currentcolor$/i.test(text) ? BLACK : parseColor(text);
    if (!color || !at || paints.some((paint) => String(paint.color) === String(color))) return;
    paints.push({ color, at });
  };
  for (const element of [root, ...inside(root, PAINTED, HIDDEN)]) {
    for (const name of PAINTS.keys()) {
      const [text, selector] = own(element, name);
      add(text, element === root ? selector : `:has(${selector})`);
    }
  }
  for (const { sheet } of root.querySelectorAll<SVGStyleElement>('style')) {
    for (const rule of sheet?.cssRules ?? []) {
      const name = rule instanceof CSSStyleRule && /^\.[\w-]+(?=$|,)/.exec(rule.selectorText)?.[0];
      if (!name) continue;
      for (const paint of PAINTS.keys())
        add((rule as CSSStyleRule).style.getPropertyValue(paint), `:has(${name})`);
    }
  }
  return paints;
}

/** Of a drawing with less than 2 every paint is ink: one colour, and it is not white. */
export function weightOf(element: SVGElement): number {
  if (element.matches(TELLING)) return 2;
  let weight = 0;
  for (const name of PAINTS.keys()) {
    const [text] = own(element, name);
    const color = parseColor(text);
    if (color) weight += isPale(color) ? 2 : 1;
    else if (/^currentcolor$/i.test(text)) weight++;
  }
  return weight;
}

const shapeOf = (element: Element): Shape => ({
  name: element.localName,
  get: (attribute) => element.getAttribute(attribute),
});

/** Selector text for the size of a root, and its two sides. */
function sizeOf(root: Element): [text: string, sides: Sides] {
  const box = root.getAttribute('viewBox');
  const names = box ? ['viewBox'] : ['width', 'height'];
  const text = names.map((name) => attribute(name, root.getAttribute(name) ?? '') ?? '').join('');
  const sides = box
    ? box
        .trim()
        .split(/[\s,]+/)
        .slice(2)
    : names.map((name) => root.getAttribute(name));
  return [text, [parseFloat(sides[0] ?? ''), parseFloat(sides[1] ?? '')]];
}

/**
 * The first shape that is seen, if it covers the whole drawing (`least` 2), or the first of all that
 * goes from edge to edge (1).
 */
function plateOf(root: Element, least: number): Paint | null {
  const [size, sides] = sizeOf(root);
  for (const shape of inside(root, SHAPES, UNSEEN)) {
    const [text, selector] = own(shape, 'fill');
    const isFaint = ['opacity', 'fill-opacity'].some(
      (name) => Number(shape.getAttribute(name) ?? 1) < 0.5,
    );
    if (text === 'none' || isFaint) continue;
    const name = shape.localName;
    if (spans(shapeOf(shape), sides) < least) {
      if (least === 2) return null;
      continue;
    }
    const color = text ? parseColor(text) : fillOf(shape, root)?.color;
    if (!color || color[3] < 0.5 || (!text && color !== BLACK)) return null;
    const box = name === 'path' ? ['d'] : ['x', 'y', 'width', 'height'];
    const values = box.map((name) => [name, shape.getAttribute(name)] as const);
    const where = values.map(([name, value]) => (value ? attribute(name, value) : '')).join('');
    return { color, at: `${size}:has(${name}${where}${selector || ':not([fill])'})` };
  }
  return null;
}

/** Selector and switches for a drawing, or null for one in which every paint is ink. */
function classify(root: Element): [where: string, switches: string] | null {
  const texts = inside(root, 'text', HIDDEN).map((text) => fillOf(text, root));
  const inks = texts.filter((paint) => paint !== null);
  const paints = paintsOf(root);
  const colors = paints.map(({ color }) => color);
  const plate = plateOf(root, 2);
  if (inks.length && inks.every(({ color }) => isPale(color))) {
    // made for a dark ground, its own or that of the page
    const names = ['id', 'class'].map((name) => [name, root.getAttribute(name)] as const);
    const signature = names.map(([name, value]) => (value ? attribute(name, value) : '')).join('');
    return [`${signature}${sizeOf(root)[0]}${inks[0]!.at}`, KEEP];
  }
  // a ground of its own that does not change, or a code: only dark on light can be scanned
  const boxes = () => root.querySelectorAll('path,rect,use').values().map(shapeOf);
  if (plate && (stays(plate.color) || (colors.length <= 2 && isCode(boxes())))) {
    return [plate.at, KEEP];
  }
  if (texts.length) return [inks.find(({ color }) => !isPale(color))?.at ?? ':has(text)', FLIP];

  if (isPicture(colors)) {
    const plain = paints.filter(({ color }) => !isVivid(color)).slice(0, 4);
    return [`${plain.map(({ at }) => at).join('')}${TEXTLESS}`, KEEP];
  }
  let stripe: Paint | null = null;
  if (isFlag(sizeOf(root)[1], colors, () => !!(stripe = plateOf(root, 1)))) {
    return [stripe!.at + TEXTLESS, KEEP];
  }
  const pale = paints.find(({ color }) => isPale(color));
  const dark = paints.find(({ color }) => isDark(color)) ?? (pale && blackOf(root));
  if (pale && dark) return [dark.at + pale.at, FLIP];
  const vivid = paints.find(({ color }) => isVivid(color));
  const other = vivid && paints.find((paint) => paint !== vivid);
  return other ? [vivid.at + other.at, '--dm--mixed:'] : null;
}

/** A shape that names no paint: it is black. */
function blackOf(root: Element): Paint | undefined {
  for (const shape of inside(root, SHAPES, UNSEEN)) {
    const fill = !/^(?:image|use)$/.test(shape.localName) && fillOf(shape, root);
    if (fill && fill.color === BLACK) return fill;
  }
  return undefined;
}

/** Calls `add` with key and text of the rule for the root of a drawing, if it needs one. */
export function drawingRule(root: Element, add: (key: string, rule: string) => void, gate: Gate) {
  const found = classify(root);
  if (!found) return;
  const [where, switches] = found;
  const rule = (selector: string, text: string) => add(selector, gate.wrap('', selector, text));
  if (switches !== KEEP) {
    const name = `${root.localName}:where(${where})`;
    rule(name, switches);
    // the bars of a chart are large: not as light as its text, which can be in a group with a fill
    if (root.querySelector('text')) rule(`${name} :where(${BARS})`, '--dm--bar:');
    return;
  }
  // stronger than FLIP: a picture has pairs of colours that are also in icons
  rule(`${root.localName}:not(a):where(${where})`, switches);
  const black = blackOf(root);
  if (black) rule(`${root.localName}:not(a):where(${where}${black.at})`, 'fill:#000');
}

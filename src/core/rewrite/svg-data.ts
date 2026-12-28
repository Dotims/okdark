import { type Color, parseColor } from '../color/parse.ts';
import { svgSlot } from '../template/slots.ts';
import { sameKey } from './lines.ts';
import { iconRoles, isPicture } from './paints.ts';
import { isCode, isFlag, type Shape, type Sides, spans } from './shapes.ts';
import { cssUnescape } from './tokens.ts';

// Icons written into the style sheet as SVG text (docs/REWRITE-RULES.md R45).
const DATA_URL = /^url\(\s*(["']?)data:image\/svg\+xml((?:;[^,]*)?),([\s\S]*)\1\s*\)$/i;
const PAINT =
  /((?:fill|stroke|stop-color|color)\s*(?:=\s*["']?|:\s*))(#[0-9a-fA-F]{3,8}(?![0-9a-zA-Z])|(?:rgb|hsl)a?\([^()]*\)|[a-zA-Z]+)/g;
const MASKS = /(<mask\b[\s\S]*?<\/mask>)/i;
const VIEW_BOX = /\bviewBox\s*=\s*["']?\s*[-\d.e]+[\s,]+[-\d.e]+[\s,]+([\d.e]+)[\s,]+([\d.e]+)/i;
const UNPAINTED_SHAPE =
  /<(?:path|circle|rect|ellipse|polygon|polyline|text)\b(?![^>]*[\s"';]fill\s*[=:])[^>]*>/i;
const NO_FILL = /\sfill\s*[=:]\s*["']?none\b/i;
const MAX_TOKEN = 16384;
const MAX_RATIO = 3;

const isCurrent = (paint: string) => /^currentcolor$/i.test(paint);

function decode(params: string, body: string): string | null {
  try {
    if (!/;base64/i.test(params))
      return decodeURIComponent(body.replace(/%(?![0-9a-f]{2})/gi, '%25'));
    const bytes = Uint8Array.from(atob(body.replace(/\s+/g, '')), (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

/** The value of an attribute in the text of a tag. */
const attributeOf = (tag: string, name: string) =>
  new RegExp(`\\s${name}\\s*=\\s*(["'])(.*?)\\1`, 'is').exec(tag)?.[2] ?? null;

function* shapesOf(svg: string): Generator<Shape> {
  for (const [tag, name] of svg.matchAll(/<(rect|path)\b[^>]*>/gi)) {
    if (!NO_FILL.test(tag)) {
      yield { name: name!.toLowerCase(), get: (attribute) => attributeOf(tag, attribute) };
    }
  }
}

/** Is it a picture in itself: many colours, a code to scan or a flag? */
function isLeftAlone(svg: string, colors: Color[], sides: Sides): boolean {
  if (isPicture(colors)) return true;
  const widest = () => Math.max(0, ...Iterator.from(shapesOf(svg)).map((s) => spans(s, sides)));
  if (isFlag(sides, colors, () => widest() > 0)) return true;
  return colors.length <= 2 && isCode(svg) && widest() === 2;
}

/**
 * A url() token with an SVG icon, recoloured and with slots. Null: the token is left alone.
 * `onInk`: the icon lies on a surface in the colour of the text.
 */
export function recolourSvg(token: string, onInk = false): string | null {
  if (token.length > MAX_TOKEN) return null;
  const url = DATA_URL.exec(token);
  if (!url) return null;
  const svg = decode(url[2]!, url[1] ? cssUnescape(url[3]!) : url[3]!);
  const root = svg && /<svg\b[^>]*>/i.exec(svg);
  // text that no XML document can hold, or that cannot be encoded again
  if (!root || /[\x01-\x03]/.test(svg) || !svg.isWellFormed()) return null;
  const box = VIEW_BOX.exec(root[0]);
  const [width, height] = box
    ? [+box[1]!, +box[2]!]
    : [parseFloat(attributeOf(root[0], 'width')!), parseFloat(attributeOf(root[0], 'height')!)];
  if (box && (width! > MAX_RATIO * height! || height! > MAX_RATIO * width!)) return null;

  // odd parts are masks: their paints are luminance, not colour, and stay
  const parts = svg.split(MASKS);
  const outside = parts.filter((_part, i) => i % 2 === 0);
  const paints = new Map<string, Color>();
  let black = false;
  for (const part of outside) {
    for (const [, , paint] of part.matchAll(PAINT)) {
      const color = parseColor(paint!);
      if (isCurrent(paint!)) black = true;
      else if (color) paints.set(sameKey(color), color);
    }
  }
  const colors = [...paints.values()];
  if (isLeftAlone(svg, colors, [width!, height!])) return null;

  // no fill on the root, and no mask that would inherit one: shapes without a paint are black
  const bare = parts.length === 1 && !/\sfill\s*=/i.test(root[0]);
  if (bare && !/<g\b[^>]*\sfill\s*=|<style\b/i.test(svg) && UNPAINTED_SHAPE.test(svg)) black = true;
  const roleOf = iconRoles(colors, black, onInk);

  let changed = bare;
  const repaint = (all: string, before: string, paint: string) => {
    const color = isCurrent(paint) ? null : parseColor(paint);
    const role = color ? roleOf(color) : isCurrent(paint) ? 'fg' : null;
    if (!role) return all;
    changed = true;
    return before + svgSlot(role, color ? paint : '#000');
  };
  let out = parts.map((part, i) => (i % 2 ? part : part.replace(PAINT, repaint))).join('');
  if (!changed) return null;
  if (bare) out = out.replace(/<svg\b/i, `$& fill="${svgSlot('fg', '#000')}"`);
  const encoded = out
    .split(/(\x01[^\x03]*\x03)/)
    .map((part, i) => (i % 2 ? part : encodeURIComponent(part)))
    .join('');
  return `url("data:image/svg+xml,${encoded}")`;
}

import { type Color, parseColor } from '../color/parse.ts';
import { svgSlot } from '../template/slots.ts';
import { sameKey } from './lines.ts';
import { iconRoles, isDark, isPale, isPicture } from './paints.ts';
import { isCode, isFlag, type Shape, type Sides, spans } from './shapes.ts';
import { cssUnescape } from './tokens.ts';

// Drawings in SVG text: the ones written into a style sheet (docs/REWRITE-RULES.md R45), and the
// parts that src/core/images/svg.ts shares.
const DATA_URL = /^url\(\s*(["']?)data:image\/svg\+xml((?:;[^,]*)?),([\s\S]*)\1\s*\)$/i;
const PAINT =
  /((?:fill|stroke|stop-color|color)\s*(?:=\s*["']?|:\s*))(#[0-9a-fA-F]{3,8}(?![0-9a-zA-Z])|(?:rgb|hsl)a?\([^()]*\)|[a-zA-Z]+)/g;
const MASKS = /(<mask\b[\s\S]*?<\/mask>)/i;
const VIEW_BOX = /\bviewBox\s*=\s*["']?\s*[-\d.e]+[\s,]+[-\d.e]+[\s,]+([\d.e]+)[\s,]+([\d.e]+)/i;
const UNPAINTED_SHAPE =
  /<(?:path|circle|rect|ellipse|polygon|polyline|text)\b(?![^>]*[\s"';]fill\s*[=:])[^>]*>/i;
const NO_FILL = /\sfill\s*[=:]\s*["']?none\b/i;
const MAX_TOKEN = 16384;
/** A drawing that is much wider than high is a logo, or a wave between two parts of a page. */
const MAX_RATIO = 3;
const LETTERS = 5;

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

/** The text of the SVG in a url() token or in a URL, or null. */
function svgOf(token: string): string | null {
  const url = DATA_URL.exec(token);
  return url && decode(url[2]!, url[1] ? cssUnescape(url[3]!) : url[3]!);
}

/** The value of an attribute in the text of a tag. */
const attributeOf = (tag: string, name: string) =>
  new RegExp(`\\s${name}\\s*=\\s*(["'])(.*?)\\1`, 'is').exec(tag)?.[2] ?? null;

function* shapesOf(svg: string, isFilled: boolean): Generator<Shape> {
  for (const [tag, name] of svg.matchAll(/<(rect|path|use)\b[^>]*>/gi)) {
    if (isFilled && NO_FILL.test(tag)) continue;
    yield { name: name!.toLowerCase(), get: (attribute) => attributeOf(tag, attribute) };
  }
}

/** How many separate outlines are drawn: every letter of a logo is one. */
function outlines(svg: string): number {
  let count = svg.match(/<(?:circle|ellipse|polygon|polyline|rect|text)\b/gi)?.length ?? 0;
  for (const [, d] of svg.matchAll(/\sd\s*=\s*["']([^"']*)/gi)) {
    count += d!.match(/m/gi)?.length ?? 0;
  }
  return count;
}

export type Drawing = {
  svg: string;
  /** The first tag. */
  root: string;
  /** Odd parts are masks: their paints are luminance, not colour, and stay. */
  parts: string[];
  colors: Color[];
  /** Something is painted with currentColor, or without a paint. */
  black: boolean;
  /** The root names no fill. */
  bare: boolean;
};

export function readDrawing(svg: string): Drawing | null {
  const root = /<svg\b[^>]*>/i.exec(svg)?.[0];
  // text that no XML document can hold, or that cannot be encoded again
  if (!root || /[\x01-\x03]/.test(svg) || !svg.isWellFormed()) return null;
  const parts = svg.split(MASKS);
  const paints = new Map<string, Color>();
  let black = false;
  parts.forEach((part, i) => {
    if (i % 2) return;
    for (const [, , paint] of part.matchAll(PAINT)) {
      const color = parseColor(paint!);
      if (isCurrent(paint!)) black = true;
      else if (color) paints.set(sameKey(color), color);
    }
  });
  // no fill on the root, and no mask that would inherit one: shapes without a paint are black
  const bare = parts.length === 1 && !/\sfill\s*=/i.test(root);
  if (bare && !/<g\b[^>]*\sfill\s*=|<style\b/i.test(svg) && UNPAINTED_SHAPE.test(svg)) {
    black = true;
  }
  return { svg, root, parts, colors: [...paints.values()], black, bare };
}

/**
 * The text with other paints. `paintOf` gets the colour, null for currentColor, and its text; it
 * returns null for a paint that stays. The result is null when all of them stay.
 */
export function repaint(
  { parts, bare }: Drawing,
  paintOf: (color: Color | null, text: string) => string | null,
): string | null {
  const root = bare && paintOf(null, '');
  let changed = !!root;
  const swap = (all: string, before: string, paint: string) => {
    const color = parseColor(paint);
    const text = color || isCurrent(paint) ? paintOf(color, paint) : null;
    if (text === null) return all;
    changed = true;
    return before + text;
  };
  const out = parts.map((part, i) => (i % 2 ? part : part.replace(PAINT, swap))).join('');
  if (!changed) return null;
  return root ? out.replace(/<svg\b/i, () => `<svg fill="${root}"`) : out;
}

export type SvgUse = {
  /** It lies on a surface in the colour of the text. */
  onInk?: boolean | undefined;
  /** It is a background, so it can be the ground of a whole part of the page. */
  isGround?: boolean | undefined;
};

/** Role of each paint, or null when the whole drawing is left alone. */
function rolesFor(drawing: Drawing, { onInk, isGround }: SvgUse) {
  const { svg, root, colors, black } = drawing;
  const box = VIEW_BOX.exec(root);
  const side = (i: 1 | 2, name: string) =>
    box ? Number(box[i]) : parseFloat(attributeOf(root, name)!);
  const sides: Sides = [side(1, 'width'), side(2, 'height')];
  const [width, height] = sides;
  const isWide = !!box && (width > MAX_RATIO * height || height > MAX_RATIO * width);
  const isStretched = /\spreserveAspectRatio\s*=\s*["']\s*none/i.test(root);
  const isLogo = !isStretched && outlines(svg) >= LETTERS;
  const span = () => Math.max(0, ...shapesOf(svg, true).map((shape) => spans(shape, sides)));

  if (isGround && !black && colors.length && colors.every(isPale)) {
    // a light texture, or a wave in the colour of what follows it
    if (isStretched || (isWide && !isLogo) || span() === 2) return () => 'bg' as const;
  }
  if (isWide && !(isLogo && (black || colors.some(isDark)))) return null;
  // is it a picture in itself: many colours, a flag or a code to scan?
  if (isPicture(colors) || isFlag(sides, colors, () => span() > 0)) return null;
  if (colors.length <= 2 && isCode(shapesOf(svg, false)) && span() === 2) return null;
  return iconRoles(colors, black, onInk);
}

/** A url() token with an SVG icon, recoloured and with slots. Null: the token is left alone. */
export function recolourSvg(token: string, use: SvgUse = {}): string | null {
  if (token.length > MAX_TOKEN) return null;
  const svg = svgOf(token);
  const drawing = svg && readDrawing(svg);
  const roleOf = drawing && rolesFor(drawing, use);
  if (!roleOf) return null;
  const out = repaint(drawing, (color, text) => {
    const role = color ? roleOf(color) : 'fg';
    return role && svgSlot(role, color ? text : '#000');
  });
  if (!out) return null;
  const encoded = out
    .split(/(\x01[^\x03]*\x03)/)
    .map((part, i) => (i % 2 ? part : encodeURIComponent(part)))
    .join('');
  return `url("data:image/svg+xml,${encoded}")`;
}

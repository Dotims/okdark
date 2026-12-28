import { type Color, parseColor } from '../color/parse.ts';
import { svgSlot } from '../template/slots.ts';
import { sameKey } from './lines.ts';
import { cssUnescape } from './tokens.ts';

// Icons written into the style sheet as SVG text (docs/REWRITE-RULES.md R45).
const DATA_URL = /^url\(\s*(["']?)data:image\/svg\+xml((?:;[^,]*)?),([\s\S]*)\1\s*\)$/i;
const PAINT =
  /((?:fill|stroke|stop-color|color)\s*(?:=\s*["']?|:\s*))(#[0-9a-fA-F]{3,8}(?![0-9a-zA-Z])|(?:rgb|hsl)a?\([^()]*\)|[a-zA-Z]+)/g;
const MASKS = /(<mask\b[\s\S]*?<\/mask>)/i;
const VIEW_BOX = /\bviewBox\s*=\s*["']?\s*[-\d.e]+[\s,]+[-\d.e]+[\s,]+([\d.e]+)[\s,]+([\d.e]+)/i;
const UNPAINTED_SHAPE =
  /<(?:path|circle|rect|ellipse|polygon|polyline|text)\b(?![^>]*[\s"';]fill\s*[=:])[^>]*>/i;
const MAX_TOKEN = 16384;
const MAX_COLORS = 3;
const MAX_RATIO = 3;

const isCurrent = (paint: string) => /^currentcolor$/i.test(paint);
const isPale = (c: Color) => c[3] >= 0.5 && c[0] >= 0.8 && c[1] < 0.05;
const isDark = (c: Color) => c[3] >= 0.5 && c[0] < 0.6;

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

/** A url() token with an SVG icon, recoloured and with slots. Null: the token is left alone. */
export function recolourSvg(token: string): string | null {
  if (token.length > MAX_TOKEN) return null;
  const url = DATA_URL.exec(token);
  if (!url) return null;
  const svg = decode(url[2]!, url[1] ? cssUnescape(url[3]!) : url[3]!);
  const root = svg && /<svg\b[^>]*>/i.exec(svg);
  // text that no XML document can hold, or that cannot be encoded again
  if (!root || /[\x01-\x03]/.test(svg) || !svg.isWellFormed()) return null;
  const box = VIEW_BOX.exec(root[0]);
  if (box && (+box[1]! > MAX_RATIO * +box[2]! || +box[2]! > MAX_RATIO * +box[1]!)) return null;

  // odd parts are masks: their paints are luminance, not colour, and stay
  const parts = svg.split(MASKS);
  const outside = parts.filter((_part, i) => i % 2 === 0);
  const paints = new Map<string, Color>();
  let dark = false;
  for (const part of outside) {
    for (const [, , paint] of part.matchAll(PAINT)) {
      const color = parseColor(paint!);
      if (isCurrent(paint!)) dark = true;
      else if (color) paints.set(sameKey(color), color);
    }
  }
  if (paints.size > MAX_COLORS) return null;

  // no fill on the root, and no mask that would inherit one: shapes without a paint are black
  const bare = parts.length === 1 && !/\sfill\s*=/i.test(root[0]);
  if (bare && !/<g\b[^>]*\sfill\s*=|<style\b/i.test(svg) && UNPAINTED_SHAPE.test(svg)) dark = true;
  const colors = [...paints.values()];
  if (colors.some(isDark)) dark = true;

  let changed = bare;
  const repaint = (all: string, before: string, paint: string) => {
    const color = isCurrent(paint) ? parseColor('#000') : parseColor(paint);
    if (!color) return all;
    changed = true;
    // dark and pale paints together: the pale ones go dark, so the icon keeps its inner contrast
    const role = dark && isPale(color) ? 'bg' : 'fg';
    return before + svgSlot(role, isCurrent(paint) ? '#000' : paint);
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

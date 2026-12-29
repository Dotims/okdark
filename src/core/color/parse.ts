import { namedColor } from './named.ts';
import { clamp01, rgbToOklch } from './oklch.ts';

/** OKLCH and alpha. */
export type Color = readonly [l: number, c: number, h: number, alpha: number];

export const CSS_WIDE = new Set(['inherit', 'initial', 'unset', 'revert', 'revert-layer']);

/** Colours that are never transformed. System colours follow color-scheme. */
export const COLOR_WORDS = new Set(
  (
    'transparent currentcolor canvas canvastext linktext visitedtext activetext ' +
    'buttonface buttontext buttonborder field fieldtext highlight highlighttext selecteditem ' +
    'selecteditemtext mark marktext graytext accentcolor accentcolortext'
  ).split(' '),
);

/** Words that are never transformed (docs/REWRITE-RULES.md R6). */
export const KEEP = new Set([...CSS_WIDE, 'none', 'auto', ...COLOR_WORDS]);

const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/;
const ANGLE = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(deg|rad|grad|turn)?$/;
const FUNCTION = /^(rgba?|hsla?|hwb|oklch|oklab)\(([^()]*)\)$/;
const DEGREES: Record<string, number> = { deg: 1, rad: 180 / Math.PI, grad: 0.9, turn: 360 };

/** A number, or a percentage of `full`. NaN when it is neither. */
function number(text: string, full: number): number {
  if (text === 'none') return 0;
  if (!text.endsWith('%')) return NUMBER.test(text) ? parseFloat(text) : NaN;
  return NUMBER.test(text.slice(0, -1)) ? (parseFloat(text) / 100) * full : NaN;
}

/** "50%" or "50" is 0.5. */
const fraction = (text: string) =>
  text === 'none' ? 0 : NUMBER.test(text.replace(/%$/, '')) ? parseFloat(text) / 100 : NaN;

function degrees(text: string): number {
  if (text === 'none') return 0;
  const m = ANGLE.exec(text);
  return m ? parseFloat(m[1]!) * DEGREES[m[2] ?? 'deg']! : NaN;
}

type Rgb = [number, number, number];

function hslToRgb(hue: number, s: number, l: number): Rgb {
  const h = ((hue % 360) + 360) % 360;
  const a = s * Math.min(l, 1 - l);
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [channel(0), channel(8), channel(4)];
}

function hwbToRgb(hue: number, white: number, black: number): Rgb {
  const sum = white + black;
  const w = sum > 1 ? white / sum : white;
  const b = sum > 1 ? black / sum : black;
  return hslToRgb(hue, 1, 0.5).map((x) => x * (1 - w - b) + w) as Rgb;
}

function parseHex(text: string): Color | null {
  let hex = text.slice(1);
  if (!/^[0-9a-f]+$/.test(hex)) return null;
  if (hex.length === 3 || hex.length === 4) hex = hex.replace(/./g, '$&$&');
  if (hex.length !== 6 && hex.length !== 8) return null;
  const at = (i: number) => parseInt(hex.slice(i, i + 2), 16) / 255;
  return [...rgbToOklch(at(0), at(2), at(4)), hex.length === 8 ? at(6) : 1];
}

function parseFunction(name: string, body: string): Color | null {
  const args = body
    .trim()
    .split(/\s*[,/]\s*|\s+/)
    .filter(Boolean);
  if (args.length < 3 || args.length > 4) return null;
  const [x, y, z, a] = args as [string, string, string, string?];
  const alpha = a === undefined ? 1 : clamp01(number(a, 1));
  let rgb: Rgb;
  if (name === 'oklch' || name === 'oklab') {
    const l = clamp01(number(x, 1));
    const p = number(y, 0.4);
    const q = name === 'oklch' ? (degrees(z) * Math.PI) / 180 : number(z, 0.4);
    if (Number.isNaN(l + p + q + alpha)) return null;
    return name === 'oklch'
      ? [l, Math.max(0, p), q, alpha]
      : [l, Math.hypot(p, q), Math.atan2(q, p), alpha];
  }
  if (name.startsWith('rgb')) {
    rgb = [number(x, 255) / 255, number(y, 255) / 255, number(z, 255) / 255];
  } else if (name.startsWith('hsl')) {
    rgb = hslToRgb(degrees(x), clamp01(fraction(y)), clamp01(fraction(z)));
  } else rgb = hwbToRgb(degrees(x), fraction(y), fraction(z));
  if (Number.isNaN(rgb[0] + rgb[1] + rgb[2] + alpha)) return null;
  return [...rgbToOklch(clamp01(rgb[0]), clamp01(rgb[1]), clamp01(rgb[2])), alpha];
}

/** What the browser writes for most colours. */
const PLAIN_RGB = /^rgb\((\d+), (\d+), (\d+)\)$/;

function parse(source: string): Color | null {
  const plain = PLAIN_RGB.exec(source);
  if (plain) {
    const at = (i: number) => clamp01(+plain[i]! / 255);
    return [...rgbToOklch(at(1), at(2), at(3)), 1];
  }
  const text = source.trim().toLowerCase();
  if (text[0] === '#') return parseHex(text);
  const call = FUNCTION.exec(text);
  if (call) return parseFunction(call[1]!, call[2]!);
  const hex = namedColor(text);
  return hex ? parseHex(hex) : null;
}

const MEMO_LIMIT = 4096;
const memo = new Map<string, Color | null>();

/** A literal colour (docs/COLOR.md section 6), or null for everything the browser has to compute. */
export function parseColor(source: string): Color | null {
  let color = memo.get(source);
  if (color === undefined) {
    if (memo.size >= MEMO_LIMIT) memo.clear();
    memo.set(source, (color = parse(source)));
  }
  return color;
}

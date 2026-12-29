import type { Rgb } from '../color/contrast.ts';
import { cssTail } from '../color/css-form.ts';
import { oklchToBytes } from '../color/oklch.ts';
import { type Color, parseColor } from '../color/parse.ts';
import { type Params, printBytes, printColor, type Role, transform } from '../color/roles.ts';
import { KEPT } from '../rewrite/filters.ts';

// A slot is a colour left open in mirror text: \x01 kind role \x02 source [\x02 alpha] \x03
// (docs/REWRITE-RULES.md section 13).
const CODE = { bg: 'b', fg: 'f', bd: 'd' } as const satisfies Record<Role, string>;
const MEMO_LIMIT = 4096;

/** A literal colour. */
export const literalSlot = (role: Role, color: string) => `\x01L${CODE[role]}\x02${color}\x03`;

/** A literal colour in a gradient or a shadow: a low alpha is part of a fade there. */
export const stopSlot = (role: Role, color: string) => `\x01S${CODE[role]}\x02${color}\x03`;

/** Literal channels with a variable alpha (R9). `color` is the opaque colour. */
export const alphaSlot = (role: Role, color: string, alpha: string) =>
  `\x01A${CODE[role]}\x02${color}\x02${alpha}\x03`;

const SHEER = /\/|transparent|\b(?:rgb|hsl)a\(/i;

/** Any colour expression, transformed by the browser (R8, R12). `isStop`: as in stopSlot(). */
export const dynamicSlot = (role: Role, expression: string, isStop = false) =>
  `\x01${!isStop && role !== 'fg' && SHEER.test(expression) ? 'T' : 'D'}${CODE[role]}\x02${expression}\x03`;

/** A literal colour inside the percent-encoded SVG of a data: URL (R45). */
export const svgSlot = (role: Role, color: string) => `\x01U${CODE[role]}\x02${color}\x03`;

/** The share of black with which white becomes the ground of the page. */
export const SHADE = '\x01Nb\x02\x03';

export const PICTURE_MARK = '\x01Pb\x02';
/** A whole url() token: another image can take its place. */
export const pictureSlot = (token: string) => `${PICTURE_MARK}${token}\x03`;

export type Render = {
  (template: string): string;
  params: Params;
  /** What a colour of the page becomes. */
  made(role: Role, color: string): string;
  /** The colours of the page that have become this one: remembered ones, and those given here. */
  sourcesOf(role: Role, made: string, more: Iterable<string>): string[];
};

export type RenderOptions = {
  /** The custom property that another image for a url() token is put in, when there is one. */
  names?: ReadonlyMap<string, string> | undefined;
  /**
   * Every colour also names the one of the page, which an element with a light scheme shows, and
   * every picture the one of the page, for an element that is kept.
   */
  keeps?: boolean;
};

const print = (color: Color) => printColor(color, color[3]);
/** The way that the browser and print() write a colour without an alpha. */
const PRINTED = /^rgb\(\d+, \d+, \d+\)$/;
/** The shortest way to write it. */
const hex = (rgb: Rgb) =>
  `#${((1 << 24) | (rgb[0] << 16) | (rgb[1] << 8) | rgb[2]).toString(16).slice(1)}`;

/** Turns template text into CSS text for one set of parameters. */
export function makeRender(params: Params, { names, keeps }: RenderOptions = {}): Render {
  const either = (own: string, made: string) => (keeps ? `light-dark(${own},${made})` : made);
  const maker = (role: Role) => {
    /** What a colour becomes, whether it is the same one, and what is written for it. */
    type Made = { made: string; isSame: boolean; text: string };
    const colors = new Map<string, Made>();
    const stops = new Map<string, Made>();
    /** The same the other way round: from which colours each one was made. */
    const origins = new Map<string, string[]>();
    const make = (color: string, isStop: boolean): Made => {
      const own = parseColor(color);
      if (!own) return { made: color, isSame: true, text: color };
      const alpha = own[3];
      const rgb = oklchToBytes(transform(role, own, params, isStop ? 1 : alpha));
      const made = printBytes(rgb, alpha);
      const isSame = made === (PRINTED.test(color) ? color : print(own));
      if (!keeps) return { made, isSame, text: made };
      return { made, isSame, text: isSame ? color : either(color, alpha < 1 ? made : hex(rgb)) };
    };
    const literal = (color: string, isStop = false): Made => {
      const memo = isStop ? stops : colors;
      let out = memo.get(color);
      if (!out) {
        if (memo.size >= MEMO_LIMIT) {
          memo.clear();
          if (!isStop) origins.clear();
        }
        memo.set(color, (out = make(color, isStop)));
        const known = origins.get(out.made);
        if (known && !isStop) known.push(color);
        else if (!isStop) origins.set(out.made, [color]);
      }
      return out;
    };
    return {
      origins,
      literal,
      tail: cssTail(role, params),
      sheerTail: cssTail(role, params, true),
    };
  };
  const makers = { b: maker('bg'), f: maker('fg'), d: maker('bd') };
  const shade = +(1 - oklchToBytes([params.A, 0, 0])[0] / 255).toFixed(2);

  /** The text after a slot mark. What is no whole slot is none of ours and stays as it is. */
  const fill = (part: string): string => {
    const made = makers[part[1] as 'b' | 'f' | 'd'] as ReturnType<typeof maker> | undefined;
    const end = part.indexOf('\x03');
    if (!made || end < 0 || part[2] !== '\x02') return `\x01${part}`;
    const body = part.slice(3, end);
    const rest = part.slice(end + 1);
    switch (part[0]) {
      case 'L':
        return made.literal(body).text + rest;
      case 'S':
        return made.literal(body, true).text + rest;
      case 'D':
        return either(body, `oklch(from ${body} ${made.tail}`) + rest;
      case 'T':
        return either(body, `oklch(from ${body} ${made.sheerTail}`) + rest;
      case 'U':
        return encodeURIComponent(made.literal(body).made) + rest;
      case 'N':
        return shade + rest;
      case 'P': {
        const name = names?.get(body);
        if (!name) return body + rest;
        const shown = `var(${name},${body})`;
        return (keeps ? `if(style(${KEPT}):${body};else:${shown})` : shown) + rest;
      }
      case 'A': {
        const [color, alpha = '1'] = body.split('\x02') as [string, string?];
        const { made: opaque, isSame } = made.literal(color);
        const fade = (text: string) => `${text.slice(0, -1).replaceAll(',', '')} / ${alpha})`;
        return (isSame ? fade(color) : either(fade(color), fade(opaque))) + rest;
      }
      default:
        return `\x01${part}`;
    }
  };
  const render = (template: string) => {
    if (!template.includes('\x01')) return template;
    // cutting at the marks is much faster than a pattern with a callback
    const parts = template.split('\x01');
    for (let i = 1; i < parts.length; i++) parts[i] = fill(parts[i]!);
    return parts.join('');
  };
  const sourcesOf = (role: Role, made: string, more: Iterable<string>) => {
    const { origins, literal } = makers[CODE[role]];
    const color = parseColor(made);
    if (!color) return [];
    const text = print(color);
    // taken first: a new colour can make room for itself
    const sources = new Set(origins.get(text));
    for (const source of more) if (literal(source).made === text) sources.add(source);
    return [...sources];
  };
  const made = (role: Role, color: string) => makers[CODE[role]].literal(color).made;
  return Object.assign(render, { params, made, sourcesOf });
}

import { cssTail } from '../color/css-form.ts';
import { parseColor } from '../color/parse.ts';
import { literalOut, type Params, printColor, type Role } from '../color/roles.ts';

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

/** A whole url() token: another image can take its place. */
export const pictureSlot = (token: string) => `\x01Pb\x02${token}\x03`;

export type Render = {
  (template: string): string;
  /** The colours of the page that have become this one: remembered ones, and those given here. */
  sourcesOf(role: Role, made: string, more: Iterable<string>): string[];
};

/**
 * Turns template text into CSS text for one set of parameters. `names`: the custom property that
 * another image for a url() token is put in, when there is one.
 */
export function makeRender(params: Params, names: ReadonlyMap<string, string> = new Map()): Render {
  const maker = (role: Role) => {
    const colors = new Map<string, string>();
    const stops = new Map<string, string>();
    const literal = (color: string, isStop = false) => {
      const memo = isStop ? stops : colors;
      let out = memo.get(color);
      if (out === undefined) {
        if (memo.size >= MEMO_LIMIT) memo.clear();
        memo.set(color, (out = literalOut(color, role, params, isStop) ?? color));
      }
      return out;
    };
    return {
      colors,
      literal,
      tail: cssTail(role, params),
      sheerTail: cssTail(role, params, true),
    };
  };
  const makers = { b: maker('bg'), f: maker('fg'), d: maker('bd') };

  /** The text after a slot mark. What is no whole slot is none of ours and stays as it is. */
  const fill = (part: string): string => {
    const made = makers[part[1] as 'b' | 'f' | 'd'] as ReturnType<typeof maker> | undefined;
    const end = part.indexOf('\x03');
    if (!made || end < 0 || part[2] !== '\x02') return `\x01${part}`;
    const body = part.slice(3, end);
    const rest = part.slice(end + 1);
    switch (part[0]) {
      case 'L':
        return made.literal(body) + rest;
      case 'S':
        return made.literal(body, true) + rest;
      case 'D':
        return `oklch(from ${body} ${made.tail}${rest}`;
      case 'T':
        return `oklch(from ${body} ${made.sheerTail}${rest}`;
      case 'U':
        return encodeURIComponent(made.literal(body)) + rest;
      case 'P': {
        const name = names.get(body);
        return (name ? `var(${name},${body})` : body) + rest;
      }
      case 'A': {
        const [color, alpha = '1'] = body.split('\x02') as [string, string?];
        return `${made.literal(color).slice(0, -1).replaceAll(',', '')} / ${alpha})${rest}`;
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
    const { colors, literal } = makers[CODE[role]];
    const color = parseColor(made);
    const text = color && printColor([color[0], color[1], color[2]], color[3]);
    return [...new Set([...colors.keys(), ...more])].filter((source) => literal(source) === text);
  };
  return Object.assign(render, { sourcesOf });
}

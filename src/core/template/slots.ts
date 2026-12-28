import { cssTail } from '../color/css-form.ts';
import { literalOut, type Params, type Role } from '../color/roles.ts';

// A slot is a colour left open in mirror text: \x01 kind role \x02 source [\x02 alpha] \x03
// (docs/REWRITE-RULES.md section 13).
const CODE = { bg: 'b', fg: 'f', bd: 'd' } as const satisfies Record<Role, string>;
const ROLE = { b: 'bg', f: 'fg', d: 'bd' } as const;
const SLOT = /\x01([LADU])([bfd])\x02([^\x01-\x03]*)(?:\x02([^\x01-\x03]*))?\x03/g;
const MEMO_LIMIT = 4096;

/** A literal colour. */
export const literalSlot = (role: Role, color: string) => `\x01L${CODE[role]}\x02${color}\x03`;

/** Literal channels with a variable alpha (R9). `color` is the opaque colour. */
export const alphaSlot = (role: Role, color: string, alpha: string) =>
  `\x01A${CODE[role]}\x02${color}\x02${alpha}\x03`;

/** Any colour expression, transformed by the browser (R8, R12). */
export const dynamicSlot = (role: Role, expression: string) =>
  `\x01D${CODE[role]}\x02${expression}\x03`;

/** A literal colour inside the percent-encoded SVG of a data: URL (R45). */
export const svgSlot = (role: Role, color: string) => `\x01U${CODE[role]}\x02${color}\x03`;

export type Render = (template: string) => string;

/** Turns template text into CSS text for one set of parameters. */
export function makeRender(params: Params): Render {
  const memo = new Map<string, string>();
  const tail = {
    b: cssTail('bg', params),
    f: cssTail('fg', params),
    d: cssTail('bd', params),
  };
  const literal = (code: keyof typeof ROLE, color: string) => {
    const key = code + color;
    let out = memo.get(key);
    if (out === undefined) {
      if (memo.size >= MEMO_LIMIT) memo.clear();
      memo.set(key, (out = literalOut(color, ROLE[code], params) ?? color));
    }
    return out;
  };
  const fill = (_slot: string, kind: string, code: 'b' | 'f' | 'd', source: string, alpha = '') => {
    if (kind === 'D') return `oklch(from ${source} ${tail[code]}`;
    const color = literal(code, source);
    if (kind === 'L') return color;
    if (kind === 'U') return encodeURIComponent(color);
    return `${color.slice(0, -1).replaceAll(',', '')} / ${alpha})`;
  };
  return (template) => (template.includes('\x01') ? template.replace(SLOT, fill) : template);
}

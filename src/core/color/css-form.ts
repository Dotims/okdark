import { FAINT, glow, greysOf, type Params, type Role, short } from './roles.ts';

/**
 * What follows the colour in the relative colour form of a role (docs/COLOR.md section 5).
 * `sheer`: the colour may be see-through, and a faint one stays.
 */
export function cssTail(role: Role, P: Params, sheer = false): string {
  if (role === 'fg') {
    return `max(l, ${P.T} - ${P.S} * l) min(c, ${P.FC} + ${P.FU} * max(0, ${short(1 + P.S)} * l - ${P.T})) h / alpha)`;
  }
  const above = glow(P) ? `${short(glow(P))} * min(1, 10 * c + 5 - 5 * l)` : '';
  const faint = sheer ? `max(0, ${1000 * FAINT} - 1000 * alpha)` : '';
  const and = (sign: '+' | '-', ...terms: string[]) =>
    terms.map((term) => term && ` ${sign} ${term}`).join('');
  const line = `${short(P.A + P.K)} - ${P.K} * l + ${P.M} * c${and('+', above, faint)}`;
  const greys = greysOf(P).map(({ white, rise }) => `${short(white + rise)} - ${short(rise)} * l`);
  const top = `min(l, max(${line}, min(${greys.join(', ')})))`;
  const cut = `clamp(0, ${short(1 + P.K)} * l - ${P.M} * c - ${short(P.A + P.K)}${and('-', above, faint)}, ${short(1 - P.BC)})`;
  if (role === 'bg') return `${top} calc(c * (1 - ${cut})) h / alpha)`;
  const vivid = `min(1, c * ${P.BW}${and('+', faint)})`;
  const lightness = `calc(${P.B0} - ${P.B1} * l + ${vivid} * max(0, ${top} - ${P.B0} + ${P.B1} * l))`;
  return `${lightness} calc(c * (${P.DC} + ${vivid} * (${short(1 - P.DC)} - ${cut}))) h / alpha)`;
}

/** The role transform of any CSS colour expression, done by the browser. */
export const cssForm = (role: Role, expression: string, params: Params, sheer = false) =>
  `oklch(from ${expression} ${cssTail(role, params, sheer)}`;

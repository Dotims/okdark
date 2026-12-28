import { type Params, type Role, short } from './roles.ts';

/** What follows the colour in the relative colour form of a role (docs/COLOR.md section 5). */
export function cssTail(role: Role, P: Params): string {
  if (role === 'fg') {
    return `max(l, ${P.T} - ${P.S} * l) min(c, ${P.FC} + ${P.FU} * max(0, ${short(1 + P.S)} * l - ${P.T})) h / alpha)`;
  }
  const top = `min(l, ${short(P.A + P.K)} - ${P.K} * l + ${P.M} * c)`;
  const cut = `clamp(0, ${short(1 + P.K)} * l - ${P.M} * c - ${short(P.A + P.K)}, ${short(1 - P.BC)})`;
  if (role === 'bg') return `${top} calc(c * (1 - ${cut})) h / alpha)`;
  const vivid = `min(1, c * ${P.BW})`;
  const lightness = `calc(${P.B0} - ${P.B1} * l + ${vivid} * max(0, ${top} - ${P.B0} + ${P.B1} * l))`;
  return `${lightness} calc(c * (${P.DC} + ${vivid} * (${short(1 - P.DC)} - ${cut}))) h / alpha)`;
}

/** The role transform of any CSS colour expression, done by the browser. */
export const cssForm = (role: Role, expression: string, params: Params) =>
  `oklch(from ${expression} ${cssTail(role, params)}`;

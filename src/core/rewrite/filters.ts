import { splitTop } from './tokens.ts';

// A filter can give everything one lightness, or turn it (docs/REWRITE-RULES.md R58). The page
// chose it for its own colours: a black icon that is turned on a dark bar is light here already.

/** The switch is set on pictures: they are left alone, so what the page turns stays turned. */
export const OWN_FILTER = '--dm--own';
const HELPER = '--dm--i';
/** Tells that the page has turned an element. On html and body that can be its dark mode. */
export const TURNS = '--dm--turns';
export const FILTER_HELPERS = [OWN_FILTER, HELPER, TURNS];

/** Set, to nothing, in a part of the page that keeps the colours of the page. */
export const KEPT = '--dm--keep';
/** What is done to a picture for a dark ground, and not in such a part. */
export const unlessKept = (value: string) => `var(${KEPT}, ${value})`;

const FUNCTION = /^(brightness|contrast|invert|grayscale|sepia|saturate|hue-rotate)\(([^()]*)\)$/i;
const LIGHTER = 'invert(1) hue-rotate(180deg)';

type Effect =
  /** Whatever it is on, it comes out in this grey or in a colour as light as it. */
  | { grey: number }
  /** Dark comes out light. `rest`: the filter without what changes colours. */
  | { rest: string };

/** What a filter does to lightness, or null when that is little or not known. */
export function effectOf(filter: string): Effect | null {
  let grey: number | null = null;
  let turns = false;
  const rest: string[] = [];
  for (const token of splitTop(filter, ' ')) {
    const [, name, text = ''] = FUNCTION.exec(token) ?? [];
    if (!name) {
      rest.push(token);
      continue;
    }
    const amount = text.trim() ? parseFloat(text) / (text.includes('%') ? 100 : 1) : 1;
    const is = name.toLowerCase();
    if (is === 'brightness') {
      if (grey !== null) grey = Math.min(1, grey * amount);
      else if (amount === 0) grey = 0;
    } else if (is === 'contrast' && (grey !== null || amount === 0)) {
      grey = Math.min(1, Math.max(0, ((grey ?? 0.5) - 0.5) * amount + 0.5));
    } else if (is === 'invert') {
      if (grey !== null) grey += amount - 2 * grey * amount;
      else if (Math.abs(amount - 0.5) < 0.2) grey = 0.5;
      else if (amount > 0.5) turns = !turns;
    }
  }
  if (grey !== null) return { grey };
  return turns ? { rest: rest.join(' ') } : null;
}

/** Does it turn dark and light around? */
export function isTurning(filter: string): boolean {
  const effect = effectOf(filter);
  return !!effect && 'rest' in effect;
}

/** Does what is dark come out light? */
export function isLightened(filter: string): boolean {
  const effect = effectOf(filter);
  return !!effect && (!('grey' in effect) || effect.grey >= 0.5);
}

/** A filter as text for a dark page, or null when it stays. `helpers`: declarations it needs. */
export function darkFilter(
  value: string,
  rewrite: (rest: string) => string,
): { helpers: string[]; text: string } | null {
  if (!/invert|brightness|contrast/i.test(value)) return null;
  const effect = effectOf(value);
  if (!effect) return null;
  if ('grey' in effect)
    return effect.grey < 0.5 ? { helpers: [], text: `${value} ${unlessKept(LIGHTER)}` } : null;
  return {
    helpers: [`${TURNS}:1`, `${HELPER}:var(${OWN_FILTER}, var(${KEPT})) ${value}`],
    text: `var(${HELPER}, ${rewrite(effect.rest)})`,
  };
}

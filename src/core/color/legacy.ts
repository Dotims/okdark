import { namedColor } from './named.ts';

/**
 * How HTML reads the colour of an old attribute: bgcolor="fff4d6", <font color="blu">. Everything
 * is a colour there, except nothing and "transparent". Gives "#rrggbb".
 */
export function legacyColor(value: string): string | null {
  const text = value.trim().toLowerCase();
  // only spaces are a colour: black
  if (!value || text === 'transparent') return null;
  const named = namedColor(text);
  if (named) return named;
  if (/^#[0-9a-f]{3}$/.test(text)) return text.replace(/[^#]/g, '$&$&');
  // a character outside the BMP counts as two here, as in the browser
  let digits = text
    .slice(0, 128)
    .replace(/^#/, '')
    .replace(/[^0-9a-f]/g, '0');
  while (!digits || digits.length % 3) digits += '0';
  const size = digits.length / 3;
  let parts = [0, size, 2 * size].map((at) => digits.slice(at, at + size).slice(-8));
  while (parts[0]!.length > 2 && parts.every((part) => part[0] === '0')) {
    parts = parts.map((part) => part.slice(1));
  }
  return `#${parts.map((part) => part.slice(0, 2).padStart(2, '0')).join('')}`;
}

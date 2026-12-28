import { CSS_WIDE, KEEP, parseColor } from '../color/parse.ts';
import type { Role } from '../color/roles.ts';
import { literalSlot, type Render } from '../template/slots.ts';
import { companions } from './companions.ts';
import type { Gate } from './gate.ts';
import { type BlockFacts, blockFacts, lineRole, type SurfaceLookup } from './lines.ts';
import { expandShorthand, type LostEntry, readableShorthands } from './shorthands.ts';
import { escapeIdent, stripComments } from './tokens.ts';
import type { Stats, StyleBlock } from './types.ts';
import { type Rewrite, rewriteColor, rewriteValue } from './value.ts';

/** How a property is mirrored: a role for one colour, or one of the special cases. */
type Kind = Role | 'surface' | 'struct' | 'image' | 'clip' | 'scheme';

const KINDS = new Map<string, Kind>();
const kinds = (kind: Kind, properties: string) => {
  for (const property of properties.split(' ')) KINDS.set(property, kind);
};
kinds('surface', 'background-color');
kinds('bg', 'accent-color');
kinds(
  'fg',
  'color -webkit-text-fill-color -webkit-text-stroke-color caret-color text-decoration-color ' +
    'text-emphasis-color fill stroke stop-color flood-color lighting-color',
);
kinds(
  'bd',
  'border-top-color border-right-color border-bottom-color border-left-color ' +
    'border-block-start-color border-block-end-color border-inline-start-color ' +
    'border-inline-end-color outline-color column-rule-color',
);
kinds('struct', 'box-shadow text-shadow scrollbar-color');
kinds('image', 'background-image');
kinds('clip', 'background-clip -webkit-background-clip');
kinds('scheme', 'color-scheme');

export type BlockContext = {
  gate: Gate;
  /** Renders with the current parameters: a declaration is checked as it will be written. */
  render: Render;
  /** Does the browser accept this text as this declaration? */
  supports: (property: string, value: string) => boolean;
  stats: Stats;
  /** Makes the URL of a whole url() token absolute. */
  absolutize?: ((token: string) => string) | undefined;
  surfaces?: SurfaceLookup | undefined;
};

/** An element painted through a mask: its background colour is the ink (R46). */
function isMasked(style: StyleBlock): boolean {
  const image =
    style.getPropertyValue('mask-image') || style.getPropertyValue('-webkit-mask-image');
  return image ? image !== 'none' : !!style.getPropertyValue('mask');
}

/**
 * The mirror of one declaration block, as template text per declaration.
 * `lost` gives the shorthands of this block that only the source text still knows (R25).
 */
export function mirrorBlock(
  style: StyleBlock,
  ctx: BlockContext,
  selectors?: string,
  lost?: () => LostEntry[],
): string[] {
  const { gate, stats, absolutize } = ctx;
  const out: string[] = [];
  const pending = new Set<string>();
  let known: BlockFacts | undefined;
  const facts = () => (known ??= blockFacts(style, selectors, ctx.surfaces));
  // what one page declaration adds is written whole or not at all
  const add = (...declarations: string[]) => {
    if (declarations.every((text) => gate.whole(ctx.render(text)))) out.push(...declarations);
    else gate.unclosed++;
  };
  let clip = false;

  for (let i = 0; i < style.length; i++) {
    const property = style[i]!;
    const isCustom = property.startsWith('--');
    const kind = isCustom ? null : KINDS.get(property);
    if (kind === undefined) continue;
    const value = stripComments(style.getPropertyValue(property));
    const important = style.getPropertyPriority(property) ? '!important' : '';
    const declare = (text: string) => `${property}:${text}${important}`;

    if (kind === null) {
      const made = companions(escapeIdent(property), value, important, stats, absolutize);
      if (made.ours) out.push(...made.declarations);
      else if (made.declarations.length) add(...made.declarations);
    } else if (value === '') {
      pending.add(property);
    } else if (kind === 'clip') {
      clip ||= /\btext\b/.test(value);
    } else if (kind === 'scheme') {
      // a CSS-wide keyword is copied: it must still beat the mirror of an earlier rule (R30)
      out.push(declare(CSS_WIDE.has(value) ? value : 'dark'));
    } else if (KEEP.has(value.toLowerCase())) {
      out.push(declare(value.toLowerCase()));
    } else if (kind === 'struct' || kind === 'image') {
      const rewrite = (role: Role): [string, boolean] => {
        const how: Rewrite = { role, mode: 'struct', stats, absolutize, image: kind === 'image' };
        return [rewriteValue(value, how), !!how.changed];
      };
      const [text, changed] = rewrite('bg');
      if (kind === 'image' && changed && /gradient\(/i.test(value)) {
        // an element with background-clip: text gets the ink variant (R27)
        const [ink] = rewrite('fg');
        add(
          `--dm--g:var(--dm--clip) ${ink}${important}`,
          `${property}:var(--dm--g, ${text})${important}`,
        );
      } else add(declare(text));
    } else {
      let role: Role | null;
      if (kind === 'surface') {
        role = isMasked(style) ? 'fg' : facts().thin ? lineRole(value, facts(), true, stats) : 'bg';
      } else role = kind === 'bd' ? lineRole(value, facts(), false, stats) : kind;
      if (role && parseColor(value)) {
        stats.literal++;
        out.push(declare(literalSlot(role, value)));
      } else add(declare(role ? rewriteColor(value, role, stats) : value));
    }
  }

  // a longhand that no shorthand explains may only be known from the source text
  pending.delete('background-clip');
  pending.delete('color-scheme');
  if (pending.size) {
    for (const shorthand of readableShorthands(style, gate)) {
      for (const text of expandShorthand(shorthand, pending, { stats, facts, absolutize }))
        add(text);
    }
    const entries = pending.size && lost ? lost() : [];
    // the last one in the block wins
    for (const entry of entries.toReversed()) {
      if (!pending.size) break;
      if (!(entry.ok ??= ctx.supports(entry.property, entry.value))) continue;
      const before = pending.size;
      const texts = expandShorthand(entry, pending, { stats, facts, absolutize });
      if (pending.size < before) stats.recovered++;
      for (const text of texts) add(text);
    }
    if (pending.size) stats.lost++;
  }
  if (clip) out.push('--dm--clip:');
  return out;
}

import { DEFAULTS, literalOut, type Params, type Role } from '../../../src/core/color/roles.ts';
import { cssForm } from '../../../src/core/color/css-form.ts';
import { type BlockContext, mirrorBlock } from '../../../src/core/rewrite/declarations.ts';
import { makeGate } from '../../../src/core/rewrite/gate.ts';
import type { SurfaceIndex } from '../../../src/core/rewrite/lines.ts';
import type { LostEntry } from '../../../src/core/rewrite/shorthands.ts';
import { newStats, type StyleBlock } from '../../../src/core/rewrite/types.ts';
import { makeRender } from '../../../src/core/template/slots.ts';

export const render = makeRender(DEFAULTS);
export const literal = (color: string, role: Role, params: Params = DEFAULTS) =>
  literalOut(color, role, params)!;
export const css = (role: Role, expression: string) => cssForm(role, expression, DEFAULTS);

/**
 * A declaration block for Node. Values are written the way CSSOM reports them: a longhand of a
 * var() shorthand is listed with an empty value, and the shorthand itself is not listed.
 */
export function block(
  declarations: Record<string, string>,
  shorthands: Record<string, string> = {},
): StyleBlock {
  const names = Object.keys(declarations);
  const all: Record<string, string> = { ...declarations, ...shorthands };
  const split = (name: string) => /^([\s\S]*?)(\s*!important)?$/.exec(all[name] ?? '')!;
  return Object.assign([...names], {
    getPropertyValue: (name: string) => split(name)[1]!,
    getPropertyPriority: (name: string) => (split(name)[2] ? 'important' : ''),
  });
}

export function context(more: Partial<BlockContext> = {}): BlockContext {
  return {
    gate: makeGate(() => false),
    render,
    supports: () => true,
    stats: newStats(),
    ...more,
  };
}

export type MirrorOptions = {
  shorthands?: Record<string, string>;
  selector?: string;
  surfaces?: Record<string, string>;
  lost?: LostEntry[];
  ctx?: BlockContext;
};

/** The rendered mirror of a block as property to value. */
export function mirror(
  declarations: Record<string, string>,
  { shorthands, selector, surfaces, lost, ctx = context() }: MirrorOptions = {},
): Record<string, string> {
  if (surfaces) ctx.surfaces = new Map(Object.entries(surfaces)) satisfies SurfaceIndex;
  const out = mirrorBlock(block(declarations, shorthands), ctx, selector, () => lost ?? []);
  return Object.fromEntries(
    out.map(render).map((text) => {
      const colon = text.indexOf(':');
      return [text.slice(0, colon), text.slice(colon + 1)];
    }),
  );
}

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrast, rgbOf } from '../../../src/core/color/contrast.ts';
import { parseColor } from '../../../src/core/color/parse.ts';

const css = fs.readFileSync(
  path.resolve(import.meta.dirname, '../../../src/ui/dimmer/tokens.css'),
  'utf8',
);
const colors = (block: string) =>
  Object.fromEntries(
    [...block.matchAll(/--([a-z-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1]!, m[2]!]),
  );
const blocks = new Map(
  [...css.matchAll(/\[data-material='(\w+)'\] \{([^}]*)\}/g)].map((m) => [m[1]!, colors(m[2]!)]),
);
const smart = blocks.get('smart')!;
const red = colors(css).red!;

const between = (a: string, b: string) => contrast(rgbOf(parseColor(a)!)!, rgbOf(parseColor(b)!)!);

// axe sees no words in the drawing: it is hidden from it, because the controls above it speak.
describe.each([...blocks])('the material %s', (name, own) => {
  const color = (token: string) => (token === 'red' ? red : (own[token] ?? smart[token]!));

  it.each([
    ['ink', 'plate'],
    ['quiet', 'plate'],
    ['knob-ink', 'knob'],
    ['knob-quiet', 'knob'],
  ])('has words in %s that can be read on its %s', (words, ground) => {
    expect(between(color(words), color(ground))).toBeGreaterThanOrEqual(4.5);
  });

  it('has a knob and a pointer that can be told from what is around them', () => {
    const [rim, pointer] = name === 'dead' ? ['knob-dim', 'hole'] : ['knob', 'red'];
    expect(between(color(rim), color('plate'))).toBeGreaterThanOrEqual(3);
    expect(between(color(pointer), color('knob'))).toBeGreaterThanOrEqual(3);
  });
});

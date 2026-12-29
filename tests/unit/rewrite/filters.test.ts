import { describe, expect, it } from 'vitest';
import { companions } from '../../../src/core/rewrite/companions.ts';
import { effectOf, isLightened } from '../../../src/core/rewrite/filters.ts';
import { context, literal, mirror, render } from './helpers.ts';

const LIGHTER = 'var(--dm--keep, invert(1) hue-rotate(180deg))';
const greyOf = (filter: string) => {
  const effect = effectOf(filter);
  return effect && 'grey' in effect ? effect.grey : null;
};

describe('effectOf', () => {
  it.each([
    ['brightness(0)', 0],
    ['brightness(0%) invert(1)', 1],
    ['brightness(0) invert()', 1],
    ['brightness(0) saturate(100%) invert(20%) sepia(5%) brightness(98%)', 0.196],
    ['grayscale(1) contrast(0) brightness(150%)', 0.75],
    ['brightness(0) invert(60%) contrast(200%)', 0.7],
    ['invert(0.5)', 0.5],
    ['opacity(0.4) BRIGHTNESS(0)', 0],
  ])('%s gives everything one grey', (filter, grey) => {
    expect(greyOf(filter)).toBeCloseTo(grey, 3);
  });

  it('knows what is left when it turns dark and light around', () => {
    expect(effectOf('invert(1)')).toEqual({ rest: '' });
    expect(effectOf('invert(1) grayscale(100%) brightness(200%)')).toEqual({ rest: '' });
    expect(effectOf('blur(1px) invert(90%) hue-rotate(180deg) opacity(0.5)')).toEqual({
      rest: 'blur(1px) opacity(0.5)',
    });
  });

  it.each([
    'none',
    'invert(0)',
    'invert(100%) invert(1)',
    'invert(1) invert(var(--on)) invert(1)',
    'brightness(0.9) contrast(1.1)',
    'grayscale(1)',
    'url("#duotone")',
    'var(--tw-blur,) var(--tw-invert,)',
    'brightness(var(--level))',
  ])('says nothing about %s', (filter) => {
    expect(effectOf(filter)).toBeNull();
  });
});

describe('isLightened', () => {
  it.each(['invert(1)', 'invert(1) opacity(0.9)', 'brightness(0) invert(1)', 'invert(0.5)'])(
    'a dark icon is light with %s',
    (filter) => expect(isLightened(filter)).toBe(true),
  );

  it.each(['none', 'brightness(0)', 'brightness(0) invert(20%)', 'opacity(0.5)', 'grayscale(1)'])(
    'a dark icon stays dark with %s',
    (filter) => expect(isLightened(filter)).toBe(false),
  );
});

describe('a filter on a dark page (R58)', () => {
  const filter = (value: string, more = {}) => mirror({ filter: value }, { ctx: context(more) });

  it('one that makes everything dark makes it light', () => {
    const dark = 'brightness(0) saturate(100%) invert(20%)';
    expect(filter(dark)).toEqual({ filter: `${dark} ${LIGHTER}` });
    expect(filter(`${dark} !important`)).toEqual({ filter: `${dark} ${LIGHTER}!important` });
    expect(filter('brightness(0) invert(1)')).toEqual({ filter: 'brightness(0) invert(1)' });
  });

  it('one that turns ink into light is only left to pictures', () => {
    expect(filter('invert(1) opacity(0.8)')).toEqual({
      '--dm--turns': '1',
      '--dm--i': 'var(--dm--own, var(--dm--keep)) invert(1) opacity(0.8)',
      filter: 'var(--dm--i, opacity(0.8))',
    });
    expect(filter('invert(100%) !important')).toEqual({
      '--dm--turns': '1!important',
      '--dm--i': 'var(--dm--own, var(--dm--keep)) invert(100%)!important',
      filter: 'var(--dm--i, none)!important',
    });
    const shadow = `drop-shadow(0px 1px 0px ${literal('#fff', 'bg')})`;
    expect(filter('invert(1) drop-shadow(0px 1px 0px #fff)').filter).toBe(
      `var(--dm--i, ${shadow})`,
    );
  });

  it('works in the style of an element, and stays out of keyframes', () => {
    expect(filter('brightness(0)', { isInline: true })).toEqual({
      filter: `brightness(0) ${LIGHTER}`,
    });
    expect(filter('brightness(0.8)', { isInline: true })).toEqual({});
    expect(filter('invert(1)', { isFrame: true })).toEqual({});
  });

  it('is found in a variable that holds a whole filter, not in a part of one', () => {
    const of = (value: string) => companions('--f', value, '').declarations.map(render);
    expect(of('invert(1) grayscale(100%) brightness(200%)')).toEqual([
      '--dm--turns:1',
      '--dm--i:var(--dm--own, var(--dm--keep)) invert(1) grayscale(100%) brightness(200%)',
      '--f--dmbg:var(--dm--i, )',
    ]);
    expect(of('brightness(0) saturate(1)')).toEqual([
      `--f--dmbg:brightness(0) saturate(1) ${LIGHTER}`,
    ]);
    for (const part of ['invert(100%)', 'brightness(0)', 'blur(2px) opacity(1)']) {
      expect(of(part)).toEqual([]);
    }
  });
});

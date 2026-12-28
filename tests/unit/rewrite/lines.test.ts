import { describe, expect, it } from 'vitest';
import {
  blockFacts,
  cutLastCompound,
  isSurface,
  lineRole,
  surfaceOf,
} from '../../../src/core/rewrite/lines.ts';
import { newStats } from '../../../src/core/rewrite/types.ts';
import { block } from './helpers.ts';

const index = (surfaces: Record<string, string>) => new Map(Object.entries(surfaces));

describe('cutLastCompound', () => {
  it.each([
    ['.a > .b .c', '.a > .b'],
    ['.a>.b', '.a'],
    ['.a + .b', '.a'],
    ['.a ~ .b:not(.c > .d)', '.a'],
    ['.a [title="x y"]', '.a'],
    ['.a', ''],
    ['.a:is(.b .c)', ''],
  ])('%s', (selector, rest) => expect(cutLastCompound(selector)).toBe(rest));
});

describe('surfaceOf (R48)', () => {
  const surfaces = index({ '.a': '#000', '.b': 'var(--b)', '.c > .d': '#fff', '.same': '#000000' });
  const of = (selector: string, own = false) => surfaceOf(selector, surfaces, own);

  it.each([
    ['.a::before', '#000'],
    ['.a:after', '#000'],
    ['.a .x', '#000'],
    ['.a > .x + .y', '#000'],
    ['.a:hover .x', '#000'],
    ['.a:not(.z):hover::after', '#000'],
    ['.b .x::before', 'var(--b)'],
    ['.c > .d .x', '#fff'],
    ['.x', null],
    ['.x .y::before', null],
  ])('%s sits on %s', (selector, surface) => expect(of(selector)).toBe(surface));

  it('the selector itself counts for an edge colour, not for a thin shape', () => {
    expect(of('.a', true)).toBe('#000');
    expect(of('.a', false)).toBeNull();
    expect(of('.a:hover', true)).toBeNull();
  });

  it('every selector of a list must agree', () => {
    expect(of('.a .x, .same .x')).toBe('#000000');
    expect(of('.a .x, .b .x')).toBeNull();
    expect(of('.a .x, .q .x')).toBeNull();
  });
});

describe('isSurface', () => {
  it('takes an opaque literal or one var()', () => {
    for (const value of ['#fff', 'rgba(0,0,0,.95)', 'var(--a)', 'var(--a, #fff)']) {
      expect(isSurface(value)).toBe(true);
    }
    for (const value of ['rgba(0,0,0,.9)', 'transparent', 'color-mix(in srgb, red, blue)', '']) {
      expect(isSurface(value)).toBe(false);
    }
  });
});

describe('blockFacts', () => {
  const facts = (style: Record<string, string>, shorthands = {}) =>
    blockFacts(block(style, shorthands));

  it('own background', () => {
    expect(facts({ 'background-color': '#fff' })).toMatchObject({
      background: '#fff',
      covered: true,
    });
    expect(facts({ 'background-color': 'rgba(0,0,0,.5)' })).toMatchObject({
      background: '',
      covered: true,
    });
    expect(facts({ 'background-color': 'transparent' })).toMatchObject({ covered: false });
    expect(facts({ 'background-color': '' }, { background: 'var(--b)' })).toMatchObject({
      background: '',
      covered: true,
    });
    expect(facts({ color: 'red' })).toMatchObject({ covered: false, color: 'red' });
  });

  it.each([
    [{ height: '1px' }, true],
    [{ height: '4px' }, true],
    [{ height: '5px' }, false],
    [{ width: '.25rem' }, true],
    [{ width: '12px', height: '12px' }, true],
    [{ width: '13px', height: '12px' }, false],
    [{ width: '12px' }, false],
    [{ height: '0px' }, false],
    [{ height: '1em' }, false],
    [{ height: 'auto' }, false],
  ] as [Record<string, string>, boolean][])('%o is thin: %s (R49)', (style, thin) =>
    expect(facts(style).thin).toBe(thin),
  );

  it.each([
    [{ transform: 'rotate(45deg)' }, true],
    [{ transform: 'translate(1px) rotate(-45deg)' }, true],
    [{ rotate: '135deg' }, true],
    [{ transform: 'rotate(145deg)' }, false],
    [{ transform: 'rotate(0.45deg)' }, false],
    [{ transform: 'rotate(90deg)' }, false],
  ] as [Record<string, string>, boolean][])('%o is rotated: %s', (style, rotated) =>
    expect(facts(style).rotated).toBe(rotated),
  );
});

describe('lineRole (R47)', () => {
  const role = (
    value: string,
    style: Record<string, string> = {},
    surfaces: Record<string, string> = {},
    isShape = false,
  ) => lineRole(value, blockFacts(block(style), '.s .x', index(surfaces)), isShape, newStats());

  it('1: a keyword is copied', () => expect(role('transparent')).toBe('bd'));

  it('2: equal to its surface, or named as one, continues it', () => {
    expect(role('#ffffff', { 'background-color': 'white' })).toBe('bg');
    expect(role('#fff', {}, { '.s': '#fff' })).toBe('bg');
    expect(role('var(--a)', {}, { '.s': 'var(--a)' })).toBe('bg');
    expect(role('var(--bs-body-bg)')).toBe('bg');
    expect(role('var(--surface-2)')).toBe('bg');
    expect(role('var(--subground)')).toBe('bd');
    expect(role('var(--surface)', {}, {}, true)).toBe('bd');
  });

  it('3: equal to the own text colour is ink, but not for a shape', () => {
    expect(role('#333', { color: '#333' })).toBe('fg');
    expect(role('#333', { color: '#333' }, {}, true)).toBe('bd');
  });

  it('4: on a surface that stays it is copied', () => {
    expect(role('#fff', { 'background-color': '#0d6efd' })).toBeNull();
    expect(role('#fff', {}, { '.s': '#212529' })).toBeNull();
    expect(role('#eee', {}, { '.s': '#212529' }, true)).toBeNull();
    expect(role('#ddd', {}, { '.s': '#fff' })).toBe('bd');
    expect(role('#ddd', {}, { '.s': 'var(--s)' })).toBe('bd');
  });

  it('5: a rotated box without a background is a tick', () => {
    expect(role('#999', { transform: 'rotate(45deg)' })).toBe('fg');
    expect(role('#999', { transform: 'rotate(45deg)', 'background-color': '#fff' })).toBe('bd');
    expect(role('#999', { transform: 'rotate(45deg)' }, {}, true)).toBe('bd');
  });

  it('6: anything else is a border', () => expect(role('#ddd')).toBe('bd'));

  it('counts its decisions', () => {
    const stats = newStats();
    const facts = blockFacts(block({ 'background-color': '#000', color: '#0f0' }));
    for (const value of ['#000', '#0f0', '#fff', 'inherit']) lineRole(value, facts, false, stats);
    expect(stats).toMatchObject({ lineBg: 1, lineFg: 1, lineKeep: 1 });
  });
});

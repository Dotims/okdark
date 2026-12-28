import { describe, expect, it } from 'vitest';
import { THRESHOLDS } from '../../../harness/config.mjs';
import { loadFixtures, merge, reached, readExpectation } from '../../../harness/expect.mjs';

const read = (file, milestone = 'M3') =>
  readExpectation(JSON.stringify(file), 'F99-example', milestone);

describe('expect.json', () => {
  it('fills in the defaults', () => {
    const [fixture] = read({ milestone: 'M3', thresholds: { below45: 2, lightShare: null } });
    expect(fixture).toMatchObject({ id: 'F99', scheme: 'light', url: '/F99-example/', probes: [] });
    expect(fixture.thresholds).toEqual({ ...THRESHOLDS, below45: 2, lightShare: null });
  });

  it('merges the later overlay from its milestone on, objects key by key', () => {
    const file = {
      milestone: 'M3',
      thresholds: { identity: null, worse: 2 },
      later: { M7: { thresholds: { identity: 0.001 }, probes: [] } },
      probes: [{ sel: 'a', prop: 'color', is: 'same' }],
    };
    expect(read(file, 'M6')[0]).toMatchObject({ thresholds: { identity: null, worse: 2 } });
    for (const milestone of ['M7', 'M8']) {
      const [fixture] = read(file, milestone);
      expect(fixture.thresholds).toMatchObject({ identity: 0.001, worse: 2 });
      expect(fixture.probes).toEqual([]);
    }
  });

  it('gives one entry per case', () => {
    const cases = read({
      milestone: 'M7',
      cases: {
        light: { probes: [{ sel: 'a', prop: 'color', is: 'light' }] },
        dark: { scheme: 'dark', thresholds: { identity: 0.001 } },
      },
    });
    expect(cases.map(({ id, scheme }) => [id, scheme])).toEqual([
      ['F99/light', 'light'],
      ['F99/dark', 'dark'],
    ]);
    expect(cases[0].thresholds).not.toHaveProperty('identity');
    expect(cases[1].thresholds.identity).toBe(0.001);
  });

  it.each([
    ['an unknown key', { milestone: 'M3', treshold: {} }],
    ['an unknown metric', { milestone: 'M3', thresholds: { lightshare: 1 } }],
    ['a waiver without a reason', { milestone: 'M3', waive: { worse: '' } }],
    ['no milestone', {}],
    ['a probe without a value', { milestone: 'M3', probes: [{ sel: 'a', prop: 'color' }] }],
    ['an unknown probe key', { milestone: 'M3', probes: [{ sel: 'a', prop: 'color', to: 'x' }] }],
    [
      'a pair without a bound',
      { milestone: 'M3', probes: [{ pair: ['a', 'b'], props: ['c', 'd'] }] },
    ],
    [
      'a pixel probe without a point',
      { milestone: 'M3', probes: [{ sel: 'a', prop: 'pixel', is: 'dark' }] },
    ],
    ['pixels without a bound', { milestone: 'M3', probes: [{ sel: 'a', prop: 'pixels' }] }],
    [
      'a probe waiver without a reason',
      { milestone: 'M3', probes: [{ sel: 'a', prop: 'c', is: 'same', waive: '' }] },
    ],
  ])('refuses %s', (_, file) => {
    expect(() => read(file)).toThrow(/^F99/);
  });

  it('orders milestones', () => {
    expect([reached('M0', 'M0'), reached('M3', 'M0'), reached('M3', 'M9')]).toEqual([
      true,
      false,
      true,
    ]);
  });

  it('does not merge arrays', () => {
    expect(merge({ a: [1, 2], b: { c: 1 } }, { a: [3], b: { d: 2 } })).toEqual({
      a: [3],
      b: { c: 1, d: 2 },
    });
  });

  it('reads every fixture of the repository in every milestone', () => {
    for (const milestone of ['M0', 'M9'])
      expect(loadFixtures([], milestone).length).toBeGreaterThan(4);
    expect(loadFixtures(['F10']).map(({ id }) => id)).toEqual(['F10']);
    expect(() => loadFixtures(['F98'])).toThrow('no fixture F98');
  });
});

import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { contrast, inverted, lightness, over } from '../../../harness/colour.mjs';
import {
  audit,
  compareAudits,
  countAudit,
  failing,
  judge,
  judgeProbes,
  metricsOf,
  verdict,
} from '../../../harness/evaluate.mjs';
import { readExpectation } from '../../../harness/expect.mjs';
import { decode, differingShare, extremes, lightShare, pixelAt } from '../../../harness/pixels.mjs';

const WHITE = [255, 255, 255, 1];
const BLACK = [0, 0, 0, 1];
const DARK = [18, 18, 18, 1];

/** A picture from a function that gives the colour of a pixel. */
function picture(width, height, at) {
  const png = new PNG({ width, height });
  for (let i = 0; i < width * height; i++) {
    png.data.set([...at(i % width, Math.floor(i / width)), 255], i * 4);
  }
  return PNG.sync.write(png);
}
const half = picture(10, 10, (x) => (x < 5 ? [255, 255, 255] : [18, 18, 18]));
const allDark = picture(10, 10, () => [18, 18, 18]);

describe('colours', () => {
  it('gives the OKLCH lightness', () => {
    expect(lightness(255, 255, 255)).toBeCloseTo(1, 5);
    expect(lightness(0, 0, 0)).toBe(0);
    expect(lightness(18, 18, 18)).toBeCloseTo(0.1822, 3);
    expect(lightness(255, 0, 0)).toBeCloseTo(0.628, 3);
  });

  it('gives the WCAG contrast and composites', () => {
    expect(contrast(BLACK, WHITE)).toBe(21);
    expect(contrast([118, 118, 118], WHITE)).toBe(4.54);
    expect(over([0, 0, 0, 0.5], WHITE)).toEqual([127.5, 127.5, 127.5, 1]);
  });

  it('gives what the filter of invert mode paints', () => {
    expect(inverted(WHITE)).toEqual(BLACK);
    expect(inverted(BLACK)).toEqual(WHITE);
    expect(inverted([255, 0, 0]).map(Math.round)).toEqual([255, 146, 146, 1]);
  });
});

describe('pixel metrics', () => {
  it('counts light pixels outside the masks', () => {
    expect(lightShare(decode(half))).toBe(0.5);
    expect(lightShare(decode(half), [{ x: 0, y: 0, width: 5, height: 10 }])).toBe(0);
    expect(lightShare(decode(half), [{ x: -5, y: 5, width: 40, height: 99 }])).toBe(0.5);
    expect(lightShare(decode(half), [{ x: 0, y: 0, width: 99, height: 99 }])).toBe(0);
  });

  it('reads a point and the two extremes of a box', () => {
    const box = { x: 2, y: 2, width: 6, height: 4 };
    expect(pixelAt(decode(half), box, [0.2, 0.5]).colours).toEqual([WHITE]);
    expect(pixelAt(decode(half), box, [0.9, 0.5]).colours).toEqual([DARK]);
    expect(pixelAt(decode(half), box, [9, 9]).colours).toEqual([DARK]);
    expect(extremes(decode(half), box).colours).toEqual([WHITE, DARK]);
    expect(extremes(decode(half), { ...box, x: 6, width: 2 }).colours).toEqual([DARK, DARK]);
    expect(extremes(decode(half), { ...box, x: 60 }).colours).toEqual([]);
  });

  it('counts pixels that differ by more than 8 of 255', () => {
    const near = picture(10, 10, () => [26, 18, 18]);
    const far = picture(10, 10, (x, y) => (x || y ? [18, 18, 18] : [27, 18, 18]));
    expect(differingShare(decode(allDark), decode(near))).toBe(0);
    expect(differingShare(decode(allDark), decode(far))).toBe(0.01);
    expect(differingShare(decode(allDark), decode(picture(9, 10, () => [18, 18, 18])))).toBe(1);
  });
});

const sample = (key, ink, layers, more = {}) => ({
  key,
  name: key,
  text: 'text',
  ink,
  layers,
  image: false,
  ...more,
});

describe('contrast audit', () => {
  it('composites translucent layers and counts by limit', () => {
    const rows = audit([
      sample('a', BLACK, [WHITE]),
      sample('b', BLACK, [[255, 255, 255, 0.5], BLACK]),
      sample('c', [150, 150, 150, 1], [WHITE]),
      sample('d', BLACK, [WHITE], { image: true }),
    ]);
    expect(rows.get('b').contrast).toBeCloseTo(5.28, 1);
    expect(countAudit(rows)).toEqual({ samples: 3, under45: 1, under3: 1, apart: 1 });
  });

  it('measures text on an image where it is painted', () => {
    const box = { x: 0, y: 0, width: 10, height: 10 };
    const on = (share) =>
      decode(picture(20, 10, (x, y) => (x + y * 10 < share ? DARK : WHITE).slice(0, 3)));
    const contrastWith = (bare, more) =>
      audit([sample('a', BLACK, [WHITE], { image: true, box, ...more })], bare).get('a');
    expect(contrastWith(on(0))).toMatchObject({ contrast: 21, isApart: false });
    // a tenth of the ground may be worse
    expect(contrastWith(on(10)).contrast).toBe(21);
    expect(contrastWith(on(11)).contrast).toBeLessThan(1.2);
    for (const more of [{ box: { ...box, x: 30 } }, { box: null }, { ink: [0, 0, 0, 0] }]) {
      expect(contrastWith(on(0), more).isApart).toBe(true);
    }
  });

  it('finds text that lost contrast', () => {
    const before = audit([
      sample('a', BLACK, [WHITE]),
      sample('b', [150, 150, 150, 1], [WHITE]),
      sample('c', [118, 118, 118, 1], [WHITE]),
      sample('gone', BLACK, [WHITE]),
    ]);
    const after = audit([
      sample('a', [60, 60, 60, 1], [DARK]),
      sample('b', [100, 100, 100, 1], [DARK]),
      sample('c', [120, 120, 120, 1], [DARK]),
      sample('new', BLACK, [BLACK]),
    ]);
    const { worst, ...counts } = compareAudits(before, after);
    expect(counts).toEqual({ below3: 1, below45: 2, worse: 2 });
    expect(worst.map(({ name }) => name)).toEqual(['a', 'c']);
  });
});

const side = (text, ...colours) => ({ text, colours, name: 'el' });
const judgeOne = (probe, after, before = after) => judgeProbes([probe], [after], [before])[0];
const one = (probe, now, before = now, want = null) =>
  judgeOne({ sel: 'a', prop: 'color', ...probe }, { want, sides: [now] }, { sides: [before] }).ok;

describe('probes', () => {
  it('judges dark, light and exact colours', () => {
    expect(one({ is: 'dark' }, side('x', DARK))).toBe(true);
    expect(one({ is: 'dark' }, side('x', [128, 128, 128, 1]))).toBe(false);
    expect(one({ is: 'light' }, side('x', WHITE))).toBe(true);
    expect(one({ is: 'light' }, side('x', [128, 128, 128, 1]))).toBe(false);
    expect(one({ is: 'dark' }, side('x', [0, 0, 0, 0]))).toBe(false);
    expect(one({ is: 'dark' }, side('x', DARK, WHITE))).toBe(false);
    expect(one({ is: 'dark', at: 0 }, side('x', DARK, WHITE))).toBe(true);
    expect(one({ is: 'rgb(18, 18, 18)' }, side('x', DARK), side('x', WHITE), DARK)).toBe(true);
    expect(one({ is: 'rgb(18, 18, 18)' }, side('x', [20, 18, 18, 1]), side('x', WHITE), DARK)).toBe(
      false,
    );
    expect(one({ is: 'dark' }, side(''))).toBe(false);
  });

  it('judges same with a tolerance of 2 and by text when there is no colour', () => {
    expect(
      one({ is: 'same' }, side('rgb(1, 1, 1)', [1, 1, 1, 1]), side('rgb(3, 1, 1)', [3, 1, 1, 1])),
    ).toBe(true);
    expect(
      one({ is: 'same' }, side('rgb(1, 1, 1)', [1, 1, 1, 1]), side('rgb(4, 1, 1)', [4, 1, 1, 1])),
    ).toBe(false);
    expect(one({ is: 'same' }, side('none'), side('none'))).toBe(true);
    expect(one({ is: 'same' }, side('none'), side('url("a.png")'))).toBe(false);
    const shadow = (x, c) => side(`rgb(${c}) ${x}px 0px`, [c, c, c, 1]);
    expect(one({ is: 'same' }, shadow(1, 9), shadow(2, 9))).toBe(false);
    expect(one({ is: 'same', at: 1 }, side('x', DARK, WHITE), side('y', BLACK, WHITE))).toBe(true);
    expect(one({ is: 'same', at: 0 }, side('x', DARK, WHITE), side('y', BLACK, WHITE))).toBe(false);
    expect(one({ is: 'same', at: 2 }, side('x', DARK), side('x', DARK))).toBe(false);
  });

  it('works out what is wanted of another preset, from the role that gives the named colour', () => {
    const as = (preset, now, want, was = WHITE, probe = {}) =>
      judgeProbes(
        [{ sel: 'a', prop: 'color', is: 'named', ...probe }],
        [{ want, sides: [side('x', now)] }],
        [{ want, sides: [side('x', was)] }],
        preset,
      )[0];
    // white is #121212 as a background, and black with "oled"
    expect(as('oled', BLACK, DARK)).toMatchObject({ ok: true });
    expect(as('oled', DARK, DARK)).toMatchObject({ ok: false, note: 'wanted rgb(0, 0, 0)' });
    expect(as('soft', [27, 27, 27, 1], DARK)).toMatchObject({ ok: true });
    // a vivid button can keep the colour of the page
    const [blue, kept] = [
      [0, 100, 219, 1],
      [0, 123, 255, 1],
    ];
    expect(as('contrast', kept, blue, kept)).toMatchObject({ ok: true });
    expect(as('contrast', blue, blue, kept)).toMatchObject({ ok: false });
    // no role makes red out of white
    const red = [255, 0, 0, 1];
    expect(as('oled', DARK, red)).toMatchObject({ ok: true, isSilent: true });
    expect(as('invert', WHITE, DARK)).toMatchObject({ ok: true, isSilent: true });
    expect(as('invert', WHITE, null, WHITE, { is: 'dark', prop: 'pixel' }).ok).toBe(false);
  });

  it('fails when the element is missing', () => {
    expect(judgeProbes([{ sel: 'a', prop: 'color', is: 'dark' }], [null], [null])[0]).toMatchObject(
      { ok: false, note: 'not found' },
    );
  });

  const pair = (keys, [mark, ground], before = [mark, ground]) => {
    const reading = (a, b) => ({ page: [WHITE], sides: [side('m', a), side('g', b)] });
    return judgeOne(
      { pair: ['a', 'b'], props: ['color', 'color'], ...keys },
      reading(mark, ground),
      reading(...before),
    );
  };

  it('judges pairs by min, max and relative', () => {
    const grey = [150, 150, 150, 1];
    expect(pair({ min: 3 }, [BLACK, WHITE]).ok).toBe(true);
    expect(pair({ min: 3 }, [grey, WHITE]).ok).toBe(false);
    expect(pair({ max: 1.1 }, [WHITE, WHITE]).ok).toBe(true);
    expect(pair({ max: 1.1 }, [BLACK, WHITE]).ok).toBe(false);
    expect(pair({ min: 3, relative: true }, [grey, WHITE]).ok).toBe(true);
    expect(pair({ min: 3, relative: true }, [grey, WHITE], [BLACK, WHITE]).ok).toBe(false);
  });

  it('judges how far a painted mark stands out', () => {
    const now = (...colours) => ({ sides: [side('x', ...colours)] });
    const stands = (...colours) =>
      judgeOne({ sel: 'a', prop: 'pixels', min: 3 }, now(...colours), now(WHITE, BLACK));
    expect(stands(WHITE, DARK)).toMatchObject({ ok: true, name: 'a stands out', before: 21 });
    expect(stands(DARK, BLACK).ok).toBe(false);
    expect(stands()).toMatchObject({ ok: false, note: 'no colour' });
  });

  it('puts the ground over the page and the mark over the ground', () => {
    expect(pair({ min: 20 }, [BLACK, [255, 255, 255, 0]]).got).toBe(21);
    expect(pair({ min: 20 }, [[0, 0, 0, 0], BLACK]).got).toBe(1);
  });

  it('counts a failing probe with a waiver as waived', () => {
    const row = pair({ min: 3, waive: 'limit L11' }, [WHITE, WHITE]);
    expect(row).toMatchObject({ ok: false, waived: 'limit L11' });
  });
});

const fixture = (file = {}, milestone = 'M3') =>
  readExpectation(JSON.stringify({ milestone: 'M3', ...file }), 'F99-example', milestone)[0];
const status = (rows, metric) => rows.find((row) => row.metric === metric)?.status;
const good = {
  lightShare: 0,
  below3: 0,
  below45: 7,
  worse: 0,
  probes: 0,
  domDiff: 0,
  failed: 0,
  lost: 0,
  unscoped: 0,
  unclosed: 0,
  asked: 0,
  flashFrames: 0,
  consoleErrors: 0,
};

describe('thresholds', () => {
  it('passes a clean page and names every metric that is over', () => {
    expect(judge(fixture(), { metrics: good }).filter((row) => row.status === 'fail')).toEqual([]);
    for (const metric of Object.keys(good).filter((name) => !['below45', 'asked'].includes(name))) {
      const rows = judge(fixture(), { metrics: { ...good, [metric]: 1 } });
      expect(status(rows, metric)).toBe('fail');
      expect(rows.filter((row) => row.status === 'fail')).toHaveLength(1);
    }
  });

  it('fails a metric that was not measured, unless the column cannot measure it', () => {
    const { flashFrames: _, ...metrics } = good;
    expect(status(judge(fixture(), { metrics }), 'flashFrames')).toBe('fail');
    expect(status(judge(fixture(), { metrics }, {}, ['flashFrames']), 'flashFrames')).toBe('none');
  });

  it('reports a null threshold and accepts a waiver', () => {
    const metrics = { ...good, worse: 4, identity: 0.5 };
    const rows = judge(fixture({ thresholds: { identity: null }, waive: { worse: 'known' } }), {
      metrics,
    });
    expect(status(rows, 'identity')).toBe('info');
    expect(rows.find((row) => row.metric === 'worse')).toMatchObject({
      status: 'waived',
      note: 'known',
    });
  });

  it('does not compare the light frames of a page that is meant to be light', () => {
    const metrics = { ...good, flashFrames: 3 };
    const rows = judge(fixture({ thresholds: { flashFrames: null } }), { metrics }, good);
    expect(status(rows, 'flashFrames')).toBe('info');
    expect(status(judge(fixture(), { metrics }, good), 'flashFrames')).toBe('fail');
  });

  it('fails a metric that is worse than the baseline, also under the threshold or a waiver', () => {
    const file = { thresholds: { below45: null }, waive: { worse: 'known' } };
    const rows = judge(
      fixture(file),
      { metrics: { ...good, lightShare: 0.015, worse: 5, below45: 8 } },
      { lightShare: 0.001, worse: 4, below45: 7 },
    );
    expect(['lightShare', 'worse', 'below45'].map((metric) => status(rows, metric))).toEqual([
      'fail',
      'fail',
      'fail',
    ]);
    const close = judge(
      fixture(),
      { metrics: { ...good, lightShare: 0.003 } },
      { lightShare: 0.001 },
    );
    expect(status(close, 'lightShare')).toBe('ok');
  });

  it('warns when more than 1% of the rules were asked', () => {
    const note = (asked) =>
      judge(fixture(), {
        metrics: { ...good, asked },
        details: { engine: { counts: { rules: 200 } } },
      }).find((row) => row.metric === 'asked');
    expect(note(2)).toMatchObject({ status: 'info', note: '' });
    expect(note(3).note).toMatch(/^warning/);
  });

  it('never fails a fixture of a later milestone', () => {
    const rows = [{ metric: 'worse', status: 'fail' }];
    expect(verdict(fixture(), { rows }, 'M0')).toBe('not yet');
    expect(verdict(fixture(), { rows: [], absent: 'no engine' }, 'M0')).toBe('not yet');
    expect(verdict(fixture(), { rows }, 'M3')).toBe('fail');
    expect(verdict(fixture(), { rows: [], absent: 'no engine' }, 'M3')).toBe('no engine');
    expect(verdict(fixture(), { rows, problem: 'x' }, 'M3')).toBe('broken');
    expect(['pass', 'not yet', 'fail', 'broken', 'no engine'].map(failing)).toEqual([
      false,
      false,
      true,
      true,
      true,
    ]);
  });
});

describe('metrics of a capture', () => {
  const none = {
    png: half,
    bare: half,
    masks: [],
    errors: [],
    samples: [],
    readings: [],
    html: ['<p>'],
    computed: true,
  };

  it('compares pictures and markup with the page without the extension', () => {
    const spec = fixture({ thresholds: { identity: null } });
    const same = metricsOf(spec, { ...none, png: allDark, bare: allDark }, none);
    expect(same.metrics).toMatchObject({ lightShare: 0, domDiff: 0, identity: 0.5 });
    const changed = metricsOf(spec, { ...none, html: ['<p class="x">'] }, none);
    expect(changed.metrics).toMatchObject({ lightShare: 0.5, domDiff: 1, identity: 0 });
    expect(changed.details.domDiff).toEqual({ without: '<p>', with: '<p class="x">' });
    expect(metricsOf(spec, { ...none, html: ['<p>', '<b>'] }, none).metrics.domDiff).toBe(1);
  });

  it('reads the work counters where a fixture asks for them', () => {
    const engine = { counts: { failed: 0 }, work: { walks: 7, ms: 12 } };
    const named = fixture({ thresholds: { walks: 6, engineMs: 50 } });
    const { metrics } = metricsOf(named, { ...none, engine }, none);
    expect(metrics).toMatchObject({ walks: 7, engineMs: 12 });
    expect(metricsOf(fixture(), { ...none, engine }, none).metrics).not.toHaveProperty('walks');
    const status = (metric) =>
      judge(named, { metrics }, { engineMs: 1 }).find((row) => row.metric === metric).status;
    expect([status('walks'), status('engineMs')]).toEqual(['fail', 'ok']);
    const slow = (busy) =>
      judge(named, { metrics: { engineMs: 51 }, details: { engine: { busy } } }).find(
        ({ metric }) => metric === 'engineMs',
      );
    expect(slow(false).status).toBe('fail');
    expect(slow(true)).toMatchObject({ status: 'info', note: expect.stringContaining('busy') });
  });

  it('counts light frames and reads the counters of the engine', () => {
    const counts = { failed: 1, lost: 2, unscoped: 0, unclosed: 0, asked: 3 };
    const { metrics } = metricsOf(
      fixture(),
      { ...none, frames: [0, 0.3, 0.1], engine: { counts } },
      none,
    );
    expect(metrics).toMatchObject({ flashFrames: 1, ...counts });
  });
});

import { describe, expect, it } from 'vitest';
import { answer, type Handlers, type Sender } from '../../../src/background/messages.ts';
import { DEFAULTS, PRESETS } from '../../../src/core/color/roles.ts';

const ID = 'abcdefghijklmnopabcdefghijklmnop';

const engine = (over: Record<string, unknown> = {}, tab: Record<string, unknown> = {}) =>
  ({
    id: ID,
    origin: 'https://example.com',
    frameId: 0,
    tab: { id: 7, incognito: false, ...tab },
    ...over,
  }) as unknown as Sender;

const page = (over: Record<string, unknown> = {}) =>
  ({ id: ID, origin: `chrome-extension://${ID}`, ...over }) as unknown as Sender;

/** Runs one message. Gives the handler calls, or null when the message was ignored. */
async function send(message: unknown, sender: Sender) {
  const calls: unknown[][] = [];
  const note =
    (name: string) =>
    async (...args: unknown[]) => {
      calls.push([name, ...args]);
      return name;
    };
  const names = ['getCache', 'putCache', 'putVerdict', 'fetchCss', 'showStatus', 'setSite'];
  names.push('getImage', 'makeImage', 'startFrames', 'clearData');
  const handlers = Object.fromEntries(names.map((name) => [name, note(name)])) as never as Handlers;
  const result = answer(message, sender, ID, handlers);
  return result ? { calls, reply: await result } : null;
}

const STATUS = {
  mode: 'smart',
  native: false,
  verdict: null,
  chromeFlag: false,
  rival: false,
  degraded: true,
  gaveUp: false,
  counts: { ok: 3, failed: 1 },
};

describe('who may send', () => {
  const set = { t: 'site.set', host: 'a.com', rule: null };
  const clear = { t: 'data.clear' };
  const css = { t: 'css.fetch', url: 'https://cdn.example.net/a.css' };

  it('nobody but this extension', async () => {
    expect(await send(set, page({ id: 'other' }))).toBeNull();
    expect(await send(clear, page({ id: 'other' }))).toBeNull();
    expect(await send(css, engine({ id: 'other' }))).toBeNull();
    expect(await send(css, engine({ id: undefined }))).toBeNull();
  });

  it('site.set and data.clear: only a page of the extension, with or without a tab', async () => {
    expect(await send(set, page())).toMatchObject({ calls: [['setSite', 'a.com', null]] });
    expect(await send(set, page({ tab: { id: 1 } }))).not.toBeNull();
    expect(await send(clear, page())).toEqual({ calls: [['clearData']], reply: 'clearData' });
    expect(await send(clear, page({ tab: { id: 1 } }))).not.toBeNull();
    for (const origin of [
      'https://example.com',
      'null',
      undefined,
      'chrome-extension://other',
      `chrome-extension://${ID}.example.com`,
      `https://${ID}`,
    ]) {
      expect(await send(set, engine({ origin }))).toBeNull();
      expect(await send(clear, engine({ origin }))).toBeNull();
    }
    // What the message says about its sender counts for nothing.
    const forged = { id: ID, origin: `chrome-extension://${ID}`, sender: page() };
    expect(await send({ ...set, ...forged }, engine())).toBeNull();
    expect(await send({ ...clear, ...forged }, engine())).toBeNull();
  });

  it('engine messages: only from a tab', async () => {
    const messages = [
      css,
      { t: 'cache.get' },
      { t: 'cache.put', sheets: {}, used: [] },
      { t: 'verdict.put', v: 'dark' },
      { t: 'status', status: STATUS },
      { t: 'frames.start' },
      { t: 'image.get', url: '', logo: false, ground: false },
      { t: 'image.make', url: '', logo: false, ground: false, open: true, data: '' },
    ];
    for (const message of messages) {
      expect(await send(message, engine()), message.t).not.toBeNull();
      expect(await send(message, engine({ tab: undefined })), message.t).toBeNull();
      expect(await send(message, page({ tab: { id: 1 }, frameId: 0 })), message.t).toBeNull();
    }
  });
});

describe('unknown shapes', () => {
  it.each([
    null,
    undefined,
    1,
    'site.set',
    [],
    {},
    { t: 'unknown' },
    { t: 'constructor' },
    { t: ['site.set'], host: 'a.com', rule: null },
    { t: 'status.get' },
  ])('%j is ignored', async (message) => {
    expect(await send(message, engine())).toBeNull();
    expect(await send(message, page())).toBeNull();
  });

  it.each([
    { host: 'a.com' },
    { host: 'a.com', rule: 'off' },
    { host: 'a.com', rule: [] },
    { host: 'a b', rule: null },
    { host: '*', rule: null },
    { host: '__proto__', rule: { mode: 'off' } },
    { host: 5, rule: null },
    { rule: null },
  ])('site.set %j is ignored', async (fields) => {
    expect(await send({ t: 'site.set', ...fields }, page())).toBeNull();
  });

  it.each([{}, { url: 5 }, { url: null }, { url: ['https://a.com'] }])(
    'css.fetch %j is ignored',
    async (fields) => {
      expect(await send({ t: 'css.fetch', ...fields }, engine())).toBeNull();
    },
  );

  const ask = { url: 'https://a.com/a.png', logo: false, ground: true };
  const picture = { ...ask, open: true, data: 'AAAA' };
  it.each([
    { url: 5 },
    { url: 'x'.repeat(9_000) },
    { logo: undefined },
    { ground: 'yes' },
    { data: undefined },
    { data: '@@@' },
    { data: 'A'.repeat(4 * 1024 * 1024 + 4) },
    { svg: 5 },
    { open: undefined },
  ])('image.make %j is ignored', async (fields) => {
    expect(await send({ t: 'image.make', ...picture }, engine())).not.toBeNull();
    expect(await send({ t: 'image.make', ...picture, ...fields }, engine())).toBeNull();
    const isAboutFile = Object.keys(fields).some((name) => !(name in ask));
    const asked = await send({ t: 'image.get', ...picture, ...fields }, engine());
    expect(asked !== null).toBe(isAboutFile);
  });

  it.each([{}, { v: 'mixed' }, { v: true }, { v: ['dark'] }])(
    'verdict.put %j is ignored',
    async (fields) => {
      expect(await send({ t: 'verdict.put', ...fields }, engine())).toBeNull();
    },
  );

  it.each([
    {},
    { sheets: {} },
    { used: [] },
    { sheets: null, used: [] },
    { sheets: 'x', used: [] },
  ])('cache.put %j is ignored', async (fields) => {
    expect(await send({ t: 'cache.put', ...fields }, engine())).toBeNull();
  });

  it.each([
    null,
    {},
    { ...STATUS, counts: null },
    { ...STATUS, mode: 'dark' },
    { ...STATUS, verdict: 'grey' },
    { ...STATUS, degraded: 1 },
    { ...STATUS, gaveUp: undefined },
    { ...STATUS, counts: { ['x'.repeat(2_000)]: 1 } },
  ])('status %j is ignored', async (status) => {
    expect(await send({ t: 'status', status }, engine())).toBeNull();
  });
});

describe('what the handlers get', () => {
  it('site.set: a clean host and a clean rule', async () => {
    const message = { t: 'site.set', host: 'Example.COM.', rule: { mode: 'off', junk: 1 } };
    expect(await send(message, page())).toEqual({
      calls: [['setSite', 'example.com', { mode: 'off' }]],
      reply: 'setSite',
    });
  });

  it('css.fetch: the origin of the sender', async () => {
    const message = { t: 'css.fetch', url: 'https://a.com/', origin: 'https://a.com' };
    expect((await send(message, engine()))?.calls).toEqual([
      ['fetchCss', 'https://a.com/', 'https://example.com', false],
    ]);
    expect(
      (await send(message, engine({ origin: undefined }, { incognito: true })))?.calls,
    ).toEqual([['fetchCss', 'https://a.com/', 'null', true]]);
  });

  it('image.get and image.make: the origin of the sender, and the bytes of the file', async () => {
    const message = { url: 'https://a.com/a.png', logo: true, ground: false, origin: 'x' };
    const request = {
      url: 'https://a.com/a.png',
      use: { isLogo: true, isGround: false },
      params: DEFAULTS,
      origin: 'https://example.com',
      incognito: false,
    };
    expect((await send({ t: 'image.get', ...message }, engine()))?.calls).toEqual([
      ['getImage', request],
    ]);
    const made = { t: 'image.make', ...message, open: false, data: 'AQID', svg: '<svg/>' };
    const sender = engine({ origin: undefined }, { incognito: true });
    expect((await send(made, sender))?.calls).toEqual([
      [
        'makeImage',
        { ...request, origin: 'null', incognito: true },
        { bytes: new Uint8Array([1, 2, 3]), svg: '<svg/>', isOpen: false },
      ],
    ]);
  });

  it.each([
    [PRESETS.oled, PRESETS.oled],
    [{ A: 0.22 }, PRESETS.soft],
    // numbers go into their range, and what is no number or no parameter counts for nothing
    [
      { ...DEFAULTS, A: 9, K: -1 },
      { ...DEFAULTS, A: 0.35, K: 0 },
    ],
    [{ A: '0', M: NaN, T: null, junk: 1 }, DEFAULTS],
    ['x', DEFAULTS],
    [[0, 0], DEFAULTS],
  ])('image.get and image.make: the colours %j', async (params, expected) => {
    const picture = { url: '', logo: false, ground: true, open: true, data: 'AAAA', params };
    for (const t of ['image.get', 'image.make']) {
      const [call] = (await send({ t, ...picture }, engine()))!.calls;
      expect((call![1] as { params: unknown }).params).toEqual(expected);
    }
  });

  it('status: a small copy without anything unknown, from the top frame', async () => {
    const status = { ...STATUS, junk: 'x', counts: { ok: 3, failed: 1, note: 'text' } };
    expect((await send({ t: 'status', status, tab: 1 }, engine()))?.calls).toEqual([
      ['showStatus', 7, STATUS],
    ]);
    expect(await send({ t: 'status', status }, engine({ frameId: 3 }))).toBeNull();
    expect(await send({ t: 'status', status }, engine({}, { id: undefined }))).toBeNull();
  });

  it('verdict.put: the hostname of the sender, from the top frame', async () => {
    const message = { t: 'verdict.put', v: 'dark', host: 'bank.example' };
    const sender = engine({ origin: 'http://a.example.com:8080' });
    expect((await send(message, sender))?.calls).toEqual([['putVerdict', 'a.example.com', 'dark']]);
    expect(await send(message, engine({ frameId: 2 }))).toBeNull();
  });

  it('cache.put: entries of the right shape under the origin of the sender', async () => {
    const good = { fp: 'f', tpl: 't' };
    const message = {
      t: 'cache.put',
      origin: 'https://bank.example',
      sheets: {
        good: { ...good, at: 9, extra: 1 },
        a: null,
        b: { ...good, fp: 1 },
        c: { ...good, tpl: null },
        d: { fp: 'f' },
      },
      used: ['x', 5, null, 'y'],
    };
    const [call] = (await send(message, engine()))!.calls;
    expect(call?.slice(0, 2)).toEqual(['putCache', 'https://example.com']);
    expect(call?.slice(2)).toEqual([[['good', good]], ['x', 'y']]);
  });

  it('nothing is stored for incognito tabs and for origins that are no website', async () => {
    const senders = [
      engine({}, { incognito: true }),
      engine({ origin: 'null' }),
      engine({ origin: undefined }),
      engine({ origin: 'file://' }),
    ];
    for (const sender of senders) {
      expect(await send({ t: 'cache.get' }, sender)).toEqual({ calls: [], reply: null });
      expect(await send({ t: 'cache.put', sheets: {}, used: [] }, sender)).toBeNull();
      expect(await send({ t: 'verdict.put', v: 'dark' }, sender)).toBeNull();
    }
    expect((await send({ t: 'cache.get' }, engine()))?.calls).toEqual([
      ['getCache', 'https://example.com'],
    ]);
  });
});

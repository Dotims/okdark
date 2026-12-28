import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fakeChrome } from './fake-chrome.ts';

type Images = typeof import('../../../src/background/images.ts');
let chrome: ReturnType<typeof fakeChrome>;
let images: Images;

const PAGE = 'https://site.example';
const LOGO = 'https://cdn.example/logo.png';
const use = { isLogo: true, isGround: false };
const request = { url: LOGO, use, origin: PAGE, incognito: false };
const ask = (over: Partial<typeof request> = {}) => images.getImage({ ...request, ...over });

let requests: string[] = [];
const answerWith = (body: BodyInit | null, init: ResponseInit) =>
  vi.stubGlobal('fetch', async (url: string) => {
    requests.push(url);
    return new Response(body, init);
  });
const png = (body = 'not a picture') =>
  answerWith(body, { headers: { 'content-type': 'image/png' } });
const same = { as: 'same', light: 0 };
const kept = () => Object.keys(chrome.storage.session.data);

beforeEach(async () => {
  requests = [];
  chrome = fakeChrome();
  vi.resetModules();
  vi.doMock('wxt/browser', () => ({ browser: chrome }));
  images = await import('../../../src/background/images.ts');
  // node draws nothing: every file is one that cannot be read
  vi.stubGlobal('createImageBitmap', async () => Promise.reject(new Error('no picture')));
});
afterEach(() => vi.unstubAllGlobals());

it('asks the page for a file of its own origin, and fetches nothing', async () => {
  png();
  expect(await ask({ url: `${PAGE}/logo.png` })).toEqual({ as: 'ask' });
  expect(requests).toEqual([]);
});

it('fetches a file once per session and origin', async () => {
  png();
  expect(await Promise.all([ask(), ask()])).toEqual([same, same]);
  expect(await ask()).toEqual(same);
  expect(requests).toEqual([LOGO]);
  await ask({ origin: 'https://other.example' });
  await ask({ use: { isLogo: false, isGround: true } });
  expect(requests).toHaveLength(3);
});

it('keeps nothing of a private window', async () => {
  png();
  await ask({ incognito: true });
  await images.makeImage({ ...request, incognito: true }, { bytes: new Uint8Array(3) });
  expect(kept()).toEqual([]);
  expect(requests).toEqual([LOGO]);
});

it('remembers a file that is no picture, and tries again after a broken connection', async () => {
  answerWith('nothing here', { status: 404 });
  await ask();
  await ask();
  expect(requests).toHaveLength(1);
  const url = 'https://cdn.example/later.png';
  vi.stubGlobal('fetch', async () => Promise.reject(new TypeError('network')));
  expect(await ask({ url })).toEqual(same);
  png();
  await ask({ url });
  expect(requests).toEqual([LOGO, url]);
});

it('gives the text of an SVG back: only a document can draw it', async () => {
  answerWith('<svg/>', { headers: { 'content-type': 'image/svg+xml; charset=utf-8' } });
  expect(await ask()).toEqual({ as: 'source', svg: '<svg/>' });
  expect(kept()).toEqual([]);
  await images.makeImage(request, { bytes: new Uint8Array(1), svg: '<svg/>' });
  expect(await ask()).toEqual(same);
  expect(requests).toHaveLength(1);
});

it('keeps no picture without an address: nobody could ask for it again', async () => {
  await images.makeImage({ ...request, url: '' }, { bytes: new Uint8Array(3) });
  expect(kept()).toEqual([]);
});

it('makes room when the storage is full', async () => {
  png();
  const { session } = chrome.storage;
  Object.assign(session.data, { 'image old': same, 'status:7': { mode: 'smart' } });
  session.set = async () => Promise.reject(new Error('QUOTA_BYTES quota exceeded'));
  expect(await ask()).toEqual(same);
  expect(kept()).toEqual(['status:7']);
});

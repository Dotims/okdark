import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DEFAULTS, literalOut, PRESETS } from '../../../src/core/color/roles.ts';
import { fakeChrome } from './fake-chrome.ts';

type Images = typeof import('../../../src/background/images.ts');
let chrome: ReturnType<typeof fakeChrome>;
let images: Images;

const PAGE = 'https://site.example';
const LOGO = 'https://cdn.example/logo.png';
const use = { isLogo: true, isGround: false };
const request = { url: LOGO, use, params: DEFAULTS, origin: PAGE, incognito: false };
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
const file = (size: number) => ({ bytes: new Uint8Array(size), isOpen: true });
/** The start of a PNG file of this size. */
function pngOf(width: number, height: number) {
  const bytes = new Uint8Array(33);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(bytes.buffer).setUint32(16, width);
  new DataView(bytes.buffer).setUint32(20, height);
  return { bytes, isOpen: true };
}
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

it('keeps a picture for the colours that it was made for', async () => {
  answerWith('<svg/>', { headers: { 'content-type': 'image/svg+xml' } });
  const oled = { ...request, params: PRESETS.oled };
  await images.makeImage(oled, { ...file(1), svg: '<svg/>' });
  expect(await ask()).toMatchObject({ as: 'source' });
  expect(await ask({ params: { ...PRESETS.oled } })).toEqual(same);
  expect(requests).toHaveLength(1);
});

it('keeps nothing of a private window', async () => {
  png();
  await ask({ incognito: true });
  await images.makeImage({ ...request, incognito: true }, file(3));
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
  expect(await ask()).toEqual({ as: 'source', svg: '<svg/>', open: false });
  expect(kept()).toEqual([]);
  await images.makeImage(request, { ...file(1), svg: '<svg/>' });
  expect(await ask()).toEqual(same);
  expect(requests).toHaveLength(1);
});

it('keeps no picture without an address: nobody could ask for it again', async () => {
  await images.makeImage({ ...request, url: '' }, file(3));
  expect(kept()).toEqual([]);
});

it('says whether the page may read the file', async () => {
  const headers = { 'content-type': 'image/svg+xml', 'access-control-allow-origin': '*' };
  answerWith('<svg/>', { headers });
  expect(await ask()).toMatchObject({ open: true });
  answerWith('<svg/>', { headers: { ...headers, 'access-control-allow-origin': PAGE } });
  expect(await ask({ url: 'https://cdn.example/b.svg' })).toMatchObject({ open: false });
});

it('keeps nothing for documents that all have the same name', async () => {
  png();
  for (const origin of ['null', 'file://']) await ask({ origin });
  expect(kept()).toEqual([]);
  expect(requests).toHaveLength(2);
});

it('decodes no picture that is too large, or of a kind that it does not know', async () => {
  let decoded = 0;
  vi.stubGlobal('createImageBitmap', async () => {
    decoded++;
    throw new Error('no picture');
  });
  await images.makeImage(request, pngOf(60_000, 60_000));
  await images.makeImage(request, file(100));
  expect(decoded).toBe(0);
  await images.makeImage(request, pngOf(600, 600));
  expect(decoded).toBe(1);
});

it('decodes three pictures at a time', async () => {
  const waiting: (() => void)[] = [];
  vi.stubGlobal('createImageBitmap', () => {
    return new Promise((_, no) => waiting.push(() => no(new Error('no picture'))));
  });
  const all = Array.from({ length: 5 }, (_, i) =>
    images.makeImage({ ...request, url: `${LOGO}?${i}` }, pngOf(60, 60)),
  );
  const settle = () => new Promise((done) => setTimeout(done));
  await settle();
  expect(waiting).toHaveLength(3);
  waiting.shift()!();
  await settle();
  expect(waiting).toHaveLength(3);
  while (waiting.length) {
    waiting.splice(0).forEach((go) => go());
    await settle();
  }
  expect(await Promise.all(all)).toEqual(Array(5).fill(same));
});

it('makes no copy of a file that the page may not read', async () => {
  // a drawing in black on nothing, on a white plate, and a plate with nothing on it
  const pixels = { ink: [0, 0, 0, 0], plate: [255, 255, 255, 255], surface: [255, 255, 255, 255] };
  const answers: Record<string, unknown> = {};
  for (const [kind, ground] of Object.entries(pixels)) {
    const [width, height] = [40, 40];
    const data = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < data.length; i += 4) {
      const isInk = kind !== 'surface' && i % 160 > 60 && i % 160 < 90 && i > 1600 && i < 4800;
      data.set(isInk ? [0, 0, 0, 255] : ground, i);
    }
    vi.stubGlobal('createImageBitmap', async () => ({ width, height, close() {} }));
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        getContext = () => ({
          drawImage() {},
          putImageData() {},
          getImageData: () => ({ data: data.slice(), width, height }),
        });
        convertToBlob = async () => new Blob(['new']);
      },
    );
    const job = { ...request, use: { isLogo: false, isGround: true } };
    for (const isOpen of [true, false]) {
      const name = `${kind} ${isOpen ? 'open' : 'closed'}`;
      answers[name] = await images.makeImage(job, { ...pngOf(width, height), isOpen });
    }
  }
  const copy = { as: 'png', data: 'bmV3', width: 40 };
  const [ink, plate, surface] = [
    { turns: true, dims: false },
    { turns: true, dims: true },
    { turns: false, dims: true },
  ];
  expect(answers).toEqual({
    'ink open': { ...copy, ...ink },
    'ink closed': { as: 'own', ...ink },
    'plate open': { ...copy, ...plate },
    'plate closed': { as: 'own', ...plate },
    'surface open': { ...copy, ...surface },
    'surface closed': { as: 'own', ...surface },
  });
});

it.each(Object.entries(PRESETS))('makes a picture for the colours of %s', async (_name, params) => {
  const [width, height] = [40, 40];
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  vi.stubGlobal('createImageBitmap', async () => ({ width, height, close() {} }));
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      getContext = () => ({ drawImage() {}, putImageData() {}, getImageData: () => image });
      convertToBlob = async () => new Blob(['new']);
    },
  );
  const image = { data, width, height };
  const job = { ...request, use: { isLogo: false, isGround: true }, params };
  expect(await images.makeImage(job, pngOf(width, height))).toMatchObject({ as: 'png' });
  const [ground] = /\d+/.exec(literalOut('#fff', 'bg', params)!)!;
  expect([...data.slice(0, 4)]).toEqual([...Array(3).fill(Number(ground)), 255]);
  // an SVG file goes another way
  data.fill(255);
  const svg = '<svg fill="none"><rect fill="#fff"/></svg>';
  const reply = await images.makeImage(job, { ...pngOf(width, height), svg });
  const byte = Number(ground).toString(16).padStart(2, '0');
  expect(reply).toMatchObject({ as: 'svg', text: svg.replace('#fff', `#${byte.repeat(3)}ff`) });
});

it('makes room when the storage is full', async () => {
  png();
  const { session } = chrome.storage;
  Object.assign(session.data, { 'image old': same, 'status:7': { mode: 'smart' } });
  session.set = async () => Promise.reject(new Error('QUOTA_BYTES quota exceeded'));
  expect(await ask()).toEqual(same);
  expect(kept()).toEqual(['status:7']);
});

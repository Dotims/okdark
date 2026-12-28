import { browser } from 'wxt/browser';
import { DEFAULTS } from '../core/color/roles.ts';
import { isAnimated } from '../core/images/animated.ts';
import { lookAt, type Use } from '../core/images/look.ts';
import { recolour } from '../core/images/recolour.ts';
import { sizeOf } from '../core/images/size.ts';
import { recolourSvgFile } from '../core/images/svg.ts';
import type { ImageReply } from '../engine/messages.ts';
import { fetchFile } from './fetch-file.ts';

// The pictures of a page on a dark ground: fetched, looked at and recoloured here, so that the
// page has no work with it (docs/RUNTIME.md section 15).

/** In bytes. */
const LIMIT = 2 * 1024 * 1024;
/** With more pixels it is only looked at, at a smaller size. With still more it is not decoded. */
const MAX_PIXELS = 2_000_000;
const TOO_MANY_PIXELS = 24_000_000;
const SAMPLE = 512;
/** Pictures that are decoded at a time, of all tabs. */
const AT_ONCE = 3;
/** An icon: in pixels, and in characters of an SVG. */
const ICON = 256;
const ICON_SVG = 16 * 1024;
/** In characters: a longer answer is not kept. */
const MAX_KEPT = 512 * 1024;

const SAME: ImageReply = { as: 'same', light: 0 };

export type Picture = {
  bytes: Uint8Array<ArrayBuffer>;
  /** The bytes are a drawing of this SVG. */
  svg?: string | undefined;
  /** The page may read the file, so it may have a copy in other colours too. */
  isOpen: boolean;
};

let decoding = 0;
const queue: (() => void)[] = [];
/** Does the work when it is its turn. */
async function inTurn<T>(work: () => Promise<T>): Promise<T> {
  if (decoding >= AT_ONCE) await new Promise<void>((go) => queue.push(go));
  decoding++;
  try {
    return await work();
  } finally {
    decoding--;
    queue.shift()?.();
  }
}

/** What a page should show instead of a picture. */
export async function remake(picture: Picture, use: Use): Promise<ImageReply> {
  const size = sizeOf(picture.bytes);
  if (!size || size.width * size.height > TOO_MANY_PIXELS || isAnimated(picture.bytes)) return SAME;
  return inTurn(() => remakeNow(picture, use));
}

async function remakeNow({ bytes, svg, isOpen }: Picture, use: Use): Promise<ImageReply> {
  const image = await createImageBitmap(new Blob([bytes])).catch(() => null);
  if (!image) return SAME;
  const isLarge = image.width * image.height > MAX_PIXELS;
  const scale = isLarge ? SAMPLE / Math.max(image.width, image.height) : 1;
  const [width, height] = [Math.ceil(image.width * scale), Math.ceil(image.height * scale)];
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.drawImage(image, 0, 0, width, height);
  image.close();
  const bitmap = context.getImageData(0, 0, width, height);
  const look = lookAt(bitmap, use);
  if (look.kind === 'light') return { as: 'same', light: look.level };
  if (look.kind === 'picture' || isLarge) return SAME;
  if (!isOpen) {
    if (!use.isGround) return { as: 'turn' };
    // a background cannot be turned: an icon tells nobody anything, and a texture has nothing in it
    const isIcon = svg === undefined ? Math.max(width, height) <= ICON : svg.length <= ICON_SVG;
    if (!isIcon && look.kind !== 'surface') return SAME;
  }
  if (svg !== undefined) {
    const text = recolourSvgFile(svg, bitmap, look, DEFAULTS);
    return text ? { as: 'svg', text } : SAME;
  }
  recolour(bitmap, look, DEFAULTS);
  context.putImageData(bitmap, 0, 0);
  const png = await canvas.convertToBlob();
  return { as: 'png', data: (await png.bytes()).toBase64(), width };
}

/** What was answered in this browser session. It lies in memory only. */
const kept = {
  async get(key: string): Promise<ImageReply | undefined> {
    return (await browser.storage.session.get(key))[key] as ImageReply | undefined;
  },
  async put(key: string, reply: ImageReply) {
    if (JSON.stringify(reply).length > MAX_KEPT) return;
    try {
      await browser.storage.session.set({ [key]: reply });
    } catch {
      // full: what is still needed is made again
      const all = Object.keys(await browser.storage.session.get(null));
      await browser.storage.session.remove(all.filter((name) => name.startsWith('image ')));
    }
  },
};

export type ImageRequest = {
  /** '' for a picture that has no address of its own. */
  url: string;
  use: Required<Use>;
  /** The origin of the document. One origin never gets what another one has sent. */
  origin: string;
  incognito: boolean;
};

const keyOf = ({ url, use: { isLogo, isGround }, origin }: ImageRequest) =>
  `image ${isLogo} ${isGround} ${origin} ${url}`;
/** Documents without an origin of their own all have the same name: none gets what another sent. */
const isKept = ({ url, origin, incognito }: ImageRequest) =>
  !!url && !incognito && /^https?:/.test(origin);
const running = new Map<string, Promise<ImageReply>>();

/** One job for the same picture at a time. */
function once(key: string, job: () => Promise<ImageReply>): Promise<ImageReply> {
  const known = running.get(key);
  if (known) return known;
  const started = job().finally(() => running.delete(key));
  running.set(key, started);
  return started;
}

/** What is known about a picture, or made from the file. 'ask': the page has to send the file. */
export function getImage(request: ImageRequest): Promise<ImageReply> {
  const { url, origin, use, incognito } = request;
  const key = keyOf(request);
  return once(`get ${incognito} ${key}`, async () => {
    const known = isKept(request) ? await kept.get(key) : undefined;
    if (known) return known;
    if (URL.parse(url)?.origin === origin) return { as: 'ask' };
    const file = await fetchFile(url, origin, { accept: /^image\//i, limit: LIMIT, incognito });
    if (file.ok && /^image\/svg/i.test(file.type)) {
      return { as: 'source', svg: new TextDecoder().decode(file.bytes), open: file.isOpen };
    }
    const reply = file.ok ? await remake(file, use) : SAME;
    const isPassing = !file.ok && /^(?:network|timeout)$/.test(file.reason);
    if (isKept(request) && !isPassing) await kept.put(key, reply);
    return reply;
  });
}

/** The same for a picture that the page has sent. */
export async function makeImage(request: ImageRequest, picture: Picture): Promise<ImageReply> {
  const reply = await remake(picture, request.use);
  if (isKept(request)) await kept.put(keyOf(request), reply);
  return reply;
}

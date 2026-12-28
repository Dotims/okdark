import { effectOf } from '../core/rewrite/filters.ts';
import type { Gate } from '../core/rewrite/gate.ts';
import { cssString, urlArgument } from '../core/rewrite/tokens.ts';
import { pictureSlot } from '../core/template/slots.ts';
import { attribute } from './attributes.ts';
import type { Root } from './engine.ts';
import { guard } from './guard.ts';
import type { ImageReply } from './messages.ts';
import { addRule, dropRule } from './rule-list.ts';
import { entryOf, outdate, pictures, tokens, work } from './sheets.ts';
import { send } from './texts.ts';

// The page's own pictures on a dark ground (docs/RUNTIME.md section 15). The worker says what a
// picture becomes. Here it is found, and shown: an <img> by a rule for its address, a background
// through its slot in the mirror.

/** What the engine does for the pictures. */
type Host = {
  roots(): Iterable<Root>;
  rootOf(node: Node): Root | undefined;
  /** Has a root written again before the next paint. */
  touch(root: Root): void;
  /** Runs in a test build when all pictures that were found are done. */
  done(): void;
  gate: Gate;
};
let host: Host | null = null;

/** Another picture for a file, '' when the file stays. `light`: how light the file is then. */
type Made = { url: string; width: number; light: number };
const SAME: Made = { url: '', width: 0, light: 0 };

const MAX_BYTES = 2 * 1024 * 1024;
const MAX_ADDRESS = 32 * 1024;
/** Pictures of one document that are looked at. */
const MAX_COUNT = 500;
const AT_ONCE = 4;
/** When its policy has stopped a picture more often, a page keeps its own backgrounds. */
const MAX_VIOLATIONS = 5;
/** An SVG is drawn this large to be looked at, a long one larger. */
const SAMPLE = 256;
const MAX_SAMPLE = 1024;

const LOGO = /logo/i;
/** An address on another host that can be a drawing: the file is loaded a second time. */
const DRAWING = /\.(?:svg|png|gif)\b|logo|brand|icon|chart|plot|graph|diagram/i;

/** Is the file worth a look? `isLogo`: the page calls it one, so it is no photo. */
function isDrawing(address: string, isLogo: boolean): boolean {
  const url = URL.parse(address);
  if (!url || address.length > MAX_ADDRESS) return false;
  if (url.protocol === 'data:') return /^data:image\/(?!jpe?g)/i.test(address);
  if (isLogo) return true;
  if (/\.jpe?g$/i.test(url.pathname) || /avatar/i.test(address)) return false;
  return url.origin === self.origin || DRAWING.test(address);
}

// ---- jobs ----

const jobs: (() => Promise<void>)[] = [];
let running = 0;
let count = 0;

/** What is still to be done for the pictures of this document. */
export const openJobs = () => jobs.length + running + changed.size + Number(isLooking);
const tellDone = () => {
  if (__PROBE__ && !openJobs()) host?.done();
};

function runJobs() {
  while (running < AT_ONCE && jobs.length) {
    running++;
    const done = () => {
      running--;
      runJobs();
      tellDone();
    };
    // a picture that cannot be had stays as it is: that is no error of the engine
    jobs.shift()!().then(done, done);
  }
}

function addJob(job: () => Promise<void>) {
  if (++count > MAX_COUNT) return;
  const started = host;
  jobs.push(async () => {
    if (started && started === host) await job();
  });
  runJobs();
}

// ---- from a file to what is shown ----

const answers = new Map<string, Promise<Made>>();
/** Addresses of the pictures that this document has made. */
const made = new Set<string>();

/** A small bitmap of an SVG, in base64. */
async function draw(svg: string): Promise<string> {
  const image = new Image();
  image.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  await image.decode();
  const [width, height] = [image.naturalWidth || 300, image.naturalHeight || 150];
  const [long, short] = [Math.max(width, height), Math.min(width, height)];
  const scale = Math.min(MAX_SAMPLE / long, Math.max(SAMPLE / long, SAMPLE / 2 / short));
  const canvas = new OffscreenCanvas(Math.ceil(width * scale), Math.ceil(height * scale));
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  return (await (await canvas.convertToBlob()).bytes()).toBase64();
}

type Use = { logo: boolean; ground: boolean };

async function load(address: string, use: Use): Promise<Made> {
  // nobody else knows a picture under an address like that
  const url = /^(?:data|blob):/i.test(address) ? '' : address;
  let reply: ImageReply = url
    ? await send<'image.get'>({ t: 'image.get', url, ...use })
    : { as: 'ask' };
  let svg = reply.as === 'source' ? reply.svg : undefined;
  let data = '';
  if (reply.as === 'ask') {
    const file = await (await fetch(address, { cache: 'force-cache' })).blob();
    if (!file.type.startsWith('image/') || file.size > MAX_BYTES) return SAME;
    if (file.type.startsWith('image/svg')) svg = await file.text();
    else data = (await file.bytes()).toBase64();
  }
  if (svg !== undefined) data = await draw(svg);
  if (data) {
    const more = svg === undefined ? {} : { svg };
    reply = await send<'image.make'>({ t: 'image.make', url, ...use, data, ...more });
  }
  if (reply.as === 'same') return { ...SAME, light: reply.light };
  let file: Blob;
  if (reply.as === 'svg') file = new Blob([reply.text], { type: 'image/svg+xml' });
  else if (reply.as === 'png') {
    file = new Blob([Uint8Array.fromBase64(reply.data)], { type: 'image/png' });
  } else return SAME;
  const shown = URL.createObjectURL(file);
  made.add(shown);
  return { url: shown, width: reply.as === 'png' ? reply.width : 0, light: 0 };
}

/** What a file becomes. Asked for once per document. */
function remake(address: string, use: Use): Promise<Made> {
  const key = `${use.logo} ${use.ground} ${address}`;
  let answer = answers.get(key);
  if (!answer) answers.set(key, (answer = load(address, use).catch(() => SAME)));
  return answer;
}

/** The part of an SVG file that is shown. */
const fragment = (address: string) =>
  address.startsWith('data:') ? '' : (URL.parse(address)?.hash ?? '');

// ---- <img> ----

/** The file that is shown for a selector, by which its rule was made. */
const files = new Map<string, string>();

/** Selector of every <img> that shows the same file, or null. */
function selectorOf(image: HTMLImageElement): string | null {
  const part = (element: Element, name: string) => {
    const value = element.getAttribute(name);
    if (value === null) return `:not([${name}])`;
    return value.length > MAX_ADDRESS ? null : attribute(name, value);
  };
  const { parentElement: parent } = image;
  const source = parent instanceof HTMLPictureElement ? parent.querySelector('source') : null;
  const [set, src, srcset] = [
    source ? part(source, 'srcset') : '',
    part(image, 'src'),
    part(image, 'srcset'),
  ];
  if (set === null || !src || !srcset) return null;
  return `:where(${source ? `source${set} ~ ` : ''}img${src}${srcset})`;
}

function onSight(image: HTMLImageElement) {
  const root = host?.rootOf(image);
  const file = image.currentSrc;
  const words = `${file.startsWith('data:') ? '' : file} ${image.alt} ${image.className} ${image.id}`;
  const logo = LOGO.test(words);
  if (!root || !isDrawing(file, logo)) return;
  // the page has chosen its colours for the place
  const { filter } = getComputedStyle(image);
  if (effectOf(filter) || filter.includes('url(')) return;
  const selector = selectorOf(image);
  if (!selector) return;
  const list = root.images;
  if (list.rules.has(selector) && files.get(selector) === file) return;
  dropRule(list, selector);
  addRule(list, selector, '');
  files.set(selector, file);
  addJob(async () => {
    const { url, width } = await remake(file, { logo, ground: false });
    if (!url || files.get(selector) !== file || root.images !== list) return;
    const density = width && image.naturalWidth ? width / image.naturalWidth : 1;
    const shown = `url(${cssString(url + fragment(file))})`;
    const text = `content:image-set(${shown} ${density}x)`;
    addRule(list, selector, host!.gate.wrap('', selector, text));
    host!.touch(root);
  });
}

let sight: IntersectionObserver | null = null;
const onSights = guard((entries: IntersectionObserverEntry[]) => {
  for (const { isIntersecting, target, boundingClientRect: box } of entries) {
    if (!isIntersecting || Math.min(box.width, box.height) < 8) continue;
    sight?.unobserve(target);
    // one that is not there yet reports when it is
    if ((target as HTMLImageElement).complete) onSight(target as HTMLImageElement);
  }
});

/** A picture has arrived, maybe another one than before. It is looked at when it is near the view. */
export function imageLoaded(image: HTMLImageElement) {
  sight?.unobserve(image);
  sight?.observe(image);
}

/** The same for all that are in a document or in a shadow root already. */
export function imagesIn(node: ParentNode) {
  if (sight) node.querySelectorAll('img').forEach(imageLoaded);
}

// ---- backgrounds ----

/** Addresses that the browser says it has loaded. */
const loaded = new Set<string>();
/** Tokens that were looked at. */
const known = new Set<string>();
const changed = new Set<string>();
let isLooking = false;
let isBlocked = false;
/** The search for tokens that an element shows, and how many tokens there were at the last one. */
let search: Generator<string | null> | null = null;
let searched = 0;

const withoutFragment = (address: string) => address.replace(/#.*/s, '');

function* templatesOf({ node, inline, attributes }: Root): Generator<string> {
  for (const sheet of [...node.styleSheets, ...node.adoptedStyleSheets]) {
    yield* entryOf(sheet)?.template?.parts ?? [];
  }
  yield* inline.rules.values();
  yield* attributes.rules.values();
}

type Rule = { token: string; selector: string; node: Root['node'] };

/** The rules that have a url() token, or only the ones that have this token. */
function* rulesWith(token = ''): Generator<Rule> {
  const mark = pictureSlot(token).slice(0, token ? undefined : -1);
  for (const root of host!.roots()) {
    for (const text of templatesOf(root)) {
      for (let i = text.indexOf(mark); i >= 0; i = text.indexOf(mark, i + 1)) {
        const open = text.lastIndexOf('{', i);
        const start = Math.max(...['{', '}', '\n'].map((end) => text.lastIndexOf(end, open - 1)));
        const own = token || text.slice(i + mark.length, text.indexOf('\x03', i));
        yield { token: own, selector: text.slice(start + 1, open), node: root.node };
      }
    }
  }
}

const PSEUDO = /::?(?:before|after)\b/gi;

/** Elements that a rule is for, as far as its selector can be asked for. */
function elementsOf({ selector, node }: Rule): Element[] {
  try {
    return [...node.querySelectorAll(selector.replace(PSEUDO, '') || '*')];
  } catch {
    // a nested rule, or one cut in the wrong place: nobody is found
    return [];
  }
}

function isShown(rule: Rule): boolean {
  const address = urlArgument(rule.token) ?? '';
  const parts = [null, ...(rule.selector.match(PSEUDO) ?? [])];
  const isShownBy = (element: Element) =>
    element.checkVisibility() &&
    parts.some((part) => getComputedStyle(element, part).backgroundImage.includes(address));
  return elementsOf(rule).slice(0, 4).some(isShownBy);
}

/** One step for each rule: a token that an element shows, or null. */
function* tokensInUse(): Generator<string | null> {
  for (const rule of rulesWith()) yield !known.has(rule.token) && isShown(rule) ? rule.token : null;
}

function take(token: string) {
  if (known.has(token)) return;
  known.add(token);
  const address = urlArgument(token);
  // an SVG in the style sheet has got its colours with it
  if (address && /^http|^data:image\/(?!svg)/i.test(address)) {
    addJob(() => remakeBackground(token, address));
  }
}

/** Looks for backgrounds that are in use and were not looked at. */
const lookAtBackgrounds = guard((deadline: IdleDeadline) => {
  isLooking = false;
  if (!host || isBlocked) return;
  if (searched !== tokens.size) {
    searched = tokens.size;
    search = tokensInUse();
  }
  // a page that is never idle gets on as well
  const until = performance.now() + Math.max(4, deadline.timeRemaining() - 1);
  while (search && performance.now() < until) {
    const { value, done } = search.next();
    if (value) take(value);
    if (done) search = null;
  }
  for (const token of tokens) {
    const address = urlArgument(token) ?? '';
    if (!/^http/i.test(address) || loaded.has(withoutFragment(address))) take(token);
  }
  if (search) backgroundsLater();
  tellDone();
});

/** Called when a sheet was walked or a file was loaded. */
export function backgroundsLater() {
  if (!host || isLooking || known.size === tokens.size) return;
  isLooking = true;
  requestIdleCallback(lookAtBackgrounds, { timeout: 1000 });
}

let resources: PerformanceObserver | null = null;
const onResources = guard((list: PerformanceObserverEntryList) => {
  for (const { name } of list.getEntries()) loaded.add(name);
  backgroundsLater();
});

async function remakeBackground(token: string, address: string) {
  const logo = !address.startsWith('data:') && LOGO.test(address);
  const isPhoto = !isDrawing(address, logo);
  if (isPhoto && !isUnderText(token)) return;
  const { url, light } = await remake(address, { logo, ground: true });
  if (url) pictures.set(token, `url(${cssString(url + fragment(address))})`);
  else if (light && (isPhoto || isUnderText(token))) pictures.set(token, shaded(token, light));
  else return;
  redrawLater(token);
}

/** Grey byte of a lightness. */
const greyOf = (lightness: number) => {
  const y = lightness ** 3;
  return 255 * (y <= 0.0031308 ? 12.92 * y : 1.055 * y ** (1 / 2.4) - 0.055);
};
/** The lightest grey that text of any kind can be read on. */
const READABLE = 74;

/** A light picture that is dark enough for light text. It stays one layer, whatever is around it. */
function shaded(token: string, light: number): string {
  const share = Math.max(0, 1 - READABLE / greyOf(light));
  const black = 'linear-gradient(#000,#000)';
  return `-webkit-cross-fade(${token},${black},${share.toFixed(2)})`;
}

/** Is there text on it, and is it larger than an icon? */
function isUnderText(token: string): boolean {
  const isLarge = (element: Element) => {
    const { width, height } = element.getBoundingClientRect();
    return width >= 200 && height >= 80 && !!element.textContent.trim();
  };
  return rulesWith(token).some((rule) => elementsOf(rule).some(isLarge));
}

/** Has every sheet written anew that has one of the changed pictures. */
const redraw = guard(() => {
  const list = [...changed];
  changed.clear();
  const isConcerned = (text: string) => list.some((token) => text.includes(token));
  for (const root of host?.roots() ?? []) {
    const sheets = [...root.node.styleSheets, ...root.node.adoptedStyleSheets];
    let isHit = sheets.filter((sheet) => outdate(sheet, isConcerned)).length > 0;
    for (const rules of [root.inline, root.attributes]) {
      if (![...rules.rules.values()].some(isConcerned)) continue;
      rules.version = -1;
      isHit = true;
    }
    if (isHit) host!.touch(root);
  }
  tellDone();
});

function redrawLater(token: string) {
  if (!changed.size) requestIdleCallback(redraw, { timeout: 500 });
  changed.add(token);
}

// ---- the policy of the page ----

let written = 0;
/**
 * Called when sheets of ours were written. A picture that the browser loads for a style that was
 * asked for from here is not checked against the policy of the page, and it is loaded only once.
 */
export function settle() {
  const now = work.renders + work.edits;
  if (!host || !made.size || written === now) return;
  written = now;
  void getComputedStyle(document.documentElement).color;
  // the browser does not say what it has loaded for this question
  searched = 0;
}

let violations = 0;
/**
 * An element came later, with a rule that had none before: the policy of the page counts. Now the
 * rule has one, so writing it again helps.
 */
const onViolation = guard(({ blockedURI }: SecurityPolicyViolationEvent) => {
  if (!host || blockedURI !== 'blob' || !pictures.size) return;
  // what comes together is written again together
  if (!changed.size) isBlocked = ++violations > MAX_VIOLATIONS;
  for (const [token, image] of pictures) {
    if (!image.startsWith('url(')) continue;
    if (isBlocked) pictures.delete(token);
    redrawLater(token);
  }
});

// ---- on and off ----

/** Starts to look at pictures. */
export function startImages(engine: Host) {
  if (host) return;
  host = engine;
  sight = new IntersectionObserver(onSights, { rootMargin: '50%' });
  for (const { node } of host.roots()) imagesIn(node);
  resources = new PerformanceObserver(onResources);
  resources.observe({ type: 'resource', buffered: true });
  document.addEventListener('securitypolicyviolation', onViolation);
}

/** The caller has every sheet written anew. */
export function stopImages() {
  if (!host) return;
  host = null;
  sight?.disconnect();
  resources?.disconnect();
  sight = resources = null;
  isBlocked = false;
  violations = 0;
  search = null;
  searched = 0;
  document.removeEventListener('securitypolicyviolation', onViolation);
  for (const url of made) URL.revokeObjectURL(url);
  jobs.length = 0;
  count = 0;
  for (const all of [made, answers, files, pictures, known, changed]) all.clear();
}

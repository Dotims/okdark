import { parseColor } from '../core/color/parse.ts';
import { effectOf, isLightened, OWN_FILTER, unlessKept } from '../core/rewrite/filters.ts';
import type { Gate } from '../core/rewrite/gate.ts';
import { cssString, urlArgument } from '../core/rewrite/tokens.ts';
import { short } from '../core/color/roles.ts';
import { pictureSlot, SHADE } from '../core/template/slots.ts';
import { attribute } from './attributes.ts';
import type { Root } from './engine.ts';
import { real } from './form.ts';
import { guard } from './guard.ts';
import type { ImageReply, Own } from './messages.ts';
import { hasLoaded, mayAsk, onOrigin } from './origins.ts';
import { ownSheet } from './own.ts';
import { addRule, dropRule } from './rule-list.ts';
import { currentRender, entryOf, MAX_ADDRESS, pictureName, tokens, work } from './sheets.ts';
import { freshStyle, isAllowed, isSkipped, isVisible } from './style.ts';
import { send } from './texts.ts';
import { isLarge, isWrittenOn } from './written.ts';

// The page's own pictures on a dark ground (docs/RUNTIME.md section 15). The worker says what a
// picture becomes. Here it is found, and shown: every new picture is the value of a custom property
// of the document, which an <img> gets by a rule for its address and a background by its mirror.

/** What the engine does for the pictures. */
type Host = {
  roots(): Iterable<Root>;
  rootOf(node: Node): Root | undefined;
  /** Has a root written again before the next paint. */
  touch(root: Root): void;
  /** Has pictureSheet() adopted. */
  show(): void;
  /** Runs in a test build when all pictures that were found are done. */
  done(): void;
  gate: Gate;
};
let host: Host | null = null;

/**
 * Another picture for a file, '' when the page may not have or not show one: then something can be
 * done to its own. `light`: how light a file is that stays.
 */
type Made = { url: string; width: number; light: number } & Own;
const SAME: Made = { url: '', width: 0, light: 0, turns: false, dims: false };
/** White becomes the ground of the page, and every colour keeps about its hue. */
const TURNED = `invert(${SHADE}) hue-rotate(180deg)`;

const MAX_BYTES = 2 * 1024 * 1024;
/** The largest file that stands in a style sheet of ours as a data: address. */
const MAX_DATA = 64 * 1024;
/** Pictures of one document that are looked at. */
const MAX_COUNT = 500;
const AT_ONCE = 4;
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
export const openJobs = () => jobs.length + running + Number(isLooking || isWaiting);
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

type Answer = { address: string; use: Use; picture: Promise<Made> };
const answers = new Map<string, Answer>();
/** The blob: addresses of this document, and those that are no longer shown. */
const made = new Set<string>();
const gone: string[] = [];

type Kind = 'data:' | 'blob:';
const makeAddress = async (file: Blob, kind: Kind) =>
  kind === 'blob:'
    ? URL.createObjectURL(file)
    : `data:${file.type};base64,${(await file.bytes()).toBase64()}`;

const DOT = 'R0lGODlhAQABAAAAACH5BAEAAAAALAAAAAABAAEAAAIA';
const allowed = new Map<Kind, Promise<boolean>>();
/** Does the policy of the page allow this kind of address? Tried once, with a picture of 1 pixel. */
function allows(kind: Kind): Promise<boolean> {
  let answer = allowed.get(kind);
  if (!answer) {
    const dot = new Blob([Uint8Array.fromBase64(DOT)], { type: 'image/gif' });
    allowed.set(kind, (answer = makeAddress(dot, kind).then(isAllowed)));
  }
  return answer;
}

/** An address under which the page can show a picture of ours, or ''. */
async function addressOf(file: Blob): Promise<string> {
  // more pages allow data: than blob:, and a refusal is an error in the console of the page
  if ((await allows('data:')) && file.size <= MAX_DATA) return makeAddress(file, 'data:');
  if (!(await allows('blob:'))) return '';
  const url = await makeAddress(file, 'blob:');
  made.add(url);
  return url;
}

/** A picture as the browser gets it for the page. Rejected when it does not get it. */
async function decoded(address: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = address;
  await image.decode();
  return image;
}

/** A small bitmap of an SVG, in base64. */
async function draw(svg: string): Promise<string> {
  const image = await decoded(`data:image/svg+xml,${encodeURIComponent(svg)}`);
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
  const about = { url, ...use, params: currentRender().params };
  // a style sheet names files that are not there, and files that a blocker has stopped
  if (url && use.ground) await decoded(url);
  let reply: ImageReply = url
    ? await send<'image.get'>({ t: 'image.get', ...about })
    : { as: 'ask' };
  // what the page can send it may read
  const open = reply.as !== 'source' || reply.open;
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
    reply = await send<'image.make'>({ t: 'image.make', ...about, open, data, ...more });
  }
  if (reply.as === 'same') return { ...SAME, light: reply.light };
  if (reply.as === 'ask' || reply.as === 'source') return SAME;
  const own = { ...SAME, turns: reply.turns, dims: reply.dims };
  if (reply.dims) plates.add(address);
  if (reply.as === 'own') return own;
  const [content, type, width] =
    reply.as === 'svg'
      ? [reply.text, 'image/svg+xml', 0]
      : [Uint8Array.fromBase64(reply.data), 'image/png', reply.width];
  const copy = await addressOf(new Blob([content], { type }));
  if (copy && reply.dims) plates.add(copy);
  return copy ? { ...SAME, url: copy, width } : own;
}

/** What a file becomes. Asked for once per document, and again for other colours. */
function remake(address: string, use: Use): Promise<Made> {
  const key = `${use.logo} ${use.ground} ${address}`;
  let answer = answers.get(key);
  if (!answer) {
    const picture = load(address, use).catch(() => SAME);
    answers.set(key, (answer = { address, use, picture }));
  }
  return answer.picture;
}

// ---- the sheet with the pictures ----

/** Values of the custom properties. */
const shown = new Map<string, string>();
/** Pictures with a light plate: files of the page, and what is shown instead of them. */
const plates = new Set<string>();
/** How often another picture was shown somewhere, or one was turned. */
let changes = 0;
let sheet: CSSStyleSheet | null = null;
let isWaiting = false;

export const pictureSheet = () => sheet;
export const picturesShown = () => changes;

/** A computed value without the pictures of ours. */
function withoutOurs(value: string): string {
  let rest = value;
  for (const image of shown.values()) {
    const url = /url\("[^"]*"\)/.exec(image)?.[0];
    if (url && !image.includes('cross-fade')) rest = rest.replaceAll(url, '');
  }
  return rest;
}

const isLight = (value: string) => [...plates].some((address) => value.includes(address));

/**
 * What a computed background shows: the picture of the page, or one of ours for a drawing with
 * nothing behind it or for a light picture. null: maybe a drawing that is changed in its place.
 */
export function shownIn(image: string): 'page' | 'ink' | 'light' | null {
  if (image.includes('cross-fade')) return 'light';
  if (!/url\("?(?:data|blob):/.test(image)) return 'page';
  const rest = withoutOurs(image);
  if (/url\("?data:image\/svg/i.test(rest)) return null;
  return rest === image ? 'page' : isLight(image) ? 'light' : 'ink';
}

/** The same for a picture that a kept element shows as it is on the page. null: it does already. */
export function changeOf(
  style: CSSStyleDeclaration,
  image?: HTMLImageElement,
): 'ink' | 'light' | null {
  if (!changes) return null;
  const value = image ? style.content : style.backgroundImage;
  if (value.includes('cross-fade') || (!image && !value.includes('url('))) return null;
  const { filter } = style;
  // light, with text on it
  if (image && filter.includes('brightness')) return 'light';
  if (!filter.includes(currentRender()(TURNED)) && withoutOurs(value) === value) return null;
  return isLight(image ? `${value} ${image.currentSrc}` : value) ? 'light' : 'ink';
}

const showNow = guard(() => {
  isWaiting = false;
  if (!host) return;
  changes++;
  const all = [...shown].map(([name, image]) => `${name}:${image}`);
  sheet ??= ownSheet('');
  sheet.replaceSync(currentRender()(`:root{${all.join(';')}}`));
  gone.splice(0).forEach((url) => URL.revokeObjectURL(url));
  host.show();
  tellDone();
});

/** Pictures that are ready at about the same time are shown together. */
function show(name: string, image: string) {
  shown.set(name, image);
  if (!isWaiting) requestIdleCallback(showNow, { timeout: 500 });
  isWaiting = true;
}

/** The colours that the pictures were made for. */
let colours = '';
const currentColours = () => Object.values(currentRender().params).join();
let renewal: ReturnType<typeof setTimeout> | undefined;

/** The page has other colours: each picture is made again, and is shown until the next is there. */
const renew = guard(() => {
  if (!host || colours === currentColours()) return;
  colours = currentColours();
  if (shown.size) showNow();
  for (const answer of answers.values()) {
    jobs.push(async () => {
      const before = await answer.picture;
      if (!before.url) return;
      answer.picture = load(answer.address, answer.use).catch(() => before);
      const { url } = await answer.picture;
      if (!url || url === before.url) return;
      for (const [name, image] of shown) {
        if (image.includes(before.url)) show(name, image.replace(before.url, url));
      }
      if (made.delete(before.url)) gone.push(before.url);
    });
  }
  runJobs();
});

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
  if (count >= MAX_COUNT) return;
  const root = host?.rootOf(image);
  const file = image.currentSrc;
  const words = `${file.startsWith('data:') ? '' : file} ${image.alt} ${image.className} ${image.id}`;
  const logo = LOGO.test(words);
  const ground = isLarge(image) && isWrittenOn(image);
  if (!root || !(ground || isDrawing(file, logo))) return;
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
    const { url, width, turns, dims, light } = await remake(file, { logo, ground });
    if (files.get(selector) !== file || root.images !== list) return;
    let text = '';
    if (turns) text = `filter:${unlessKept(TURNED)}`;
    else if (ground && (dims || light)) {
      text = `filter:${unlessKept(`brightness(calc(1 - ${blackOn(dims, light)}))`)}`;
    }
    if (url) {
      const density = width && image.naturalWidth ? width / image.naturalWidth : 1;
      const picture = `image-set(url(${cssString(url + fragment(file))}) ${density}x)`;
      const name = shown.entries().find(([, image]) => image === picture)?.[0] ?? pictureName();
      if (!shown.has(name)) show(name, picture);
      text = `content:${unlessKept(`var(${name})`)}`;
    }
    if (!text) return;
    addRule(list, selector, host!.gate.wrap('', selector, text));
    changes++;
    host!.touch(root);
  });
}

let sight: IntersectionObserver | null = null;
const onSights = guard((entries: IntersectionObserverEntry[]) => {
  freshStyle();
  for (const { isIntersecting, target, boundingClientRect: box } of entries) {
    if (!isIntersecting || Math.min(box.width, box.height) < 8) continue;
    sight?.unobserve(target);
    const image = target as HTMLImageElement;
    // one that is not there yet reports when it is, and one that was stopped is not asked for
    if (!image.complete || !image.naturalWidth) continue;
    hasLoaded(image.currentSrc);
    onSight(image);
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

/** Addresses that the browser says it has asked for. */
const requested = new Set<string>();
/** Tokens that were looked at. */
const known = new Set<string>();
/** Tokens in use that may not be asked for: nothing was loaded from their origin so far. */
const held = new Set<string>();
/** Tokens whose own picture is turned where an element shows nothing else. */
const turned = new Set<string>();
let isLooking = false;
/** The search for tokens that an element shows, and what there was to search when it began. */
let search: Generator<string | null> | null = null;
let searched = '';
/** After a search the page has rest for this many times as long as it took. */
const REST = 20;
let spent = 0;
let restUntil = 0;
let rest: ReturnType<typeof setTimeout> | undefined;
/** Tokens at the last search: new ones do not wait. */
let searchedTokens = 0;
/** Is there a rule with a turned picture that is for no element so far? */
let isShort = false;
/** How often elements came while that was so. */
let arrivals = 0;

/** Changes when the search has to begin again. */
function matter(): string {
  const all: number[] = [tokens.size, turned.size, arrivals];
  if (turned.size) all.push(work.walks, work.edits, ...Array.from(host!.roots(), (r) => r.sheets));
  return all.join();
}

const withoutFragment = (address: string) => address.replace(/#.*/s, '');

function* templatesOf({ node, inline, attributes }: Root): Generator<string> {
  const sheets = [...node.styleSheets, ...node.adoptedStyleSheets];
  for (const entry of new Set(sheets.map(entryOf))) yield* entry?.template?.parts ?? [];
  for (const { rules } of [inline.parts, inline.whole, attributes]) yield* rules.values();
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

const showsPicture = (element: Element, part: string | null, address: string) =>
  getComputedStyle(element, part).backgroundImage.includes(address);

function isShown(rule: Rule): boolean {
  const address = urlArgument(rule.token) ?? '';
  const parts = [null, ...(rule.selector.match(PSEUDO) ?? [])];
  const isShownBy = (element: Element) =>
    isVisible(element) && parts.some((part) => showsPicture(element, part, address));
  return elementsOf(rule).slice(0, 4).some(isShownBy);
}

const CONTENT = 'img,svg,picture,video,canvas,iframe,input,select,textarea';
const TYPED = 'input:not([type=checkbox],[type=radio],[type=image]),select,textarea';
const isClear = (color: string) => parseColor(color)?.[3] === 0;

/** Does an element, or its ::before, show this picture and nothing else? */
function isBare(element: Element, part: string | null, address: string): boolean {
  const style = getComputedStyle(element, part);
  const isAlone = style.backgroundImage.replace(address, '') === 'url("")';
  if (!isAlone || !isClear(style.backgroundColor) || style.filter.includes('url(')) return false;
  if (part) return style.content === '""' && !showsPicture(element, null, address);
  if (real(element).matches(TYPED)) return false;
  const isTextHidden =
    Math.abs(parseFloat(style.textIndent)) > 99 ||
    parseFloat(style.fontSize) < 2 ||
    isClear(style.color);
  if (isTextHidden) return !real(element).querySelector(CONTENT);
  // text for screen readers is in a box of 1 pixel
  const isTiny = (inside: Element) => {
    const { width, height } = real(inside).getBoundingClientRect();
    return Math.min(width, height) <= 1;
  };
  return [...real(element).childNodes].every((node) =>
    node instanceof Element ? isTiny(node) : !(node instanceof Text && node.data.trim()),
  );
}

/**
 * The filters that the elements of a rule have without ours. null: there are no elements. false:
 * they show more than its picture.
 */
function filtersOf(rule: Rule): Set<string> | false | null {
  const elements = elementsOf(rule)
    .slice(0, 50)
    .filter((one) => !isSkipped(one));
  if (!elements.length) return null;
  const parts = new Set(rule.selector.match(PSEUDO));
  const [part = null] = parts;
  const address = urlArgument(rule.token) ?? '';
  if (parts.size > 1 || !elements.every((one) => isBare(one, part, address))) return false;
  const ours = currentRender()(TURNED);
  const filters = elements.map((one) => getComputedStyle(one, part).filter);
  return new Set(filters.map((filter) => filter.replace(ours, '').trim() || 'none'));
}

const GROUND = 'ground ';

/** Turns the picture of a rule. False when that is not needed. */
function turn({ selector }: Rule, root: Root, filters: Set<string>): boolean {
  const { rules } = root.images;
  if (rules.has(GROUND + selector)) return true;
  if ([...filters].every(isLightened)) return false;
  const [first] = filters;
  const own = filters.size > 1 || first === 'none' ? '' : `${first} `;
  // where a stronger rule of the page turns it, that one gets its filter back
  const text = `${OWN_FILTER}:;filter:${own}${unlessKept(TURNED)}`;
  addRule(root.images, GROUND + selector, host!.gate.wrap('', selector, text));
  changes++;
  host!.touch(root);
  return true;
}

/**
 * One step for each rule: a token that an element shows, or null. On the way it turns own pictures,
 * and at the end it takes the filters back that belong to no rule any more.
 */
function* tokensInUse(): Generator<string | null> {
  const right = new Map<Root, Set<string>>();
  for (const root of host!.roots()) right.set(root, new Set());
  isShort = false;
  for (const rule of rulesWith()) {
    const { token, selector, node } = rule;
    const filters = turned.has(token) && filtersOf(rule);
    isShort ||= filters === null;
    const root = filters && host!.rootOf(node);
    if (root && turn(rule, root, filters)) right.get(root)?.add(GROUND + selector);
    const isOpen = tokens.has(token) && !known.has(token) && !held.has(token);
    yield isOpen && isShown(rule) ? token : null;
  }
  for (const [root, keys] of right) {
    for (const key of root.images.rules.keys()) {
      if (!key.startsWith(GROUND) || keys.has(key)) continue;
      dropRule(root.images, key);
      host!.touch(root);
    }
  }
}

function take(token: string) {
  if (known.has(token)) return;
  const address = urlArgument(token) ?? '';
  if (/^http/i.test(address) && !mayAsk(address)) {
    held.add(token);
    return;
  }
  held.delete(token);
  known.add(token);
  addJob(() => remakeBackground(token, address));
}

/** Looks for backgrounds that are in use and were not looked at. */
const lookAtBackgrounds = guard((deadline: IdleDeadline) => {
  isLooking = false;
  if (!host) return;
  const start = performance.now();
  // one that is on its way gets to its end, however fast the page changes
  if (!search && searched !== matter()) {
    searched = matter();
    searchedTokens = tokens.size;
    spent = 0;
    search = tokensInUse();
  }
  if (search) freshStyle();
  // a page that is never idle gets on as well
  const until = performance.now() + Math.max(4, deadline.timeRemaining() - 1);
  while (search && performance.now() < until) {
    const { value, done } = search.next();
    if (value) take(value);
    if (done) search = null;
  }
  const now = performance.now();
  spent += now - start;
  if (!search) restUntil = now + REST * spent;
  for (const token of tokens.keys()) {
    const address = urlArgument(token) ?? '';
    if (!/^http/i.test(address) || requested.has(withoutFragment(address))) take(token);
  }
  if (search || searched !== matter()) backgroundsLater();
  tellDone();
});

/** Called when a sheet was walked or a file was loaded. */
export function backgroundsLater() {
  if (!host || isLooking) return;
  if (!search && known.size === tokens.size && searched === matter()) return;
  const wait = search || tokens.size !== searchedTokens ? 0 : restUntil - performance.now();
  if (wait > 0) {
    clearTimeout(rest);
    rest = setTimeout(backgroundsLater, wait);
    return;
  }
  isLooking = true;
  requestIdleCallback(lookAtBackgrounds, { timeout: 1000 });
}

/** There are new elements in the page. */
export function elementsCame() {
  if (!isShort) return;
  arrivals++;
  backgroundsLater();
}

let resources: PerformanceObserver | null = null;
const onResources = guard((list: PerformanceObserverEntryList) => {
  for (const { name } of list.getEntries()) requested.add(withoutFragment(name));
  backgroundsLater();
});

async function remakeBackground(token: string, address: string) {
  const logo = !address.startsWith('data:') && LOGO.test(address);
  const isPhoto = !isDrawing(address, logo);
  if (isPhoto && !isUnderText(token)) return;
  const { url, light, turns, dims } = await remake(address, { logo, ground: true });
  const name = tokens.get(token);
  if (!name || !host) return;
  if (url) show(name, `url(${cssString(url + fragment(address))})`);
  else if (turns && (!dims || isBareEverywhere(token))) {
    turned.add(token);
    backgroundsLater();
  } else if (dims || (light && (isPhoto || isUnderText(token)))) {
    show(name, dimmed(token, blackOn(dims, light)));
  }
}

function isBareEverywhere(token: string): boolean {
  freshStyle();
  return !rulesWith(token).some((rule) => filtersOf(rule) === false);
}

/** Grey byte of a lightness. */
const greyOf = (lightness: number) => {
  const y = lightness ** 3;
  return 255 * (y <= 0.0031308 ? 12.92 * y : 1.055 * y ** (1 / 2.4) - 0.055);
};
/** The lightest grey that text of any kind can be read on. */
const READABLE = 74;
/** The share of black that a light picture gets. `dims`: it is as light as a page. */
const blackOn = (dims: boolean, light: number) =>
  dims ? SHADE : short(Math.max(0, 1 - READABLE / greyOf(light)));

/** The page's own picture with a share of black. It stays one layer, whatever is around it. */
const dimmed = (token: string, share: string | number) =>
  `-webkit-cross-fade(${token},linear-gradient(#000,#000),${share})`;

/** Is there text on it, and is it larger than an icon? */
function isUnderText(token: string): boolean {
  freshStyle();
  const isUnder = (element: Element) =>
    isLarge(element) && (!!real(element).textContent.trim() || isWrittenOn(element));
  return rulesWith(token).some((rule) => elementsOf(rule).some(isUnder));
}

// ---- on and off ----

/** Starts to look at pictures. Called again when the settings have changed. */
export function startImages(engine: Host) {
  if (host) {
    // a darkness that is dragged comes to rest first
    clearTimeout(renewal);
    renewal = setTimeout(renew, 300);
    return;
  }
  host = engine;
  colours = currentColours();
  sight = new IntersectionObserver(onSights, { rootMargin: '50%' });
  for (const { node } of host.roots()) imagesIn(node);
  resources = new PerformanceObserver(onResources);
  resources.observe({ type: 'resource', buffered: true });
  onOrigin(() => held.forEach(take));
}

/** The caller has every sheet written anew. */
export function stopImages() {
  if (!host) return;
  host = null;
  sight?.disconnect();
  resources?.disconnect();
  sight = resources = sheet = null;
  search = null;
  searched = '';
  searchedTokens = restUntil = 0;
  clearTimeout(rest);
  clearTimeout(renewal);
  for (const url of [...made, ...gone.splice(0)]) URL.revokeObjectURL(url);
  jobs.length = 0;
  count = 0;
  changes = 0;
  for (const all of [made, answers, files, shown, plates, known, held, turned]) all.clear();
}

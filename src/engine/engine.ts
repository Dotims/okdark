import type { Params } from '../core/color/roles.ts';
import type { BlockContext } from '../core/rewrite/declarations.ts';
import { makeGate } from '../core/rewrite/gate.ts';
import { newStats } from '../core/rewrite/types.ts';
import { ATTRIBUTES, BASE, PRESENTED, presentedRules } from './attributes.ts';
import { awaited } from './cache.ts';
import {
  coverAgain,
  CURTAIN,
  hold,
  isOverdue,
  isPainted,
  needsCurtain,
  release,
  startCountdown,
} from './curtain.ts';
import { drawingOf, drawingRule, DRAWINGS, TELLING, weightOf } from './drawings.ts';
import { real } from './form.ts';
import { errors, fail, guard, onGiveUp } from './guard.ts';
import {
  backgroundsLater,
  elementsCame,
  imageLoaded,
  imagesIn,
  pictureSheet,
  startImages,
  stopImages,
} from './images.ts';
import {
  addInlineRule,
  clearInlineRules,
  type InlineRules,
  newInlineRules,
  read,
} from './inline.ts';
import { isQuiet, keepLater, letMoveToo, startKeeping, stopKeeping } from './keep.ts';
import { carryAgain, letGoOfAll, letGoOfLost } from './moving.ts';
import { hasLoaded, onPolicy, tryLoading } from './origins.ts';
import { isOurs, ownSheet } from './own.ts';
import {
  addRule,
  clearRules,
  newRuleList,
  raiseLimit,
  type RuleList,
  setLayer,
  sheetOf,
} from './rule-list.ts';
import {
  currentJudge,
  currentMemo,
  currentRender,
  edited,
  entryOf,
  firstLayer,
  forget,
  forgetPartial,
  hiddenIn,
  inUse,
  isImporting,
  isKept,
  isMovingAll,
  isOutdated,
  isTwice,
  mirrorOf,
  setParams,
  slotted,
  startSheets,
  startSlice,
  stopSheets,
  switchOn,
} from './sheets.ts';
import { adoptStill } from './style.ts';
import { textOf } from './texts.ts';

// Smart mode in one document: finds every root, keeps the mirrors in its adoptedStyleSheets and
// follows the changes of the page (docs/RUNTIME.md sections 5 to 7).

export type Root = {
  node: Document | ShadowRoot;
  inline: InlineRules;
  attributes: RuleList;
  images: RuleList;
  /** Parts that keep the colours of the page. */
  kept: RuleList;
  /** Number of style sheets at the last look: a removed one changes only this. */
  sheets: number;
};

/** waiting: the settings are not known yet. */
export type State = 'waiting' | 'smart' | 'off';

let state: State = 'waiting';
/** One more sheet for the document: the one of invert mode, or of a site that is dark by itself. */
let extra: CSSStyleSheet | null = null;
let base: CSSStyleSheet;
let curtain: CSSStyleSheet | null = null;
export let context: BlockContext | null = null;

const roots = new WeakMap<Node, Root>();
const shadows = new Set<WeakRef<Root>>();
let main: Root;

/** Roots to be compared with the page again. */
const dirty = new Set<Root>();
/** Sheets that script has changed, and whether a rule inside an at-rule may be concerned. */
const edits = new Map<CSSStyleSheet, boolean>();
/** The same for every constructed sheet: such a sheet has no node to report on. */
let constructed: { groups: boolean } | null = null;
let isQueued = false;

export const marks: Record<string, number> = {};
const mark = (name: string) => {
  if (__PROBE__) marks[name] ??= performance.now();
};

/** A component in another document may not have the sheets of this one. It can come back. */
const isAway = ({ node }: Root) => node !== document && node.ownerDocument !== document;

export function* allRoots(): Generator<Root> {
  yield main;
  for (const ref of shadows) {
    const root = ref.deref();
    if (!root) shadows.delete(ref);
    else if (!isAway(root)) yield root;
  }
}

// ---- what is adopted ----

/** The page is shown in its own colours, and gets ours now. A transition would start in light ones. */
let isTurning = false;

function reconcile(root: Root) {
  if (isAway(root)) return;
  const { node } = root;
  const now = Array.from(node.adoptedStyleSheets);
  const page = now.filter((sheet) => !isOurs(sheet));
  const next: (CSSStyleSheet | null)[] = [...page];
  let movesAll = false;
  root.sheets = node.styleSheets.length;
  if (state === 'smart') {
    // titles count only in a document
    const sheets = [...(node === document ? inUse(node.styleSheets) : node.styleSheets), ...page];
    let all = sheets.map(mirrorOf);
    if (sheets.some(isOutdated)) all = sheets.map(mirrorOf);
    // copies share a mirror: only its last place counts
    const mirrors = [...new Set(all.reverse())].reverse();
    const layer = firstLayer(sheets);
    movesAll = sheets.some(isMovingAll);
    root.inline.isCostly = root === main && isTwice(sheets);
    setLayer(root.attributes, context!.gate.fits('@layer ', layer) ? layer : '');
    if (root === main || sheets.some((sheet) => entryOf(sheet)?.hasSwitch)) next.push(base);
    next.push(sheetOf(root.attributes), ...mirrors);
    const { parts, whole } = root.inline;
    next.push(...[parts, whole, root.images, root.kept].map(sheetOf));
  }
  if (root === main) {
    next.push(pictureSheet(), extra);
    if (needsCurtain(state)) next.push((curtain ??= ownSheet(CURTAIN)));
  }
  const list = next.filter((sheet) => sheet !== null);
  // a sheet that will go by itself is no reason for a change
  const had = state === 'smart' ? now.filter((sheet) => !isQuiet(sheet)) : now;
  if (list.length !== had.length || list.some((sheet, i) => sheet !== had[i])) {
    const isMore = list.some((sheet) => !now.includes(sheet));
    if ((movesAll || isTurning) && isMore) adoptStill(node, list);
    else node.adoptedStyleSheets = list;
  }
}

/** Handles everything that was reported, before the next paint. */
const flush = guard(() => {
  isQueued = false;
  startSlice();
  if (constructed) {
    for (const root of allRoots()) {
      for (const sheet of root.node.adoptedStyleSheets) {
        if (!isOurs(sheet)) edits.set(sheet, constructed.groups);
      }
      dirty.add(root);
    }
  }
  constructed = null;
  for (const [sheet, groups] of edits) edited(sheet, groups);
  if (edits.size) letMoveToo();
  edits.clear();
  const list = [...dirty];
  dirty.clear();
  for (const root of list) reconcile(root);
  if (state === 'smart') carryAgain(read);
  backgroundsLater();
  mark('flushed');
  afterFlush();
  keepLater();
});

let afterFlush = () => {};
export const onFlush = (listener: () => void) => (afterFlush = listener);

/** Looks at a root again in a microtask, which is before the next paint. */
function touch(root: Root) {
  dirty.add(root);
  if (isQueued) return;
  isQueued = true;
  queueMicrotask(() => isQueued && flush());
}

/** Looks at every root again. */
export function touchAll() {
  for (const root of allRoots()) touch(root);
}

// ---- what the page says ----

const OBSERVED: MutationObserverInit = {
  childList: true,
  subtree: true,
  attributes: true,
  attributeFilter: ['style', 'media', 'disabled', 'href', 'rel', ...ATTRIBUTES],
};
const observer = new MutationObserver(guard(onMutations));

const isStyle = (node: Node | null): node is HTMLStyleElement | SVGStyleElement =>
  node instanceof HTMLStyleElement || node instanceof SVGStyleElement;

const rootOf = (node: Node) => roots.get(real(node).getRootNode());

function onMutations(records: MutationRecord[]) {
  const added = new Set<Element>();
  const targets = new Set<Root>();
  for (const { type, target, addedNodes, attributeName } of records) {
    const root = rootOf(target);
    if (!root) continue;
    if (type === 'attributes') {
      onAttribute(target as Element, attributeName!, root);
      continue;
    }
    targets.add(root);
    // new text in a <style>: it has a new sheet
    const style = type === 'characterData' ? target.parentNode : target;
    if (isStyle(style)) {
      watch(style);
      touch(root);
    }
    // document.open() has removed the listeners
    if (target === document) listen(document);
    for (const node of addedNodes) if (node instanceof Element) added.add(node);
  }
  // the subtree of an added parent is scanned with it
  const tops = [...added].filter((one) => !added.has(real(one).parentNode as Element));
  for (const element of tops) {
    const root = rootOf(element);
    if (root) scan(element, root);
  }
  addDrawings();
  if (targets.size) letGoOfLost();
  if (tops.length) {
    elementsCame();
    keepLater(tops);
  }
  for (const root of targets) if (root.node.styleSheets.length !== root.sheets) touch(root);
  if (isQueued) flush();
}

function onAttribute(element: Element, name: string, root: Root) {
  if (element instanceof HTMLLinkElement) {
    if (name === 'disabled' && !element.disabled) switchOn(element);
    watch(element);
    touch(root);
  } else if (isStyle(element) && name !== 'style') touch(root);
  if (name === 'style' || ATTRIBUTES.includes(name)) addPaint(element, root);
}

function grew(list: RuleList, root: Root) {
  if (!list.fresh.length) return;
  if (list.sheet) {
    sheetOf(list);
    letMoveToo();
  } else touch(root);
  if (list.rules.size > list.limit) trim(root);
}

let isTrimming = false;
/** Script that animates a colour leaves a rule behind for every value it had. */
function trim(root: Root) {
  if (isTrimming) return;
  isTrimming = true;
  const look = guard(() => {
    isTrimming = false;
    if (state !== 'smart') return;
    const lists = [root.inline.whole, root.attributes];
    clearInlineRules(root.inline);
    clearRules(root.attributes);
    for (const element of real(root.node).querySelectorAll(PAINTED)) addPaint(element, root);
    addDrawings();
    lists.forEach(raiseLimit);
    touch(root);
  });
  requestIdleCallback(look, { timeout: 2000 });
}

function addInline(element: Element, root: Root) {
  const list = addInlineRule(element, root.inline, context!);
  if (list) grew(list, root);
}

function addPresented(element: Element, root: Root) {
  const { rules } = root.attributes;
  presentedRules(element, rules, (key, rule) => addRule(root.attributes, key, rule), context!);
  grew(root.attributes, root);
}

/** What was met in each drawing so far. */
const weights = new WeakMap<Element, number>();
/** Drawings that have to be looked at as a whole. */
const drawings = new Map<Element, Root>();

/** Rules for the colours that an element names itself. */
function addPaint(one: Element, root: Root) {
  const element = real(one);
  addInline(element, root);
  addPresented(element, root);
  const weight = element instanceof SVGElement ? weightOf(element) : 0;
  const drawing = weight && drawingOf(element);
  if (!drawing) return;
  const sum = (weights.get(drawing) ?? 0) + weight;
  weights.set(drawing, sum);
  if (sum > 1) drawings.set(drawing, root);
}

function addDrawings() {
  for (const [drawing, { attributes: list }] of drawings) {
    const add = (key: string, rule: string) => {
      if (!list.rules.has(key)) addRule(list, key, rule);
    };
    for (const rule of DRAWINGS) add(rule, rule);
    drawingRule(drawing, add, context!.gate);
  }
  for (const root of new Set(drawings.values())) grew(root.attributes, root);
  drawings.clear();
}

const customElements = document.createExpression('descendant-or-self::*[contains(name(),"-")]');
function* customsIn(node: Element | Document | ShadowRoot): Generator<Node> {
  // XPath takes no shadow root
  for (const from of node instanceof ShadowRoot ? node.children : [node]) {
    if (!from.firstElementChild) {
      if (from instanceof Element && from.localName.includes('-')) yield from;
      continue;
    }
    const found = customElements.evaluate(from, XPathResult.UNORDERED_NODE_SNAPSHOT_TYPE);
    for (let i = 0; i < found.snapshotLength; i++) yield found.snapshotItem(i)!;
  }
}

/** What has colours of its own, or says something about the colours of a drawing. */
const PAINTED = `[style],${TELLING},${PRESENTED}`;
const INTERESTING = `link,style,${PAINTED}`;

/** Looks through new nodes: for sheets, inline styles, attributes and hosts of shadow roots. */
function scan(node: Element | Document | ShadowRoot, root: Root) {
  const look = (element: Element) => {
    if (isStyle(element)) observer.observe(element, { characterData: true, subtree: true });
    if (element instanceof HTMLLinkElement || isStyle(element)) watch(element);
    addPaint(element, root);
  };
  const plain = real(node);
  if (plain instanceof Element && plain.matches(INTERESTING)) look(node as Element);
  if (plain.firstElementChild) plain.querySelectorAll(INTERESTING).forEach(look);
  for (const host of customsIn(node)) addHost(host, false);
}

/** Takes in the shadow root of an element. `closed`: it may have one that only the extension sees. */
function addHost(host: Node, closed: boolean): Root | null {
  if (!(host instanceof HTMLElement)) return null;
  const shadow = real(host).shadowRoot ?? (closed && chrome.dom.openOrClosedShadowRoot(host));
  return shadow ? addRoot(shadow as ShadowRoot) : null;
}

const newLists = () => ({
  inline: newInlineRules(),
  attributes: newRuleList(),
  images: newRuleList(),
  kept: newRuleList(),
});

function addRoot(node: Document | ShadowRoot): Root {
  const known = roots.get(node);
  if (known) {
    // back from another document, where it has lost its sheets
    if (state === 'smart' && !node.adoptedStyleSheets.some(isOurs)) touch(known);
    return known;
  }
  const root: Root = { node, ...newLists(), sheets: 0 };
  roots.set(node, root);
  if (node !== document) shadows.add(new WeakRef(root));
  listen(node);
  if (state === 'smart') follow(root);
  imagesIn(node);
  if (isSweeping) suspect(node);
  return root;
}

/** The hook was not there from the start: it has not seen the roots that script attached before. */
const isLate = document.readyState !== 'loading';
// what can have a shadow root without being a custom element
const HOSTS =
  'article,aside,blockquote,body,div,footer,h1,h2,h3,h4,h5,h6,header,main,nav,p,section,span';
/** Elements that may have a root nobody reports: the parser attaches it, or the hook came late. */
const suspects: Node[] = [];
let isSweeping = false;

function suspect(node: Document | ShadowRoot) {
  for (const host of node.querySelectorAll(HOSTS)) suspects.push(host);
  for (const host of customsIn(node)) suspects.push(host);
}

/** Once per document, while the browser has nothing else to do. */
const sweep = guard((deadline: IdleDeadline) => {
  if (state !== 'smart') return;
  isSweeping = true;
  while (suspects.length && deadline.timeRemaining() > 1) {
    const host = suspects.pop() as Element;
    // asking for a closed root is slow, and on a plain element only script attaches one
    addHost(host, isLate || host.localName.includes('-'));
  }
  isSweeping = false;
  if (suspects.length) requestIdleCallback(sweep);
});

function sweepLater() {
  if (state !== 'smart') return;
  suspect(document);
  requestIdleCallback(sweep);
}

/** Starts to mirror a root. Its sheets come also when something in it cannot be read. */
const follow = guard((root: Root) => {
  observer.observe(root.node, OBSERVED);
  touch(root);
  scan(root.node, root);
  addDrawings();
});

// ---- sheets that are loading ----

type Owner = HTMLLinkElement | HTMLStyleElement | SVGStyleElement;
/** Owners of sheets that are not complete, with the sheet that each had at the last look. */
const loading = new Map<Owner, CSSStyleSheet | null>();
const PATIENCE = 10_000;
let patientUntil = 0;
let isLooping = false;

const isSheetLink = (owner: Owner): owner is HTMLLinkElement =>
  owner instanceof HTMLLinkElement &&
  owner.relList.contains('stylesheet') &&
  !!owner.href &&
  !owner.disabled;

/** Does the page use the style sheet of this link, now or when it has arrived? */
export const isInUse = (link: HTMLLinkElement) =>
  isSheetLink(link) && matchMedia(link.media || 'all').matches;

const isLoading = (owner: Owner) =>
  owner.isConnected && (owner.sheet ? isImporting(owner.sheet) : isSheetLink(owner));

function watch(owner: Owner) {
  if (loading.has(owner) || !isLoading(owner)) return;
  loading.set(owner, owner.sheet);
  patientUntil = performance.now() + PATIENCE;
  if (!isLooping) requestAnimationFrame(lookAtLoading);
  isLooping = true;
  if (!owner.sheet) fetchForeign(owner as HTMLLinkElement);
}

/**
 * The rules of a sheet of another origin are not readable: its text is fetched in parallel, unless
 * there is a mirror from an earlier visit.
 */
function fetchForeign(link: HTMLLinkElement) {
  // what is no address stays as it is in `href`
  const url = URL.parse(link.href);
  if (!url || !/^http/.test(url.protocol)) return;
  if (url.origin === self.origin || link.crossOrigin !== null) return;
  // one for other media gets its text too: many pages switch it on when it is there
  if (isInUse(link)) hold(link);
  const wait = async () => {
    await awaited();
    if (!isKept(url.href)) await textOf(url.href).ready;
    release(link);
    touch(main);
  };
  wait().catch(fail);
}

/** The sheet of an owner is there, or what it imports. */
function arrived(owner: Owner) {
  if (owner.sheet) forgetPartial(owner.sheet);
  const root = rootOf(owner);
  if (root) touch(root);
}

/** Runs on every frame while a sheet is loading: it can be there before the load event. */
const lookAtLoading = guard(() => {
  for (const [owner, sheet] of loading) {
    const isSame = owner.sheet === sheet;
    if (isLoading(owner)) loading.set(owner, owner.sheet);
    else loading.delete(owner);
    if (!isSame || !loading.has(owner)) arrived(owner);
  }
  if (isQueued) flush();
  isLooping = state === 'smart' && loading.size > 0 && performance.now() < patientUntil;
  if (isLooping) requestAnimationFrame(lookAtLoading);
});

/** The browser says that an element has got its file, or that something of it was not loaded. */
function heard(element: EventTarget | null, isLoaded: boolean) {
  if (element instanceof HTMLImageElement || element instanceof HTMLScriptElement) {
    if (isLoaded) hasLoaded(element instanceof HTMLImageElement ? element.currentSrc : element.src);
    return;
  }
  const isLink = element instanceof HTMLLinkElement;
  if (!isLink && !isStyle(element as Node)) return;
  const owner = element as Owner;
  if (isLink && isLoaded) hasLoaded(element.href);
  const urls = owner.sheet ? hiddenIn(owner.sheet) : isLink ? [element.href] : [];
  const isGone = (isThere: boolean) => {
    if (isThere) return;
    if (owner.sheet) forget(owner.sheet);
    arrived(owner);
  };
  for (const url of urls) {
    if (isLoaded) hasLoaded(url);
    // one of them failed: the event does not say which
    else if (url) tryLoading(url).then(isGone).catch(fail);
  }
}

let frameLoaded: (frame: HTMLIFrameElement) => void = () => {};
export const onFrame = (listener: typeof frameLoaded) => (frameLoaded = listener);

const onLoad = guard(({ target, type, isTrusted }: Event) => {
  const isLoaded = type === 'load';
  if (isTrusted) heard(target, isLoaded);
  if (isTrusted && target instanceof HTMLIFrameElement) frameLoaded(target);
  if (target instanceof HTMLImageElement && isLoaded) imageLoaded(target);
  if (state !== 'smart' || !(target instanceof HTMLLinkElement || isStyle(target as Node))) return;
  loading.delete(target as Owner);
  arrived(target as Owner);
});

// ---- hints of the hook script ----

const onHint = guard((event: Event) => {
  event.stopPropagation();
  // an event from inside a closed root that is not known yet shows only the host
  const target = event.composedPath()[0] as Node;
  const groups = event.type === 'okdark:group';
  if (target === document) {
    constructed = { groups: groups || !!constructed?.groups };
    touch(main);
    return;
  }
  const { sheet } = real(target) as HTMLStyleElement;
  if (sheet) edits.set(sheet, groups || !!edits.get(sheet));
  const root = sheet ? rootOf(target) : addHost(target, true);
  if (root) touch(root);
});

/** Listens on a root. Safe to call again. */
function listen(node: Document | ShadowRoot) {
  for (const type of ['okdark:sheet', 'okdark:group', 'okdark:root']) {
    node.addEventListener(type, onHint);
  }
  node.addEventListener('load', onLoad, true);
  node.addEventListener('error', onLoad, true);
  // it bubbles, out of every shadow root
  if (node === document) node.addEventListener('securitypolicyviolation', onPolicy);
}

// ---- states ----

/** Covers the document until the settings are known. */
export function start(covered: boolean) {
  main = addRoot(document);
  if (covered) reconcile(main);
}

onGiveUp(() => rest(null));

export function smart(params: Params, images: boolean) {
  if (errors.gaveUp) return;
  withImages = images;
  if (state === 'smart') {
    if (!images) forgetImages();
    setParams(params, images);
    context = { ...context!, render: currentRender() };
    touchAll();
    if (document.readyState !== 'loading') imagesLater();
    return;
  }
  isTurning = state === 'off' || isPainted();
  if (isTurning) coverAgain();
  state = 'smart';
  extra = null;
  startSheets(params, images, touchAll);
  base ??= ownSheet(BASE);
  context = {
    gate: makeGate(currentJudge()),
    render: currentRender(),
    supports: (property, value) => CSS.supports(property, value),
    stats: newStats(),
    memo: currentMemo(),
    // a <base> can come later
    absolutize: (token) => slotted(document.baseURI)(token),
  };
  for (const root of [...allRoots()]) follow(root);
  startKeeping({ roots: allRoots, adopt: reconcile, done: afterFlush, gate: context.gate });
  flush();
  isTurning = false;
  startCountdown(() => {
    dirty.add(main);
    flush();
    // it goes with a flush, so when that has failed nothing would take it away
    if (isOverdue()) fail(new Error('the cover stays'), true);
  });
  if (document.readyState !== 'loading') afterParsing();
  else document.addEventListener('DOMContentLoaded', guard(afterParsing), { once: true });
}

function afterParsing() {
  sweepLater();
  imagesLater();
}

let withImages = false;
function imagesLater() {
  const begin = guard(() => {
    if (state !== 'smart') return;
    if (withImages) {
      const show = () => touch(main);
      startImages({ roots: allRoots, rootOf, touch, show, done: afterFlush, gate: context!.gate });
      backgroundsLater();
    }
    mark('images');
    afterFlush();
  });
  requestIdleCallback(begin, { timeout: 1000 });
}

function forgetImages() {
  stopImages();
  for (const root of allRoots()) root.images = newRuleList();
}

/** Takes everything back. `sheet` stays for the document: of invert mode, or of a dark site. */
export function rest(sheet: CSSStyleSheet | null) {
  state = 'off';
  extra = sheet;
  observer.disconnect();
  letGoOfAll();
  stopSheets();
  stopImages();
  stopKeeping();
  loading.clear();
  for (const root of allRoots()) {
    Object.assign(root, newLists());
    dirty.add(root);
  }
  flush();
}

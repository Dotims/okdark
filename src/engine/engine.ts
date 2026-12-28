import type { Params } from '../core/color/roles.ts';
import type { BlockContext } from '../core/rewrite/declarations.ts';
import { makeGate } from '../core/rewrite/gate.ts';
import { absolutizer } from '../core/rewrite/tokens.ts';
import { newStats } from '../core/rewrite/types.ts';
import {
  ATTRIBUTES,
  BASE,
  inlineRule,
  isTrackedStyle,
  PRESENTED,
  presentedKey,
  presentedRules,
} from './attributes.ts';
import { CURTAIN, hold, needsCurtain, release, startCountdown } from './curtain.ts';
import { real } from './form.ts';
import { errors, fail, guard, onGiveUp } from './guard.ts';
import { isOurs, ownSheet } from './own.ts';
import { addRule, keepOnly, newRuleList, type RuleList, sheetOf } from './rule-list.ts';
import {
  currentJudge,
  currentMemo,
  currentRender,
  edited,
  forget,
  hasImports,
  mirrorOf,
  setParams,
  startSheets,
  startSlice,
  stopSheets,
} from './sheets.ts';
import { textOf } from './texts.ts';

// Smart mode in one document: finds every root, keeps the mirrors in its adoptedStyleSheets and
// follows the changes of the page (docs/RUNTIME.md sections 5 to 7).

export type Root = {
  node: Document | ShadowRoot;
  inline: RuleList;
  attributes: RuleList;
  /** Number of style sheets at the last look: a removed one changes only this. */
  sheets: number;
};

/** waiting: the settings are not known yet. */
type State = 'waiting' | 'smart' | 'off';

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

export function* allRoots(): Generator<Root> {
  yield main;
  for (const ref of shadows) {
    const root = ref.deref();
    if (root) yield root;
    else shadows.delete(ref);
  }
}

// ---- what is adopted ----

function reconcile(root: Root) {
  const { node } = root;
  const now = Array.from(node.adoptedStyleSheets);
  const page = now.filter((sheet) => !isOurs(sheet));
  const next: (CSSStyleSheet | null)[] = [...page];
  root.sheets = node.styleSheets.length;
  if (state === 'smart') {
    if (root === main) next.push(base);
    next.push(sheetOf(root.attributes));
    for (const sheet of node.styleSheets) next.push(mirrorOf(sheet));
    for (const sheet of page) next.push(mirrorOf(sheet));
    next.push(sheetOf(root.inline));
  }
  if (root === main) {
    next.push(extra);
    if (state !== 'off' && needsCurtain(state === 'waiting')) {
      next.push((curtain ??= ownSheet(CURTAIN)));
    }
  }
  const list = next.filter((sheet) => sheet !== null);
  if (list.length !== now.length || list.some((sheet, i) => sheet !== now[i])) {
    node.adoptedStyleSheets = list;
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
  edits.clear();
  const list = [...dirty];
  dirty.clear();
  for (const root of list) reconcile(root);
  mark('flushed');
  afterFlush();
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
    if (type === 'characterData' || isStyle(target)) touch(root);
    // document.open() has removed the listeners
    if (target === document) listen(document);
    for (const node of addedNodes) if (node instanceof Element) added.add(node);
  }
  for (const element of added) {
    // the subtree of an added parent is scanned with it
    if (added.has(real(element).parentNode as Element)) continue;
    const root = rootOf(element);
    if (root) scan(element, root);
  }
  for (const root of targets) if (root.node.styleSheets.length !== root.sheets) touch(root);
  if (isQueued) flush();
}

function onAttribute(element: Element, name: string, root: Root) {
  if (element instanceof HTMLLinkElement) {
    watch(element);
    touch(root);
  } else if (isStyle(element) && name !== 'style') touch(root);
  if (name === 'style') addInline(real(element), root);
  else if (ATTRIBUTES.includes(name)) addPresented(real(element), root);
}

function grew(list: RuleList, root: Root) {
  if (!list.fresh.length) return;
  if (list.sheet) sheetOf(list);
  else touch(root);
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
    const texts = new Set<string>();
    const values = new Set<string>();
    for (const element of real(root.node).querySelectorAll(`[style],${PRESENTED}`)) {
      texts.add(element.getAttribute('style')!);
      for (const name of ATTRIBUTES) values.add(presentedKey(name, element.getAttribute(name)));
    }
    keepOnly(root.inline, texts);
    keepOnly(root.attributes, values);
    touch(root);
  });
  requestIdleCallback(look, { timeout: 2000 });
}

function addInline(element: Element, root: Root) {
  const { style } = element as HTMLElement;
  const text = element.getAttribute('style');
  if (!text || !style || root.inline.rules.has(text) || !isTrackedStyle(text)) return;
  addRule(root.inline, text, inlineRule(text, style, context!));
  grew(root.inline, root);
}

function addPresented(element: Element, root: Root) {
  const { rules } = root.attributes;
  presentedRules(element, rules, (key, rule) => addRule(root.attributes, key, rule), context!);
  grew(root.attributes, root);
}

const customElements = document.createExpression('descendant-or-self::*[contains(name(),"-")]');
function* customsIn(node: Element | Document | ShadowRoot): Generator<Node> {
  // XPath takes no shadow root
  for (const from of node instanceof ShadowRoot ? node.children : [node]) {
    const found = customElements.evaluate(from, XPathResult.UNORDERED_NODE_SNAPSHOT_TYPE);
    for (let i = 0; i < found.snapshotLength; i++) yield found.snapshotItem(i)!;
  }
}

const INTERESTING = `link,style,[style],${PRESENTED}`;

/** Looks through new nodes: for sheets, inline styles, attributes and hosts of shadow roots. */
function scan(node: Element | Document | ShadowRoot, root: Root) {
  const look = (element: Element) => {
    if (element instanceof HTMLLinkElement) watch(element);
    else if (isStyle(element)) observer.observe(element, { characterData: true, subtree: true });
    const plain = real(element);
    addInline(plain, root);
    addPresented(plain, root);
  };
  const plain = real(node);
  if (plain instanceof Element && plain.matches(INTERESTING)) look(node as Element);
  if (plain.firstElementChild) plain.querySelectorAll(INTERESTING).forEach(look);
  for (const host of customsIn(node)) addHost(host, false);
}

/** Takes in the shadow root of an element. `closed`: it may have one that only the extension sees. */
function addHost(host: Node, closed: boolean): Root | null {
  if (!(host instanceof HTMLElement)) return null;
  const shadow = host.shadowRoot ?? (closed && chrome.dom.openOrClosedShadowRoot(host));
  return shadow ? addRoot(shadow as ShadowRoot) : null;
}

function addRoot(node: Document | ShadowRoot): Root {
  const known = roots.get(node);
  if (known) return known;
  const root: Root = { node, inline: newRuleList(), attributes: newRuleList(), sheets: 0 };
  roots.set(node, root);
  if (node !== document) shadows.add(new WeakRef(root));
  listen(node);
  if (state === 'smart') follow(root);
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

/** Starts to mirror a root. */
function follow(root: Root) {
  observer.observe(root.node, OBSERVED);
  scan(root.node, root);
  touch(root);
}

// ---- links ----

/** Style sheet links that are still loading. */
const loading = new Set<HTMLLinkElement>();
const PATIENCE = 10_000;
let patientUntil = 0;
let isLooping = false;

const isSheetLink = (link: HTMLLinkElement) =>
  link.relList.contains('stylesheet') && !!link.href && !link.disabled;

function watch(link: HTMLLinkElement) {
  if (link.sheet || loading.has(link) || !isSheetLink(link)) return;
  loading.add(link);
  patientUntil = performance.now() + PATIENCE;
  if (!isLooping) requestAnimationFrame(lookAtLinks);
  isLooping = true;
  const url = new URL(link.href);
  // its rules are not readable: the text is fetched in parallel with the browser's own load
  if (/^http/.test(url.protocol) && url.origin !== self.origin && link.crossOrigin === null) {
    const text = textOf(link.href);
    if (text.done || !matchMedia(link.media || 'all').matches) return;
    hold(link);
    const go = () => {
      release(link);
      touch(main);
    };
    text.ready.then(go).catch(fail);
  }
}

/** Runs on every frame while a link is loading: its sheet can be there before its load event. */
const lookAtLinks = guard(() => {
  for (const link of loading) {
    if (link.isConnected && !link.sheet && isSheetLink(link)) continue;
    loading.delete(link);
    const root = rootOf(link);
    if (root) touch(root);
  }
  if (isQueued) flush();
  isLooping = state === 'smart' && loading.size > 0 && performance.now() < patientUntil;
  if (isLooping) requestAnimationFrame(lookAtLinks);
});

const onLoad = guard(({ target }: Event) => {
  if (state !== 'smart' || !(target instanceof HTMLLinkElement || isStyle(target as Node))) return;
  const owner = target as HTMLLinkElement;
  loading.delete(owner);
  if (owner.sheet && hasImports(owner.sheet)) forget(owner.sheet);
  const root = rootOf(owner);
  if (root) touch(root);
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
  const { sheet } = target as HTMLStyleElement;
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
}

// ---- states ----

/** Covers the document until the settings are known. */
export function start(covered: boolean) {
  main = addRoot(document);
  if (covered) reconcile(main);
}

onGiveUp(() => rest(null));

export function smart(params: Params) {
  if (errors.gaveUp) return;
  if (state === 'smart') {
    setParams(params);
    context = { ...context!, render: currentRender() };
    touchAll();
    return;
  }
  state = 'smart';
  extra = null;
  startSheets(params, touchAll, fail);
  base ??= ownSheet(BASE);
  context = {
    gate: makeGate(currentJudge()),
    render: currentRender(),
    supports: (property, value) => CSS.supports(property, value),
    stats: newStats(),
    memo: currentMemo(),
    absolutize: absolutizer(document.baseURI),
  };
  for (const root of [...allRoots()]) follow(root);
  flush();
  startCountdown(() => touch(main));
  if (document.readyState !== 'loading') sweepLater();
  else document.addEventListener('DOMContentLoaded', guard(sweepLater), { once: true });
}

/** Takes everything back. `sheet` stays for the document: of invert mode, or of a dark site. */
export function rest(sheet: CSSStyleSheet | null) {
  state = 'off';
  extra = sheet;
  observer.disconnect();
  stopSheets();
  loading.clear();
  for (const root of allRoots()) {
    root.inline = newRuleList();
    root.attributes = newRuleList();
    dirty.add(root);
  }
  flush();
}

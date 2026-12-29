import type { Params } from '../core/color/roles.ts';
import { hashOf } from '../core/hash.ts';
import { BLEND, learn, newMemo } from '../core/rewrite/declarations.ts';
import { FILTER_HELPERS } from '../core/rewrite/filters.ts';
import { absolutizer } from '../core/rewrite/tokens.ts';
import type { Absolutize } from '../core/rewrite/value.ts';
import { makeRender, PICTURE_MARK, pictureSlot, type Render } from '../core/template/slots.ts';
import { askCache, awaited, type Id, keepForLater, type Known, recall } from './cache.ts';
import { hold, release } from './curtain.ts';
import { fail, guard, spent } from './guard.ts';
import { makeJudge } from './judge.ts';
import { type Live, startLive } from './live.ts';
import { isStopped, mayAsk, tryLoading } from './origins.ts';
import { ownSheet } from './own.ts';
import { patch } from './patch.ts';
import { isPrintOnly } from './surface-index.ts';
import { parseText, type SheetText, textOf } from './texts.ts';
import {
  type Content,
  listOf,
  mirrorText,
  startWalk,
  type Template,
  type Walk,
  type WalkOptions,
} from './walker.ts';

// From a style sheet of the page to its mirror (docs/RUNTIME.md section 6).

export type Entry = {
  state: 'ok' | 'empty' | 'pending' | 'failed';
  mirror: CSSStyleSheet | null;
  template: Template | null;
  /** Set for a sheet that script can edit: updates walk only what changed. */
  live: Live | null;
  /** What the mirror was written for. */
  media: string;
  version: number;
  /** Several sheets with the same rules use this entry. */
  shared: boolean;
  /** Null for a sheet that is like no other: script has changed it, or it has imports. */
  id: Id | null;
  /** Under which others with the same rules find it, or ''. */
  key: string;
  /** What an earlier visit has written for it does not fit. */
  isNew: boolean;
  /** The entry of another sheet with the same rules, walked when more was known. */
  newer: Entry | null;
  /** It was walked a second time, for copies that have waited. */
  isAgain: boolean;
  /** The state of the memo at which a walk would still write the same. */
  raises: number;
  /** It has a switch in it that the base sheet sets on pictures. */
  hasSwitch: boolean;
  /** Imported sheets that could not be read. */
  missing: number;
  /** An imported sheet was not there yet: the walk has to be done again when it is. */
  isPartial: boolean;
};

const SLICE = 40;
const MAX_IMPORT_DEPTH = 5;
/** A longer text is not compared rule by rule. */
const MAX_PATCH = 200_000;

let entries = new WeakMap<CSSStyleSheet, Entry>();
/** Entries that others can share, as long as a sheet has them. */
let byKey = new Map<string, WeakRef<Entry>>();
/** Sheets that page script has changed: their text does not tell what is in them. */
const touched = new WeakSet<CSSStyleSheet>();

let version = 0;
let until = 0;
let hasHalves = false;
/** Has the page colours of its own for a dark theme, in light-dark()? */
export const hasOwnHalves = () => hasHalves;
let render: Render;
let changed: () => void;
let options: WalkOptions;
export const work = { walks: 0, rules: 0, renders: 0, mirrors: 0, edits: 0, recalls: 0 };

/**
 * The url() tokens that were written so far and could be another picture on a dark page, each with
 * the custom property that this picture is put in.
 */
export const tokens = new Map<string, string>();
export const MAX_ADDRESS = 32 * 1024;
// an SVG in the style sheet has got its colours with it
const PICTURE = /^url\(["']?(?:https?:|data:image\/(?!svg))/i;
let names = 0;
/** A custom property for one more picture. */
export const pictureName = () => `--dm--p${names++}`;

/** In characters: a page can make a new picture every second. */
const MAX_TOKENS = 4_000_000;
let tokensLength = 0;

function noteToken(token: string) {
  if (tokens.has(token) || token.length >= MAX_ADDRESS || !PICTURE.test(token)) return;
  if (tokensLength > MAX_TOKENS) return;
  tokensLength += token.length;
  tokens.set(token, pictureName());
}

/** Absolute addresses, each in a slot of its own: another picture can take its place. */
export function slotted(base: string): Absolutize {
  const absolute = absolutizer(base);
  return (token) => {
    const full = absolute(token);
    noteToken(full);
    return pictureSlot(full);
  };
}

/** Parameters for everything that is written from now on. `images`: are pictures looked at? */
export function setParams(params: Params, images: boolean) {
  version++;
  render = makeRender(params, { names: images ? tokens : undefined, keeps: true });
  options = { ...options, render };
}

/** `onChange` runs when a sheet that was pending is ready. */
export function startSheets(params: Params, images: boolean, onChange: () => void) {
  changed = onChange;
  options = {
    judge: makeJudge(),
    render,
    memo: newMemo(),
    absolutizer: slotted,
    open: openImport,
  };
  setParams(params, images);
  // a frame asks when it has a sheet that is worth it
  if (window === top) askCache();
}

export function stopSheets() {
  version++;
  entries = new WeakMap();
  byKey = new Map();
  hasHalves = false;
  tokens.clear();
  tokensLength = 0;
  if (options) options.memo = newMemo();
}

export const currentRender = () => render;
export const currentVersion = () => version;
export const currentJudge = () => options.judge;
export const currentMemo = () => options.memo;
export const entryOf = (sheet: CSSStyleSheet) => entries.get(sheet);

/** The time that walks may take before the browser gets a turn. */
export const startSlice = () => (until = performance.now() + SLICE);

const fromText = (entry: SheetText): Content => ({
  rules: parseText(entry).cssRules,
  base: entry.url,
  source: () => entry.text,
});

function sourceOf({ ownerNode: owner, href }: CSSStyleSheet): string | null {
  if (owner && !(owner instanceof HTMLLinkElement)) return owner.textContent;
  if (!href) return null;
  // a linked sheet: the walk has lost something, and only now its text is asked for
  if (owner && !sources.has(href)) sources.set(href, textOf(href));
  return sources.get(href)?.text ?? null;
}

/** Texts of readable sheets, fetched because a shorthand was lost (R25). */
const sources = new Map<string, SheetText>();

/** Rules of a sheet of the page. A text that has not arrived, or null when there is none. */
function contentOf(sheet: CSSStyleSheet): Content | SheetText | null {
  try {
    const base = sheet.href ?? document.baseURI;
    return { rules: sheet.cssRules, base, source: () => sourceOf(sheet) };
  } catch {
    if (!sheet.href) return null;
    // the browser has no rules of it either
    if (isStopped(sheet.href)) return { rules: [], base: sheet.href };
    findOutLater(sheet.href);
    return fetched(sheet.href);
  }
}

const SILENCE = 200;
const silent = new Set<string>();
/** The event that says whether a sheet was loaded can be over: it does not come a second time. */
function findOutLater(url: string) {
  if (silent.has(url) || mayAsk(url)) return;
  silent.add(url);
  const look = guard(() => {
    if (!mayAsk(url) && !isStopped(url)) tryLoading(url).catch(fail);
  });
  setTimeout(look, document.readyState === 'complete' ? 0 : SILENCE);
}

function fetched(url: string, isNested = false): Content | SheetText | null {
  const text = textOf(url, isNested);
  if (!text.done) return text;
  return text.text === null ? null : fromText(text);
}

/** Does the page load what this rule imports? In a text of ours nobody does, but it has a sheet. */
const isLoadedByPage = ({ parentStyleSheet: parent }: CSSImportRule) =>
  !!(parent?.ownerNode || parent?.ownerRule);

function importContent(rule: CSSImportRule, base: string): Content | SheetText | null {
  if (isLoadedByPage(rule)) {
    // without a sheet it is still on its way, or it has failed there too
    return rule.styleSheet ? contentOf(rule.styleSheet) : { rules: [], base };
  }
  try {
    return fetched(new URL(rule.href, base).href, true);
  } catch {
    return null;
  }
}

const isText = (content: Content | SheetText | null): content is SheetText =>
  !!content && 'ready' in content;

function openImport(rule: CSSImportRule, base: string): Content | null {
  const content = importContent(rule, base);
  return isText(content) ? null : content;
}

/** The imports of a sheet. Only @layer statements can stand between them. */
function* importsOf(rules: Iterable<CSSRule>): Generator<CSSImportRule> {
  for (const rule of rules) {
    if (rule instanceof CSSImportRule) yield rule;
    else if (!(rule instanceof CSSLayerStatementRule)) return;
  }
}

/** Texts of imported sheets that have to arrive before the walk. `chain`: see Env. */
function missingImports(content: Content, entry: Entry, chain: string[] = []): Promise<void>[] {
  const waiting: Promise<void>[] = [];
  const path = [...chain, content.base];
  for (const rule of importsOf(content.rules)) {
    if (path.length > MAX_IMPORT_DEPTH || isPrintOnly(rule.media.mediaText)) continue;
    const next = importContent(rule, content.base);
    if (isText(next)) waiting.push(next.ready);
    else if (!next) entry.missing++;
    else if (!path.includes(next.base)) waiting.push(...missingImports(next, entry, path));
    if (isAwaited(rule)) entry.isPartial = true;
  }
  return waiting;
}

const canBeEdited = (sheet: CSSStyleSheet) =>
  touched.has(sheet) || !(sheet.ownerNode instanceof HTMLLinkElement);

// ---- what earlier visits have written ----

/** In characters of the template: a rule can have thousands of variables. */
const MIN_LENGTH = 1500;
/** Is it known only by its address? */
const isHidden = ({ key }: Id) => key.startsWith('h:');
const hiddenId = (url: string): Id => ({ key: `h:${url}`, print: '' });
/** Is there a mirror from an earlier visit for this link, whose rules the page may not read? */
export const isKept = (url: string) => !!recall(hiddenId(url));

/** What an earlier visit has written for a sheet. A promise: it can be had after that. */
function earlier(entry: Entry, sheet: CSSStyleSheet): Known | Promise<unknown> | null {
  const { id, isNew } = entry;
  if (!id || isNew) return null;
  if (isHidden(id)) {
    if (isStopped(sheet.href!)) return null;
    // it can arrive before the text. If the browser says then that it has no such file, it goes
    if (awaited()) return awaited();
  }
  const known = recall(id);
  if (!known || known instanceof Promise || isUpToDate(known.template)) return known;
  entry.isNew = true;
  return null;
}

function take(entry: Entry, sheet: CSSStyleSheet, known: Known) {
  const { template, names } = known;
  work.recalls++;
  entry.live = null;
  entry.missing = 0;
  entry.isPartial = false;
  for (const [name, , level] of names) learn(options.memo, name, level);
  for (const part of template.parts[0]!.split(PICTURE_MARK).slice(1)) {
    noteToken(part.slice(0, part.indexOf('\x03')));
  }
  entry.template = template;
  draw(entry);
  note(entry, sheet, known);
  if (!isHidden(entry.id!)) return;
  // only its text says whether it is still the same, and nothing waits for that
  const compare = async () => {
    findOutLater(sheet.href!);
    const text = textOf(sheet.href!);
    await text.ready;
    const isSame = text.text === null || hashOf(text.text) === known.whole;
    if (!isSame && entry.template === template) renew(entry, sheet);
  };
  scheduler.postTask(compare, { priority: 'background' }).catch(fail);
}

/** Walks a sheet that is not what was kept of it. */
const renew = guard((entry: Entry, sheet: CSSStyleSheet) => {
  if (entries.get(sheet) !== entry) return;
  entry.isNew = true;
  startSlice();
  fill(entry, sheet);
  changed();
});

/** Notes a template: for the next visit, or to be compared with its sheet when it was recalled. */
function note(entry: Entry, sheet: CSSStyleSheet, recalled?: Known) {
  const { id, template } = entry;
  if (!id || !template || template.stats.errors) return;
  // what the browser could not load is not kept as a sheet without rules
  if (isHidden(id) && isStopped(sheet.href!)) return;
  // a walk is as quick, but for the text of a hidden or a lossy one the page has to wait
  const length = template.parts.reduce((sum, part) => sum + part.length, 0);
  if (length < MIN_LENGTH && !isHidden(id) && !sources.has(sheet.href ?? '')) return;
  const text = isHidden(id) && !recalled ? textOf(sheet.href!).text : '';
  if (text === null) return;
  const { names } = options.memo;
  const isLink = sheet.ownerNode instanceof HTMLLinkElement;
  const known = recalled ?? {
    template,
    names: [...template.levels].map(([name, level]) => [name, level, names.get(name) ?? 0]),
    whole: text && hashOf(text),
  };
  keepForLater(sheet, {
    id,
    known,
    isRecalled: !!recalled,
    rules: isHidden(id) ? null : sheet.cssRules,
    // of a text in the page nobody knows whether script has changed a rule before it was seen here
    mayDiffer:
      !isLink || filesOf(sheet.href!).some((file) => file.transferSize > file.encodedBodySize),
    isCurrent: () =>
      entries.get(sheet) === entry && entry.template === template && !touched.has(sheet),
    redo: () => renew(entry, sheet),
  });
}

/** Fills the entry of a sheet, now or when its texts are there. */
function fill(entry: Entry, sheet: CSSStyleSheet) {
  const early = earlier(entry, sheet);
  if (early && !(early instanceof Promise)) {
    take(entry, sheet, early);
    return;
  }
  const content = contentOf(sheet);
  if (!content) {
    entry.state = 'failed';
    return;
  }
  entry.missing = 0;
  entry.isPartial = false;
  const waiting = isText(content) ? [content.ready] : missingImports(content, entry);
  if (waiting.length || isText(content)) {
    const texts = Promise.all(waiting);
    later(entry, early ? Promise.race([early, texts]) : texts, () => fill(entry, sheet));
    return;
  }
  if (early) {
    later(entry, early, () => fill(entry, sheet));
    return;
  }
  // it is known only now
  if (importsOf(content.rules).some(() => true)) entry.id = null;
  const hadText = !!sheet.href && !!sources.get(sheet.href)?.done;
  const walk = canBeEdited(sheet) ? startLive(content, options) : startWalk(content, options);
  entry.live = 'update' in walk ? (walk as Live) : null;
  work.walks++;
  goOn(entry, sheet, walk, hadText);
}

/** Walks to the end, in slices when it takes long, and writes the mirror. */
function goOn(entry: Entry, sheet: CSSStyleSheet, walk: Walk, hadText: boolean) {
  /** Its text, when the walk has asked for it. */
  const asked = () => (hadText ? undefined : sources.get(sheet.href ?? ''));
  const finish = (template: Template) => {
    work.rules += template.stats.rules;
    const text = template.stats.lost ? asked() : undefined;
    // it has come while the other rules were walked
    if (text?.text && !entry.live) {
      again(entry, sheet, walk, template);
      return;
    }
    // a sheet that nobody edits needs only its whole text
    if (!entry.live) template.parts = [template.parts.join('')];
    entry.template = template;
    draw(entry);
    if (text) {
      if (!text.done || text.text) recover(entry, sheet, walk, text);
      return;
    }
    // copies have waited for it: a walk of their own would know more
    if (entry.shared && !entry.isAgain && !isComplete(entry)) {
      entry.isAgain = true;
      fill(entry, sheet);
    } else note(entry, sheet);
  };
  const start = __PROBE__ ? performance.now() : 0;
  const template = walk.run(until);
  if (__PROBE__) spent.walk += performance.now() - start;
  if (template) finish(template);
  else {
    let done: Template | null = null;
    const slices = async () => {
      while (!done) {
        // what we wait for comes as a task: yield() would go on before it
        const isWaiting = awaited() || asked()?.done === false;
        await (isWaiting ? new Promise((go) => setTimeout(go)) : scheduler.yield());
        if (!awaited() && earlier(entry, sheet)) return;
        const start = performance.now();
        done = walk.run(start + SLICE);
        if (__PROBE__) spent.ms += performance.now() - start;
        if (__PROBE__) spent.walk += performance.now() - start;
      }
    };
    later(entry, slices(), () => (done ? finish(done) : fill(entry, sheet)));
  }
}

/** Goes on with an entry when something has arrived, unless it is no longer in use. */
function later(entry: Entry, ready: Promise<unknown>, next: () => void) {
  const started = entries;
  entry.state = 'pending';
  hold(entry);
  const go = guard(() => {
    release(entry);
    if (started !== entries) return;
    startSlice();
    next();
    changed();
  });
  ready.then(go).catch(fail);
}

/** The text of a sheet is there: what it has lost is walked a second time (R25). */
function again(entry: Entry, sheet: CSSStyleSheet, walk: Walk, { stats }: Template) {
  // finish() counts all of them once more
  work.rules += walk.recover() - stats.rules;
  goOn(entry, sheet, walk, true);
}

/** Waits for the text of a linked sheet that has lost shorthands. */
function recover(entry: Entry, sheet: CSSStyleSheet, walk: Walk, text: SheetText) {
  // until then what was lost has the colour of the page
  hold(text);
  const [started, template] = [entries, entry.template!];
  const go = guard(() => {
    release(text);
    if (started !== entries) return;
    startSlice();
    const isSame = entries.get(sheet) === entry && entry.template === template && !entry.live;
    if (text.text && isSame && !earlier(entry, sheet)) again(entry, sheet, walk, template);
    else if (text.text) fill(entry, sheet);
    changed();
  });
  text.ready.then(go).catch(fail);
}

/** Length of the text of a mirror, for the test report. */
export const mirrorChars = ({ template, media }: Entry) =>
  template ? render(mirrorText(template, media, options.judge)).length : 0;

const SWITCHES = [BLEND, ...FILTER_HELPERS];
const hasSwitchIn = (css: string) => SWITCHES.some((name) => css.includes(name));

/** Writes the whole mirror. */
function draw(entry: Entry) {
  const start = __PROBE__ ? performance.now() : 0;
  const { template, media } = entry;
  const css = render(mirrorText(template!, media, options.judge));
  work.renders++;
  work.mirrors++;
  entry.version = version;
  // without a mirror although there is something to write: the gate has refused the media list
  entry.state = css ? 'ok' : template!.parts.some(Boolean) ? 'failed' : 'empty';
  entry.hasSwitch = hasSwitchIn(css);
  // the outer one is ours
  hasHalves ||= css.includes('light-dark(light-dark(');
  if (!css) entry.mirror = null;
  else if (!entry.mirror) entry.mirror = ownSheet(css);
  else {
    const isPatched =
      css.includes('@layer') && css.length < MAX_PATCH && patch(entry.mirror, ownSheet(css));
    if (!isPatched) entry.mirror.replaceSync(css);
  }
  if (__PROBE__) spent.draw += performance.now() - start;
}

function newEntry(sheet: CSSStyleSheet, media: string, id: Id | null): Entry {
  const entry: Entry = {
    state: 'pending',
    mirror: null,
    template: null,
    live: null,
    media,
    version,
    shared: false,
    id,
    key: '',
    isNew: false,
    newer: null,
    isAgain: false,
    raises: -1,
    hasSwitch: false,
    missing: 0,
    isPartial: false,
  };
  entries.set(sheet, entry);
  return entry;
}

/** The number of things in a list, and what 3 of them say. */
function printOf<T>({ length }: { length: number }, say: (i: number) => T): string {
  return length ? `${length}{${[0, length >> 1, length - 1].map(say).join('|')}}` : '';
}

/** What tells a list of rules from others, without the whole text of a rule: it can be very long. */
const rulesPrint = (rules: CSSRuleList): string =>
  printOf(rules, (i) => {
    const rule = rules[i]!;
    const inner = (rule as CSSGroupingRule).cssRules?.length
      ? rulesPrint((rule as CSSGroupingRule).cssRules)
      : '';
    if (!(rule instanceof CSSStyleRule)) return inner || rule.cssText;
    const { selectorText, style } = rule;
    const own = printOf(style, (k) => `${style[k]}:${style.getPropertyValue(style[k]!)}`);
    return `${selectorText}{${own}${inner}}`;
  });

/** A url() with an address that depends on the folder of the document. */
const RELATIVE = /url\([\s"']*(?![\s"'/#]|https?:\/\/|data:)/i;

const filesOf = (url: string) => performance.getEntriesByName(url) as PerformanceResourceTiming[];

/** What tells a sheet from others, or null when it is like no other. */
function idOf(sheet: CSSStyleSheet): Id | null {
  const { href, ownerNode: owner } = sheet;
  if (touched.has(sheet)) return null;
  const isLink = owner instanceof HTMLLinkElement;
  try {
    const { cssRules: rules } = sheet;
    if (!rules.length || importsOf(rules).some(() => true)) return null;
    if (isLink) {
      const size = filesOf(href!)[0]?.decodedBodySize ?? 0;
      return { key: href!, print: `${hashOf(rulesPrint(rules))} ${size}` };
    }
    // without a text all its rules were added by script
    const text = owner instanceof HTMLStyleElement && owner.textContent;
    if (!text) return null;
    const base = new URL(RELATIVE.test(text) ? '.' : '/', document.baseURI).href;
    return { key: `s:${hashOf(text)} ${base}`, print: hashOf(rulesPrint(rules)) };
  } catch {
    // its text is fetched by its address
    return isLink ? hiddenId(href!) : null;
  }
}

/** Would a walk write the same now? What is known about the names of variables can have grown. */
function isUpToDate({ levels }: Template): boolean {
  const { names } = options.memo;
  for (const [name, level] of levels) if ((names.get(name) ?? 0) > level) return false;
  return true;
}

function isComplete(entry: Entry): boolean {
  const { raises } = options.memo;
  if (!entry.template || entry.raises === raises) return true;
  if (!isUpToDate(entry.template)) return false;
  entry.raises = raises;
  return true;
}

/** Was a copy of this sheet walked when more was known? */
export const isOutdated = (sheet: CSSStyleSheet) => !!entries.get(sheet)?.newer;

/** The entry of a sheet, of its own or shared. */
function entryFor(sheet: CSSStyleSheet, media: string): Entry {
  let entry = entries.get(sheet);
  // one of several with the same rules has got other media
  if (entry?.shared && entry.media !== media) entry = undefined;
  if (entry) {
    const { newer } = entry;
    if (!newer || newer.state === 'pending') return entry;
    entries.set(sheet, newer);
    return newer;
  }
  const id = idOf(sheet);
  const key = id ? `${media}|${id.key}|${id.print}` : '';
  const known = byKey.get(key)?.deref();
  const twin = known?.media === media ? known : undefined;
  if (twin && isComplete(twin)) {
    twin.shared = true;
    entries.set(sheet, twin);
    return twin;
  }
  entry = newEntry(sheet, media, id);
  if (key) byKey.set((entry.key = key), new WeakRef(entry));
  if (id) askCache();
  if (twin) {
    twin.newer = entry;
    entry.shared = true;
  }
  fill(entry, sheet);
  return entry;
}

/** The mirror of a sheet of the page as it stands now, or null. */
export function mirrorOf(sheet: CSSStyleSheet): CSSStyleSheet | null {
  const media = sheet.media.mediaText;
  if (sheet.disabled || isPrintOnly(media)) return null;
  const entry = entryFor(sheet, media);
  if (entry.template && (entry.media !== media || entry.version !== version)) {
    entry.media = media;
    draw(entry);
  }
  return entry.mirror;
}

const isAlternate = ({ ownerNode }: CSSStyleSheet) =>
  ownerNode instanceof HTMLLinkElement && ownerNode.relList.contains('alternate');

/** Links that script has switched on: their title does not matter any more. */
const switchedOn = new WeakSet<Node>();
export const switchOn = (link: HTMLLinkElement) => switchedOn.add(link);

/** Without the sheets of a document that are off for their title: "disabled" does not tell. */
export function inUse(sheets: StyleSheetList): CSSStyleSheet[] {
  const list = [...sheets];
  const preferred = list.find((sheet) => sheet.title && !isAlternate(sheet))?.title;
  return list.filter(
    (sheet) =>
      (sheet.title ? sheet.title === preferred : !isAlternate(sheet)) ||
      switchedOn.has(sheet.ownerNode!),
  );
}

/**
 * Name of the first cascade layer of a root, or ''. Everything else of the page wins over what is
 * in it, as everything wins over an attribute.
 */
export function firstLayer(sheets: Iterable<CSSStyleSheet>): string {
  for (const sheet of sheets) {
    const layer = entries.get(sheet)?.template?.stats.layer;
    if (layer !== undefined) return layer;
  }
  return '';
}

/**
 * Is a sheet with a cascade layer there twice? Then the browser styles everything again after every
 * change of any sheet (docs/PITFALLS.md P163).
 */
export function isTwice(sheets: Iterable<CSSStyleSheet>): boolean {
  const layered = [...sheets]
    .map((sheet) => entries.get(sheet))
    .filter((entry) => entry?.template?.stats.layer !== undefined);
  return new Set(layered).size < layered.length;
}

/** May one of these sheets have made the canvas dark? */
export const hasDarkCanvas = (sheets: Iterable<CSSStyleSheet>) =>
  [...sheets].some((sheet) => {
    const entry = entries.get(sheet);
    if (!entry?.template) return entry && entry.state !== 'empty';
    return entry.template.stats.darkFor?.some((one) => document.documentElement.matches(one));
  });

/** Does a sheet turn every change of a colour into a transition now? */
export const isMovingAll = (sheet: CSSStyleSheet) =>
  !!entries
    .get(sheet)
    ?.template?.stats.movesAll?.some((media) => matchMedia(media || 'all').matches);

/** Forgets what is known about a sheet: it is read again when its root is reconciled. */
export function forget(sheet: CSSStyleSheet) {
  const key = entries.get(sheet)?.key;
  if (key) byKey.delete(key);
  entries.delete(sheet);
}

/** From now on an entry belongs to one sheet, and is not what its key says. */
function setApart(entry: Entry) {
  if (byKey.get(entry.key)?.deref() === entry) byKey.delete(entry.key);
  entry.key = '';
  entry.id = null;
  entry.newer = null;
}

/** A sheet was changed by script. `groups`: maybe inside another rule. */
export function edited(sheet: CSSStyleSheet, groups: boolean) {
  touched.add(sheet);
  const entry = entries.get(sheet);
  if (!entry) return;
  const { live, mirror } = entry;
  if (!live || !entry.template || entry.shared) {
    entries.delete(sheet);
    return;
  }
  setApart(entry);
  work.edits++;
  live.update(listOf(sheet.cssRules), groups);
  entry.isPartial ||= isImporting(sheet);
  // a mirror with media is one block, with nothing but namespaces before it
  const last = mirror?.cssRules[mirror.cssRules.length - 1];
  const list = entry.media ? (last instanceof CSSMediaRule ? last : null) : mirror;
  const write = (part: string) => {
    const css = render(part);
    entry.hasSwitch ||= hasSwitchIn(css);
    return css;
  };
  if (!list || entry.version !== version || !live.replay(list, write)) draw(entry);
}

/** Is what this rule imports still on its way? */
function isAwaited(rule: CSSImportRule): boolean {
  if (isPrintOnly(rule.media.mediaText)) return false;
  return rule.styleSheet ? isImporting(rule.styleSheet) : isLoadedByPage(rule);
}

/** Does a sheet wait for one that it imports? */
export function isImporting(sheet: CSSStyleSheet): boolean {
  try {
    return importsOf(sheet.cssRules).some(isAwaited);
  } catch {
    // not readable: its imports are fetched with its text
    return false;
  }
}

/** What a sheet imports has arrived. */
export function forgetPartial(sheet: CSSStyleSheet) {
  if (entries.get(sheet)?.isPartial) forget(sheet);
}

/** Addresses of the sheets below this one whose rules are hidden, or its own address. */
export function* hiddenIn(sheet: CSSStyleSheet): Generator<string> {
  try {
    for (const { styleSheet } of importsOf(sheet.cssRules)) {
      if (styleSheet) yield* hiddenIn(styleSheet);
    }
  } catch {
    if (sheet.href) yield sheet.href;
  }
}

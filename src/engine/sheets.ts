import type { Params } from '../core/color/roles.ts';
import { newMemo } from '../core/rewrite/declarations.ts';
import { makeRender, type Render } from '../core/template/slots.ts';
import { hold, release } from './curtain.ts';
import { makeJudge } from './judge.ts';
import { type Live, startLive } from './live.ts';
import { ownSheet } from './own.ts';
import { isPrintOnly } from './surface-index.ts';
import { parseText, type SheetText, textOf } from './texts.ts';
import { type Content, mirrorText, startWalk, type Template, type WalkOptions } from './walker.ts';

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
  /** Several <style> elements with the same text use this entry. */
  shared: boolean;
  /** Imported sheets that could not be read. */
  missing: number;
};

const SLICE = 40;
const MAX_IMPORT_DEPTH = 5;

let entries = new WeakMap<CSSStyleSheet, Entry>();
let byText = new Map<string, Entry>();
/** Sheets that page script has changed: their text does not tell what is in them. */
const touched = new WeakSet<CSSStyleSheet>();

let version = 0;
let until = 0;
let render: Render;
let changed: () => void;
let failed: (error: unknown) => void;
let options: WalkOptions;
export const work = { walks: 0, rules: 0, renders: 0, edits: 0 };

/** Parameters for everything that is written from now on. */
export function setParams(params: Params) {
  version++;
  render = makeRender(params);
  options = { ...options, render };
}

/** `onChange` runs when a sheet that was pending is ready, `onFail` when work on one has failed. */
export function startSheets(
  params: Params,
  onChange: () => void,
  onFail: (error: unknown) => void,
) {
  changed = onChange;
  failed = onFail;
  options = { judge: makeJudge(), render, memo: newMemo(), open: openImport };
  setParams(params);
}

export function stopSheets() {
  version++;
  entries = new WeakMap();
  byText = new Map();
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

function sourceOf(sheet: CSSStyleSheet): string | null {
  const owner = sheet.ownerNode;
  if (owner && !(owner instanceof HTMLLinkElement)) return owner.textContent;
  // a linked sheet: its text is fetched only after a walk has lost something
  const text = sheet.href ? sources.get(sheet.href) : undefined;
  return text?.text ?? null;
}

/** Texts of readable sheets, fetched because a shorthand was lost (R25). */
const sources = new Map<string, SheetText>();

/** Rules of a sheet of the page. A text that has not arrived, or null when there is none. */
function contentOf(sheet: CSSStyleSheet): Content | SheetText | null {
  try {
    const base = sheet.href ?? document.baseURI;
    return { rules: sheet.cssRules, base, source: () => sourceOf(sheet) };
  } catch {
    return sheet.href ? fetched(sheet.href) : null;
  }
}

function fetched(url: string): Content | SheetText | null {
  const text = textOf(url);
  if (!text.done) return text;
  return text.text === null ? null : fromText(text);
}

function importContent(rule: CSSImportRule, base: string): Content | SheetText | null {
  const { styleSheet, parentStyleSheet } = rule;
  if (styleSheet) return contentOf(styleSheet);
  // the page has not loaded it: the load event of its owner follows, or it has failed there too
  if (parentStyleSheet?.ownerNode || parentStyleSheet?.ownerRule) return { rules: [], base };
  try {
    return fetched(new URL(rule.href, base).href);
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

/** Texts of imported sheets that have to arrive before the walk. `chain`: see Env. */
function missingImports(content: Content, entry: Entry, chain: string[] = []): Promise<void>[] {
  const waiting: Promise<void>[] = [];
  const path = [...chain, content.base];
  for (const rule of content.rules) {
    if (rule instanceof CSSImportRule) {
      if (path.length > MAX_IMPORT_DEPTH || isPrintOnly(rule.media.mediaText)) continue;
      const next = importContent(rule, content.base);
      if (isText(next)) waiting.push(next.ready);
      else if (!next) entry.missing++;
      else if (!path.includes(next.base)) waiting.push(...missingImports(next, entry, path));
    } else if (!(rule instanceof CSSLayerStatementRule)) break;
  }
  return waiting;
}

const canBeEdited = (sheet: CSSStyleSheet) =>
  touched.has(sheet) || !(sheet.ownerNode instanceof HTMLLinkElement);

/** Fills the entry of a sheet, now or when its texts are there. */
function fill(entry: Entry, sheet: CSSStyleSheet) {
  const content = contentOf(sheet);
  if (!content) {
    entry.state = 'failed';
    return;
  }
  entry.missing = 0;
  const waiting = isText(content) ? [content.ready] : missingImports(content, entry);
  if (waiting.length || isText(content)) {
    later(entry, Promise.all(waiting), () => fill(entry, sheet));
    return;
  }
  const walk = canBeEdited(sheet) ? startLive(content, options) : startWalk(content, options);
  entry.live = 'update' in walk ? (walk as Live) : null;
  work.walks++;
  const finish = (template: Template) => {
    work.rules += template.stats.rules;
    // a sheet that nobody edits needs only its whole text
    if (!entry.live) template.parts = [template.parts.join('')];
    entry.template = template;
    draw(entry);
    if (template.stats.lost) recover(entry, sheet);
  };
  const template = walk.run(until);
  if (template) finish(template);
  else {
    let done: Template | null = null;
    const slices = async () => {
      while (!done) {
        await scheduler.yield();
        done = walk.run(performance.now() + SLICE);
      }
    };
    later(entry, slices(), () => finish(done!));
  }
}

/** Goes on with an entry when something has arrived, unless it is no longer in use. */
function later(entry: Entry, ready: Promise<unknown>, next: () => void) {
  const started = entries;
  entry.state = 'pending';
  hold(entry);
  const go = () => {
    release(entry);
    if (started !== entries) return;
    startSlice();
    next();
    changed();
  };
  ready.then(go).catch(failed);
}

/** Fetches the text of a linked sheet that has lost shorthands, and walks it again (R25). */
function recover(entry: Entry, sheet: CSSStyleSheet) {
  const url = sheet.href;
  if (!url || sources.has(url) || !(sheet.ownerNode instanceof HTMLLinkElement)) return;
  const text = textOf(url);
  sources.set(url, text);
  const started = entries;
  const again = () => {
    if (text.text === null || started !== entries) return;
    startSlice();
    fill(entry, sheet);
    changed();
  };
  text.ready.then(again).catch(failed);
}

/** Length of the text of a mirror, for the test report. */
export const mirrorChars = ({ template, media }: Entry) =>
  template ? render(mirrorText(template, media, options.judge)).length : 0;

/** Writes the whole mirror. */
function draw(entry: Entry) {
  const css = render(mirrorText(entry.template!, entry.media, options.judge));
  work.renders++;
  entry.version = version;
  entry.state = css ? 'ok' : 'empty';
  if (!css) entry.mirror = null;
  else if (entry.mirror) entry.mirror.replaceSync(css);
  else entry.mirror = ownSheet(css);
}

function newEntry(sheet: CSSStyleSheet, media: string): Entry {
  const entry: Entry = {
    state: 'pending',
    mirror: null,
    template: null,
    live: null,
    media,
    version,
    shared: false,
    missing: 0,
  };
  entries.set(sheet, entry);
  return entry;
}

/** Text under which the entry of a <style> in a shadow root can be shared, or ''. */
function shareKey(sheet: CSSStyleSheet, media: string): string {
  const owner = sheet.ownerNode;
  if (!(owner instanceof HTMLStyleElement) || touched.has(sheet)) return '';
  if (owner.getRootNode() === document) return '';
  const text = owner.textContent;
  return text && !text.includes('@import') ? `${media}|${sheet.cssRules.length}|${text}` : '';
}

/** The mirror of a sheet of the page as it stands now, or null. */
export function mirrorOf(sheet: CSSStyleSheet): CSSStyleSheet | null {
  const media = sheet.media.mediaText;
  if (sheet.disabled || isPrintOnly(media)) return null;
  let entry = entries.get(sheet);
  if (!entry) {
    const key = shareKey(sheet, media);
    const twin = key ? byText.get(key) : undefined;
    if (twin) {
      twin.shared = true;
      entries.set(sheet, (entry = twin));
    } else {
      entry = newEntry(sheet, media);
      if (key) byText.set(key, entry);
      fill(entry, sheet);
    }
  }
  if (entry.template && (entry.media !== media || entry.version !== version)) {
    entry.media = media;
    draw(entry);
  }
  return entry.mirror;
}

/** Forgets what is known about a sheet: it is read again when its root is reconciled. */
export const forget = (sheet: CSSStyleSheet) => entries.delete(sheet);

/** A sheet was changed by script. `groups`: maybe inside an at-rule. */
export function edited(sheet: CSSStyleSheet, groups: boolean) {
  touched.add(sheet);
  const entry = entries.get(sheet);
  if (!entry) return;
  const { live, mirror } = entry;
  if (!live || !entry.template || entry.shared) {
    forget(sheet);
    return;
  }
  work.edits++;
  live.update(Array.from(sheet.cssRules), groups);
  const list = mirror && entry.media ? (mirror.cssRules[0] as CSSMediaRule) : mirror;
  if (!list || entry.version !== version || !live.replay(list, render)) draw(entry);
}

/** Does a sheet import others? Their rules are there only after the load event of its owner. */
export function hasImports(sheet: CSSStyleSheet): boolean {
  try {
    for (const rule of sheet.cssRules) {
      if (rule instanceof CSSImportRule) return true;
      if (!(rule instanceof CSSLayerStatementRule)) return false;
    }
  } catch {
    // not readable: its imports are fetched with its text
  }
  return false;
}

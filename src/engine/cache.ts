import { newHash } from '../core/hash.ts';
import type { Level } from '../core/rewrite/companions.ts';
import { fail } from './guard.ts';
import type { CacheEntry, StoredEntry } from './messages.ts';
import { send } from './texts.ts';
import type { Template } from './walker.ts';

// What earlier visits have written for the sheets of this origin (docs/RUNTIME.md section 12).

/** What tells a sheet from others: the key it is kept under, and a print of what is in it. */
export type Id = { key: string; print: string };

/** A custom property of a sheet: the level its text was written for, and the one after the sheet. */
export type Name = [name: string, level: Level, after: Level];

export type Known = {
  template: Template;
  names: Name[];
  /** Hash of everything in the sheet. */
  whole: string;
};

type Stored = StoredEntry & { known?: Known; opening?: Promise<void> };

/** So much is made ready before a sheet asks for it, what was used last comes first. */
const EARLY = 600_000;

const stored = new Map<string, Stored>();
let isAsked = false;
let answer: Promise<void> | null = null;

const through = (data: BlobPart, stream: GenericTransformStream) =>
  new Response(new Blob([data]).stream().pipeThrough(stream));

/** A template as one short text. */
export async function pack({ template, names, whole }: Known): Promise<string> {
  const { head, parts, stats } = template;
  // the head has no line end in it
  const text = `${JSON.stringify({ head, stats, names, whole })}\n${parts.join('')}`;
  const zipped = await through(text, new CompressionStream('deflate-raw')).arrayBuffer();
  return new Uint8Array(zipped).toBase64();
}

export async function unpack(tpl: string): Promise<Known> {
  const zipped = Uint8Array.fromBase64(tpl);
  const text = await through(zipped, new DecompressionStream('deflate-raw')).text();
  const end = text.indexOf('\n');
  const { head, stats, names, whole } = JSON.parse(text.slice(0, end)) as Pick<
    Template,
    'head' | 'stats'
  > &
    Omit<Known, 'template'>;
  const levels = new Map(names.map(([name, level]) => [name, level]));
  return { template: { head, parts: [text.slice(end + 1)], stats, levels }, names, whole };
}

function open(key: string, entry: Stored): Promise<void> {
  return (entry.opening ??= unpack(entry.tpl).then(
    (known) => void (entry.known = known),
    () => void stored.delete(key),
  ));
}

async function ask() {
  const record = await send<'cache.get'>({ t: 'cache.get' });
  const sheets = Object.entries(record?.sheets ?? {}).sort(([, a], [, b]) => b.at - a.at);
  let size = 0;
  for (const [key, entry] of sheets) {
    stored.set(key, entry);
    size += entry.tpl.length;
    if (entry.tpl && size < EARLY) void open(key, entry);
  }
}

/** Asks the worker, once per document. Nothing is kept of a private window. */
export function askCache() {
  if (isAsked || chrome.extension?.inIncognitoContext) return;
  isAsked = true;
  answer = ask()
    .catch(() => {})
    .then(() => void (answer = null));
}

/** The answer of the worker, while it is on its way. */
export const awaited = () => answer;

/** What an earlier visit has written for this sheet. A promise: it can be had after that. */
export function recall({ key, print }: Id): Known | Promise<void> | null {
  const entry = stored.get(key);
  if (!entry?.tpl || entry.fp !== print) return null;
  return entry.known ?? open(key, entry);
}

// ---- for the next visit ----

/** A sheet whose template is new, or was recalled and has to be compared with the sheet. */
export type Job = {
  id: Id;
  known: Known;
  isRecalled: boolean;
  /** Read when the hash of the sheet is not known. */
  rules: CSSRuleList | null;
  /** It can be another one with the same print. */
  mayDiffer: boolean;
  /** Is the template still in use? */
  isCurrent(): boolean;
  /** The sheet is not what was kept: it has to be walked. */
  redo(): void;
};

const jobs = new Map<CSSStyleSheet, Job>();
let isPlanned = false;

const REST = 1000;
const PATIENCE = 5000;
const HOUR = 3_600_000;
/** How long the text of rules is read in one go. */
const SLICE = 8;

/** Everything else goes first. A page that animates all the time has no idle time at all. */
const turn = () => scheduler.postTask(() => {}, { priority: 'background' });

async function wholeOf(rules: CSSRuleList): Promise<string> {
  const hash = newHash();
  let until = performance.now() + SLICE;
  for (const rule of rules) {
    hash.add(rule.cssText);
    if (performance.now() < until) continue;
    await turn();
    until = performance.now() + SLICE;
  }
  return String(hash);
}

/** In characters of the template: to walk so much again takes longer than to keep it for nothing. */
const LONG = 30_000;
/** A text in the page can be another one each time: a short one is kept when it comes again. */
const isFirstTime = ({ id: { key }, known: { template } }: Job) =>
  key.startsWith('s:') && !stored.has(key) && template.parts.join('').length < LONG;

const rulesOf = ({ known }: Job) => known.template.stats.rules;
const put = (sheets: Record<string, CacheEntry>, used: string[]) =>
  send<'cache.put'>({ t: 'cache.put', sheets, used });

async function save() {
  isPlanned = false;
  // what took the longest first: the page can be left at any time
  const list = [...jobs.values()].sort((a, b) => rulesOf(b) - rulesOf(a));
  jobs.clear();
  const used: string[] = [];
  for (const job of list) {
    const { id, known, isRecalled, mayDiffer, rules, isCurrent, redo } = job;
    const { key, print: fp } = id;
    const isRecent = Date.now() - (stored.get(key)?.at ?? 0) < HOUR;
    if (isRecalled && isRecent && !(rules && mayDiffer)) continue;
    const isNoted = !isRecalled && isFirstTime(job);
    await turn();
    if (rules && !isNoted && isCurrent()) {
      const whole = await wholeOf(rules);
      if (isRecalled && whole !== known.whole) {
        stored.delete(key);
        if (isCurrent()) redo();
        continue;
      }
      known.whole = whole;
    }
    if (!isCurrent()) continue;
    const tpl = isRecalled || isNoted ? '' : await pack(known);
    // it can have been walked because the answer came too late
    if (isRecalled || (tpl && tpl === stored.get(key)?.tpl)) used.push(key);
    else {
      await put({ [key]: { fp, tpl } }, []);
      stored.set(key, { fp, tpl, at: Date.now() });
    }
  }
  if (used.length) await put({}, used);
}

/** Notes a sheet. When the page rests, all of them are compared or sent to the worker. */
export function keepForLater(sheet: CSSStyleSheet, job: Job) {
  if (!isAsked) return;
  jobs.set(sheet, job);
  if (isPlanned) return;
  isPlanned = true;
  let isOver = false;
  const begin = () => {
    if (isOver) return;
    isOver = true;
    save().catch(fail);
  };
  const isLoaded = document.readyState === 'complete';
  setTimeout(begin, isLoaded ? REST : PATIENCE);
  if (!isLoaded) addEventListener('load', () => setTimeout(begin, REST), { once: true });
}

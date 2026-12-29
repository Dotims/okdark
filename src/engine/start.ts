import { ONLY_DARK } from '../core/rewrite/declarations.ts';
import { decide, type Decision } from '../core/settings/decide.ts';
import { DEFAULT_SETTINGS, type Settings, type Verdicts } from '../core/settings/schema.ts';
import { modeFor } from '../core/settings/site-match.ts';
import { isCovering, isPainted } from './curtain.ts';
import { isInUse, marks, onFlush, onFrame, rest, smart, start } from './engine.ts';
import { errors, fail, guard, spent } from './guard.ts';
import { openJobs } from './images.ts';
import { INVERT } from './invert.ts';
import { isKeepingLater, keepAgain, looks } from './keep.ts';
import { isMarked, type Request, type Status } from './messages.ts';
import { groundKey, isSurelyLight, look, measure, NATIVE } from './native.ts';
import { ownSheet } from './own.ts';
import { currentMemo, currentRender, hasDarkCanvas, inUse, work } from './sheets.ts';
import { counts } from './status.ts';
import { adoptStill, freshStyle } from './style.ts';
import { send } from './texts.ts';

// The start-up gate (docs/RUNTIME.md sections 2, 4 and 10): should the engine run here, and how.

const isTop = window === window.top;
const systemDark = matchMedia('(prefers-color-scheme: dark)');
let settings: Settings = DEFAULT_SETTINGS;
let decision: Decision | null = null;
let chromeFlag = false;

/** What the last look at the page has found, and the colours that it had then. */
let verdict: Status['verdict'] = null;
let ground = '';
/** The page is left as it is because it is dark by itself. */
let isNative = false;
/** It is dark because it turns its light colours around. */
let isInverse = false;
let isKnownDark = false;

/** Dark Reader leaves this mark. What the page is without it can not be seen then. */
const hasRival = () => !!document.documentElement?.hasAttribute('data-darkreader-mode');

/** Chrome's own viewers of pictures, films and PDF files are left alone. */
const isPicture = () => /^(?:image|video|audio)\/|\/pdf$/.test(document.contentType);

/**
 * Chrome's "Auto Dark Mode for Web Contents" paints pages dark by itself. Asked by the top frame
 * for all: in a frame inside, a question about style has the whole page laid out first.
 */
function hasChromeFlag(): boolean {
  const root = document.documentElement;
  if (!root) return false;
  const before = [...document.adoptedStyleSheets];
  // no rule of the page counts more, and no transition of it begins with another colour
  const probe =
    ':root:not(#okdark#okdark#okdark){background-color:canvas!important;color-scheme:light!important;transition:none!important}';
  document.adoptedStyleSheets = [...before, ownSheet(probe)];
  freshStyle();
  const color = getComputedStyle(root).backgroundColor;
  adoptStill(document, before);
  return color !== 'rgb(255, 255, 255)';
}

function topHost(): string {
  const { ancestorOrigins, hostname } = location;
  const top = ancestorOrigins[ancestorOrigins.length - 1];
  if (!top) return hostname;
  return URL.parse(top)?.hostname ?? '';
}

function apply(native: boolean, inverse = false) {
  const { mode, params, images, detect } = decision!;
  isNative = native;
  isInverse = inverse;
  if (native && detect && !chromeFlag) changes.observe(document, WATCHED);
  else changes.disconnect();
  if (chromeFlag || mode === 'off') rest(null);
  else if (mode === 'invert') rest(ownSheet(INVERT));
  else if (native) rest(inverse ? null : ownSheet(NATIVE));
  else smart(params, images);
}

async function readSettings() {
  const stored = await chrome.storage.local.get(['settings', 'verdicts', 'chromeFlag']);
  if (__PROBE__) marks.gate ??= performance.now();
  if (!isTop) chromeFlag = !!stored.chromeFlag;
  else if (!!stored.chromeFlag !== chromeFlag) chrome.storage.local.set({ chromeFlag }).catch(fail);
  settings = { ...DEFAULT_SETTINGS, ...(stored.settings as object) };
  // a stored verdict speaks for the page of the top frame, a frame inside looks for itself
  const verdicts = (isTop ? (stored.verdicts ?? {}) : {}) as Verdicts;
  const next = decide(settings, verdicts, topHost(), systemDark.matches);
  if (JSON.stringify(next) === JSON.stringify(decision)) return;
  if (!decision) isKnownDark = verdicts[location.hostname]?.v === 'dark';
  decision = next;
  apply(next.detect && verdict ? verdict === 'dark' : next.native);
  check();
  document.querySelectorAll('iframe').forEach(startFrame);
}

let isAsking = false;
/**
 * Chrome picks the frames that get our scripts by their own address, but the site of the top frame
 * decides for all: a frame of a site that is off, or not on the list, has to be asked for.
 */
function startFrame({ src }: HTMLIFrameElement) {
  // one without an address of its own belongs to the site around it
  const host = URL.parse(src)?.hostname || location.hostname;
  if (isAsking || !host || !decision || decision.mode === 'off') return;
  if (modeFor(settings, host) !== 'off') return;
  isAsking = true;
  setTimeout(() => {
    isAsking = false;
    send<'frames.start'>({ t: 'frames.start' }).catch(() => {});
  }, 50);
}

// ---- pages that are dark by themselves ----

/** Do the mirrors tell that the page is light? */
function isClear(): boolean {
  if (decision?.mode !== 'smart' || isNative) return false;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme" i]');
  const own = [meta?.content ?? '', document.documentElement.style.colorScheme];
  const sheets = [...inUse(document.styleSheets), ...document.adoptedStyleSheets];
  const says = own.some((text) => ONLY_DARK.test(text)) || hasDarkCanvas(sheets);
  return isSurelyLight(currentRender(), currentMemo().names.keys(), says, systemDark.matches);
}

/** Questions about styles. Right before a paint they cost nothing: the browser needs them too. */
const questions = new Set<() => void>();
const ask = guard(() => {
  const all = [...questions];
  questions.clear();
  for (const question of all) question();
});
function inFrame(question: () => void) {
  if (!questions.size) {
    if (document.hidden) setTimeout(ask);
    else requestAnimationFrame(ask);
  }
  questions.add(question);
}

/** A look is owed: there was none yet, or the page could not be judged. */
let isDue = true;

/** Is nothing painted yet because a style sheet is on its way? Then the page has no colours. */
const isBare = () =>
  document.readyState !== 'complete' &&
  !isPainted() &&
  [...document.querySelectorAll('link')].some((link) => !link.sheet && isInUse(link));

/** The browser works out every style again for a look without us: it has rest after that. */
const REST = 20;
let freeFrom = 0;
let nextLook = 0;
function measured() {
  const start = performance.now();
  const found = measure();
  const now = performance.now();
  freeFrom = now + REST * (now - start);
  if (__PROBE__) marks.measures = (marks.measures ?? 0) + 1;
  return found;
}
/** May there be such a look already? If not, the page is looked at when there may. */
function isRested(): boolean {
  const left = freeFrom - performance.now();
  if (left <= 0) return true;
  nextLook ||= window.setTimeout(() => {
    nextLook = 0;
    inFrame(checkAgain);
  }, left);
  return false;
}

/** Looks at the page without us, and steps back or comes back. */
const check = guard(() => {
  if (!decision?.detect || chromeFlag) return;
  const isLoading = document.readyState === 'loading';
  // while the cover is down the colours of the page are not to be seen
  isDue = !document.body || (isLoading && !isNative) || isCovering() || isBare();
  if (isDue) {
    // a light page of a site that is known as dark: nobody else tells when it has got its colours
    if (isNative && document.readyState !== 'complete' && !document.hidden) inFrame(check);
    return;
  }
  // with our mirrors in the page nobody sees the filter that turns it
  const found = isClear() ? null : measured();
  verdict = found?.verdict ?? 'light';
  const native = verdict === 'dark';
  const inverse = native && !!found?.turns;
  if (native !== isNative || inverse !== isInverse) apply(native, inverse);
  isDue = isCovering();
  ground = groundKey();
  if (!isTop || isLoading || native === isKnownDark || hasRival()) return;
  isKnownDark = native;
  send<'verdict.put'>({ t: 'verdict.put', v: native ? 'dark' : 'light' }).catch(() => {});
});

/** Looks again only if the page may have changed its theme. */
const checkAgain = guard(() => {
  if (!decision?.detect) return;
  // script can have taken the body away for a moment
  const isOther = () =>
    isNative ? look() !== 'dark' : groundKey() !== ground || (verdict === 'mixed' && isRested());
  if (isDue || !document.body || isOther()) check();
});

let timer = 0;
function soon(delay: number, look: () => void = checkAgain) {
  clearTimeout(timer);
  timer = window.setTimeout(look, delay);
}

const SETTLED = 1000;
const LONGEST_PAUSE = 5000;

/**
 * What comes into a dark page can be light: it is looked at before it is painted, and once more
 * when it has settled. Where something comes all the time the looks get rare.
 */
function turns() {
  let pause = 0;
  let restUntil = 0;
  let planned = 0;
  const lookAtDark = () => {
    pause = Math.min(LONGEST_PAUSE, 2 * pause || 100);
    restUntil = performance.now() + pause;
    if (isNative) checkAgain();
  };
  const ask = guard(() => {
    if (!isNative || document.hidden) return;
    const now = performance.now();
    if (now >= restUntil) inFrame(lookAtDark);
    if (planned) return;
    const again = () => {
      planned = 0;
      inFrame(lookAtDark);
    };
    planned = window.setTimeout(again, Math.max(SETTLED, restUntil - now));
  });
  /** `isNew`: what came before says nothing about what comes now. */
  const free = (isNew: boolean) => {
    restUntil = 0;
    if (isNew) pause = 0;
  };
  return { ask, free };
}
const mayTurn = turns();
/** The same for what script writes all the time to move things: nothing else has to wait for it. */
const mayMove = turns();
const SWITCHES = /^(?:class|hidden|data-.+)$/;
const changes = new MutationObserver((records) => {
  const isSwitch = ({ attributeName: name }: MutationRecord) => !name || SWITCHES.test(name);
  (records.some(isSwitch) ? mayTurn : mayMove).ask();
});
const WATCHED = { subtree: true, childList: true, attributes: true };

/** A theme switch sets an attribute of html or body. */
const onTheme = guard((records: MutationRecord[]) => {
  // script writes numbers into this one all the time
  const isStyle = records.every(({ attributeName }) => attributeName === 'style');
  if (!isStyle) keepAgain();
  if (!decision?.detect || verdict === null) return;
  if (isStyle) soon(200);
  // a dark page that turns light is not to be seen
  else if (!isNative) inFrame(checkAgain);
  else if (groundKey() !== ground) check();
});

function watchTheme() {
  const observer = new MutationObserver(onTheme);
  const observe = guard(() => {
    observer.observe(document.documentElement, { attributes: true });
    if (document.body) observer.observe(document.body, { attributes: true });
    inFrame(check);
  });
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', observe, { once: true });
  } else observe();
  if (document.readyState !== 'complete') {
    addEventListener('load', () => inFrame(checkAgain), { once: true });
  }
  // in a dark page any click can lead to a light one without a new document
  const later = () => {
    mayTurn.free(true);
    mayMove.free(true);
    if (isNative) soon(300);
  };
  for (const type of ['click', 'scrollend']) {
    addEventListener(type, later, { capture: true, passive: true });
  }
  navigation.addEventListener('navigatesuccess', later);
  document.addEventListener('visibilitychange', mayTurn.ask);
  const onSheet = ({ target }: Event) => {
    if (!(target instanceof HTMLLinkElement)) return;
    mayTurn.free(false);
    mayTurn.ask();
  };
  // the window does not hear when an element has loaded
  document.addEventListener('load', onSheet, true);
}

// ---- status ----

const currentStatus = (): Status => {
  const now = counts();
  return {
    mode: decision?.mode ?? 'off',
    native: isNative,
    verdict,
    chromeFlag,
    rival: hasRival(),
    degraded: now.failed + now.lost + now.unscoped + now.unclosed + now.errors > 0,
    gaveUp: errors.gaveUp,
    counts: now,
  };
};

/** The report of a test build. Frames of one origin share the storage, a sandboxed one has none. */
function writeProbe(report: object) {
  const t0 = performance.timeOrigin;
  try {
    sessionStorage.setItem(`okdark:probe:${t0}`, JSON.stringify({ t0, ...report }));
  } catch {
    // nobody asks for the numbers of such a frame
  }
}

let sent = false;
let isReportQueued = false;
/** Tells the worker when the state of the page is worth a mark on the icon, or no longer is. */
function report() {
  if (isReportQueued) return;
  isReportQueued = true;
  setTimeout(() => {
    isReportQueued = false;
    const now = currentStatus();
    if (__PROBE__) {
      const open = openJobs() + Number(isKeepingLater());
      const { ms, walk: walkMs, draw: drawMs } = spent;
      writeProbe({ status: now, marks, looks, work: { ...work, ms, walkMs, drawMs, open } });
    }
    const mark = isMarked(now);
    // the icon of the tab belongs to the page that is shown, not to one that waits for a click
    if (!isTop || mark === sent || (document as { prerendering?: boolean }).prerendering) return;
    sent = mark;
    send<'status'>({ t: 'status', status: now }).catch(() => {});
  }, 250);
}

// ---- start ----

// not a plain name: an element with that id would be found under it
const INSTANCE = Symbol.for('okdark');

export const run = guard(() => {
  const world = globalThis as { [INSTANCE]?: () => void };
  // a second injection into the same document only reads the settings again
  if (world[INSTANCE]) {
    world[INSTANCE]();
    return;
  }
  if (isPicture() || matchMedia('(forced-colors: active)').matches) return;
  const again = () => void readSettings().catch((error) => fail(error, true));
  world[INSTANCE] = again;

  // an engine of an older version of the extension has lost its connection: it makes room
  document.dispatchEvent(new Event('okdark:start'));
  const makeRoom = guard(() => {
    if (chrome.runtime?.id) return;
    decision = null;
    rest(null);
  });
  document.addEventListener('okdark:start', makeRoom);

  if (__PROBE__) marks.start = performance.now();
  chromeFlag = isTop && hasChromeFlag();
  onFlush(() => {
    if (isDue) inFrame(check);
    report();
  });
  onFrame(startFrame);
  start(!chromeFlag && document.readyState === 'loading');
  again();
  watchTheme();

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.settings) again();
  });
  systemDark.addEventListener('change', () => {
    again();
    // our own dark scheme hides the change from a comparison
    soon(100, check);
  });
  /** The icon forgot this page when the tab moved on, or never had it: it is told again. */
  const back = () => {
    sent = false;
    again();
    report();
  };
  addEventListener('pageshow', (event) => {
    if (event.persisted) back();
  });
  document.addEventListener('prerenderingchange', back);
  if (isTop) {
    chrome.runtime.onMessage.addListener((message: Request, _sender, reply) => {
      if (message.t === 'status.get') reply(currentStatus());
    });
  }
});

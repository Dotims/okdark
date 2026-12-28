import { decide, type Decision } from '../core/settings/decide.ts';
import { DEFAULT_SETTINGS, type Verdicts } from '../core/settings/schema.ts';
import { marks, onFlush, rest, smart, start } from './engine.ts';
import { INVERT } from './invert.ts';
import type { Request, Status } from './messages.ts';
import { ownSheet } from './own.ts';
import { work } from './sheets.ts';
import { status } from './status.ts';
import { send } from './texts.ts';

// The start-up gate (docs/RUNTIME.md sections 2 and 4): should the engine run here, and how.

const isTop = window === window.top;
const systemDark = matchMedia('(prefers-color-scheme: dark)');
let decision: Decision | null = null;
let chromeFlag = false;

/** Chrome's own viewers of pictures, films and PDF files are left alone. */
const isPicture = () => /^(?:image|video|audio)\/|\/pdf$/.test(document.contentType);

/** Chrome's "Auto Dark Mode for Web Contents" paints pages dark by itself. */
function hasChromeFlag(): boolean {
  const root = document.documentElement;
  if (!root) return false;
  const before = [...document.adoptedStyleSheets];
  const probe = ':root{background-color:canvas!important;color-scheme:light!important}';
  document.adoptedStyleSheets = [...before, ownSheet(probe)];
  const color = getComputedStyle(root).backgroundColor;
  document.adoptedStyleSheets = before;
  return color !== 'rgb(255, 255, 255)';
}

function topHost(): string {
  const { ancestorOrigins, hostname } = location;
  const top = ancestorOrigins[ancestorOrigins.length - 1];
  if (!top) return hostname;
  return URL.parse(top)?.hostname ?? '';
}

async function readSettings() {
  const stored = await chrome.storage.local.get(['settings', 'verdicts']);
  if (__PROBE__) marks.gate ??= performance.now();
  const settings = { ...DEFAULT_SETTINGS, ...(stored.settings as object) };
  decision = decide(settings, (stored.verdicts ?? {}) as Verdicts, topHost(), systemDark.matches);
  if (chromeFlag || decision.mode === 'off') rest(null);
  else if (decision.mode === 'invert') rest(ownSheet(INVERT));
  else smart(decision.params);
}

const currentStatus = (): Status =>
  status(decision ?? { mode: 'off', native: false, params: {} as Decision['params'] }, chromeFlag);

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
      const probe = { t0: performance.timeOrigin, status: now, marks, work };
      sessionStorage.setItem('okdark:probe', JSON.stringify(probe));
    }
    const isMarked = now.degraded || now.chromeFlag || now.gaveUp;
    if (!isTop || isMarked === sent) return;
    sent = isMarked;
    send<'status'>({ t: 'status', status: now }).catch(() => {});
  }, 250);
}

type World = typeof globalThis & { okdark?: () => void };

export function run() {
  const world = globalThis as World;
  // a second injection into the same document only reads the settings again
  if (world.okdark) {
    world.okdark();
    return;
  }
  if (isPicture() || matchMedia('(forced-colors: active)').matches) return;
  const again = () => void readSettings().catch(() => rest(null));
  world.okdark = again;

  // an engine of an older version of the extension has lost its connection: it makes room
  document.dispatchEvent(new Event('okdark:start'));
  document.addEventListener('okdark:start', () => {
    if (!chrome.runtime?.id) rest(null);
  });

  chromeFlag = hasChromeFlag();
  onFlush(report);
  start(!chromeFlag && document.readyState === 'loading');
  again();

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.settings) again();
  });
  systemDark.addEventListener('change', again);
  addEventListener('pageshow', (event) => {
    if (event.persisted) again();
  });
  if (isTop) {
    chrome.runtime.onMessage.addListener((message: Request, _sender, reply) => {
      if (message.t === 'status.get') reply(currentStatus());
    });
  }
}

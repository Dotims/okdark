import { guard } from './guard.ts';

// What may be asked for behind the page (docs/ARCHITECTURE.md section 8): files of the page's own
// site, and of origins that the browser itself has loaded something from for this document. What the
// policy of the page or a blocker has stopped is not asked for.

/** Origins that the browser has loaded something from. */
const loaded = new Set<string>();
/** Addresses that were stopped, or that could not be loaded. */
const stopped = new Set<string>();
type Waiting = { address: string; go: (isLoaded: boolean) => void };
let waiting: Waiting[] = [];

// a frame without an address of its own has the origin of the page that made it
const ownHost = (URL.parse(self.origin)?.hostname ?? '').replace(/^www\./, '');
const isOwnSite = ({ hostname }: URL) =>
  !!ownHost && (hostname === ownHost || hostname.endsWith(`.${ownHost}`));

const withoutFragment = (address: string) => address.replace(/#.*/s, '');
export const isStopped = (address: string) => stopped.has(withoutFragment(address));

export function mayAsk(address: string): boolean {
  const url = URL.parse(address);
  return !!url && !isStopped(url.href) && (isOwnSite(url) || loaded.has(url.origin));
}

let onNew = () => {};
/** `listener` runs when one more origin may be asked. */
export const onOrigin = (listener: () => void) => (onNew = listener);

/** Tells everyone who waits for an address that is decided now. */
function settle() {
  const open: Waiting[] = [];
  for (const one of waiting) {
    if (isStopped(one.address)) one.go(false);
    else if (mayAsk(one.address)) one.go(true);
    else open.push(one);
  }
  waiting = open;
}

/** The browser has loaded this file. */
export function hasLoaded(address: string) {
  const origin = URL.parse(address)?.origin;
  if (!origin || origin === 'null') return;
  const isNew = !loaded.has(origin);
  loaded.add(origin);
  if (!stopped.delete(withoutFragment(address)) && !isNew) return;
  settle();
  onNew();
}

function hasFailed(address: string) {
  stopped.add(withoutFragment(address));
  settle();
}

/** Ends when it is known whether the browser has loaded this file, which can be never. */
export const untilKnown = (address: string): Promise<boolean> =>
  new Promise((go) => {
    waiting.push({ address, go });
    settle();
  });

/**
 * Finds out whether the browser can load a file that an element or a sheet of the page names. The
 * request is made in the tab, so a blocker sees it, and it is answered from the HTTP cache when the
 * page has the file.
 */
export async function tryLoading(address: string): Promise<boolean> {
  // the report on this file can be among those that the browser has forgotten
  if (!noteReports()) hasFailed(address);
  if (isStopped(address)) return false;
  try {
    await fetch(address, { mode: 'no-cors', credentials: 'include', cache: 'force-cache' });
    hasLoaded(address);
    return true;
  } catch {
    hasFailed(address);
    return false;
  }
}

/** Listener for what the policy of the page stops. */
export const onPolicy = guard(({ disposition, blockedURI }: SecurityPolicyViolationEvent) => {
  if (disposition === 'enforce') hasFailed(blockedURI);
});

/** So many reports the browser keeps, the latest ones. */
const MAX_REPORTS = 100;
/** Notes what the policy of the page has stopped so far. False: there can have been more. */
function noteReports(): boolean {
  const observer = new ReportingObserver(() => {}, { types: ['csp-violation'], buffered: true });
  observer.observe();
  const reports = observer.takeRecords();
  observer.disconnect();
  for (const { body } of reports) {
    const { disposition, blockedURL } = body as { disposition?: string; blockedURL?: string };
    if (disposition === 'enforce' && blockedURL) hasFailed(blockedURL);
  }
  return reports.length < MAX_REPORTS;
}

// The only file of the popup and the options page that calls the browser.
import { browser } from 'wxt/browser';
import { migrate } from '../core/settings/migrate.ts';
import type { Settings, SiteRule } from '../core/settings/schema.ts';
import { withRule } from '../core/settings/site-match.ts';
import type { AuditReply, MessageType, Reply, Request, Status } from '../engine/messages.ts';
import type { Versions } from './report.ts';

export type Tab = { id: number; url: string | undefined };
export type Shortcut = { name: string; label: string; keys: string };

export async function readSettings(): Promise<Settings> {
  return migrate((await browser.storage.local.get('settings')).settings);
}

export const writeSettings = (settings: Settings) => browser.storage.local.set({ settings });

export function watchSettings(listener: (settings: Settings) => void) {
  const onChanged = (changes: Record<string, { newValue?: unknown }>, area: string) => {
    if (area === 'local' && changes.settings) listener(migrate(changes.settings.newValue));
  };
  browser.storage.onChanged.addListener(onChanged);
  return () => browser.storage.onChanged.removeListener(onChanged);
}

/** The worker also updates the registration and starts the engine in open tabs. */
export async function setSite(host: string, rule: SiteRule | null) {
  const message: Request<'site.set'> = { t: 'site.set', host, rule };
  try {
    await browser.runtime.sendMessage(message);
  } catch {
    // No worker answered: the rule itself must not get lost.
    await writeSettings(withRule(await readSettings(), host, rule));
  }
}

/** False when it did not work: no worker answered, or it could not delete everything. */
export async function clearData(): Promise<boolean> {
  const message: Request<'data.clear'> = { t: 'data.clear' };
  try {
    const reply: Reply<'data.clear'> | null = await browser.runtime.sendMessage(message);
    return reply === true;
  } catch {
    return false;
  }
}

/** The tab named by ?tab=<id>, or the active tab of the last focused window. */
export async function targetTab(): Promise<Tab | null> {
  const id = new URLSearchParams(location.search).get('tab');
  try {
    const tab = id
      ? await browser.tabs.get(Number(id))
      : (await browser.tabs.query({ active: true, lastFocusedWindow: true }))[0];
    return tab?.id === undefined ? null : { id: tab.id, url: tab.url };
  } catch {
    return null;
  }
}

export function watchTab(id: number, listener: (tab: Tab, loading: boolean) => void) {
  const onUpdated = (
    tabId: number,
    change: { status?: string; url?: string },
    tab: { url?: string | undefined },
  ) => {
    if (tabId === id && (change.status || change.url)) {
      listener({ id, url: tab.url }, change.status === 'loading');
    }
  };
  browser.tabs.onUpdated.addListener(onUpdated);
  return () => browser.tabs.onUpdated.removeListener(onUpdated);
}

/** null when nothing in the top frame of the tab answers. */
async function askPage<T extends MessageType>(tab: number, message: Request<T>) {
  try {
    const reply: Reply<T> | undefined = await browser.tabs.sendMessage(tab, message, {
      frameId: 0,
    });
    return reply ?? null;
  } catch {
    return null;
  }
}

export const readStatus = (tab: number) => askPage<'status.get'>(tab, { t: 'status.get' });

/** The check is a script of its own, so the engine does not carry it into every page. */
export async function runAudit(tab: number): Promise<AuditReply | null> {
  try {
    const target = { tabId: tab };
    const [top] = await browser.scripting.executeScript({ target, files: ['/audit.js'] });
    return (top?.result as AuditReply | undefined) ?? null;
  } catch {
    return null;
  }
}

/** Runs in the page, so it can use nothing from here: the ground that most of what is in view has. */
function groundInView(): string | null {
  const seen = new Map<string, number>();
  // a body that is lower than the window still paints all of it
  const canvas = [document.documentElement, document.body].filter(Boolean);
  for (const x of [0.1, 0.5, 0.9]) {
    for (const y of [0.1, 0.5, 0.9]) {
      const colors = [
        ...document.elementsFromPoint(innerWidth * x, innerHeight * y),
        ...canvas,
      ].map((element) => getComputedStyle(element).backgroundColor);
      const color = colors.find((color) => !/^rgba|\//.test(color)) ?? '';
      seen.set(color, (seen.get(color) ?? 0) + 1);
    }
  }
  return [...seen].sort(([, a], [, b]) => b - a)[0]![0] || null;
}

/** null: the page may not be asked, or it paints nothing of its own. */
export async function readGround(tab: number): Promise<string | null> {
  try {
    const target = { tabId: tab };
    const [top] = await browser.scripting.executeScript({ target, func: groundInView });
    return top?.result ?? null;
  } catch {
    return null;
  }
}

/** The engine reports every change of its status to the worker, and an open popup hears it too. */
export function watchStatus(tab: number, listener: (status: Status) => void) {
  const onMessage = (
    message: Partial<Request<'status'>>,
    sender: { tab?: { id?: number | undefined }; frameId?: number },
  ) => {
    if (message?.t !== 'status' || !message.status) return;
    if (sender.tab?.id === tab && sender.frameId === 0) listener(message.status);
  };
  browser.runtime.onMessage.addListener(onMessage);
  return () => browser.runtime.onMessage.removeListener(onMessage);
}

export const reloadTab = (tab: number) => browser.tabs.reload(tab);
export const openTab = (url: string) => browser.tabs.create({ url });
export const openOptions = () => browser.runtime.openOptionsPage();

export async function readShortcuts(): Promise<Shortcut[]> {
  // The API is missing altogether when the manifest names no commands.
  const commands = (await browser.commands?.getAll()) ?? [];
  return commands
    .filter((command) => command.name && command.description)
    .map(({ name, description, shortcut }) => ({
      name: name!,
      label: description!,
      keys: shortcut ?? '',
    }));
}

export const extensionVersion = () => browser.runtime.getManifest().version;

type Brand = { brand: string; version: string };
type UserAgentData = {
  getHighEntropyValues(hints: string[]): Promise<{ fullVersionList?: Brand[] }>;
};

export async function readVersions(): Promise<Versions> {
  const data = (navigator as Navigator & { userAgentData?: UserAgentData }).userAgentData;
  const { fullVersionList = [] } = (await data?.getHighEntropyValues(['fullVersionList'])) ?? {};
  const chrome =
    fullVersionList.find(({ brand }) => brand === 'Google Chrome') ??
    fullVersionList.find(({ brand }) => brand === 'Chromium');
  return {
    extension: extensionVersion(),
    chrome: chrome?.version ?? /Chrome\/([\d.]+)/.exec(navigator.userAgent)?.[1] ?? 'unknown',
  };
}

export const copyText = (text: string) => navigator.clipboard.writeText(text);

export function saveFile(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

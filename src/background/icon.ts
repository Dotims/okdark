import { browser } from 'wxt/browser';
import type { Settings } from '../core/settings/schema.ts';
import { isOn } from '../core/settings/site-match.ts';

/** Sites that show another icon than the pages around them. No hosts: every page. */
export type IconRule = { on: boolean; priority: number; hosts: string[] };

/** The icons as rules for Chrome: it then switches them by itself, without waking the worker. */
export function iconRules(settings: Settings): IconRule[] {
  const rules = new Map<number, IconRule>();
  if (!isOn(settings, '')) rules.set(0, { on: false, priority: 1, hosts: [] });
  for (const host of settings.enabled ? Object.keys(settings.sites) : []) {
    const on = isOn(settings, host);
    const parent = host.slice(host.indexOf('.') + 1);
    if (on === isOn(settings, parent === host ? '' : parent)) continue;
    // The rule with the highest priority wins, and a longer name is the more exact one.
    const depth = host.split('.').length * 2 + Number(on);
    const rule = rules.get(depth) ?? { on, priority: 1 + depth, hosts: [] };
    rule.hosts.push(host);
    rules.set(depth, rule);
  }
  return [...rules.values()];
}

const SIZES = [16, 32] as const;

async function pixels(folder: 'icon' | 'icon-off') {
  const images = SIZES.map(async (size) => {
    const file = await fetch(browser.runtime.getURL(`/${folder}/${size}.png`));
    const canvas = new OffscreenCanvas(size, size).getContext('2d')!;
    canvas.drawImage(await createImageBitmap(await file.blob()), 0, 0, size, size);
    return [size, canvas.getImageData(0, 0, size, size)] as const;
  });
  return Object.fromEntries(await Promise.all(images));
}

/** What this worker has set. A new worker sets it again. */
let shown = '';

/** The "off" icon on every page where okdark does nothing. */
export async function showIcons(settings: Settings): Promise<void> {
  const rules = iconRules(settings);
  const key = JSON.stringify(rules);
  if (key === shown) return;
  const { onPageChanged, PageStateMatcher, SetIcon } = browser.declarativeContent;
  // SetIcon({ path }) throws in a service worker.
  const icons = rules.length ? { on: await pixels('icon'), off: await pixels('icon-off') } : null;
  await new Promise<void>((done) => onPageChanged.removeRules(undefined, done));
  await new Promise<void>((done, fail) =>
    onPageChanged.addRules(
      rules.map(({ on, priority, hosts }) => ({
        priority,
        // The leading dot also matches the host itself.
        conditions: (hosts.length ? hosts : [null]).map(
          (host) => new PageStateMatcher(host ? { pageUrl: { hostSuffix: `.${host}` } } : {}),
        ),
        actions: [new SetIcon({ imageData: on ? icons!.on : icons!.off })],
      })),
      () => {
        const error = browser.runtime.lastError;
        if (error) fail(new Error(error.message));
        else done();
      },
    ),
  );
  shown = key;
}

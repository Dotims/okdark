import { browser, type Browser } from 'wxt/browser';

type Target = Browser.scripting.InjectionTarget;

/** Both scripts. Both are idempotent. */
async function inject(target: Target): Promise<void> {
  const how = { target, injectImmediately: true };
  await Promise.all([
    browser.scripting.executeScript({ ...how, files: ['/hook.js'], world: 'MAIN' }),
    browser.scripting.executeScript({ ...how, files: ['/engine.js'], world: 'ISOLATED' }),
  ]);
}

/** Starts the scripts in the open tabs of some hosts: a registration only reaches later pages. */
export async function injectInto(wants: (host: string) => boolean): Promise<void> {
  const tabs = await browser.tabs.query({ discarded: false });
  const jobs = tabs.map(async ({ id, url }) => {
    const host = URL.parse(url ?? '')?.hostname;
    if (id === undefined || host === undefined || !wants(host)) return;
    await inject({ tabId: id, allFrames: true });
  });
  // A tab can be closed meanwhile, or show a page that no extension may touch.
  await Promise.allSettled(jobs);
}

/**
 * Starts the scripts in the frames of a tab that have none. Chrome picks frames by their own address,
 * so those of a site that is off are left out, also on a page that is on.
 */
export async function injectIntoFrames(tabId: number): Promise<void> {
  const frames = await browser.scripting.executeScript({
    target: { tabId, allFrames: true },
    injectImmediately: true,
    // the mark of src/engine/start.ts
    func: () => Symbol.for('okdark') in globalThis,
  });
  const jobs = frames
    .filter(({ result }) => !result)
    .map(({ frameId }) => inject({ tabId, frameIds: [frameId] }));
  // one of them can be gone meanwhile
  await Promise.allSettled(jobs);
}

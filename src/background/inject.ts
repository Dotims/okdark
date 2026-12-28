import { browser } from 'wxt/browser';

/** Both scripts, in every frame of an open tab. Both are idempotent. */
async function inject(tabId: number): Promise<void> {
  const how = { target: { tabId, allFrames: true }, injectImmediately: true };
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
    if (id !== undefined && host !== undefined && wants(host)) await inject(id);
  });
  // A tab can be closed meanwhile, or show a page that no extension may touch.
  await Promise.allSettled(jobs);
}

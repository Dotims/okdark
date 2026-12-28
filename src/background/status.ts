import { browser } from 'wxt/browser';
import type { Status } from '../engine/messages.ts';

/** Keeps the last status of a tab and marks the tab when something on its page did not work. */
export async function showStatus(tabId: number, status: Status): Promise<void> {
  // Chrome takes the text of a tab away by itself when the tab navigates.
  const text = status.degraded || status.gaveUp ? '!' : '';
  await browser.action.setBadgeText({ tabId, text });
  await browser.storage.session.set({ [`status:${tabId}`]: status });
}

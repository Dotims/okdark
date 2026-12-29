import { browser } from 'wxt/browser';
import { isMarked, type Status } from '../engine/messages.ts';

/** Keeps the last status of a tab, and marks the tab when there is something to tell. */
export async function showStatus(tabId: number, status: Status): Promise<void> {
  // Chrome takes the text of a tab away by itself when the tab navigates.
  await browser.action.setBadgeText({ tabId, text: isMarked(status) ? '!' : '' });
  await browser.storage.session.set({ [`status:${tabId}`]: status });
}

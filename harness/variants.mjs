// The browsers behind the columns of the report, docs/TESTING.md section 6. One is open at a time.
import fs from 'node:fs';
import path from 'node:path';
import { EXTENSION, launchBrowser, launchWithExtension } from './extension.mjs';
import { applyReference, watchSheets } from './reference.mjs';

const FORCE_DARK = '--enable-features=WebContentsForceDark';

/** The built engine script, or null while there is none. */
export function builtEngine(extension = EXTENSION) {
  return (
    ['engine.js', 'content-scripts/engine.js']
      .map((file) => path.join(extension, file))
      .find((file) => fs.existsSync(file)) ?? null
  );
}

/** Why a variant cannot run here, or null. */
export function missing(variant) {
  if (variant === 'okdark' && !builtEngine()) return 'no engine';
  if (variant === 'darkreader' && !process.env.DR_EXT) return 'DR_EXT is not set';
  return null;
}

async function waitForRegistration(worker) {
  const count = 'chrome.scripting.getRegisteredContentScripts().then((list) => list.length)';
  for (let tries = 0; tries < 100; tries++) {
    if (await worker.evaluate(count)) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('the worker registered no content script');
}

/** computed: the variant changes computed colours. The Chrome flag does not, it repaints. */
export async function openVariant(variant, { extension = EXTENSION, ...options } = {}) {
  if (variant === 'flag') {
    return { ...(await launchBrowser({ args: [FORCE_DARK], ...options })), variant };
  }
  if (variant === 'none') return { ...(await launchBrowser(options)), variant, computed: true };
  if (variant === 'reference') {
    const sheets = new WeakMap();
    return {
      ...(await launchBrowser(options)),
      variant,
      computed: true,
      beforeLoad: (page) => void sheets.set(page, watchSheets(page)),
      afterLoad: async (page) => applyReference(page, await sheets.get(page)()),
    };
  }
  if (variant === 'darkreader') {
    const browser = await launchWithExtension({
      extension: path.resolve(process.env.DR_EXT),
      ...options,
    });
    await browser.context.waitForEvent('page', { timeout: 2500 }).catch(() => {}); // its welcome page
    return { ...browser, variant, computed: true, pause: 1500 };
  }
  const browser = await launchWithExtension({ extension, ...options });
  try {
    await waitForRegistration(browser.worker);
  } catch (error) {
    await browser.close();
    throw error;
  }
  return { ...browser, variant, computed: true, engine: true };
}

export const chromiumVersion = (browser) => browser.context.browser()?.version() ?? 'unknown';

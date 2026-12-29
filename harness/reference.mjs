// The reference engine of the spike as a stand-in for the real one: it runs once, after the page has loaded.
import fs from 'node:fs';
import path from 'node:path';
import { buildSync } from 'esbuild';

const ROOT = path.resolve(import.meta.dirname, '..');
const FILE = path.join(ROOT, 'research/spike/ref-engine.js');

const COLOURS = `import { cssForm } from './src/core/color/css-form.ts';
import { DEFAULTS, transform } from './src/core/color/roles.ts';
const P = { ...DEFAULTS, ...window.__dmParamOverride };
const each = (make) => Object.fromEntries(['bg', 'fg', 'bd'].map((role) => [role, make(role)]));
export const roles = each((role) => (color) => transform(role, color, P, role === 'bd' ? color[3] : 1));
export const forms = each((role) => (text) => cssForm(role, text, P, role === 'bd'));`;
const PLACE = '  // ---------- literal colour parsing';

/**
 * The reference engine as one script. It says which rules are right, not which colours: what it
 * knows of those is older, so it gets the formulas of the product. Which surfaces stay because they
 * are faint is a rule, so only lines hear of an alpha. `change` sees its text first.
 */
export function referenceEngine(change = (text) => text) {
  const parts = change(fs.readFileSync(FILE, 'utf8')).split(PLACE);
  if (parts.length !== 2) throw new Error(`"${PLACE}" is not once in ${FILE}`);
  const { outputFiles } = buildSync({
    stdin: { contents: COLOURS, resolveDir: ROOT, loader: 'ts' },
    bundle: true,
    format: 'iife',
    globalName: 'okdarkColours',
    write: false,
  });
  const use = 'Object.assign(ROLE, okdarkColours.roles);Object.assign(RCS, okdarkColours.forms);';
  return `${outputFiles[0].text}\n${parts.join(`${use}\n${PLACE}`)}`;
}

/** Texts of the style sheets the browser itself loads, each with the origins its request went through. */
export function watchSheets(page) {
  const reads = [];
  page.on('response', (response) => {
    if (response.request().resourceType() !== 'stylesheet' || !response.ok()) return;
    const origins = [];
    for (let hop = response.request(); hop; hop = hop.redirectedFrom()) {
      origins.push(new URL(hop.url()).origin);
    }
    const isInFrame = response.frame() !== page.mainFrame();
    // a worker of the page can answer with whatever it likes, also with a sheet of another origin
    if (response.fromServiceWorker()) origins.push('service worker');
    reads.push(
      response.text().then(
        (css) => ({ href: response.url(), css, origins, isInFrame }),
        () => null,
      ),
    );
  });
  return async () => (await Promise.all(reads)).filter(Boolean);
}

/** The texts that a page of this origin can read by itself. readable: addresses whose rules it can read. */
export const ownSheets = (sheets, origin, readable) =>
  sheets
    .filter(({ origins }) => origin !== 'null' && origins.every((hop) => hop === origin))
    .filter(({ href }) => readable.includes(href))
    .map(({ href, css }) => ({ href, css }));

/** Runs in the page: addresses of its style sheets, without those whose cssRules throws. */
function readableSheets() {
  const readable = new Map();
  const visit = (sheet) => {
    let rules = null;
    try {
      rules = sheet.cssRules;
    } catch {
      // not for the page to read
    }
    readable.set(sheet.href, (readable.get(sheet.href) ?? true) && !!rules);
    for (const rule of rules ?? []) if (rule.styleSheet) visit(rule.styleSheet);
  };
  const roots = [document];
  for (const root of roots) {
    for (const sheet of root.styleSheets) visit(sheet);
    for (const el of root.querySelectorAll('*')) if (el.shadowRoot) roots.push(el.shadowRoot);
  }
  return [...readable].filter(([href, can]) => href && can).map(([href]) => href);
}

/**
 * For a page that is not ours. The engine runs in an isolated world of the main frame, where page
 * script cannot replace its functions. That hides no text: the mirrors are adopted by the document,
 * and page script can read them there. So the engine gets only texts that the page can read anyway:
 * of its own origin, not answered by a service worker, with rules that do not throw (pitfall P43).
 * Every other sheet counts as blocked, their number is part of the result.
 */
export async function applyIsolated(page, sheets, { engine = referenceEngine(), params } = {}) {
  const cdp = await page.context().newCDPSession(page);
  const { frameTree } = await cdp.send('Page.getFrameTree');
  const { origin } = new URL(frameTree.frame.url);
  const { executionContextId: contextId } = await cdp.send('Page.createIsolatedWorld', {
    frameId: frameTree.frame.id,
    worldName: 'okdark-reference',
  });
  const run = async (code) => {
    const expression = `if (location.origin !== ${JSON.stringify(origin)}) throw new Error('the page has moved on');
    ${code}`;
    const { result, exceptionDetails: failure } = await cdp.send('Runtime.evaluate', {
      expression,
      contextId,
      returnByValue: true,
    });
    if (failure) throw new Error(failure.exception?.description ?? failure.text);
    return result.value;
  };
  try {
    const own = ownSheets(sheets, origin, await run(`(${readableSheets})()`));
    const result = await run(`window.__dmParamOverride = ${JSON.stringify(params ?? {})};
    ${engine}\n;window.__dmApply(${JSON.stringify(own)})`);
    return { ...result, blocked: sheets.length - own.length };
  } finally {
    await cdp.detach();
  }
}

/** Runs the engine in every frame of the page. Gives its counters in the shape of the engine status. */
export async function applyReference(page, sheets, { engine = referenceEngine(), params } = {}) {
  const counts = { failed: 0, lost: 0, unscoped: 0, unclosed: 0, asked: 0, rules: 0, errors: 0 };
  const notes = [];
  for (const frame of page.frames()) {
    try {
      await frame.evaluate((p) => void (window.__dmParamOverride = p), params);
      await frame.evaluate(`${engine}\n;0`);
      const result = await frame.evaluate((texts) => {
        for (const root of window.__roots ?? []) {
          if (root.mode !== 'closed') continue;
          Object.defineProperty(root.host, 'shadowRoot', { value: root, configurable: true });
        }
        const done = window.__dmApply(texts);
        for (const root of window.__roots ?? []) {
          if (root.mode === 'closed') delete root.host.shadowRoot;
        }
        return done;
      }, sheets);
      counts.failed += result.blocked.length;
      counts.errors += result.errors.length;
      for (const name of ['lost', 'unscoped', 'unclosed', 'asked', 'rules']) {
        counts[name] += result.stats[name];
      }
      notes.push(...result.errors, ...result.blocked.map((href) => `blocked ${href}`));
    } catch (error) {
      if (frame === page.mainFrame()) throw error;
      notes.push(`frame ${frame.url()}: ${error.message.split('\n')[0]}`);
    }
  }
  return { counts, notes };
}

import { browser, type Browser } from 'wxt/browser';
import { EVERYWHERE, patternsFor, type Patterns } from '../core/settings/patterns.ts';
import type { Settings } from '../core/settings/schema.ts';

type Script = Browser.scripting.RegisteredContentScript;

const FILES = [
  { id: 'hook', js: ['hook.js'], world: 'MAIN' },
  { id: 'engine', js: ['engine.js'], world: 'ISOLATED' },
] as const;

// Always complete: an update that leaves persistAcrossSessions out resets it to false.
const scriptsFor = (patterns: Patterns): Script[] =>
  FILES.map(({ id, js, world }) => ({
    id,
    js: [...js],
    world,
    ...patterns,
    runAt: 'document_start',
    allFrames: true,
    matchOriginAsFallback: true,
    persistAcrossSessions: true,
  }));

/** Two registrations that do the same have the same key. Chrome gives patterns back in its own order. */
const keyOf = (script: Script) =>
  JSON.stringify([
    [script.id, script.js, script.world, script.runAt],
    [script.allFrames, script.matchOriginAsFallback, script.persistAcrossSessions],
    [...(script.matches ?? [])].sort(),
    [...(script.excludeMatches ?? [])].sort(),
  ]);

async function apply(patterns: Patterns): Promise<void> {
  const registered = await browser.scripting.getRegisteredContentScripts();
  if (!patterns.matches.length) {
    if (registered.length) await browser.scripting.unregisterContentScripts();
    return;
  }
  const known = new Map(registered.map((script) => [script.id, keyOf(script)]));
  const wanted = scriptsFor(patterns);
  const changed = wanted
    .filter(({ id }) => known.has(id))
    .filter((s) => known.get(s.id) !== keyOf(s));
  const missing = wanted.filter(({ id }) => !known.has(id));
  if (changed.length) await browser.scripting.updateContentScripts(changed);
  if (missing.length) await browser.scripting.registerContentScripts(missing);
}

/** Registers both content scripts for the sites that are on (docs/ARCHITECTURE.md section 4). */
export async function register(settings: Settings): Promise<void> {
  try {
    await apply(patternsFor(settings));
  } catch (error) {
    console.error('okdark: the site list cannot be registered, the gate decides alone', error);
    await apply(EVERYWHERE);
  }
}

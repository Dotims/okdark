import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Browser, BrowserContextOptions, Page } from '@playwright/test';
import { build, type Plugin } from 'esbuild';
import { referenceEngine } from '../../harness/reference.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const PRODUCT = 'tests/browser/inject.ts';
const REFERENCE = 'research/spike/ref-engine.js';

// OKDARK_ENGINE: unset for the product, "ref" for the reference engine, or the path of any other script
const choice = process.env.OKDARK_ENGINE || 'product';
export const ENGINE = choice === 'product' ? 'product' : choice === 'ref' ? 'reference' : 'file';

/** A change of an engine: in `file`, the text `from` (there exactly once) becomes `to`. */
export type Mutant = { name: string; file: string; from: string; to: string };

const read = (file: string) => fs.readFileSync(path.resolve(ROOT, file), 'utf8');

/** A text with the change of a mutant. Throws unless what it changes is there exactly once. */
function changed(text: string, { name, file, from, to }: Mutant): string {
  const parts = text.split(from);
  if (parts.length === 2) return parts.join(to);
  throw new Error(`mutant "${name}": its text is ${parts.length - 1} times in ${file}, not once`);
}

/** Replaces one text while the file is loaded. */
function replaceText(mutant: Mutant): Plugin {
  const { name, file } = mutant;
  return {
    name: 'mutant',
    setup(pluginBuild) {
      let loaded = false;
      pluginBuild.onLoad({ filter: /\.[jt]s$/ }, (args) => {
        if (args.path !== path.resolve(ROOT, file)) return undefined;
        loaded = true;
        const contents = changed(read(file), mutant);
        return { contents, loader: file.endsWith('.ts') ? 'ts' : 'js' };
      });
      pluginBuild.onEnd((result) => {
        if (loaded || result.errors.length) return undefined;
        return { errors: [{ text: `mutant "${name}": ${file} is not part of the bundle` }] };
      });
    },
  };
}

/** One script for the page from an entry file, with one text replaced for a mutant. */
export async function bundle(entry: string, mutant?: Mutant): Promise<string> {
  if (!fs.existsSync(path.resolve(ROOT, entry))) {
    throw new Error(
      `${entry} does not exist, so there is no product engine to test (M2 task 13). OKDARK_ENGINE=ref runs the reference engine.`,
    );
  }
  const result = await build({
    absWorkingDir: ROOT,
    entryPoints: [entry],
    bundle: true,
    format: 'iife',
    define: { __PROBE__: 'false' },
    write: false,
    logLevel: 'silent',
    plugins: mutant ? [replaceText(mutant)] : [],
  });
  return result.outputFiles[0]!.text;
}

export const referenceSource = (mutant?: Mutant) =>
  referenceEngine((text: string) => (mutant ? changed(text, mutant) : text));

let source: Promise<string> | undefined;
/** The engine under test, as one script for the page. */
export const engineSource = () =>
  (source ??= {
    product: () => bundle(PRODUCT),
    reference: async () => referenceSource(),
    file: async () => read(choice),
  }[ENGINE]());

/** The engine that holds the file of the mutant, with that one text replaced. */
export const mutantSource = async (mutant: Mutant) =>
  mutant.file === REFERENCE ? referenceSource(mutant) : bundle(PRODUCT, mutant);

export const pageUrl = (name: string) =>
  pathToFileURL(path.join(ROOT, 'tests/browser/pages', name)).href;

/** Loads a test page, evaluates an engine in it and applies it. */
export async function applyTo(page: Page, name: string, engine: string): Promise<DmApplied> {
  await page.goto(pageUrl(name));
  await page.evaluate(engine);
  return page.evaluate(() => window.__dmApply([]));
}

const PAGES = Math.max(2, Math.min(6, Math.floor(os.availableParallelism() / 2)));

/** Runs the same work on several pages of one browser at a time. Each page has a process of its own. */
export async function onPages<T>(
  browser: Browser,
  options: BrowserContextOptions,
  work: (page: Page, index: number, count: number) => Promise<T>,
): Promise<T[]> {
  const context = await browser.newContext(options);
  try {
    const pages = await Promise.all(Array.from({ length: PAGES }, () => context.newPage()));
    return await Promise.all(pages.map((page, index) => work(page, index, PAGES)));
  } finally {
    await context.close();
  }
}

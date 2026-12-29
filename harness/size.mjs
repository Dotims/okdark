// pnpm size: the built engine and hook against the budgets of docs/PLAN.md section 9.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { BUDGETS } from './config.mjs';

export const RELEASE = path.resolve(import.meta.dirname, '../.output/chrome-mv3');

/** Bytes and gzipped bytes of both scripts, null for one that is not built. */
export const sizesOf = (extension) =>
  Object.entries({ 'engine.js': BUDGETS.engine, 'hook.js': BUDGETS.hook }).map(([file, limit]) => {
    const full = path.join(extension, file);
    if (!fs.existsSync(full)) return { file, limit, bytes: null };
    const code = fs.readFileSync(full);
    return { file, limit, bytes: code.length, zipped: gzipSync(code).length };
  });

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const { file, limit, bytes, zipped } of sizesOf(RELEASE)) {
    if (bytes === null) {
      console.log(`${file}: not yet`);
      continue;
    }
    const over = bytes > limit;
    if (over) process.exitCode = 1;
    console.log(
      `${file}: ${bytes} bytes of ${limit} (${zipped} gzipped)${over ? ' OVER BUDGET' : ''}`,
    );
  }
}

// pnpm size: the built engine and hook against the budgets of docs/PLAN.md section 9.
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

const out = path.resolve(import.meta.dirname, '../.output/chrome-mv3');
const budgets = { 'engine.js': 30 * 1024, 'hook.js': 2 * 1024 };
let failed = false;

for (const [file, limit] of Object.entries(budgets)) {
  const full = path.join(out, file);
  if (!fs.existsSync(full)) {
    console.log(`${file}: not yet`);
    continue;
  }
  const code = fs.readFileSync(full);
  const over = code.length > limit;
  failed ||= over;
  console.log(
    `${file}: ${code.length} bytes of ${limit} (${gzipSync(code).length} gzipped)${over ? ' OVER BUDGET' : ''}`,
  );
}
process.exit(failed ? 1 : 0);

// pnpm e2e: builds the test version of the extension, runs the specs that need it, then scores the fixtures.
//   pnpm e2e F20 F21      score these fixtures only, no specs. Options of score.mjs work too
//   pnpm e2e smoke        run these specs only, no scoring. Options of Playwright work too
//   OKDARK_EXT=<folder>   take this unpacked extension, made with OKDARK_PROBE=1, and build nothing
import { spawnSync } from 'node:child_process';

const args = process.argv.slice(2);
const forScore = /^(F\d+|--(variants|judge|milestone|run|visits|as|update-baseline)\b)/;
const scoreArgs = args.filter((arg) => forScore.test(arg));
const specArgs = args.filter((arg) => !forScore.test(arg));

const step = (command, list, env = {}) =>
  spawnSync(command, list, { stdio: 'inherit', env: { ...process.env, ...env } }).status === 0;

let ok =
  !!process.env.OKDARK_EXT || step('pnpm', ['--silent', 'run', 'build'], { OKDARK_PROBE: '1' });
if (ok) {
  if (specArgs.length || !scoreArgs.length) {
    ok = step('pnpm', ['exec', 'playwright', 'test', '--project=e2e', ...specArgs]);
  }
  if (scoreArgs.length || !specArgs.length) {
    ok = step(process.execPath, ['harness/score.mjs', ...scoreArgs]) && ok;
  }
}
process.exit(ok ? 0 : 1);

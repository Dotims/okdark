// pnpm e2e: builds the test version of the extension and runs the tests that need it.
import { spawnSync } from 'node:child_process';

const step = (command, args, env = {}) =>
  spawnSync(command, args, { stdio: 'inherit', env: { ...process.env, ...env } }).status === 0;

const ok =
  step('pnpm', ['--silent', 'run', 'build'], { OKDARK_PROBE: '1' }) &&
  step('pnpm', ['exec', 'playwright', 'test', '--project=e2e', ...process.argv.slice(2)]);
process.exit(ok ? 0 : 1);

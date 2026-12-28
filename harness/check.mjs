// pnpm check: the independent checks side by side, then the build and the size of what it made.
import { spawn } from 'node:child_process';

const run = (name) =>
  new Promise((resolve) => {
    const start = performance.now();
    const child = spawn('pnpm', ['--silent', 'run', name], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    child.on('close', (code) => {
      const seconds = ((performance.now() - start) / 1000).toFixed(1);
      console.log(`${code === 0 ? 'ok  ' : 'FAIL'} ${name} (${seconds} s)`);
      if (code !== 0 || name === 'size') console.log(out.trimEnd());
      resolve(code === 0);
    });
  });

const first = await Promise.all(['typecheck', 'lint', 'format:check', 'test'].map(run));
const built = await run('build');
const sized = built && (await run('size'));
process.exit([...first, built, sized].every(Boolean) ? 0 : 1);

// pnpm release: makes the package for the store, looks at what is in it, and tries it unpacked in a
// browser of its own. Nothing is sent anywhere.
//   --no-try   only make it and look at it
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { inflateRawSync } from 'node:zlib';
import pkg from '../package.json' with { type: 'json' };

const file = path.resolve(import.meta.dirname, `../.output/${pkg.name}-${pkg.version}-chrome.zip`);
const PERMISSIONS = ['declarativeContent', 'scripting', 'storage', 'unlimitedStorage'];
const KINDS = /\.(?:js|css|html|json|png|woff2|txt)$/;

const step = (command, args, env = {}) =>
  spawnSync(command, args, { stdio: 'inherit', env: { ...process.env, ...env } }).status === 0;

/** The files of a zip archive by name, from the list at its end. */
function unpacked(zip) {
  const files = new Map();
  const end = zip.lastIndexOf('PK\x05\x06', undefined, 'latin1');
  let at = zip.readUInt32LE(end + 16);
  for (let left = zip.readUInt16LE(end + 10); left > 0; left--) {
    const [size, nameLength] = [zip.readUInt32LE(at + 20), zip.readUInt16LE(at + 28)];
    const local = zip.readUInt32LE(at + 42);
    const name = zip.toString('utf8', at + 46, at + 46 + nameLength);
    const from = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const packed = zip.subarray(from, from + size);
    files.set(name, zip.readUInt16LE(at + 10) ? inflateRawSync(packed) : packed);
    at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
  }
  return files;
}

/** What must not be in a package. */
function problemsOf(files) {
  const problems = [];
  const manifest = JSON.parse(files.get('manifest.json')?.toString() ?? '{}');
  if (manifest.version !== pkg.version) problems.push(`the manifest says ${manifest.version}`);
  if (String([...(manifest.permissions ?? [])].sort()) !== String(PERMISSIONS)) {
    problems.push(`permissions: ${manifest.permissions}`);
  }
  for (const [name, bytes] of files) {
    if (!KINDS.test(name) || /(?:^|\/)\.|^\//.test(name))
      problems.push(`${name} is no file of ours`);
    if (!/\.(?:js|css|html)$/.test(name)) continue;
    const text = bytes.toString();
    if (text.includes('okdark:probe')) problems.push(`${name} is of a test build`);
    if (/sourceMappingURL/.test(text)) problems.push(`${name} names a source map`);
    if (/<script[^>]+src="?https?:|import\(["'`]https?:/i.test(text)) {
      problems.push(`${name} loads code from somewhere else`);
    }
    if (/^(?:engine|hook|background)\.js$/.test(name) && /\beval\(|new Function\(/.test(text)) {
      problems.push(`${name} makes code from text`);
    }
  }
  return problems;
}

fs.rmSync(file, { force: true });
if (!step('pnpm', ['--silent', 'run', 'zip'], { OKDARK_PROBE: '' })) process.exit(1);
const files = unpacked(fs.readFileSync(file));
const problems = problemsOf(files);
const size = [...files.values()].reduce((sum, bytes) => sum + bytes.length, 0);
console.log(`${file}\n${files.size} files, ${fs.statSync(file).size} bytes, ${size} unpacked`);
for (const problem of problems) console.log(`FAIL ${problem}`);

let isGood = !problems.length;
if (isGood && !process.argv.includes('--no-try')) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'okdark-release-'));
  try {
    for (const [name, bytes] of files) {
      fs.mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
      fs.writeFileSync(path.join(folder, name), bytes);
    }
    const specs = ['exec', 'playwright', 'test', '--project=e2e', 'tests/e2e/smoke.spec.ts'];
    isGood = step('pnpm', specs, { OKDARK_EXT: folder });
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}
process.exit(isGood ? 0 : 1);

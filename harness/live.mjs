// pnpm live: builds the extension into the folder that the owner's own Chrome has loaded it from.
// That copy looks at its manifest on disk and reloads itself when it finds another version there.
//   OKDARK_LIVE=<folder>   another folder than ~/.local/share/okdark
//   --no-build             take the build that is there
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const from = path.resolve(import.meta.dirname, '../.output/chrome-mv3');
const to = path.resolve(process.env.OKDARK_LIVE ?? path.join(os.homedir(), '.local/share/okdark'));

const WATCH = `
;(() => {
  let last = 0;
  const look = async () => {
    if (Date.now() - last < 3000) return;
    last = Date.now();
    const onDisk = await (await fetch('/manifest.json')).json();
    if (onDisk.version !== chrome.runtime.getManifest().version) chrome.runtime.reload();
  };
  const again = () => void look().catch(() => {});
  chrome.tabs.onUpdated.addListener(again);
  chrome.tabs.onActivated.addListener(again);
  again();
})();
`;

/** Chrome makes the id of an unpacked extension from its folder. */
const idOf = (folder) =>
  createHash('sha256')
    .update(folder)
    .digest('hex')
    .slice(0, 32)
    .replace(/./g, (digit) => String.fromCharCode(97 + parseInt(digit, 16)));

/** Every build needs its own: with the same version Chrome keeps the old service worker. */
function versionNow(base) {
  const now = new Date();
  const day = (now.getMonth() + 1) * 100 + now.getDate();
  return `${base.split('.').slice(0, 2).join('.')}.${day}.${now.getHours() * 100 + now.getMinutes()}`;
}

const filesOf = (folder) =>
  fs
    .readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(folder, path.join(entry.parentPath, entry.name)));

if (!process.argv.includes('--no-build')) {
  const env = { ...process.env, OKDARK_PROBE: '' };
  const { status } = spawnSync('pnpm', ['--silent', 'run', 'build'], { stdio: 'inherit', env });
  if (status !== 0) process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(path.join(from, 'manifest.json'), 'utf8'));
manifest.version = versionNow(manifest.version);
const files = filesOf(from).filter((file) => file !== 'manifest.json');
for (const file of files) {
  fs.mkdirSync(path.dirname(path.join(to, file)), { recursive: true });
  fs.copyFileSync(path.join(from, file), path.join(to, file));
}
fs.appendFileSync(path.join(to, manifest.background.service_worker), WATCH);

// last and at once: a new version here is the sign to reload
fs.writeFileSync(path.join(to, 'manifest.json.new'), JSON.stringify(manifest, null, 2));
fs.renameSync(path.join(to, 'manifest.json.new'), path.join(to, 'manifest.json'));
for (const file of filesOf(to)) {
  if (file !== 'manifest.json' && !files.includes(file)) fs.rmSync(path.join(to, file));
}
console.log(`okdark ${manifest.version} in ${to}, id ${idOf(to)}`);

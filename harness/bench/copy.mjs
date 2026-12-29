// A copy of a built extension with something changed in it: for the profile, and for the controls of the bench.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** `change` gets the text of a file and gives the new one. */
export function copyOf(extension, file, change) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'okdark-copy-'));
  fs.cpSync(extension, folder, { recursive: true });
  const full = path.join(folder, file);
  fs.writeFileSync(full, change(fs.readFileSync(full, 'utf8')));
  return { folder, remove: () => fs.rmSync(folder, { recursive: true, force: true }) };
}

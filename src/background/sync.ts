import { showIcons } from './icon.ts';
import { register } from './registration.ts';
import { serial } from './serial.ts';
import { readSettings } from './settings.ts';

const next = serial();
let waiting: Promise<void> | undefined;

/** Brings registration and toolbar icon in line with the stored settings. Calls that wait are one run. */
export function sync(): Promise<void> {
  waiting ??= next(async () => {
    waiting = undefined;
    const settings = await readSettings();
    await register(settings);
    await showIcons(settings).catch((error) => console.error('okdark: no toolbar icons', error));
  });
  return waiting;
}

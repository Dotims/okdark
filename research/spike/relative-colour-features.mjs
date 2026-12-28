import { chromium, CHROME, SPIKE } from './_env.mjs';
const bin = process.argv[2] && process.argv[2] !== '-' ? process.argv[2] : CHROME;
const b = await chromium.launch({ executablePath: bin, headless: true, args: ['--mute-audio'] });
const p = await b.newPage();
await p.goto('file://' + SPIKE + '/relative-colour-features.html');
const r = await p.evaluate(() => window.__r());
for (const [k, v] of Object.entries(r)) console.log(k.padEnd(12), v);
await b.close();

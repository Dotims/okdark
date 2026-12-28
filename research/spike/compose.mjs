import fs from 'fs';
import { chromium, CHROME } from './_env.mjs';
const dir = process.argv[2]; const out = process.argv[3];
fs.mkdirSync(out, { recursive: true });
const files = fs.readdirSync(dir).filter(f => f.endsWith('.png'));
const sites = [...new Set(files.map(f => f.replace(/__(orig|poc|dr|native)\.png$/, '')))];
const b = await chromium.launch({ executablePath: CHROME, headless: true });
const p = await b.newPage({ viewport: { width: 1600, height: 1170 } });
for (const s of sites) {
  const cell = (m, label) => fs.existsSync(`${dir}/${s}__${m}.png`) ? `<figure><figcaption>${label}</figcaption><img src="file://${dir}/${s}__${m}.png"></figure>` : `<figure><figcaption>${label}: missing</figcaption></figure>`;
  fs.writeFileSync(`${out}/_tmp.html`, `<!doctype html><style>body{margin:0;background:#333;font:600 16px sans-serif;color:#fff;display:grid;grid-template-columns:1fr 1fr;gap:6px;padding:6px}figure{margin:0;position:relative}img{width:100%;display:block}figcaption{position:absolute;left:0;top:0;background:#000c;padding:4px 10px;border-bottom-right-radius:6px}</style>${cell('orig', 'ORIGINAL')}${cell('dr', 'DARK READER 4.9.138')}${cell('native', 'CHROME BUILT-IN (flag)')}${cell('poc', 'REFERENCE ENGINE (this repo)')}`);
  await p.goto(`file://${out}/_tmp.html`);
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${out}/${s}.jpg`, type: 'jpeg', quality: 80 });
}
await b.close(); console.log(sites.join('\n'));

// Converts screenshots to JPEG for research/evidence. usage: node tojpg.mjs <in.png> <out.jpg> [<in.png> <out.jpg> ...]
import fs from 'fs';
import { chromium, CHROME } from './_env.mjs';
const pairs = process.argv.slice(2);
const b = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--mute-audio'] });
const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
for (let i = 0; i < pairs.length; i += 2) {
  await p.setContent(`<body style="margin:0"><img src="data:image/png;base64,${fs.readFileSync(pairs[i]).toString('base64')}" style="display:block">`);
  await p.waitForTimeout(150);
  await p.screenshot({ path: pairs[i + 1], type: 'jpeg', quality: 82 });
}
await b.close();
console.log('converted', pairs.length / 2);

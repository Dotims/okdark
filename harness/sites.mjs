// Real sites without and with the extension (docs/TESTING.md section 10). It reports, it never fails a run.
// usage: node harness/sites.mjs [url ...] [--variants=none,okdark,flag,darkreader]
//   without a url it takes the list in harness/sites.local.json: ["https://example.org/", ...]
// It drives the built extension and nothing else: it fetches no URL itself and hands no text to page script.
// "mirrors: text/time": their text against that of the page's own style sheets, and the time to write them against
// the time to parse those (docs/TESTING.md section 8).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTime, ratiosOf, watchTexts } from './bench/source.mjs';
import { engineSettled, screenshotWithoutText, watchProcessor } from './capture.mjs';
import { VARIANTS } from './config.mjs';
import { audit, compareAudits, countAudit } from './evaluate.mjs';
import { measureFrame } from './page.mjs';
import { decode, lightShare } from './pixels.mjs';
import { composePicture } from './report.mjs';
import { printColumns, printFailure } from './terminal.mjs';
import { missing, openVariant } from './variants.mjs';

const OUT = path.join(import.meta.dirname, 'out/sites');
const LIST = path.join(import.meta.dirname, 'sites.local.json');
const VIEWPORT = { width: 1280, height: 900 };
const AFTER_LOAD = 1500;
/** So long the texts of the style sheets are waited for. */
const PATIENCE = 10_000;

const BOT_CHECK =
  /just a moment|verify(?:ing)? (?:that )?you are (?:a )?human|are you a robot|not a robot|unusual traffic|access denied|attention required|enable javascript and cookies to continue|pardon our interruption|request blocked/i;

const slug = (url) =>
  url
    .replace(/^https?:\/\//, '')
    .replace(/[^a-z0-9]+/gi, '_')
    .slice(0, 60);

/**
 * Notes what the 2 ratios of a page need. Gives the function that works them out. The texts are parsed in a blank page:
 * no script of a page gets one.
 */
async function watchCost(context, page) {
  const features = [{ name: 'prefers-color-scheme', value: 'light' }];
  const [texts, share] = [watchTexts(page), await watchProcessor(context, page, { features })];
  return async (engine) => {
    const { linked, inline } = await texts();
    const own = [...linked, ...inline];
    return ratiosOf({ ...engine, share: await share() }, own, await parseTime(context, own));
  };
}

/** One page in one column: numbers and a picture, or the reason why there are none. */
async function visit(browser, url) {
  const page = await browser.context.newPage();
  try {
    await page.setViewportSize(VIEWPORT);
    await page.emulateMedia({ colorScheme: 'light' });
    const costOf = browser.engine ? await watchCost(browser.context, page) : null;
    const response = await page.goto(url, { waitUntil: 'load', timeout: 45000 }).catch((error) => {
      // a page that never finishes loading still has something to show
      if (error.name !== 'TimeoutError') throw error;
    });
    await page.waitForTimeout(AFTER_LOAD);
    const engine = browser.engine ? await engineSettled(page) : null;
    const { title, text } = await page.evaluate(() => ({
      title: document.title,
      text: (document.body?.innerText ?? '').slice(0, 2000),
    }));
    const status = response?.status() ?? 0;
    const blocked = BOT_CHECK.test(`${title}\n${text}`) || [401, 403, 429, 503].includes(status);
    const png = await page.screenshot();
    if (blocked) return { png, blocked: `blocked (${status || 'no status'})` };
    const { samples, masks } = await page.evaluate(measureFrame, { probes: [] });
    const bare = await screenshotWithoutText(await browser.context.newCDPSession(page));
    // the same place on a page that changed between two visits is not the same text
    const rows = audit(
      samples.map((sample) => ({ ...sample, key: `${sample.key} ${sample.text}` })),
      decode(bare),
    );
    // a style sheet can begin and never end
    const cost = engine && (await Promise.race([costOf(engine), page.waitForTimeout(PATIENCE)]));
    return { png, engine, cost, rows, light: lightShare(decode(png), masks) };
  } catch (error) {
    return { blocked: error.message.split('\n')[0].slice(0, 80) };
  } finally {
    await page.close();
  }
}

const percent = (share) => `${(share * 100).toFixed(1)}%`;

/** What the engine says about its own work, in the words of its probe. */
const workOf = (engine) =>
  engine
    ? Object.entries(engine.work)
        .map(([name, value]) => `${name} ${Math.round(value * 10) / 10}`)
        .join(', ')
    : '-';

function describe(url, variant, shot, original) {
  if (!shot) return [url, VARIANTS[variant], 'not run'];
  if (shot.blocked) return [url, VARIANTS[variant], shot.blocked];
  const { samples, under45, under3 } = countAudit(shot.rows);
  const compared = variant !== 'none' && variant !== 'flag' && original?.rows;
  const worse = compared ? compareAudits(original.rows, shot.rows).worse : '-';
  const contrast = variant === 'flag' ? '-' : `${under45}/${under3}/${worse} of ${samples}`;
  const counts = shot.engine?.status.counts;
  const missed = counts
    ? ['failed', 'lost', 'unscoped'].map((name) => counts[name] ?? '-').join('/')
    : '-';
  const { text, time } = shot.cost ?? {};
  const cost = shot.cost ? [text, time].map((ratio) => ratio.toFixed(2)).join('/') : '-';
  const cells = [percent(shot.light), contrast, missed, cost, workOf(shot.engine)];
  return [url, VARIANTS[variant], ...cells];
}

export async function visitSites(urls, variants, log = console.log) {
  fs.mkdirSync(OUT, { recursive: true });
  const shots = new Map(urls.map((url) => [url, {}]));
  const present = variants.filter((variant) => {
    const why = missing(variant);
    if (why) log(`${VARIANTS[variant]}: ${why}`);
    return !why;
  });
  // the original last: its browser also joins the pictures
  for (const variant of [...present.filter((v) => v !== 'none'), 'none']) {
    const options = { locale: 'pl-PL', serviceWorkers: 'block' };
    const browser = await openVariant(variant, options);
    try {
      for (const url of urls) shots.get(url)[variant] = await visit(browser, url);
      if (variant !== 'none') continue;
      for (const url of urls) {
        const list = present.map((v) => [v, shots.get(url)[v]?.png]).filter(([, png]) => png);
        if (!list.length) continue;
        const file = path.join(OUT, `${slug(url)}.jpg`);
        fs.writeFileSync(file, await composePicture(browser.context, list, VIEWPORT));
        shots.get(url).picture = file;
      }
    } finally {
      await browser.close();
    }
  }
  const rows = urls.flatMap((url) =>
    present.map((variant) => describe(url, variant, shots.get(url)[variant], shots.get(url).none)),
  );
  const columns = [
    'light',
    'below 4.5/3/worse',
    'failed/lost/unscoped',
    'mirrors: text/time',
    'work',
  ];
  printColumns([['page', 'column', ...columns], ...rows], { log });
  for (const url of urls) if (shots.get(url).picture) log(shots.get(url).picture);
  return rows;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const option = args.find((arg) => arg.startsWith('--variants='));
  const variants = option ? option.slice('--variants='.length).split(',') : ['none', 'okdark'];
  // the stand-in needs style sheet texts from the outside, which this tool must never hand over
  const known = Object.keys(VARIANTS).filter((variant) => variant !== 'reference');
  for (const variant of variants) {
    if (!known.includes(variant)) throw new Error(`no column ${variant}: ${known.join(', ')}`);
  }
  let urls = args.filter((arg) => !arg.startsWith('--'));
  if (!urls.length && fs.existsSync(LIST)) urls = JSON.parse(fs.readFileSync(LIST, 'utf8'));
  if (urls.length) await visitSites(urls, variants).catch(printFailure);
  else console.log(`no pages: give a URL or write a list of URLs to ${LIST}`);
}

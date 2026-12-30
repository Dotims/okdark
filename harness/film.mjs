// Makes the film of README.md: the popup at work on a page of the test set, and one still of it.
// Page and popup are photographed as they are, and put together under a drawn toolbar and pointer.
// usage: node harness/film.mjs [folder]   (after a build for tests: OKDARK_PROBE=1 pnpm exec wxt build)
// It needs ffmpeg with libwebp.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { engineSettled } from './capture.mjs';
import { launchWithExtension } from './extension.mjs';
import { startServers } from './server.mjs';

const OUT = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, '../docs'));
const ICONS = path.join(import.meta.dirname, '../public');
const HOST = 'ridge.example';
const FIXTURE = 'F22-gradients/';

const SCALE = 2;
const PAGE = { width: 900, height: 520 };
const BAR = 44;
const POPUP = { left: 548, top: BAR + 4 };

/** How long a frame stays, in ms: while the popup moves, and while the pointer does. */
const FRAME = 20;
const STEP = 40;
/** The popup moves that much slower while it is photographed. */
const SLOW = 25;
/** From a click to the page in its new colours, in frames of the popup. */
const PAGE_LAG = 4;

/** What is clicked, and how long it is looked at afterwards. */
const CLICKS = [
  { on: '.words', name: 'dark', rest: 1500 },
  { on: '.band', name: 'black', rest: 1300 },
  { on: '.band', name: 'dark', rest: 700 },
  { on: '.words', name: 'light', rest: 1300 },
];

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const url = (png) => `data:image/png;base64,${png.toString('base64')}`;

async function openPages(browser, origin) {
  const { context, worker, id } = browser;
  await worker.evaluate(
    `chrome.storage.local.set({ settings: { sites: { '${HOST}': { mode: 'off' } } } })`,
  );
  const page = await context.newPage();
  await page.setViewportSize(PAGE);
  await page.goto(`http://${HOST}:${new URL(origin).port}/${FIXTURE}`, { waitUntil: 'load' });
  const tab = await worker.evaluate(
    'chrome.tabs.query({ active: true, lastFocusedWindow: true }).then(([tab]) => tab.id)',
  );
  const popup = await context.newPage();
  await popup.setViewportSize({ width: 340, height: 600 });
  await popup.goto(`chrome-extension://${id}/popup.html?tab=${tab}`);
  await popup.locator('.popup').waitFor();
  await wait(800);
  return { page, popup };
}

/** Clicks one thing after the other: [{ at, over, moves, page }], each a picture but `at`. */
async function photograph({ page, popup }) {
  const cdp = await popup.context().newCDPSession(popup);
  await cdp.send('Animation.enable');
  const speed = (playbackRate) => cdp.send('Animation.setPlaybackRate', { playbackRate });
  const box = await popup.locator('.popup').boundingBox();
  const shoot = async () => url(await popup.screenshot({ clip: box }));
  const isMoving = () =>
    popup.evaluate(() => document.getAnimations().some(({ playState }) => playState === 'running'));

  const first = { popup: await shoot(), page: url(await page.screenshot()), height: box.height };
  const takes = [];
  for (const { on, name, rest } of CLICKS) {
    const target = popup.locator(on).getByText(name, { exact: true });
    const { x, y, width, height } = await target.boundingBox();
    const at = [x + width / 2, y + height / 2];
    await popup.mouse.move(...at);
    await wait(300);
    const over = await shoot();
    await speed(1 / SLOW);
    const start = performance.now();
    await popup.mouse.click(...at);
    const moves = [];
    do {
      await wait(start + (moves.length + 1) * FRAME * SLOW - performance.now());
      moves.push(await shoot());
    } while (moves.length < 5 || (await isMoving()));
    await speed(1);
    await wait(300);
    await engineSettled(page);
    takes.push({ at, over, moves, page: url(await page.screenshot()), rest });
  }
  return { first, takes };
}

const POINTER = `<svg id="pointer" viewBox="0 0 20 28" width="20" height="28"><path d="M2 2v20l5-4.6 3.2 7.6 3.6-1.5-3.2-7.4H18z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
const icon = (folder) => url(fs.readFileSync(path.join(ICONS, folder, '48.png')));

/** The stage. put() says what is on it. */
const stage = (height) => `<!doctype html><meta charset="utf-8"><style>
  * { margin: 0; box-sizing: border-box }
  body { width: ${PAGE.width}px; height: ${PAGE.height + BAR}px; overflow: hidden; font: 13px/28px system-ui, sans-serif }
  .bar { height: ${BAR}px; padding: 8px 14px; display: flex; gap: 12px; background: #fff; border-bottom: 1px solid #d5d8dd }
  .bar p { flex: 1; padding-left: 14px; border-radius: 14px; background: #eceff3; color: #30343a }
  .bar span { width: 28px; height: 28px; padding: 4px; border-radius: 14px; background: #e3e6ea }
  .bar img { display: block; width: 20px; height: 20px }
  #page { display: block; width: ${PAGE.width}px; height: ${PAGE.height}px }
  #popup { position: absolute; left: ${POPUP.left}px; top: ${POPUP.top}px; width: 340px; height: ${height}px; border-radius: 10px; box-shadow: 0 0 0 1px rgb(128 128 128 / .32), 0 6px 22px rgb(0 0 0 / .34) }
  #pointer { position: absolute; left: 0; top: 0; filter: drop-shadow(0 1px 2px rgb(0 0 0 / .35)) }
</style>
<div class="bar"><p>${HOST}</p><span><img id="icon"></span></div>
<img id="page"><img id="popup">${POINTER}`;

/** Frames in order: what is to be seen, and for how long. `still`: the one with the page in the dark. */
function direct({ first, takes }) {
  const icons = { on: icon('icon'), off: icon('icon-off') };
  const frames = [];
  let still = 0;
  const now = {
    page: first.page,
    popup: first.popup,
    icon: icons.off,
    at: [250, 420],
    press: 1,
  };
  const add = (ms, change = {}) => frames.push({ ...Object.assign(now, change), ms });
  const home = now.at;
  /** The pointer goes there, fast at first, and slows down. */
  const go = (to, popupThere) => {
    const from = now.at;
    const count = 13;
    for (let i = 1; i <= count; i++) {
      const t = i / count;
      const eased = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
      const at = from.map((value, axis) => value + (to[axis] - value) * eased);
      add(STEP, { at, ...(i > count - 3 && popupThere ? { popup: popupThere } : {}) });
    }
  };
  add(900);
  for (const [i, take] of takes.entries()) {
    go(take.at, take.over);
    add(120);
    add(2 * STEP, { press: 0.88 });
    for (const [j, popup] of take.moves.entries()) {
      const isDone = j >= PAGE_LAG;
      add(FRAME, {
        popup,
        press: 1,
        ...(isDone ? { page: take.page, icon: i === takes.length - 1 ? icons.off : icons.on } : {}),
      });
    }
    add(take.rest);
    if (i === 0) still = frames.length - 1;
  }
  go(home, first.popup);
  return { frames, still };
}

async function put(context, material, folder) {
  const page = await context.newPage();
  await page.setViewportSize({ width: PAGE.width, height: PAGE.height + BAR });
  await page.setContent(stage(material.first.height));
  const { frames, still } = direct(material);
  const list = [];
  for (const [i, frame] of frames.entries()) {
    await page.evaluate(async ({ at, press, ...pictures }) => {
      const changed = Object.entries(pictures).flatMap(([id, src]) => {
        const image = document.getElementById(id);
        if (!image || image.src === src) return [];
        image.src = src;
        return [image.decode()];
      });
      document.getElementById('pointer').style.transform =
        `translate(${at[0]}px, ${at[1]}px) scale(${press})`;
      await Promise.all(changed);
    }, inPicture(frame));
    const file = path.join(folder, `frame-${i}.png`);
    await page.screenshot({ path: file });
    list.push({ file, ms: frame.ms });
  }
  return { list, still: list[still].file };
}

/** The pointer's place in the popup becomes one in the picture. The tip of the arrow is at 2, 2. */
const inPicture = ({ at: [x, y], ms: _ms, ...frame }) => ({
  ...frame,
  at: [POPUP.left + x - 2, POPUP.top + y - 2],
});

/** A picture that stays is there many times over. The film has it once. */
function encode(list, folder) {
  let i = 0;
  for (const { file, ms } of list) {
    for (let at = 0; at < ms; at += FRAME) fs.symlinkSync(file, path.join(folder, `${i++}.png`));
  }
  const film = path.join(OUT, 'popup.webp');
  const input = ['-framerate', 1000 / FRAME, '-i', path.join(folder, '%d.png')];
  const output = ['-c:v', 'libwebp_anim', '-quality', 88, '-compression_level', 6, '-loop', 0];
  execFileSync('ffmpeg', ['-v', 'error', '-y', ...input, ...output, film].map(String));
  return film;
}

const servers = await startServers({ ports: [0, 0] });
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'okdark-film-'));
try {
  const args = ['--host-resolver-rules=MAP *.example 127.0.0.1'];
  const browser = await launchWithExtension({
    args,
    deviceScaleFactor: SCALE,
    colorScheme: 'light',
  });
  try {
    const pages = await openPages(browser, servers.a);
    const { list, still } = await put(browser.context, await photograph(pages), folder);
    fs.copyFileSync(still, path.join(OUT, 'popup.png'));
    const film = encode(list, folder);
    const seconds = list.reduce((sum, { ms }) => sum + ms, 0) / 1000;
    const kilobytes = (fs.statSync(film).size / 1024).toFixed(0);
    console.log(`${film}, ${list.length} frames, ${seconds.toFixed(1)} s, ${kilobytes} KB`);
  } finally {
    await browser.close();
  }
} finally {
  await servers.close();
  fs.rmSync(folder, { recursive: true, force: true });
}

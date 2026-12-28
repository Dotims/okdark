# Testing and measuring

The product is "pages look right and nothing flashes". That cannot be unit tested alone, so the
project has a scoring harness that renders fixture pages and puts numbers on the result. Every
milestone ends with those numbers.

## 1. Machine rules (they come first)

- **Never open a visible browser window.** All browsers run headless. `wxt dev` opens a window by
  default: switch its automatic browser start off in `wxt.config.ts` (the option is named
  `webExt.disabled` or `runner.disabled` depending on the WXT version, check the docs).
- Do not pass `--remote-debugging-port`. Port 9222 on this machine belongs to another tool.
  Playwright talks to its browser through a pipe and needs no port.
- Always launch with `--mute-audio`.
- Run heavy commands one at a time, never two browsers in parallel.
- On the laptop the CPU is throttled in minutes 50 to 59 of every hour. Do not run benchmarks then,
  and repeat a benchmark that looks 3 times slower than usual.
- Servers started by a test bind to `127.0.0.1` and are closed by the same script. After a failed
  run check that nothing is left listening (`ss -ltn`).
- Do not kill processes by name pattern (`pkill -f`): it can kill other sessions. Kill by PID.
- Temporary files go to the OS temp directory under a `okdark-` prefix and are removed at the end.

## 2. Layers

| Layer   | Tool                                       | What it covers                                                                                     | Command                   |
| ------- | ------------------------------------------ | -------------------------------------------------------------------------------------------------- | ------------------------- |
| unit    | Vitest, Node                               | core library: colour, value rewriter, shorthand logic, companions, template render, settings       | `pnpm test`               |
| browser | Playwright, injected engine bundle         | walker and mirrors against real CSSOM: the 103 mechanism checks, JS versus browser colour equality | `pnpm test:browser`       |
| e2e     | Playwright with the built extension loaded | the real thing: gate, curtain, hooks, frames, cross-origin, popup                                  | `pnpm e2e`                |
| score   | `harness/`                                 | metrics per fixture, thresholds, report with pictures                                              | part of `pnpm e2e`        |
| bench   | `harness/bench`                            | walk time, recalc time, sizes                                                                      | `pnpm bench`, `pnpm size` |

`pnpm check` runs typecheck, lint, format check, unit tests, build and size check. Run it before
every commit. `pnpm e2e` runs before every merge of a feature branch.

Loading an extension in headless Chrome works (**verified** with Chrome for Testing 161):

```ts
const ctx = await chromium.launchPersistentContext(tmpProfileDir, {
  channel: 'chromium',
  headless: true,
  args: ['--mute-audio', `--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
});
```

`ext` is `.output/chrome-mv3` after `pnpm build`. Use Playwright's own Chromium
(`pnpm exec playwright install chromium`), not the system Chrome: branded Chrome ignores
`--load-extension` in recent versions.

`channel: 'chromium'` is needed. Plain `headless: true` starts Playwright's headless shell, which
loads no extension. With the channel the full Chromium runs in headless mode (PITFALLS.md P34).
The spike was verified with `executablePath` pointing at Playwright's full Chromium 161, which is
the same thing. M0 task 1 still reads the current Playwright page "Chrome extensions" first.

## 3. Fixture server

`harness/server.mjs` serves `tests/fixtures/` twice: on `127.0.0.1:4173` (origin A) and on
`127.0.0.1:4174` (origin B, used for cross-origin style sheets and frames). Features:

- `?delay=300` on any URL delays the response by that many milliseconds;
- a `headers.json` next to a file adds response headers (CSP, CORS);
- `/__slow-html/<fixture>` streams the HTML in chunks with pauses (for the streaming fixture).

## 4. Fixtures

One folder per fixture: `tests/fixtures/<id>-<name>/index.html`, its assets, and `expect.json`.
Fixtures are hand written and small. No copied third party CSS beyond what a licence allows
(Bootstrap and Tailwind are MIT: a trimmed copy with the licence header is fine).

`expect.json`:

```json
{
  "milestone": "M3",
  "scheme": "light",
  "thresholds": { "lightShare": 0.02, "below3": 0, "worse": 0 },
  "probes": [
    { "sel": "#card", "prop": "background-color", "is": "dark" },
    { "sel": "#cta", "prop": "background-color", "is": "same" },
    { "sel": "#title", "prop": "color", "is": "rgb(232, 232, 232)" }
  ],
  "waive": { "worse": "4 known cases on vivid backgrounds, COLOR.md section 8" }
}
```

- `milestone`: the fixture is enforced from that milestone on. Before it, its numbers are reported
  as "not yet" and do not fail the run. So all fixture pages can exist early.
- `thresholds`: replaces default thresholds of section 5 for this fixture. A threshold of `null`
  means the metric is reported and not enforced.
- `later` (optional): an object from a milestone to an overlay that is merged on top of the file
  from that milestone on. Objects merge key by key, any other value replaces the earlier one.
  Example: `"later": { "M7": { "thresholds": { "identity": 0.001 } } }`. F11 uses it: its
  `identity` threshold is `null` until M7.
- probe `is`: `dark` (OKLCH L below 0.45), `light` (L above 0.65), `same` (equal to the page
  without the extension, within 2/255), or an exact computed colour.
- pair probe: `{ "pair": ["#bar", "#plot"], "props": ["fill", "fill"], "min": 3 }` asserts a
  contrast of at least `min` between two computed colours (used for SVG shapes and for marks drawn
  with CSS, which the text audit does not see). The first colour is the mark, the second is what
  is behind it. Optional keys (designed, they mirror `research/spike/controls.mjs`):
  - `"pseudo": ["::after", ""]`: read that side from a pseudo-element of the element;
  - a prop written `"svg:stroke"` or `"svg:fill"`: the paint of that kind inside the element's
    `data:` URL `background-image` (decode the URL, read the attribute). Take the first one that
    is not on the root `<svg>` tag, and the root's only when no shape has its own: R45 can add a
    `fill` to the root tag, and that is not the colour of the mark;
  - `"max": 1.1` in place of `min`: the two colours must match (an arrow and its bubble);
  - `"relative": true` next to `min`: the bound becomes
    `min(min, contrast without the extension)`, for marks that were already faint on the original
    page;
  - `"waive": "<reason>"`: this one probe is reported and does not fail the run.

  A colour with alpha is composited before the contrast is taken: the second colour over the page
  background, the mark over the second colour.

- `waive` needs a reason and is listed in the report. A waiver is removed when the cause is fixed.

Fixture list. M0 builds the first group, each later milestone adds its own (listed in its file).

| Id  | Name                   | Tests                                                                                                                                                                                                                                                                                                                     | From                                  |
| --- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| F01 | plain-document         | unstyled HTML: headings, links, table, `hr`, `mark`                                                                                                                                                                                                                                                                       | M3                                    |
| F02 | forms-native           | every input type and state, select, textarea, button, fieldset, progress, meter, dialog                                                                                                                                                                                                                                   | M3                                    |
| F03 | forms-bootstrap4       | styled controls, custom checkbox with data URI images, validation states                                                                                                                                                                                                                                                  | M3                                    |
| F04 | forms-bootstrap5       | `--bs-*` variables everywhere, `background-image: var(...)`                                                                                                                                                                                                                                                               | M3                                    |
| F05 | forms-tailwind         | `rgb(R G B / var(--tw-bg-opacity))`, `oklch()` palette, forms reset                                                                                                                                                                                                                                                       | M3                                    |
| F06 | forms-legacy           | tables with `bgcolor`, `font color`, inline styles                                                                                                                                                                                                                                                                        | M4                                    |
| F07 | forms-drawn            | controls drawn with CSS (copy of `research/spike/controls.html`): ticks and chevrons made of rotated borders, switches, radio dots, tooltip and popover arrows, carets, a spinner, icons in `data:` URLs, mask icons, styled fields. 23 pair probes, see below                                                            | M3                                    |
| F10 | palettes               | unusual palettes (copy of `research/spike/palettes.html`)                                                                                                                                                                                                                                                                 | M3                                    |
| F11 | native-dark            | a dark site: must stay pixel identical. From M3 its probes (`same` for every background and text colour) are enforced and `identity` is only reported: until detection exists, a grey border without a known surface still changes on a dark page (COLOR.md section 4). From M7 (key `later`) `identity` is at most 0.001 | M3 (probes), M7 (identity, detection) |
| F12 | mixed                  | light page with dark header, footer and hero                                                                                                                                                                                                                                                                              | M3                                    |
| F13 | own-dark-theme         | page with `prefers-color-scheme: dark` rules, run with OS light and OS dark                                                                                                                                                                                                                                               | M7                                    |
| F20 | variables              | scoped overrides, alias chains, fallbacks, `@property`, variables holding shorthands and triplets                                                                                                                                                                                                                         | M3                                    |
| F21 | shorthands-var         | pending and lost shorthands, sprite positions                                                                                                                                                                                                                                                                             | M3                                    |
| F22 | gradients              | linear, radial, conic, with `url()` layers, variable stops, gradient text                                                                                                                                                                                                                                                 | M3                                    |
| F23 | shadows                | box and text shadows, inset highlights, glows                                                                                                                                                                                                                                                                             | M3                                    |
| F24 | at-rules               | media, supports, container, named and anonymous layers, scope, starting-style, nesting, same-origin import                                                                                                                                                                                                                | M3                                    |
| F25 | keyframes              | colour animations and transitions (measure after they end)                                                                                                                                                                                                                                                                | M3                                    |
| F26 | svg                    | `currentColor` icons, default fill, attributes, `<use>`, a chart with a white rect, a multi-colour illustration                                                                                                                                                                                                           | M4                                    |
| F27 | specificity            | ids, `:where`, `:is`, `!important` both ways, layers with `!important`                                                                                                                                                                                                                                                    | M3                                    |
| F28 | pseudo                 | `::before`, `::placeholder`, `::selection`, `::marker`, `::backdrop`, focus outlines, custom scrollbars, `::file-selector-button`                                                                                                                                                                                         | M3                                    |
| F29 | color-syntax           | every colour syntax of COLOR.md section 6, system colours, `currentcolor`, `light-dark()`                                                                                                                                                                                                                                 | M3                                    |
| F30 | print                  | print emulation shows original colours                                                                                                                                                                                                                                                                                    | M3                                    |
| F40 | inline-styles          | static, changed by script, with `!important`, long, and a page rule with `!important` that must still beat an inline style (check T14c as a probe)                                                                                                                                                                        | M4                                    |
| F41 | attributes             | `bgcolor`, `text`, `link`, `font color`, SVG attributes, and an attribute against a page rule inside a cascade layer (limit L15, recorded with a waived probe)                                                                                                                                                            | M4                                    |
| F42 | shadow-open            | open roots with `<style>`                                                                                                                                                                                                                                                                                                 | M4                                    |
| F43 | shadow-closed          | closed roots, nested closed in closed                                                                                                                                                                                                                                                                                     | M4                                    |
| F44 | shadow-declarative     | `<template shadowrootmode>`                                                                                                                                                                                                                                                                                               | M4                                    |
| F45 | shadow-shared-sheets   | 200 components sharing constructed sheets, array assignment and `push`                                                                                                                                                                                                                                                    | M4                                    |
| F47 | css-in-js              | `insertRule` at any index, text append mode, `deleteRule`, `replaceSync`, grouping rule inserts, a surface rule inserted after the line rule that depends on it (R48)                                                                                                                                                     | M4                                    |
| F48 | iframes                | same-origin, cross-origin, `about:blank` scripted, `srcdoc`, sandboxed                                                                                                                                                                                                                                                    | M4                                    |
| F49 | cross-origin-css       | link to origin B without CORS, with an `@import` chain, and one with CORS                                                                                                                                                                                                                                                 | M4                                    |
| F50 | csp-strict             | `default-src 'self'; style-src 'self'; script-src 'self'; require-trusted-types-for 'script'`                                                                                                                                                                                                                             | M3                                    |
| F51 | streaming              | late CSS, slow CSS, chunked body, all same origin: the flash metric                                                                                                                                                                                                                                                       | M3                                    |
| F52 | spa                    | route change that swaps the DOM and adds a `<link>`                                                                                                                                                                                                                                                                       | M4                                    |
| F53 | theme-toggle           | page switches its own theme with a class on `html`                                                                                                                                                                                                                                                                        | M7                                    |
| F54 | huge-css               | generated, 20 000 rules                                                                                                                                                                                                                                                                                                   | M6                                    |
| F55 | animated-inline        | script animates an inline colour every frame                                                                                                                                                                                                                                                                              | M6                                    |
| F56 | streaming-cross-origin | two cases. (a) a slow cross-origin sheet in the head: `flashFrames` 0. (b) a cross-origin sheet added by script 1 s after load: `flashFrames` is reported and recorded in STATUS.md, not enforced (RUNTIME.md section 14)                                                                                                 | M4                                    |
| F57 | base-and-write         | `<base href>`, `document.write`, `document.open` after load                                                                                                                                                                                                                                                               | M4                                    |
| F58 | async-css              | `media="print" onload="this.media='all'"` and `rel=preload` switched to `stylesheet`                                                                                                                                                                                                                                      | M3                                    |
| F60 | text-over-image        | dark text on a light photo                                                                                                                                                                                                                                                                                                | M8                                    |
| F61 | dark-logo              | dark transparent logo as `<img>` and as SVG                                                                                                                                                                                                                                                                               | M8                                    |
| F62 | light-bg-image         | light textures and tiles as CSS backgrounds                                                                                                                                                                                                                                                                               | M8                                    |
| F70 | special-documents      | `text/plain`, JSON, a bare image                                                                                                                                                                                                                                                                                          | M3                                    |

**F07 in detail.** Its 23 probes are the `PROBES` list of `research/spike/controls.mjs`, in three
kinds: _ink_, a mark that must be readable (`"min": 3, "relative": true`); _shape_, a part that
must stay distinguishable (`"min": 1.25`); _match_, two colours that must be the same
(`"max": 1.1`). The reference engine passes 21 of 23 (**verified**, table in
`research/README.md`). The other two start with a waiver:

- grey triangle of a select (`#888` borders on white): 3.54 before, 2.08 after. Mid grey ink drawn
  with borders, a tuning item of M7 (COLOR.md section 10, item 4);
- mask icon whose colour comes from another class: 15.43 before, 1.21 after. Limit L11.

"Switch off: knob on track" passes with 1.27 against a bound of 1.25 (limit L13). Do not lower
that bound to make room. The page also shows native controls and a multi-colour flag in a `data:`
URL: they carry no probe and are judged in the side by side picture.

## 5. Metrics

Each is computed per fixture, for the page without the extension (`none`) and with it (`okdark`).

| Metric                       | Definition                                                                                                                         | Default threshold           |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| `lightShare`                 | share of viewport pixels with OKLCH L above 0.75, after masking `img`, `video`, `canvas`, `iframe` and elements marked `data-keep` | at most 0.02                |
| `below3`                     | text samples with contrast below 3 (audit, see below) that were at or above 3 without the extension                                | 0                           |
| `below45`                    | text samples below 4.5 that were at or above 4.5 without the extension                                                             | reported, limit per fixture |
| `worse`                      | text samples whose contrast is below `min(original, 4.5)`                                                                          | 0                           |
| `probes`                     | probe expectations that fail                                                                                                       | 0                           |
| `identity`                   | for fixtures marked native dark: share of pixels differing by more than 8/255 from `none`                                          | at most 0.001               |
| `domDiff`                    | `document.documentElement.outerHTML` with the extension versus without                                                             | identical                   |
| `failed`, `lost`, `unscoped` | coverage counters from the engine status                                                                                           | 0                           |
| `flashFrames`                | painted frames, after the first one, with `lightShare` above 0.2 during load                                                       | 0                           |
| `consoleErrors`              | errors logged by the page or the extension                                                                                         | 0                           |

**Contrast audit.** For every element that directly owns non empty text: the text colour is its
computed `color`, the background is the composite of the `background-color` of the element and its
ancestors up to the first opaque one (over the canvas colour). Elements with a `background-image`
on the way are reported separately. Colours are resolved through a 1 pixel canvas so that any
syntax works. Contrast is the WCAG ratio. A sample is one element: elements with equal text are
separate samples. An audit keyed by text merges them (PITFALLS.md P37). For F10 without the
extension that is 69 samples, 15 below 4.5 and 5 below 3 (**verified**). Working code:
`research/spike/palette-tune.mjs`.

**Flash metric.** Open a CDP session (`context.newCDPSession(page)`), call `Page.startScreencast`
with PNG frames, acknowledge every frame, navigate, stop at `load` plus 500 ms. Decode frames with
a pure JavaScript PNG decoder and compute `lightShare` per frame. It sees real painted frames. A
single 16 ms frame can be missed, a flash that a person would notice is not. Case (b) of F56 adds
its sheet 1 s after `load`, so that run records until `load` plus 2.5 s.
The metric must be proven able to fail: M0 includes a control run with a deliberately late engine.

**Engine probe.** Test builds (flag `OKDARK_PROBE`) write the status object and timing marks to
`sessionStorage['okdark:probe']`, where the harness reads them. The object carries
`t0: performance.timeOrigin` of the document that wrote it. `sessionStorage` survives a reload, so
"the probe is absent" means: there is no probe whose `t0` equals the `performance.timeOrigin` of
the current document. Release builds contain no probe code. (`sessionStorage` is shared between
the page and the isolated world. Verified in the spike.)

## 6. Baselines and comparisons

- `none`: always.
- `flag`: Chrome's own force dark (`--enable-features=WebContentsForceDark`), optional column.
- `darkreader`: optional column, used when `DR_EXT` points to an unpacked copy of Dark Reader.
  Never commit that copy.

`harness/baseline.json` is committed. It holds the last accepted metric values per fixture. A run
fails if a metric is worse than the baseline beyond its tolerance, even when it is still under the
threshold. Update the baseline in the same commit as the change that improves a number, never to
hide a regression.

## 7. Report

`pnpm e2e` writes `harness/out/<timestamp>/report.html` and `summary.json`, and copies them to
`harness/out/latest/`. Per fixture: metric table against thresholds and baseline, and one side by
side JPEG (`none`, `okdark`, optional columns). `harness/out/` is git-ignored.

Reading the numbers is not enough for colour work. After a change that affects colours, look at the
side by side pictures of the fixtures it touches (they are plain image files), and say in the
progress report what was looked at.

## 8. Benchmarks and budgets

| Check       | How                                                                                           | Budget                     |
| ----------- | --------------------------------------------------------------------------------------------- | -------------------------- |
| size        | minified size of the engine and hook bundles in `.output/chrome-mv3`                          | 30 KB, 2 KB                |
| first walk  | `harness/bench/walk` on F54 and on 3 generated sheets (literal heavy, variable heavy, nested) | 15 ms per 1000 style rules |
| cached      | same pages with a warm cache                                                                  | 3 ms per 1000 source rules |
| recalc      | forced full style recalc with and without mirrors (port of `research/spike/bench-recalc.mjs`) | at most 1.5 times          |
| mirror size | mirror text bytes divided by source CSS bytes                                                 | at most 0.5                |
| idle        | no timers, no animation frame callbacks, no observers firing on an idle fixture for 5 s       | 0 callbacks                |

Benchmarks report the median of 5 runs. They are part of `pnpm bench`, not of `pnpm e2e`, and they
are enforced from M6.

## 9. Tuning tool

`pnpm tune <fixture or URL>` (port of `research/spike/palette-tune.mjs`, built in M3) compares
colour parameter sets on one page.

- Reads: the page (a fixture id or a URL) and a list of named parameter sets. The defaults of
  COLOR.md are always one of them. The others are given on the command line (the spike script
  takes them as JSON in `DM_SETS`).
- Does: renders the page once without the engine and once per set, and runs the contrast audit of
  section 5 on each (one sample per element).
- Writes: the contrast table per text sample and one summary line per set (below 4.5, below 3,
  worse) to the terminal, and one side by side picture to `harness/out/tune/`.

Parameter changes are made only with this tool (COLOR.md, section 10).

## 10. Real sites

Real sites are not part of the automated suite: they change, and several answer a headless browser
with a bot check (seen: matemaks.pl, pracuj.pl, lingscars.com), which makes a run meaningless.

- `harness/sites.local.json` (git-ignored) lists URLs the owner cares about.
- `pnpm sites` (port of `research/spike/run-pages.mjs`, built in M3) runs each URL through the
  variants `none` and `okdark`, with the built extension loaded. `flag` and `darkreader` are
  optional columns (section 6). It waits 1.5 s after `load` before the screenshot, so that page
  transitions have ended (PITFALLS.md P12).
- It writes to `harness/out/sites/`: one side by side picture per URL and a table with
  `lightShare`, the contrast audit numbers and the walk time from the engine probe. It reports
  only. There are no thresholds.
- A page that shows a bot check is reported as "blocked", not as a result.
- The real judge of real sites is dogfooding: the owner loads `.output/chrome-mv3` as an unpacked
  extension in his own browser. A site that looks wrong becomes a new fixture that reproduces the
  cause, then a fix. Never a per-site rule.

## 11. Rules

- A failing threshold is fixed at the cause. Thresholds are not raised to get a green run.
- A new mechanism comes with a fixture that fails without it.
- A bug found on a real site is first reproduced in a fixture.
- Numbers quoted in docs, commits or progress reports come from a run, with the command named.

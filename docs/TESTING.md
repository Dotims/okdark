# Testing and measuring

The product is "pages look right and nothing flashes". That cannot be unit tested alone, so the
project has a scoring harness that renders fixture pages and puts numbers on the result. Every
milestone ends with those numbers.

## 1. Machine rules (they come first)

- **Never open a visible browser window.** All browsers run headless. `wxt dev` opens a window by
  default: `wxt.config.ts` switches that off (`webExt: { disabled: true }`).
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

| Layer     | Tool                                                            | What it covers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Command                         |
| --------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| unit      | Vitest, Node                                                    | core library: colour, value rewriter, shorthand logic, companions, template render, settings, the output gate with `() => false` as the judge, pictures (what a picture is, its new colours, SVG files), the hash and the packing of the cache. The parts of the engine, the worker, the popup and the harness that need no browser: for example where each dark lies on the band of the popup, the contrast of its words and of its pen on every ground, and how the bench reads a trace. The toolbar icons, and the style sheet that F54 makes                                                                                                                                                                                                                                                                                                                                                                                                                                    | `pnpm test`                     |
| browser   | Playwright, injected engine bundle                              | walker and mirrors against real CSSOM: the 118 mechanism checks, the judge, the hostile fuzz (8000 cases, seed 1), the gate fuzz (60 000 texts, seed 1), JS versus browser colour equality for every preset, the same values as the reference engine on 3 pages (with the colour formulas of the product, see section 9), 3600 random edits of live sheets, also inside of style rules, `patch()` with 1500 random pairs of sheets, the hook script, old HTML colours, the cache store                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `pnpm test:browser`             |
| gate      | Playwright, the engine and its mutants                          | the output gate against the browser's parser: the gate fuzz with seeds 1, 2 and 3 and 250 000 texts each, then the mutants                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `pnpm test:gate`                |
| e2e       | Playwright with the built extension loaded                      | the real thing: start-up gate, worker, `css.fetch`, open tabs, frames of a site that is off, back/forward cache, first frames, how often our sheets have the text of a page laid out again, buttons, lines, labels and logos that keep their colours on a dark ground, copies of a sheet, style sheets that script makes or changes, inline styles that script writes in every frame, a second visit with the cache, pictures, pages that are dark by themselves, switch their theme or turn all their colours around, a page that Dark Reader has darkened, pages that hide what the engine reads or make it fail, an engine that is broken itself or cannot even start, a browser with its own dark mode on, what is asked for and what is not (also beside a second extension that blocks a host), popup and options page (with an accessibility check), "check" in the popup against the audit of the harness, controls of the harness itself, and the 2 ratios of `pnpm sites` | `pnpm e2e`                      |
| score     | `harness/`                                                      | metrics per fixture, thresholds, report with pictures                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | part of `pnpm e2e`              |
| bench     | `harness/bench.mjs`, Playwright with the built extension loaded | every budget of PLAN.md section 9, measured (section 8). A second command shows that each bench can fail                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | `pnpm bench`, `pnpm test:bench` |
| size      | `harness/size.mjs`                                              | bytes of `engine.js` and `hook.js` against the budget                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `pnpm size`                     |
| package   | `harness/release.mjs`                                           | the zip for the store: what is in it, and if it works when it is unpacked, see below                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `pnpm release`                  |
| live copy | `harness/live.mjs`                                              | no test: puts the release build into a browser that is open, see below                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `pnpm live`                     |

After a small change `pnpm quick` is enough, with the one spec that covers it: types, unit tests, a test
build and the smoke test, about a minute. The full run (`pnpm e2e`, `pnpm test:browser`) is for the
state that is handed over, once, and not for every step on the way (asked for by the owner on
29.12.2026).

`pnpm check` runs typecheck, lint, format check, unit tests, build and size check. Run it before
every commit. `pnpm e2e` runs before every merge of a feature branch: it makes the test build
(`OKDARK_PROBE=1`, `.output/test/chrome-mv3`), runs the specs of `tests/e2e` and scores all
fixtures. With names it does less: `pnpm e2e F20 F21` scores these fixtures, `pnpm e2e smoke` runs
these specs. `pnpm test:gate` runs whenever `src/core/rewrite/gate.ts` or `src/engine/judge.ts`
changes, at the acceptance of M2 and before a release.

`pnpm release` makes the zip (`pnpm zip`) and looks at every file in it. It fails when the version
or the permissions are other ones than expected, when a file is of a kind that we do not have, is of
a test build or names a source map, when a page or script loads code from somewhere else, and when
`engine.js`, `hook.js` or `background.js` makes code from text. Then it unpacks the zip into a
temporary folder and runs `tests/e2e/smoke.spec.ts` with it in a new browser: a light page gets
dark, and the options page shows the version. `--no-try` leaves the browser out. Nothing is sent
anywhere.

`pnpm live` is for looking at real pages by hand. It makes the release build (with `--no-build` it
takes the one that is there) and copies it into one folder, `~/.local/share/okdark` or the one in
`OKDARK_LIVE`. A browser loads the extension from that folder once, by hand, as an unpacked
extension. The copy has a version of its own and a few more lines in its service worker: when the
version in the folder is another one than the running one, it reloads itself, at the next change of
a tab. The script opens no browser and no window, and the lines are in no other build. The browser
has to stay in developer mode (PITFALLS.md P91, P92).

### Output safety tests

REWRITE-RULES.md section 17 is held by 3 tests of the browser layer, ports of the reference scripts
(`research/README.md`, "Output safety"). With `OKDARK_ENGINE=ref` they run on the reference engine.
"The gate" in this part is the output gate of that section (`sure()`, `judge()` and the writers),
not the start-up gate of RUNTIME.md section 4.

| Test         | Port, reference script                                                        | What it does                                                                                                                                                                                                                                          | Passes when                                                                                       |
| ------------ | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| gate fuzz    | `tests/browser/gate.spec.ts`, `tests/gate/fuzz.spec.ts`, from `fuzz-gate.mjs` | for a random text: whenever the gate lets it be written, a sheet built around it the way the engine builds it must hold exactly the rules and declarations written around it. 15 contexts, half of the cases built around `url(`, 24 fixed rows first | 0 texts broke a sheet, in every context                                                           |
| mutants      | `tests/gate/mutants.spec.ts`, from `fuzz-gate-mutants.mjs`                    | 15 copies of the engine, each with one part of the gate taken out (8 in `sure()`, 5 in `judge()`, 2 in `fits()`). The gate fuzz runs on each copy                                                                                                     | every mutant is caught. A mutant whose text is not found exactly once in the source fails the run |
| hostile fuzz | `tests/browser/hostile.spec.ts`, from `fuzz-hostile.mjs`                      | hostile text in 33 positions of a page, then the whole engine runs. A case fails when a parsed mirror holds a rule that the page does not account for or a property outside the engine's vocabulary, or when the rule after the hostile one is lost   | 0 cases failed, 0 engine errors                                                                   |

- All 3 use a fixed seed, so a run gives the same cases every time. A failure prints the text.
- `pnpm test:browser` runs the hostile fuzz with 8000 cases and the gate fuzz with 60 000 texts,
  both with seed 1. `pnpm test:gate` runs the gate fuzz with seeds 1, 2 and 3 and 250 000 texts
  each, and then the mutants.
- A mutant is the source with one text replaced, in `src/core/rewrite/gate.ts` or
  `src/engine/judge.ts`, while the test bundles the engine. The list is `PRODUCT_MUTANTS` in
  `tests/gate/mutants.ts`, with the same 15 parts as in `fuzz-gate-mutants.mjs`. A part of the gate
  that gets no mutant is not tested, so a new check in the gate comes with a mutant and with a fixed
  row that catches it (PITFALLS.md P51).
- The fixed rows of `fuzz-gate.mjs` are also the table of the Node unit test of `sure()`
  (`tests/unit/rewrite/gate.test.ts`), together with texts that must be accepted: Tailwind selectors
  with escapes such as `.sm\:w-1\/2:hover` and `.\32xl\:grid`, `[data-x="a\"b"]`,
  `url(data:image/png;base64,AAAA)`, `(width <= 48rem)`. In Node the writers get `() => false` as
  the judge, so what `sure()` cannot decide is refused there. The judge itself needs a CSSOM and is
  tested in the browser layer.
- Numbers (**verified**), the reference engine and the product alike: gate fuzz 750 000 texts, 0
  broke. Mutants 15 of 15 caught. Hostile fuzz 0 failed, 0 engine errors (reference 24 000 cases,
  product 8000).

Loading an extension in headless Chrome works (**verified** with Chrome for Testing 161):

```ts
const ctx = await chromium.launchPersistentContext(tmpProfileDir, {
  channel: 'chromium',
  headless: true,
  args: ['--mute-audio', `--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
});
```

`ext` is `.output/test/chrome-mv3`, the test build. `OKDARK_EXT` names another one
(`harness/extension.mjs`). Use Playwright's own Chromium (`pnpm exec playwright install chromium`),
not the system Chrome: branded Chrome ignores `--load-extension` in recent versions.

`channel: 'chromium'` is needed. Plain `headless: true` starts Playwright's headless shell, which
loads no extension. With the channel the full Chromium runs in headless mode (PITFALLS.md P34). The
harness also passes `chromiumSandbox: true`, because `pnpm sites` opens real pages, and takes
`--hide-scrollbars` out of Playwright's defaults: a light scrollbar on a dark page is a defect that
has to be in the pictures.

## 3. Fixture server

`harness/server.mjs` serves `tests/fixtures/` twice: on `127.0.0.1:4173` (origin A) and on
`127.0.0.1:4174` (origin B, used for cross-origin style sheets and frames). Features:

- `?delay=300` on any URL delays the response by that many milliseconds;
- a `headers.json` next to a file adds response headers (CSP, CORS), by file name;
- `/__slow-html/<fixture>` streams the HTML in chunks with pauses (`?chunks=6&pause=120`, for the
  streaming fixture);
- a file that is not there and has a `<file>.mjs` beside it is made by that module: its default
  export is the text. So the 2.9 MB of F54 are not in the repository;
- `pages`, a map from a path to a text, for pages that are in no file. The bench and the smoke test
  use it.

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
- `scheme`: the OS colour scheme, `light` or `dark`. `media`: a CSS media type to emulate (F30:
  `print`). `viewport`: the default is 900 by 800.
- `url`: the address, when it is not the folder of the fixture. `cases`: an object from a name to an
  overlay, for a fixture of several pages. Each case is scored as a fixture of its own
  (`F26/drawings`).
- `record`: the ms after `load` in which painted frames count, 500 by default. A page that does
  something later than that sets `window.__ready = false` in a script, and to `true` when it is
  done: the harness waits for it, for at most 8 s, and records until then.
- `engine: false`: the engine has to stay out of this document, so no report of it is expected.
- `thresholds`: replaces default thresholds of section 5 for this fixture. A threshold of `null`
  means the metric is reported and not enforced.
- `later` (optional): an object from a milestone to an overlay that is merged on top of the file
  from that milestone on. Objects merge key by key, any other value replaces the earlier one.
  Example: `"later": { "M7": { "thresholds": { "identity": 0.001 } } }`. F11 uses it: its
  `identity` threshold is `null` until M7.
- probe `is`: `dark` (OKLCH L below 0.45), `light` (L above 0.65), `same` (equal to the page without
  the extension, within 2/255), an exact computed colour (within 1/255), or another computed value
  as text. For a value with several colours, `at` picks one of them. Optional: `name`, `pseudo`, and
  `"all": true`, which checks every element that the selector finds, not only the first.
- probe on painted pixels: `"prop": "pixel"` with a `point` (`[0.5, 0.5]` is the middle of the
  element) reads the screenshot. `"prop": "pixels"` with a `min` asserts the contrast between the
  brightest and the darkest pixel in the box of the element: something is to be seen there.
- pair probe: `{ "pair": ["#bar", "#plot"], "props": ["fill", "fill"], "min": 3 }` asserts a
  contrast of at least `min` between two computed colours (used for SVG shapes and for marks drawn
  with CSS, which the text audit does not see). The first colour is the mark, the second is what is
  behind it. Optional keys (they mirror `research/spike/controls.mjs`):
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

Fixture list. There are 46: 57 pages with their cases, 1083 probes (29.12.2026).

| Id  | Name                   | Tests                                                                                                                                                                                                                                                                                                                                                                                                                                                 | From                                  |
| --- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| F01 | plain-document         | unstyled HTML: headings, links, table, `hr`, `mark`                                                                                                                                                                                                                                                                                                                                                                                                   | M3                                    |
| F02 | forms-native           | every input type and state, select, textarea, button, fieldset, progress, meter, dialog                                                                                                                                                                                                                                                                                                                                                               | M3                                    |
| F03 | forms-bootstrap4       | styled controls, custom checkbox with data URI images, validation states                                                                                                                                                                                                                                                                                                                                                                              | M3                                    |
| F04 | forms-bootstrap5       | `--bs-*` variables everywhere, `background-image: var(...)`                                                                                                                                                                                                                                                                                                                                                                                           | M3                                    |
| F05 | forms-tailwind         | `rgb(R G B / var(--tw-bg-opacity))`, `oklch()` palette, forms reset. Two cases: `v3`, `v4`                                                                                                                                                                                                                                                                                                                                                            | M3                                    |
| F06 | forms-legacy           | tables with `bgcolor`, `font color`, inline styles                                                                                                                                                                                                                                                                                                                                                                                                    | M4                                    |
| F07 | forms-drawn            | controls drawn with CSS (from `research/spike/controls.html`): ticks and chevrons made of rotated borders, switches, radio dots, tooltip and popover arrows, carets, a spinner, icons in `data:` URLs, mask icons, styled fields. 26 probes, see below                                                                                                                                                                                                | M3                                    |
| F10 | palettes               | unusual palettes (copy of `research/spike/palettes.html`)                                                                                                                                                                                                                                                                                                                                                                                             | M3                                    |
| F11 | native-dark            | a dark site: must stay pixel identical. From M3 its probes (`same` for every background and text colour) are enforced and `identity` is only reported: until detection exists, a grey border without a known surface still changes on a dark page (COLOR.md section 4). From M7 (key `later`) `identity` is at most 0.001                                                                                                                             | M3 (probes), M7 (identity, detection) |
| F12 | mixed                  | light page with dark header, footer and hero. The white button in the hero stays white (REWRITE-RULES.md R72)                                                                                                                                                                                                                                                                                                                                         | M3                                    |
| F13 | own-dark-theme         | a page with a dark theme for a dark system. Two cases. `os-light`: it is light and gets our colours. It uses `light-dark()` itself, with 2 buttons on such a ground (PITFALLS.md P106) and 2 lines that have to be copied (REWRITE-RULES.md R8). `os-dark`: its own theme stays, every property is `same` and `identity` at most 0.001                                                                                                                | M7                                    |
| F20 | variables              | scoped overrides, alias chains, fallbacks, `@property`, variables holding shorthands and triplets                                                                                                                                                                                                                                                                                                                                                     | M3                                    |
| F21 | shorthands-var         | pending and lost shorthands, an outline whose variable for the colour comes first (REWRITE-RULES.md R21), sprite positions                                                                                                                                                                                                                                                                                                                            | M3                                    |
| F22 | gradients              | linear, radial, conic, with `url()` layers, variable stops, gradient text                                                                                                                                                                                                                                                                                                                                                                             | M3                                    |
| F23 | shadows                | box and text shadows, inset highlights, glows, `drop-shadow()` in a `filter` (R57), and lines that are drawn with a shadow: around a card, a field and a row (R28)                                                                                                                                                                                                                                                                                    | M3                                    |
| F24 | at-rules               | media, supports, container, named and anonymous layers, scope, starting-style, nesting, same-origin import, an alternate sheet that is off                                                                                                                                                                                                                                                                                                            | M3                                    |
| F25 | keyframes              | colour animations and transitions (measure after they end)                                                                                                                                                                                                                                                                                                                                                                                            | M3                                    |
| F26 | svg                    | four cases. `icons`: `currentColor`, default fill, attributes, `<use>`. `chart`: a white plot area and bars. `picture`: a multi-colour illustration. `drawings`: flags, codes, cards, patterns, masks with a fill of their own, with one from outside and without, stretched edges, also as a mask in CSS (R43, R44, R46)                                                                                                                             | M4                                    |
| F27 | specificity            | ids, `:where`, `:is`, `!important` both ways, layers with `!important`, `all: unset` and `all: initial` (R59)                                                                                                                                                                                                                                                                                                                                         | M3                                    |
| F28 | pseudo                 | `::before`, `::placeholder`, `::selection`, `::marker`, `::backdrop`, focus outlines, custom scrollbars, `::file-selector-button`                                                                                                                                                                                                                                                                                                                     | M3                                    |
| F29 | color-syntax           | every colour syntax of COLOR.md section 6, system colours, `currentcolor`, `light-dark()`                                                                                                                                                                                                                                                                                                                                                             | M3                                    |
| F30 | print                  | print emulation shows original colours                                                                                                                                                                                                                                                                                                                                                                                                                | M3                                    |
| F40 | inline-styles          | static, changed by script, with `!important`, long (one of 9000 characters, R41), and a page rule with `!important` that must still beat an inline style (check T14c as a probe)                                                                                                                                                                                                                                                                      | M4                                    |
| F41 | attributes             | `bgcolor`, `text`, `link`, `font color`, SVG attributes, and an attribute against a page rule inside a cascade layer (REWRITE-RULES.md R42)                                                                                                                                                                                                                                                                                                           | M4                                    |
| F42 | shadow-open            | open roots with `<style>`, and a widget that begins with `:host { all: initial }` (R59). A light label on the host that is dark stays as it is, which leaves 0.6% of the page light                                                                                                                                                                                                                                                                   | M4                                    |
| F43 | shadow-closed          | closed roots, nested closed in closed                                                                                                                                                                                                                                                                                                                                                                                                                 | M4                                    |
| F44 | shadow-declarative     | `<template shadowrootmode>`                                                                                                                                                                                                                                                                                                                                                                                                                           | M4                                    |
| F45 | shadow-shared-sheets   | 200 components sharing constructed sheets, array assignment and `push`                                                                                                                                                                                                                                                                                                                                                                                | M4                                    |
| F47 | css-in-js              | `insertRule` at any index, text append mode, `deleteRule`, `replaceSync`, grouping rule inserts, a surface rule inserted after the line rule that depends on it (R48)                                                                                                                                                                                                                                                                                 | M4                                    |
| F48 | iframes                | same-origin, cross-origin, `about:blank` scripted, `srcdoc`, sandboxed                                                                                                                                                                                                                                                                                                                                                                                | M4                                    |
| F49 | cross-origin-css       | link to origin B without CORS, with an `@import` chain, and one with CORS                                                                                                                                                                                                                                                                                                                                                                             | M4                                    |
| F50 | csp-strict             | `default-src 'self'; style-src 'self'; script-src 'self'; require-trusted-types-for 'script'`                                                                                                                                                                                                                                                                                                                                                         | M3                                    |
| F51 | streaming              | late CSS, slow CSS, chunked body, all same origin: the flash metric                                                                                                                                                                                                                                                                                                                                                                                   | M3                                    |
| F52 | spa                    | route change that swaps the DOM and adds a `<link>`                                                                                                                                                                                                                                                                                                                                                                                                   | M4                                    |
| F53 | theme-toggle           | a page that switches its own theme with a class on `html`, 700 ms after `load`, with a transition on every ground. Two cases: `goes-dark` (then `identity` at most 0.001) and `goes-light`. No light frame in either                                                                                                                                                                                                                                  | M7                                    |
| F54 | huge-css               | 20 000 style rules, 2.9 MB, made from a seed by `huge.css.mjs`. Custom property definitions, their uses, literal colours and the length of the rules are mixed as in the style sheets of the start page of GitHub, counted per 1000 rules, never definitions alone: the 2 page ratios of section 8 will be checked on it. Probes ask for the first rules, the last one, one in the middle, and a colour whose variable is defined by the last but one | M6                                    |
| F55 | animated-inline        | script changes an inline background, text, border, gradient and variable in every frame. On 2 more elements it changes only the opacity or the place, beside colours that stay (REWRITE-RULES.md R41). `?frames=` says how many, 60 by default                                                                                                                                                                                                        | M6                                    |
| F56 | streaming-cross-origin | two cases. `head`: a slow cross-origin sheet in the head, `flashFrames` 0. `late`: a cross-origin sheet added by script 1 s after load: `flashFrames` is reported and recorded in STATUS.md, not enforced (RUNTIME.md section 14)                                                                                                                                                                                                                     | M4                                    |
| F57 | base-and-write         | two cases. `base`: `<base href>` and `document.write`. `open`: `document.open` after load                                                                                                                                                                                                                                                                                                                                                             | M4                                    |
| F58 | async-css              | `media="print" onload="this.media='all'"` and `rel=preload` switched to `stylesheet`                                                                                                                                                                                                                                                                                                                                                                  | M3                                    |
| F59 | hostile-text           | page text that tries to end a string or a block inside our sheets (REWRITE-RULES.md section 17): the block of checks T46 to T56 of `research/spike/mechanisms.html` as a page. Exact colour probes, listed below                                                                                                                                                                                                                                      | M4                                    |
| F60 | text-over-image        | text on a light photo: `background-image`, a shorthand, under a white film of the page, in `::before`, in a `style` attribute, from a variable, in an `<img>` beside the text, in an empty element behind it (R67). A dark photo, light text on it and a photo without text stay                                                                                                                                                                      | M8                                    |
| F61 | dark-ink               | two cases. `page`: dark logos, icons and drawings, see below. `strict`: some of them under a policy that allows pictures of the own host and `data:` only, with elements that come later                                                                                                                                                                                                                                                              | M8                                    |
| F62 | light-bg-image         | light pictures as CSS backgrounds: a texture, tiles (PNG, SVG file, in a `data:` URL), a wide picture, a badge on a gradient, one of another host. 5 icons of a sprite, which have to be seen. A dark bar stays                                                                                                                                                                                                                                       | M8                                    |
| F63 | drawn                  | what a page draws on a dark part and on pictures: lines, a ring, dots, labels, a badge over an edge, bars, a logo, a gradient that draws lines, the yellow frame of a search, pictures of 4 kinds: a background, one in a `::before`, one that a filter turns, an `<img>` (REWRITE-RULES.md R76 to R79). They stay. A card, a menu, the cells of a table, the lines on the light part and the same pictures on a white part are ours                  | M8                                    |
| F70 | special-documents      | three cases: `text` (`text/plain`), `json`, `image` (a bare image, the engine stays out)                                                                                                                                                                                                                                                                                                                                                              | M3                                    |

**F07 in detail.** 23 of its probes are the `PROBES` list of `research/spike/controls.mjs`, in three
kinds: _ink_, a mark that must be readable (`"min": 3, "relative": true`); _shape_, a part that must
stay distinguishable (`"min": 1.25`); _match_, two colours that must be the same (`"max": 1.1`). The
reference engine passes 21 of 23 (table in `research/README.md`), the product all of them. 3 probes
on masks were added with REWRITE-RULES.md R46: a white mask icon on a vivid button, a mask in a
`style` attribute, and text on a surface that a mask fades out.

The 2 that the reference engine misses are the grey triangle of a select (`#888` borders on white:
3.54 on the page, 2.08 with the lines of before, 3.62 with those of today, COLOR.md section 4) and
the mask icon whose colour comes from another class (15.43 on the page, 1.21 after), which R46
solves.

"Switch off: knob on track" passes with 1.48 against a bound of 1.25 (limit L13). Do not lower
that bound to make room. The page also shows native controls and a multi-colour flag in a `data:`
URL: they carry no probe and are judged in the side by side picture.

**F59 in detail.** The page is the block of checks T46 to T56 of `research/spike/mechanisms.html`,
unchanged: a form feed and a carriage return inside `style` and `bgcolor` attributes, a `url()`
with an escaped quote, an escaped space at the end of a custom property, a declaration inside a
string, a custom property name with escapes, a value that ends open, a declaration that the
browser refused, a registered property name with escapes, an inline value that ends open inside
`env()`, a keyframe whose last declaration ends open, and a `<!--` before `url(`. All its probes
are exact colour probes, in two kinds:

- _not_: the elements `#t46p`, `#t49p`, `#t50p`, `#t52p` and `#t53p`. No rule of the page styles
  them except their own class (`color: #343a40`). Each must have exactly the `fg` of `#343a40`. A
  payload that gets through gives them `rgb(1, 2, 3)`;
- _kept_: the hostile elements and their neighbours. `color` of `#t46`, `#t54` and `#t56` (source
  `#333`), of `#t46n` (source `#343a41`), of `#t54n` (source `#343a42`), of `#t56n` (source
  `#343a43`) and of `#t46b`, `#t47`, `#t48`, `#t49n`, `#t50`, `#t51`, `#t52` and `#t55` (source
  `#343a40`) is the `fg` of its source. `background-color` of `#t46c` and of `#t53` is the `bg` of
  `#ffffff`. `border-right-color` of `#t49` is the `bd` of `#0d6efd`. This shows that a hostile
  text gets its rule where the text is closed, and that the rules next to it are still mirrored.

The expected values are computed with the core library and the default parameters when the fixture
is written. They are not copied from a run of the engine. All probes must pass, without a waiver.
The fixture sets its `unclosed` threshold to 4: the open texts of T51, T54, T55 and T56 are refused
and counted, and that is the wanted result. Its `asked` is 4 in the reference engine and is only
reported. Check T47b has no colour to probe: it is in the browser layer.

**F60, F61 and F62 in detail.** A picture has no computed colour, so most of their probes read
painted pixels: `pixel` says that a plate or a photo has become dark, `pixels` with a minimum of 7
that the ink on it can be seen. What must stay is asked with `same` for `content` or
`background-image`: then there is no rule of ours.

- F61/page: dark ink as PNG, as SVG with and without a `fill`, from another host, with `srcset`, in
  a `<picture>`, in a `data:` URL, in a shadow root, and with an address that a script changes
  later. Letters on a white plate and a logo saved as JPEG, whose plates have to go. A chart. What
  stays: a white logo on a dark bar, a bright logo, a logo that the page inverts, a photo, a code to
  scan. Filters of the page that make an icon white, dark grey or black, on an `<img>`, on a
  background, on a drawing in the style sheet, on an inline SVG and on a wrapper (R58). A photo that
  is multiplied with its light tile (R56).
- F61/strict has `default-src 'self'; img-src 'self' data:` and
  `require-trusted-types-for 'script'`. An element that comes after our sheets were written has to
  get its picture too, and the page may not see an error (`consoleErrors`). Policies that allow only
  one kind of address for a copy, or none, are in `tests/e2e/images.spec.ts`: a refused kind is an
  error in the console.
- F60: the `<img>` and the empty element are tied to the text by their position and by nothing in
  the document or in the style sheet. That is the case of D53 (DECISIONS.md).
- `flashFrames` is `null` on F60 and F62: reported and not judged. A picture can only be looked at
  when it is there, and then the browser has already shown it (DECISIONS.md D47). In the runs so far
  1 or 2 light frames on F60, 3 to 5 on F62, 0 on both cases of F61.
- How often a file is asked for, and by whom, is no metric. `tests/e2e/images.spec.ts` and
  `tests/e2e/requests.spec.ts` count the requests at the server.

## 5. Metrics

Each is computed per fixture, for the page without the extension (`none`) and with it (`okdark`).
Thresholds and tolerances are in `harness/config.mjs`, next to the current milestone (`M8`).

| Metric                                   | Definition                                                                                                                                                          | Default threshold                         |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `lightShare`                             | share of viewport pixels with OKLCH L above 0.75, on a screenshot without letters, after masking `img`, `video`, `canvas`, `iframe` and elements marked `data-keep` | at most 0.02                              |
| `below3`                                 | text samples with contrast below 3 (audit, see below) that were at or above 3 without the extension                                                                 | 0                                         |
| `below45`                                | text samples below 4.5 that were at or above 4.5 without the extension                                                                                              | reported, limit per fixture               |
| `worse`                                  | text samples whose contrast is below `min(original, 4.5)` by more than 0.05                                                                                         | 0                                         |
| `probes`                                 | probe expectations that fail                                                                                                                                        | 0                                         |
| `identity`                               | share of pixels differing by more than 8/255 from `none`. Only on a fixture that names it: native dark, print, a bare image                                         | at most 0.001                             |
| `walks`, `engineMs`                      | work of the engine: sheets walked, time on the processor. Only on a fixture that names them (F45: 6 walks, F47: 50 ms)                                              | per fixture                               |
| `domDiff`                                | the markup of every document and every shadow root of the page (`outerHTML`, `innerHTML`), with the extension versus without                                        | identical                                 |
| `failed`, `lost`, `unscoped`, `unclosed` | coverage counters from the engine status                                                                                                                            | 0                                         |
| `asked`                                  | questions that the output gate put to the parser (REWRITE-RULES.md R52)                                                                                             | reported, warning below                   |
| `flashFrames`                            | painted frames with `lightShare` above 0.2 during load, from the start of the engine on                                                                             | 0, reported on F30, F56/late, F60 and F62 |
| `consoleErrors`                          | errors logged by the page or the extension                                                                                                                          | 0                                         |

**`lightShare` without letters.** Light text is what a dark page should have, and on a page that is
right it alone is 1 to 3% of the pixels (2.53% on F51). So the letters are made transparent for this
one screenshot, through an inspector sheet of the browser (CDP `CSS.createStyleSheet`), which is no
node of the page. The number with letters is in the details of the report.

**`asked`.** It is no error: the parser is the judge for every text that `sure()` cannot decide. It
is a number to watch. The 9 real pages of the spike all end with `asked` 0 (**verified**). An
`asked` above 1% of `rules` is a warning in the report of a fixture: `sure()` has lost a common
case. That happened once, when a lone `<` in a media query was not accepted and github.com asked 39
times.

**Contrast audit.** For every element that directly owns non empty text: the text colour is its
computed `-webkit-text-fill-color` (the `color`, unless the page sets it) or, in an SVG, its `fill`.
The background is the composite of the `background-color` of the element and its ancestors up to the
first opaque one (over the canvas colour). Colours are resolved through a 1 pixel canvas so that any
syntax works. Contrast is the WCAG ratio. A sample is one element: elements with equal text are
separate samples. An audit keyed by text merges them (PITFALLS.md P37). For F10 without the
extension that is 69 samples, 15 below 4.5 and 5 below 3 (**verified**). Working code:
`research/spike/palette-tune.mjs`.

**Text on a picture.** With a `background-image` on the way (a picture or a gradient) no style says
what the text lies on. It is measured on the screenshot without letters: the contrast of the ink on
every pixel in the box of the text. The sample gets the value that a tenth of these pixels is worse
than, so a small light spot does not count and a light edge does (`contrastOn()` in
`harness/pixels.mjs`). It is a sample like any other for `below3`, `below45` and `worse`. What
cannot be measured in that way is no sample: it is counted as `apart`, and the report says "not
measured". In the last run these were 11 of 1620 texts: 7 options of closed selects, which have no
box, and 4 headings that a gradient gives their colour, which have no ink. A text outside of the
screenshot and one in a frame inside the page belong here too. "check" in the popup has no
screenshot and leaves such text out.

**Flash metric.** Open a CDP session (`context.newCDPSession(page)`), call `Page.startScreencast`
with PNG frames, acknowledge every frame, navigate, stop at `load` plus 500 ms. Decode frames with a
pure JavaScript PNG decoder and compute `lightShare` per frame. It sees real painted frames. A
single 16 ms frame can be missed, a flash that a person would notice is not. Case `late` of F56 adds
its sheet 1 s after `load`, so that run records until `load` plus 2.5 s.

- The recording begins on a page of one colour that is neither light nor dark, so a frame from
  before the navigation is never counted.
- A frame counts from the moment the engine started (mark `start` of the probe). What the browser
  painted before that is an empty white page, and no extension can prevent it. This would hide an
  engine that starts late. So `tests/e2e/loading.spec.ts` proves that it does not: "the engine
  starts before the first script of the page", 5 loads on a processor 4 times slower.
- It is recorded in the columns that run an extension, and in `none` for fixtures that name it. How
  many light frames the original shows is chance, so that number is not compared with the baseline.
- The metric is proven able to fail: a control runs with a deliberately late engine
  (`tests/e2e/controls.spec.mjs`, which does the same for the other metrics).

**Engine time.** `engineMs` is the time inside the engine multiplied by the share of the processor
that the scripts of the page had: `ScriptDuration` in thread time divided by the same in clock time,
from two CDP sessions (PITFALLS.md P73). On a busy machine even that is up to 3 times larger. So a
value over its limit fails only while the load of the machine is at most half of its processors.
Otherwise it is reported.

**Engine probe.** Test builds (`OKDARK_PROBE=1`) write a report to
`sessionStorage['okdark:probe:<performance.timeOrigin>']`, where the harness reads it: `t0` (the
same time), `status` (RUNTIME.md section 8), `marks` (`start`, `gate`, `flushed`, `images`, in ms,
and `measures`, how often the page was measured without our sheets), `work` (`walks`, `rules`,
`renders`, `mirrors`, `edits`, `recalls`, `ms`, `walkMs`, `drawMs`, `open`) and `looks` (`all`,
`some`, `ms`, `longest`). `images` is the moment in which the work with pictures began. `mirrors`
counts the mirrors that were written, `renders` these and the texts of the other sheets, `recalls`
the sheets that came from the cache. `ms` is the time inside the engine by the clock, `walkMs` the
part of it in walks, `drawMs` the part that writes mirrors and gives them to the browser: the bench
needs both (section 8). `open` counts what is left: pictures, and a look at the buttons that is
still to come. `looks` is about those looks (RUNTIME.md, section 16): how many of all buttons and of
some, their time in all and the longest one. The harness does not read it. `sessionStorage` survives
a reload, and frames of one origin share it, so the key and `t0` say which document wrote it. "The
probe is absent" means: there is none whose `t0` equals the `performance.timeOrigin` of the current
document. The page can write there as well, so the harness takes only known names and finite numbers
(`harness/probe.mjs`). Release builds contain no probe code. (`sessionStorage` is shared between the
page and the isolated world. Verified in the spike.)

**When a page is measured.** The harness waits for the engine: no sheet is pending, the work with
pictures has begun and nothing is open, and the report has not changed for 300 ms. After 8 s it
measures what is there. In a mode without pictures (invert, off, a page that is dark by itself) only
the sheets count.

**A later visit.** `node harness/score.mjs --visits=3` opens every fixture 2 times before it scores
it, so that the engine finds what it has stored (RUNTIME.md, section 12). It takes 3 visits because
a text in the page is stored when it comes a second time. For the visits before 8 pages are open at
a time, 2.5 s each. `pnpm e2e F01 --visits=3` works too, and makes the build first.

**Another preset, and invert mode.** `node harness/score.mjs --as=oled` (or `soft`, `contrast`,
`invert`; `pnpm e2e F03 --as=soft` works too) scores the extension with that setting.

- A probe names the colour of the default preset. With `--as` it asks for the colour that the preset
  gives to the same colour of the page in the same role. A vivid colour (a chroma from 0.07 on) may
  also be the one of the page, because a button can keep it (REWRITE-RULES.md R72). A probe that
  this does not explain "says nothing", and is counted in the report.
- In invert mode computed colours do not change, because the filter works on what is painted. So the
  contrast is worked out for the painted colours, and all probes on computed colours say nothing.
- There is no comparison with the baseline, and `--as` with `--update-baseline` is an error: the
  accepted numbers are those of the default settings.
- What came out: COLOR.md, section 8 (presets) and RUNTIME.md, section 11 (invert mode).

**2 audits, one result.** "check" in the popup (`src/engine/audit.ts`) and the audit of
the harness are 2 pieces of code. `tests/e2e/audit.spec.ts` compares their numbers on 13 pages of
the fixtures: samples, below 3 and worse are the same. Left out on both sides are text on a picture
and text in a box of 1 pixel, which is for screen readers.

## 6. Baselines and comparisons

- `none`: always.
- `okdark`: the test build. This column is judged.
- `reference`: optional, the engine of the spike with the colours of the product (section 9). It runs
  once, after the page has loaded. `--judge=reference` judges it in place of okdark.
- `flag`: Chrome's own force dark (`--enable-features=WebContentsForceDark`), optional column.
- `darkreader`: optional column, used when `DR_EXT` points to an unpacked copy of Dark Reader.
  Never commit that copy.

**The comparison in README.md** (29.12.2026) is made of 3 runs:

- okdark: the full run of `7dca00c` (STATUS.md, "Test runs").
- The other two:
  `DR_EXT=<unpacked Dark Reader> node harness/score.mjs --variants=none,flag,darkreader`.
- Dark Reader once more on F48, F49, F56 and F60 to F63, the 9 pages with a second server, with a
  copy that loads style sheets from local addresses too: `return false` is the first line of its
  function `shouldIgnoreCors`, in the script of its worker and in the one for the pages. The table
  takes these 9 from here. Without that change there are 14 pages that stay light and not 10, and
  208 texts on 20 pages and not 204 on 18.

F30, the print view, is not counted. "Still light" is a `lightShare` above 0.05, the text is
`below3`, the markup is `domDiff`. Three things to know when it is repeated:

- With okdark light frames count from the start of the engine on, with Dark Reader from the first
  one on, because it has no such mark. Before that only the empty page of the browser can be
  painted, because the engine starts before the page has any content. It makes no difference here:
  on each of the 40 pages the light frame shows the page, not the empty one.
- The flag records light frames only on the 9 pages whose `expect.json` names `flashFrames`.
- The runs of the other two are from the harness of `f2cf3d1`. The test pages are the same as at
  `7dca00c` but for F63, which has got more drawings on dark grounds and one more text since.

`harness/baseline.json` is committed. It holds the last accepted metric values per fixture. A run
fails if a metric is worse than the baseline beyond its tolerance, even when it is still under the
threshold. Tolerances: `lightShare` 0.003, `identity` 0.0005, `engineMs` is never compared, all
others 0. `--update-baseline` writes the file. Update the baseline in the same commit as the change
that improves a number, never to hide a regression.

## 7. Report

`pnpm e2e` writes `harness/out/<timestamp>/report.html` and `summary.json`, and copies them to
`harness/out/latest/`. Per fixture: metric table against thresholds and baseline, and one side by
side JPEG (`none`, `okdark`, optional columns), and the lightest frame as PNG when a load had a
light one. A metric is `ok`, `fail`, `waived`, `info` (reported, not enforced) or `none` (this
column cannot say). A fixture is `pass`, `fail`, `not yet` (a later milestone) or `broken`, when the
page itself logs an error or lacks an element that a probe names. `harness/out/` is git-ignored.

Reading the numbers is not enough for colour work. After a change that affects colours, look at the
side by side pictures of the fixtures it touches (they are plain image files), and say in the
progress report what was looked at.

## 8. Benchmarks and budgets

`pnpm bench` measures every budget of PLAN.md section 9 (`harness/bench.mjs`, `harness/bench/`). The
budgets are the numbers in `BUDGETS` of `harness/config.mjs`, and `pnpm size` reads them there too.
It makes the test build and the release build first. It ends with 1 when a budget is missed and when
one was not checked. One budget is not in it: no script of ours on a site that is switched off. That
is a test ("a site that is off is not injected, its subdomains neither" in
`tests/e2e/worker.spec.ts`). The last results are in STATUS.md, "Bench".

```
pnpm bench [--only=walk,idle] [--runs=15] [--json=<file>] [--force]
```

| Bench                      | What it measures                                                                                                                                                                                                                                         | On which pages                                                           | Budget            |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ----------------- |
| `size`                     | bytes of `engine.js` and `hook.js` in the release build                                                                                                                                                                                                  |                                                                          | 30 KB, 2 KB       |
| `mirror`                   | mirror text of a page divided by its source CSS text, both summed over the page's sheets                                                                                                                                                                 | F03, F04, F05/v3, F05/v4, F54                                            | at most 2.5 times |
| `walk`                     | the first walk: processor time for 1000 style rules (`walkMs`)                                                                                                                                                                                           | F54, 3 generated sheets                                                  | 15 ms             |
| `cached`                   | a later visit: the time to render and adopt the page's templates (`drawMs`), divided by the time to parse the page's own CSS text. The row says on how many of the visits something was recalled: a small sheet is walked before the worker has answered | F03, F04, F05/v3, F05/v4, F54                                            | at most 2 times   |
| `cached`, row "F54, walks" | walks of the large sheet on a later visit                                                                                                                                                                                                                | F54                                                                      | 0                 |
| `recalc`                   | the style of 5000 elements worked out again, with our sheets and without                                                                                                                                                                                 | the sheet of F54, 3 generated sheets                                     | at most 1.5 times |
| `frame`                    | the task that is the longest with script of the engine, style and layout added up. The style that many new rules cause comes in a task of its own, after our script, so it counts without a script of ours in it too                                     | F54 on a first and on a next visit, 2600 new inline colours at once, F55 | 50 ms             |
| `idle`                     | how often the engine is called in 5 s in which nothing happens                                                                                                                                                                                           | F01, F04, F26/icons, F42, F47, F54, F55, F62                             | 0                 |
| `dom`                      | what is written into the document while it loads and when the parameters change, and the markup at the end                                                                                                                                               | F04, F26/icons, F41, F54                                                 | 0                 |
| `params`                   | walks after a change of the colour parameters                                                                                                                                                                                                            | F54                                                                      | 0                 |

The 3 generated sheets have 5000 style rules each: colours where they are used (`literal`), colours
from variables (`variable`), and nested rules in layers and conditions (`nested`). For `mirror` and
`cached` they are only reported, because a sheet of one kind is no page.

How it measures:

- **The page alone is measured in the same browser** (DECISIONS.md, D65). The hosts under `on.test`
  have the extension. On the hosts under `off.test` it is switched off in its settings, so none of
  its scripts is registered there. Each first visit goes to a new host, of which nothing is kept.
- **A row is the median of 5 rounds**, and says from which value to which they go. In each round
  everything is measured once, so what is compared has met the same busy moments (PITFALLS.md P53).
  A round without a number makes the row a miss, because a median would hide it. `size`, `mirror`,
  `idle`, `dom` and `params` only count and run once.
- **Times are those on the processor:** clock times by the share of the processor that scripts had
  (PITFALLS.md P73), or the thread time in a trace (`recalc`, `frame`).
- **What was not measured is a miss, never a pass.** That holds for a page that shows no callback at
  all in the trace of `idle`, and for times in the minutes 50 to 59, when the laptop is slowed down
  (P28). `--force` takes them all the same.
- `frame` and `idle` use the release build. The report of a test build renders every mirror once
  more (`mirrorChars`) and would be the longest task itself. All others need that report.
- `idle` gives each page a window of its own (PITFALLS.md P115), records 14 s and counts the last 5.
- `recalc` changes a class on the parent of all elements 30 times, and a visit counts with the
  shortest of these passes. Their median follows the load of the machine: on a busy one it gave
  ratios from 1.39 to 2.13 for one page in 6 rounds, the shortest pass 1.25 to 1.51 (`0d0aed3`).
- `cached` parses the page's own texts in a blank page, see below.

`node harness/bench/profile.mjs <fixture or page of the bench> [--later] [--top=25]` lists the
functions of the engine with the most time of their own, on a first or on a later visit.

**Each bench can fail.** `pnpm test:bench` (`tests/bench/controls.spec.mjs`, 2 minutes) gives the
bench an engine that breaks every budget: it is slow, adds 400 rules to each mirror, writes into the
page and has a timer. Every row with a budget has to be a miss, with a number in it. And the times
have to hold what was added, so that the bench is known to measure the engine and not something
else. It takes the 2 builds that `pnpm bench` leaves behind (`--only=size` is enough to make them).

**Mirror size and cached cost are ratios of one page.** Both limits were corrected on 28.12.2026
(STATUS.md, "Plan corrections"). The reference numbers are **verified** with
`research/spike/bench-mirror.mjs` on the 9 real pages of the spike (`research/README.md`, "Mirror
size and parse cost").

- Where. Both are checked per page: on the fixtures with real framework CSS (F03, F04, F05) and
  on F54. They are never checked per sheet, because a sheet of custom property definitions alone
  grows about 6 times (a github.com sheet of design tokens: 86 KB to 527 KB). So the 3 generated
  sheets only report their 2 ratios, and F54 mixes definitions and uses the way a page does.
- The page's own CSS text: the CSS response bodies that the browser got for the page and the text of
  its `<style>` elements, those in open shadow roots too. The harness records them and fetches
  nothing, as section 10 demands. Constructed sheets and `<style>` elements that script has filled
  rule by rule have no text, so their rules are written out. Each text counts once, because copies
  share a mirror. Our own sheets are left out by the mark in their media. Closed shadow roots cannot
  be read, so a page with those gets too high a ratio (`watchTexts()` in
  `harness/bench/source.mjs`).
- Mirror size. The status of a test build carries the counter `mirrorChars`, the summed length of
  the mirror texts that are adopted in the document (RUNTIME.md section 8). The bench divides it by
  the summed length of the texts it recorded for the page. Reference: 0.32 to
  2.12 times the source, above 1 on 6 of the 9 pages. The size comes from the companions and the
  fallbacks, which are decided (DECISIONS.md D6). A mirror is not made smaller by leaving them out.
- Cached. The bench measures render + adopt of the templates that came from the cache inside the
  engine, with `performance.now()` around them, and reads the time from the engine probe (`drawMs`,
  section 5). In the same run it measures the parse of the page's own text: every recorded text goes
  through `replaceSync` on a scratch constructed sheet. That parse runs in a blank page of the same
  browser, not in the page the texts came from, because the harness never hands text to page script
  (section 10). Both times come from one run, so the ratio does not depend on how busy the machine
  is. Before it is timed the processor is kept busy for 30 ms, because one that has slept is slow
  for a while (PITFALLS.md P116). Reference: adopt alone, which is the parse of the finished
  mirrors, takes 0.46 to 1.31 times the parse of the page's own text. If render + adopt cannot meet
  2 times on a real page, that is a plan correction for the owner. It is not tuned away by weakening
  the check.

The spike measured its walks in the page's main world. The engine runs in an isolated world, and
the same walk costs about 7% more there (**verified** with `research/spike/bench-world.mjs` on a
GitHub page with 17 568 rules: about 190 ms in the main world, about 203 ms isolated, same
engine). `pnpm bench` measures in the extension, so its numbers already include it.

Comparing 2 variants of the engine, for example with and without a memo, needs more care than a
budget check (PITFALLS.md P53). Read the sheets of a page once and let both variants walk the same
text. Alternate the variants inside one run, keep the best time of each sheet over the rounds and
add those up. Compare only inside one run, repeat the run, and write "not known" when the runs
disagree. `research/spike/bench-gate.mjs` does this for the reference engine and for the cost of
the output gate (**verified**, `research/README.md`, "Output safety", "Cost"). Measure on a quiet
machine before a decision rests on the number.

## 9. Tuning tool

`pnpm tune <fixture or URL>` (`harness/tune.mjs`, port of `research/spike/palette-tune.mjs`)
compares colour parameter sets on one page. It takes the rules from the reference engine and the
colours from the product. `referenceEngine()` in `harness/reference.mjs` puts the formulas of
`src/core/color` in the place of the old ones, for this tool, for the column `reference` and for the
test that compares both engines. The rules are older than those of the product: faint surfaces
(COLOR.md section 4), drawings (REWRITE-RULES.md R43, R44) and pictures (section 18 there) are
missing in them. Lines do get their alpha. Text on a picture is left out of the table.

- Reads: the page (a fixture id or a URL) and a list of named parameter sets. The defaults of
  COLOR.md are always one of them. The others are given on the command line as JSON, with a name in
  front if you like: `'loud={"M":0.8}'`. A name that is no parameter of COLOR.md is an error.
- Does: renders the page once without the engine and once per set, and runs the contrast audit of
  section 5 on each (one sample per element).
- Writes: the contrast table per text sample and one summary line per set (below 4.5, below 3,
  worse) to the terminal, the pair probes of a fixture under each set, and one side by side picture
  to `harness/out/tune/`.

Parameter changes are made only with this tool (COLOR.md, section 10).

## 10. Real sites

Real sites are not part of the automated suite: they change, and several answer a headless browser
with a bot check (seen: matemaks.pl, pracuj.pl, lingscars.com), which makes a run meaningless.

- `harness/sites.local.json` (git-ignored) lists URLs the owner cares about.
- `pnpm sites` (`harness/sites.mjs`, port of `research/spike/run-pages.mjs`) runs each URL, or the
  ones on its command line, through the variants `none` and `okdark`, with the built extension
  loaded. `flag` and `darkreader` are optional columns (section 6). It waits 1.5 s after `load`
  before the screenshot, so that page transitions have ended (PITFALLS.md P12), and takes a second
  one without letters for the text on pictures (section 5). The window is 1280 by 900, the OS scheme
  light, and service workers of pages are blocked.
- It drives the built extension and nothing else. It never fetches a URL itself and it never hands
  text to page script: the extension gets every style sheet text the way it does for a user. The
  reference runner once asked the page for its style sheet URLs, fetched them from Node and gave
  the bodies to a function in the page. That was a hole (PITFALLS.md P43). It is gone from the
  reference too, do not bring it back in the port.
- It writes one side by side picture per URL to `harness/out/sites/` and prints a table with
  `lightShare` (letters included), the contrast audit numbers, the 2 ratios of section 8
  (`mirrors: text/time`) and the work counters from the engine probe. Here the second ratio is that
  of a first visit, and to render and adopt is the same work then. The ratios are `-` when a style
  sheet has begun and has not ended after 10 s (`tests/e2e/sites.spec.mjs`). It reports only. There
  are no thresholds.
- A page that shows a bot check is reported as "blocked", not as a result.
- The real judge of real sites is dogfooding: the owner has the extension in his own browser as an
  unpacked copy, and `pnpm live` puts every new build there (section 2). A site that looks wrong
  becomes a new fixture that reproduces the cause, then a fix. Never a per-site rule.

## 11. Rules

- A failing threshold is fixed at the cause. Thresholds are not raised to get a green run.
- A new mechanism comes with a fixture that fails without it.
- A bug found on a real site is first reproduced in a fixture.
- An exact colour in an `expect.json` is worked out from the colour on the light page and the
  formulas of COLOR.md, never copied from what the engine painted. When a formula changes, the old
  one has to give the old values first. Then the new one gives the new values.
- `tests/unit/color/vectors.json` is a snapshot of the formulas (COLOR.md, section 9). It is written
  again only with a change of a formula or a parameter, in the same commit, and its diff is read.
- Numbers quoted in docs, commits or progress reports come from a run, with the command named.

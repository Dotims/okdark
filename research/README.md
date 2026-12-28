# Research: the spike of 27/28.12.2026

Everything the plan calls "verified" was run here. This folder is evidence and an answer key. It is
not product code: one untyped file, no error handling, no reaction to page changes.

Chrome 156 (system) and Chrome for Testing 161 (Playwright), headless, Linux.

## Running the scripts

They need `playwright-core` and a Chrome binary.

```sh
cd research/spike
# until M0 has installed the project's dependencies, point at any directory that has playwright-core:
export PLAYWRIGHT_FROM=/path/to/a/project/with/node_modules
# optional: export CHROME_BIN=/path/to/chrome   (default: newest Playwright Chromium, then system Chrome)
node mechanisms.mjs
```

All of them run headless and close what they start.

| Script | What it proves | Result |
| --- | --- | --- |
| `mechanisms.mjs` + `mechanisms.html` | every rewrite rule on a real CSSOM, through computed styles | 103 of 103 pass, 0 errors, `outerHTML` unchanged |
| `controls.mjs <outdir>` + `controls.html` | 23 marks of controls drawn with CSS (ticks, chevrons, switches, arrows, icons in `data:` URLs, mask icons): contrast against what is behind them, before and after, plus a side by side picture | 21 of 23 acceptable, see below |
| `vectors.mjs` | writes `vectors.json`: 41 colours, 3 roles, JavaScript and browser result | 117 of 123 cells equal, 6 differ by 1/255 |
| `js-vs-browser.mjs` | JavaScript transform equals the browser's relative colour result | 4527 cases, max 1/255 per channel in all three roles |
| `invariants.mjs` (plain Node, no browser) | identity, bounds, idempotence, light-on-dark contrast and the border role on 200 000 colours. Block `continuity`: how far a step of 0.001 in L or C moves the output of each role, and whether a role changes the hue | COLOR.md section 7 |
| `contrast-study.mjs` | contrast after the transform on 60 000 random pairs, and the pair rule | COLOR.md section 8 |
| `palette-tune.mjs` + `palettes.html` | contrast per text sample on unusual palettes for several parameter sets, plus a side by side picture. One sample per element: 69 samples. Default sets: "first spike: M 0.8, S 0.45", "M 0.5, S 0.45", "defaults: M 0.5, S 0.3". `DM_SETS='{"name":{"M":0.4}}'` chooses others | COLOR.md section 8. Original page: 15 samples below 4.5, 5 below 3. With the defaults: 5 below 4.5, 0 below 3, 4 worse than before |
| `relative-colour-features.mjs` | `min`, `max`, `clamp`, `calc` in channels; `var()`, triplets, `color-mix`, `light-dark`, `currentColor` as origin; invalid input behaves like `unset` | pass |
| `lost-shorthand.mjs` | a `var()` shorthand followed by its longhand is unreadable through CSSOM, `cssText` and Typed OM | all three empty |
| `chrome-flag.mjs [chrome binary]` | whether a page can opt out of Chrome's force dark flag (it depends on the version), and that the flag can be detected | see below |
| `bench-recalc.mjs` | style recalc cost of literal mirrors, relative colours, `@function` | see below |
| `bench-vars-*.mjs` | cost of changing a root variable with each companion design | see below |
| `profile-walk.mjs <url>` | where a CSSOM walk spends its time | see below |
| `run-pages.mjs` | screenshots and statistics of real pages: `orig`, `poc` (reference engine), `native` (Chrome flag), `dr` (Dark Reader, needs `DR_EXT`). It waits 1.5 s after applying the engine before the screenshot, so that page transitions have ended. `DM_ENGINE=/path/to/another/engine.js` runs another engine file, to compare two versions | see below |
| `compose.mjs` | builds the 4-way comparison pictures | `research/evidence/` |
| `tojpg.mjs <in.png> <out.jpg> ...` | converts screenshots to JPEG (how the `*-light-to-dark.jpg` and `bootstrap46-forms.jpg` evidence files were made from `run-pages.mjs` output) | `research/evidence/` |
| `extension-mechanics/run.mjs` | a real MV3 extension: adoption at `document_start`, MAIN to isolated events, closed roots, link timing, cross-origin fetch, storage and worker latency | see below |

`ref-engine.js` is the reference engine. `window.__dmParamOverride` (set before it loads) changes
parameters, which is how the tuning script compares sets. Its walk statistics (`window.__dmStats`)
include `lost` (rules with lost shorthands), `unscoped` (`@scope` blocks without a prelude, which
are skipped, limit L2) and the line counters `lineBg`, `lineFg`, `lineKeep`.

## Measurements

### Style recalculation (`bench-recalc.mjs`, 6000 rules, run of 28.12.2026)

| Variant | Mirror size | Full recalc | Parameter change |
| --- | --- | --- | --- |
| page alone | | 26.2 ms | 20.8 ms |
| literal mirrors | 849 KB | 24.7 ms | 20.1 ms |
| relative colour with constants at every use | 1516 KB | 35.2 ms | 26.8 ms |
| relative colour from a variable at every use | 1601 KB | 25.6 ms | 296.7 ms |
| CSS `@function` (three variants) | 556 to 641 KB | 376 to 430 ms | 356 to 408 ms |

Literal mirrors cost nothing measurable at recalc. `@function` is 14 to 16 times slower here
(about 20 times in an earlier run) and is ruled out.

### Changing one root variable (`bench-vars-*.mjs`)

| Design | Recalc |
| --- | --- |
| page alone | 77 to 88 ms |
| relative colour from the variable at every use | 425 to 432 ms |
| companions registered with `@property` | 367 ms |
| plain companions, relative colour as fallback | 233 ms |

With realistic sharing of variables between rules: 22 ms alone, 29.5 ms with plain companions.

### Where a walk spends time (`profile-walk.mjs`, rossmann.pl, 532 KB CSS, 6893 rules)

| Step | Time |
| --- | --- |
| browser parses the CSS | 23 ms |
| flatten the rule tree | 8.9 ms |
| read every `selectorText` | 16.4 ms |
| read every `style.cssText` | 30.8 ms |
| regex prefilter on that text (1966 of 6238 blocks hit) | 25.3 ms |
| read every longhand (21 790) | 39.8 ms |
| first prototype's whole walk | 86.3 ms |
| parse the finished mirror (188 KB) | 7.9 ms |
| regex scan of the raw CSS text | 1.4 ms |
| hash of the raw text | 8.7 ms |

Reading CSSOM is the cost, not our logic. A cached mirror costs a parse of about a third of the
source size.

### Real pages with the reference engine (unoptimised, single runs, 0 errors everywhere)

| Page | Walk | Roots | Style rules | Mirrored | Companions | Recovered lost shorthands |
| --- | --- | --- | --- | --- | --- | --- |
| news.ycombinator.com | 9 to 13 ms | 1 | 98 | 35 | 0 | 0 |
| usosweb.uj.edu.pl | 62 to 91 ms | 72 | 1549 | 557 | 36 | 4 |
| getbootstrap.com 4.6 forms | 98 to 116 ms | 1 | 2406 | 732 | 24 | 0 |
| en.wikipedia.org/wiki/Color | 64 to 110 ms | 1 | 1779 | 647 | 624 | 19 |
| getbootstrap.com 5.3 forms | 64 to 125 ms | 1 | 3113 | 724 | 811 | 8 |
| react.dev/learn | 37 to 39 ms | | | | | 0 |
| developer.mozilla.org | 69 to 167 ms | 142 | | | | 3 |
| tailwindcss.com docs | 126 to 260 ms | 2 | 5860 | 2583 | 1509 | 1 |
| rossmann.pl | 101 to 253 ms | 2 | 6864 | 2060 | 789 | 10 |
| github.com repository page | 616 to 792 ms | 25 | 17 568 | 4624 | 10 374 | 111 |

Walk time varies by a factor of 2 between runs on this machine. Per 1000 rules: 15 to 60 ms.
The table was measured before the line rules existed. They add 7 to 22% (below).

### Controls drawn with CSS (`controls.mjs`, `controls.html`)

Contrast of each mark against what is behind it, on the original page and with the reference
engine. A mark is acceptable when: _ink_ is at least 3 or not below the original, _shape_ is at
least 1.25, _match_ (two colours that must be the same) is at most 1.1.

| Kind | Before | After | Verdict | Mark |
| --- | --- | --- | --- | --- |
| ink | 4.1 | 5.38 | ok | white tick on blue, rotation in the same block |
| ink | 3.12 | 6.69 | ok | white tick on blue, W3Schools pattern |
| ink | 12.63 | 11.2 | ok | dark tick on a white box |
| ink | 21 | 5.15 | ok | black chevron, rotation in another class |
| ink | 4.5 | 5.11 | ok | white chevron on a blue button |
| shape | 1.61 | 1.27 | ok | switch off: knob on track |
| shape | 3.12 | 2.8 | ok | switch on: knob on track |
| shape | 4.5 | 5.11 | ok | radio dot on blue |
| match | 1 | 1 | ok | black tooltip: arrow equals bubble |
| match | 1 | 1 | ok | grey tooltip: arrow equals bubble |
| match | 1 | 1 | ok | white popover: arrow equals bubble |
| ink | 12.63 | 3.26 | ok | dark caret on the page |
| ink | 15.43 | 15.43 | ok | white caret on a dark bar |
| ink | 3.54 | 2.08 | poor | grey triangle (select2 pattern) |
| shape | 2.84 | 1.97 | ok | spinner arc on its ring |
| ink | 11.51 | 10.98 | ok | select arrow (data URI SVG) |
| ink | 4.5 | 5.11 | ok | check mark (data URI SVG) on blue |
| ink | 4.5 | 5.11 | ok | radio dot (data URI SVG) on blue |
| ink | 21 | 15.29 | ok | close icon (data URI SVG) |
| ink | 15.43 | 11.92 | ok | mask icon, colour in the same block |
| ink | 15.43 | 1.21 | poor | mask icon, colour in another class |
| ink | 8.18 | 10.08 | ok | field text on field |
| ink | 6.9 | 9.3 | ok | disabled field text on field |

21 of 23 acceptable. With one role for every border, before the line rules and the border role
for vivid colours, the same page gave 14 of 23. The 9 poor ones were: the two white ticks (2.7 and
2.17), the white chevron (2.85), the three arrows against their bubbles (5.77, 2.2 and 1.29, where
1 is wanted), the white caret on the dark bar (1.06), and the two that are still poor today.

### Line rules on real pages (`run-pages.mjs` with and without `DM_ENGINE`)

How many line colours left the plain border role, counted with the final engine (the one of the
103 checks). All 9 pages: 0 errors, 0 blocked.

| Page | Continue a surface (`bg`) | Ink (`fg`) | Kept |
| --- | --- | --- | --- |
| getbootstrap.com 4.6 forms | 202 | 40 | 84 |
| rossmann.pl | 118 to 122 | 39 to 43 | 33 |
| pl.wikipedia.org | 40 | 2 | 14 |
| usosweb.uj.edu.pl | 23 | 18 | 49 |
| getbootstrap.com 5.3 checks | 19 | 2 | 0 |
| en.wikipedia.org/wiki/Color | 17 | 0 | 0 |
| github.com repository page | 10 | 3 | 0 |
| tailwindcss.com docs, news.ycombinator.com | 0 | 0 | 0 |

rossmann.pl does not serve the same style sheets on every load (6229 to 7082 rules over 6 runs),
so its counts move with the load: the ranges of the table are those 6 runs.

The engine before the line rules against the engine with them. Both comparisons were measured
before the last checks were added:

- pixels that differ between the two engines: tailwindcss.com 0, github.com 0.02%, Wikipedia
  0.16%. Larger shares on the Bootstrap pages, Hacker News and rossmann.pl came from adverts,
  changing content and a cookie dialog in mid transition, not from the engine. Seen in the
  pictures: the outline button of rossmann.pl has a light outline that matches its text;
- cost: the walk got 7 to 22% slower (medians of 3 alternating runs: rossmann.pl 147 to 180 ms,
  github.com 502 to 547 ms, tailwindcss.com 162 to 174 ms).

### Extension mechanics (`extension-mechanics/`, page with CSP `style-src 'self'; script-src 'self'`)

- A constructed sheet adopted from the isolated world at `document_start` restyles the page.
  `<html>` exists at that moment, `<head>` does not. 0 nodes and 0 attributes added.
- The page sees our sheet in `document.adoptedStyleSheets`.
- Events dispatched by a MAIN world script arrive in the isolated world synchronously: 2 events for
  2 `insertRule` calls, 1 for `attachShadow`.
- `chrome.dom.openOrClosedShadowRoot(host)` returns a closed root, and a sheet can be adopted into
  it.
- The `load` event of a `<link>` was captured before first paint in 3 of 3 runs.
- A cross-origin sheet without CORS: `cssRules` throws `SecurityError`, the service worker fetched
  its text.
- `chrome.storage.local.get`: 5 ms warm, 37 to 124 ms in the top frame of a cold navigation, about
  7 ms in subframes, the same for a 200 KB value. Service worker round trip: 5 to 131 ms.

### Chrome's force dark flag (`chrome-flag.mjs [chrome binary]`)

With `WebContentsForceDark` enabled, on a page of white boxes:

| | Chrome 156 (system) | Chrome for Testing 161 |
| --- | --- | --- |
| box with `color-scheme: only light` | darkened (18, 18, 18) | stays light |
| `<meta name="color-scheme" content="only light">` added | all darkened | boxes without a `color-scheme` of their own stay light |
| `:root { color-scheme: only light }` added as CSS | all darkened | the boxes inside are still darkened |
| probe with `background-color: canvas; color-scheme: light` | `rgb(18, 18, 18)` | `rgb(18, 18, 18)` |

Without the flag the probe computes to `rgb(255, 255, 255)`. So an opt-out exists only in the newer
version and only in part, and detection works in both. The script uses the default binary of
`_env.mjs` (Playwright's Chromium first). Pass a path to test another one.

### Dark Reader 4.9.138, for comparison

`inject/index.js` 377 409 bytes, injected into every frame of every page by a static manifest entry.
`config/dynamic-theme-fixes.config` 864 652 bytes of per-site fixes. 1430 open issues on 27.12.2026.

## Evidence pictures (`research/evidence/`)

All of them were regenerated with the final engine (the one of the 103 checks). The page shots
were taken after the page transitions had ended (1.5 s after the engine was applied).

| File | Shows |
| --- | --- |
| `wikipedia-4way.jpg`, `hackernews-4way.jpg`, `rossmann-4way.jpg`, `usosweb-4way.jpg` | original, Dark Reader, Chrome's flag, reference engine |
| `github-light-to-dark.jpg`, `bootstrap53-light-to-dark.jpg`, `tailwind-light-to-dark.jpg`, `bootstrap46-forms.jpg` | reference engine on pages forced to their light theme |
| `palettes-before-after.jpg` | palette fixture: original, first spike parameters (`M 0.8, S 0.45`), current defaults |
| `controls-before-after.jpg` | controls drawn with CSS: original, reference engine |

## Defects the reference engine still has

These are the inputs for M3 to M8, not surprises:

1. Dark text over a light photo becomes light text over a light photo (rossmann.pl hero). M8.
2. A dark logo with a transparent background disappears (Wikipedia wordmark). M8.
3. Images with a white background stay white. M8.
4. Inline SVG pictures: every paint is treated as ink, so a chart with a white background rect and
   dark bars ends up light on white (limit L10, rules R43 and R44 in M4).
5. Lost shorthands inside constructed sheets cannot be recovered (limit L4).
6. Anonymous cascade layers, prelude-less `@scope`, inline `!important` (limits L1 to L3). An
   `@scope` without a prelude is skipped and counted as `unscoped`.
7. The grey part of the border role is not the identity on dark sections, wherever a line rule
   does not catch the line first (COLOR.md section 10, item 1).
8. Contrast on vivid backgrounds is reduced in a few cases (COLOR.md section 8).
9. The walk is unoptimised and blocks the main thread (M6: memo, slicing, cache).
10. No reaction to anything that happens after it ran once (M3, M4).
11. Mid grey ink drawn with borders gets dim: the grey triangle of a select goes from 3.54 to 2.08
    (COLOR.md section 10, item 4, tuning in M7).
12. A mask icon whose colour is set in another rule ends up dark on dark: 15.43 to 1.21 (limit
    L11).
13. A line whose surface the lookup cannot reach keeps the border role. Bootstrap 4 declares its
    tooltip bubble and its arrow under selectors that share no path, so the arrow comes out grey
    under a black bubble (limit L12).
14. The white knob of a switch that is off is faint on its track: 1.61 to 1.27 (limit L13).
15. An SVG in a `data:` URL is taken for an icon by its colours and its `viewBox` alone: a large
    decorative shape with at most 3 colours and a near square `viewBox` gets its dark paints
    turned light. Its inner contrast rule sees default black only in simple SVGs (no `<g fill>`,
    no `<style>` element). Icons in SVG files behind a normal URL are not touched: M8 (limit L14,
    read from the rule, not measured on a page).
16. A presentational attribute beats a page rule inside a cascade layer, the reverse of what the
    page does (limit L15, read from the rule, not measured on a page).

## Sites that could not be tested

matemaks.pl, pracuj.pl and lingscars.com answered the headless browser with a bot check.

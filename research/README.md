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
| `mechanisms.mjs` + `mechanisms.html` | every rewrite rule on a real CSSOM, through computed styles, and hostile page text (checks T46 to T56). Usage: `[DM_ENGINE=/path/to/another/engine.js] node mechanisms.mjs`. `DM_ENGINE` runs today's checks on an older engine | 118 of 118 pass, 0 errors, `outerHTML` unchanged |
| `fuzz-gate.mjs` + `fuzz.html` | the output gate against the browser's own parser. For a random text: whenever the gate lets it be written, a sheet built around it the way the engine builds it must hold exactly the rules and declarations that were written around it. A fixed seed gives the same cases every run. Usage: `[SEED=1] [CASES=60000] node fuzz-gate.mjs` | 750 000 texts, 0 broke a sheet, see "Output safety" |
| `fuzz-gate-mutants.mjs` | whether `fuzz-gate.mjs` has teeth. Each mutant is the engine with one part of the gate taken out, and the fuzz run must fail on every one. Usage: `[CASES=2000] node fuzz-gate-mutants.mjs` | 15 of 15 mutants caught |
| `fuzz-hostile.mjs` + `fuzz.html` | hostile text in every place where page text reaches our sheets, then the whole engine runs. A case fails when a mirror holds a rule or a property the page does not account for, or when the rule written after the hostile one is lost. A fixed seed gives the same cases every run. Usage: `[DM_ENGINE=/path/to/another/engine.js] [SEED=1] [CASES=6000] [SHOW=5] node fuzz-hostile.mjs` | 24 000 cases, 0 failed, 0 engine errors, see "Output safety" |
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
| `profile-walk.mjs <url>` | where a CSSOM walk spends its time. It reads the style sheet texts the browser itself loaded and fetches nothing | see below |
| `bench-world.mjs <url>` | walk time of all readable sheets of one page load, in the page's main world and in an isolated world (where a content script runs). `DM_ENGINE=/path/to/another/engine.js` adds a second engine file to compare | see "Output safety" |
| `bench-gate.mjs <url>` + `fuzz.html` | what the output gate costs in a walk. The sheets of a page are read once, then every engine walks the same text. Cold walks: an engine is evaluated again before each walk, as on a page load, the engines alternate, every sheet keeps its best time over the rounds and the result is the sum of those. It always runs 3 engines: `no gate` (the reference engine with `sure()` answering true at once), `reference` and `memo` (the reference engine with the answers of `sure()` kept in a `Map` by text). More engines by `name=path`. It prints per engine the time, the percent over `no gate`, the time per 1000 rules, the counters and the mirror size. Usage: `[ROUNDS=30] node bench-gate.mjs <url> [name=/path/to/another/engine.js ...]` | see "Output safety", "Cost" |
| `bench-mirror.mjs <url> [<url> ...]` + `fuzz.html` | how big the mirrors of a page are and what they cost to parse, next to the page's own CSS. For each page it reads the sheets once (as `bench-gate.mjs` does), walks them in the blank page with the reference engine, and prints: sheets, rules, KB of source CSS, KB of mirror text, their ratio, the largest growth of one sheet, the time to parse the page's own CSS text and the time to parse the mirrors (both with `replaceSync` on a new constructed sheet, best of 7, same run), their ratio, engine errors, and the mirror's declarations by kind | see "Mirror size and parse cost" |
| `run-pages.mjs` | screenshots and statistics of real pages: `orig`, `poc` (reference engine), `native` (Chrome flag), `dr` (Dark Reader, needs `DR_EXT`). In mode `poc` the engine runs in an isolated world of the main frame, like a content script, with the style sheet texts the browser itself loaded: the script fetches nothing. It waits 1.5 s after applying the engine before the screenshot, so that page transitions have ended. `DM_ENGINE=/path/to/another/engine.js` runs another engine file, to compare two versions | see below |
| `compose.mjs` | builds the 4-way comparison pictures | `research/evidence/` |
| `tojpg.mjs <in.png> <out.jpg> ...` | converts screenshots to JPEG (how the `*-light-to-dark.jpg` and `bootstrap46-forms.jpg` evidence files were made from `run-pages.mjs` output) | `research/evidence/` |
| `extension-mechanics/run.mjs` | a real MV3 extension: adoption at `document_start`, MAIN to isolated events, closed roots, link timing, cross-origin fetch, storage and worker latency | see below |

`ref-engine.js` is the reference engine. `window.__dmParamOverride` (set before it loads) changes
parameters, which is how the tuning script compares sets. Its walk statistics (`window.__dmStats`)
include `lost` (rules with lost shorthands), `unscoped` (`@scope` blocks without a prelude, which
are skipped, limit L2), `unclosed` (declarations and blocks whose text is not closed, which are
not written, R55), `asked` (questions that the gate put to the browser's parser, R52) and the line
counters `lineBg`, `lineFg`, `lineKeep`.

Page text gets into its sheets only checked (REWRITE-RULES.md section 17). `sure` and `judge`
answer whether a text is closed, and the writers `fits`, `wrap` and `whole` put every block and
every declaration through them. The other helpers only prepare text: `cssString` writes every
string the engine builds, `propName` and `CSS.escape()` write names, `uncomment` and `tidy` clean
value text without cutting an escape, `declList` splits the text of a keyframe, `topComma` finds
the end of a `var()` name, `blankOut` makes the copy of a style sheet source that the scan for
lost shorthands runs on, and `absFor` rewrites a whole `url()` token. What each of them closed:
"Output safety" below.

`_env.mjs` finds Playwright and the Chrome binary, and has the two helpers that keep the runners
from fetching anything for a page: `sheetBodies(page)` keeps the bodies of the style sheets the
browser itself loaded (Playwright `response` events with resource type `stylesheet`, an ok status
and content type `text/css`, keyed by the first and the final URL), and `isolatedWorld(ctx, page)`
runs code in an isolated world of the main frame through CDP (`Page.createIsolatedWorld`), like a
content script. `run-pages.mjs` and `profile-walk.mjs` use both, `bench-gate.mjs` and
`bench-mirror.mjs` the first, `bench-world.mjs` the second.

`extension-mechanics/ext/sw.js`, the worker of the test extension, still fetches whatever its
content script asks for and returns the length and the first 40 characters. It exists to measure
on the local test site only. It is not a model for the product worker, which follows
ARCHITECTURE.md section 8.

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
| parse the first prototype's finished mirror (188 KB) | 7.9 ms |
| regex scan of the raw CSS text | 1.4 ms |
| hash of the raw text | 8.7 ms |

Reading CSSOM is the cost, not our logic. That still holds. The mirror of this table is the first
prototype's: it wrote no companions and no fallbacks, so its mirror was about a third of the
source, and a cached mirror cost a parse of that size. Neither is true for the reference engine,
whose mirror of the same site is larger than the source ("Mirror size and parse cost" below).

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

Every walk time in this file, except those under "Output safety", was measured in the page's main
world with the engine before the output safety work. The output gate of that work adds between
a fifth and a third to a first walk on the one page where it was measured, and an isolated world,
where the product runs, about 7% more ("Output safety", "Cost").

### Mirror size and parse cost (`bench-mirror.mjs`, run of 28.12.2026)

`node bench-mirror.mjs <url> [<url> ...]` with the 9 real pages of the table. For each page the
script reads the sheets once (the bodies the browser itself loaded and the text of inline
`<style>` elements, as `bench-gate.mjs` does), puts them into the blank `fuzz.html` and walks them
with the reference engine. A parse time is the best of 7, with `replaceSync` on a new constructed
sheet per text, for the page's own CSS text and for the mirrors in the same way and in the same
run. The machine was busy (load 27 to 50): compare the mirror with the source inside a row, not
one row with another.

| Page | Sheets | Rules | Source CSS | Mirror text | Mirror / source | Parse of the source | Parse of the mirrors | Parse ratio |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| github.com/darkreader/darkreader | 24 | 17 556 | 2560 KB | 5217 KB | 2.04 | 95.1 ms | 124.7 ms | 1.31 |
| tailwindcss.com/docs/installation | 2 | 5860 | 642 KB | 1360 KB | 2.12 | 28.0 ms | 36.6 ms | 1.31 |
| getbootstrap.com/docs/5.3/forms/checks-radios/ | 2 | 3110 | 275 KB | 462 KB | 1.68 | 12.4 ms | 10.2 ms | 0.82 |
| getbootstrap.com/docs/4.6/components/forms/ | 5 | 2403 | 203 KB | 110 KB | 0.54 | 8.3 ms | 4.2 ms | 0.51 |
| en.wikipedia.org/wiki/Color | 15 | 1779 | 379 KB | 517 KB | 1.36 | 14.7 ms | 12.7 ms | 0.86 |
| pl.wikipedia.org/wiki/Kraków | 13 | 3018 | 576 KB | 838 KB | 1.46 | 22.8 ms | 21.8 ms | 0.96 |
| news.ycombinator.com | 1 | 98 | 7 KB | 2 KB | 0.32 | 0.3 ms | under 0.1 ms | not meaningful |
| www.rossmann.pl | 8 | 6337 | 544 KB | 699 KB | 1.29 | 17.3 ms | 17.3 ms | 1.00 |
| usosweb.uj.edu.pl (news page) | 11 | 1403 | 170 KB | 95 KB | 0.56 | 8.5 ms | 3.9 ms | 0.46 |

0 engine errors on all 9. The rule counts differ a little from the other tables of this file,
because here the text of inline `<style>` elements is walked as sheets, and because the pages
change. The other tables keep their own counts.

What the table says:

- The mirror text is 0.32 to 2.12 times the source CSS. It is larger than the source on 6 of the
  9 pages and above 0.5 times on 8.
- Parsing the finished mirrors takes 0.46 to 1.31 times the parse of the page's own CSS text
  (news.ycombinator.com is too small to give a ratio). Per 1000 source rules that is 1.75 ms
  (Bootstrap 4.6) to 7.2 ms (Wikipedia; github.com 7.1 ms). Rules per page is a poor measure
  here: Wikipedia has few rules and heavy ones. Per MB of mirror text the parse is steadier: 22
  to 41 ms.
- The largest growth of one sheet: a github.com sheet of design tokens, 86 KB to 527 KB, about 6
  times. That page has 4 such sheets. (The script looks at sheets with more than 20 000
  characters of source for this.)
- What the github.com mirror is made of, as declarations by kind: 25 066 companions that hold
  `var()`, 18 205 companions with a literal colour, 6183 properties with `var()`, 2637 colour
  properties. Their text, from a scratch measurement on the saved sheets that is not in the
  repository: companions with `var()` about 2468 KB (about 98 characters each), properties with
  `var()` about 1471 KB (about 238 each: the fallback formula), literal companions about 962 KB
  (about 53 each), selectors 295 KB.

Why a mirror is this large: every custom property that holds a colour gets 3 companions
(REWRITE-RULES.md section 5), and a `var()` use carries its fallback (section 4). Both follow
from decisions already made (DECISIONS.md D5 and D6). It is not a defect, and M6 cannot optimise
it away.

The first prototype wrote neither. Its numbers for rossmann.pl ("Where a walk spends time" above:
188 KB of mirror for 532 KB of CSS, parsed in 7.9 ms) became 2 budgets of the plan, and both were
wrong for the reference engine: the same site has 699 KB of mirror for 544 KB of source today.
They were corrected on 28.12.2026 (PLAN.md section 9, STATUS.md "Plan corrections", PITFALLS.md
P54).

What a cached visit costs (the cache is **designed** and built in M6). It still skips the CSSOM
walk, which takes hundreds of milliseconds on the github.com page ("Real pages" above, and
"Cost" under "Output safety"). It pays the parse of the finished mirrors: 125 ms there in this
run, 1.31 times the parse of the page's own CSS. So on a page built from CSS variables a repeat
visit costs about one more parse of the page's CSS, not a third of one. Rendering a template into
mirror text comes on top of that. It is designed, not built, so its share is not measured.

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

How many line colours left the plain border role, counted with the engine of step 1 of "Output
safety". The final engine gives every count again: all 9 pages 0 errors, 0 blocked, `unclosed` 0,
`asked` 0. The counts are also the same with the engine before the output safety work.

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

## Output safety (28.12.2026)

A sheet we adopt covers a whole document or shadow root. Page text that ends a string or a block
inside it becomes rules of ours (REWRITE-RULES.md section 17). An automatic security review runs
on every commit of this repository. It looked at the engine 3 times. Each time its finding was
first reproduced by a test, and then more holes of the same class were looked for.

| Round | Engine reviewed | The review flagged | Found on the way | The fix |
| --- | --- | --- | --- | --- |
| 1 | the first engine, commit `d3f8c40` | 3 places: the string escape of the inline style selector, and 2 scripts that fetched URLs named by a page | 3 more: a lost shorthand forged from inside a string, custom property names, the rewriting of `url()` | step 1, commit `34e860d`. Input gates: each kind of page text got one way in, and a list of raw inputs had to pass a gate that counted brackets. Checks T46 to T51 |
| 2 | step 1, commit `34e860d` | 1 place: the name of a `var()` in text cut from the source was found with a split at the first comma, blind to quotes | 4 more: `CSSPropertyRule.name` comes unescaped, a value that ends open inside `env()`, a keyframe block whose last custom property ends open, a refused declaration recovered from the source | step 2, commit `c790131`. Check what is written, every block and every declaration, with a one-pass reading plus a hand-written exact reading of CSS tokens. Checks T52 to T55 |
| 3 | step 2, commit `c790131` | 1 place: the exact reading disagreed with the browser (`<!--` before `url(`, CR LF after a hex escape) | a generator aimed at `url(` broke the sheet with 74 of 60 000 texts in every context. The fuzz test had found 3 disagreements before: `#url({)`, a selector that starts with `@media`, U+0000 before `URL(`. That makes 5 in one hand-written reader | the final engine, commit `bdaebdd`. No model of the tokenizer: `sure()` answers only when every reading agrees, the browser's own parser judges the rest. Check T56 |

The cause of round 2 was the design of step 1: a list of raw inputs is never complete. The cause
of round 3 was the design of step 2: a model of the tokenizer. Decision records: DECISIONS.md D30
and D32. The traps: PITFALLS.md P38 to P52.

### Proof

`mechanisms.mjs` on today's `mechanisms.html`, with the engine file of each commit
(`DM_ENGINE=/path/to/older/engine.js node mechanisms.mjs`, the commands are below):

| Engine | Checks that pass |
| --- | --- |
| the first engine | 102 of 118 |
| step 1 | 112 of 118 |
| step 2 | 116 of 118 (T51 and T56 fail) |
| final | 118 of 118 |

With the first engine the old check "T16 fill attribute black" fails as well, because one
`bgcolor` attribute with a form feed broke the whole attribute sheet. Several of the cases are
real CSS injection, marked in the tables below: an element that no rule of the page touches got
its colour from a rule that existed only inside page text.

Round 1, what the first engine did:

| Check | Case | The first engine | Now |
| --- | --- | --- | --- |
| T46 | inline style with a form feed: `color:#333;<FF>]){} #t46p{color:rgb(1, 2, 3)!important} y[a="` | **injection.** The text went into `[style="..."]` with only `\`, `"` and the line feed escaped. CSS preprocessing turns a form feed into a newline and a newline ends a string, so the rest of the attribute became rules of our sheet: the probe got `rgb(1, 2, 3)`, and every inline rule after it was lost | written with `cssString()`: the element gets its rule, the probe keeps its colour, the next inline rule is there |
| T46b | inline style with a carriage return | the same hole: the string ended and the rule was lost | gets its rule |
| T46c | `bgcolor` with a form feed | the same hole in the attribute sheet: the whole sheet broke | gets its rule |
| T47 | `url('?a\') foo')` in a custom property | breakage. The pattern rewrite lost the closing quote, and with it the rules after | one whole token, written back with `cssString()`: the rule after it is mirrored |
| T47b | `url('im\61 ge.png')` | breakage. The URL was resolved without unescaping: `im/61%20ge.png` | unescaped first: `image.png` |
| T48 | `--t48: #fff \ ` (an escaped space at the end) | breakage. `trim()` cut the space, and the backslash then escaped our `;` | `tidy()` keeps the escape whole |
| T49 | `content:"x;border:var(--x) solid;"` in a block with a lost `border` shorthand | **injection.** The source scan of R25 read the text inside the string as a declaration, so the wrong variable was used: `rgb(211, 0, 0)` where the `bd` of `#0d6efd`, `rgb(4, 101, 239)`, was right | the scan runs on a blanked copy: the right variable |
| T49b | `content:"x;background:var(--z, 'a) "`, and a string in a nested rule | **injection**, the same hole. The cut text had an open quote and was written into the mirror: the text of the string in the nested rule became live rules, and the probe got `rgb(1, 2, 3)` | the cut text must be closed: the probe and the next rule keep their colour |
| T50 | a custom property whose name has escaped characters | **injection.** `style[i]` gives the name unescaped. Written as is, the `}` closed our rule and the rest of the name was a rule | the name is written with `CSS.escape()` |
| T51 | `color: var(--x, "open` at the end of a `<style>` element | breakage. Written with the open string | not written, and counted in `unclosed` |

The first case is reachable from plain markup: `&#12;` and `&#13;` give a form feed and a carriage
return inside an attribute value.

Round 2, what the engine of step 1 did:

| Check | Case | The engine of step 1 | Now |
| --- | --- | --- | --- |
| T52 | `background: var(") } #t52p{color:rgb(1 2 3)!important} x{ , " y)`, then `background: var(--t49q)` and `background-color: #fff` in the same block | **injection.** The browser refuses the first declaration. The source scan recovered it all the same, and the name of its `var()` was cut at the first comma, which sits inside the string: the probe got `rgb(1, 2, 3)` | a recovered declaration is used only if `CSS.supports` accepts it. The name of a `var()` ends at the first top-level comma and must be a whole custom property name |
| T53 | `@property --t53\}\#t53p\{color\:rgb\(1\,2\,3\)\!important\}x\{ {...}` | **injection.** `CSSPropertyRule.name` comes unescaped. Written as is, the name closed our rule and the rest of it became a live rule | the name is written with `CSS.escape()` (`propName`) |
| T54 | inline style `color:#333;background-color:env(t54, 'open` | breakage. A value with `env()` was not on the list of raw inputs. It was written open and swallowed the next inline rule | the declaration is not written, the element keeps its `color`, the next inline rule is mirrored |
| T55 | `@keyframes t55k{to{color:#343a40;--t55:"open` at the end of a `<style>` element | breakage. The text of the keyframe ends open, and the block was not mirrored | the text is split with `declList` and each declaration is checked: the open one is left out, `color` stays |

Round 3, what the engine of step 2 did:

| Check | Case | The engine of step 2 | Now |
| --- | --- | --- | --- |
| T56 | inline style `color:#333;--t56:#fff <!--url(/*)"*/)` | breakage. The hand-written reader took `--url` for a function name and called the text closed. The browser reads `<!--` as one token and then a url token, so the text ends inside an open string and swallows the next inline rule | `sure()` does not decide a text with `<!--`. The parser judges it: not written, the next inline rule is mirrored |

### Runs of the final engine

| Script | Run | Result |
| --- | --- | --- |
| `mechanisms.mjs` | the check page | 118 of 118, 0 errors, `unclosed` 4 (T51, T54, T55, T56), `asked` 4 |
| `fuzz-gate.mjs` | seeds 1, 2 and 3 with 250 000 texts each | 750 000 texts, 0 broke a sheet in all 15 contexts. `sure()` answered 23 878 of the 250 000 texts of seed 1 alone, about 9.6% of this hostile mix |
| `fuzz-gate-mutants.mjs` | 15 copies of the engine, each with one part of the gate taken out: 8 in `sure()`, 5 in `judge()`, 2 in `fits()` | 15 of 15 caught, each by a fixed row |
| `fuzz-hostile.mjs` | seeds 1, 2 and 3 with 8000 cases each | 24 000 cases, 0 failed, 0 engine errors. 323, 357 and 340 declarations or blocks refused |
| `fuzz-hostile.mjs` with `DM_ENGINE` | 6000 cases on the older engine files | 1058 failed on the first engine, 592 on the engine of step 1 |
| `controls.mjs` | the controls page | 21 of 23, with the same two poor marks |
| `run-pages.mjs poc`, light scheme | the 9 real pages | every count as before (rules, mirrored, line decisions, lost, recovered), 0 errors, 0 blocked, `unclosed` 0, `asked` 0 |

Notes on these runs:

- The gate fuzz takes a random text and asks the gate. Whenever the gate lets the text be written,
  a sheet built around it the way the engine builds it must hold exactly the rules and
  declarations that were written around it. It does that in 15 contexts: custom property value,
  property value, last in a block, before `!important`, inside our brackets, in a nested rule,
  selector, nested selector, selector in a block, `@media`, `@supports`, `@container`, `@layer`,
  `@scope`, a name in brackets. Half of the cases are built around `url(` (39 prefixes, 19
  spellings, 22 bodies). 24 fixed rows come first: texts that got through an earlier gate, and
  one text for each part that a mutant takes out.
- The hostile fuzz puts hostile text into 33 positions of a page and runs the whole engine. A case
  fails when a parsed mirror holds a rule that the page does not account for or a property outside
  the engine's vocabulary, or when the rule written after the hostile one is lost.
- 2 tests that were in the judge at first survived the mutants: "no nested rule in the scratch
  rule" and "exactly 2 declarations". They were redundant and were removed. The test that the
  second rule is still there also survives when it is taken out. It is kept as a direct statement
  of what is asked, and it is not proven needed.
- A mutant whose text is not found in the engine exactly once stops the mutant run with an error.
- Before `sure()` let a lone `<` through, github.com asked the parser 39 times and
  tailwindcss.com 8 times, all for media queries such as `(width <= calc(-0.02px + 48rem))`.
- "Recovered" on github.com is 109 or 111 from one load to the next with the same engine (3 loads:
  109, 111, 111): the page varies, not the engine. On 24 saved sheets of that page the count is
  111 every time.
- On those saved sheets (2560 KB of CSS, 17 556 rules, 5217 KB of mirror) the mirror text of the
  final engine is byte for byte the mirror text of step 2.
- The judge works in an isolated world, which is where a content script runs. The engine was
  evaluated in a world made with CDP `Page.createIsolatedWorld` on `mechanisms.html`: the scratch
  sheet and `crypto.getRandomValues` work there, the page ends with the same stats as in the main
  world (`unclosed` 4, `asked` 4), and the page's main world cannot see the gate or the random
  name (`typeof window.__dmGate` is `"undefined"` there). `bench-world.mjs` walks a real page in
  both worlds: tailwindcss.com, 2 sheets, 1360 KB of mirror in each.

To run them again:

```sh
cd research/spike
node mechanisms.mjs
SEED=1 CASES=250000 node fuzz-gate.mjs     # then SEED=2 and SEED=3
node fuzz-gate-mutants.mjs
SEED=1 CASES=8000 node fuzz-hostile.mjs    # then SEED=2 and SEED=3
node controls.mjs <outdir>
DM_SCHEME=light node run-pages.mjs poc <outdir> <url...>
# an older engine: write its file to the temp directory and point DM_ENGINE at it
old="${TMPDIR:-/tmp}/okdark-engine-34e860d.js"
git show 34e860d:research/spike/ref-engine.js > "$old"
DM_ENGINE="$old" node mechanisms.mjs
DM_ENGINE="$old" CASES=6000 node fuzz-hostile.mjs
rm "$old"
```

`DM_ENGINE` is read by `mechanisms.mjs`, `fuzz-hostile.mjs`, `fuzz-gate.mjs`, `run-pages.mjs` and
`bench-world.mjs`. `bench-gate.mjs` takes older engines as `name=path` arguments ("Cost" below).
`fuzz-gate.mjs` needs an engine that exposes `window.__dmGate`, which only the final engine does.
The commits: `d3f8c40` is the first engine, `34e860d` step 1, `c790131` step 2.

### Browser facts behind it (Chrome for Testing 161)

Text that ends open:

- `style.setProperty('--p', 'var(--x) url("a')` is accepted, and `getPropertyValue` returns it
  unchanged, still open. The same for `"abc` and `a { b`. So raw value text can end open when the
  declaration is the last thing in its sheet or attribute.
- A trailing backslash reads back with U+FFFD appended. An open comment is dropped.
- A stray `)` and a `;` outside brackets are rejected: the value stays empty.
- An open string or bracket at the end of a sheet is closed by the end of the file:
  `CSS.supports('background', 'var(--x, "open')` is true.
- Values with `env()`, `attr()`, `if()` and dashed functions are handed back raw and can end open.
  So can the `initialValue` of `@property`, which keeps comments, and the `style.cssText` of a
  keyframe, which keeps raw custom property and `var()` text.

What the browser hands back:

- Comments inside a custom property value are kept in the text (`#fff /* " */ red`).
- `getPropertyValue` of a declaration that holds `var()`, custom or not, returns the author's text
  from the first to the last token: comments, runs of spaces and CR LF are kept.
- Unescaped: a custom property name from `style[i]` (`--e\;x\}y` reads back as `--e;x}y`, while
  `cssText` keeps the escapes), `CSSPropertyRule.name`, `CSSKeyframesRule.name`,
  `CSSCounterStyleRule.name`, `CSSFontPaletteValuesRule.name`.
- Escaped: `selectorText`, the start and end of `@scope`, `CSSLayerBlockRule.name`,
  `CSSContainerRule.conditionText` and `containerName`, `CSSPositionTryRule.name`, the `cssText`
  of `@namespace`.
- The `conditionText` of `@supports` is raw, comments kept. `mediaText` keeps balanced text such
  as `(foo {x} bar)`.
- Not checked: the fields `layerName` and `supportsText` of `CSSImportRule`. The gate covers them
  by structure.
- `@namespace` rules and selectors with a namespace prefix are mirrored (seen, not a check).

How the parser reads:

- A property that is not custom, with `var()` in it, refuses a top-level `{}` block next to other
  text and a top-level `!`. A custom property takes `a {b} c`.
- `<!--` is one token: `<!--url(x)` is that token and a url token. `<!---url(` is a function.
- `\75<CR><LF>rl(` is `url(`, because CR LF after a hex escape is one whitespace.
  `\75<CR><CR>rl(` is not. `\url(`, `u\72l(`, `ur\6c (` and `\55 RL(` are `url(`.
- `#url(` and `@url(` are a hash or an at-keyword and a plain bracket.
- A function: `5url(`, `1e3url(`, `-url(`, `--url(`, `_url(`, and `url(` after a non-ASCII
  character or after U+0000. A url token: `5%url(`, `5.url(`, `.url(`, `+url(`, `-->url(`.
- U+0000 becomes U+FFFD, a name character, before tokens are read.
- Inside a style rule `--x:hover{...}` and `\2d-x:y{...}` are custom property declarations: the
  value swallows the block. `o{color:red;--x:hover{--b:1}}` gives `o` the properties `color` and
  `--x` and no nested rule. At the top level and directly inside `@media` Chrome drops such a
  rule, so no rule of a real sheet has a selector that begins this way. `o{-x:hover{}}` (one dash)
  is a nested rule, `x--y:hover{}` is a normal rule.
- At the top level of a sheet `<!--@media ...{}` begins an at-rule: the `<!--` is skipped there.
- Inside a style rule a declaration that fails is read again as a nested rule when the text before
  `{` is a selector: `p{color:is(a) zz{color:red};--b:1}` gives a nested rule `& color:is(a) zz`.
  With a space after the colon (`color: is(a), html:has(&) zz {color:red}`) the text is no
  selector and nothing is made. This is why the value of a property that is not custom is judged
  strictly.
- In a scratch sheet that is adopted nowhere an `@import` is dropped. Nothing loads.

### What the reference engine does now

The comment "What may be written" in `ref-engine.js` starts the part that decides. Everything
else only prepares text.

- `sure(text)`: one pass, pure. True only when every way of reading the text agrees that it is
  closed: brackets `()` and `[]` close in the order they were opened (at most 64 deep), strings
  are closed and hold no raw line break, escapes are whole, a `url(` holds only characters that
  mean the same in a url token and in a function, and there is no `{`, `}`, `;`, `@`, `<!--` or
  comment outside strings. False means "not decided here".
- `judge(text, strict)`: asks the browser's parser. The text is written between 2 marks into one
  declaration of a scratch `CSSStyleSheet` that is adopted nowhere, with a second rule behind it:
  `a{P:var(--Ma) TEXT var(--Mb)}M{}`. `P` is `color` when `strict`, else a custom property. `M` is
  a random name, made once per engine start with `crypto.getRandomValues`. True only if the sheet
  has exactly 2 rules, the second is `M`, and the value read back starts with the first mark and
  ends with the second. A text that ends in an odd number of backslashes is refused before that.
- `closed(text, strict)`: `sure(text) || judge(text, strict)`.
- `fits(head, text)`: a prelude. `head` is our own keyword (`@media ` and so on) or empty for a
  selector. With an empty head the text must not begin, after whitespace, with `-`, `\`, `/` or
  `@`, and the judge is asked about it only when it holds no `@`.
- `wrap(head, text, inner)`: writes one block if `fits`, else nothing and `unclosed` + 1. Every
  block goes through it: style rules, `@media`, `@supports`, `@container`, `@layer`, `@scope`,
  `@keyframes` and each keyframe, the wrappers of an `@import`, the `:where()` rules of inline
  styles and attributes, the media wrapper of a whole sheet.
- `whole(list, from)`: each declaration from index `from` is one unit: `sure`, or else `judge`
  with our own `!important` taken off, strict unless it starts with `--`. In `styleDecls` what one
  page declaration adds is kept whole or dropped whole. Text built only from numbers and our own
  words skips the check: a literal colour, `color-scheme`, the 3 companions of one literal colour.
- `propName(name)`: `CSS.escape()` for names that the CSSOM hands back unescaped, unchanged for a
  name of only `[A-Za-z0-9_-]`. Used for custom property names and for `CSSPropertyRule.name`. The
  name of `@keyframes` goes through `CSS.escape()` too.
- `VAR_NAME` and `topComma(text)`: the name of a `var()` in raw text ends at the first comma
  outside strings and brackets and must match the pattern of a whole custom property name
  (escapes allowed). Otherwise the token is not rewritten.
- `declList(text)`: splits the `cssText` of a keyframe at top-level `;`. A piece that was cut in
  the wrong place is not closed and is refused by `whole`.
- `selectable(value)`: false for an attribute value with U+0000 or half a surrogate pair. CSS text
  cannot hold either, so no selector matches it and no rule is written.
- `CSS.supports(prop, value)`: a declaration recovered from the source (R25) is used only if the
  browser accepts it. Asked at the point of use and kept on the entry (`c.ok`).
- `cssString(v)`: a `"`, then `v` with `\` and `"` backslash-escaped and every code point from
  U+0000 to U+001F and U+007F written as a hex escape with a trailing space, then a `"` (CSSOM
  "serialize a string"). Used for `[style=...]`, `[attr=...]` and `url(...)`.
- `uncomment(text)` removes comments from raw value text, with strings, escapes and bare `url()`
  left alone. `tidy(text)` is a `trim()` that keeps an escaped space at the end whole.
- The scanner (`rw`, `matchParen`, `splitTop`) treats a backslash and the character after it as
  one unit, inside and outside strings. An identifier with an escape in it is copied whole and is
  never read as a colour keyword.
- `url()`: the whole token goes to one function (`absFor`). Its argument (double quoted, single
  quoted or bare) is CSS-unescaped, resolved, and written back as `url(` +
  `cssString(absolute URL)` + `)`. A `data:` argument, a `#` argument and an empty argument are
  left as they are.
- The source scan for lost shorthands (R25) runs on a copy of the source in which comments, the
  inside of strings, the inside of bare `url()` and escapes are blanked, with all offsets kept
  (`blankOut`). The value is then cut from the original text at those offsets, comments are
  removed, and it must be closed. `blankOut` jumps from one quote, backslash, comment or `url(`
  to the next. Its output equals that of a first version that walked every character on 200 000
  random strings, and the length is always kept. Blanking 3.5 MB of dense CSS takes 57 ms (237 ms
  with the first version).
- `window.__dmGate` hands `closed`, `sure`, `fits` and `whole` to `fuzz-gate.mjs`. That is test
  plumbing. The product exposes no part of the gate (ARCHITECTURE.md section 8).

A mistake in a helper that only prepares text (`uncomment`, `tidy`, `declList`, `topComma`,
`blankOut`, the scanner) gives a wrong colour or a refused declaration, never an injection: what
it returns is checked when it is written.

### Cost

Step 1 on a quiet machine (`bench-world.mjs`). One page load, warm, median of 7 walks of all
readable sheets, 6 medians per variant over 3 runs. GitHub repository page: 17 568 rules, 24
sheets, 5177 KB of mirror text.

| Engine | World | Walk | Middle |
| --- | --- | --- | --- |
| the first engine | main | 176 to 202 ms | about 190 ms |
| step 1 | main | 205 to 215 ms | about 210 ms |
| the first engine | isolated | 182 to 219 ms | about 203 ms |
| step 1 | isolated | 214 to 238 ms | about 229 ms |

Step 1 cost about 10% of the walk. An isolated world, which is where the product runs, costs about
7% more than the main world. On the Bootstrap 5.3 checks page (3 sheets, 459 KB of mirror text)
the walk took 26 to 39 ms before and 29 to 33 ms after, both in the main world.

The whole output gate (`bench-gate.mjs`). Page: `https://github.com/darkreader/darkreader`, 24
sheets, 2560 KB of CSS, 17 556 rules, 4618 mirrored, 5217 KB of mirror text, `unclosed` 0 and
`asked` 0 for every engine. In one walk 42 034 texts go through `sure()` (4 531 163 characters),
and 17 837 of them are distinct. The machine was busy during all of the runs below (load 22 to 65,
except where a calmer one is named). Runs disagree with each other by up to 15 percentage points,
so only what repeats counts (PITFALLS.md P53).

Cold walks. The script reads the sheets of the page once (the bodies the browser itself loaded,
and the text of inline `<style>` elements) and puts them as `<style>` elements into the blank
`fuzz.html`. An engine is evaluated again before each walk, as on a page load. The engines
alternate, every sheet keeps its best time over the rounds, and the result is the sum of those.
`no gate` is the reference engine with a `sure()` that answers true at once. `memo` is the
reference engine with the answers of `sure()` kept in a `Map` by text. Both are made in memory.
Older engines come out of git:

```sh
cd research/spike
t="${TMPDIR:-/tmp}"
git show d3f8c40:research/spike/ref-engine.js > "$t/okdark-first.js"
git show 34e860d:research/spike/ref-engine.js > "$t/okdark-step1.js"
git show c790131:research/spike/ref-engine.js > "$t/okdark-step2.js"
ROUNDS=30 node bench-gate.mjs https://github.com/darkreader/darkreader \
  first="$t/okdark-first.js" step1="$t/okdark-step1.js" step2="$t/okdark-step2.js"
rm "$t/okdark-first.js" "$t/okdark-step1.js" "$t/okdark-step2.js"
```

Milliseconds, and in brackets the percent over `no gate` of the same run:

| Engine | Run A (load 28 to 33) | Run B (load 22 to 27) | Run C (load 33 to 42) |
| --- | --- | --- | --- |
| `no gate` | 513.0 | 374.3 | 495.5 |
| the first engine, which has no gate | 514.9 (+0.4%) | | |
| step 1 | 589.3 (+14.9%) | | |
| step 2 | 623.4 (+21.5%) | 489.9 (+30.9%) | 589.8 (+19.0%) |
| `reference`, the final engine | 691.6 (+34.8%) | 499.7 (+33.5%) | 587.5 (+18.6%) |
| `memo` | 620.4 (+20.9%) | 431.0 (+15.1%) | 596.7 (+20.4%) |

An empty cell means that there is no number for that engine in that run.

A calmer machine (load 6 to 7), with an earlier form of the script that is not in the repository:
it took the best whole cold walk of 25 rounds on the same sheets. 2 runs, with the engines in
opposite order:

| Engine | Run 1 | Run 2 |
| --- | --- | --- |
| the first engine | 224 ms | 220 ms |
| step 1 | 252 ms | 240 ms |
| step 2 | 276 ms | 264 ms |
| final | 330 ms | 325 ms |

That is 12.6 ms per 1000 rules for the first engine and 18.6 ms for the final one.

Warm walks, from scratch scripts that are not in the repository: every engine kept in a page of
its own, the best time of each sheet over 40 rounds.

- Load 33 to 58: `no gate` 487 ms, final 654 ms (+34%), `memo` 575 ms (+18%), step 2 650 ms.
- Load 36 to 65: `no gate` 488 ms. With a `sure()` that reads only character 0 and says yes:
  562 ms. With one that reads every character and says yes: 580 ms. With the real one: 677 ms
  (+39%). Step 2: 676 ms.
- The gate function alone, warm, on those 42 034 texts as flat strings: 18 to 21 ms per pass.

What these numbers say:

- The output gate adds between a fifth and a third to a cold walk of these sheets (+18.6%, +33.5%
  and +34.8% in runs C, B and A) and about a third to a warm one (+34% and +39%). On the calmer
  machine, with the other method, the final engine took 47% and 48% longer than the first engine,
  which is more than that band. The 2 sets were measured in different ways and are not compared
  with each other. What a quiet machine says is not known yet.
- The gate of step 2 was in the same band cold (+19.0%, +21.5%, +30.9%) and within 5% of the
  final gate warm. In 6 of 8 cold comparisons the walk of the final engine was 11 to 23% slower
  than the walk of step 2, and in 2 they were equal (not all 8 are listed here). Why is not
  known. It is not the parser: this page asks 0 questions. The final gate was chosen for
  correctness, because the hand-written reader of step 2 disagreed with the browser 5 times. It
  was not chosen for speed, and it may cost more than step 2 on a first walk.
- The cost is paid once for each version of a sheet: a cached template and a parameter change
  need no new check (REWRITE-RULES.md section 13).
- About 40% of the gate's time in a walk is spent before any check (562 ms against 488 ms). V8
  keeps a concatenated string as a tree and makes it flat when its first character is read, and
  every declaration the engine writes is such a string.
- A memo of the answers of `sure()` by text: +20.9% against +34.8%, +15.1% against +33.5% and
  +20.4% against +18.6% (no gain) cold, +18% against +34% warm. That is a gain in 3 of 4 runs,
  about half of the gate's cost when it shows. It is safe, because `sure()` is a pure function of
  its text. It is not in the reference engine. It is a task of M6 (**designed**,
  `docs/milestones/M6-performance.md`).
- A lead for M6, from one run, not a result: an engine that called `sure()` at start-up, before
  the walk, with one text of every kind measured +13.7% in run C, where the reference measured
  +18.6%. The idea behind it: on a cold walk the JavaScript engine compiles `sure()` before its
  rare branches have run, and compiles it again when one of them is first reached.
- One question to the judge takes about 13 microseconds (10 000 questions), and the 9 real pages
  ask none.
- The budget for a first walk is 15 ms per 1000 style rules (PLAN.md section 9). On this page the
  reference engine is above it with the gate (18.6 ms, calmer machine, cold) and was below it
  without (12.6 ms). M6 has to win that back.

### The runners

`run-pages.mjs` (mode `poc`) and `profile-walk.mjs` fetch nothing themselves any more. Before, they
asked the page for the URLs of its style sheets, fetched each of them from Node and handed the
bodies to a function in the page's main world. A hostile page could name any URL the machine can
reach (localhost, the home network) and replace that function to read the answers. Now they use
`sheetBodies` and `isolatedWorld` of `_env.mjs` (above): the engine and the sheet texts live in an
isolated world. The results on the 9 pages did not change (DECISIONS.md D31, PITFALLS.md P43).

## Evidence pictures (`research/evidence/`)

All of them were made with the engine of commit `34e860d`, step 1 of "Output safety". They were
not regenerated after the 2 later commits, because those change no colour: on the 24 saved
github.com sheets the mirror text of the final engine is byte for byte the text of step 2, the 9
real pages keep every count, and all 118 checks compare computed colours.

The page shots were taken after the page transitions had ended (1.5 s after the engine was
applied). Of the 8 page pictures, Wikipedia, USOSweb, GitHub and Tailwind came out byte identical
to those of the engine before the output safety work. The other 4 (the two Bootstrap pages, Hacker
News, rossmann.pl) are pages whose content changes from load to load, as noted under "Line rules
on real pages".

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

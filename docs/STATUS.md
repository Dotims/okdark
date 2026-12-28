# Status

Read this first in every session. Update it last, in the same branch as the work.

## Now

- **Phase:** plan written, spike finished. No product code exists yet.
- **Next:** M0 (`docs/milestones/M0-foundation.md`).
- **Branch state:** `main` holds the plan and the spike only.

## Milestones

| #   | Name                | State       | Notes                              |
| --- | ------------------- | ----------- | ---------------------------------- |
| M0  | Foundation          | not started |                                    |
| M1  | Colour core         | not started |                                    |
| M2  | Rewriter and walker | not started |                                    |
| M3  | Runtime v1          | not started | first dogfood build                |
| M4  | Full coverage       | not started | second dogfood build               |
| M5  | Product shell       | not started | replaces Dark Reader for the owner |
| M6  | Performance         | not started |                                    |
| M7  | Robustness          | not started |                                    |
| M8  | Images              | not started | starts with measurement            |
| M9  | Release             | not started |                                    |

States: not started, in progress, done (all acceptance checks pass), blocked (say on what).

## Tool versions

Filled in by M0 (WXT, Vitest, Playwright, TypeScript, React, Node, pnpm).

## Numbers

Filled in as milestones produce them: baseline table (M0), sizes (M1, M2), fixture metrics (M3 on),
bench before and after (M6).

Reference numbers of the spike (28.12.2026, commands in `research/README.md`). The ported code
must reproduce them:

- mechanism checks (`mechanisms.mjs`): 118 of 118, 0 errors, DOM unchanged. The check page ends
  with `unclosed` 4 (T51, T54, T55, T56) and `asked` 4;
- output safety (REWRITE-RULES.md section 17), checks T46 to T56. The same check page with older
  engine files (`DM_ENGINE=/path/to/older/engine.js node mechanisms.mjs`): 102 of 118 with the
  first engine, 112 after step 1, 116 after step 2 (T51 and T56 fail);
- gate fuzz (`fuzz-gate.mjs`, seeds 1, 2 and 3 with 250 000 texts each): 750 000 texts, 0 broke a
  sheet in all 15 contexts. `sure()` answered 23 878 of the 250 000 texts of seed 1 alone;
- mutants of the gate (`fuzz-gate-mutants.mjs`): 15 of 15 caught;
- hostile fuzz (`fuzz-hostile.mjs`, seeds 1, 2 and 3 with 8000 cases each): 24 000 cases, 0
  failed, 0 engine errors. With 6000 cases the first engine fails 1058 times and the engine of
  step 1 592 times;
- the 9 real pages (`run-pages.mjs`): every count as before, 0 errors, 0 blocked, `unclosed` 0,
  `asked` 0;
- cost of the output gate (`bench-gate.mjs`, one page with 17 556 rules, a busy machine): between
  a fifth and a third of a first walk, paid once for each version of a sheet. On that page the
  reference engine is above the first walk budget with the gate (18.6 ms per 1000 rules on a
  calmer machine, 12.6 ms without it). A memo of the answers of `sure()` took about half of the
  gate's cost away in 3 of 4 runs: it is a task of M6 (`docs/milestones/M6-performance.md`). A
  walk in an isolated world, where the product runs, costs about 7% more than in the main world
  (`bench-world.mjs`);
- mirror size and parse cost (`bench-mirror.mjs`, the 9 real pages, a busy machine, 0 engine
  errors): the mirror text of a page is 0.32 to 2.12 times its source CSS, larger than the source
  on 6 pages. Parsing the finished mirrors takes 0.46 to 1.31 times the parse of the page's own
  CSS text;
- controls drawn with CSS (`controls.mjs`, later fixture F07): 21 of 23 acceptable;
- JavaScript against the browser (`js-vs-browser.mjs`): 4527 cases, at most 1/255 per channel in
  all three roles;
- palette fixture (`palette-tune.mjs`, 69 samples, one per element): the original page has 15
  below 4.5 and 5 below 3. With the default parameters: 5 below 4.5, 0 below 3, 4 worse than
  before;
- continuity (`invariants.mjs`, block `continuity`, 200 000 colours per role): a step of 0.001 in
  L or C moves L and C of the output by at most 0.00124, except the chroma of `fg` for a step in
  L: 0.013. Hue changed by a role: 0 of 600 000 calls.

## Open questions for the owner

1. Name: is "okdark" final? (Decide by M9 at the latest.)
2. Dark Reader export file for the importer (needed in M5).
3. Hotkeys: reuse Dark Reader's `Alt+Shift+A` and `Alt+Shift+D`? (M5)
4. The list of real sites he wants checked (`harness/sites.local.json`, from M3 on).

## Plan corrections

When the plan turns out to be wrong, write here: date, what the plan said, what is true, the
evidence (command and output), and which doc was fixed.

- 28.12.2026. The first spike parameters (`M 0.8`, `S 0.45`) lowered text contrast on vivid
  backgrounds. Evidence: `research/spike/palette-tune.mjs` and `contrast-study.mjs`. Defaults are
  now `M 0.5`, `S 0.3` (DECISIONS.md D14). All docs and `vectors.json` already use the new values.
- 28.12.2026. The plan said that Chrome's force dark flag "cannot be opted out per page". That is
  true for Chrome 156. In Chrome for Testing 161 `color-scheme: only light` on an element opts it
  out and the meta tag frees elements without a `color-scheme` of their own. Evidence:
  `research/spike/chrome-flag.mjs`, run with both binaries. The design is unchanged (detect the
  flag and stand down). Fixed: RUNTIME.md section 2, PITFALLS.md P15, `research/README.md`.
- 28.12.2026. The plan gave every border one role, an inverted line, and left `data:` URLs alone.
  Icons in `data:` URLs and behind masks stayed dark on a dark page. They are ink now
  (DECISIONS.md D25, rules R45 and R46). With that in place `research/spike/controls.mjs` still
  found 9 of 23 marks drawn with CSS wrong (among them ticks, a chevron, tooltip arrows and a
  caret). Now the border role follows the background role for vivid colours (D24, new parameter
  `BW`) and a line colour is decided by its surface (D23, rules R47 to R49).
  Evidence: `controls.mjs` 14 to 21 of 23, `mechanisms.mjs` with every check passing,
  `invariants.mjs`. Fixed:
  COLOR.md, REWRITE-RULES.md (sections 15 and 16, limits L11 to L14), RUNTIME.md section 6,
  TESTING.md (fixture F07), PITFALLS.md P29 and P30, milestones M1 to M4, M6 and M7,
  `vectors.json`.
- 28.12.2026. An independent review of the finished plan found the points below. All of them are
  fixed in the docs, and in the reference engine where that applied.
  - Rewrite rules. The print test (R29) skipped `@media not print` and a media list with one
    screen query. The inline rule (R41) had specificity (0,1,0) and beat page rules with
    `!important`. An icon in a `data:` URL (R45) lost its inner contrast when it had a dark and a
    pale paint, and paints inside masks were rewritten.
  - Numbers. The palette audit merged elements with equal text: it read 66 / 13 / 4 (samples,
    below 4.5, below 3), the page has 69 / 15 / 5. The bound of invariant 5 (0.01) did not hold
    for the chroma of `fg`: a step of 0.001 in L moves it by up to 0.013.
  - Runtime. A curtain that never came back left a late cross-origin sheet in its original
    colours: the curtain may return until first contentful paint, and blocked sheets are fetched
    at discovery. The stored verdict sat in the cache record, behind a worker round trip that the
    gate does not wait for: it is a key of `chrome.storage.local` now. The native dark measure
    read the start values of transitions. Registration patterns did not cover subdomains, and
    registering a known id throws. The trust check of `site.set` relied on a missing `sender.tab`.
  - Milestones. The popup needs invert mode, so it moved from M7 to M5. `pnpm tune` and
    `pnpm sites` had no build task: M3 has them now. M2 could not pass T14, T15 and T16 without
    one-shot base, inline and attribute rules: new task 12.

  Evidence: `research/spike/mechanisms.mjs`, 103 of 103 at that time (T14c, T19b and T19c failed
  before the fix), `palette-tune.mjs`, `invariants.mjs`. Fixed: REWRITE-RULES.md (R29, R30, R33,
  R41, R42, R45, limits L2, L9, L14 and L15), COLOR.md sections 7, 8 and 10, RUNTIME.md sections 1,
  3 to 6, 8 to 12 and 14, ARCHITECTURE.md sections 4, 5, 7 and 8, TESTING.md (F11, F51, F56, key
  `later`, engine probe, the two tools), PITFALLS.md P12 and P31 to P37, DECISIONS.md D25 to D29,
  milestones M0 to M7 and M9.

- 28.12.2026. The plan had no rule for page text that ends a string or a block inside our sheets.
  An automatic security review of the first push flagged three places in the spike: the string
  escape of the inline style selector, and two scripts that fetched URLs named by a page. All
  three were confirmed by a test before anything was changed, and three more holes of the same
  class were found on the way: a lost shorthand forged from inside a string, custom property
  names, and the rewriting of `url()`. Three of the six were real CSS injection: an element that
  no page rule touches got its colour from a rule that existed only inside page text.

  Fixed in the reference engine and in the two scripts (`run-pages.mjs`, `profile-walk.mjs`). The
  plan got REWRITE-RULES.md section 17 (R50 to R54 at that time), product rule 8 in `CLAUDE.md`,
  fixture F59, a fuzz test in M2 (task 18) and the additions to `css.fetch` in ARCHITECTURE.md
  section 8.

  Evidence: `research/spike/mechanisms.mjs`, 113 of 113 at that time. The first engine on the page
  of that time: 102 of 113 (the 10 new checks fail, and "T16 fill attribute black"). All 9 real
  pages: the same counts as before, 0 errors, 0 blocked, `unclosed` 0. Fixed: REWRITE-RULES.md
  (R10, R11, R25, R41, R42, sections 12, 13 and 17), ARCHITECTURE.md section 8, RUNTIME.md
  sections 6 to 8, TESTING.md (fixture F59, sections 8 and 10), PITFALLS.md P38 to P43,
  DECISIONS.md D30 and D31, milestones M2, M3, M4, M6 and M9, `CLAUDE.md`, `research/README.md`.

- 28.12.2026. The plan (section 17 as first written) said that text serialised by the browser is
  written as is, and that it is enough to pass a list of raw inputs through a gate: custom
  property values, values with `var()` and text cut from the source. That is not true. The
  security review of that fix flagged 1 place: the name of a `var()` in text cut from the source
  was found with a split at the first comma, blind to quotes, and a probe element got
  `rgb(1, 2, 3)`. 4 more were found. `CSSPropertyRule.name` comes unescaped, so
  `@property --t53\}\#t53p\{...` became a live rule. A value that ends open inside `env()`
  swallowed the next inline rule. A keyframe block whose last custom property ends open was not
  mirrored. A declaration that the browser had refused was recovered from the source text.

  What is true: a list of raw inputs is never complete. The engine now checks what it writes,
  every block and every declaration (R55, at that time with a hand-written exact reading of CSS
  tokens behind a one-pass reading).

  Evidence: checks T52 to T55 of `research/spike/mechanisms.mjs`. The engine of step 1 gets 112 of
  today's 118 checks. `research/spike/fuzz-hostile.mjs` with 6000 cases: 1058 failed on the first
  engine and 592 on the engine of step 1. The final engine: 24 000 cases, 0 failed. Fixed:
  REWRITE-RULES.md (R25, R36, R37, R39, R50, R55), PITFALLS.md P44, P45 and P52, DECISIONS.md D30.

- 28.12.2026. The fix above decided "is this text closed" with a hand-written exact reading of CSS
  tokens. The plan would have ported it. That is not safe. The security review of that fix
  flagged 1 place: the reading disagreed with the browser. In `<!--url(/*)"*/)` the browser reads
  `<!--` as one token and then a url token, and the reader took `--url` as a function name. In
  `\75<CR><LF>rl(` the CR LF after a hex escape is one whitespace, so the text spells `url(`. A
  generator aimed at `url(` then broke the sheet with 74 of 60 000 texts in every context. With
  the 3 that the fuzz test had found before (`#url({)`, a selector that starts with `@media`,
  U+0000 before `URL(`) that is 5 disagreements in one hand-written reader.

  What is true: no model of the tokenizer is safe enough. `sure()` now answers only when every
  reading of a text agrees, and the browser's own parser judges the rest (R52, DECISIONS.md D32).

  Evidence: check T56 of `research/spike/mechanisms.mjs`, 118 of 118 (the engine of step 2 gets
  116). `research/spike/fuzz-gate.mjs`: 750 000 texts, 0 broke a sheet.
  `research/spike/fuzz-gate-mutants.mjs`: 15 of 15 mutants caught. `fuzz-hostile.mjs`: 24 000
  cases, 0 failed. The 9 real pages: every count as before, `unclosed` 0, `asked` 0, and on 24
  saved github.com sheets the mirror text is byte for byte the text of step 2. Fixed:
  REWRITE-RULES.md (sections 12, 13 and 17, now R50 to R55), PITFALLS.md P46 to P51, DECISIONS.md
  D30 and D32, TESTING.md (sections 2, 4 and 5, command `pnpm test:gate`), RUNTIME.md sections 1,
  6 to 9 and 12, ARCHITECTURE.md sections 1 to 3, 6 and 8, PLAN.md (glossary), milestones M2, M3,
  M4, M6 and M9, `CLAUDE.md` (product rule 8, commands), `README.md`, `research/README.md`.

- 28.12.2026. **This correction changes 2 budgets of PLAN.md section 9. The owner is told in the
  report.** The plan said: "Mirror text size: 50% of the source CSS, measured 35% (188 KB for 532
  KB)" and "Cached sheet (render + adopt): 3 ms per 1000 source rules, parse of a 188 KB mirror:
  8 ms". Both reference numbers came from the first prototype (`research/README.md`, "Where a
  walk spends time", rossmann.pl), an engine that wrote no companions and no fallbacks.

  What is true: with the reference engine the mirror text is 0.32 to 2.12 times the source CSS on
  the 9 real pages. It is larger than the source on 6 of them and above 0.5 times on 8. The same
  site, rossmann.pl, has 699 KB of mirror for 544 KB of source today, 1.29 times. Parsing the
  finished mirrors takes 0.46 to 1.31 times the parse of the page's own CSS text, which is 1.75
  to 7.2 ms per 1000 source rules on a busy machine. The size follows from decisions already
  made: 3 companions for every colour variable and a fallback at every `var()` use (DECISIONS.md
  D5 and D6). It is not a defect, and M6 cannot optimise it away.

  New limits. The mirror text of a page is at most 2.5 times its source CSS, summed over the
  page's sheets: per page, never per sheet, because a sheet of definitions alone grows about 6
  times. Render + adopt of a page's cached templates takes at most 2 times the parse of the
  page's own CSS text, both measured in the same run. Render is designed, not built, so its
  share is not measured yet.

  Evidence: `node bench-mirror.mjs` with the 9 real pages, in `research/spike` (table in
  `research/README.md`, "Mirror size and parse cost"; load 27 to 50, so a mirror is compared with
  its own source, not one page with another). Fixed: PLAN.md section 9, TESTING.md sections 4, 8
  and 10, `docs/milestones/M6-performance.md` (tasks 1, 4 and 7, acceptance), DECISIONS.md D6 and
  D18, RUNTIME.md section 8 (the counter `mirrorChars`), PITFALLS.md P54, `research/README.md`.

  The cache limits were wrong for the same reason. This part changes no budget of section 9 of
  PLAN.md. The plan said: 5 MB per origin, 500 origins, the oldest `at` evicted first, with one
  `at` per origin. What is true: one github.com page has 5217 KB of mirror text, so one page
  could fill its origin, nothing said what to drop inside an origin, and 500 origins of 5 MB
  allowed 2.5 GB, which nobody chose. Now (**designed**): every sheet entry has its own `at`,
  which the worker sets from the `used` keys of `cache.put`. One origin holds at most 16 MB of
  template text and loses its oldest entries first. The whole store holds at most 256 MB and
  loses whole origins, the oldest first. A template is expected to be about the size of its
  mirror: M6 checks that before it builds the store. Fixed: RUNTIME.md section 12,
  ARCHITECTURE.md sections 6 and 7, `docs/milestones/M6-performance.md` task 4.

## Log

- 27/28.12.2026. Spike: reference engine, mechanism checks, colour vectors, measurements,
  contrast study. Plan written. Repository created.
- 28.12.2026. Spike extended after measuring controls drawn with CSS: border role for vivid
  colours, line colours, icons in `data:` URLs and behind masks. Mechanism checks for all of it,
  fixture F07 defined. Details under "Plan corrections".
- 28.12.2026. Independent review of the plan. Reference engine corrected (print test, inline rule
  specificity, icon inner contrast and masks, `@scope` without a prelude), 103 mechanism checks at
  that point, docs corrected. Details under "Plan corrections".
- 28.12.2026. Security review of the first push. Reference engine and two runner scripts
  corrected (page text in our sheets, runners that fetched for a page), 113 mechanism checks at
  that point, docs corrected. Details under "Plan corrections".
- 28.12.2026. Second security review. The reference engine now checks every block and every
  declaration it writes. Checks T52 to T55 and 2 fuzz tests added: hostile text in a page, and the
  gate against the parser.
- 28.12.2026. Third security review. The reference engine lets the browser's parser judge the
  text it is not sure about. 118 mechanism checks, the gate fuzz aimed at `url(`, mutants of the
  gate, docs corrected. Details under "Plan corrections". The cost of the output gate was
  measured afterwards (`bench-gate.mjs`, "Numbers" above, PITFALLS.md P53).
- 28.12.2026. Mirror size and parse cost measured on the 9 real pages (`bench-mirror.mjs`). 2
  budgets of PLAN.md section 9 corrected. Details under "Plan corrections".

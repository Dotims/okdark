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

- mechanism checks (`mechanisms.mjs`): 103 of 103, 0 errors, DOM unchanged;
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

  Evidence: `research/spike/mechanisms.mjs` 103 of 103 (T14c, T19b and T19c failed before the fix),
  `palette-tune.mjs`, `invariants.mjs`. Fixed: REWRITE-RULES.md (R29, R30, R33, R41, R42, R45,
  limits L2, L9, L14 and L15), COLOR.md sections 7, 8 and 10, RUNTIME.md sections 1, 3 to 6, 8 to 12
  and 14, ARCHITECTURE.md sections 4, 5, 7 and 8, TESTING.md (F11, F51, F56, key `later`, engine
  probe, the two tools), PITFALLS.md P12 and P31 to P37, DECISIONS.md D25 to D29, milestones M0 to
  M7 and M9.

## Log

- 27/28.12.2026. Spike: reference engine, mechanism checks, colour vectors, measurements,
  contrast study. Plan written. Repository created.
- 28.12.2026. Spike extended after measuring controls drawn with CSS: border role for vivid
  colours, line colours, icons in `data:` URLs and behind masks. Mechanism checks for all of it,
  fixture F07 defined. Details under "Plan corrections".
- 28.12.2026. Independent review of the plan. Reference engine corrected (print test, inline rule
  specificity, icon inner contrast and masks, `@scope` without a prelude), 103 mechanism checks,
  docs corrected. Details under "Plan corrections".

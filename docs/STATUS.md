# Status

Read this first in every session. Update it last, in the same branch as the work.

## Now

- **Phase:** M0 to M5 and M8 are built, and most of M6 and M7. Of M6 the bench is there, and it says
  which budgets are missed (section "Bench"). Of M7 every task has its code or a decision. What is
  open there are single limits (section "What is open"). M9 has begun with the check of the package
  and the texts for the store.
- **Next:** M9. What was left out of this version on the owner's word is listed in "What is open".
- **Branch state:** `feature/next` is the line of the product. These docs describe its code at
  `f3b680a`.
- **In use:** since 28.12.2026 the extension runs in the owner's own Chrome. `pnpm live` puts every
  new build there (TESTING.md, section 2). From `e71430a` on they come from `feature/next`. Since
  29.12.2026, 23:31, it is `f3b680a` (version 1.0.1229.2331), with everything that is described here.
- **Not green:** `pnpm check` fails in its last step, `size`: `engine.js` has 129 136 bytes at
  `f3b680a` (52 180 gzipped), the budget is 30 720. The page F47 takes 134 ms of engine time, its limit is 50. One
  page test of 286 failed in the full run of `bb324bf`, by a real fault that `c80119b` repairs
  (section "Test runs"). `pnpm bench` misses 14 of its 38 rows (section "Bench").
- **Waits for the owner:** which size budget holds (open question 1), and if the new look shall stay
  (4). Questions 2, 3 and 5 to 9 block nothing.

### Branches

State of 29.12.2026, 23:35. Each piece of work has a branch of its own. It is merged into
`feature/next` when it is finished and tested. "In work" is what is not merged yet, and these docs
do not describe it. Working branches are pushed as the work goes on. `main` and pull requests wait
for the owner.

| Branch                                                                  | What it holds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `main`                                                                  | the plan and the experiments, nothing of the product yet                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `feature/next`                                                          | the product, and the builds for the owner's Chrome come from it. Repairs that touch several parts are made on it itself: `09b92f9`, `9b79707`, `d7e86b7`, `7ce50b0`, `3ecef3c`, `7efd19a`, `5c6060b`, `7dca00c`, `8ef56ce`, `e8559cb`                                                                                                                                                                                                                                                                                                                                                                                    |
| `docs/m6`                                                               | these docs, merged like the others                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `feature/m6-bench`, `feature/m6-quick-steps`, `feature/m6-fewer-passes` | merged: F54 and F55 (`cbb49ac`), the bench (`48da85c`), the proof that every bench can fail (`569bc1b`), the 2 page ratios in `pnpm sites` (`cf3268b`), a style time that does not follow the load of the machine (`0d0aed3`), a faster walk of the rules that a script adds (`8f85e0b`, `6aa820f`, `7b09e46`), and of a sheet that has lost shorthands (`2dc5c21`), `pnpm quick` (`8f4ce49`), colours that script moves in a page where every rule is dear (`eb019b3`)                                                                                                                                                  |
| `feature/m7-robustness`                                                 | merged: F13, F53 and when a page is judged (`e32c013`), pages with a `light-dark()` of their own (`910a5f4`), the presets (`2ac701d`), a faster colour (`22882b8`), grey lines (`24e5c9a`), an engine that fails (`477b863`, `fedf545`), one whose extension is gone (`31c9a17`), and one that comes into a page that is open already (`8a283a1`)                                                                                                                                                                                                                                                                        |
| `feature/m7-pictures-presets`                                           | merged: pictures follow the preset and the darkness (`1624413`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `feature/keep-lines`                                                    | merged: 2 faults of the kept buttons (`28a9c93`), lines, dots, labels and logos on grounds that were dark already (`974f7f0`), pictures there (`106ed99`), the whole root is asked before a rule is kept (`39dec70`), what the page turns with a filter and what would be harder to see is left alone (`323d423`), a kept element that gets other classes and a ground that turns light (`28eb4db`), colours at the end of a fade (`59776e2`), looks in turns of 8 ms (`81e90cb`), a class that goes away (`bed7626`), a light part that turns dark (`1361e02`), pictures that are switched off and on again (`c80119b`) |
| `fix/open-findings`                                                     | merged: a dark page with a light edge (`55d85a5`), frames and the mark on the icon (`59dd60b`), errors in the first look at a page (`0c86af9`), paints in keyframes and a late `<base>` (`8ce05c0`), parts that the browser skips (`aa80bad`), who may ask for the scripts of a frame (`c2850d9`), light cards on a dark page (`56a80b3`)                                                                                                                                                                                                                                                                                |
| `fix/turned-pages`                                                      | merged: pages that turn all their colours around (`5fcc6bf`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `feature/new-look`                                                      | in work: pictures for the store. Merged: the first of the 4 looks of open question 4, its logo and toolbar icons (`ee5ed6f`), the popup (`cd20e5d`), the options page (`3344379`), the ring around what has the focus (`fe93dbe`), what is kept, with a button that deletes it (`ae6e14f`), the picture of the README (`d7b7d8e`)                                                                                                                                                                                                                                                                                        |
| the other `feature/*` and `fix/*`                                       | earlier steps, all in `feature/next`. `feature/m0-harness`, `feature/m2-browser-checks`, `feature/m3-worker` and `feature/m5-ui` are first versions that were taken over commit by commit                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `docs/as-built`, `docs/m8`                                              | earlier states of these docs                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

## Milestones

| #   | Name                | State       | Notes                                                                                                                                                                                                                                                                                                                                                         |
| --- | ------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M0  | Foundation          | built       | no run from a clean clone. GitHub has not run the CI workflow once, though the branches are there                                                                                                                                                                                                                                                             |
| M1  | Colour core         | built       | its size alone is not measured                                                                                                                                                                                                                                                                                                                                |
| M2  | Rewriter and walker | built       | its size alone is not measured                                                                                                                                                                                                                                                                                                                                |
| M3  | Runtime v1          | built       | engine over its size budget                                                                                                                                                                                                                                                                                                                                   |
| M4  | Full coverage       | built       | engine over its size budget, F47 at 134 ms, its limit is 50                                                                                                                                                                                                                                                                                                   |
| M5  | Product shell       | built       | not tried with the owner's own export file, pictures not approved                                                                                                                                                                                                                                                                                             |
| M6  | Performance         | in progress | built: faster walk, also of rules that a script adds and of sheets that have lost shorthands, no layouts for our own sheets, copies of a sheet, the cache, inline styles that share a rule, the bench, the page ratios in `pnpm sites`. Open: the budgets that the bench misses                                                                               |
| M7  | Robustness          | in progress | built: native dark detection, also for what lies outside of the window, "Check this page", giving up when the engine fails, "Copy report", buttons, lines, labels, logos and pictures on dark grounds, the presets, grey lines, also those that are drawn with a shadow. Measured and not built: the pair rule. Open: the owner's reports, limits L46 and L49 |
| M8  | Images              | built       | changed on 29.12.2026: after a security review, for photos beside a text, and for the presets. Engine over its size budget                                                                                                                                                                                                                                    |
| M9  | Release             | in progress | built: the check of the package (`pnpm release`), the texts for the store ([STORE.md](STORE.md))                                                                                                                                                                                                                                                              |

States: not started, in progress, built (every task has its code, the note says which acceptance
check is open), done (all acceptance checks pass), blocked (say on what).

### What is built

- **M0.** WXT with React, strict TypeScript, ESLint, Prettier, Vitest and Playwright, `pnpm check`,
  a CI workflow, the fixture server with 2 origins, and the harness with its report, its baseline
  and the control pages that prove that every metric can fail.
- **M1.** `src/core/color`: parser, OKLCH, the 3 roles, their CSS form, the presets, and the way old
  HTML attributes spell a colour. Since 29.12.2026 pale greys keep their step in contrast
  (DECISIONS.md D52), and so do grey lines (`24e5c9a`, D66), also those that are drawn with a shadow
  (`09b92f9`, REWRITE-RULES.md R28).
- **M2.** `src/core/rewrite`, `src/core/template/slots.ts`, and walker, judge, source index and
  surface index in `src/engine`. Every check of the spike runs against them (`tests/browser`,
  `tests/gate`).
- **M3 and M4.** `src/engine`: roots, sheets, curtain, inline styles, attributes, drawings, live
  edits. `src/hook`. `src/background`: registration, injection into open tabs, `css.fetch`.
  `pnpm live`, which puts a build into a browser that is open.
- **M5.** Settings with their migration, popup, options page, invert mode, Dark Reader import,
  shortcuts, badge, toolbar icon. The start-up gate takes only numbers in their range as colour
  parameters (`2f865ad`, ARCHITECTURE.md section 5). The logo is new: a dial with its scale, which
  falls down when okdark is off (`ee5ed6f`). So are the popup, the front of a small device with that
  dial on it (`cd20e5d`, `src/ui/dimmer`, DECISIONS.md D64), and the options page, the switchboard
  of the same device (`3344379`, D70). It says what is kept on the computer, and a button deletes
  that (`ae6e14f`). A frame has the state of the page that it is in, also when its own site is off
  (`59dd60b`, D63).
- **M6 so far.** A memo of declarations, slots that are filled by cutting, facts of a rule that are
  read only when a rule needs them (`9bee8b0`). Our sheets no longer have the text of a page laid
  out again (`3bcfcc7`, DECISIONS.md D54). Copies of a sheet share one mirror (`de4917d`, D56). What
  is written for a sheet is kept for the next visit (`1e54c57` and `28dc0bf`, D57 and D62,
  RUNTIME.md section 12). `style` texts with the same colours share a rule (`97c428a`, D58), and a
  sheet that a script edits costs less (`1a8c0a3`, `8f85e0b`, `6aa820f`, `7b09e46`). Of a sheet that
  has lost shorthands only the rules that need its text are walked twice (`2dc5c21`, RUNTIME.md
  section 6). A long text in the page is kept on the first visit, and the pages of one site share it
  (`aa9cc39`, D69). A page no longer waits for a sheet of another site whose mirror is known
  (`909504f`, D72). `pnpm bench` measures every budget (`48da85c`, TESTING.md section 8, D65), and
  `pnpm sites` the 2 page ratios of a real page (`cf3268b`).
- **M7 so far.** Native dark detection, which gets most answers from the mirrors (DECISIONS.md D51),
  "Check this page", giving up after 3 errors, "Copy report". And one thing that no milestone had:
  buttons on a part of a page that was dark already keep the colours of the page (`4ce3293`, D55,
  RUNTIME.md section 16). When a page counts as dark, and what is seen while it changes, got new
  rules with the fixtures F13 and F53 (`55d85a5`, `e32c013`, D59 and D60). The presets keep the
  rules of the default look (`2ac701d`, D61). Something on a page that cannot be read is counted,
  and the rest of the page is mirrored (`0c86af9`, RUNTIME.md section 8). A page that turns all its
  colours around with one filter is a dark page (`5fcc6bf`, D68). When Dark Reader is on in the same
  page the popup says so, and the site is not remembered as dark (`a60fa38`, D71). The pair rule and
  the fallback of R48 were measured and are not built (D67). Since 29.12.2026 in the evening also: a
  page that is dark on its first screen alone gets mirrors, and a dark page is looked at again when
  something comes into it (`bac8345`, D74). Lines, dots, labels and logos keep their colours on a
  ground that stays, like buttons (`974f7f0`, D75, REWRITE-RULES.md R76 to R78), and so do pictures
  (`106ed99`, D76, R79). An engine that cannot make a mirror takes its curtain away and gives up
  (`fedf545`, RUNTIME.md section 3). One that comes into an open page turns it dark in one step
  (`8a283a1`, section 4). A review of the engine found 12 bugs. They are repaired, with tests for
  them (`bac8345`): RUNTIME.md sections 2, 6, 9, 10 and 12, PITFALLS.md P132 and P133. A second
  review found 5 more, repaired in `7efd19a`: PITFALLS.md P149 to P152. A light card on a dark page
  no longer makes it a light one (`56a80b3`, RUNTIME.md section 10).

- **M8.** Pictures: `src/core/images` says what a picture is and gives it new colours,
  `src/background/images.ts` does that in the worker, `src/engine/images.ts` finds the pictures of a
  page and shows the new ones, `src/engine/written.ts` tells on which of them dark text lies
  (REWRITE-RULES.md section 18, RUNTIME.md section 15).
  `src/engine/origins.ts` decides what may be asked for, style sheets included (RUNTIME.md section
  6). Rules for style sheets that came with it: R56 to R59, and changes in R17, R19, R21, R22, R24,
  R30, R41, R43, R45 and R46. Text on pictures is measured from painted pixels. A flag and the sign
  of an app keep their colours (`1820579`, R64).
- **M9 so far.** `pnpm release` makes the zip, looks at what is in it and tries it in a new browser
  (`9946f1a`, TESTING.md section 2). The texts for the store and the privacy policy are in
  [STORE.md](STORE.md). The permission `unlimitedStorage` is out (`2ee9b98`, D73).

### What is open

**Left out of this version, on the owner's word (29.12.2026).** He wanted it finished, with fewer
tests:

- No full run after `bb324bf`. For `c80119b` and `eb019b3` only the specs `keep`, `images`,
  `passes`, `inline` and `smoke` were run, on the merge of both (`74132c7`): 108 of 108. The package
  of 1.0.0 passes the smoke test in a fresh browser (`pnpm release`).
- `pnpm test:gate` was not run after `760fe32`, which lets the gate write one more kind of block.
- The run on a clean clone.
- F47 is over its limit, and where the time goes is not known.
- A pass over the start page of GitHub takes 87 ms alone and 189 with our 27 sheets. Why is not
  known.
- The times on GitHub with all texts there (section "Cost").
- A second reader for the cache and the worker (`src/engine/cache.ts`, `src/background/cache-db.ts`,
  `src/engine/inline.ts`). This one has to come before the extension goes public.

By milestone:

- **M0.** A run from a clean clone. All pages have been run with the columns `flag` and `darkreader`
  (29.12.2026, TESTING.md section 6). A run of the CI workflow: it is on GitHub since the branches
  are pushed (`on: push`), Actions are switched on, and there is no run (`gh run list`, 29.12.2026).
  The cause is not known.
- **M4.** F47 needs 134 ms of engine time, the limit is 50, and it was 53 at `a60fa38` (sections
  "Test runs" and "Cost").
- **M5.** The import with a real Dark Reader file: the tests use a made-up one
  (`tests/unit/settings/dark-reader-export.json`). The owner's approval of the pictures.
- **M6.** The budgets that the bench misses (section "Bench"): the first walk, a later visit, the
  mirror text of F04, the style of `nested`, and the tasks of F54 and of many new inline colours at
  once. What cannot be won back is a question for the owner, because a budget moves only with him.
  Also open: the memo of `sure()` with a measurement on a quiet machine, the answers for pictures in
  the cache (the worker has them only until the browser is closed), the first paint of a first
  visit, the time for styles on pages like the start page of GitHub (section "Cost"), the real pages
  before and after, and the times of notion.com measured again.
- **M7.** 4 places on real pages where shapes still went dark: they were not looked at again since
  pictures and the repairs of `323d423` are in (section "Known defects"). The time of the looks is
  accepted: all of them together take 2.1 times as long as before the lines and photos on ikea.com
  and 2.6 times on youtube.com, but the longest one is down from 73 to 18 ms and from 23 to 10
  (section "Cost"), and that is what a page feels. On the start page of GitHub the turns gain
  nothing. Open too: the owner's reports for the limits L12 to L14, pages that turn their colours
  around on an element inside of `body` (L46), and grounds that a pseudo element paints (L49).
- **M8.** All limits of REWRITE-RULES.md for pictures are accepted. L26 is small since `1624413`:
  pictures follow the preset. The 3 points that were open here after the security review are solved
  in `3bcfcc7`, each with a test.
- **M9.** The name and the look wait for the owner. The version is 1.0.0 (`f3b680a`), and the tag
  waits for the merge into `main`. Also open: a full run on a clean clone, the pictures for the
  store, and what STORE.md, section 8, leaves to the owner: where the privacy text stands, and a
  notice at the first start. The keys of the cache hold the address of a style sheet, and for a
  `<style>` the site or a folder of it (`idOf()` in `src/engine/sheets.ts`): a hash would do as
  well, and the privacy text would be shorter. A page for the first start is not built (STORE.md,
  section 8). For its security part: the last review by a second reader was about the pictures and
  what came before them. The cache (`src/engine/cache.ts`, `src/background/cache-db.ts`) and the
  rules for parts of a `style` text (`src/engine/inline.ts`) are newer and still need one before a
  release.
- **Never tested, in any milestone:** a page that Chrome really prerenders, the look of the toolbar
  icon, and a real key press for the shortcuts.
  One white frame that was seen in some runs of F12 is most probably explained and gone with
  `e32c013` (DECISIONS.md D60), but that was not proven.

## Tool versions

From `pnpm-lock.yaml`, installed on 28.12.2026: Node 26.15.0, pnpm 12.29.0, WXT 0.21.5, Vite 8.4.6,
`@wxt-dev/module-react` 1.2.2, React and ReactDOM 19.3.1, TypeScript 6.0.3 (`typescript-eslint`
8.77.0 needs a version below 6.1.0), Vitest 5.1.2, `@playwright/test` 1.66.1 with Chromium
161.0.8219.4, ESLint 10.17.0, `eslint-plugin-react-hooks` 7.1.1, Prettier 3.10.3, esbuild 0.28.2,
pngjs 7.0.0, jpeg-js 0.4.4, `@axe-core/playwright` 4.14.1. Test sheets: Bootstrap 5.3.9 and Tailwind
4.3.5. The Chrome installed on the machine is 156.0.8078.47.

## Numbers

Of 28 and 29.12.2026. The machine was busy (load up to 40), so times are upper limits.

### Test runs

The full run of `bb324bf`, 29.12.2026, 23:00 to 23:10, where nothing else is said.

| Command                                                           | Result                                                                                                  |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `pnpm test`                                                       | 1298 of 1298                                                                                            |
| lint, types, format, build                                        | pass                                                                                                    |
| `pnpm test:browser`                                               | 85 of 85                                                                                                |
| `pnpm test:gate`                                                  | 19 of 19: 750 000 texts, 0 broke a sheet, 15 of 15 mutants caught (28.12.2026). Not run since `760fe32` |
| Playwright project `e2e`                                          | 285 of 286, see below                                                                                   |
| scoring of a first visit, `node harness/score.mjs --milestone=M8` | 56 of 57 pages pass (46 fixtures, 1083 probes). F47 fails by its engine time alone, 134 ms of 50        |
| scoring of a third visit, `node harness/score.mjs --visits=3`     | on `1e54c57` it was the same as the first visit, so what comes from the cache looks like what is walked |
| `pnpm size`                                                       | fails: `engine.js` 127 834 of 30 720 bytes (51 640 gzipped). `hook.js` 2046 of 2048 (1075 gzipped)      |
| `pnpm bench`                                                      | 24 of 38 rows with a budget pass, see "Bench"                                                           |
| `pnpm test:bench`                                                 | 2 of 2, on the engine of `e71430a`: every bench notices an engine that breaks its budget                |

- The page test that failed is "the switch works on a page that is open"
  (`tests/e2e/images.spec.ts`), and the fault was real, since `81e90cb`. When pictures were switched
  off and on again, some stayed as the page has them: a look came after the `<img>` had changed and
  before the background of `body` had, and took that for a ground that stays. It went wrong in 2 of
  16 repeats, in another series in 5 of 16. With `c80119b` 24 of 24 are right.
- **F47 is further over its limit than before.** It took 53 ms at `a60fa38`, 293 before `5c6060b`,
  126 at `7dca00c` and 134 in this run. The report counts 0.1 ms for the walks and 1.3 for the
  writing of the mirrors, so the time goes somewhere else. Older builds on a machine that was quiet
  enough to judge it: 57 to 72 ms with `7a4170f`, 61 to 76 with `c886851`, 73 to 79 with `1e54c57`,
  60 with `e71430a`. What `1a8c0a3` took away is in section "Cost".
- Mechanism checks (`tests/browser/mechanisms.spec.ts`): 118 of 118, with the counts of the
  reference (`unclosed` 4, `asked` 4).
- The same values as the reference engine (`differential.spec.ts`): 12 441, 9309 and 6351 computed
  values on 3 pages, 3 differences. All are meant: a mask icon that the reference leaves dark, and 2
  rings that are drawn with a shadow (R28).
- Controls drawn with CSS (`controls.spec.ts`): 23 of 23 acceptable.
- Hostile page text (`hostile.spec.ts`): 8000 cases, no hostile text became a rule, 0 engine errors.
  Random edits (`live.spec.ts`): 3600, each equal to a fresh walk.
- With okdark, over the 57 pages: `below3` 0 everywhere, `below45` 3 and `worse` 4 on F10 and 0
  elsewhere, the DOM identical, no console errors. 3 probes fail, and each has a waiver: F24 (a
  layer without a name, a scope without a prelude) and F40 (inline `!important`).
- The largest light shares with okdark are F26/drawings 3.38%, F26/chart 1.85%, F41 1.37% and F29
  1.27%. All others are below 0.7%. (F30 is the print view and stays light, as it should.)
- The pages of M8, light share before and with okdark: F60 90.47% and 0%, F61/page 88.06% and 0.08%,
  F61/strict 99.82% and 0.10%, F62 99.02% and 0.11%.
- Light frames while a page loads: 0 on every page where they are judged. Only recorded: F30 1
  (print view), F60 3 and F62 2, on a third visit 1 (a picture can only be looked at after it was
  shown, DECISIONS.md D47), F56/late 0 (a cross-origin sheet that is found after the first paint).
- 11 of 1620 texts cannot be measured (TESTING.md section 5).
- Controls of the harness (`tests/e2e/controls.spec.mjs`), so that a pass means something: F10
  without the extension has 69 samples, 15 below 4.5 and 5 below 3. F01 is over 90% light without
  and below 2% with Chrome's own flag. F51 shows 3 light frames of 4 when the dark comes late, and 0
  of 3 in time.

### Bench

`pnpm bench` (TESTING.md, section 8) with the engine of `bb324bf`, 29.12.2026, 23:10 to 23:12, on
the laptop with nothing beside it, load 2 to 3 on 12 threads. Each number is the median of 5 rounds.
24 rows with a budget pass and 14 miss. No budget was changed.

| Bench                                                                            | On                                                            | Result                       | Budget             |                                     |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------- | ---------------------------- | ------------------ | ----------------------------------- |
| first walk, for 1000 rules                                                       | F54, and the generated sheets `literal`, `variable`, `nested` | 23.2, 34.9, 51.8, 19.2 ms    | 15 ms              | missed                              |
| later visit, against the parse of the page's own CSS                             | F03, F05/v3                                                   | 1.37, 1.28 times             | 2 times            | met                                 |
| the same                                                                         | F04, F05/v4, F54                                              | 3.31, 2.29, 2.98 times       | 2 times            | missed                              |
| walks of the large sheet on a later visit                                        | F54                                                           | 1                            | 0                  | missed: a walk is begun and dropped |
| mirror text, against the page's own CSS                                          | F03, F05/v3, F05/v4, F54                                      | 1.01, 1.14, 2.26, 2.50 times | 2.5 times          | met, F54 by a hair                  |
| the same                                                                         | F04                                                           | 3.23 times                   | 2.5 times          | missed                              |
| style of 5000 elements, against the page alone                                   | F54, `literal`, `variable`                                    | 1.15, 1.37, 1.36 times       | 1.5 times          | met                                 |
| the same                                                                         | `nested`                                                      | 1.59 times                   | 1.5 times          | missed                              |
| longest task                                                                     | F54 on a first and on a next visit                            | 167, 153 ms                  | 50 ms              | missed. The page alone 11 and 12 ms |
| the same                                                                         | 2600 new inline colours                                       | 676 ms, 668 of them style    | 50 ms              | missed. The page alone 11 ms        |
| the same                                                                         | F55, inline colours in every frame                            | 10.2 ms                      | 50 ms              | met                                 |
| calls on an idle page, writes into the document, walks for new colour parameters | 8 pages, 4 pages, F54                                         | 0                            | 0                  | met                                 |
| size                                                                             | `engine.js`, `hook.js`                                        | 127 834, 2046 bytes          | 30 720, 2048 bytes | missed, met                         |

- Against the run of 19:29 (engine of `e71430a`, another load, so only sizes and counts compare
  exactly): the engine had 100 378 bytes, and 22 rows passed. The walk of F54 took 30.3 ms for 1000
  rules, its longest task 173 ms on a first visit and 186 on the next.
- F54 takes 465 ms for its first walk (20 005 rules, 2.9 MB of CSS), and its one mirror has 7.2 MB.
  To put that together and to give it to the browser takes about 160 ms, in one task.
- On a later visit the walk of F54 runs for 80 to 87 ms until the answer of the cache is there.
- A smaller mirror would help 3 of these rows at once: its text, the later visit, and the longest
  task of F54, which is the writing of that text. How much smaller it can get is not known.
- **Why a later visit misses its budget.** What the cache holds is still to be filled with colours,
  and then read by the browser. Both take about the same (measured on first visits, where this work
  is the same): 3.6 ms for the filling and 2.9 for the reading on F04, 97.2 and 101.9 on F54. The
  page's own CSS is read in 1.8 and 67.2. With the finished text in the cache only the reading would
  be left: 1.6 times on F04, 1.1 on F05/v4, 1.5 on F54, all below 2. Then the parameters have to be
  part of the key. Not built.
- **Why the style of `nested` misses its budget.** The mirror has a twin for each rule with a
  colour, so the browser compares about twice as many selectors with each element: 1256 for the page
  alone, 2510 with us. In this sheet most of the time goes there. With the way of measuring since
  `0d0aed3` (the shortest of 30 passes, 6 rounds) `literal` has 1.38, `variable` 1.39 and `nested`
  1.62: only the last one is above 1.5.
- Not measured: the bench with the code after `bb324bf`.

### Real pages

`pnpm sites`, a window of 1280 by 900. "Light" is the light share before and with okdark, letters
included and pictures, films and frames left out. "With pictures" is the same for everything on the
saved side by side picture: what stays light there are mostly photos. "Engine" is the time inside
the engine by the clock, on a busy machine.

With the build of `e22b84d`, 29.12.2026:

| Page                  | Light        | Texts below 4.5 / below 3 before | With okdark, and worse | Rules  | Engine  | Note                                                                                   |
| --------------------- | ------------ | -------------------------------- | ---------------------- | ------ | ------- | -------------------------------------------------------------------------------------- |
| onet.pl               | 41.7 to 4.4% | 30 / 21 of 359                   | 0 / 0 / 0 of 358       | 4874   | 562 ms  |                                                                                        |
| aws.amazon.com        | 38.7 to 2.8% | 4 / 4 of 168                     | 2 / 2 / 0 of 168       | 17 940 | 1775 ms |                                                                                        |
| notion.com            | 93.5 to 4.7% | 20 / 16 of 166                   | 0 / 0 / 0 of 189       | 10 064 | 661 ms  |                                                                                        |
| atlassian.com         | 94.9 to 2.4% | 3 / 3 of 226                     | 0 / 0 / 0 of 226       | 12 676 | 656 ms  |                                                                                        |
| theguardian.com       | 99.8 to 0.0% | 27 / 27 of 536                   | 0 / 0 / 0 of 538       | 2556   | 438 ms  | its consent dialog is a frame over the whole page: "light" is the scroll bar only      |
| aboutyou.pl           | 65.4 to 1.7% | 12 / 12 of 257                   | 0 / 0 / 0 of 257       | 16 012 | 444 ms  | 2 lost shorthands. White icons in its black bar were gone, `7a4170f` brought them back |
| developer.mozilla.org | 22.4 to 1.9% | 109 / 109 of 221                 | 0 / 0 / 0 of 221       | 620    | 181 ms  |                                                                                        |
| Hacker News           | 93.8 to 1.4% | 240 / 0 of 291                   | 0 / 0 / 0 of 291       | 98     | 23 ms   |                                                                                        |

With earlier builds of M8, made on 28.12.2026 between 20:06 and 22:36. The first three rows are from
the last one, just before the commit `bd56090`:

| Page                          | Light        | With pictures | Texts below 4.5 / below 3 before | With okdark, and worse | Rules  | Engine  | Note                                                                                      |
| ----------------------------- | ------------ | ------------- | -------------------------------- | ---------------------- | ------ | ------- | ----------------------------------------------------------------------------------------- |
| notion.com                    | 93.5 to 4.7% | 89.2 to 3.5%  | 16 / 16 of 146                   | 0 / 0 / 0 of 189       | 10 064 | 3043 ms |                                                                                           |
| atlassian.com                 | 94.3 to 2.4% | 95.4 to 32.6% | 3 / 3 of 225                     | 0 / 0 / 0 of 226       | 12 676 | 1906 ms | a large picture of the product stays white                                                |
| aws.amazon.com                | 38.7 to 2.8% | 63.3 to 2.4%  | 4 / 4 of 168                     | 2 / 2 / 0 of 168       | 17 940 | 2961 ms |                                                                                           |
| aboutyou.pl                   | 65.0 to 1.7% | 54.9 to 10.7% | 12 / 12 of 259                   | 0 / 0 / 0 of 259       | 16 012 | 1061 ms |                                                                                           |
| auth0.com                     | 11.3 to 0.0% | 13.0 to 11.9% | 6 / 6 of 95                      | 6 / 6 / 0 of 95        | 1905   | 747 ms  | dark by itself and left alone. Its white cookie dialog stays white, "light" leaves it out |
| justjoin.it, a list of offers | 12.3 to 0.3% | 12.3 to 0.3%  | 286 / 95 of 1172                 | 0 / 0 / 0 of 1189      | 5693   | 1117 ms |                                                                                           |
| ikea.com, a category          | 72.3 to 1.7% | 67.9 to 4.9%  | 2 / 2 of 393                     | 0 / 0 / 0 of 393       | 14 973 | 2227 ms |                                                                                           |
| onet.pl                       | 41.7 to 4.1% | 39.6 to 3.6%  | 24 / 16 of 357                   | 0 / 0 / 0 of 357       | 4881   | 641 ms  |                                                                                           |
| Hacker News                   | 94.2 to 1.3% | 94.2 to 1.2%  | 238 / 0 of 289                   | 0 / 0 / 0 of 289       | 98     | 104 ms  |                                                                                           |
| a university site             | 19.9 to 1.0% | 19.2 to 1.0%  | 9 / 6 of 349                     | 1 / 0 / 0 of 349       | 7110   | 1048 ms |                                                                                           |
| theguardian.com               | 99.8 to 0.0% | 25.9 to 1.6%  | 28 / 28 of 552                   | 0 / 0 / 0 of 551       | 2518   | 1338 ms | its consent dialog is a frame over the whole page: "light" is the scroll bar only         |
| booking.com                   | 56.7 to 1.0% | 57.0 to 1.0%  | 3 / 3 of 193                     | 0 / 0 / 0 of 715       | 4523   | 622 ms  |                                                                                           |
| youtube.com                   | 91.9 to 2.0% | 91.9 to 2.0%  | 0 / 0 of 31                      | 0 / 0 / 0 of 31        | 46 966 | 1896 ms | its consent dialog covers the page                                                        |
| trello.com                    | 91.8 to 3.3% | 85.3 to 25.8% | 0 / 0 of 81                      | 0 / 0 / 0 of 81        | 2933   | 370 ms  | a large photo on a light plate                                                            |
| Wikipedia, article on CSS     | 94.7 to 2.0% | 90.0 to 2.0%  | 42 / 0 of 2486                   | 0 / 0 / 0 of 2486      | 3309   | 810 ms  |                                                                                           |
| gov.pl                        | 28.8 to 1.2% | 26.3 to 1.0%  | 3 / 3 of 104                     | 0 / 0 / 0 of 104       | 3818   | 260 ms  |                                                                                           |
| matplotlib.org, gallery       | 95.3 to 1.5% | 95.2 to 2.4%  | 0 / 0 of 1149                    | 0 / 0 / 0 of 1149      | 10 863 | 1039 ms |                                                                                           |
| w3schools.com                 | 99.6 to 0.0% | 29.2 to 0.9%  | 61 / 26 of 431                   | 0 / 0 / 0 of 431       | 2901   | 519 ms  | as on theguardian.com                                                                     |
| gitlab.com, a project         | 95.8 to 1.3% | 94.9 to 1.5%  | 90 / 89 of 417                   | 89 / 89 / 0 of 417     | 27 095 | 2350 ms | the 89 texts are the page's own                                                           |
| github.com, a repository      | 88.7 to 1.0% | 89.3 to 1.0%  | 0 / 0 of 525                     | 0 / 0 / 0 of 525       | 32 027 | 2531 ms |                                                                                           |

With builds from before M8:

| Page                  | Light        | With pictures | With okdark: texts below 4.5 / below 3 / worse |
| --------------------- | ------------ | ------------- | ---------------------------------------------- |
| MDN                   | 89.3 to 3.5% | 89.2 to 5.3%  | 2 / 2 / 2 of 1817                              |
| wp.pl                 | 26.5 to 0.6% | 42.3 to 1.3%  | 0 / 0 / 0                                      |
| BBC News              | 93.2 to 0.0% | 70.0 to 1.8%  | 0 / 0 / 0                                      |
| react.dev             | 96.8 to 1.8% | 96.8 to 1.8%  | 0 / 0 / 0 of 1221                              |
| tailwindcss.com, docs | 85.5 to 1.4% | 85.4 to 1.3%  | 3 / 0 / 0                                      |
| docs.stripe.com       | 89.4 to 1.6% | 87.3 to 6.1%  | 0 / 0 / 0                                      |

- Not judged, because they show a bot check, an error or nothing to a headless browser: Dyson,
  Zalando, Morele, npmjs.com, OLX, Pracuj.pl, x-kom, Ceneo, Allegro and OpenAI. Stack Overflow
  navigates away.
- Looked at after the last changes, without numbers (29.12.2026): github.com, gov.pl, notion.com and
  ikea.com, where panels, menus and grey buttons can be told from the page again (`ef8e6c8`), and
  apple.com, where the text on the first photo can be read (`c886851`).
- No page had a sheet that failed or a rule outside of its scope. MDN has 1 lost shorthand.

### Lines before and after

The role of lines has another formula since `24e5c9a` (DECISIONS.md D66). A line shall be as clear
as it is on the light page, "off" says by how much it is not. All lines of borders that are seen in
a window 1280 px wide and up to 2000 px high, on 19 real pages, weighted by their length
(29.12.2026, a script that is not part of the repository):

| Contrast on the page | Sides | On the page | Before | After | Off before | Off after |
| -------------------- | ----- | ----------- | ------ | ----- | ---------- | --------- |
| 1.02 to 1.15         | 563   | 1.09        | 1.30   | 1.12  | 20%        | 2%        |
| 1.15 to 1.4          | 675   | 1.35        | 1.43   | 1.34  | 7%         | 1%        |
| 1.4 to 1.8           | 89    | 1.53        | 1.51   | 1.48  | 3%         | 4%        |
| 1.8 to 2.6           | 173   | 1.98        | 1.70   | 1.93  | 17%        | 3%        |
| 2.6 to 4.5           | 117   | 3.62        | 2.90   | 3.28  | 28%        | 12%       |
| all below 4.5        | 1617  | 1.36        | 1.44   | 1.35  | 12%        | 2%        |
| of these see-through | 31    | 1.26        | 1.13   | 1.22  | 10%        | 2%        |
| 4.5 to 9             | 50    | 5.29        | 2.54   | 2.73  | 119%       | 110%      |
| 9 to 22              | 56    | 17.28       | 3.29   | 3.81  | 488%       | 433%      |

The last 2 rows are meant: the line of a black table does not glare. By page:

| Page                    | On the page | Before | After |
| ----------------------- | ----------- | ------ | ----- |
| atlassian.com, prices   | 4.84        | 2.10   | 2.46  |
| the docs of Bootstrap 4 | 1.63        | 1.62   | 1.50  |
| a public design system  | 1.86        | 1.63   | 1.69  |
| ikea.com, a category    | 1.89        | 1.55   | 1.59  |
| the docs of Python      | 1.39        | 1.45   | 1.39  |
| a university site       | 1.39        | 1.46   | 1.36  |

The test pages:

| Line                        | On the page | Before | After |
| --------------------------- | ----------- | ------ | ----- |
| F02, a panel, `#d9dee3`     | 1.35        | 1.45   | 1.35  |
| F03, a field, `#ced4da`     | 1.49        | 1.51   | 1.43  |
| F03, a card, 12.5% black    | 1.33        | 1.16   | 1.31  |
| F07, the triangle, `#888`   | 3.54        | 2.08   | 3.62  |
| F07, caret and tick, `#333` | 12.63       | 3.26   | 5.15  |
| F07, a popover, 20% black   | 1.61        | 1.29   | 1.57  |
| F12, a line, `#e2e8f0`      | 1.23        | 1.39   | 1.28  |
| F12, a field, `#7fa6c4`     | 2.58        | 1.93   | 2.08  |

The texts of F02, F03, F07 and F12 have the same numbers as before, and so has the share of light
pixels.

The pair rule (COLOR.md, section 8), which is not built (DECISIONS.md D67). The numbers are texts
below 4.5, below 3 and worse than on the light page:

|                                 | Without it  | With it        |
| ------------------------------- | ----------- | -------------- |
| F10                             | 5 / 0 / 4   | 4 / 0 / 2      |
| F02, F03, F07, F11, F12 and F13 |             | the same       |
| 6 real pages, 14 465 texts      | 21 / 0 / 11 | 21 / 0 / 11    |
| size of `engine.js`             |             | 528 bytes more |

### Known defects

Seen on the real pages and in the owner's Chrome. For the shapes 20 more pages were searched on
29.12.2026 for boxes that stand out in the original and not with okdark (build of `c886851`, a
script that is not part of the repository). Nothing was lost on Stripe, Reddit, Spotify, Microsoft,
LinkedIn and Google.

- **Time.** On the first visit of a page with more than 5000 rules the engine works for 0.4 to 1.8 s
  (measured on a busy machine). Later visits walk only what is new, but the browser itself still
  needs longer for styles and for the first paint (section "Cost"). A picture with new colours comes
  up to 2 s after the page on a slow machine.
- **Shapes on dark grounds that still go dark.** The rules of `974f7f0` do in F63 what they should,
  and not, or not at every load, in 4 places on real pages: the slider of About You (a white label
  and its bars), badges on a photo on AWS, the yellow frame around the search of booking.com, and a
  yellow label on a red photo on ikea.com. Seen before `106ed99` and `39dec70`, and not looked at
  again since.
- **Dark pages that are not seen as dark:** one that names the colour of its text in each part and
  not for `body` (limit L42), and one with a large light dialog on the first visit (L43). They get
  mirrors. They stay dark, and their lines and small steps change.
- **A light edge that stays:** the start page of linear.app is dark now, but its bar at the top and
  the edge around its frame are white in the page itself, 9.7% of the first window (DECISIONS.md
  D59).
- **A light plate that stays:** photos (Trello, products of shops, the small photos in the category
  buttons of IKEA, limit L17), one icon in the consent dialog of The Guardian, the avatar of a
  project on GitLab (on purpose: R60 leaves avatars alone).
- **Text on a faint grey plate:** inline code on w3schools.com goes from 4.94 to 3.35 (11 texts). A
  pale ground with an alpha of up to 30.5% stays as it is, because on dark parts it is a highlight
  (COLOR.md, section 4).
- **Grey lines in an SVG file with a plate** lose contrast: `#333` goes from 12.6 to 6.7, `#555`
  from 7.5 to 4.6, `#777` from 4.5 to 3.2, `#999` from 2.9 to 2.2. Text of the page gains (`#777`:
  8.7), and the same line in a PNG has 5.0. Worked out with the functions of the core, not seen on a
  page.
- **Drawn by script or a film:** a bell on a `<canvas>` on About You, the logo in the header of
  Onet, which is a `<video>` on white.
- **Single things:** the badge of the university site lost its plate, the line under the selected
  tab on Wikipedia is dim, the badge and the search field of tailwindcss.com have no edge, a light
  line under the black header of GitHub is not explained (all of them seen before the new lines).
  The page that Cloudflare shows to a visitor it has blocked has a light strip in its picture.
- **Update of the extension:** a page that is open shows at least 1 light frame, because the old
  engine goes before the new one is there.
- **Dark Reader switched on as well:** okdark sees a dark page and leaves it alone, and the popup
  says that both are on. When Dark Reader is switched off okdark takes over without a reload.

Solved since then: white and yellow buttons on dark or blue grounds keep their colours, and a black
button whose ground went dark has a thin line (`4ce3293`, REWRITE-RULES.md section 19). linear.app
is left alone as a dark page (`55d85a5`). 159 links on MDN were dark blue on nearly black, now every
one can be read (`910a5f4`, PITFALLS.md P106). A frame of a site that is off, or not on the list,
stayed white in a dark page (`59dd60b`). The flag of the EU was light blue (`1820579`). A form with
an input named `matches` left the whole page light (`0c86af9`, P113). On a page that turns all its
colours around for its dark mode, the photos were negatives (`5fcc6bf`, P123). White sections below
a dark first screen stayed white (`bac8345`, D74). The edge of a card or a button that is drawn with
a shadow, `0 0 0 1px` in 10% black, had a contrast of 1.01 where the page has 1.25. By the colour
maths it has 1.23 now (`09b92f9`, REWRITE-RULES.md R28). It was not looked at on a real page yet.
What a page draws on a dark or strongly coloured ground went dark with the rest (`974f7f0`). The
contrast of such shapes to their ground, one load each (29.12.2026):

| Page                           | What                                     | On the page | With `1e54c57` | With `55c4309` |
| ------------------------------ | ---------------------------------------- | ----------- | -------------- | -------------- |
| mediaexpert.pl                 | a white word in the logo, on a black bar | 21.0        | 1.12           | 21.0           |
| about.gitlab.com               | the mark of a stamp on a dark part       | 16.0        | 1.20           | 16.0           |
| the waiting page of Cloudflare | dots that nobody should see              | 1.03        | 16.7           | 1.04           |
| F63                            | 19 kinds of shapes                       | 1.7 to 17.9 | 1.0 to 2.3     | as on the page |

### Cost

- **Size.** 45 KB more script cost 0.02 to 0.1 ms in each frame of a page. The start of the engine
  takes about 1.2 ms. `engine.js` had 61 880 bytes before M8, 78 342 with it, 80 552 with the pale
  greys and the photos under text, 98 240 with the kept buttons, the copies and the cache, 100 378
  at `e71430a`, 101 989 at `7b8009c`, 104 097 with the 12 repaired bugs, 114 450 with the shapes on
  dark grounds, 116 282 at `3ecef3c`, 123 353 at `7dca00c`, and has 127 834 at `bb324bf`. The whole
  package had 502 KB at `7dca00c` (501 749 bytes in 23 files), 249 of them React and what the 2
  pages share. The zip had 195 KB at `3ecef3c`, a newer one was not measured.

  The largest files in it, by the size that they have in the bundle of `9946f1a`: `images.ts` 9257
  bytes, `sheets.ts` 7824, `keep.ts` 7788, `engine.ts` 7523, `declarations.ts` 4646, `start.ts`
  4153, `walker.ts` 4152, `drawings.ts` 4116, `tokens.ts` 3195, `shorthands.ts` 2690, `svg-data.ts`
  2634, the named colours 2605. For comparison: the script that Dark Reader puts into every page has
  377 409 bytes.

- **Times on GitHub** in this section are from recordings that did not answer the worker
  (PITFALLS.md P162). The texts of 6 large sheets were missing, so do not take these times for those
  of a real visit. Only one series has the texts, 2 runs of 3 visits: the longest look takes 167 to
  273 ms with `7dca00c` and 148 to 364 with `1361e02`. So the turns of 8 ms gain nothing there,
  because one step that asks for a new style of the whole page cannot be cut. The first visit may
  even be slower: 358 and 364 ms, before 179 and 273.
- **The cache** on the start page of GitHub, from a recording, on the laptop (29.12.2026):

  |               | The page alone | First visit           | Second visit                                                        |
  | ------------- | -------------- | --------------------- | ------------------------------------------------------------------- |
  | first paint   | 320 ms         | 800 to 872 ms         | 428 to 468 ms                                                       |
  | first content | 448 to 500 ms  | 1176 to 1256 ms       | 564 to 584 ms                                                       |
  | walks         |                | 34, with 33 663 rules | 12 to 14, with 42 to 150 rules. 13 to 15 sheets come from the cache |

  Its 6.8 MB of mirror text are 682 KB when packed. Packing takes about 102 ms after the page has
  loaded, unpacking 22 to 27 ms, off the main thread. The answer of the worker takes 0.7 to 3 ms for
  a small record and 17 to 21 ms for 0.7 MB, and 58 to 69 ms when the worker has to be started
  first.

  A repository page there, second visit: the first paint comes after 412 to 431 ms, and before
  `28dc0bf` it came after 461 to 492. The page alone has 280.

- **The cache on youtube.com**, 4 visits one after the other (engine of `9946f1a`, one series,
  29.12.2026):

  | Visit | First paint | Rules walked | Time in the engine |
  | ----- | ----------- | ------------ | ------------------ |
  | 1     | 1148 ms     | 46 966       | 1172 ms            |
  | 2     | 772 ms      | 39 763       | 820 ms             |
  | 3     | 424 ms      | 60           | 193 ms             |
  | 4     | 408 ms      | 60           | 192 ms             |

  The second visit walks again because the main style sheet has another address by then (limit L47).

- **A sheet that has lost shorthands.** The first visit of a recorded film page of YouTube, 2 runs
  with each build in turns, load 6 to 12 (29.12.2026):

  |                     | Before `2dc5c21` | With it          |
  | ------------------- | ---------------- | ---------------- |
  | rules walked        | 46 966           | 23 609           |
  | walk                | 677 and 629 ms   | 498 and 465 ms   |
  | writing the mirrors | 142 and 128 ms   | 78 and 77 ms     |
  | time in the engine  | 1342 and 1235 ms | 1089 and 1037 ms |
  | first paint         | 1092 and 1328 ms | 1132 and 1052 ms |

  The walk does not halve with the rules, because the second round had been the cheaper one. In the
  first paint no difference can be seen.

  The same page once more with all that was merged between `c5b717e` and `7dca00c`, 3 visits with
  each build in turns, load 2 to 3.5, the middle value: 1212 ms in the engine on a first visit
  before and 1032 now, the walk 589 and 470. The ranges do not overlap. For later visits and for the
  first paint there is no result. Writing the mirrors on a later visit takes about 7 ms more (57 and
  64), and the cause is not known.

- **Time for styles** is what is left on the start page of GitHub: 2570 to 3660 ms, and 474 to 490
  ms for the page alone. It loads a sheet with layers 4 times, so each change of a sheet list is a
  full pass (PITFALLS.md P102): 150 to 155 ms with us and 60 ms without (2091 elements), 14 passes
  with us (15 to 17 before copies shared a mirror) and 6 to 7 without. On a second visit, in another
  round of measurements: 9 to 10 passes and 855 to 894 ms, before `97c428a` 12 and 1220 ms, the page
  alone 5 and 187 ms.
- **Looks at the buttons** (RUNTIME.md section 16), the longest one and all together while a page is
  opened: gov.pl 81 and 118 ms, justjoin.it 25 and 250, booking.com 21 and 41, an article on
  Wikipedia 78 and 229, Hacker News 26 and 26, onet.pl 26 and 104, theguardian.com 77 and 181,
  figma.com 16 and 95. On the start page of GitHub the longest one takes 155 to 175 ms. All of these
  are from before `974f7f0`. A look at lines, dots, labels and logos as well takes longer. All looks
  of a load together, in ms, the mean of 2 loads, and the longest single look in both of them
  (29.12.2026, 22:41). Where a load has one look only, the longest can be above the mean:

  |             | Before `974f7f0` | `7dca00c`       | In turns, `81e90cb` |
  | ----------- | ---------------- | --------------- | ------------------- |
  | ikea.com    | 136, longest 13  | 299, longest 73 | 285, longest 18     |
  | youtube.com | 25, longest 7    | 74, longest 23  | 66, longest 10      |
  | F12         | 7, longest 8     | 8, longest 9    | 9, longest 9        |
  | F63         | 5, longest 3     | 37, longest 30  | 49, longest 13      |

  The longest one is what a page feels, because nothing else can happen meanwhile. Light parts that
  are watched since `1361e02` add nothing that can be measured: ikea.com 273, longest 14. Since
  `5c6060b` a look no longer goes through a list of all colours for each new element, which was 190
  of 340 ms on F47. What the page takes now is in section "Test runs".

- **`light-dark()`** for every colour: 0.6 to 1 ms more for a full style pass over 6000 elements.
- **Walk**, processor time per 1000 rules at a load of 40, in the order reference engine, product
  before `9bee8b0`, product now: Bootstrap 5 62.4, 51.9, 50.0 ms. Primer 78.3, 75.5, 71.6 ms.
  Semantic UI 40.1, 29.0, 23.7 ms. A second walk of the same rules: 46 to 14, 56 to 19 and 18 to 7
  ms. On a quiet machine that would be 13 to 16 ms per 1000 rules, was the estimate. The bench gives
  21 to 61 at a load of 2 to 4 (section "Bench"). One colour takes about half of the time since
  `22882b8`: 1.0 to 0.45 microseconds in Node, with the reading of its text.
- **Against the reference engine** on 10 CSS packages with 62 657 rules: the first walk is 1.1 to 2
  times faster, a repeated one 2 to 3 times.
- **F47** (1000 `insertRule` calls in 10 frames): 134 ms of processor time in the last run (section
  "Test runs"). The limit is 50 ms (TESTING.md section 5). Older numbers: two builds in turn on a
  busy machine: the best run took 60.9 ms before `1a8c0a3` and 47.3 after it, the median 75.8 and
  62.1. By the clock it took 157 ms on a busy machine, 205 before `9bee8b0`.
- **Rules that a script adds** cost less since `8f85e0b`, `6aa820f` and `7b09e46`: the path of F47
  in Node takes 0.80, 0.74 and 0.73 of the time before. In a browser F47 took 58.2 ms before and
  45.3 with the first of the 3 (the lowest of several visits in turns, busy machine). Whole sheets
  are where they were: 1.03 of the time before for Bootstrap 5, 0.97 Tailwind 4, 0.96 F54. Of 1000
  such rules the browser itself takes about 7 ms, to add them and to tell what is in them.
- **Many new inline colours at once:** 2600 of them take 0.7 to 0.9 s in one task (section "Bench"),
  before `97c428a` it was 0.8 to 1.3 s on a busy machine. Our script is 0.1 s of it, the rest is the
  style that the browser works out for the new rules (PITFALLS.md P118).
- **Hook:** 100 000 `insertRule` calls take 100.5 ms with it and 87.0 ms without it.
- **Mirror text** (`tests/browser/output.spec.ts`), per sheet: Bootstrap 5, 2532 rules, 274 to 405
  KB (1.48 times). A Tailwind 4 build, 4299 rules, 442 to 2133 KB (4.83 times). A generated sheet
  full of shorthands, 3901 rules, 410 to 1497 KB (3.65 times). The budget of 2.5 times is for a
  whole page (section "Bench").
- **The pair of the mask rule** (REWRITE-RULES.md R46) made those mirrors 5 to 14% larger. On a
  made-up page with 8000 elements and 4 background rules each, a full style recalculation takes 19.3
  ms without a mirror, 37.7 ms with one declaration and 53.2 ms with the pair. Idea for M6: write
  the pair only on pages that have an icon mask.
- **`:has()`**: 300 rules with it on 8404 elements with 300 icons cost 274 ms per full
  recalculation. Without them it is 36.5 ms, with plain attribute rules 34.4 ms (DECISIONS.md D34).
- **Cache store:** an answer takes 27 to 43 ms for 1 MB, 112 to 146 ms for 5 MB and 240 to 297 ms
  for 16 MB. That is why the templates are packed.
- **Popup and options page:** 262 KB and 265 KB of script with React, 9 KB and 19 KB of styles, and
  a font of 12 KB. axe finds nothing serious in either.
- **Main thread on notion.com**, without and with okdark (29.12.2026, medians of 3, a busy laptop,
  before `3bcfcc7`): style 614 and 900 ms, layout 567 and 1471 ms, first paint after 696 and 1388
  ms. A second round: 532 and 720, 494 and 1682, 584 and 1316 ms. The extra layout came from our
  sheets with cascade layers (PITFALLS.md P97) and is gone: of the full layouts 2 are left, both
  from sheets that the page adds late. The first paint waits for the first walk, 39 sheets. The
  times were not measured again yet (M6, task 8).
- **Pictures** are looked at in the service worker. What one picture costs there was not measured by
  itself. Finding the backgrounds that are in use costs the most on a page that never rests: with
  2500 icons and a new element every 50 ms the main thread is busy for 200 ms of every second, 123
  without okdark (RUNTIME.md section 15).
- **Registration** with 500 sites takes 7 to 48 ms. Chrome accepted 20 000 patterns.

### Reference numbers of the spike

Of the reference engine, 28.12.2026. The commands are in `research/README.md`. The product repeats
the checks, the fuzz tests and the colour comparisons (section "Test runs"):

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

## Images

The result of task 1 of M8 (`docs/milestones/M8-images.md`): how often the three image problems of
the spike occur, and what gets built.

### How often

28 public pages of different kinds, measured on 28.12.2026 with a script that is not part of the
repository. It decoded the images and the CSS pictures of a page, as far as they could be read, and
put each into one class. The owner's own list was not available (open question 7).

| Page                               | dark ink, clear ground | drawing, light plate | photo, light plate | light picture | other picture | fine | empty |
| ---------------------------------- | ---------------------- | -------------------- | ------------------ | ------------- | ------------- | ---- | ----- |
| Wikipedia, article on CSS          | 2                      | 0                    | 0                  | 1             | 1             | 3    | 0     |
| github.com, a repository           | 1                      | 3                    | 1                  | 2             | 18            | 3    | 0     |
| MDN                                | 1                      | 0                    | 0                  | 0             | 0             | 5    | 0     |
| onet.pl                            | 2                      | 1                    | 0                  | 1             | 19            | 0    | 1     |
| wp.pl                              | 0                      | 0                    | 1                  | 0             | 14            | 7    | 0     |
| bbc.com/news                       | 0                      | 0                    | 0                  | 0             | 8             | 0    | 0     |
| tailwindcss.com                    | 0                      | 0                    | 0                  | 0             | 1             | 0    | 0     |
| docs.stripe.com                    | none readable          |                      |                    |               |               |      |       |
| a university site                  | 1                      | 0                    | 0                  | 1             | 12            | 6    | 0     |
| justjoin.it                        | 0                      | 0                    | 1                  | 1             | 1             | 0    | 0     |
| theguardian.com                    | 0                      | 0                    | 0                  | 0             | 8             | 1    | 0     |
| w3schools.com                      | 1                      | 1                    | 0                  | 0             | 1             | 1    | 0     |
| gitlab.com                         | 0                      | 3                    | 0                  | 1             | 4             | 0    | 0     |
| ikea.com, a category               | 0                      | 0                    | 11                 | 1             | 1             | 0    | 0     |
| morele.net                         | 1                      | 0                    | 0                  | 0             | 0             | 1    | 0     |
| zalando.pl                         | no images              |                      |                    |               |               |      |       |
| rossmann.pl                        | 0                      | 4                    | 1                  | 0             | 1             | 0    | 0     |
| empik.com                          | 0                      | 0                    | 0                  | 0             | 8             | 8    | 0     |
| decathlon.pl                       | none readable          |                      |                    |               |               |      |       |
| mediaexpert.pl                     | 0                      | 0                    | 0                  | 1             | 0             | 1    | 0     |
| Wikipedia, normal distribution     | 5                      | 0                    | 0                  | 0             | 0             | 0    | 0     |
| matplotlib.org, gallery            | 1                      | 10                   | 3                  | 0             | 0             | 5    | 0     |
| python.org                         | 0                      | 0                    | 0                  | 0             | 0             | 2    | 0     |
| booking.com                        | 0                      | 0                    | 0                  | 0             | 8             | 4    | 0     |
| filmweb.pl                         | 0                      | 0                    | 0                  | 0             | 17            | 4    | 1     |
| gov.pl                             | 15                     | 2                    | 0                  | 0             | 6             | 2    | 0     |
| a bank                             | 0                      | 0                    | 1                  | 0             | 0             | 1    | 0     |
| nofluffjobs.com                    | no images              |                      |                    |               |               |      |       |
| **pages with at least one, of 28** | **10**                 | **7**                | **7**              | **8**         | **17**        | 16   | 2     |

Text lies on a light picture on 1 of the 28 pages: justjoin.it, 72 characters.

The classes, by pixels:

- _Clear_: more than 10% of the pixels are see-through, or more than 30% of the border is.
- _Drawing_: few neighbouring pixels differ by a little (2 to 20 levels). They are at most a quarter
  of the ink and at most as many as the hard edges, or at most 12%. A photo is full of them.
- _Light plate_: the most common colour of the border is 228 or more in every channel and fills more
  than 30% of the image.
- _Dark ink on a clear ground_: clear, a drawing, at most 12 main colours, and at least 15% of the
  ink has a luminance below 0.118. The logo that disappears on a dark page.
- _Drawing on a light plate_: a plate, a drawing, at most 70 colours, and less than 90% of the ink
  is light. The chart or logo that glares. With a plate and anything else it is a _photo on a light
  plate_: a product shot.
- _Fine_: a clear ground with ink that can be seen on a dark page. _Empty_: nothing to see.

Limit of the method: a black stool on white and a small logo in a lossy file cannot be told apart by
these numbers.

### Decision

| Problem                                  | Pages | Decision                                                                                         |
| ---------------------------------------- | ----- | ------------------------------------------------------------------------------------------------ |
| (a) dark ink on a clear ground           | 10    | build                                                                                            |
| (b) a drawing on a light plate           | 7     | build. A photo stays as it is, and so does every image whose class is not sure                   |
| (c) a large light CSS picture under text | 1     | build: a translucent dark layer in the mirrored `background-image`. Rare, but text is unreadable |
| an `<img>` photo under text              | 0     | first not built. Built on 29.12.2026, after one was found on apple.com (DECISIONS.md D53)        |
| a photo on a light plate                 | 7     | not built: limit L17                                                                             |

**What was built.** (a) and (b) as decided. (c) with the black inside the layer of the photo and not
in front of it (DECISIONS.md D46), and a light texture takes the colours of a surface. No node and
no attribute of the page changes. What a picture becomes and how it is shown: REWRITE-RULES.md
section 18. Since 29.12.2026 the page gets no copy of a file that it may not read: such a picture is
turned by a filter, mixed with black, or left alone (R69, DECISIONS.md D50). Since the same day a
large photo gets darker too when dark text of the page lies on it, as an `<img>` and behind an
element without text (R67, D53).

**Does a page's policy allow it? (verified, Chromium 161)** Measured on a page without a policy and
on one with `img-src 'self'`:

- under the policy a `data:` picture in a sheet of ours is blocked and reported as a violation, one
  event each. `content` on an `<img>` falls back to the original picture, `background-image` goes
  blank. `blob:` URLs and `filter: url(data:...)` are blocked too;
- it is not blocked when the engine reads the style of the element with `getComputedStyle()` from
  the isolated world right after it has adopted the sheet. Then it loads and nothing is reported.
  This is no way to show a picture: in the same way the browser loads what the page's own sheets
  name and its policy has stopped (PITFALLS.md P68). So the engine asks for no style before the
  page's own world has brought all of them up to date, and uses only an address that the policy
  allows;
- the rest of the work needs no right of the page, under a strict policy and in a sandboxed frame
  alike: `new Image()` outside of a document, `decode()`, `drawImage()`, `getImageData()`,
  `convertToBlob()`, `Uint8Array.fromBase64()` and `toBase64()`. A `blob:` address works in a
  document with an opaque origin too.

Of 70 pages 42 have a policy for pictures: 15 of them refuse `blob:`, 5 refuse both (read with
`curl`, 28.12.2026). Of 66 new pictures on 16 real pages 28 came from a file that the page may not
read (DECISIONS.md D50).

**Counted before the rules for blend modes and filters were written** (28.12.2026, scripts that are
not part of the repository): on 36 shops `multiply` and `darken` stand on `<img>` elements only,
never on an element around them, and no page uses `background-blend-mode` (REWRITE-RULES.md R56,
limit L24). The filters of 38 sites were read for R58.

## Open questions for the owner

1. **Size of the engine.** The budget is 30 KB (PLAN.md section 9), `engine.js` has 127 834 bytes
   (51 640 gzipped). The rules that the test pages and the real pages asked for take the space, and
   the cache. No library is in it. What it costs: 0.02 to 0.1 ms per frame of a page for 45 KB
   (section "Cost"). Which budget should hold? Until there is an answer the check stays red.
2. **Black see-through films.** A black background with an alpha of up to about 0.15 marks a row
   under the pointer or a pressed button. It stays black, as product rule 3 asks, and on a dark page
   it cannot be seen. White with the same alpha would show it. That is an exception to rule 3, so it
   is not built.
3. **Name.** Is "okdark" final? (By M9 at the latest.)
4. **Logo and look.** The first logo and the colours of the popup were too plain for the owner
   (28.12.2026). 4 finished directions for both were shown on 29.12.2026, and parts of them can be
   mixed. The first one is built, so that it can be tried: its logo and toolbar icons (`ee5ed6f`),
   its popup (`cd20e5d`) and its options page (`3344379`). Shall it stay?
5. **Hotkeys.** The manifest suggests Dark Reader's `Alt+Shift+A` and `Alt+Shift+D`. Chromium 161 on
   Linux assigns neither of them, `Alt+Shift+K` works. The user can always set them on
   `chrome://extensions/shortcuts`. Other keys?
6. **Dark Reader export file**, to try the importer on a real one.
7. **The list of real sites** to check (`harness/sites.local.json`).
8. **Product rule 6** (`CLAUDE.md`) names the requests of the worker for style sheets, the second
   read of a same-origin sheet, and "From M8 also the page's own images". Three things are not named
   there. When a style sheet answers the worker with a redirect, the engine asks for it once from
   inside the page, without credentials (DECISIONS.md D33). When nothing tells whether the browser
   can load a file, one request from inside the page finds it out (D49). And the worker fetches
   pictures of other hosts that the page shows, without credentials, once per browser session. Shall
   the rule name them, or shall one of them go?
9. **The store.** What only the owner can decide is in STORE.md, section 8, each with a proposal:
   the public address of the privacy text, a notice with a button at the first start (by the letter
   the store asks for one), the name and the address that everybody sees, and if the first version
   is "unlisted".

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

- 28.12.2026. **Building M0 to M7 showed the points below.** The code is the evidence for how it is
  now, and each point names the test or the measurement that showed the plan to be wrong. The
  numbers were taken on Chromium 161 unless something else is said.

  Style rules:
  - _Icons behind a mask_ (limit L11). The plan left an icon alone when the mask and the colour come
    from different rules. Real pages do that everywhere: Wikipedia and MDN had dark icons on a dark
    page. Now a block with a mask sets a switch, and every mirrored background colour listens to it
    (R46). Evidence: "the mask may come from another rule than the colour (R46)" in
    `tests/unit/rewrite/declarations.test.ts`, 22 of 23 controls (21 before), the waiver of F07 is
    gone. Price: section "Cost".
  - _Attributes against layers_ (limit L15). `bgcolor` and its like lose to every page rule, and the
    mirror of an attribute did not when that rule sat in a cascade layer. Now the attribute rules
    sit in the first layer of the page, below everything else. Evidence: "the first cascade layer of
    a sheet is found" in `tests/browser/attributes.spec.ts`, F41, whose waiver is gone.
  - _Drawings_ (limit L10, R43 and R44). The plan knew two cases: a `rect` behind everything, and a
    picture with more than 3 colours. Flags, logos with a white glyph, codes to scan and the bars of
    a chart came out wrong, and a condition with `:has()` at every paint costs too much (section
    "Cost"). Now the engine looks at a drawing once and a rule at its root sets switches. Evidence:
    the 4 pages of F26 with 56 probes. The light share of F26/chart is 1.85%, with the reference
    engine it is 53.4%.
  - _Icons in `data:` URLs_ (R45). "More than 3 colours is a picture" counted vivid colours too, so
    a logo in 4 bright colours stayed dark on dark. Now only colours that are not vivid count, a
    vivid paint beside another colour stays, and flags and codes are left alone. Evidence:
    `tests/unit/rewrite/svg-data.test.ts`.
  - _Faint colours._ A white highlight at 10% on a dark bar was turned into a dark one and
    disappeared. Now a background or a line with an alpha of up to 30% keeps its look, except inside
    gradients and shadows, where a low alpha is one end of a fade (COLOR.md section 4). Evidence: "a
    faint highlight stays, but not in a gradient or a shadow" in `declarations.test.ts`, the
    see-through colours of `tests/browser/colour.spec.ts`, probes of F12 and F20.
  - _Recovered shorthands_ (R25). The plan took the n-th block with a selector for the n-th rule
    with it and called that a known imprecision. Now a block belongs to a rule only when both read
    the same after the browser has parsed them.
  - _Page variables that look like ours_ (R16). The reference engine took every name that begins
    with `--dm` for its own, so a page variable `--dm-accent` was not mirrored. Three more defects
    of the reference were found the same way: an earlier border shorthand that had to be recovered
    replaced a later border colour, a name full of escapes was read in exponential time, and a bare
    `url()` with a hex escape was not made absolute. All four are correct in the product and have
    unit tests (`declarations.test.ts`, `tokens.test.ts`, `value.test.ts`). The reference engine
    stays as it was.

  Runtime:
  - _Redirects of `css.fetch`._ The plan let the worker follow redirects and check `response.url`
    afterwards. By then the request has been made: a public page could make the worker knock on
    addresses inside the user's network. Now the worker follows none and answers `redirect`, and the
    engine asks once itself, from inside the page, where the page could ask too. More addresses
    count as private, and a URL with a user name or a password is refused. Evidence: "follows no
    redirect: nothing is asked where it leads" in `tests/e2e/worker.spec.ts`,
    `tests/unit/background/fetch-css.test.ts` (redirects) and `fetch-file.test.ts` (addresses).
  - _Curtain._ Page rules with `!important` and more specificity shone through it, and so did
    pictures and `::before`. Now it sits in a cascade layer, covers the pseudo-elements and hides
    pictures by size, so that they are still loaded. Evidence: 0 light frames on F03, F49, F51 and
    F56/head.
  - _Imports._ The plan found `@import` in a fetched text by a pattern. The browser does it now: the
    text is parsed in a document that is not shown. A sheet that imports another one is painted when
    the import arrives, but its `load` event comes a task later, so an import on its way is looked
    for in every frame. Evidence: "rules of an imported sheet are dark in the first frame that shows
    them" in `tests/e2e/loading.spec.ts`.
  - _Alternate style sheets._ The plan mirrored every sheet in `document.styleSheets`. Chrome lists
    alternate sheets that are switched off and says `disabled: false` for them. Evidence: the probe
    "alternate sheet that is off" of F24.
  - _Edited sheets._ The plan kept the text of every top-level rule and dropped it by event. Now the
    engine keeps the rule objects themselves and walks what is new (`src/engine/live.ts`). Evidence:
    3600 random edits in `tests/browser/live.spec.ts`, each compared with a fresh walk.
  - _Events of the hook._ One event at the first call of a burst was too early: the engine looked
    between two calls and missed the rest. It comes after the last call now.
    `adoptedStyleSheets.push()` can be noticed, against what the plan said: a page has to read the
    list first, and the getter is wrapped. Evidence: "a burst of calls" and "a push into
    adoptedStyleSheets is one event, and the engine finds the sheet" in
    `tests/browser/hook.spec.ts`.
  - _Which documents._ The plan listed 5 content types that the engine runs on. A script or a style
    sheet that is opened in a tab is in none of them, and Chrome shows it as text on white. Now it
    runs everywhere except on images, video, audio and PDF. Evidence: the 3 pages of F70.
  - _Native dark._ The plan switched our sheets off with `disabled`. They are taken out of the list
    instead, `caret-color` tells the colour of the canvas, and backgrounds count from an alpha of
    0.5. Evidence: F11 is identical to the original.
  - _A tab that was open before._ The new engine has to know the sheets that an engine of an older
    version has left, so their media text is `screen, okdark` where the plan said `screen`.
    Evidence: "a reloaded extension registers again and starts in the open tabs" in
    `worker.spec.ts`.
  - _Status._ It is sent when the mark on the icon has to change, not at every change of a count.
  - _Scripts._ The engine, the hook and the check of a page are plain scripts for WXT (`engine.js`,
    `hook.js`, `audit.js`), not content script entrypoints: the worker registers and injects them by
    their file names.

  Measurements:
  - _Light share._ Light letters on a dark page were counted as light area: 2.53% of F51 were
    letters. The harness takes the letters out before it counts.
  - _Light frames._ They count from the start of the engine, and only where it runs. What Chrome
    paints before that is not ours to change. That the engine starts before the first script of the
    page is a test of its own (`loading.spec.ts`).
  - _`engineMs`._ Time by the clock on a busy machine says nothing. It is processor time now, and it
    is judged only when the machine is quiet.
  - _Engine probe._ Frames of one origin share `sessionStorage`, so one key was overwritten. The key
    carries the start time of its document.
  - _Cache record_ (M6). Reading the whole record of an origin was meant to take at most 10 ms. It
    takes 27 to 43 ms for 1 MB and 240 to 297 ms for 16 MB (`src/background/cache-db.ts`, measured
    in the worker). So the answer has to be split into an index and templates that are asked for one
    by one (**designed**, RUNTIME.md section 12).
  - _Size of the engine_: twice the budget of PLAN.md section 9. That is a budget, so the owner
    decides (open question 1). PLAN.md is not changed.

  Fixed: COLOR.md sections 3 to 10, REWRITE-RULES.md sections 1 to 17, all sections of RUNTIME.md,
  ARCHITECTURE.md and TESTING.md, PITFALLS.md P9, P14, P21, P30 and P55 to P78, DECISIONS.md D33 to
  D43, the wrong lines of milestones M3 to M8, `CLAUDE.md` (map, commands), `README.md`.

- 28.12.2026. **Building M8 showed the points below.** They are marked in
  `docs/milestones/M8-images.md` as well. The browser facts are from Chromium 161 unless something
  else is said.

  Pictures:
  - _What tells a drawing from a photo_ (task 2). The plan asked for three values: how much of an
    image is clear, how light it is on average, and how much of it is light. A photo of a black
    thing on white and a black logo on white have the same ones. Now every pixel is compared with
    its neighbours, and the same step makes the new picture (DECISIONS.md D45). Evidence:
    `tests/unit/images/look.test.ts`.
  - _Who loads a file_ (task 2). The plan let the worker load every picture. A file of the page's
    own host can need the user to be signed in, and the worker asks without credentials. So it
    answers `ask`, and the engine reads the file out of the HTTP cache. Evidence: "asks the page for
    a file of its own origin, and fetches nothing" in `tests/unit/background/images.test.ts`, "a
    file of the page is not loaded again, one of another host once" in `tests/e2e/images.spec.ts`.
  - _SVG files_ (task 2). `createImageBitmap` decodes no SVG in a worker, so the engine draws it.
    Evidence: "gives the text of an SVG back: only a document can draw it" in
    `tests/unit/background/images.test.ts`, the SVG files of F61.
  - _The address of a copy_ (D43). A page with an `img-src` of its own can block `data:`, `blob:` or
    both. Now both kinds are tried, and where none is allowed there is no copy (R68). Evidence:
    section "Images", "a page that allows ..." in `tests/e2e/images.spec.ts`.
  - _A dark layer in front of a photo_ (task 4) moves the positions and sizes that other rules give
    to the layers. The black goes into the layer itself (D46). Evidence: F60, 89.07% light before
    and 0% after, `-webkit-cross-fade()` tried in Chromium 161 and Chrome 156.

  Style rules that real pages asked for:
  - _Filters and blend modes._ The plan never touched either. A page turns a black icon white with
    `filter: invert(1)`, and we had made it light before. A shop hides the white plate of a photo
    with `mix-blend-mode: multiply`, and on a dark ground the photo is gone. Now R56 to R58.
    Evidence: `tests/unit/rewrite/filters.test.ts`, "a blend mode that darkens leaves pictures alone
    (R56)" in `declarations.test.ts`, F23, F61/page.
  - _The property `all`._ The plan did not name it. A widget with `:host { all: initial }` had black
    text on a dark ground. Now R59, and `color-scheme: initial` means a dark page too (R30).
    Evidence: "a page that starts from nothing starts from a dark page (R30, R59)" in
    `declarations.test.ts`, F27, F42.
  - _The last `var()` of a shorthand is the colour_ (R21, R24). Real sheets write
    `outline: var(--color) var(--style) var(--width)` too. Now the names decide: one that says
    "colour" wins, and one that says something else (a width, a style) is set aside. Evidence: "one
    of many variables is the colour" in `declarations.test.ts`, F21.
  - _The exact text of a `style` attribute_ as a selector (R41). With a text of many thousand
    characters that is a second copy of it in our sheet. Now the ends of such a text are enough.
    Evidence: `tests/unit/engine/attributes.test.ts`, F40.
  - _A mask is an icon_ (R46). One that is stretched to its box is the edge of a surface. _A shape
    in a `<mask>` of a drawing is black_ (R43): only when the drawing says nothing else. Evidence:
    "a shape that is stretched to its box is the edge of a surface" in `declarations.test.ts`,
    F26/drawings.

  Measurements:
  - _Text on a picture_ was counted and not judged. Now it is measured on the painted page.
    Evidence: "measures text on an image where it is painted" in
    `tests/unit/harness/evaluate.test.mjs`.
  - _Light frames_ cannot be 0 where a light picture is the ground of a page: F60 and F62 report
    them.

  Fixed: REWRITE-RULES.md (sections 2, 3, 5 to 11 and 13 to 15. Section 18, the rules R56 to R68 and
  the limits L18 to L31 are new), RUNTIME.md (section 15 is new), ARCHITECTURE.md, TESTING.md,
  PITFALLS.md P30, P68 and P79 to P92, DECISIONS.md D44 to D48, `docs/milestones/M8-images.md`,
  `CLAUDE.md` (map, commands), `README.md`.

- 29.12.2026. **A security review of M8 showed the points below.** The browser facts are from
  Chromium 161.
  - _What is asked for_ (D26, task 2 of M8). The text of a closed style sheet was asked for as soon
    as its element was seen, and pictures alike. The worker loads past the policy of the page and
    past every blocker, so it loaded what they had stopped. Now the engine asks only for what the
    browser loads for the page itself (DECISIONS.md D49). Evidence: `tests/e2e/requests.spec.ts`.
  - _What the page can read_ (D43). Everything that stands in our sheets, so also the copy of a
    picture that it may not read. Now there is no copy of such a file (D50). Evidence: "the page
    gets no copy of a file that it may not read" in `tests/e2e/images.spec.ts`.
  - _A question for a style._ `getComputedStyle()` from the isolated world carried our pictures past
    the policy, and those of the page that it had stopped as well (PITFALLS.md P68). Now the policy
    is asked which address it allows. Evidence: "what the policy of a page stops is not asked for by
    the extension" in `tests/e2e/requests.spec.ts`.
  - _The size of a picture_ was known only after it had been decoded, so a small file could take a
    lot of memory. Now it is read from the file first (limit L19). Evidence:
    `tests/unit/images/size.test.ts`.

  Fixed: REWRITE-RULES.md (sections 10, 11, 13 and 18, limits L19, L21 and L29. R69 and the limits
  L32 to L35 are new), RUNTIME.md sections 1, 5, 6, 9, 10, 14 and 15, ARCHITECTURE.md sections 3, 7
  and 8, TESTING.md, PITFALLS.md P68 and P93 to P96, DECISIONS.md D44, D45 and D49 to D51,
  `docs/milestones/M8-images.md`.

- 29.12.2026. **Real pages and a trace showed that four things were planned wrong.** The browser
  facts are from Chromium 161.
  - _The curtain in a cascade layer_ (D39), with the sheet for attributes and the mirrors of sheets
    that have layers. The layer was there to beat every page rule with `!important`. But Chrome lays
    out the whole text of a page again when a sheet with a layer comes in between, leaves or gets a
    new text. On notion.com layout took 2.6 to 3.4 times as long with okdark. Now no sheet of ours
    that comes and goes has a layer, and a mirror with layers is changed rule by rule (DECISIONS.md
    D54). Evidence: `tests/e2e/layout.spec.ts`, PITFALLS.md P97 and P98.
  - _One line for all greys_ (D4, D14). Panels, menus, grey buttons and alert boxes sank into the
    dark page, and with the preset "oled" everything down to `#ddd` was black. Now a pale grey keeps
    the step in contrast that it had to white (D52). Evidence: "pale greys" and "another ground than
    the default one" in `tests/unit/color/invariants.test.ts`, one test for each preset in
    `tests/browser/colour.spec.ts`, github.com, gov.pl, notion.com and ikea.com before and after.
  - _An `<img>` under text gets no shade_ (limit L16, "0 of 28 pages"). The front page of apple.com
    has one, and its title could not be read. Now dark text of the page on a large picture tells
    that the picture is light there (D53). Evidence: "a light photo gets darker where the page has
    dark text on it" in `tests/e2e/images.spec.ts`, F60, apple.com before and after.
  - _The vectors of the spike as the answer key for colours_ (M1, task 6), and the reference engine
    with them. Both hold the first formulas. Now the tests have a snapshot of their own (COLOR.md,
    section 9), the invariants say what has to be true of it, and whoever runs the reference engine
    gives it the formulas of the product (`harness/reference.mjs`). Evidence:
    `tests/browser/differential.spec.ts` failed on 3 pages with the old formulas and passes with the
    new ones.

  A probe of F22 was corrected as well, "fade end equals the panel". It compared the end of a fade
  with the second stop of the panel beside it. On the light page these two are already 1.11 apart,
  more than the 1.1 that the probe allows, and only the old line had pressed them together. Now it
  takes the first stop, which is the nearer one. The limit is the same.

  Fixed: COLOR.md sections 3 to 5 and 7 to 10, REWRITE-RULES.md (R42, R60, R67, R69, limits L13,
  L16, L19 and L28), RUNTIME.md sections 2 to 6, 9, 14 and 15, ARCHITECTURE.md sections 3, 5 and 8,
  TESTING.md, PITFALLS.md P57, P93 and P97 to P99, DECISIONS.md D52 to D54, PLAN.md (glossary),
  milestones M1, M2 and M6 to M8, `CLAUDE.md` (map), `README.md`.

- 29.12.2026. **Real pages and the cache showed the points below.** The browser facts are from
  Chromium 161, the times from a laptop.

  Kept parts:
  - _What is dark stays_ (product rule 3, D4). That keeps a dark ground, and what stands on it was
    still changed for a ground that goes dark: a white button on it became as dark as the ground,
    17.1 to 1.0 on GitLab. Now every colour that we change stands beside the one of the page, and
    buttons on such grounds get theirs back (DECISIONS.md D55). The expected value of one button in
    F12 changed with it, from our dark colour to "same". Evidence: `tests/e2e/keep.spec.ts`.
  - _Our sheets come in without a transition._ On a page where every element has one, each colour
    that changes starts one: 3054 ms on booking.com, 453 ms now, the time of the page itself
    (PITFALLS.md P100). Evidence: "our colours start no transition on a page where everything has
    one" in `tests/e2e/keep.spec.ts`.

  Sheets:
  - _One mirror for each sheet._ Copies of a sheet have one together (D56). Evidence:
    `tests/e2e/copies.spec.ts`.
  - _"A cached template must not lack a reset"_ was open in D42. Now a walk notes for each name what
    was known about it, its level, and a template is used only where no more is known
    (REWRITE-RULES.md R17). Evidence: "a kept template without a reset that is needed now is walked
    again" in `tests/e2e/cache.spec.ts`.

  The cache (task 4 of M6, RUNTIME.md section 12):
  - _Two steps_, first the keys and then the templates that fit (D42). Now one answer with packed
    templates: 6.8 MB of text are 682 KB, and the answer takes 17 to 21 ms (D57). The plan allowed
    10 ms. A sheet that can be read does not wait for it.
  - _16 MB for one origin and 256 MB in all_, of plain text. Now 2 MB and 64 MB, of packed text: 2
    MB is 3 times the largest page measured, as before.
  - _One `cache.put` in an idle callback after load._ On a page that animates all the time the
    browser is never idle, and nothing was stored (P103). Now one message for each template, when
    nothing else waits, the largest sheet first, because the page can be left at any time.
  - _A full walk of each sheet every 24 hours_ to find an edit in the middle of a file. Now the hash
    of the whole text is compared, which needs no walk: when the file came over the network, or when
    the last use was more than 1 hour ago. Evidence: "a change that nothing gives away at first is
    found when the page rests" in `tests/e2e/cache.spec.ts`.
  - _No `<style>` with less than 2 KB of text._ Now no sheet with fewer than 20 rules, and a text in
    the page only when it comes a second time: some pages write another one on every visit.

  Fixed: RUNTIME.md (sections 1, 3, 5, 6, 8, 10, 12 and 14. Section 16 is new), REWRITE-RULES.md
  (R7, R17, R58, R67 to R69, sections 9, 10, 13 and 14. Section 19, the rules R70 to R75 and the
  limits L36 to L40 are new), ARCHITECTURE.md sections 2, 3 and 5 to 9, COLOR.md sections 5 and 6,
  TESTING.md, PITFALLS.md P7 and P100 to P105, DECISIONS.md D55 to D57, PLAN.md, milestones M5 to
  M8, `CLAUDE.md` (map), `README.md`.

- 29.12.2026. **Pages that change, the presets and a few traces showed the points below.** The
  browser facts are from Chromium 161.
  - _When a page is asked if it is dark_ (D27, D51): once at `DOMContentLoaded`. The page can have
    no colours then, and a light page of a site that is known as dark was seen light until then. Now
    it is judged when it has its colours (DECISIONS.md D60). Evidence: 6 tests in
    `tests/e2e/native.spec.ts`, F13, F53.
  - _The curtain never comes back after the first paint._ A page that turns light was white until
    the text of its style sheet came, 266 ms in the test. Now it is covered once more (D60).
    Evidence: "a page that turns light is covered until the text of its style sheet is there".
  - _A light ground makes a light page._ On linear.app it is the edge of a dark one (D59).
  - _Every text of a `style` attribute has a rule of its own_ (R41). A rule is dear where a sheet
    with layers is loaded more than once. Now texts with the same colours share one (D58). Evidence:
    `tests/e2e/inline.spec.ts`.
  - _A fill moves with the ground of a preset._ That was corrected for "oled" (D52) and was still so
    for "soft" (D61). Evidence: F07 and F10 failed with `--as=soft` and pass now.
  - _No sheet with fewer than 20 rules is kept_, from the correction above. One rule can hold
    hundreds of variables. Now the length decides (D62). Evidence: "a single rule with many
    variables is kept, and a change in it is found" in `tests/e2e/cache.spec.ts`.
  - _The colour that an element shows now tells what it was in light_ (R71). Not when the page
    writes `light-dark()` itself (PITFALLS.md P106). Evidence: F13, MDN before and after.
  - _"200 000 random colours"_ (COLOR.md, section 7) are 12 442 different ones, and the 60 000
    random pairs of section 8 are 739 (PITFALLS.md P112). So "never" and "exactly" in the numbers 7
    and 9 were too strong. Evidence: 400 000 colours of an even generator, counted once by hand.

  Fixed: RUNTIME.md sections 1, 3, 5 to 7, 10 to 12, 14 and 16, REWRITE-RULES.md (R41, limit L39.
  The limits L41 to L43 are new), COLOR.md sections 3 to 5, 7, 8 and 10, TESTING.md sections 2 to 5,
  PITFALLS.md P106 to P112, DECISIONS.md D58 to D62, PLAN.md (glossary), milestones M5 to M7,
  `docs/README.md`, `README.md`, `CLAUDE.md` (map).

- 29.12.2026. **The single findings, the new popup and the bench showed the points below.** The
  browser facts are from Chromium 161.
  - _A site that is off gets no script, in no frame_ (RUNTIME.md, section 13, had this as a gap). An
    embed of such a site stayed white in a dark page, and in list mode that was every site that is
    not on the list. Now the page decides for its frames (DECISIONS.md D63). Evidence: "a frame has
    the state of its page, whatever the list says about its own site" in `tests/e2e/worker.spec.ts`.
  - _An error costs one sheet, the third one ends the engine_ (section 8). An error in the first
    look at the page was outside of that. It ended everything at once and told nobody (PITFALLS.md
    P114). Evidence: 2 tests in `tests/e2e/odd-pages.spec.ts`.
  - _A keyframe writes its helpers like any other rule_ (R37). A paint then jumps in the middle of
    its animation (P119). Now each keyframe has helpers of its own.
  - _The mark on the icon is for a page that is degraded._ While Chrome's own dark mode is on it was
    missing, although the engine had said so. Evidence: `tests/e2e/chrome-dark.spec.ts`.
  - _A slider for the darkness with 251 places_ (M5, task 4). A white page has only 35 different
    greys on that way. The dial of the new popup has one mark for each (D64).
  - _2600 new inline colours are a matter of slices_ (M6, task 3). Most of that time is style that
    the browser works out for our rules, and no slice of our own work makes it shorter (P118).
    Evidence: the row in "Bench".
  - _A second visit does no walk_ (M6, acceptance). A sheet that can be read does not wait for the
    answer of the cache (RUNTIME.md, section 12), so for F54 a walk is begun and dropped. The two
    texts do not fit together. Which one changes is open.
  - _"They are limits, not hopes"_ (PLAN.md, section 9). 5 of the 9 budgets there are missed on at
    least one of the pages that the bench measures: the size, the walk, the later visit, the style
    and the mirror text. So is the limit of 50 ms for one task (M6, task 3). None of them was
    changed: a budget moves only with the owner, and what the code can still win comes first.

  Fixed: RUNTIME.md sections 2, 4 to 8, 13 and 14, REWRITE-RULES.md (R37, R43, R44, R64, limit L4.
  The limit L44 is new), ARCHITECTURE.md sections 3, 4, 7 and 8, TESTING.md sections 2, 3, 5, 8 and
  10, PITFALLS.md P113 to P122, DECISIONS.md D63 to D65, milestones M5, M6, M7 and M9,
  `docs/README.md`, `README.md`, `CLAUDE.md` (map).

- 29.12.2026. **Grey lines, pages that turn their colours around and second visits showed the points
  below.** The browser facts are from Chromium 161.
  - _"Only `B0` and `B1` are open"_ (M7, task 4). No straight line gives the grey triangle of F07 a
    contrast of 3 and lets black lines be what they are: they would get 12:1. Now a line is the fill
    of the same colour with a floor (DECISIONS.md D66). Evidence: "Lines before and after", 23 of 23
    in `tests/browser/controls.spec.ts`.
  - _A filter on `html` is taken away_ (R58). Then a page that turns its colours around with it for
    its dark mode, and turns its photos back, shows negatives. Now such a page is dark by itself
    (D68). Evidence: "a page whose dark mode turns all its colours around, but not its pictures" in
    `tests/e2e/native.spec.ts`.
  - _The key of a text in the page has the page's address_ when there is a `url(` in the text
    (RUNTIME.md, section 12). So no 2 pages of a site shared what was written for it, and the store
    named pages. Now it has a folder at most (D69). Evidence: `tests/e2e/cache.spec.ts`.
  - _A second visit finds what the first one stored._ Not when a site gives its style sheet another
    address (limit L47). Evidence: the 4 visits of youtube.com in "Cost".
  - _What is measured as dark is remembered as dark._ With Dark Reader in the same page the other
    extension was measured (D71). Evidence: "a page that Dark Reader has darkened does not count as
    dark by itself" in `tests/e2e/native.spec.ts`.
  - _Tests with 20 000 random colours_ saw 630 to 12 442 of them (PITFALLS.md P112). They have an
    even generator now, and the exceptions that it finds are in COLOR.md, sections 7 and 8, with
    their size.

  Fixed: COLOR.md, REWRITE-RULES.md (R8, R58, sections 10 and 16, limits L6, L12 and L13. The limits
  L45 to L47 are new), RUNTIME.md sections 3, 8, 10 and 12, ARCHITECTURE.md sections 2, 3 and 5,
  TESTING.md sections 2, 4, 5 and 8 to 10, PITFALLS.md P112 and P123 to P131, DECISIONS.md D66 to
  D71, milestones M1, M5 to M7 and M9, `docs/README.md`, `README.md`.

- 29.12.2026. **A review of the engine, and what is drawn on dark grounds, showed the points
  below.** The browser facts are from Chromium 161.
  - _"1500 ms after the gate opened it is removed no matter what"_ (RUNTIME.md, section 3, the
    curtain). It went with a flush that works. When no mirror can be made there is none, and with 2
    errors in a page where nothing happens any more the curtain stayed. Now that ends the engine.
    Evidence: "the cover does not stay when no mirror can be made" in `tests/e2e/failing.spec.ts`.
  - _"One top-level guard per entry point"_ (M7, task 5). The start itself had none, so its errors
    were errors of the page. Evidence: "an engine that cannot start leaves the page alone" in the
    same file.
  - _The window tells if a page is dark_ (RUNTIME.md, section 10). White sections below a dark first
    screen stayed white, and so did what came later than the look after a click (DECISIONS.md D74).
    Evidence: 3 tests in `tests/e2e/native.spec.ts`.
  - _The text of a `<style>` tells what is in it_ (section 12). Script changes the rules and leaves
    the text as it was (PITFALLS.md P132). Evidence: `tests/e2e/edits.spec.ts`.
  - _A page waits for the text of every sheet of another site._ Not when its mirror is known from
    the last visit (D72). And the cache needs no permission for unlimited storage (D73).
  - _Only buttons need the colours of the page on a dark ground_ (limit L36). Lines, dots, labels
    and logos need them as well, and only a look at the page can tell which ones (D75). Evidence:
    F63.
  - _"The engine then starts late: no curtain, everything else the same"_ (RUNTIME.md, section 4).
    In a page that is painted already the transitions of the page run, and a page faded into the
    dark. Now they are off for the first mirrors, and a sheet that is awaited is covered. Evidence:
    "a light page whose colours change slowly is light, and turns dark in one step" in
    `tests/e2e/native.spec.ts`.
  - _An error of ours never reaches the page_ (section 8). A message to an extension that is gone
    throws before there is a promise (PITFALLS.md P143). Evidence: "an engine whose extension is
    gone keeps the page dark, and is quiet" in `tests/e2e/failing.spec.ts`.
  - _A timer of 1500 ms ends after 1500 ms_ (section 3). By the clock that is asked it can be 0.1 ms
    early (P142). Evidence: `tests/unit/engine/curtain.test.ts`.
  - _Every colour of a shadow is a background_ (REWRITE-RULES.md, R28). A thin layer without blur is
    a line. Evidence: "a thin shadow without blur is a line (R28)" in
    `tests/unit/rewrite/declarations.test.ts`, and F23.
  - _The median of 30 passes is the time for styles_ (TESTING.md, section 8). It followed the load
    of the machine: 1.39 to 2.13 times for one page. The shortest pass gives 1.25 to 1.51.

  Fixed: RUNTIME.md sections 2 to 6, 8 to 10, 12, 13 and 16, REWRITE-RULES.md (R28, R37, R71, R72,
  section 10, limits L36, L39, L44 and L45. The rules R76 to R78 and the limits L48 to L50 are new),
  ARCHITECTURE.md sections 3, 7 and 8, TESTING.md sections 2, 4 and 8, PITFALLS.md P99 and P132 to
  P146, COLOR.md sections 2, 4 and 10, DECISIONS.md D66 and D72 to D75, STORE.md, milestones M5 to
  M7 and M9, `docs/README.md`, `README.md`.

- 29.12.2026. **A second review of the engine, and pictures on dark grounds, showed the points
  below.**
  - _A linked sheet that has lost shorthands is walked again_ (RUNTIME.md, "Late fix-up"). As a
    whole it need not be: only the rules that have lost something, or lack a reset by then, are
    others in the second walk. Evidence: `tests/browser/recover.spec.ts`.
  - _A new template is stored when a sheet is another one than the kept one_ (section 12). Not for a
    short text in the page: script can change it on every visit. Evidence:
    `tests/e2e/cache.spec.ts`.
  - _A kept part sets each picture of ours to `initial`_ (R71). So its rule changed with every look,
    and a picture that came later was missed (DECISIONS.md D76). Evidence: `tests/e2e/keep.spec.ts`.
  - _What was made for a dark ground keeps its colours there_ (R76). Not what the page turns around
    with a filter, and not a dark mark on a strong colour. Evidence: F07 and F61, seen red in the
    full run of `b57a8e6`.
  - _Light places above and below the window add up_ (section 10, D74). Over a long page they always
    came to enough: 1 light card made 2 dark sites light. Now the area of one window counts.
    Evidence: `tests/e2e/native.spec.ts`.
  - _Pictures are recoloured with the defaults_ (limit L26). With "oled" the white of a picture
    became a grey box on black, 1.12 to 1, and 1.65 to 1 at the end of the slider. Now it is 1.00 to
    1.02. Evidence: "the white of a picture becomes the ground of the page" in
    `tests/e2e/images.spec.ts`.
  - _Above 500 rules all rules for kept parts go_ (section 16). Then only new elements got theirs
    again. Now those go whose elements are gone.

  Fixed: RUNTIME.md sections 2, 5 to 8, 10, 12, 15 and 16, REWRITE-RULES.md (R17, R25, R62, R67 to
  R69, R71, R76, sections 10 and 13, limits L26 and L36. The rule R79 is new), ARCHITECTURE.md
  sections 3, 7 and 8, TESTING.md section 4, PITFALLS.md P133, P146 and P149 to P160, DECISIONS.md
  D74 to D76, STORE.md, milestones M5 to M7 and M9, `docs/README.md`, `README.md`.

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
- 28.12.2026. M0 to M5 and most of M7 built on feature branches, commits `fc42912` to `4799825`: the
  extension, the harness with 38 fixtures (46 pages, 847 probes), and the tests. Defects that the
  fixtures and 12 real pages showed are fixed as general rules. Details under "Plan corrections".
- 28.12.2026. Task 1 of M8: the image problems counted on 28 pages, the decision, and the test of a
  page's policy (section "Images"). All docs brought in line with the code.
- 28.12.2026. `pnpm live` (`fdbe4d0`): the extension runs in the owner's own Chrome, and every new
  build goes there.
- 28.12.2026. M8 built, `bd56090`: pictures, and the rules for style sheets that real pages asked
  for. 41 fixtures (50 pages, 927 probes), 20 real pages looked at with it. All docs brought in line
  with the code. A security review then asked for changes in two parts of it.
- 29.12.2026. M8 changed after the security review, `22503e8`, `e22b84d` and `7a4170f`: what is
  asked for, and what the page gets to see. The light or dark check at the start gets most answers
  from the mirrors now. Two faults of the first commits are fixed: a light page of a site known as
  dark stayed light (PITFALLS.md P95, found by the scoring of all fixtures), and white icons in the
  black bar of a shop were gone (found on the real page). 8 real pages looked at again. All docs
  brought in line with the code.
- 29.12.2026. The text of a page is no longer laid out again for our sheets, `3bcfcc7`. The same
  commit solves the 3 points that were open in M8 after the review: a readable sheet of another host
  counts for its host, a full list of reports no longer holds the curtain, and what the browser has
  not laid out yet is not asked for its style.
- 29.12.2026. Pale greys keep their step in contrast, `ef8e6c8`. 186 expected colours in 27 fixtures
  worked out again from the formula, 4 real pages looked at.
- 29.12.2026. A light photo gets darker where the page has dark text on it, `c886851`. F60 has 2
  more places (931 probes in all). This build went into the owner's Chrome.
- 29.12.2026. The reference engine gets the formulas of the product, `9059985`: what is compared
  with it are the rules.
- 29.12.2026. All docs brought in line with the code of `9059985`, and `README.md` written anew.
- 29.12.2026. Buttons on dark parts of a page keep the colours of the page, `4ce3293`. Only numbers
  in their range are taken from the stored colour settings, `2f865ad`. Copies of a sheet share one
  mirror, `de4917d`. What is written for a sheet is kept for the next visit, `1e54c57`. The full run
  is in "Test runs". This build went into the owner's Chrome.
- 29.12.2026. The owner allowed that working branches are pushed as the work goes on.
  `docs/README.md` written, all docs brought in line with the code of `1e54c57`.
- 29.12.2026. `feature/next` is the line of the product now, and every finished branch is merged
  into it: `style` texts that share a rule, `97c428a`. Faster work on sheets that a script edits,
  `1a8c0a3`. The cache keeps what is long, `28dc0bf`. Dark pages, `55d85a5`, `e32c013` and
  `910a5f4`. The presets, `2ac701d`. 2 faults of the kept buttons, `28a9c93`. The fixtures F54 and
  F55, `cbb49ac`, which makes 56 pages with 1030 probes. The new logo, `ee5ed6f`. All docs brought
  in line with the code of `e71430a`.
- 29.12.2026. Merged into `feature/next`: the popup in its new look, `cd20e5d`. Frames of a site
  that is off, `59dd60b`. Errors in the first look at a page, `0c86af9`. Paints in keyframes,
  `8ce05c0`. Flags keep their colours, `1820579`. A faster colour, `22882b8`. The bench, `1fa7f7b`,
  `48da85c` and `569bc1b`. The check of the package, `9946f1a`. All docs brought in line with the
  code of `54cba75`.
- 29.12.2026. The texts for the store written, `docs/STORE.md`. What they say about data was looked
  up in the code, and what the store asks for in its docs. Later the same day: the way through the
  dashboard step by step, a box to copy for each field, and what each sentence rests on.
- 29.12.2026. Merged into `feature/next`: the options page in its new look, `3344379`. Grey lines,
  `24e5c9a`. A test for an engine that fails, `477b863`. The page ratios in `pnpm sites`, `cf3268b`.
  Even random colours in the tests, `1446f37`. Pages that turn all their colours around, `5fcc6bf`
  and `beeed9d`. Long texts in the cache, `aa9cc39`. Dark Reader in the same page, `a60fa38`. 1032
  probes on 56 pages.
- 29.12.2026. Merged after that: the tests that were behind the code, `82167b0`. A page does not
  wait for a sheet whose mirror is known, `909504f`. No permission for unlimited storage, `2ee9b98`.
  The ring around what has the focus, `fe93dbe`. All docs brought in line with the code of
  `7b8009c`.
- 29.12.2026. Merged into `feature/next`: 12 bugs that a review of the engine has found, `bac8345`.
  An engine that fails, `fedf545`. Nothing is asked about parts that the browser skips, `aa80bad`.
  A faster walk of the rules that a script adds, `8f85e0b`, `6aa820f` and `7b09e46`. Lines, dots,
  labels and logos on dark grounds, `974f7f0`, with the fixture F63: 57 pages, 1063 probes. What is
  kept can be deleted on the options page, `ae6e14f`. All docs brought in line with the code of
  `c8febbb`.
- 29.12.2026. Merged after that: lines that are drawn with a shadow, `09b92f9`. 3 repairs of the
  look at the rest of a dark page, `9b79707`. An engine whose extension is gone, `31c9a17`, the end
  of the curtain, `7417817`, and an engine that comes into an open page, `8a283a1`. 1070 probes. The
  full run of `b57a8e6` (21:05 to 21:15) was red in 4 of 57 pages (F07, F42, F47 and F61/page), 2 of
  80 browser tests and 5 of 231 page tests. The unit tests were green, 1273 of 1273.
- 29.12.2026. Repairs after that run: the shine and the shade of a button are no lines, `d7e86b7`.
  Of the rules with others in them only the edited ones are walked again, and a dark page is looked
  through also beside a low header, `7ce50b0`. An imported sheet is read again with every such edit,
  `3ecef3c`. The pages F07, F42 and F61 are in work on `feature/keep-lines`. All docs brought in
  line with the code of `3ecef3c`.
- 29.12.2026. Merged into `feature/next`: 5 repairs after a second review of the engine, `7efd19a`.
  One question instead of a search for the colours behind one of ours, `5c6060b`. Pictures on dark
  grounds, `106ed99`, `39dec70` and `323d423`, with 13 new probes in F42 and F63: 1083. The picture
  of the README, `d7b7d8e`. Sheets that have lost shorthands, `2dc5c21`. On `7efd19a` the tests of
  its parts were green at 21:34: 2 in `edits`, 2 in `odd-pages`, 15 in `native`. The rest of a dark
  page is judged by the area that is light, `56a80b3`. Pictures follow the presets, `1624413`: on it
  `images.spec.ts` and `keep.spec.ts` were green, 53 of 53. A kept button that gets one more class,
  and a dark part that turns light, `28eb4db`. 3 more repairs of the review, `7dca00c`: a narrow
  dark page on a light root, new buttons in a component that is in another document, and rest
  between 2 measures of a mixed page. The full run of `7dca00c` (22:00 to 22:09) is in "Test runs":
  56 of 57 pages, 85 of 85 browser tests, 264 of 265 page tests. This build is in the owner's
  Chrome. After the run: a dark page that turns light by itself, `8ef56ce`, with one new page test,
  and 2 corrected tests, `e1837a2`. A run of these is not on record here. The comparison with Dark
  Reader and with Chrome's own dark mode on 56 test pages is in README.md. All docs brought in line
  with the code of `e1837a2`.
- 29.12.2026. Merged into `feature/next`: colours are read at the end of their fade, `59776e2`,
  because a white button on a dark header stayed dark on some loads. Looks in turns of 8 ms, with
  longer rests on a busy page, `81e90cb`. The corrected test for a page that turns light, `e8559cb`,
  which is also the build in the owner's Chrome. After that: another look at what loses a class that
  a rule names, `bed7626`, and at what is on a light part that turns dark by itself, `1361e02`. The
  full run of `bb324bf` (23:00 to 23:10) and the last bench are in "Test runs" and "Bench": 56 of 57
  pages, 85 of 85 browser tests, 285 of 286 page tests.
- 29.12.2026. The last changes of this version: the page's own pictures go back when the picture
  below them changes, `c80119b`. Colours that script moves restyle one element and not the page
  where every rule is dear, `eb019b3`. `pnpm quick`, `8f4ce49`. The owner wants it finished with
  fewer tests: what was left out is in "What is open". The version is 1.0.0, `f3b680a`. All docs
  brought in line with the code of `f3b680a`.

# M6. Performance

**Goal.** Meet every budget of PLAN.md section 9, and make repeat visits skip the CSSOM walk.

**Read first.** `docs/PLAN.md` section 9, `docs/RUNTIME.md` sections 6 and 12,
`docs/ARCHITECTURE.md` sections 6 and 8, `docs/REWRITE-RULES.md` sections 13 and 17,
`docs/DECISIONS.md` D6, D11, D18, D32, D54, D56 to D58, D62, D65 and D69, `docs/PITFALLS.md` P28,
P51 to P54, P97, P98, P100 to P105 and P115 to P118, `research/README.md` (the measurements, among
them "Mirror size and parse cost", and "Cost" under "Output safety"),
`research/spike/profile-walk.mjs`, `bench-gate.mjs`, `bench-mirror.mjs` and the other `bench-*.mjs`.

**Branches.** `feature/m6-walk-speed`, `feature/m6-speed` (layout), `feature/m6-passes` (copies of a
sheet), `feature/m6-cache`, `feature/m6-inline` (inline styles, live sheets, what is kept) and
`feature/m6-bench`, `feature/m6-quick-steps` (rules that a script adds) are part of the product
(STATUS.md, "Branches").

## State

On 29.12.2026, in the code of `74132c7`. What is left to do: STATUS.md, "What is open".

| Task                     | State                                                                                                                                                                                            | Code and tests                                                                                                                                                                                                  |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 bench suite            | built (`cbb49ac`, `1fa7f7b`, `48da85c`, `569bc1b`). It measures every budget, and most of those about time are missed: STATUS.md, "Bench"                                                        | `harness/bench.mjs`, `harness/bench/`, `tests/unit/harness/bench.test.mjs`, `tests/bench/controls.spec.mjs`, F54, F55                                                                                           |
| 2 walk speed             | built but for the memo of `sure()`. The budget is missed: 21 to 61 ms for 1000 rules                                                                                                             | `9bee8b0`. Sheets that a script edits: `1a8c0a3`, `8f85e0b`, `6aa820f`, `7b09e46`. Sheets that have lost shorthands: `2dc5c21`. One colour takes half of the time since `22882b8`. Numbers in STATUS.md, "Cost" |
| 3 time slicing           | walks go in slices of 40 ms. Not sliced, and longer than 50 ms on F54: the first step of the walk, and the writing of one large mirror. Texts with the same colours share a rule (`97c428a`)     | `src/engine/sheets.ts`, `src/engine/inline.ts`                                                                                                                                                                  |
| 4 cache                  | built, in another form than planned. Long texts in the page are kept at once, and the pages of a site share them (`aa9cc39`). A page does not wait for a sheet whose mirror is known (`909504f`) | `1e54c57`, `28dc0bf`: `src/engine/cache.ts`, `src/background/cache-db.ts`, `tests/e2e/cache.spec.ts`, `tests/browser/cache-db.spec.ts`                                                                          |
| 5 parameter change       | built. The bench `params` counts 0 walks                                                                                                                                                         | `draw()` in `src/engine/sheets.ts`, `harness/bench/counted.mjs`                                                                                                                                                 |
| 6 idle check             | built. The bench `idle` counts 0 callbacks on 8 pages                                                                                                                                            | `harness/bench/counted.mjs`                                                                                                                                                                                     |
| 7 real pages             | `pnpm sites` has the 2 page ratios (`cf3268b`). The pages were looked at by hand, there is no table before and after                                                                             | `harness/sites.mjs`, `tests/e2e/sites.spec.mjs`, STATUS.md, "Real pages" and "Cost"                                                                                                                             |
| 8 layout and first paint | layout is done, copies of a sheet cost less. The first paint is quicker from the second visit on, and open for the first one                                                                     | `3bcfcc7`, `de4917d`: `tests/e2e/layout.spec.ts`, `tests/e2e/copies.spec.ts`                                                                                                                                    |

## Tasks

1. **Bench suite** (TESTING.md section 8): walk, cached, recalc, mirror size, idle, sizes. Median
   of 5. Fixtures F54 (20 000 rules, with custom property definitions and their uses mixed the way
   a page has them) and F55 (animated inline colour). Record the numbers **before** any
   optimisation in `docs/STATUS.md`. Among them, for every bench page, the 2 page ratios: mirror
   text against source CSS, and the parse of the finished mirrors against the parse of the page's
   own CSS text. `research/spike/bench-mirror.mjs` prints both for the reference engine: 0.32 to
   2.12 and 0.46 to 1.31 on the 9 real pages (**verified**).

   The size of the mirrors is not a task of this milestone. On a page built from CSS variables
   the mirrors are about twice the page's own CSS, because every colour variable gets 3
   companions and every `var()` use carries its fallback. That is decided and accepted
   (DECISIONS.md D6). A companion or a fallback that a rule can read is never left out to make a
   mirror smaller. The budget is 2.5 times the source CSS of a page, never of one sheet.

2. **Walk speed.** Profile first (`profile-walk.mjs` shows where the reference spent its time:
   reading `selectorText`, `style.cssText` and each longhand costs more than our own logic). Then,
   one at a time, measuring each:
   - memo for value rewrites keyed by role, mode and value text;
   - skip blocks without any tracked property using one cheap test per rule;
   - avoid reading a value twice, avoid string concatenation in loops;
   - the output gate: a memo of the answers of `sure()` ("The output gate" below).

   The first three are built (`9bee8b0`, numbers in STATUS.md, "Cost"). The memo of `sure()` is
   open. Stop when the budget of 15 ms per 1000 style rules is met.

   Two notes for the line rules of REWRITE-RULES.md sections 15 and 16, which made the reference
   walk 7 to 22% slower. Both are **designed, not run**, and each is kept only if the differential
   test of M2 stays equal:

   - the surface index reads `selectorText` and `background-color` of every style rule in a pass of
     its own. Build it from the blocks that already passed the prefilter (their text mentions
     `background`). The block facts (`color`, `width`, `height`, `transform`, `rotate`,
     `mask-image`) are read only in a block that needs them already;
   - a companion whose only change is a recoloured `data:` URL has the same text for all three
     roles. Emit it once, as `--x--dmbg`: only `background-image` reads it (R14).

   Two facts about the reference numbers (**verified**, `research/README.md`, "Output safety"):

   - every other walk time in `research/README.md` and in these docs was measured in the page's
     main world. The product runs in an isolated world, where the same walk costs about 7% more.
     `pnpm bench` measures in the extension, so its numbers include that;
   - the blanked copy of R25 is cheap (57 ms for 3.5 MB of dense CSS in the reference), and the
     scan runs only for sheets that have lost shorthands (RUNTIME.md, "Late fix-up").
     `CSS.supports` is asked per entry at the point of use, not per hit of the scan (pitfall
     P52).

   **The output gate** (REWRITE-RULES.md section 17) puts the reference engine above the budget
   on the one page where its cost was measured. The numbers are **verified** only as a band: one
   github.com page (24 sheets, 17 556 rules), a busy machine, runs that disagree by up to 15
   percentage points (`research/README.md`, "Output safety", "Cost"):

   - the gate adds between a fifth and a third to a cold walk (+18.6%, +33.5% and +34.8% in 3
     runs of `research/spike/bench-gate.mjs`) and about a third to a warm one. The gate of step 2
     was in the same band. Step 1 alone cost about 10% on a quiet machine;
   - the budget. On a calmer machine the whole cold walk took 12.6 ms per 1000 rules with the
     first engine, which has no gate, and 18.6 ms with the final one. So on this page the
     reference engine is above the 15 ms of PLAN.md section 9 with the gate, and was below it
     without. M6 has to win that back. The budget does not move. That pair is nearly a half
     apart, which is more than the band above: it was measured in another way (the best whole
     walk of 25 rounds), so the 2 are not mixed, and what a quiet machine says is not known yet;
   - the parser is not the cost. It is asked 0 times on this page and on the 9 real pages
     (`asked`). The time goes into `sure()` and into the strings it reads: about 40% of the
     gate's time is spent before any check, because V8 keeps a concatenated string as a tree and
     makes it flat when its first character is read, and every declaration the engine writes is
     such a string;
   - the cost is paid once for each version of a sheet. A cached template and a parameter change
     need no new check (REWRITE-RULES.md section 13), so the cache of task 4 and the re-render of
     task 5 pay nothing for the gate.

   Work on the gate (**designed**), each step measured alone:

   - **Memo of `sure()`.** Keep the answer of `sure()` by text in a `Map`. One walk of that page
     sends 42 034 texts through `sure()`, and only 17 837 of them are distinct. It is safe,
     because `sure()` is a pure function of its text. It is not in the reference engine:
     `bench-gate.mjs` makes it in memory as its engine `memo`. On the busy machine it took about
     half of the gate's cost away in 3 of 4 runs and gave no gain in 1. The memo lives for one
     walk, or it has a bound, so a page that lives long cannot grow it without limit. Keep it
     only if `bench-gate.mjs` on a quiet machine shows the gain, in more than one run;
   - **A lead to test, not a fact.** In one run an engine that called `sure()` at start-up,
     before the walk, with one text of every kind measured +13.7%, where the reference measured
     +18.6%. The idea behind it: on a cold walk the JavaScript engine compiles `sure()` before
     its rare branches have run, and compiles it again when one of them is first reached. One
     run proves nothing (pitfall P53). Test it the same way as the memo, and drop it if the gain
     does not repeat.

   Not known: why the walk of the final engine is slower than the walk of step 2 on most cold
   runs (6 of 8 comparisons, by 11 to 23%). A profile may show it.

   How to measure it: pitfall P53. Alternate the variants inside one run, keep the best time of
   each sheet over the rounds and add those up, compare only inside one run, repeat the run, and
   write "not known" when the runs disagree. Use a quiet machine, and on the laptop never
   minutes 50 to 59 (P28).

   The rules for this work. Never skip a serialiser or the output gate for text that holds page
   text (product rule 8). A declaration that holds no page text at all is written without a
   check already (R55: a literal colour, `color-scheme`, the companions of a single literal
   colour), so nothing is left to win there. Allowed: the memo, and letting `sure()` decide more
   texts alone, because a text that `sure()` accepts costs no parse. Every change to
   `src/core/rewrite/gate.ts` or `src/engine/judge.ts` runs `pnpm test:gate`, and a new case in
   `sure()` comes with a fixed row and a mutant (TESTING.md section 2).

3. **Time slicing** tuned on F54: no frame longer than 50 ms caused by the engine. What the bench
   has found to be longer (29.12.2026, STATUS.md, "Bench"):
   - F54 has 2 long tasks. One of 155 to 220 ms, on both visits: the one mirror of 7.4 MB is put
     together and given to the browser. One of about 100 to 120 ms: the first step of the walk, in
     which the index of surfaces reads the whole sheet (`surfaceIndex()`, 90 ms in a profile);
   - 2600 new inline colours at once take 0.7 to 0.9 s in one task. That is style and not script:
     each of our rules is tried on every element with a `style` attribute (PITFALLS.md P118). Slices
     do not help there, fewer rules would.
4. **Cache** (RUNTIME.md section 12, ARCHITECTURE.md section 6): IndexedDB store in the service
   worker, `cache.get` and `cache.put` keyed by `sender.origin`, fingerprints, template render
   from cache, blocked sheets from cache without curtain, revalidation in idle slices, the last
   use of every entry (the `used` keys of `cache.put`), the 2 size limits with their eviction,
   invalidation by build and by the browser's major version (a template was judged by the parser
   of the browser that built it, REWRITE-RULES.md section 13). The record holds no verdict:
   stored verdicts are a key of `chrome.storage.local` (RUNTIME.md section 10).
   Security tests: a `cache.put` whose payload names another origin is stored under the sender's
   origin only; a record from another build or from another major version of the browser is
   ignored.
   Eviction tests: when one origin goes over its limit, its entries with the oldest `at` go and
   the newest stay, and an entry that alone is over the limit is not stored; when the whole store
   goes over its limit, whole origins go, the one with the oldest record `at` first. The store
   takes its 2 limits as parameters, so the tests run with small ones.

   **Built in another form** (`1e54c57`, RUNTIME.md section 12). What differs from the plan above,
   and why, is in STATUS.md, "Plan corrections", and in DECISIONS.md D57: one answer with packed
   templates in place of two steps, a hash of the whole sheet in place of a second walk, and smaller
   limits (2 MB for one origin, 64 MB in all), because a template is about 10 times smaller when it
   is packed. Since `28dc0bf` the length of a template says if it is kept, and no longer the number
   of rules (DECISIONS.md D62). The levels of names (REWRITE-RULES.md section 5) make sure that a
   kept template lacks no reset that another page needs. The security and eviction tests are in
   `tests/browser/cache-db.spec.ts` and `tests/unit/background/messages.test.ts`.

   What a cached visit costs. It skips the CSSOM walk and pays unpacking, which is off the main
   thread, and render + adopt. Adopt alone, the parse of the finished mirrors, takes 0.46 to 1.31
   times the parse of the page's own CSS text on the 9 real pages (**verified**), so on a page built
   from variables a repeat visit costs about one more parse of the page's CSS. The budget for
   render + adopt is at most 2 times the parse of the page's own CSS text, both timed in the same
   run (TESTING.md section 8). It is met on F03 and F05/v3 and missed on F04, F05/v4 and F54 (3.4,
   2.6 and 3.1 times). If that cannot be met on a real page, stop: it is a plan correction for the
   owner, because it changes a budget. Do not weaken the check.

5. **Parameter change** re-renders templates without a walk (assert with the probe counter).
6. **Idle check**: on a loaded fixture, 5 seconds without input: 0 engine callbacks.
7. **Real pages.** Run `pnpm sites` (it exists since M3) on the owner's list before and after,
   record walk time and cached time per page. Its report gains the 2 page ratios of TESTING.md
   section 8 here. (Built: the column "mirrors: text/time".)
8. **Layout and first paint.** Not in the first plan. With okdark notion.com needed 1471 ms of
   layout and 567 without it, and its first paint came after 1388 ms and 696 without it (29.12.2026,
   medians of 3, a busy laptop, STATUS.md, "Cost").
   - **Layout: done** (`3bcfcc7`). A trace showed the cause. Our sheets with cascade layers came and
     went, and each time Chrome laid out the whole text again (PITFALLS.md P97 and P98, DECISIONS.md
     D54). `tests/e2e/layout.spec.ts` allows 2 layouts of the whole text on a page with layers and a
     font of its own. On notion.com 2 are left, both from sheets with layers that the page adds
     late. The times above were not measured again yet.
   - **Full style passes: fewer** (`de4917d`). The start page of GitHub loads one sheet with layers
     4 times, and there every change of a sheet list has all styles and all text worked out again
     (PITFALLS.md P102). Copies share one mirror now (DECISIONS.md D56). 14 passes are left of 15 to
     17, the page alone has 6 to 7. The time for styles is still 5 to 8 times that of the page
     alone.
   - **First paint: open for the first visit.** It waits for the first walk, 39 sheets on
     notion.com. The cache of task 4 takes that away from the second visit on: on the start page of
     GitHub 428 to 468 ms in place of 800 to 872 (STATUS.md, "Cost"). For the first visit there are
     only tasks 2 and 3.

## Acceptance

- `pnpm bench` passes all budgets:
  first walk at most 15 ms per 1000 style rules; cached, which is render + adopt of a page's
  templates, at most 2 times the parse of the page's own CSS text in the same run; recalc at most
  1.5 times; mirror text of a page at most 2.5 times its source CSS; engine 30 KB; hook 2 KB;
  idle 0. The 2 page ratios are checked on F03, F04, F05 and F54.
- The memo of `sure()`: `research/spike/bench-gate.mjs` was run on a quiet machine, more than
  once, and `docs/STATUS.md` holds its numbers. The memo is in the product if they show the gain,
  and it is left out with that reason written down if they do not. Either way the first walk
  budget is met on the bench pages, and `pnpm test:gate` passes.
- F49 (cross-origin CSS) on a second visit: no curtain frame at all. (Built: "a hidden sheet has its
  mirror before its text comes" in `tests/e2e/cache.spec.ts`. No test looks at the frames of F49
  itself.)
- F54 first visit: curtain shown, no engine frame above 50 ms. Second visit: no CSSOM walk (probe
  counter), and render + adopt inside the cached budget above. (The bench counts 1 walk there. It is
  begun while the answer of the cache is on its way and dropped when it has come, as RUNTIME.md
  section 12 wants it: 80 ms of 606. So the counter cannot be 0 for a sheet as large as this one.
  Whether the check or the start of the walk has to change is open.)
- All earlier fixtures still pass.

## Report to the owner

Before and after table for the bench and for his real pages.

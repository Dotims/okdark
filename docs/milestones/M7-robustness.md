# M7. Robustness

**Goal.** The extension behaves well where smart mode is not the right answer: sites that are
already dark, sites it cannot process well, and the weak spots of the colour model.

**Read first.** `docs/RUNTIME.md` sections 4 and 10, `docs/COLOR.md` sections 8 and 10,
`docs/REWRITE-RULES.md` sections 14 and 16, `docs/PITFALLS.md` P12, P31, P95, P107, P114 and P123,
`docs/DECISIONS.md` D27, D51, D59, D60, D66 to D68, D71, D74 and D75.

**Branches.** What is built came with the branches of the product line (STATUS.md, "Branches").
Pictures on grounds that were dark already are in work on `feature/keep-lines`.

## State

On 29.12.2026, in the code of `b57a8e6`. What is left to do: STATUS.md, "What is open".

| Task                       | State                                                                                                                                                                                                                                                                                                                                    | Code and tests                                                                                                               |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| 1 native dark detection    | built, with F13 and F53 (`55d85a5`, `e32c013`). A page that turns all its colours around is found too (`5fcc6bf`, `beeed9d`), with Dark Reader in the same page nothing is remembered (`a60fa38`), and what lies outside of the window or comes later counts too (`bac8345`, DECISIONS.md D74)                                           | `src/engine/native.ts`, `src/background/verdicts.ts`, `tests/e2e/native.spec.ts`, F11                                        |
| 2 audit in the product     | built, as a second piece of code beside the one of the harness. A test compares the two                                                                                                                                                                                                                                                  | `src/engine/audit.ts`, "the check of a page counts what can be read" in `tests/e2e/whole.spec.ts`, `tests/e2e/audit.spec.ts` |
| 3 pair rule                | measured and not built: it changes no real page (DECISIONS.md D67)                                                                                                                                                                                                                                                                       | STATUS.md, "Lines before and after"                                                                                          |
| 4 border tuning            | built with another formula (`24e5c9a`, DECISIONS.md D66). F07 needs no waiver any more. A line that is drawn with a shadow gets the same role (`09b92f9`, R28). The candidate of item 6 was measured and is not built (D67)                                                                                                              | `whiteLine()` in `src/core/color/roles.ts`, `tests/unit/color/invariants.test.ts`, STATUS.md, "Lines before and after"       |
| 5 failure containment      | built. An error in the first look at a page costs only what it would have found, the third one ends the engine, and the popup says so (`0c86af9`). A curtain that stays when its time is over ends the engine too, and its start has a guard (`fedf545`). An engine whose extension is gone keeps the page dark and is quiet (`31c9a17`) | `src/engine/guard.ts`, `tests/e2e/odd-pages.spec.ts`, `tests/e2e/failing.spec.ts`                                            |
| 6 diagnostics              | built                                                                                                                                                                                                                                                                                                                                    | `src/ui/report.ts`                                                                                                           |
| 7 presets on the fixtures  | built (`2ac701d`): all of them pass. "soft" got other formulas for it (DECISIONS.md D61)                                                                                                                                                                                                                                                 | COLOR.md section 8, `node harness/score.mjs --as=soft`, `tests/unit/color/invariants.test.ts`                                |
| 8 limits of drawn controls | waits for the reports of the owner                                                                                                                                                                                                                                                                                                       |                                                                                                                              |

One thing was added that this plan did not have: what stands on a part that was dark already keeps
the colours of the page. Buttons do since `4ce3293` (RUNTIME.md section 16, DECISIONS.md D55),
lines, frames, dots, labels and logos since `974f7f0` (D75, fixture F63). Pictures there are in work
on `feature/keep-lines`.

## Tasks

1. **Native dark detection** (RUNTIME.md section 10): measure, verdict, native state, stored
   verdict, re-check on every visit, re-measure on theme toggles and on a change of
   `prefers-color-scheme`. Popup controls "already dark, leave it" and "darken anyway".
   Fixtures F11, F13, F53.
   - The measure runs with transitions switched off (steps 0 and 6, pitfall P31). Test it on a
     light page with `transition: background-color` on `body`: the verdict must be `light`.
   - The verdict is stored through the worker: `verdict.put` from the top frame, written under
     the key `verdicts` of `chrome.storage.local` (`src/background/verdicts.ts`, at most 500
     hosts). The gate has read that key since M3. Not in the cache record, not in `settings`.
   - On a known dark site the curtain is still adopted until the gate opens. There is no walk.
   - From this milestone on the `later` overlay of F11 enforces `identity`.
2. **Audit in the product.** A button "Check this page" in the popup runs the contrast audit on
   the visible part of the active tab and shows two numbers: text samples below 3, and samples
   worse than before. On demand only, never automatic. The same code path feeds the harness.
3. **Pair rule** (COLOR.md section 8). Implement it in `mirrorBlock`. Measure on F10 and on the
   owner's real pages with and without it: `below3`, `below45`, `worse`. Keep it only if it
   improves the numbers and no fixture gets worse.
4. **Border role tuning** (COLOR.md section 10, items 1, 4 and 5) with the tuning tool on F12
   (dark sections), F02, F03 (forms, tables) and F07 (controls drawn with CSS). Only the grey part
   of the role is open: `B0` and `B1`. Aims: the grey triangle of F07 reaches a contrast of 3, so
   that its waiver can go; grid and table lines do not start to glare; the knob of a switch that
   is off (limit L13) is looked at in the picture. It went from 1.27 to 1.48 with the lines for pale
   greys (DECISIONS.md D52). Write the vectors again if parameters change (COLOR.md, section 9).
   Also measure the candidate of item 6 of that list (R48 falls back to the page background when
   its lookup finds nothing) on F11, F12 and the owner's sites. Adopt it only if the numbers
   improve and no fixture gets worse. It would be a new general rule with its own check.

   **Built in another form.** `B0` and `B1` alone cannot do it: STATUS.md, "Plan corrections". The
   knob of a switch that is off is a background on a background, so no number of this role reaches
   it. In the picture of F07 it is a dark knob on a grey track, 1.48, and easy to see.

5. **Failure containment.** No exception may escape into the page. One top-level guard per entry
   point with a counter in the status. If the engine fails 3 times in one document it detaches
   everything and reports "failed" (the page returns to its own colours, which is readable).
6. **Diagnostics.** "Copy report" in the popup: extension version, Chrome version, hostname,
   status counters, mode, verdict. No page content, no full URL.
7. **Presets** `oled`, `soft`, `contrast` checked on the palette and form fixtures.
8. **Open limits of drawn controls.** Sort the owner's reports about icons, ticks and arrows by
   limit: L12 (surface out of reach of the lookup), L13 (a light knob on a light track), L14 (a
   picture that R45 takes for an icon, what its inner contrast rule does not see, icons in SVG
   files). A limit is closed only by a general rule with a fixture that fails without it, never by a
   rule for one site.

## Acceptance

- F11 and F13 (OS dark): `identity` within threshold on the first visit and on the second, and the
  second visit does no walk (probe counter).
- F13 with OS light: darkened by smart mode. F53: toggling the page theme switches state within
  one second, in both directions, without a light frame when going to dark.
- F25, a light page with colour transitions: the verdict is `light`. (Built: "a light page whose
  colours change slowly is light, and turns dark in one step" in `tests/e2e/native.spec.ts`.)
- A fixture that makes the engine throw (a deliberately broken hook event storm) ends detached with
  0 uncaught errors in the page console. (Built: "an engine that fails 3 times gives the page its
  own colours back, and stays away" in `tests/e2e/failing.spec.ts`, where the engine is broken and
  the page sends a storm of events. "a storm of events that look like ours breaks nothing" in
  `tests/e2e/odd-pages.spec.ts` is the storm alone.)
- Pair rule and border tuning each have a before and after table in `docs/STATUS.md`. (There:
  "Lines before and after".)

## Report to the owner

Which of his "wrong" sites are fixed by which task, with pictures.

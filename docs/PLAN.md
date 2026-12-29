# okdark: build plan

Working name: **okdark** (rename is cheap until the store listing exists, see M9).

This file is the entry point. It says what we build, why it should beat Dark Reader, in what order,
and how "done" is checked. Details live in the files listed under "Document map".

Everything marked **verified** was run on 27/28.12.2026 on Chrome 156 and Chrome for Testing 161.
The code that proved it is in `research/spike/`. Everything marked **designed** has not been run.
Do not present a designed part as working until its test passes.

## 1. Product in one paragraph

A Chrome extension (Manifest V3) that turns light websites dark. It is small, it never writes to the
page DOM, it leaves already dark pages alone, and it gets form controls, CSS variables, shadow DOM and
unusual colour palettes right without a per-site fix database. The owner uses it daily in place of
Dark Reader. Later it goes public as an open source project.

## 2. The problems we are solving

The owner's complaints about Dark Reader 4.9.138 (he has it disabled on 145 sites):

1. Form controls (inputs, checkboxes, selects) often look wrong.
2. Sites with unusual colour schemes come out wrong, sometimes completely.
3. It is heavy: 377 KB of script in every frame, plus an 865 KB file of hand written per-site fixes.
4. It writes attributes and style nodes into the page, which breaks or annoys on his own React projects.

Known Dark Reader pain from its issue tracker (1430 open issues): white flash and delay on page load,
sites with their own dark theme get darkened twice, "Access Denied" on some sites after its fetches.

## 3. Principles (they decide every trade-off)

- **P1. Readable first.** Text must never end up light on light or dark on dark. A page we cannot
  fully process is reported as degraded (badge and popup), and the user can switch that site to
  invert mode, which is consistent (RUNTIME.md, section 11).
- **P2. Dark stays as it is.** Colours that are already dark backgrounds or already light text come out
  bit-identical. A natively dark page must look the same with the extension on.
- **P3. No DOM writes.** No added nodes, no added attributes, no edits of the page's style sheets.
  All output lives in constructed style sheets that we adopt. Page text gets into those sheets
  serialised and checked, never pasted, so it cannot become rules of ours. What is safe is not
  decided by a reading of CSS of our own: the browser's parser is asked (REWRITE-RULES.md
  section 17).
- **P4. No per-site fix list.** A wrong page is a bug in a general rule or a missing general rule.
  (A user may still set a mode per site.)
- **P5. Pay only for what changes.** No timers or frame loops on an idle page. Sites that are switched
  off run zero script.
- **P6. Measured, not assumed.** Every milestone ends with numbers from the harness in TESTING.md.

## 4. How it works (short version)

For every style sheet the page uses we build a **mirror sheet**: the same selectors, in the same
at-rule context, holding only colour declarations, with each colour transformed for its **role**
(background, text, border). Mirrors are constructed style sheets appended to
`document.adoptedStyleSheets` (and to every shadow root), so they come after the page's own rules and
win the cascade exactly where the original declaration won.

- Literal colours are transformed in JavaScript (OKLCH maths) and written as sRGB colours, each
  beside the one of the page: `light-dark(#fff,#121212)`. So a part of the page can be given its own
  colours back.
- Colours that depend on variables are transformed by the browser itself through CSS relative colour
  syntax, so we never have to track variable values.
- For each custom property that holds a colour we define **companion** properties next to it
  (`--x--dmbg`, `--x--dmfg`, `--x--dmbd`), so most variable uses resolve to a ready literal.
- `:root{color-scheme:dark}` makes native controls, scrollbars and system colours dark.
- Controls that a page draws itself are made of borders and small images: a tick is two borders and
  a turn, an arrow is a triangle of borders, a select arrow is an SVG inside a `data:` URL. A border
  colour is therefore judged together with the surface it is drawn on, and such icons are recoloured
  as ink (**verified** on a page of 23 drawn marks: 21 come out right).

Full description: ARCHITECTURE.md. Exact rules: REWRITE-RULES.md. Colour maths: COLOR.md.

## 5. Why this should beat Dark Reader

| Topic                                         | Dark Reader 4.9.138                                                                                       | okdark at `7dca00c`                                   |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Script per frame                              | 377 KB + 865 KB fix file                                                                                  | 125 KB (planned: 30), no fix file                     |
| Disabled site                                 | script still injected                                                                                     | script not registered for that site                   |
| Page DOM                                      | adds `<style>` nodes and `data-darkreader-*` attributes: the markup of 54 of 56 test pages is another one | nothing added, 0 of 56                                |
| Pages that stay light (over 5% of the pixels) | 10 of 56                                                                                                  | 0 of 56                                               |
| Text that falls below a contrast of 3:1       | 204 texts on 18 of 56 pages                                                                               | none                                                  |
| A light frame while a page loads              | on 40 of 55 pages, more than one on 10                                                                    | on 2 of 55, more than one on both                     |
| Variables                                     | tracks values in JS                                                                                       | browser computes, companions for speed (verified)     |
| Already dark colours                          | re-mapped in HSL                                                                                          | untouched (verified, exact)                           |
| Colour model                                  | HSL                                                                                                       | OKLCH, hue kept, contrast kept by construction        |
| Strict CSP pages                              | needs workarounds                                                                                         | adopted sheets are not subject to page CSP (verified) |

The numbers of pages are from 29.12.2026, from our own test set. That set leans towards okdark.
Under which conditions they hold, what Chrome's own dark mode does on the same pages, and what Dark
Reader has that okdark does not: [README.md](../README.md), "Next to Dark Reader and Chrome's own
dark mode". How to repeat it: TESTING.md, section 6.

Where okdark is behind its own plan: the engine is 4 times as large as planned (STATUS.md, open
question 1), and it runs in a browser that somebody uses every day only since 28.12.2026. What a fix
file answers for one site we answer with a test page and a general rule (P4), and only after
somebody has seen it.

## 6. Document map

| File                     | What it holds                                                                    |
| ------------------------ | -------------------------------------------------------------------------------- |
| `docs/README.md`         | what, where and how on one page: every file of `src/`, recipes, a short glossary |
| `docs/PLAN.md`           | this file                                                                        |
| `docs/STATUS.md`         | where the work stands right now. Read first, update last                         |
| `docs/ARCHITECTURE.md`   | parts of the extension, data flow, manifest, settings, directory layout          |
| `docs/COLOR.md`          | colour maths, role formulas in JS and CSS form, invariants, test vectors         |
| `docs/REWRITE-RULES.md`  | how every kind of declaration and at-rule is mirrored                            |
| `docs/RUNTIME.md`        | page lifecycle: start, gate, sheets, shadow roots, hooks, modes, cache           |
| `docs/TESTING.md`        | harness, fixtures, metrics, thresholds, commands, machine rules                  |
| `docs/PITFALLS.md`       | traps found in the spike and later, each with symptom, cause, rule               |
| `docs/DECISIONS.md`      | decisions with the evidence and the rejected alternatives                        |
| `docs/milestones/M0..M9` | the steps, each with tasks and acceptance checks                                 |
| `research/`              | the spike: reference engine, experiments, measurements, screenshots              |

## 7. Milestones

Do them in order. One milestone is one or more feature branches. A milestone is done only when every
acceptance check in its file passes and STATUS.md says so.

| #   | Name                | Outcome                                                                                     | File                               |
| --- | ------------------- | ------------------------------------------------------------------------------------------- | ---------------------------------- |
| M0  | Foundation          | repo tooling, fixture server, harness that scores a build, baseline numbers                 | `milestones/M0-foundation.md`      |
| M1  | Colour core         | parsing, OKLCH, role transforms, CSS forms, all vectors pass                                | `milestones/M1-color-core.md`      |
| M2  | Rewriter and walker | CSSOM to mirror template, 118 mechanism checks pass                                         | `milestones/M2-rewriter-walker.md` |
| M3  | Runtime v1          | extension darkens ordinary pages with no flash, toggle per site, first dogfood build        | `milestones/M3-runtime.md`         |
| M4  | Full coverage       | shadow DOM, adopted sheets, CSS-in-JS, iframes, cross-origin CSS, inline styles, attributes | `milestones/M4-coverage.md`        |
| M5  | Product shell       | settings, popup, options, site lists, invert mode, Dark Reader import, hotkeys              | `milestones/M5-product-shell.md`   |
| M6  | Performance         | cache, memoisation, budgets met on the bench pages                                          | `milestones/M6-performance.md`     |
| M7  | Robustness          | native dark detection, audit, diagnostics                                                   | `milestones/M7-robustness.md`      |
| M8  | Images              | dark logos, light background images, text over images                                       | `milestones/M8-images.md`          |
| M9  | Release             | store package, README with numbers, public repo                                             | `milestones/M9-release.md`         |

Dogfood points: after M3 (simple sites), after M4 (most sites), after M5 (replaces Dark Reader).

Later, not planned in detail: Firefox port, forcing a site's own dark theme when the OS is light,
tinted themes, sync of settings between machines. Notes are in DECISIONS.md, section "Later".

## 8. Definition of done for any task

1. `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test` pass.
2. `pnpm build` produces `.output/chrome-mv3` without warnings about missing files.
3. The fixture suite passes with the thresholds of TESTING.md (`pnpm e2e`).
4. Budgets of section 9 hold (`pnpm bench` once M6 exists; size check from M3).
5. Docs that the change makes stale are updated in the same branch (at least STATUS.md).
6. The diff contains nothing outside the task.

## 9. Budgets

Numbers come from the spike (see `research/README.md`). They are limits, not hopes.

| Budget                                            | Limit                                                   | Spike reference                                                                                      |
| ------------------------------------------------- | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Engine content script, minified                   | 30 KB                                                   | Dark Reader: 377 KB                                                                                  |
| MAIN world hook script, minified                  | 2 KB                                                    | spike: about 0.6 KB                                                                                  |
| Script run on a site that is switched off         | 0                                                       | script not registered                                                                                |
| First walk of a sheet (no cache)                  | 15 ms per 1000 style rules                              | unoptimised reference: 15 to 60 ms. One page, cold: 12.6 ms without the output gate, 18.6 ms with it |
| Cached page (render + adopt of its templates)     | 2 times the parse of the page's own CSS text, same run  | adopt alone: 0.46 to 1.31 times on the 9 real pages. The render is not measured yet                  |
| Full style recalc with mirrors, vs the page alone | 1.5x                                                    | measured 1.0x with literal mirrors, 1.34x with a relative colour at every use                        |
| Mirror text of a page                             | 2.5 times its source CSS, summed over the page's sheets | 0.32 to 2.12 times on the 9 real pages                                                               |
| Work on an idle page                              | none                                                    | no timers, no frame loop                                                                             |
| DOM nodes or attributes added                     | 0                                                       | verified                                                                                             |

The limits for the cached page and for the mirror text were corrected on 28.12.2026 (STATUS.md,
"Plan corrections"). The first ones, 3 ms per 1000 source rules and 50% of the source CSS, were
numbers of the first prototype, which wrote no companions and no fallbacks (PITFALLS.md P54). Both
are ratios of one page, never of one sheet: a sheet of custom property definitions alone grows
about 6 times. How each is measured: TESTING.md section 8. On a page built from CSS variables our
sheets are about twice the size of the page's own CSS. That is accepted, and why is in
DECISIONS.md D6.

## 10. Glossary

The words that everybody needs first (mirror, role, companion, level, kept part, curtain, print,
look, walk) are in [README.md](README.md) in plain words. Here are the exact ones.

- **Mirror sheet**: constructed style sheet holding the transformed colour declarations of one page
  sheet.
- **Role**: what a colour is used for. `bg` background, `fg` text and other ink, `bd` border.
- **Line colour**: a border, outline or column rule colour, the background of a thin shape, or a
  thin shadow without blur. Its role is decided by the **surface** it is drawn on, which is read
  from the style sheet (REWRITE-RULES.md, section 16).
- **Companion**: custom property we define next to a page custom property, holding its transformed
  value for one role, for example `--brand--dmfg`.
- **Relative colour syntax (RCS)**: CSS such as `oklch(from var(--x) calc(l * .5) c h)`. The browser
  does the maths at computed-value time.
- **Pending shorthand**: a shorthand such as `background: var(--x)`. CSSOM reports its longhands as
  empty strings until the variable is substituted.
- **Lost shorthand**: a pending shorthand whose text CSSOM cannot return at all because a longhand
  follows it in the same block. Its text comes from the sheet's source.
- **IACVT**: "invalid at computed-value time". What a declaration becomes when a `var()` turns out to
  hold something that does not fit. It then behaves like `unset`.
- **Gate**: the one asynchronous read of settings, stored verdicts and the state of Chrome's own dark
  mode at document start. Nothing is decided before it resolves. The cache is asked right after it,
  and only a sheet whose rules the page may not read waits for that answer.
- **Closed text**: page text that a CSS parser, meeting it between two tokens, reads to its end
  and is left where it began: nothing open, nothing closed, no `;` at the top level. Only closed
  text is written into a mirror (REWRITE-RULES.md, section 17).
- **Output gate**: the check that every block and every declaration passes at the moment it is
  written. It is not the gate above. Its parts: `sure()`, `judge()` and the writers `fits`, `wrap`
  and `whole`.
- **`sure()`**: one pass over a text that answers "closed" only when every way of reading the text
  agrees. Everything else it leaves undecided.
- **`judge()`**: the question to the browser's own parser about a text that `sure()` left
  undecided. The text is written between 2 marks into a scratch sheet that is adopted nowhere,
  and the result is read back.
- **Mark**: one of the 2 `var()` tokens that the judge writes before and after a text. They carry
  a random name that is made once per engine start, so a page cannot write a mark itself.
- **Curtain**: the few rules that are active before the gate resolves and while a sheet is pending,
  so that nothing flashes white. Once removed it may return only until first contentful paint, and
  later only when a page that was left alone gets our colours (RUNTIME.md, section 3).
- **Template**: a mirror sheet stored without the colour parameters applied, so that a parameter
  change is a re-render and not a new walk.
- **Coverage**: whether every sheet of a document was mirrored. A document with a sheet we could not
  read, or with rules we had to leave unmirrored, is "degraded" (RUNTIME.md, section 8).

## 11. Working agreements for whoever builds this

- Read `CLAUDE.md` in the repo root first. It has the git rules and the machine rules.
- Before a milestone: read its file, then the docs it lists under "Read first". Not the whole tree.
- The reference engine `research/spike/ref-engine.js` is a working answer key for M1 and M2. Port
  its behaviour, do not copy its style: it is one untyped file written for a spike. One part is
  ported condition by condition: the output gate (`sure`, `judge`, `fits`, `wrap`, `whole`). Each
  of its conditions closes a hole that a test found (M2 tasks 1, 11 and 18).
- When a rule in the docs and the reference engine disagree, the passing checks in
  `research/spike/mechanisms.mjs` decide. Then fix the doc.
- When something here turns out to be wrong, say so in STATUS.md under "Plan corrections" with the
  evidence, fix the doc in the same branch, and carry on. Do not silently work around the plan.
- Never tune a threshold to make a failing check pass. Fix the cause or report it.
- Never add a per-site rule (principle P4).

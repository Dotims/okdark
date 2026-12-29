# M2. Rewriter and walker

**Goal.** Turn a real `CSSStyleSheet` into a mirror template, and render it. All 118 mechanism
checks pass and the result equals the reference engine on the three pages of the spike.

**Read first.** `docs/REWRITE-RULES.md` (all of it: section 17, output safety, binds every task
here), `docs/PITFALLS.md` P1 to P14, P29, P30, P35, P36, P38 to P42 and P44 to P52,
`docs/DECISIONS.md` D30 and D32, `research/spike/ref-engine.js` (whole file: it is the answer
key), `research/spike/mechanisms.html` and `mechanisms.mjs`, `research/spike/controls.html` and
`controls.mjs`, `research/spike/fuzz-gate.mjs`, `fuzz-gate-mutants.mjs` and `fuzz-hostile.mjs`.

**Branches.** `feature/m2-value-rewriter`, then `feature/m2-walker`.

**State.** Built. What the tasks below call designed is built as well and has its tests (TESTING.md,
section 2, "Output safety tests").

## Tasks

1. `src/core/rewrite/tokens.ts`: `matchParen`, `splitTop(value, ',' | ' ')`, `isColorToken`,
   `isImageToken`, `isVarToken`, `topComma(text)` and `varName(token)`. Unit tests with strings,
   escapes, nested parentheses, `url()` with and without quotes. A backslash and the character
   after it are one unit, inside and outside strings (R53). The name of a `var()` ends at the
   first top-level comma and must be a whole custom property name, else there is no name (R55).
   The same file holds the helpers of REWRITE-RULES.md section 17 that only prepare text:
   `cssString` (R51), `tidy`, `stripComments` and `declList` (R53, R55), `urlArgument(token)`
   (R54). Unit tests: every control character from U+0000 to U+001F and U+007F, both quotes, an
   escaped space at the end, a `var()` whose first comma sits inside a string, a declaration list
   with a `;` inside a string, inside a bracket and inside a comment, and a URL with escapes in
   all three forms (double quoted, single quoted, bare). None of these helpers decides what is
   safe: what they return is checked when it is written.
   `src/core/rewrite/gate.ts` (R52, R55, **designed**): `sure(text)` and `makeGate(judge)`, which
   returns `{ closed, fits, wrap, whole }` and the counters `unclosed` and `asked`. It is pure and
   has no DOM: the judge is a parameter `(text, strict) => boolean`. Port `sure`, `fits`, `wrap`
   and `whole` from the reference engine condition by condition. `asked` counts the questions
   that reach the parser, as in the reference. Unit tests in Node: a table for `sure()` with every
   fixed row of `research/spike/fuzz-gate.mjs` (its `REGRESSION` list) and with texts that must
   be accepted: Tailwind selectors with escapes such as `.sm\:w-1\/2:hover` and `.\32xl\:grid`,
   `[data-x="a\"b"]`, `url(data:image/png;base64,AAAA)`, `(width <= 48rem)`. The writers are
   tested with `() => false` as the judge: what `sure()` cannot decide is refused and counted.
   `fits` is tested with and without a head, for texts that begin with `-`, `\`, `/` or `@` and
   for texts that hold an `@`. `whole` is tested with our own `!important` at the end.
2. `src/core/rewrite/value.ts`: `rewriteValue(text, { role, mode, absolutize, image })` returning
   template text with slots (REWRITE-RULES.md section 13) and a `changed` flag. Implements R6 to
   R16, and hands every `url()` token to task 3 before it makes the URL absolute. The URL is made
   absolute through `urlArgument` and written back with `cssString` (R54), never by a pattern
   replace. Unit tests: one table row per rule id, written as input, role, mode, expected text
   after rendering with the default parameters.
3. `src/core/rewrite/svg-data.ts`: R45 as a pure function from a `url(...)` token to template
   text with `U` slots (role `b` for a flipped pale paint, `f` otherwise), or `null` when the
   token is left alone. Unit tests: plain, percent-encoded and base64 bodies, quoted and unquoted,
   a stray `%`, named colours and `none`, `currentColor`, a root tag with and without `fill` (no
   paint at all, `fill='none'`), more than 3 colours, a `viewBox` of exactly 3 to 1 (still an
   icon) and of more than 3 to 1 in each direction (left alone), no `viewBox`, a token of 16 385
   characters. Inner contrast and masks: a mask (the paints inside stay, the root gets no `fill`),
   a dark badge with a white glyph, a translucent dark paint (no flip), a white plate with a glyph
   that names no paint, and a `<g fill>` and a `<style>` element that each switch the detection
   of default black off. From checks T36 to T36l. The rendered URL must decode to well-formed SVG.
4. `makeRender()` in `src/core/template/slots.ts`: slots to final text, with a memo per slot. Unit
   tests: all slot kinds, parameter change gives different text without a new rewrite.
5. `src/core/rewrite/companions.ts`: R17 to R19. Unit tests from checks T2, T4, T5, T22, T25, T36c.
6. `src/core/rewrite/lines.ts`: R47 to R49 as pure functions over strings: `cutLastCompound`,
   `surfaceOf(selectorText, index, own)`, `blockFacts(declarations)` (own background, own `color`,
   sizes, rotation, mask) and `lineRole(value, facts, isShape)`. It uses `stays` from the colour
   core. Unit tests: one row per step of R47 (from checks T38 to T44b), a selector table for R48
   (the selector itself for an edge colour and not for a thin shape, pseudo-elements, every
   combinator, brackets, `:not()`, trailing pseudo-classes, a selector list whose members
   disagree), the sizes of R49.
7. `src/core/rewrite/shorthands.ts`: pure function from `{ prop, value, important }` plus the set
   of pending longhands to declarations: R20 to R24, with the line decision of task 6 for border
   colours. An image layer of R22 goes through task 3, like any other `url()` token. Unit tests
   from T3, T3b, T4, T5, T23, T23b, T26, T36g, T44, T44b.
8. `src/core/rewrite/declarations.ts`: `mirrorBlock(declarations, context, lostEntries?)` over an
   abstract list of `{ prop, value, important }`, so it runs in Node. `context` carries the gate
   of task 1, a `supports(prop, value)` function, and the selector text and the surface index,
   both optional (inline styles and keyframes have neither). Covers sections 2, 7 and 8, R30, the
   `--dm-clip` toggle, R46 and the calls into task 6. What one page declaration adds goes through
   `gate.whole` before it is kept: it is written whole or not at all, and a refusal is counted in
   `unclosed` (R55). The declarations that come out of pending shorthands are checked one by one.
   The check runs on the declaration as it will be written, so on the text rendered with the
   current parameters (REWRITE-RULES.md section 13). Text built only from numbers and our own
   words skips the check: a literal colour declaration, `color-scheme`, the 3 companions of a
   single literal colour. There is no list of "raw" properties (pitfall P44). Custom property
   names are written escaped (R50 kind 4, R55). `CSS.escape` is a DOM API and `src/core` has no
   DOM, so core carries its own `escapeIdent`, about 10 lines after the CSSOM "serialize an
   identifier" algorithm. It is unit tested in Node and compared with `CSS.escape` in the browser
   layer.
9. `src/engine/source-index.ts`: R25 (needs a real `CSSStyleSheet` for canonical selectors, so it
   is tested in the browser layer). The pattern runs on a blanked copy of the source (R50, kind
   5), and a value that is cut out is kept only if `gate.closed(value, true)` holds (checks T49
   and T49b). An entry is used only if `CSS.supports(prop, value)` is true. That question is
   asked at the point of use, through the `supports` function of task 8, and the answer is kept
   on the entry (check T52, pitfall P52). In Node tests `supports` is a stub.
10. `src/engine/surface-index.ts`: the index of R48 from a real `CSSStyleSheet`: which at-rules
    are entered, which `@media` texts count, last rule wins. Tested in the browser layer (check
    T41c and a table of at-rules).
11. `src/engine/walker.ts`: rule list to template: R1 to R5, R29 to R40. R29 uses the print test
    per query (checks T19 to T19d, pitfall P35). An `@scope` without a prelude is skipped and
    counted in `unscoped` (R33, limit L2, checks T45 and T45b). It builds the surface index once
    per sheet before the walk (an imported sheet gets its own) and reads block facts lazily. A
    `try/catch` per rule with an error counter (pitfall P26). Returns `{ text, stats }`, with the
    stats of REWRITE-RULES.md section 13, `unclosed` and `asked` among them.
    The walker gets the gate as a parameter and writes every block through `gate.wrap` (R55):
    style rules, `@media`, `@supports`, `@container`, `@layer`, `@scope`, `@keyframes` and each
    keyframe, the wrappers of an `@import`, the media wrapper of a whole sheet. A keyframe's own
    declarations come from `declList(kf.style.cssText)` and each one passes `gate.whole` (R37,
    check T55). The names of `@keyframes` and `@property` are written with `escapeIdent` (checks
    T53 and T55), the companions of an `@property` pass `gate.whole`, and an `@namespace` is
    copied only if `gate.closed` holds for the text after its keyword. No prelude is written
    because of where it came from.
    `src/engine/judge.ts` (R52, **designed**): `makeJudge()` makes the random name with
    `crypto.getRandomValues` and one scratch `CSSStyleSheet` that is adopted nowhere, once per
    engine start, and returns the judge. Port it test by test from the reference: every part of
    it has a mutant in task 18. It runs only in the isolated world (ARCHITECTURE.md section 8).
12. `src/engine/attributes.ts`: the base sheet text (REWRITE-RULES.md section 10), the inline rules
    (R41, with the `:where()` of pitfall P36) and the attribute rules (R42). Both write the
    attribute text with `cssString` (R51, pitfall P38), skip a value with U+0000 or half a surrogate
    pair (R51), and write their rule through `gate.wrap`. `applyAll()` of task 13 calls them.
    Without them checks T14, T14c, T15 and the five T16 cannot pass in M2. M3 and M4 make them
    incremental (observers, the caps of RUNTIME.md section 7).
13. `tests/browser/inject.ts`: a small bundle that exposes `walk(sheet)` and a one-shot
    `applyAll()` (document and open shadow roots, like `__dmApply` of the reference).
14. **Port the 118 checks** to `tests/browser/mechanisms.spec.ts`, same names, same page.
15. **Port `controls.mjs`** to `tests/browser/controls.spec.ts` with `controls.html`: the same 23
    probes in the same three kinds. Expected: the same verdict for every probe as the table in
    `research/README.md`, which is 21 acceptable and the same two poor ones (grey triangle of a
    select, mask icon with its colour in another class). Read SVG paints the way TESTING.md
    defines `svg:fill`.
16. **Differential test.** For `mechanisms.html`, `palettes.html` and `controls.html` only: apply
    the reference engine and record the computed values of all tracked properties for every
    element and for its `::before` and `::after`; reload, apply the new code, record again. The
    two must match within 1/255. The line counters (`lineBg`, `lineFg`, `lineKeep`) must be equal.
    Not for the fixtures: they exercise things where production differs from the reference on
    purpose (Notes).
17. **No invalid output.** Walk three large real style sheets (Bootstrap 5 from npm, a Tailwind
    build, a generated file with nesting and layers). Parse each mirror and assert that the number
    of rules and declarations that survived parsing equals the number emitted. Zero rule errors.
18. **Output safety tests** (browser layer, REWRITE-RULES.md section 17, TESTING.md section 2).
    The numbers named "reference" are **verified** runs of the spike scripts on the reference
    engine.
    - The checks T46 to T56 are part of the 118 of task 14. The check page ends with `unclosed` 4
      (T51, T54, T55, T56) and `asked` 4.
    - **Gate fuzz**, a port of `research/spike/fuzz-gate.mjs`. Keep its generator as it is: the
      seed arithmetic, the list of pieces, the 3 lists around `url(` (39 prefixes, 19 spellings,
      22 bodies), the 24 fixed rows that run first, and the 15 contexts. It asks the gate of the
      bundle (`sure`, `closed`, `fits`, `whole`). For each text and each context: when the gate
      says yes, a sheet built around the text the way the engine builds it must hold exactly the
      rules and declarations written around it. Passes when 0 texts broke a sheet. Reference:
      seeds 1, 2 and 3 with 250 000 texts each, 0 broke in all 15 contexts, and `sure()` answered
      23 878 of the 250 000 texts of seed 1 alone. A port with the same generator and the same
      `sure()` gives the same count.
    - **Mutants**, a port of `research/spike/fuzz-gate-mutants.mjs`. The 15 mutants of that file,
      8 in `sure()`, 5 in `judge()`, 2 in `fits()`, each built by one text replacement in the
      source of `gate.ts` or `judge.ts` while bundling (**designed**). The gate fuzz runs on each
      one and must fail. A replacement whose text is not found exactly once fails the run.
      Passes when every mutant is caught. Reference: 15 of 15, each by a fixed row.
    - **Hostile fuzz**, a port of `research/spike/fuzz-hostile.mjs`: its pieces, its wrappers and
      its 33 positions. After `applyAll()`: every rule of every parsed mirror is one that the page
      accounts for, every property is in the engine's vocabulary, and the rule placed after the
      hostile one is mirrored. Passes when 0 cases failed and the engine logged 0 errors.
      Reference: seeds 1, 2 and 3 with 8000 cases each, 0 failed, 0 errors (323, 357 and 340
      declarations or blocks refused).
    - Commands. `pnpm test:browser` runs the hostile fuzz with 8000 cases and the gate fuzz with
      60 000 texts, both with seed 1. `pnpm test:gate` runs the gate fuzz with seeds 1, 2 and 3
      and 250 000 texts each, and then the mutants. It is not part of `pnpm check`.

## Acceptance

- `pnpm check` and `pnpm test:browser` pass: 118 of 118, controls 21 of 23 with the two known poor
  marks, differential equal, no invalid output.
- Output safety: T46 to T56 pass, and the check page ends with `unclosed` 4. `pnpm test:gate`
  passes: the gate fuzz has 0 texts that broke a sheet on 3 seeds, and all 15 mutants are caught.
  The hostile fuzz has 0 failed cases and 0 engine errors.
- Minified size of core plus walker is reported in `docs/STATUS.md` (budget for the whole engine:
  30 KB).
- Walk time per 1000 rules on the three large sheets is reported (no budget enforced until M6).

## Out of scope

Anything that reacts to page changes. The extension still does nothing in a page.

## Notes

- Production differs from the reference engine in three places:
  - named colours: the reference resolves them through a canvas, production uses the static table;
  - the base for inline `url()`: `location.href` in the reference, `document.baseURI` in
    production (R11);
  - icons in `data:` URLs: the reference writes final text, production writes `U` slots
    (REWRITE-RULES.md section 13, **designed**), so the icon follows a parameter change like any
    other colour.

  None of them changes a computed value on the three pages of task 16 (they have no `<base>`
  element). That is why the differential test stops there.

- No longer a difference: the length cap of an inline style (2000 in both), the copy of a CSS-wide
  `color-scheme` keyword (R30) and the `@scope` without a prelude (`unscoped`). The reference
  engine does all three.
- Where this document and the reference engine disagree, the 118 checks decide. Then fix the doc
  and write a line under "Plan corrections" in `docs/STATUS.md`.
- The reference engine is the answer key for output safety too (REWRITE-RULES.md section 17). The
  key is `sure`, `judge`, `fits`, `wrap` and `whole`, with the helpers `cssString`, `tidy`,
  `declList`, `topComma`, `blankOut`, `propName`, `selectable` and the `url()` handling. Together
  they pass T46 to T56 and the 3 tests of task 18. It took 3 designs to get there (DECISIONS.md
  D30 and D32), so a port that "simplifies" the judge, makes the marks a fixed word, or writes
  its own reading of CSS tokens reopens a hole. In production `escapeIdent` of task 8 takes the
  place of `CSS.escape`.
- The gate is not a place to save code. A new check in it comes with a mutant and a fixed row
  (TESTING.md section 2). A check whose mutant survives is removed or its fixed row is found.
- Known gaps of the reference that are documented, not to be "fixed" on the way: limits L11 to
  L15. A change to any of them is a new general rule with its own check.

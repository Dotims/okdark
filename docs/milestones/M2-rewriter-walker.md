# M2. Rewriter and walker

**Goal.** Turn a real `CSSStyleSheet` into a mirror template, and render it. All 103 mechanism
checks pass and the result equals the reference engine on the three pages of the spike.

**Read first.** `docs/REWRITE-RULES.md` (all of it), `docs/PITFALLS.md` P1 to P14, P29, P30, P35 and
P36, `research/spike/ref-engine.js` (whole file: it is the answer key),
`research/spike/mechanisms.html` and `mechanisms.mjs`, `research/spike/controls.html` and
`controls.mjs`.

**Branches.** `feature/m2-value-rewriter`, then `feature/m2-walker`.

## Tasks

1. `src/core/rewrite/tokens.ts`: `matchParen`, `splitTop(value, ',' | ' ')`, `isColorToken`,
   `isImageToken`, `isVarToken`. Unit tests with strings, escapes, nested parentheses, `url()`
   with and without quotes.
2. `src/core/rewrite/value.ts`: `rewriteValue(text, { role, mode, absolutize, image })` returning
   template text with slots (REWRITE-RULES.md section 13) and a `changed` flag. Implements R6 to
   R16, and hands every `url()` token to task 3 before it makes the URL absolute. Unit tests: one
   table row per rule id, written as input, role, mode, expected text after rendering with the
   default parameters.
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
4. `src/core/template/render.ts`: slots to final text, with a memo per slot. Unit tests: all four
   slot kinds, parameter change gives different text without a new rewrite.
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
   abstract list of `{ prop, value, important }`, so it runs in Node. `context` carries the
   selector text and the surface index, both optional (inline styles and keyframes have neither).
   Covers sections 2, 7 and 8, R30, the `--dm-clip` toggle, R46 and the calls into task 6.
9. `src/engine/source-index.ts`: R25 (needs a real `CSSStyleSheet` for canonical selectors, so it
   is tested in the browser layer).
10. `src/engine/surface-index.ts`: the index of R48 from a real `CSSStyleSheet`: which at-rules
    are entered, which `@media` texts count, last rule wins. Tested in the browser layer (check
    T41c and a table of at-rules).
11. `src/engine/walker.ts`: rule list to template: R1 to R5, R29 to R40. R29 uses the print test
    per query (checks T19 to T19d, pitfall P35). An `@scope` without a prelude is skipped and
    counted in `unscoped` (R33, limit L2, checks T45 and T45b). It builds the surface index once
    per sheet before the walk (an imported sheet gets its own) and reads block facts lazily. A
    `try/catch` per rule with an error counter (pitfall P26). Returns `{ text, stats }`, with the
    stats of REWRITE-RULES.md section 13.
12. `src/engine/one-shot.ts` (the name is a suggestion): the base sheet text (REWRITE-RULES.md
    section 10), the inline rules (R41, with the `:where()` of pitfall P36) and the attribute
    rules (R42), each as a function from a root to CSS text. `applyAll()` of task 13 calls them.
    Without them checks T14, T14c, T15 and the five T16 cannot pass in M2. M3 and M4 make them
    incremental (observers, the caps of RUNTIME.md section 7).
13. `tests/browser/inject.ts`: a small bundle that exposes `walk(sheet)` and a one-shot
    `applyAll()` (document and open shadow roots, like `__dmApply` of the reference).
14. **Port the 103 checks** to `tests/browser/mechanisms.spec.ts`, same names, same page.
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

## Acceptance

- `pnpm check` and `pnpm test:browser` pass: 103 of 103, controls 21 of 23 with the two known poor
  marks, differential equal, no invalid output.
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
- Where this document and the reference engine disagree, the 103 checks decide. Then fix the doc
  and write a line under "Plan corrections" in `docs/STATUS.md`.
- Known gaps of the reference that are documented, not to be "fixed" on the way: limits L11 to
  L15. A change to any of them is a new general rule with its own check.

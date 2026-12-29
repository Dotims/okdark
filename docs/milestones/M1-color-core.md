# M1. Colour core

**Goal.** The pure colour library: parse any literal, transform it for a role, print it, and
produce the equivalent CSS form. Bit-exact against the spike's vectors.

**State.** Built. The formulas have changed since then: faint colours (DECISIONS.md D38), pale greys
(D52) and lines (D66). `Params` has 11 numbers now (COLOR.md, section 2). So the tests no longer
read the vectors of the spike, they read `tests/unit/color/vectors.json`, which the code writes
(COLOR.md, section 9). The tasks below are the first plan.

**Read first.** `docs/COLOR.md` (all of it), `research/spike/ref-engine.js` from the top to the
comment line "value rewriter" (about 100 lines), `research/spike/vectors.json`,
`research/spike/invariants.mjs`.

**Branch.** `feature/m1-color-core`.

## Tasks

1. `src/core/color/oklch.ts`: both conversions with the constants of COLOR.md section 1, including
   the per channel clamp in linear RGB. Hue is kept in radians internally.
2. `src/core/color/named.ts`: static table of the 148 CSS named colours (both `gray` and `grey`
   spellings, `rebeccapurple`). `transparent` and `currentcolor` are not in it.
3. `src/core/color/parse.ts`: `parseColor(text) -> [L, C, h, alpha] | null` for the syntaxes of
   COLOR.md section 6. Returns `null` for anything else, including any text that contains `var(`
   or `calc(`, and for the keep list (R6).
4. `src/core/color/roles.ts`: `Params` (12 numbers, `BW` included), the four presets,
   `transform(role, lch, params)`, `literalOut(text, role, params) -> string | null` with the
   exact output format (`rgb(r, g, b)`, `rgba(r, g, b, a)`, alpha with at most 4 decimals).
   The `bd` role is the blended one of COLOR.md section 4, not a plain inversion. Also
   `stays(lch) -> boolean`, the fixed test of the same section. It takes no parameters, on purpose.
5. `src/core/color/css-form.ts`: `cssForm(role, expression, params)` building the strings of
   COLOR.md section 5 from the parameters (at most 4 decimals).
6. **Unit tests.**
   - all 41 inputs of `vectors.json` for the 3 roles: output strings equal exactly;
   - the 3 CSS form strings equal the `css` entry of `vectors.json` for the default parameters;
   - invariants 1 to 7 and 9 to 11 of COLOR.md section 7 on 20 000 seeded random colours.
     Invariant 5 (continuity, all three roles) with its bounds: a step of 0.001 moves L and C of
     the output by less than 0.002, and the chroma of `fg` for a step in L by less than 0.015.
     Invariant 6 (hue and alpha) on the OKLCH triple that `transform` returns, not on the bytes:
     the sRGB clip can move the hue of a result that lies outside sRGB;
   - `stays`: `#8d8d8d`, `#0d6efd`, `#dc3545` and `#212529` stay, `#8e8e8e`, `#cccccc` and
     `#ffffff` do not, and the answers are the same under every preset;
   - a parse table: every syntax, percentages, `none`, upper case, extra spaces, alpha forms,
     out of range values (clamped), and 20 invalid strings (`null`).
7. **Browser tests** (`pnpm test:browser`):
   - JavaScript versus browser for the CSS forms on the grid of
     `research/spike/js-vs-browser.mjs`: at most 1/255 per channel;
   - the named colour table against the browser (resolve each name through a canvas).

## Acceptance

- `pnpm check` and `pnpm test:browser` pass.
- `src/core/color` imports nothing outside `src/core`.
- `docs/STATUS.md` notes the minified size of the colour module.

## Out of scope

Rewriting CSS values (M2). Any DOM code.

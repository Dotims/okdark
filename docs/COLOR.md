# Colour model

Status: **verified**, unless a part is marked **designed**. The code is `src/core/color`. The
formulas come from `research/spike/ref-engine.js`, the rule for faint colours (section 4) was added
when the product was built. JavaScript and the browser agree within 1/255 per channel on 1509
colours in 3 roles and on see-through colours (`tests/browser/colour.spec.ts`, first measured with
`research/spike/js-vs-browser.mjs`). The invariants of section 7 were checked on 200 000 random
colours (`research/spike/invariants.mjs`), the contrast numbers of section 8 come from
`research/spike/contrast-study.mjs` and `research/spike/palette-tune.mjs`.

## 1. Working space

All transforms happen in OKLCH: `L` lightness 0..1, `C` chroma 0..about 0.4, `h` hue.
OKLCH is perceptually even, so one formula treats yellow and blue alike, which HSL does not.

sRGB to OKLab (inputs 0..1, gamma encoded):

```
lin(c) = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ^ 2.4
r, g, b = lin(R), lin(G), lin(B)

l = cbrt(0.4122214708 r + 0.5363325363 g + 0.0514459929 b)
m = cbrt(0.2119034982 r + 0.6806995451 g + 0.1073969566 b)
s = cbrt(0.0883024619 r + 0.2817188376 g + 0.6299787005 b)

L = 0.2104542553 l + 0.7936177850 m - 0.0040720468 s
a = 1.9779984951 l - 2.4285922050 m + 0.4505937099 s
b = 0.0259040371 l + 0.7827717662 m - 0.8086757660 s

C = hypot(a, b)      h = atan2(b, a)
```

OKLCH to sRGB:

```
a = C cos(h)   b = C sin(h)
l = (L + 0.3963377774 a + 0.2158037573 b) ^ 3
m = (L - 0.1055613458 a - 0.0638541728 b) ^ 3
s = (L - 0.0894841775 a - 1.2914855480 b) ^ 3

r =  4.0767416621 l - 3.3077115913 m + 0.2309699292 s
g = -1.2684380046 l + 2.6097574011 m - 0.3413193965 s
b = -0.0041960863 l - 0.7034186147 m + 1.7076147010 s

clamp each of r, g, b to 0..1, then
gam(c) = c <= 0.0031308 ? 12.92 c : 1.055 c ^ (1 / 2.4) - 0.055
output byte = round(255 gam(c))
```

**The clamp is per channel, on linear values. Do not replace it with "proper" gamut mapping.**
Chrome clips the same way when it resolves an out-of-gamut `oklch()`, and the two paths
(JavaScript for literals, browser for variables) must give the same colour.

## 2. Roles

| Role | Used for                                                           | Intent                                                                                          |
| ---- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| `bg` | backgrounds, gradient stops, shadows, accent and scrollbar colours | light becomes dark, dark stays                                                                  |
| `fg` | text, carets, text decoration, SVG fill and stroke                 | dark becomes light, light stays                                                                 |
| `bd` | borders, outlines, column rules, thin shapes                       | greys land in a mid grey range that shows on a dark page, vivid colours stay as vivid as a fill |

Which property gets which role: REWRITE-RULES.md, section 2. A line colour does not always get
`bd`: what the line is drawn on is checked first (REWRITE-RULES.md, section 16).

## 3. Parameters

Defaults (the "default" preset, `DEFAULTS` in `src/core/color/roles.ts`). A stored value outside of
the range that `PARAM_RANGES` allows (`src/core/settings/migrate.ts`) is pulled into it:

| Name | Value | Meaning                                                                                                          |
| ---- | ----- | ---------------------------------------------------------------------------------------------------------------- |
| `A`  | 0.182 | lightness that white backgrounds map to. 0.182 is `#121212`, Chrome's own dark canvas                            |
| `K`  | 0.6   | how fast the background ceiling rises as the source gets darker                                                  |
| `M`  | 0.5   | extra ceiling per unit of chroma, so saturated colours keep their character                                      |
| `BC` | 0.8   | chroma factor for backgrounds that were darkened a lot                                                           |
| `T`  | 0.93  | lightness that black text maps to                                                                                |
| `S`  | 0.3   | how much lighter source text lowers the floor                                                                    |
| `FC` | 0.17  | chroma cap for text that was lifted (keeps it inside sRGB)                                                       |
| `FU` | 10    | how fast the cap is released for text that was not lifted                                                        |
| `B0` | 0.62  | lightness that black borders map to                                                                              |
| `B1` | 0.34  | slope for borders                                                                                                |
| `DC` | 0.8   | chroma factor for grey borders                                                                                   |
| `BW` | 10    | how fast a border leaves the grey rule as its chroma grows: weight `min(1, C BW)`, which is 1 from chroma 0.1 on |

## 4. Formulas

Input `(L, C, h, alpha)`, output `(L', C', h, alpha)`. Hue and alpha never change.

### bg

```
top = A + K (1 - L) + M C
L'  = min(L, top)
d   = max(0, L - top)                 // how much we darkened
C'  = C (1 - min(1 - BC, d))
```

If `L <= top` the colour is returned unchanged, exactly. That is principle P2.
`top` as a function of the source: white gives 0.182, mid grey 0.482, and it crosses `L` at
`L* = (A + K + M C) / (1 + K)`, which is 0.489 for greys and 0.55 for a colour with chroma 0.2.
So dark and mid-dark brand colours are not touched, and vivid mid-tones move only a little:
Bootstrap blue `#0d6efd` (L 0.57) becomes `rgb(4, 101, 239)`.

### fg

```
low = T - S L
L'  = max(L, low)
u   = max(0, L - low)                 // 0 when we lifted the colour
C'  = min(C, FC + FU u)
```

If `L >= low` (already light text, the crossing is at `L = T / (1 + S) = 0.715`) the colour is
returned unchanged as soon as `FC + FU u >= C`, which holds for every sRGB colour above L 0.74.
Output lightness is never below 0.715.

### bd

```
inv = B0 - B1 L                       // the inverted line, the whole answer for greys
top = A + K (1 - L) + M C             // the ceiling of the bg role
w   = min(1, C BW)                    // 0 for greys, 1 from chroma 0.1 on
d   = max(0, L - top)
L'  = inv + w max(0, min(L, top) - inv)
C'  = C (DC + w (1 - min(1 - BC, d) - DC))
```

Two rules, blended by chroma:

- **Greys** (`w = 0`) are inverted: `L' = B0 - B1 L`, `C' = C DC`. Black borders become 0.62, white
  borders 0.28. This part is **not** the identity on dark sources: a `#333` border in a dark section
  becomes lighter (0.51). It is the best context-free choice we found for neutral lines: a tent like
  `bg` makes black table borders vanish, a floor like `fg` makes light grid lines glare.
- **Vivid colours** (`w = 1`, chroma 0.1 or more) get `L' = max(inv, lightness of the bg role)` and
  the chroma of the `bg` role. A vivid border is never darker than the same colour used as a fill,
  and for most colours it is the same colour bit for bit (section 7, invariant 11). The rim of a
  primary button equals its fill (`#0d6efd`: both `rgb(4, 101, 239)`), a validation border keeps
  its signal (`#dc3545`: `rgb(192, 37, 55)`), a focus outline stays visible.
- Between chroma 0 and 0.1 the two blend linearly.

The first spike inverted every border. That dimmed exactly the borders that carry a meaning:
`#0d6efd` came out as `rgb(0, 67, 175)` beside a fill of `rgb(4, 101, 239)`, `#dc3545` as
`rgb(144, 11, 34)`. Decision record: DECISIONS.md, D24.

A formula sees one colour. What the line is drawn on matters more: a border can continue a surface,
repeat the text colour or draw a tick. Those cases are picked out before this role is applied
(REWRITE-RULES.md, section 16). Tuning candidate for the grey part: section 10.

### Faint colours

White at 10% on a dark bar is a highlight: it shows because it is lighter than the bar. `bg` turned
it into black at 10%, and the row under the pointer or the edge of a field disappeared. So a surface
or a line with an alpha of up to 30% keeps its look. The number is 0.305, because 30% written as a
hex byte is 0.302:

```
faint = max(0, 1000 (0.305 - alpha))
bg:     top = A + K (1 - L) + M C + faint
bd:     the same top, and w = min(1, C BW + faint)
```

At 30% and below the ceiling lies above every colour, so `bg` returns the colour unchanged. `bd`
returns a light line unchanged and still puts a dark one on the inverted line: a faint black
hairline on white becomes a faint grey one. `fg` does not ask for the alpha: faint text is text. On
a light page a faint light surface is hardly visible, before and after.

The rule does not hold inside gradients, shadows and other values of several tokens. A low alpha is
one end of a fade there, and white that fades out must stay a pair with the opaque white it comes
from (REWRITE-RULES.md section 13, slot kinds `S` and `T`).

Black films are the other side of it: a black background at 5 or 10% stays as it is (principle P2)
and cannot be seen on a dark page. That is open question 2 in STATUS.md.

### A surface that stays (used by the line rules)

```
stays(L, C) = 1.6 L - 0.5 C <= 1.032
```

True when the default `bg` role darkens the colour by at most 0.25 in lightness
(`L - top = 1.6 L - 0.5 C - 0.782` with the default parameters). Greys up to `#8d8d8d` stay,
`#8e8e8e` and lighter do not. Vivid mid-tones such as `#0d6efd`, `#dc3545` and `#198754` stay.
REWRITE-RULES.md R47 uses the test: a line drawn on a surface that stays keeps its own colour.

The numbers are fixed. They do **not** follow the user's parameters, on purpose: the answer is
frozen into the template of a sheet, and a template must not depend on settings
(REWRITE-RULES.md, section 13).

## 5. CSS form (relative colour syntax)

Used when the source is not a literal. `X` is any CSS colour expression. Constants are baked in.

```css
/* bg */ oklch(from X min(l, 0.782 - 0.6 * l + 0.5 * c) calc(c * (1 - clamp(0, 1.6 * l - 0.5 * c - 0.782, 0.2))) h / alpha)
/* fg */ oklch(from X max(l, 0.93 - 0.3 * l) min(c, 0.17 + 10 * max(0, 1.3 * l - 0.93)) h / alpha)
/* bd */ oklch(from X calc(0.62 - 0.34 * l + min(1, c * 10) * max(0, min(l, 0.782 - 0.6 * l + 0.5 * c) - 0.62 + 0.34 * l)) calc(c * (0.8 + min(1, c * 10) * (0.2 - clamp(0, 1.6 * l - 0.5 * c - 0.782, 0.2)))) h / alpha)
```

Derivation of the constants, so the renderer can build the strings from any parameter set:

```
bg lightness : min(l, (A+K) - K*l + M*c)
bg chroma    : c * (1 - clamp(0, (1+K)*l - M*c - (A+K), 1-BC))
fg lightness : max(l, T - S*l)
fg chroma    : min(c, FC + FU * max(0, (1+S)*l - T))
bd lightness : B0 - B1*l + min(1, c*BW) * max(0, min(l, (A+K) - K*l + M*c) - B0 + B1*l)
bd chroma    : c * (DC + min(1, c*BW) * ((1-DC) - clamp(0, (1+K)*l - M*c - (A+K), 1-BC)))
```

When the text of `X` names an alpha, the form also carries the rule for faint colours (`sheer` in
`src/core/color/css-form.ts`). With `F = max(0, 305 - 1000 * alpha)` the ceiling `(A+K) - K*l + M*c`
gets `+ F`, the weight `c*BW` gets `+ F`, and the first argument that is clamped in the chroma gets
`- F`. A bare `var(--x)` names none, so it gets the short form.

Print numbers with at most 4 decimals.

Facts about relative colour syntax that the design relies on (all verified, see
`research/spike/relative-colour-features.html`):

- `min()`, `max()`, `clamp()` and `calc()` work directly in channel positions.
- `X` may be `var(--x)`, `rgb(var(--triplet))`, `rgb(255 255 255 / var(--a))`, `color-mix(...)`,
  `light-dark(...)`, `currentColor`, a system colour.
- Alpha is carried by `/ alpha`.
- If `X` is not a colour after substitution, the whole declaration is invalid at computed-value time
  and behaves like `unset`: `background-color` becomes transparent, `background-image` becomes `none`.
- CSS-wide keywords (`inherit`, `initial`, `unset`, `revert`, `revert-layer`) are not colours. They
  must never be wrapped.
- The computed value serialises as `oklch(...)`, not `rgb(...)`. Page scripts that parse computed
  colours with an `rgb(` regex will not understand it. This is why literals and companions are
  written as `rgb()` (PITFALLS.md, P7).

## 6. Literal parsing in JavaScript

A colour text is a **literal** when JavaScript can turn it into OKLCH without the browser:

| Syntax                               | Notes                                                                                                                |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| `#rgb` `#rgba` `#rrggbb` `#rrggbbaa` |                                                                                                                      |
| `rgb()` `rgba()`                     | comma or space form, numbers or percentages, optional alpha, `none` counts as 0                                      |
| `hsl()` `hsla()`                     | hue in deg, rad, grad, turn or bare number                                                                           |
| `hwb()`                              |                                                                                                                      |
| `oklch()` `oklab()`                  | percent of L is of 1, percent of C, a, b is of 0.4. Needed for Tailwind 4, whose whole palette is `oklch()` literals |
| named colours                        | 148 names in a static table (`named.ts`). The spike used a canvas to resolve them                                    |

Everything else (`lab()`, `lch()`, `color()`, `color-mix()`, `light-dark()`, anything containing
`var()` or `calc()`) is **dynamic** and goes through the CSS form.

Never transformed, always copied as is: `transparent`, `currentcolor`, the CSS-wide keywords, `none`,
`auto`, and system colours (`canvas`, `canvastext`, `linktext`, `visitedtext`, `activetext`,
`buttonface`, `buttontext`, `buttonborder`, `field`, `fieldtext`, `highlight`, `highlighttext`,
`selecteditem`, `selecteditemtext`, `mark`, `marktext`, `graytext`, `accentcolor`,
`accentcolortext`). System colours already follow `color-scheme: dark`. One exception: inside the
SVG of a `data:` URL `currentColor` is black, so it is replaced by black in role `fg`
(REWRITE-RULES.md, R45).

The old HTML attributes (`bgcolor`, `<font color>`) spell colours in their own way, where nearly
every text is a colour. `legacy.ts` reads them as the browser does (REWRITE-RULES.md, R42).

Output of a literal: `rgb(r, g, b)` when alpha is 1, else `rgba(r, g, b, a)` with `a` at most 4
decimals.

## 7. Invariants

Measured on 200 000 random sRGB colours with `research/spike/invariants.mjs`. Unit tests:
`tests/unit/color/invariants.test.ts`. Number 8 is `tests/browser/colour.spec.ts`. All of them are
about opaque colours, except number 12.

1. `bg(x) == x`, bit for bit, whenever `L <= A + K(1-L) + M C` (58 906 of the sample, 0 exceptions).
2. `fg(x) == x`, bit for bit, whenever `L >= T - S L` and `C <= FC + FU (L - (T - S L))`
   (67 843 of the sample, 0 exceptions).
3. `bg` output lightness is at most `(A + K + M C) / (1 + K)`. Measured maximum: 0.5763.
4. `fg` output lightness is at least `T / (1 + S)`. Measured minimum: 0.7154.
5. `bg`, `fg` and `bd` are continuous. Test bounds for M1: a step of 0.001 in L or in C moves the
   output (the OKLCH triple before the sRGB clip) by less than 0.002 in L and in C, with one
   exception: the chroma of `fg` for a step in L, bound 0.015. That one is the chroma cap of `fg`
   being released, `FU (1 + S)` per unit of L. Measured maxima (block `continuity` of
   `invariants.mjs`, 200 000 colours per role):
   - `bg`: a step in L moves L by 0.001 and C by 0.00051, a step in C moves L by 0.0005 and C by
     0.00114;
   - `fg`: a step in L moves L by 0.001 and C by 0.013, a step in C moves L by 0 and C by 0.001;
   - `bd`: a step in L moves L by 0.001 and C by 0.00051, a step in C moves L by 0.00124 and C by
     0.00122.
6. The roles return hue and alpha unchanged: 0 of 600 000 calls changed the hue. Test this on the
   OKLCH triple that the role returns, not on the bytes: the sRGB clip afterwards can move the hue
   of a result that lies outside sRGB.
7. `bg(bg(x)) == bg(x)` exactly. `fg(fg(x))` differs from `fg(x)` by more than 1/255 in 95 of
   200 000 cases (maximum 19/255). Those are saturated colours that the first pass pushed outside
   sRGB, where the clip changes them. Test `fg` idempotence with "at most 0.1% of cases above 1/255".
8. The JavaScript result and the browser's result for the CSS form differ by at most 1/255 per
   channel (browser test, port of `js-vs-browser.mjs`).
9. Light text on a darker background never loses contrast: `fg` never lowers lightness and `bg`
   never raises it. Measured: 0 of 68 052 random pairs dropped.
10. `bd` of a grey lies on the inverted line `B0 - B1 L`: all 256 greys. Output lightness over the
    whole sample: 0.2822 to 0.5795 (the line itself ends at 0.62, for black).
11. For a chroma of `1 / BW` (0.1) or more, the output lightness of `bd` is never below that of
    `bg` (152 046 of the sample, 0 exceptions), and `bd(x) == bg(x)`, bit for bit, whenever the `bg`
    lightness is at least `B0 - B1 L` (127 478 of them, 0 exceptions).
12. With an alpha of up to 30%, also written as a hex byte, `bg(x) == x` for every colour and
    `bd(x) == x` for a light one.

## 8. Contrast behaviour (measured, not guaranteed)

The transforms treat each colour alone. They cannot know which text sits on which background, so
contrast between an arbitrary pair is not guaranteed. What was measured:

**Random pairs.** 60 000 random colour pairs that had a contrast of at least 4.5 before:

| Parameters                           | below 4.5 after | below 3 after |
| ------------------------------------ | --------------- | ------------- |
| `M 0.8, S 0.45` (first spike values) | 36.7%           | 10.0%         |
| `M 0.5, S 0.45`                      | 23.8%           | 1.4%          |
| `M 0.5, S 0.3` (**defaults**)        | 10.6%           | 0%            |
| `M 0.3, S 0.3`                       | 2.1%            | 0%            |

Random pairs are far more saturated than real pages, so read the table as a stress test.
All losses are dark text on a vivid background. That is the weak spot of the model: a vivid
mid-tone background is kept close to its colour (it may carry white text), and dark text on it is
lifted into the same lightness range.

**Palette fixture.** `research/spike/palettes.html` holds 69 text samples on unusual palettes
(pastel, sepia, retro yellow, pure red, magenta, lime, brand buttons, alerts, labels, a native dark
island, text inherited onto vivid sections). A sample is one element: elements with equal text
count separately.

|                               | below 4.5 | below 3 | worse than min(original, 4.5) |
| ----------------------------- | --------- | ------- | ----------------------------- |
| original page                 | 15        | 5       |                               |
| `M 0.8, S 0.45`               | 15        | 5       | 12                            |
| `M 0.5, S 0.3` (**defaults**) | 5         | 0       | 4                             |

The 4 that got worse with the defaults are all still at 3 or more: dark grey on magenta
(4.03 to 3.55), dark red on lime (5.36 to 3.08), inherited text on sky blue (4.80 to 4.43) and on
green (4.55 to 4.06). Picture: `research/evidence/palettes-before-after.jpg`.

Common pairs with the defaults (contrast before, after): black on white 21.00, 15.29. Bootstrap
body text on its light grey 14.63, 11.64. Muted grey on white 4.69, 8.82. Link blue on white 4.50,
8.16. White on Bootstrap primary 4.50, 5.11. Black on amber 12.88, 8.87. Black on pure red 5.25,
4.55.

### The pair rule (designed, numbers verified, not built)

When one style rule declares both `color` and `background-color` as literals, the pair is known and
can be repaired at rewrite time:

```
b' = bg(b)    f' = fg(f)    want = min(contrast(f, b), 4.5)
if contrast(f', b') >= want: done
else raise the lightness of f' in steps of 0.025 (reduce chroma as it nears 1) until contrast >= want
if white is not enough: lower the lightness of f' in steps of 0.025 until contrast >= want
if nothing reaches it: keep the best candidate
```

Measured on the same 60 000 pairs with the defaults: the rule changes 10.6% of the pairs and
afterwards 0 are below 4.5. It never touches a pair that is already fine, so ordinary pages are not
affected. It belongs to milestone M7 (task "pair rule"), because it needs the audit to prove that
it helps on real pages. It cannot help when the two colours come from different rules or from
variables. Those cases are what the parameters above and the audit of M7 are for.

## 9. Test vectors

Machine readable: `research/spike/vectors.json` (41 inputs, 3 roles, JavaScript result and browser
result, the parameters and the CSS forms). A copy is `tests/unit/color/vectors.json`. Unit tests
compare with the JavaScript columns (`bg`, `fg`, `bd`), exactly. The `*_browser` columns are what
Chrome computed for the CSS form: 117 of the 123 cells are equal, 6 differ by 1/255. Extract:

| Input                       | bg                      | fg                         | bd                      |
| --------------------------- | ----------------------- | -------------------------- | ----------------------- |
| `#ffffff`                   | `rgb(18, 18, 18)`       | `rgb(255, 255, 255)`       | `rgb(41, 41, 41)`       |
| `#000000`                   | `rgb(0, 0, 0)`          | `rgb(232, 232, 232)`       | `rgb(134, 134, 134)`    |
| `#f8f9fa`                   | `rgb(20, 21, 21)`       | `rgb(248, 249, 250)`       | `rgb(42, 42, 43)`       |
| `#dee2e6`                   | `rgb(29, 31, 34)`       | `rgb(222, 226, 230)`       | `rgb(46, 49, 51)`       |
| `#6c757d`                   | `rgb(80, 88, 95)`       | `rgb(170, 179, 188)`       | `rgb(75, 82, 88)`       |
| `#212529`                   | `rgb(33, 37, 41)`       | `rgb(201, 207, 212)`       | `rgb(105, 108, 112)`    |
| `#808080`                   | `rgb(77, 77, 77)`       | `rgb(174, 174, 174)`       | `rgb(76, 76, 76)`       |
| `#f5f0e6`                   | `rgb(28, 25, 20)`       | `rgb(245, 240, 230)`       | `rgb(47, 44, 38)`       |
| `#ffff00`                   | `rgb(56, 49, 0)`        | `rgb(255, 255, 0)`         | `rgb(56, 49, 0)`        |
| `#ffc107`                   | `rgb(94, 50, 0)`        | `rgb(255, 193, 7)`         | `rgb(94, 50, 0)`        |
| `#ff0000`                   | `rgb(211, 0, 0)`        | `rgb(255, 124, 106)`       | `rgb(211, 0, 0)`        |
| `#198754`                   | `rgb(12, 122, 74)`      | `rgb(104, 202, 147)`       | `rgb(12, 122, 74)`      |
| `#0000ee`                   | `rgb(0, 0, 238)`        | `rgb(134, 186, 255)`       | `rgb(0, 42, 254)`       |
| `#0d6efd`                   | `rgb(4, 101, 239)`      | `rgb(109, 174, 255)`       | `rgb(4, 101, 239)`      |
| `#6366f1`                   | `rgb(86, 87, 217)`      | `rgb(150, 162, 255)`       | `rgb(86, 87, 217)`      |
| `#101418`                   | `rgb(16, 20, 24)`       | `rgb(208, 214, 220)`       | `rgb(111, 116, 120)`    |
| `rgba(255, 255, 255, 0.8)`  | `rgba(18, 18, 18, 0.8)` | `rgba(255, 255, 255, 0.8)` | `rgba(41, 41, 41, 0.8)` |
| `oklch(0.637 0.237 25.331)` | `rgb(196, 4, 30)`       | `rgb(255, 121, 114)`       | `rgb(196, 4, 30)`       |

## 10. Tuning

The defaults were chosen with the measurements of section 8 and checked by eye on 8 real pages
(`research/evidence/`). Rules for changing them:

- Change parameters only with the tuning tool (TESTING.md, "Tuning"), which shows the contrast table
  and a side by side picture for each candidate. Never by feel.
- The invariants of section 7 must still pass. The vectors are regenerated in the same commit.
- The dial for "vivid backgrounds are too loud or text on them is hard to read" is `M` (lower is
  darker and safer, see the table in section 8). The dial for "secondary text is too bright or too
  dim" is `S`.

Known things to look at, in this order:

1. The grey part of `bd` in dark sections: a `#333` border in a dark section becomes lighter (0.51)
   whenever the line rules do not catch it first (REWRITE-RULES.md R47: a line on a surface that
   stays is kept, but only when that surface is found in the same sheet). Candidate:
   `B0 0.5, B1 0.2`. It was tried on F07 when that fixture was built, and it hurts the marks that
   are drawn with grey borders: a caret falls from 3.26 to 2.36, a chevron from 5.15 to 3.12. The
   roll-off for near white borders that the first plan asked for is no longer a parameter question:
   a border that repeats its own surface now continues it (R47).
2. Presets: "default" as above, "oled" with `A = 0`, "soft" with `A = 0.22`, "contrast" with
   `M = 0.3` (`PRESETS` in `roles.ts`, chosen in the popup and on the options page). They were not
   checked on F10 and on the form pages yet (M7).
3. A tint for neutrals (Dark Reader's warm look) is not in v1. It needs the OKLab form of the CSS
   expression, see DECISIONS.md, "Later".
4. Mid grey ink drawn with borders. The inverted line maps mid greys to mid greys (`#888` becomes
   `rgb(73, 73, 73)`), which suits a hairline and is too dim for a small solid mark: the grey
   triangle of a select falls from 3.54 to 2.08 (`research/spike/controls.mjs`, fixture F07).
   Tune `B0` and `B1` on F07 together with item 1, and check tables and grids in the same run so
   that light grid lines do not start to glare.
5. A white knob on a light grey track (REWRITE-RULES.md, limit L13): both colours are backgrounds,
   both get dark, and the pair goes from 1.61 to 1.27.
6. A candidate only, not a rule of v1: the surface lookup of R48 could fall back to the page
   background (the `body`, `html` or `:root` entry of the same sheet's index) when it finds
   nothing. Expected gain: the borders of a natively dark page stay as they are before detection
   (M7) exists, and a border in the page colour continues the page. Risk: a line inside a dark
   component of a light page whose surface the lookup cannot see. Measure on F11, F12 and the
   owner's sites in M7 before adopting it.

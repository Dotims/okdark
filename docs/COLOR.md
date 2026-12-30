# Colour model

Status: **verified**. The code is `src/core/color`. The formulas come from
`research/spike/ref-engine.js`. Three parts of section 4 were made in the product and are not in the
reference engine: the rule for faint colours, the lines for pale greys (DECISIONS.md D52) and the
role `bd` as it is since 29.12.2026 (D66). JavaScript and the browser agree within 1/255 per channel
on 1509 colours in 3 roles, on pale colours with every preset and on see-through colours
(`tests/browser/colour.spec.ts`). The invariants of section 7 and the random pairs of section 8 were
measured again on 29.12.2026 with the code of the product, in the way of
`research/spike/invariants.mjs` and `research/spike/contrast-study.mjs`.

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

| Role | Used for                                                                | Intent                                                                                                      |
| ---- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `bg` | backgrounds, gradient stops, shadows, accent and scrollbar colours      | light becomes dark, dark stays                                                                              |
| `fg` | text, carets, text decoration, SVG fill and stroke                      | dark becomes light, light stays                                                                             |
| `bd` | borders, outlines, column rules, thin shapes, thin shadows without blur | a grey line is about as clear as it was on the white page, up to 5:1. Vivid colours stay as vivid as a fill |

Which property gets which role: REWRITE-RULES.md, section 2. A line colour does not always get
`bd`: what the line is drawn on is checked first (REWRITE-RULES.md, section 16).

## 3. Parameters

Defaults (the "default" preset, `DEFAULTS` in `src/core/color/roles.ts`). A stored value outside of
the range that `PARAM_RANGES` allows (`src/core/settings/migrate.ts`) is pulled into it:

| Name | Value | Meaning                                                                                                                                                               |
| ---- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `A`  | 0.182 | lightness that white backgrounds map to. 0.182 is `#121212`, Chrome's own dark canvas. Another value reaches only what is about white ("Another ground" in section 4) |
| `K`  | 0.6   | how fast the background ceiling rises as the source gets darker. Pale greys rise faster (section 4)                                                                   |
| `M`  | 0.5   | extra ceiling per unit of chroma, so saturated colours keep their character                                                                                           |
| `BC` | 0.8   | chroma factor for backgrounds that were darkened a lot                                                                                                                |
| `T`  | 0.93  | lightness that black text maps to                                                                                                                                     |
| `S`  | 0.3   | how much lighter source text lowers the floor                                                                                                                         |
| `FC` | 0.17  | chroma cap for text that was lifted (keeps it inside sRGB)                                                                                                            |
| `FU` | 10    | how fast the cap is released for text that was not lifted                                                                                                             |
| `B0` | 0.62  | lightness of a black line, and the most that a solid line gets                                                                                                        |
| `B2` | 0.17  | lightness of a white line on a black ground. A lighter ground adds to it (section 4)                                                                                  |
| `B3` | 0.9   | how much lighter a line gets on the way from white to black                                                                                                           |

The lines for pale greys and the `glow` of another ground (section 4) have no parameter of their
own. They follow from `A` and `K`.

Until 29.12.2026 the role `bd` had `B1`, `DC` and `BW`. `migrate()` drops them from stored settings.
The new slope is not called `B1`, because a stored one (0 to 0.4) would make every line dim.

## 4. Formulas

Input `(L, C, h, alpha)`, output `(L', C', h, alpha)`. Hue and alpha never change.

### bg

```
line = A + K (1 - L) + M C + glow min(1, 10 C + 5 (1 - L))
top  = max(line, min(pale, middle))   // pale and middle: see "Pale greys"
L'   = min(L, top)
d    = max(0, L - line)               // how much we darkened: from the line, not from the top
C'   = C (1 - min(1 - BC, d))

glow = 0.182 - A                      // 0 with the default ground, below 0 with a lighter one
```

If `L <= line` the colour is returned unchanged, exactly. That is principle P2.
`line` as a function of the source: white gives 0.182, a grey of lightness 0.5 gives 0.482, and it
crosses `L` at `L* = (A + K + M C) / (1 + K)`, which is 0.489 for greys and 0.55 for a colour with
chroma 0.2. So dark and mid-dark brand colours are not touched, and vivid mid-tones move only a
little: Bootstrap blue `#0d6efd` (L 0.57) becomes `rgb(4, 101, 239)`.

#### Pale greys

`line` is straight in lightness, and contrast is not: next to a dark ground a step in lightness is
worth less than next to white. With `line` alone the greys from white to `#ddd` came out between
`rgb(18, 18, 18)` and `rgb(32, 32, 32)`, and panels, chips and grey buttons sank into the page. Two
more lines hold them up. The lower one of the two counts:

```
ground = A^3 + 0.05                                 // luminance as WCAG counts it, for a grey
stays  = (0.182 + K) / (1 + K)                      // 0.489: a grey as dark as this stays
p      = cbrt(1.05 ground / (0.9^3 + 0.05) - 0.05)  // 0.294
s      = max(0, stays - p) / (0.9 - stays)

pale   = A + ground / (1.05 max(A, 0.08)^2) (1 - L)
middle = stays - s (L - stays)
```

- `pale` starts at white, and its slope keeps the step in contrast: a grey just below white stands
  out from the new ground as much as it stood out from white.
- `middle` ends at the grey that stays, and passes through the point where a grey of lightness 0.9
  has the contrast to the ground that it had to white (`p`).
- With the defaults the greys 255 to 236 are on `pale`, 235 to 96 on `middle`, and 95 and below
  stay.
- A pale tint gets it as well, as long as `line` is lower: up to a chroma of about 0.04 at lightness
  0.98, 0.1 at 0.95 to 0.9, 0.08 at 0.8 and 0.05 at 0.7. More vivid colours stay on `line`, on
  purpose: lifted too, they made dark text on them harder to read (DECISIONS.md D52).

The contrast of a surface to the ground, `rgb(18, 18, 18)`:

| Surface             | on the white page | with `line` alone | now  | colour now         |
| ------------------- | ----------------- | ----------------- | ---- | ------------------ |
| `#fafafa`           | 1.04              | 1.02              | 1.04 | `rgb(23, 23, 23)`  |
| `#f5f5f5`           | 1.09              | 1.04              | 1.11 | `rgb(29, 29, 29)`  |
| `#eeeeee`           | 1.16              | 1.07              | 1.22 | `rgb(37, 37, 37)`  |
| `#dddddd`           | 1.36              | 1.15              | 1.36 | `rgb(45, 45, 45)`  |
| `#cccccc`           | 1.61              | 1.27              | 1.48 | `rgb(51, 51, 51)`  |
| `#aaaaaa`           | 2.32              | 1.60              | 1.81 | `rgb(64, 64, 64)`  |
| `#808080`           | 3.95              | 2.22              | 2.36 | `rgb(81, 81, 81)`  |
| `#f8d7da` (alert)   | 1.34              | 1.18              | 1.31 | `rgb(57, 37, 40)`  |
| `#fff3cd` (alert)   | 1.11              | 1.11              | 1.14 | `rgb(38, 31, 6)`   |
| `#0d6efd` (a brand) | 4.50              | 3.67              | 3.67 | `rgb(4, 101, 239)` |

The other presets have lines of their own, from the same formulas:

| Preset   | `pale`                | `middle`              | on `pale`  | on `middle` | stay from |
| -------- | --------------------- | --------------------- | ---------- | ----------- | --------- |
| default  | `1.7929 - 1.6109 * l` | `0.7197 - 0.4725 * l` | 255 to 236 | 235 to 96   | 95        |
| oled     | `7.4405 - 7.4405 * l` | `0.7617 - 0.5584 * l` | 255 to 246 | 245 to 96   | 95        |
| soft     | `1.4134 - 1.1934 * l` | `0.6933 - 0.4185 * l` | 255 to 232 | 231 to 96   | 95        |
| contrast | as default            | as default            | as default | as default  | 95        |

#### Another ground

`A` is meant for the page, not for its buttons. Without `glow` every fill moved with the ground.
With `A = 0` it came out 0.182 darker than on the default ground: `#0d6efd` as `rgb(0, 49, 156)`,
`#ffc107` as `rgb(43, 1, 0)`. With `A = 0.22` it came out lighter, and dark text on it was harder to
read (section 8). `glow` takes that back: all of it from a chroma of 0.1 on or from a lightness of
0.8 down, and none of it for white. So white is `rgb(0, 0, 0)` with "oled" and `rgb(27, 27, 27)`
with "soft", and `#0d6efd` is `rgb(4, 101, 239)` with both, as with the default ground (DECISIONS.md
D52 and D61).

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
white = B2 + 5 A^3                    // a white line: 0.2 with the default ground
limit = 0.9 - (0.9 - B0) alpha        // B0 for a solid line, up to 0.9 for one that is hardly there
floor = min(limit, white + B3 (1 - L) - min(C, 0.2))
L'    = max(min(L, top), floor)       // top: that of the bg role
C'    = the one of the bg role
```

So `bd` is `bg` with a floor: a line is never darker than the same colour as a fill, and has the
same chroma. A line has to be seen beside the page, and a grey one as well as it was seen on white.

**Greys.** Up to 4.5:1 a line has the contrast that it had, off by 7% at most with the default
ground. Darker ones end at `B0`, which is `rgb(134, 134, 134)` and 5.15:1: a black table grid is
clear and does not glare. A white line on a white page stays unseen. Contrast to the ground:

| Line   | on the white page | default, "contrast" | "oled" | "soft" | default before |
| ------ | ----------------- | ------------------- | ------ | ------ | -------------- |
| `#fff` | 1.00              | 1.04                | 1.10   | 1.00   | 1.29           |
| `#eee` | 1.16              | 1.22                | 1.25   | 1.18   | 1.36           |
| `#ddd` | 1.36              | 1.36                | 1.35   | 1.34   | 1.44           |
| `#ccc` | 1.61              | 1.60                | 1.59   | 1.61   | 1.55           |
| `#bbb` | 1.92              | 1.92                | 1.90   | 1.94   | 1.67           |
| `#aaa` | 2.32              | 2.36                | 2.33   | 2.42   | 1.78           |
| `#888` | 3.54              | 3.62                | 3.60   | 3.69   | 2.08           |
| `#777` | 4.48              | 4.49                | 4.49   | 4.54   | 2.29           |
| `#333` | 12.63             | 5.15                | 5.77   | 4.73   | 3.26           |
| `#000` | 21.00             | 5.15                | 5.77   | 4.73   | 5.15           |

`5 A^3` is there because the same step in contrast needs more light on a lighter ground. It is
fitted to grounds from 0 to 0.25, the range of the band in the popup. With a fixed 0.2 the lines
were 12% too clear on black and 5% too dim with "soft".

**See-through lines.** `rgb(0 0 0 / .1)` is the usual hairline of today. The limit of 0.62 is worked
out for a solid line, and a black line of 10% cannot be seen with it. So the limit goes up as the
alpha goes down. Contrast of a black line:

| Alpha             | 5%   | 10%  | 12.5% | 20%  | 30%  |
| ----------------- | ---- | ---- | ----- | ---- | ---- |
| on the white page | 1.12 | 1.25 | 1.33  | 1.61 | 2.10 |
| now               | 1.10 | 1.24 | 1.31  | 1.57 | 2.02 |
| before            | 1.06 | 1.12 | 1.16  | 1.29 | 1.53 |

**Vivid colours.** The chroma takes the floor away from them, so they keep the colour of the fill,
bit for bit: the rim of a primary button equals the button (`#0d6efd`: both `rgb(4, 101, 239)`), a
validation border keeps its signal (`#dc3545`: `rgb(192, 37, 55)`), a focus outline stays visible.
Only the dark ones are lighter than their fill: `#004085` has 5.11, `#0000ee` 2.80. A chroma above
0.2 (`VIVID_LINE`) counts as 0.2. Without that end the deepest blues lost light (`#0000ee` 1.99).

What a formula cannot know is what the line is drawn on, and that matters more: a border can
continue a surface, repeat the text colour or draw a tick. Those cases are picked out before this
role is applied (REWRITE-RULES.md, section 16). A dark line that they do not catch in a dark part of
a page becomes light (section 10, item 1). What was there before and why it changed: DECISIONS.md
D24 and D66.

### Faint colours

White at 10% on a dark bar is a highlight: it shows because it is lighter than the bar. `bg` turned
it into black at 10%, and the row under the pointer or the edge of a field disappeared. So a surface
or a line with an alpha of up to 30% keeps its look. The number is 0.305, because 30% written as a
hex byte is 0.302:

```
faint = max(0, 1000 (0.305 - alpha))
line  = A + K (1 - L) + M C + glow min(1, 10 C + 5 (1 - L)) + faint      // for bg and bd
```

At 30% and below the line lies above every colour, so `bg` returns the colour unchanged. `bd`
returns a light line unchanged and still lifts a dark one to its floor: a faint black hairline on
white becomes a faint light one. `fg` does not ask for the alpha: faint text is text. On a light
page a faint light surface is hardly visible, before and after.

The rule does not hold inside gradients, shadows and other values of several tokens. A low alpha is
one end of a fade there, and white that fades out must stay a pair with the opaque white it comes
from (REWRITE-RULES.md section 13, slot kinds `S` and `T`). A line that is drawn with a shadow is
no part of a fade (R28 there).

Black films are the other side of it: a black background at 5 or 10% stays as it is (principle P2)
and cannot be seen on a dark page. That is open question 2 in STATUS.md.

### A surface that stays (used by the line rules)

```
stays(L, C) = 1.6 L - 0.5 C <= 1.032
```

True when the default `line` of the `bg` role is at most 0.25 below the colour
(`L - line = 1.6 L - 0.5 C - 0.782` with the default parameters). Greys up to `#8d8d8d` stay,
`#8e8e8e` and lighter do not. Vivid mid-tones such as `#0d6efd`, `#dc3545` and `#198754` stay.
REWRITE-RULES.md R47 uses the test: a line drawn on a surface that stays keeps its own colour.

The numbers are fixed. They do **not** follow the user's parameters, on purpose: the answer is
frozen into the template of a sheet, and a template must not depend on settings
(REWRITE-RULES.md, section 13).

## 5. CSS form (relative colour syntax)

Used when the source is not a literal. `X` is any CSS colour expression. Constants are baked in.

```css
/* bg */ oklch(from X min(l, max(0.782 - 0.6 * l + 0.5 * c, min(1.7929 - 1.6109 * l, 0.7197 - 0.4725 * l))) calc(c * (1 - clamp(0, 1.6 * l - 0.5 * c - 0.782, 0.2))) h / alpha)
/* fg */ oklch(from X max(l, 0.93 - 0.3 * l) min(c, 0.17 + 10 * max(0, 1.3 * l - 0.93)) h / alpha)
/* bd */ oklch(from X max(min(l, max(0.782 - 0.6 * l + 0.5 * c, min(1.7929 - 1.6109 * l, 0.7197 - 0.4725 * l))), min(0.62, 1.1001 - 0.9 * l - min(c, 0.2))) calc(c * (1 - clamp(0, 1.6 * l - 0.5 * c - 0.782, 0.2))) h / alpha)
```

Derivation of the constants, so the renderer can build the strings from any parameter set. A line
over the lightness is kept as `white`, its value for white, and `rise`, how much more it is for black
(`greysOf()` in `roles.ts`):

```
LINE   : (A+K) - K*l + M*c
PALE   : (white + rise) - rise*l      white = A, rise = ground / (1.05 max(A, 0.08)^2)
MIDDLE : (white + rise) - rise*l      rise = s, white = stays - s (1 - stays)
TOP    : min(l, max(LINE, min(PALE, MIDDLE)))
CUT    : clamp(0, (1+K)*l - M*c - (A+K), 1-BC)
FLOOR  : min(B0, (B2 + 5 A^3 + B3) - B3*l - min(c, 0.2))

bg lightness : TOP
bg chroma    : c * (1 - CUT)
fg lightness : max(l, T - S*l)
fg chroma    : min(c, FC + FU * max(0, (1+S)*l - T))
bd lightness : max(TOP, FLOOR)
bd chroma    : c * (1 - CUT)
```

With another ground than the default one `LINE` gets `+ glow * min(1, 10*c + 5 - 5*l)` and the first
argument that is clamped in `CUT` gets the same with a minus. For a lighter ground `glow` is below 0
(-0.038 with "soft"). The black preset:

```css
/* bg */ oklch(from X min(l, max(0.6 - 0.6 * l + 0.5 * c + 0.182 * min(1, 10 * c + 5 - 5 * l), min(7.4405 - 7.4405 * l, 0.7617 - 0.5584 * l))) calc(c * (1 - clamp(0, 1.6 * l - 0.5 * c - 0.6 - 0.182 * min(1, 10 * c + 5 - 5 * l), 0.2))) h / alpha)
```

When the text of `X` names an alpha, the form also carries the rule for faint colours (`sheer` in
`src/core/color/css-form.ts`). With `F = max(0, 305 - 1000 * alpha)` the `LINE` gets `+ F` and the
first argument that is clamped in `CUT` gets `- F`. In `FLOOR` the `B0` becomes
`0.9 - (0.9 - B0) * alpha`. A bare `var(--x)` names no alpha, so it gets the short form.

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
  written as sRGB colours, which compute to `rgb()` (PITFALLS.md, P7).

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
decimals. In a mirror an opaque one is written as hex, beside the colour of the page
(REWRITE-RULES.md, R70).

## 7. Invariants

Measured on 400 000 random sRGB colours, 395 416 different ones. Unit tests:
`tests/unit/color/invariants.test.ts`, with 20 000 colours. Number 8 is
`tests/browser/colour.spec.ts`. All of them are about opaque colours, except number 12 and the end
of number 10. Numbers 1, 3, 4, 5, 10 and 15 are tested with every preset and with `A = 0.25`, the
lightest ground of the popup, numbers 8 and 13 with every preset, number 14 with "oled" and "soft",
the others with the default one. The numbers in brackets are for the default one.

How far to trust the sample: until 29.12.2026 the random generator of these tests repeated itself
(PITFALLS.md P112). It is an even one now, `seed * 48271 % 2147483647`. A test of 20 000 colours
still does not see what one colour in 100 000 does, so the numbers below are from a run with 400 000
(29.12.2026, the script is not in the repository).

1. `bg(x) == x`, bit for bit, whenever `L <= min(A, 0.182) + K(1-L) + M C` (114 037 of the sample, 0
   exceptions).
2. `fg(x) == x`, bit for bit, whenever `L >= T - S L` and `C <= FC + FU (L - (T - S L))`
   (138 930 of the sample, 0 exceptions).
3. `bg` output lightness is at most `(0.182 + K + M C) / (1 + K)`, whatever `A` is. Measured
   maximum: 0.581.
4. `fg` output lightness is at least `T / (1 + S)`. Measured minimum: 0.7154.
5. `bg`, `fg` and `bd` are continuous. Test bounds for M1: a step of 0.001 in L or in C moves the
   output (the OKLCH triple before the sRGB clip) by less than 0.002 in L and in C, with one
   exception: the chroma of `fg` for a step in L, bound 0.015. That one is the chroma cap of `fg`
   being released, `FU (1 + S)` per unit of L. Measured maxima:
   - `bg`: a step in L moves L by 0.0016 (the slope of `pale`) and C by 0.00051, a step in C moves L
     by 0.0005 and C by 0.00115;
   - `fg`: a step in L moves L by 0.001 and C by 0.013, a step in C moves L by 0 and C by 0.001;
   - `bd`: as `bg`, only that a step in C moves L by 0.001 (`- min(C, 0.2)`).

   The black preset is steeper: next to white a step in L moves the L of `bg` by 0.0074, and a step
   in C moves it by 0.0023. Its bounds for `bg` and `bd` are 0.0075 and 0.0024. It cannot be much
   flatter. Next to black a step in contrast is a long way in lightness, and a grey of 250 needs a
   slope of at least 5.93 to keep its step (number 13). The formula has 7.44.

   What can be seen of it is small. One byte more in the source moves `bg` by at most 3 bytes, and
   the contrast of the two results stays below 1.045. With the black preset it is 6 bytes and 1.058,
   and the test allows 6 and 1.06.

6. The roles return hue and alpha unchanged: 0 of 1 200 000 calls changed the hue. Test this on the
   OKLCH triple that the role returns, not on the bytes: the sRGB clip afterwards can move the hue
   of a result that lies outside sRGB.
7. `bg(bg(x)) == bg(x)`, up to a byte: 12 of the 400 000 colours move once more, by 1/255. The test
   allows 1 of 5000. `fg(fg(x))` differs from `fg(x)` by more than 1/255 for 194 of them (0.05%), by
   28 at most. Those are saturated colours that the first pass pushed outside sRGB, where the clip
   changes them. The test allows 0.1%.
8. The JavaScript result and the browser's result for the CSS form differ by at most 1/255 per
   channel (browser test, port of `js-vs-browser.mjs`). With every preset this is tested once more on
   the greys above 120 and on 3 tints of each.
9. Light text on a darker background keeps its contrast: `fg` never lowers lightness and `bg` never
   raises it. A strong green loses some chroma, and with it some luminance: 61 of 135 976 pairs lose
   more than 0.02, and 0.093 at most. The test allows 0.1, and more than 0.02 for 1 pair of 1000.
10. A grey line up to 4.5:1 has the contrast to the new ground that it had to white: off by 6.6% at
    most and by 2.1% on average with the default ground (10.8% and 2.1% with "oled", 5.3% and 2.4%
    with "soft", 7.9% and 3.8% with `A = 0.25`). Darker ones end between 4.2 and 5.8. Black lines
    with an alpha of 3 to 30% are off by 4.0% at most (11.8% with "oled"). The test allows 8%, and
    12% on black.
11. `bd` is never darker than `bg`, and has the same chroma and the same hue (0 exceptions).
    `bd(x) == bg(x)`, bit for bit, whenever the lightness of `bg` is at least the floor: 71.9% of
    all colours, 82.4% of those with a chroma of 0.1 or more. Output lightness of `bd`: 0.193 to
    0.62.
12. With an alpha of up to 30%, also written as a hex byte, `bg(x) == x` for every colour and
    `bd(x) == x` for a light one.
13. A grey from 255 to 221 stands out from the new ground as it stood out from white: the contrast
    is at most 0.03 lower and less than 0.12 higher. From white on, a darker grey never comes out
    darker than the one before it, up to the grey that stays.
14. With another ground a vivid colour and a dark grey come out as with the default one, bit for bit
    (`#0d6efd`, `#ff9900`, `#dc3545`, `#505050`).
15. Of the random pairs with a contrast of at least 4.5 at most 12% end below 4.5, with "contrast"
    at most 3%. None ends below 2.9, and at most 1 of 1000 below 3. No preset gives a pair that ends
    below 4.5 less than the default one does. The lightest ground of the popup does (`A = 0.25`): for
    about 1 pair of 1200, by 0.24 at most. What a larger sample shows is in section 8.

## 8. Contrast behaviour (measured, not guaranteed)

The transforms treat each colour alone. They cannot know which text sits on which background, so
contrast between an arbitrary pair is not guaranteed. What was measured:

**Random pairs.** 60 000 random colour pairs that had a contrast of at least 4.5 before, from
`research/spike/contrast-study.mjs`:

| Parameters                           | below 4.5 after | below 3 after | worst after |
| ------------------------------------ | --------------- | ------------- | ----------- |
| `M 0.8, S 0.45` (first spike values) | 36.7%           | 10.0%         | not noted   |
| `M 0.5, S 0.45`                      | 24.0%           | 1.4%          | not noted   |
| `M 0.5, S 0.3` (**defaults**)        | 10.6%           | 0%            | 3.14        |
| `M 0.3, S 0.3` (preset "contrast")   | 2.1%            | 0%            | 3.85        |
| `A 0.22`, others default ("soft")    | 10.6%           | 0%            | 3.14        |
| `A 0`, others default ("oled")       | 10.6%           | 0%            | 3.14        |

As long as every fill moved with the ground, 2 of these rows were other ones. "oled" was at 0%,
because its vivid fills were nearly black. "soft" was at 21.6% and 1.1%, with 2.72 as the worst.

These 60 000 pairs are only 739 different ones, because the generator of `research/` repeats itself
(PITFALLS.md P112). With 2 even generators and 400 000 pairs each (29.12.2026) default, "oled" and
"soft" are at 9.4% and 9.5%, with 5 and 4 pairs below 3 and 2.96 as the worst: `rgb(152, 11, 45)` on
`rgb(7, 221, 18)`, 4.69 before. "contrast" is at 1.9%, with none below 3 and 3.58 as the worst. So
0% below 3 is true for the sample and not for every pair. The test of number 15 has an even
generator since then. With 4 seeds it came to 8.9 to 9.5%, with "contrast" 1.8 to 1.9%, and 0 to 2
of about 24 000 pairs below 3, with 2.92 as the worst.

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

**The presets on the test pages** (`node harness/score.mjs --as=<preset>`, 29.12.2026). Texts below
4.5 / below 3 / worse than min(original, 4.5). One 0 stands for 3 of them:

|                 | F02       | F03       | F04   | F05/v3 | F05/v4    | F06   | F07 | F10       |
| --------------- | --------- | --------- | ----- | ------ | --------- | ----- | --- | --------- |
| original page   | 1 / 1     | 16 / 1    | 5 / 0 | 1 / 0  | 2 / 0     | 1 / 0 | 0   | 15 / 5    |
| default, "oled" | 1 / 1 / 0 | 1 / 1 / 0 | 0     | 0      | 0         | 0     | 0   | 5 / 0 / 4 |
| "soft"          | 1 / 1 / 0 | 2 / 1 / 0 | 0     | 0      | 0         | 0     | 0   | 5 / 0 / 4 |
| "contrast"      | 1 / 1 / 0 | 2 / 1 / 0 | 0     | 0      | 1 / 0 / 0 | 0     | 0   | 3 / 0 / 1 |

All of these pages pass. As long as its fills moved with the ground, "soft" failed 2 of them: F10
with 9 / 1 / 6, and F07, where a dark tick on blue had 2.69.

Common pairs with the defaults (contrast before, after): black on white 21.00, 15.29. Bootstrap
body text on its light grey 14.63, 11.21. Muted grey on white 4.69, 8.82. Link blue on white 4.50,
8.16. White on Bootstrap primary 4.50, 5.11. Black on amber 12.88, 8.87. Black on pure red 5.25,
4.55.

### The pair rule (measured, not built)

When one style rule declares both `color` and `background-color` as literals, the pair is known and
could be repaired at rewrite time:

```
b' = bg(b)    f' = fg(f)    want = min(contrast(f, b), 4.5)
if contrast(f', b') >= want: done
else raise the lightness of f' in steps of 0.025 (reduce chroma as it nears 1) until contrast >= want
```

It was built as a patch on 29.12.2026, measured and taken out again (DECISIONS.md D67). Pages do not
write the pairs that it repairs:

| Where                                 | rules with both colours | changed by it              |
| ------------------------------------- | ----------------------- | -------------------------- |
| test pages                            | 260                     | 2, both in F10             |
| 19 real pages                         | 1014                    | 0                          |
| 18 CSS frameworks                     | 2651                    | 5, all of them in AdminLTE |
| random pairs with 4.5 or more, before | 7178                    | 10.3%                      |

On 6 of the real pages (14 465 texts) not one text changed. It costs 528 bytes of the engine. What
people write, white on a brand colour or dark text on a tint, is right by the formulas, and the
common case is out of its reach: the text in one rule and the ground in another, or a variable.

## 9. Test vectors

Machine readable: `tests/unit/color/vectors.json`, 41 inputs in 3 roles, with the parameters and the
CSS forms. The file is a snapshot of what the code answers. After a wanted change of the colour
maths it is written again:

```
pnpm exec vitest run tests/unit/color/vectors.test.ts -u
```

`-u` has to be last: in front of the path it takes the path for its own value, and the whole test
suite runs and writes. Read the diff line by line. Never edit the file by hand, and never write it
again to get rid of a red test. That the values are right is what the invariants (section 7) and the
browser test are for.

`research/spike/vectors.json` is history: it holds the answers of the reference engine, which has
neither the lines for pale greys nor the rule for faint colours, and another `bd`. Extract:

| Input                       | bg                      | fg                         | bd                      |
| --------------------------- | ----------------------- | -------------------------- | ----------------------- |
| `#ffffff`                   | `rgb(18, 18, 18)`       | `rgb(255, 255, 255)`       | `rgb(22, 22, 22)`       |
| `#000000`                   | `rgb(0, 0, 0)`          | `rgb(232, 232, 232)`       | `rgb(134, 134, 134)`    |
| `#f8f9fa`                   | `rgb(24, 25, 25)`       | `rgb(248, 249, 250)`       | `rgb(25, 25, 26)`       |
| `#dee2e6`                   | `rgb(41, 43, 46)`       | `rgb(222, 226, 230)`       | `rgb(41, 43, 46)`       |
| `#6c757d`                   | `rgb(80, 88, 95)`       | `rgb(170, 179, 188)`       | `rgb(116, 124, 131)`    |
| `#212529`                   | `rgb(33, 37, 41)`       | `rgb(201, 207, 212)`       | `rgb(130, 135, 140)`    |
| `#808080`                   | `rgb(81, 81, 81)`       | `rgb(174, 174, 174)`       | `rgb(116, 116, 116)`    |
| `#f5f0e6`                   | `rgb(37, 34, 28)`       | `rgb(245, 240, 230)`       | `rgb(37, 34, 28)`       |
| `#ffff00`                   | `rgb(56, 49, 0)`        | `rgb(255, 255, 0)`         | `rgb(56, 49, 0)`        |
| `#ffc107`                   | `rgb(94, 50, 0)`        | `rgb(255, 193, 7)`         | `rgb(94, 50, 0)`        |
| `#ff0000`                   | `rgb(211, 0, 0)`        | `rgb(255, 124, 106)`       | `rgb(211, 0, 0)`        |
| `#198754`                   | `rgb(12, 122, 74)`      | `rgb(104, 202, 147)`       | `rgb(12, 122, 74)`      |
| `#0000ee`                   | `rgb(0, 0, 238)`        | `rgb(134, 186, 255)`       | `rgb(1, 62, 255)`       |
| `#0d6efd`                   | `rgb(4, 101, 239)`      | `rgb(109, 174, 255)`       | `rgb(4, 101, 239)`      |
| `#6366f1`                   | `rgb(86, 87, 217)`      | `rgb(150, 162, 255)`       | `rgb(86, 87, 217)`      |
| `#101418`                   | `rgb(16, 20, 24)`       | `rgb(208, 214, 220)`       | `rgb(129, 135, 140)`    |
| `rgba(255, 255, 255, 0.8)`  | `rgba(18, 18, 18, 0.8)` | `rgba(255, 255, 255, 0.8)` | `rgba(22, 22, 22, 0.8)` |
| `oklch(0.637 0.237 25.331)` | `rgb(196, 4, 30)`       | `rgb(255, 121, 114)`       | `rgb(196, 4, 30)`       |

## 10. Tuning

The defaults were chosen with the measurements of section 8 and checked by eye on 8 real pages
(`research/evidence/`). Rules for changing them:

- Change parameters only with the tuning tool (TESTING.md, "Tuning"), which shows the contrast table
  and a side by side picture for each candidate. Never by feel. The tool takes its rules from the
  reference engine and its colours from `src/core/color`.
- The invariants of section 7 must still pass. The vectors are written again in the same commit
  (section 9).
- The dial for "vivid backgrounds are too loud or text on them is hard to read" is `M` (lower is
  darker and safer, see the table in section 8). The dial for "secondary text is too bright or too
  dim" is `S`.

Known things to look at, in this order:

1. Lines in dark sections. A `#333` line in a dark part of a page becomes `rgb(134, 134, 134)`
   whenever the line rules do not catch it first (REWRITE-RULES.md R47: a line on a surface that
   stays is kept, but only when that surface is found in the same sheet). It is not the usual case:
   on 19 real pages the lines on dark parts that the lookup did not find made 409 of 332 932 px, and
   all of them were near white ones.
2. Presets: "default" as above, "oled" with `A = 0`, "soft" with `A = 0.22`, "contrast" with
   `M = 0.3` (`PRESETS` in `roles.ts`, chosen in the popup and on the options page). They were
   checked on F10 and on the form pages (section 8). One thing is left: a strong button keeps the
   colour of the page (REWRITE-RULES.md R72), whatever the preset is. With "contrast" white text on
   `#007bff` stays at 3.98 for that reason, where the darker fill of the preset would give 6.6.
3. A tint for neutrals (Dark Reader's warm look) is not in v1. It needs the OKLab form of the CSS
   expression, see DECISIONS.md, "Later".
4. Solved (`09b92f9`): a line that is drawn with a shadow, `box-shadow: 0 0 0 1px rgb(0 0 0 / .1)`,
   the edge of cards and buttons in some frameworks, gets the role `bd` like any other line
   (REWRITE-RULES.md R28). Contrast on the page, before and now: 5% black 1.12, 1.01, 1.10; 10%
   black 1.25, 1.01, 1.23; black 21, 1.12, 5.15.
5. A white knob on a light grey track (REWRITE-RULES.md, limit L13): both colours are backgrounds,
   both get dark, and the pair goes from 1.61 to 1.48. Before the lines for pale greys it was 1.27.
   No number of these roles can turn the knob into a light one. It needs a rule of its own.
6. Tried and not built: when the surface lookup of R48 finds nothing, take the background that the
   same sheet gives to `body`, `html` or `:root`. It is 50 bytes. The numbers of 7 test pages stayed
   the same, and of 743 borders on 6 real pages none got another colour (29.12.2026, DECISIONS.md
   D67). What it was meant for is done by the detection of dark pages, and a white line on a white
   page is unseen with the lines of today.

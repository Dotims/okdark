# Rewrite rules

How one page style sheet becomes one mirror sheet. Every rule here is implemented in
`research/spike/ref-engine.js` and proven by `research/spike/mechanisms.mjs` (118 checks, listed in
section 12) unless it is marked **designed**.

Rule ids (R1, R2, ...) are stable. Tests and commits refer to them.

## 1. Output shape

- **R1** A mirror rule has the same selector text and sits inside the same at-rules as its
  original. Importance is copied. Property order inside a block does not matter.
- **R2** A mirror rule contains only the properties listed in section 2, plus companion custom
  properties (section 5) and the two helper properties of section 7.
- **R3** Every declaration of a tracked property is mirrored, even when the value does not change
  (`color: inherit`, `background-color: transparent`, a dark colour that maps to itself).
  Dropping "unchanged" declarations breaks the cascade proof of ARCHITECTURE.md, section 1.
- **R4** Never emit a shorthand. `background: X` in the mirror would reset `background-position`,
  `background-size` and `background-repeat` that another page rule set, and break sprites
  (check T6). Only the colour bearing longhands are emitted.
- **R5** A style rule whose block yields no mirror declarations and no nested output is omitted.

## 2. Properties and roles

| Role | Pure colour longhands (value is one colour)                                                                                                                                                                                              |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bg` | `background-color`, `accent-color`                                                                                                                                                                                                       |
| `fg` | `color`, `-webkit-text-fill-color`, `-webkit-text-stroke-color`, `caret-color`, `text-decoration-color`, `text-emphasis-color`, `fill`, `stroke`, `stop-color`, `flood-color`, `lighting-color`                                          |
| `bd` | `border-top-color`, `border-right-color`, `border-bottom-color`, `border-left-color`, `border-block-start-color`, `border-block-end-color`, `border-inline-start-color`, `border-inline-end-color`, `outline-color`, `column-rule-color` |

| Role | Structured longhands (colours inside a larger value)                                |
| ---- | ----------------------------------------------------------------------------------- |
| `bg` | `background-image` (gradient stops), `box-shadow`, `text-shadow`, `scrollbar-color` |

Special: `color-scheme` (R30), `background-clip` (R27).

The tables give the default role. Two properties are looked at more closely before it is used:

- a border, outline or column rule colour is a **line colour**: what the line is drawn on can make
  it `bg`, `fg` or leave it unchanged (section 16, R47);
- `background-color` is ink behind a mask (R46) and a line colour on a thin shape (R49).

Never touched: `filter`, `backdrop-filter`, `mask*`, `content`, `border-image*`, `opacity`,
`mix-blend-mode`, and every non colour property. (`mask-image`, `width`, `height`, `transform` and
`rotate` are read by R46, R47 and R49. They are never written.)

CSSOM expands literal shorthands, so `border: 1px solid #ddd` is seen as its longhands and needs no
special code. Shorthands that contain `var()` are the exception (section 6).

## 3. Colour tokens

- **R6** Kept as is, in every position: `transparent`, `currentcolor`, `inherit`, `initial`,
  `unset`, `revert`, `revert-layer`, `none`, `auto`, and the system colours of COLOR.md section 6.
  If the whole value of a pure longhand is one of these, the declaration is copied unchanged.
  One exception: `currentColor` inside the SVG of a `data:` URL is black and is replaced (R45).
- **R7** A literal (COLOR.md section 6) is replaced by its transformed `rgb()` or `rgba()` text.
- **R8** Any other colour function (`lab`, `lch`, `color`, `color-mix`, `light-dark`,
  `contrast-color`, or a literal syntax that contains `var()` or `calc()`) is wrapped as a whole in
  the CSS form of its role: `oklch(from <the function text> ...)`.
- **R9** Fast path for `rgb(R G B / var(--a))` and `rgba(R, G, B, var(--a))` with literal channels
  (Tailwind 3 pattern): transform the three channels as a literal and keep the alpha variable:
  `rgb(R' G' B' / var(--a))`. This avoids one relative colour computation per use (check T9).
- **R10** The scanner skips quoted strings and the inside of `url(...)`, with one exception: an
  SVG in a `data:` URL is recoloured as a whole token (R45). A `#` is a colour only when
  followed by exactly 3, 4, 6 or 8 hex digits and then a non identifier character. An identifier is
  a colour only if it is in the named colour table and not in the R6 list. Identifiers that start
  with `--` are never colours. A backslash and the character after it are one unit, inside and
  outside strings, and an identifier with an escape in it is never a colour (R53).
- **R11** `url(...)` values are made absolute against the style sheet's own URL (for inline
  `<style>` and `style=""`: the document base URL, `document.baseURI`, which respects `<base>`),
  because a constructed sheet has no base URL of its own. `data:` URLs and `#fragment` references
  are not made absolute (an SVG `data:` URL can still be recoloured, R45). How the token is read
  and written back: R54. (The reference engine uses `location.href` for the inline case. That is
  wrong on pages with a `<base>` element. Fixture F57.)

## 4. `var()` uses

Two rewriting modes:

- **pure**: the value of a pure colour longhand.
- **struct**: everything else (structured longhands, custom property values, fallbacks).

Let `S` be the role suffix: `--dmbg`, `--dmfg`, `--dmbd`.

- **R12 pure, top level.** `var(--x)` or `var(--x, fallback)` becomes
  `var(--x<S>, <CSS form>(var(--x, fallback)))`.
  The companion is used when the definition is known to us. Otherwise the browser transforms
  whatever the variable holds. The fallback is not rewritten, because the CSS form transforms the
  final colour.
- **R13 struct.** `var(--x)` becomes `var(--x<S>, var(--x))`, and `var(--x, fallback)` becomes
  `var(--x<S>, var(--x, <fallback rewritten in struct mode>))`.
  If no companion exists the original value is used unchanged (it may be a length, not a colour).
- **R14 `background-image`, top level `var()`.** `var(--x)` becomes
  `var(--x--dmbgi, var(--x--dmbg, var(--x)))`. See R19 for what `--dmbgi` holds.
- **R15** `var()` nested inside a colour function is covered by R8: the function is wrapped as a
  whole. `var()` nested inside any other function (`calc`, `linear-gradient`, ...) is rewritten by
  R13 in place.
- **R16** Names that contain `--dm` are ours and are never rewritten.

## 5. Custom property definitions (companions)

For each declaration `--x: V` (also `@property --x { initial-value: V }`, R36):

- **R17** Rewrite `V` in struct mode once per role. If no role changed anything (no colour token,
  no `var()`), emit nothing. Otherwise emit `--x--dmbg`, `--x--dmfg`, `--x--dmbd` with the three
  results. Importance is copied.
- **R18** If `V` is exactly one `var(--y)` or `var(--y, ...)` token, also emit
  `--x--dmbgc: var(--y--dmbgc)`, `--x--dmbgi: var(--y--dmbgi)`, `--x--dmbdc: var(--y--dmbdc)` so
  that alias chains keep working (check T25).
- **R19** If `V` has more than one token or more than one comma separated layer:
  - if any layer holds an image token (`url`, `image`, `image-set`, `cross-fade`, `element`,
    `paint`, any gradient function), emit `--x--dmbgi` = for each layer its image token rewritten in
    struct mode with role `bg`, or `none` for a layer without one, joined by `, `;
  - if the last layer holds a colour token, emit `--x--dmbgc` = that colour as `bg`, and, when there
    is exactly one layer, `--x--dmbdc` = that colour as `bd`.

Why three flavours: a variable holding `#fff` may be used as a background in one rule and as text in
another. Why the extra ones: a variable may hold a whole shorthand value
(`--card: #fff url(x.png) no-repeat`, `--line: 1px solid #ddd`) and the mirror needs its colour and
its image separately.

Companions are literals wherever the definition was literal. That keeps computed colours in
`rgb()` form for page scripts (check "literal companion keeps rgb() serialisation") and keeps
variable changes cheap (DECISIONS.md, D6).

## 6. Shorthands that contain `var()`

A shorthand whose value contains `var()` cannot be expanded when the sheet is parsed. CSSOM then
reports each of its longhands with an empty value. We call those longhands **pending**. The
shorthand text itself is available through `style.getPropertyValue('<shorthand>')`.

Handled shorthands: `background`, `border`, `border-color`, `border-top`, `border-right`,
`border-bottom`, `border-left`, `border-block`, `border-inline`, `border-block-color`,
`border-inline-color`, `border-block-start`, `border-block-end`, `border-inline-start`,
`border-inline-end`, `outline`, `column-rule`, `text-decoration`, `-webkit-text-stroke`,
`text-emphasis`.

- **R20** Emit only longhands that are still pending in that block. A longhand that the block
  declares explicitly after the shorthand is handled by the normal rules (check T35).

`background` (split the value by top level commas into layers, the last layer by spaces into
tokens):

- **R21 colour.** If `background-color` is pending: the last literal colour token of the last layer,
  as `bg`. If there is none, the last top level `var()` token `V` of that layer: when it is the only
  token of the whole value, `var(--x--dmbgc, var(--x--dmbg, <CSS form bg>(V)))`, otherwise
  `var(--x--dmbg, <CSS form bg>(V))`. If neither exists, emit nothing.
- **R22 image.** If `background-image` is pending:
  - the value is one `var()` token: `var(--x--dmbgi, var(--x--dmbg, <the original token>))`;
  - otherwise, only when at least one layer has a gradient or an SVG in a `data:` URL (R45)
    **and** no layer has a `var()` token without an image token: for each layer its image token
    rewritten (struct, `bg`) or `none`, joined by `, `. In all other cases emit nothing, the
    original image stays.

Why R22 is careful: if a layer is `var(--img) no-repeat`, we cannot know whether `--img` holds an
image, and writing `none` for it would delete a picture.

Border family, `outline`, `column-rule` (role `bd`, or the role that R47 gives a line colour),
`text-decoration`, `-webkit-text-stroke`, `text-emphasis` (role `fg`):

- **R23** `border-color`, `border-block-color`, `border-inline-color` hold 1 to 4 colours. Rewrite
  each as a pure colour (each token gets its own R47 decision) and assign them to sides the way CSS
  does (1 value: all, 2: vertical and horizontal, 3: top, horizontal, bottom, 4: top, right,
  bottom, left).
- **R24** The others: the last literal colour token as a pure colour of the role. If there is none,
  the last top level `var()` token: when it is the only token, for the border family
  `var(--x--dmbdc, var(--x--dmbd, <CSS form bd>(V)))`, otherwise `var(--x<S>, <CSS form>(V))`.
  Emit the result for each pending target longhand.
  For the `bd` shorthands the role of a literal token, and of a `var()` token that stands beside
  other tokens (`border: 1px solid var(--c)`), is decided by R47 first: `bg` or `fg` gives
  `var(--c--dmbg, <CSS form bg>(V))` or the `fg` twin, a kept line copies the token. A `var()` that
  is the whole value keeps the `--dmbdc` form above: the walker cannot see the colour inside it.

An honest limit of R21 and R24: when the last `var()` of `border: 1px solid var(--w)` is not a
colour, the wrapped value is invalid at computed-value time and the longhand falls back to its
initial value (`currentcolor` for borders, `transparent` for `background-color`). For borders that
equals what the browser would show for an invalid colour. For backgrounds it can remove a colour
when the last variable held, for example, a position. No real page in the spike hit this.

### Lost shorthands

- **R25** If a block has `background: ... var(...) ...` (or another handled shorthand with `var()`)
  **followed by one of its longhands**, Chrome's CSSOM returns nothing for the shorthand: not
  through `getPropertyValue`, not through `cssText`, not through the Typed OM
  (`research/spike/lost-shorthand.mjs`). Real example, Wikipedia:
  `background: linear-gradient(..., var(--background-color-base, #fff)); background-repeat: no-repeat`.
  The text is recovered from the style sheet **source**:
  1. Make a copy of the source in which comments, the inside of strings, the inside of bare
     `url()` and escapes are blanked, with every offset kept (R50, kind 5). A `;` or `}` inside a
     string then ends nothing, and text inside a string is no declaration. Find declarations in
     that copy with the regular expression
     `(^|[;{}\s])(background|border(-(top|right|bottom|left|block|inline|block-start|block-end|inline-start|inline-end|color|block-color|inline-color))?|outline|column-rule|text-decoration|-webkit-text-stroke|text-emphasis)\s*:\s*([^;{}]*var\([^;{}]*)`.
  2. For each hit walk back, in the copy, to the `{` that opens its block and take the prelude
     before it from the original text. Skip preludes that start with `@`.
  3. Canonicalise the prelude the way the browser does: `tmp.replaceSync(prelude + '{}')` on a
     scratch `CSSStyleSheet`, then read `tmp.cssRules[0].selectorText`.
  4. Cut the value from the original text at the offsets of the hit and remove comments from it.
     Drop the hit unless the value is closed: `closed(value, true)` of R55 (checks T49, T49b).
  5. Index `{ prop, value, important }` by that canonical selector text.

  When a style rule has pending longhands that no readable shorthand explains, look its
  `selectorText` up in the index and feed the entries into R20 to R24. An entry is used only if
  `CSS.supports(property, value)` is true: the browser itself must accept the text as that
  declaration, so a declaration that it refused on the page is never recovered (check T52). Ask
  at this point of use and keep the answer on the entry. Asking for every hit of the scan was
  slow (PITFALLS.md P52). What the entries produce is checked again when it is written, like
  every declaration (R55).

- Source text comes from `<style>.textContent` (available at once), from the service worker fetch
  for cross-origin sheets, and for same-origin `<link>` sheets from a fetch of their URL (late, see
  RUNTIME.md, "Late fix-up"). Constructed sheets have no source text: there the pending longhands
  stay unmirrored and the sheet is counted in coverage as `lost` (limit L4).
- Known imprecision: the index is keyed by selector only, so the same selector in two at-rule
  contexts shares its entries, and a nested rule (`&`) is looked up by its own selector text. Both
  are acceptable because R20 only ever fills longhands that are pending in the block at hand.

## 7. Gradients and gradient text

- **R26** `background-image` with any colour token or `var()`: rewrite in struct mode with role
  `bg`. `url()` layers are kept (made absolute, or recoloured when they are SVG icons in a `data:`
  URL, R45). A value without colours is still mirrored (R3).
- **R27** Text painted with a gradient (`background-clip: text` plus transparent text fill) needs
  ink colours, not background colours, and the clip is often declared in another rule than the
  gradient. Solution with two registered custom properties in the base sheet:

  ```css
  @property --dm-clip {
    syntax: '*';
    inherits: false;
  }
  @property --dm-g {
    syntax: '*';
    inherits: false;
  }
  ```
  - every mirrored gradient is emitted as two declarations:
    `--dm-g: var(--dm-clip) <gradient rewritten with role fg>;`
    `background-image: var(--dm-g, <gradient rewritten with role bg>);`
  - a block that declares `background-clip: text` or `-webkit-background-clip: text` gets
    `--dm-clip: ;` (empty value).

  On an element without the clip, `--dm-clip` is not set, `--dm-g` is invalid, and the fallback
  (the `bg` variant) is used. On an element with the clip, `--dm-g` is the `fg` variant.
  `inherits: false` stops both from leaking to children (checks T17, T17b, T17c).

## 8. Shadows

- **R28** `box-shadow` and `text-shadow` colours use role `bg`: a dark shadow stays dark, a light
  glow or inset highlight becomes dark (checks T10, T10b, T10c).

## 9. At-rules

| Rule                                                                                                         | Mirror                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **R29** `@media`                                                                                             | same condition. Skipped completely when the media list is print only: **every** query of the comma separated list starts with `print` or `only print` (per query: `/^\s*(only\s+)?print\b/i`). `@media not print` and `@media print, (min-width: 1px)` apply on screen and are mirrored (checks T19 to T19d)                                                                                                                                                                                          |
| **R30** `color-scheme: X`                                                                                    | `color-scheme: dark`. A CSS-wide keyword is copied instead, like every tracked declaration (R3): a later `color-scheme: inherit` of the page must still beat the mirror of an earlier `color-scheme: light` (checks T18, T18b)                                                                                                                                                                                                                                                                        |
| **R31** `@supports`, `@container`                                                                            | same condition text                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| **R32** `@layer name { }`                                                                                    | `@layer name { }`, which appends to the same layer. Statement form `@layer a, b;` is not copied                                                                                                                                                                                                                                                                                                                                                                                                       |
| **R33** `@scope (start) to (end)`                                                                            | same prelude (check T45). An `@scope` without a prelude is skipped and counted as `unscoped` (limit L2, check T45b)                                                                                                                                                                                                                                                                                                                                                                                   |
| **R34** `@starting-style`                                                                                    | same                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| **R35** nesting                                                                                              | nested style rules are emitted nested, with their own `selectorText`. `CSSNestedDeclarations` (bare declarations after a nested rule) are emitted in place                                                                                                                                                                                                                                                                                                                                            |
| **R36** `@property --x`                                                                                      | if `initial-value` yields companions (R17 to R19): `:root, :host { <companions> }`. `CSSPropertyRule.name` comes unescaped and is written escaped, and the initial value is raw text that is checked like any declaration (R55, check T53)                                                                                                                                                                                                                                                            |
| **R37** `@keyframes`                                                                                         | if any keyframe has a colour declaration: emit the whole `@keyframes <name>` again, each keyframe with its original declarations plus the mirrored ones. The later definition of the same name replaces the page's. The original declarations come from the keyframe's `style.cssText`, which is raw text: it is split with `declList()` and every declaration is checked on its own, so one that ends open is left out and the others stay. The name is written with `CSS.escape()` (R55, check T55) |
| **R38** `@import`                                                                                            | the imported sheet is walked in place, wrapped in the import's `@layer`, `@supports` and `@media` conditions, with URLs resolved against the imported sheet. Each wrapper is a block of R55                                                                                                                                                                                                                                                                                                           |
| **R39** `@namespace`                                                                                         | copied to the top of the mirror when its text is closed (R55)                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| **R40** `@font-face`, `@page`, `@counter-style`, `@font-feature-values`, `@view-transition`, `@position-try` | ignored                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

A `<style media="...">`, `<link media="...">` or sheet with a `media` list: the whole mirror is
wrapped in `@media <that list>`, and dropped if it is print only. "Print only" is always the test
of R29, also for the media of an `@import` and in the surface index of R48. An earlier version
asked "contains `print`, and neither `screen` nor `all`", which wrongly dropped `not print`
(PITFALLS.md P35). A disabled sheet has no mirror.

Every sheet we adopt (curtain, base, attributes, mirrors, inline) is created with
`new CSSStyleSheet({ media: 'screen' })`, so printing uses the page's original colours (check
T31).

## 10. Base sheet

First of our sheets in the document (not repeated in shadow roots):

```css
:root {
  color-scheme: dark !important;
}
@property --dm-clip {
  syntax: '*';
  inherits: false;
}
@property --dm-g {
  syntax: '*';
  inherits: false;
}
:where(:root) {
  fill: currentColor;
}
```

- `color-scheme: dark` switches native form controls, scrollbars, system colours, the default
  canvas and `light-dark()` to dark. This single rule is what fixes plain inputs, checkboxes,
  radios, selects and buttons that the page did not style.
- `fill: currentColor` at zero specificity: SVG shapes without any fill are black by default and
  would vanish. `fill` is inherited, so this makes them follow the text colour. Explicit
  `fill="none"`, fill attributes and inherited fills still win (4 checks T16).

## 11. Inline styles and presentational attributes

- **R41 inline `style=""`.** For each distinct attribute text that mentions a colour property, run
  the block rules on `element.style` and emit
  `:where([style="<exact attribute text>"]) { <declarations, all !important> }`. The attribute
  text is written with `cssString()` (R51), never pasted: a form feed in it would otherwise end
  the string (check T46). An attribute text with U+0000 or half a surrogate pair gets no rule
  (R51). `!important` is needed to beat the inline declaration, which is not
  important itself. The `:where()` keeps the specificity at zero, so every mirrored page rule with
  `!important` and a specificity above zero still wins, as it does on the page:
  `.x { color: red !important }` beats an inline `color` (check T14c). With a bare
  `[style="..."]`, specificity (0,1,0), our later rule won that tie (PITFALLS.md P36). One tie
  remains: a page rule with `!important` and zero specificity (`*`, `:where()`) loses to ours,
  because ours comes later (rare). One rule serves every element with the same text.
- **R42 presentational attributes.** `bgcolor` (any element) gives `background-color` as `bg`;
  `body[text]` gives `color` as `fg`; `font[color]` gives `color` as `fg`; inside `svg`: `fill`,
  `stroke`, `stop-color` as `fg`. Emitted as `:where([attr="value"]) { ... }`, the value written
  with `cssString()` (R51, check T46c). The rule has zero specificity like the attribute itself,
  and sits in a sheet placed **before** the mirrors so that the mirror of any unlayered page rule
  still overrides it. A page rule inside a cascade layer does not: unlayered beats layered (limit
  L15).
- Limits and the runtime side (changes, cost caps): RUNTIME.md, "Inline styles".

### SVG pictures (designed, not in the reference engine)

The reference engine treats every SVG paint as ink (`fg`). That is right for icons and wrong for
pictures: in a chart with a white background rect and black bars, the bars turn light and the rect
stays white. Two rules to try in M4, each kept only if fixture F26 proves it:

- **R43 background rect.** A `rect` that is the first painted child of an `svg` (or of its first
  `g`) and whose `width` and `height` are `100%` or equal the `viewBox` size is a background. Its
  fill uses role `bg`. The rule names the rect by its own attribute values, for example
  `:where(svg > rect[fill="#fff"][width="100%"][height="100%"])`.
- **R44 pictures are left alone.** An `svg` with more than 3 distinct paint values (attributes and
  inline styles) and a rendered box above 64 px is a picture, like an `img`: no attribute rules for
  it. To make that possible without marking elements, attribute rules for SVG are emitted per
  `svg` signature (its `viewBox`, `width`, `height` and `class` attribute values) instead of for all
  `svg` elements, and only for icons.

Paints set by page CSS rules (`.icon { fill: #333 }`) always go through the normal mirror.

## 12. Acceptance: the mechanism checks

`research/spike/mechanisms.html` plus `mechanisms.mjs` are the answer key for M2. Port them into
`tests/browser/` and keep the names:

T1 literal background, text, border. T2 variable as background and as text, literal companion keeps
`rgb()` serialisation. T3 `background: var(colour)`. T3b `background: var(gradient)` stops, colour
stays transparent. T4 `background: var(colour + image)` colour and image. T5
`background: var(image only)`. T6 sprite position not reset. T7 gradient with variable stop. T8
`rgb(var(--triplet) / .5)`. T9 Tailwind alpha variable and its fast path. T10 inset white shadow,
T10b dark shadow untouched, T10c shadow from variable. T11 keyframes. T12 cascade layers. T13
`!important` order. T14 inline style background and text, T14c a page rule with `!important` still
beats the inline style. T15 `bgcolor`. T16 SVG default fill, `fill="none"`, inherited fill, fill
attribute black and white. T17 gradient text, T17b plain gradient, T17c no leak to children. T18
`color-scheme: light` flipped, T18b `color-scheme: inherit` is copied, so it still beats an earlier
mirrored value. T19 print rules skipped, T19b `@media not print` is mirrored, T19c a media list with
one screen query is mirrored, T19d `@media only print` is skipped. T20 dark colours untouched. T21
nesting, T21b `@supports` and `@container`. T22 `@property` initial value. T23
`border: 1px solid var()`, T23b `border: var(whole shorthand)`. T24 `transparent` kept. T25 alias
chain, alias keeps `rgb()`. T26 `background: var() no-repeat`. T27 `oklch()` and `hsl()` literals.
T28 `color-mix()` with variable. T29 `var()` fallback only. T30 no DOM changes. T31 printing keeps
original colours. T32 to T35 lost shorthand recovery (gradient, border, background, explicit
longhand not overridden, other sides recovered).

Icons (section 15): T36 data URI SVG: dark arrow becomes light, arrow position kept, background
under the arrow. T36b white check mark stays white. T36c base64 SVG held by a variable. T36d data
URI SVG with more than 3 colours is left alone. T36e data URI SVG without any paint gets a light
fill on its root. T36f `currentColor` inside a data URI SVG is black, so it becomes light. T36g
data URI icon inside a `var()` background shorthand, colour of that shorthand, position of that
shorthand kept. T36h data URI SVG more than 3 times wider than high is left alone. T36i dark badge
with a white glyph: the badge becomes light, the glyph dark. T36j a translucent dark paint does not
flip the white glyph. T36k white plate with a glyph that names no paint: plate dark, glyph light.
T36l paints inside a mask stay, and no fill is added to the root. T37 mask icon: background colour
is ink, T37b same colour without a mask stays a background.

Line colours (section 16): T38 border equal to the own background continues it, T38b border equal
to the own text colour is ink, T38c border on an own background that stays is kept, T38d the same
selector with a background in another block is the own background. T39 rotated border (tick,
chevron) is ink, T39b the same border without rotation is a border, T39c rotated box with its own
background keeps a border. T40 arrow of `::after` equals a black bubble, T40b equals a white
bubble, T40c surface found without the trailing pseudo-class. T41 line and dot inside a surface
that stays are kept, T41b line inside a surface that flips is a border, T41c a background inside a
feature query does not define the surface. T42 thin shape: background is a line, T42b the same
colour on a tall box is a background, T42c thin shape that repeats its text colour is still a
line. T43 vivid border equals a vivid fill, vivid border role equals background role. T44 variable
named as a background continues a surface, T44b any other variable is a border.

Scope (section 9): T45 `@scope` with a prelude is mirrored, T45b `@scope` without a prelude is not
mirrored and is counted (limit L2).

Output safety (section 17): T46 an inline style with a form feed gets its rule and adds no rule of
its own, T46b an inline style with a carriage return gets its rule, T46c a presentational attribute
with a form feed gets its rule. T47 `url()` with an escaped quote stays one string: the rule after
it is mirrored, T47b the argument of `url()` is unescaped before it is resolved. T48 an escaped
space at the end of a custom property stays whole. T49 text inside a string is never read as a lost
declaration, T49b a lost declaration is written only when its text is whole. T50 a custom property
name is written escaped. T51 raw text that ends open is not written and is counted: the page ends
with `unclosed` 4, one each for T51, T54, T55 and T56. T52 a declaration the browser refused is
never recovered from the source. T53 the name of a registered property is written escaped. T54 a
value that ends open inside `env()` is not written: the next inline rule is mirrored. T55 a
keyframe whose last declaration ends open keeps its closed declarations. T56 a `<!--` before
`url(` is a token of its own: text that ends open behind it is not written.

118 checks in all: several ids hold more than one.

## 13. Template format (designed)

The reference engine emits final CSS text. Production must emit a **template**: the same text with
colour slots left open, so that a parameter change or a cached sheet needs no CSSOM walk.

Four slot kinds, written with control characters that cannot survive in CSSOM text:

```
\x01 L <role> \x02 <colour source text> \x03                      literal        (R7)
\x01 A <role> \x02 <"R G B" source> \x02 <alpha var text> \x03    literal + alpha var (R9)
\x01 D <role> \x02 <expression text> \x03                         dynamic, wrapped in the CSS form (R8, R12)
\x01 U <role> \x02 <colour source text> \x03                      literal inside a data URL (R45)
```

A `U` slot is rendered like `L` and then passed through `encodeURIComponent`, because it sits
inside the percent-encoded SVG of R45. The SVG text around the slots is encoded at walk time. The
ink of black that R45 writes for `currentColor` and for the root `fill` is a `U` slot with the
source `#000`. A `U` slot carries role `f`, or `b` for a pale paint that the inner contrast rule
of R45 flipped.

`<role>` is one character: `b`, `f`, `d`. Slots never nest. If a source text contains one of the
three control characters, that declaration is emitted without slots through the direct path and the
sheet is marked as not cacheable.

`render(template, params)` is one pass that replaces each slot (regular expression with a memo per
slot text). It lives in the core library and is the only place that calls the role transforms at
run time.

A template is plain data: `{ v: 1, text: string, stats }`, where `stats` is
`{ rules, mirrored, literal, dynamic, lost, unscoped, unclosed, asked }`.
`unclosed` counts the declarations and blocks that the writers of R55 refused, `asked` the
questions they put to the parser (R52). (The reference engine also counts line decisions as
`lineBg`, `lineFg`, `lineKeep`. Keep them in `stats` through M2: they make the differential test
readable.)

The writers of R55 check a declaration as it will be written: the walker renders the declaration
with the current parameters and checks that text. The verdict does not depend on the parameters,
because they change only numbers inside our own text, so a parameter change needs no new check. A
prelude holds no slot and is checked as it is. A cached template was judged by the parser of the
browser that built it, so a cache record is bound to the browser's major version as well as to
the build: a record from another version is not used (RUNTIME.md, section 12).

The decisions of sections 15 and 16 are made at walk time and frozen into the template: a line that
became `bg`, `fg` or `bd` is an ordinary slot with that role character, a kept line is plain text
without a slot. This works because none of those rules reads a parameter (the "stays" test has
fixed numbers for exactly this reason) and because the surface lookup of R48 reads only the sheet
that is being walked. A template stays a function of one sheet's text, which is what the cache
keys on (RUNTIME.md, section 12).

## 14. Known limits

| Id  | Limit                                                                                                                                                                                          | Effect                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Plan                                                                                |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| L1  | anonymous `@layer { }` and anonymous layered imports cannot be reopened                                                                                                                        | their mirror lands in a new, last layer and can beat a later named layer for the same property                                                                                                                                                                                                                                                                                                                                                                                                                                             | accept, fixture documents it                                                        |
| L2  | `@scope` without a prelude (scoped to the parent of its `<style>`)                                                                                                                             | cannot be expressed in a constructed sheet, rules stay unmirrored                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | accept, counted as `unscoped`, not as `lost` (check T45b). The document is degraded |
| L3  | inline `style` with `!important`                                                                                                                                                               | cannot be overridden by any sheet                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | accept                                                                              |
| L4  | lost shorthands inside constructed sheets                                                                                                                                                      | no source text, those longhands stay unmirrored                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | accept, count as `lost`                                                             |
| L5  | computed values of dynamic colours serialise as `oklch(...)`                                                                                                                                   | page scripts that parse computed colours with an `rgb(` pattern fail on them                                                                                                                                                                                                                                                                                                                                                                                                                                                               | companions keep most values literal                                                 |
| L6  | transforms are per colour, not per text and background pair                                                                                                                                    | contrast can drop on vivid backgrounds (COLOR.md, section 8)                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | parameters, pair rule and audit in M7                                               |
| L7  | images, canvas, video, cross-origin iframes we may not script                                                                                                                                  | untouched                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | M8 for images                                                                       |
| L8  | `attr()` colours, `border-image`, CSS `paint()` worklets                                                                                                                                       | untouched                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | none                                                                                |
| L9  | a page edits a rule through `rule.style` (CSSOM declaration edits), or a sheet's media through its `MediaList` object (`sheet.media.mediaText = ...`, `appendMedium`)                          | not noticed until that sheet is walked again                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | accept, RUNTIME.md section 9                                                        |
| L10 | SVG paints are treated as ink                                                                                                                                                                  | multi-colour pictures and charts drawn in inline SVG can lose internal contrast                                                                                                                                                                                                                                                                                                                                                                                                                                                            | R43 and R44 in M4, measured on F26                                                  |
| L11 | a mask and the colour behind it are declared in different rules (`.icon { mask: ... }` plus `.dark { background-color: #212529 }`)                                                             | R46 does not see the pair: the colour is treated as a background, a dark icon ends up dark on dark (measured 15.43 to 1.21)                                                                                                                                                                                                                                                                                                                                                                                                                | accept in v1, waiver in F07. Revisit in M7 if dogfooding shows it                   |
| L12 | a line and a surface that R48 cannot connect: different sheets, no shared selector path (Bootstrap 4: `.tooltip-inner` and `.bs-tooltip-top .arrow::before`), a surface inside a feature query | the line gets role `bd`: the arrow of a black tooltip is grey beside a black bubble                                                                                                                                                                                                                                                                                                                                                                                                                                                        | accept, no run-time probing (DECISIONS.md, D23)                                     |
| L13 | a light shape on a light surface, both of them backgrounds (white knob on the grey track of a switch that is off)                                                                              | both go dark and stay close: 1.61 before, 1.27 after. On a vivid track 3.12 to 2.8                                                                                                                                                                                                                                                                                                                                                                                                                                                         | M7 tuning (COLOR.md section 10, item 5)                                             |
| L14 | R45 tells an icon from a picture only by its colours and its `viewBox`, and sees default black only in simple SVGs. SVG files referenced by a normal URL are images                            | a large decorative shape in a `data:` URL with at most 3 colours and a near square `viewBox` is treated as an icon: its dark paints turn light. Default black is not detected when any `<g>` carries a `fill` or the SVG has a `<style>` element, so there pale paints are not flipped. An SVG with a mask whose outer shapes name no paint keeps those shapes black. A pale glyph with a dark outline on a surface that stays dark comes out as a dark glyph with a light outline (readable, changed). Icons in SVG files are not touched | accept in v1. SVG files belong to M8                                                |
| L15 | a presentational attribute and a page rule inside a cascade layer set the same property                                                                                                        | our attribute rule (R42) is unlayered, so it beats the mirror of the layered rule, while on the page the layered rule beats the attribute                                                                                                                                                                                                                                                                                                                                                                                                  | accept, fixture F41 documents it                                                    |

## 15. Icons written into the style sheet

Checks T36 to T37b. Style sheets carry small pictures as text: the arrow of a select, check marks,
close buttons. Before these two rules they stayed dark on a dark page
(`research/spike/controls.mjs`, PITFALLS.md P30, DECISIONS.md D25).

- **R45 SVG in a `data:` URL.** A `url(...)` token of at most 16 384 characters that holds
  `data:image/svg+xml` (plain, percent-encoded or `;base64`, quoted or not) is decoded and treated
  as an icon: its paints are ink, whatever property holds it.
  - Masks first. The SVG text is split at `/(<mask\b[\s\S]*?<\/mask>)/i`. Paints inside a mask
    are luminance, not colour: they are not counted, not classified and never rewritten (check
    T36l). Everything below is about the text outside masks.
  - Paints are found in attributes and inline styles alike with
    `((?:fill|stroke|stop-color|color)\s*(?:=\s*["']?|:\s*))(#[0-9a-fA-F]{3,8}(?![0-9a-zA-Z])|(?:rgb|hsl)a?\([^()]*\)|[a-zA-Z]+)`.
    A paint that is a literal colour is replaced by that colour in role `fg`. The one exception
    is the inner contrast rule below.
  - A `currentColor` paint becomes the ink of black (`#000` in role `fg`): inside an image
    `currentColor` is black.
  - Bare root. When the root `<svg>` tag has no `fill` attribute and the SVG holds no mask,
    `fill="<ink of black>"` is added to the root tag. Shapes that name no paint are black by
    default. Now they inherit this fill. With a mask in the SVG nothing is added: the shapes
    inside the mask would inherit the fill too, and that would change what the mask hides.
  - Inner contrast. Literal paints are classified from their OKLCH values: **dark** is opaque
    (alpha 0.5 or more) with L below 0.6, **pale** is opaque with L 0.8 or more and C below 0.05.
    The icon also has a dark paint when it has a `currentColor` paint, or when its shapes are
    black by default: the root is bare (as above), the SVG has no `<g>` tag with a `fill`
    attribute and no `<style>` element, and at least one shape tag has no fill of its own, pattern
    `/<(?:path|circle|rect|ellipse|polygon|polyline|text)\b(?![^>]*[\s"';]fill\s*[=:])[^>]*>/i`.
    When the icon has a dark paint and at least one pale paint, every pale paint takes role `bg`
    instead of `fg` (white becomes `rgb(18, 18, 18)`). Every other paint stays `fg`. Why: with
    plain `fg` a dark badge with a white glyph came out as a light badge with a white glyph, and
    a white plate with a dark glyph as a white plate with a light glyph. Both are unreadable
    (PLAN.md, principle P1). Flipped, the icon keeps its inner contrast (checks T36i, T36k). A
    translucent dark paint (alpha below 0.5) does not trigger the flip (check T36j). Without a
    dark paint nothing flips: a white tick stays white (check T36b).
  - The result is written back as `url("data:image/svg+xml,<encodeURIComponent(svg)>")` whenever
    the SVG text changed.
  - Decoding: a quoted body is CSS-unescaped first. A `;base64` body is decoded as UTF-8. Any
    other body is percent-decoded, and a `%` that starts no escape is kept.
  - Left alone: a longer token; more than 3 distinct literal paint colours outside masks (a
    picture, not an icon: flags, illustrations); a root `viewBox` that is more than 3 times wider
    than high, or the reverse (a band: dividers, waves); no root `<svg>` tag; a body that cannot
    be decoded. The band test reads only the `viewBox` attribute of the root tag, not `width` and
    `height`. Without a `viewBox` there is no such test.
  - The rule lives in the value scanner, so it applies wherever a value is rewritten:
    `background-image` (R26), the image layers of a pending `background` shorthand (R22) and
    custom property values (R17, R19). Bootstrap 5 keeps its select arrow in
    `--bs-form-select-bg-img`: the companions carry the recoloured icon.
  - It amends R10 and R11. Other `data:` URLs (PNG, fonts) are still left alone, and so is an SVG
    file that is referenced by its URL: that is an image (limits L7 and L14).
  - What it still gets wrong is limit L14.
- **R46 mask.** An element that is painted through a mask shows its `background-color` as the ink
  of the icon. In a block that declares `mask-image` or `-webkit-mask-image` with a value other
  than `none`, or a `mask` shorthand that is pending (section 6), `background-color` gets role `fg`
  instead of `bg`. The mask itself is never rewritten. This rule comes before R49. When the mask
  and the colour sit in different rules the pair is not seen (limit L11).

## 16. Line colours

Checks T38 to T44b. A border colour alone does not say what the border is for (PITFALLS.md P29):
the same `#fff` is a hairline on a card, the tick of a checkbox, the arrow of a popover and the gap
between two buttons. The page tells them apart by what the line is drawn **on**. So the walker
looks at the block and at the sheet around it before it falls back to role `bd`. On the page of
controls drawn with CSS this, together with the border role for vivid colours, took the reference
engine from 14 to 21 acceptable marks out of 23 (`research/spike/controls.mjs`). Decision record:
DECISIONS.md, D23.

Terms:

- an **edge colour** is the value of a border colour longhand, of `outline-color` or of
  `column-rule-color` (the `bd` row of section 2), also when it comes out of a `var()` shorthand
  (R23, R24);
- a **thin shape** is defined by R49. Its `background-color` is handled like an edge colour, with
  the differences marked below;
- a **line colour** is either of the two;
- the **surface** `S` of a block is the colour its lines are drawn on (R48). It can be unknown.

**R47 role of a line colour.** First match wins:

1. The value is a keyword of R6: copied, as always.
2. The value equals `S`: role `bg`. The line continues the surface: the arrow of a tooltip, a
   border that hides in its own box, a "gap" border in the page colour.
   Edge colours also take role `bg` when the value is one `var(--name)` token whose name matches
   `/(^|[-_])(bg|background|surface|canvas)([-_]|$)/i` (`--bs-body-bg`, `--surface`), with or
   without a known surface.
3. Edge colours only: the value equals the block's own `color`: role `fg` (outline buttons). A
   thin shape skips this step, so the old `hr { height: 1px; color: #ccc; background-color: #ccc }`
   stays a line.
4. `S` is a literal that **stays** (COLOR.md, section 4): the declaration is copied unchanged. The
   page drew this line for a surface that we leave as it is, so the line is already right: a white
   tick on a blue box, a white caret on a dark bar, a light rim inside a dark card. A surface that
   is a `var()` cannot be judged and never matches this step.
5. Edge colours only: the block is rotated by 45 degrees and has no background of its own: role
   `fg`. A box with two borders and such a turn is a tick or a chevron, which is ink. Rotated
   means that the text of `transform` plus `rotate` matches `/(^|[^\d.])(45|135|225|315)deg/`. A
   rotated box with a background of its own is the arrow of a bordered popover, and its border
   stays a border like the popover's.
6. Otherwise role `bd` (COLOR.md, section 4).

"Equals" means the same text (two uses of `var(--x)`) or two literals with the same RGB bytes and
the same alpha.

**R48 surface of a block.** Read from the sheet text only, never from the page:

- _Edge colours._ The block's own `background-color` when it is an opaque literal (alpha 0.95 or
  more) or one `var()` token. If the block has another background colour of its own (translucent,
  any other function) or a pending `background` shorthand, the surface is unknown. If it has no
  background colour of its own (nothing declared, or a keyword of R6): the lookup.
- _Thin shapes._ Always the lookup. Their own background is the line itself.
- _Lookup._ One index per style sheet, built in one pass before the walk: selector text to
  `background-color`, for every style rule whose `background-color` is an opaque literal or one
  `var()` token. Selector lists are split at top level commas. A later rule replaces an earlier one
  with the same selector. Indexed: top level rules, and rules inside `@supports`, `@layer` blocks
  and `@media` with media types only (not print only, by the test of R29). Not indexed: rules inside
  `@media` with a feature condition (the media text contains a parenthesis) and inside `@container`,
  because such a condition can stop matching; rules inside `@scope` and `@starting-style`; nested
  style rules. An imported sheet (R38) has its own index. For each selector of the rule at hand, the
  first hit wins:
  1. edge colours only: the selector itself, exactly as written. A background that another block
     of the sheet gives to the very same selector is the element's own background. A thin shape
     skips this step, because the index holds its own colour under that selector;
  2. if the selector ends with `::before` or `::after` (pattern `/::?(?:before|after)$/i`), cut
     that and look the rest up: a pseudo-element is drawn on its own element;
  3. then cut the last compound together with its combinator (space, `>`, `+`, `~` outside
     brackets) and look the rest up, again and again, until something is found or nothing is left.

  In steps 2 and 3 a text that misses is tried once more without the pseudo-classes at its end
  (pattern `/(?::[a-z-]+(?:\([^()]*\))?)+$/i`), so `.tip:hover` and `.tip:not(.x)` fall back to
  `.tip`. All selectors of the list must arrive at the same colour, otherwise the surface is
  unknown.

- Blocks without a selector (inline styles, keyframes, bare declarations of R35) have no lookup,
  and nested rules find nothing in it.

**R49 thin shapes.** A block that fixes `height` or `width` to at most 4 px, or both of them to at
most 12 px, draws a line or a dot, not a surface: separators, progress hairlines, the dot of a
custom radio. Its `background-color` goes through R47 as a line colour (without steps 3 and 5, and
with the looked up surface). Sizes are read from the block itself, in `px` or `rem` (1 rem counts
as 16 px). Zero, any other unit, `auto` or a missing size: not thin.

Cost and effect, measured with the reference engine:

- The block facts (own background, own `color`, `width`, `height`, `transform`, `rotate`) and the
  lookup are read lazily, only for blocks that have a line colour or a `background-color`. The
  walk got 7 to 22% slower (medians of 3 runs: rossmann.pl 147 to 180 ms, github.com 502 to
  547 ms, tailwindcss.com 162 to 174 ms). This comparison was measured before the last checks
  were added, in the page's main world, and before the output safety work of section 17. M6 has
  notes on getting the time back.
- Line decisions on real pages with the final engine, as `bg` / `fg` / kept: Bootstrap 4.6 forms 202
  / 40 / 84, rossmann.pl 118 to 122 / 39 to 43 / 33 (it serves different style sheets per load: 6229
  to 7082 rules over 6 runs), pl.wikipedia.org 40 / 2 / 14, USOSweb 23 / 18 / 49, Bootstrap 5.3 19 /
  2 / 0, en.wikipedia.org 17 / 0 / 0, github.com 10 / 3 / 0. Tailwind's docs and Hacker News: none.
  Every other line colour kept role `bd`. All 9 pages: 0 errors, 0 blocked.

When a sheet changes after it was walked, a line decision can become stale, because it depends on
other rules of the same sheet. The handling is **designed, not run**: RUNTIME.md, section 6.

## 17. Output safety

Every sheet we adopt covers a whole document or shadow root. If page text could end a string or a
block inside such a sheet, the rest of that text would become rules of ours: CSS injection. The
author of a style sheet gains nothing by it: that author can write rules anyway. The author of one
attribute or one string can gain: a mail shown in a webmail, a post with a sanitised `style`
attribute, a CSS value that passed a filter. So page text is never pasted into a sheet.

These 2 principles bind every milestone:

1. **Check what is written, not what was read.** Every block and every declaration is checked at
   the moment it is put into a mirror (R55). A list of "inputs that may be raw" is never complete
   (PITFALLS.md P44).
2. **Never model the CSS tokenizer to decide what is safe. Ask the parser.** The engine answers
   alone only when every way of reading a text gives the same answer (`sure()`). The browser's own
   parser judges the rest (`judge()`, R52). A hand-written reading of CSS tokens disagreed with
   the browser 5 times (PITFALLS.md P46).

The parts that decide (`sure()`, `judge()` and the writers of R55) are called the output gate in
the other documents. It is not the start-up gate of RUNTIME.md section 4, which reads settings.

Everything in this section is implemented in the reference engine and **verified** by checks T46
to T56 and by the tests under "How it is tested", unless it is marked **designed**. Browser facts
were checked on Chrome for Testing 161. The design took 3 steps, each one after an automatic
security review of the step before (DECISIONS.md D30 and D32, `research/README.md`, "Output
safety"). The first reference engine gets 102 of today's 118 checks
(`DM_ENGINE=/path/to/older/engine.js node mechanisms.mjs`). Among its failures are real
injections: a probe element that no rule of the page touches got the colour `rgb(1, 2, 3)` from a
rule that existed only inside page text.

- **R50 Where page text comes from and how it is prepared.** Every kind below ends at the writers
  of R55. No text is written because of where it came from. The kinds only say how a text is
  prepared before it gets there.
  1. Text serialised by the browser: selector text, the conditions and names of at-rules, values
     of standard properties that the browser parsed. It needs no preparation, and it is checked
     like every other text. Escaped (**verified**): `selectorText`, the start and end of `@scope`,
     `CSSLayerBlockRule.name`, the `conditionText` and `containerName` of `CSSContainerRule`,
     `CSSPositionTryRule.name`, the `cssText` of `@namespace`. Not escaped, or the author's own
     text (**verified**): the names of kind 4 come unescaped, the `conditionText` of `@supports`
     is raw with comments kept, `mediaText` keeps balanced text such as `(foo {x} bar)`, and
     every value of kind 2 is raw. Not verified: the fields `layerName` and `supportsText` of
     `CSSImportRule`. The writers cover them by structure.
  2. Raw value text. The browser hands back what the author wrote, comments included, and the text
     can end open (R52). **Verified** for: a custom property value, a value that contains `var()`,
     `env()`, `attr()`, `if()` or a dashed function, the `initialValue` of `@property`, the
     `style.cssText` of a keyframe. Comments are removed with `uncomment()` and the text is cut
     only between tokens (R53).
  3. Strings the engine builds: an attribute value in a selector, a URL. Written with
     `cssString()` (R51).
  4. Names that the CSSOM hands back unescaped (**verified**): a custom property name from
     `style[i]`, `CSSPropertyRule.name`, `CSSKeyframesRule.name`. Also `CSSCounterStyleRule.name`
     and `CSSFontPaletteValuesRule.name`, which are not mirrored. A name written as `--e\;x\}y`
     reads back as `--e;x}y`, while `cssText` keeps the escapes. Written as is, the `}` closes our
     rule and the rest of the name is a rule. Such a name is written with `CSS.escape()` (R55,
     checks T50 and T53).
  5. Text cut out of style sheet source by pattern (R25). The pattern runs on a copy of the source
     in which comments, the inside of strings, the inside of bare `url()` and escapes are blanked,
     with every offset kept (`blankOut()`). The value is then cut from the original text at those
     offsets, and comments are removed. Without the copy the scan read `border:var(--x) solid`
     inside `content:"x;border:var(--x) solid;"` as a declaration and used the wrong variable
     (check T49). With `background:var(--z, 'a) ` inside the string the cut text had an open
     quote, and the text of a string in a nested rule became live rules (check T49b). A value that
     is cut out must be closed, and the browser must accept it as that declaration before it is
     used (R55, check T52).

- **R51 `cssString(v)`.** A `"`, then `v` with every `\` and `"` backslash-escaped and every code
  point from U+0000 to U+001F and U+007F written as a hex escape with a trailing space, then a
  `"`. This is the CSSOM "serialize a string" algorithm. It is used for `[style=...]` (R41),
  `[attr=...]` (R42) and `url(...)` (R54).

  Why the control characters: CSS preprocessing turns a form feed and a carriage return into
  newlines, and a newline ends a string. The first reference engine escaped only `\`, `"` and the
  line feed. The attribute text `color:#333;<FF>]){} #t46p{color:rgb(1, 2, 3)!important} y[a="`
  then closed the selector, and the rest of the attribute became rules of our sheet. Every inline
  rule after it was lost too. This is reachable from plain markup: `&#12;` and `&#13;` give a form
  feed and a carriage return inside an attribute value. Checks T46, T46b, T46c.

  An attribute value with U+0000 or half a surrogate pair gets no rule at all (reference:
  `selectable()`). CSS text cannot hold either, so no selector matches such a value: U+0000
  becomes U+FFFD before tokens are read (**verified**).

- **R52 Closed text, `sure()` and `judge()`.** Page text is **closed** when a CSS parser that
  meets it between two tokens reads it to its end and is left where it began: nothing open,
  nothing closed, no `;` at the top level. Rules are put together from closed pieces only, so a
  mirror holds the rules the walker wrote and no others.

  Why text can be open at all (**verified**): the browser accepts a value that ends open when the
  declaration is the last thing in its sheet or attribute, and gives it back open.
  `style.setProperty('--p', 'var(--x) url("a')` is accepted and `getPropertyValue` returns it
  unchanged. The same holds for `"abc` and `a { b`. A trailing backslash reads back with U+FFFD
  appended, an open comment is dropped, and a stray `)` or a `;` outside brackets is rejected (the
  value stays empty). In the middle of our sheet an open string or bracket swallows what follows.
  Check T51: `color: var(--x, "open` at the end of a `<style>` element is not written.

  **`sure(text)`.** One pass over the text, pure, no DOM. It returns true only when every way of
  reading the text agrees that it is closed. False means "not decided here", never "bad". It
  accepts exactly:
  1. characters that open or close nothing;
  2. `(` and `[` with their closers in the order they were opened, at most 64 deep;
  3. a string in `"` or `'` with no raw line feed, carriage return or form feed. Inside it a
     backslash and the next character are one unit. A backslash before a line end, or as the last
     character of the text: not sure;
  4. outside strings an escape: a backslash and one character that is not a line end, or a
     backslash, 1 to 6 hex digits and at most one space, tab or line feed. A carriage return or a
     form feed in that place: not sure;
  5. `url(`, recognised by the 3 characters before the bracket in any letter case, whatever stands
     before them. When optional spaces, tabs or line feeds and then a quote follow, it is read on
     as a function. Otherwise everything up to the first `)` must come from
     `A-Z a-z 0-9 . _ ~ : / ? # & = % + , ; @ ! $ * -` with no `/*` in it: text that means the
     same in a url token and in a function;
  6. a `<` that is not the start of `<!--` (a comparison in a media query).

  It is not sure about: `{`, `}`, `;`, `@`, `<!--`, the start of a comment, an escape anywhere in
  the name directly before a `(` (it may spell `url`), a backslash before a line end or at the
  end, any other text in `url(`, more than 64 open brackets, a string or bracket that is not
  closed.

  Why "every reading": whether `url(` is one raw token or a function depends on where the name
  before it starts, and that is where every disagreement with the browser was. `sure()` does not
  decide it. It accepts only text that is closed both ways. The facts (**verified**):
  - `<!--` is one token. `<!--url(x)` is that token and a url token. `<!---url(` is a function.
    Check T56: the inline value `#fff <!--url(/*)"*/)` ends open behind such a url token and is
    not written. The reader of step 2 took `--url` for a function name and let it through.
  - A hex escape takes one whitespace after it, and CR LF is one whitespace: `\75<CR><LF>rl(` is
    `url(`, while `\75<CR><CR>rl(` is not. `\url(`, `u\72l(`, `ur\6c (` and `\55 RL(` are `url(`.
  - `#url(` and `@url(` are a hash or an at-keyword and a plain bracket.
  - A function: `5url(`, `1e3url(`, `-url(`, `--url(`, `_url(`, and `url(` after a non-ASCII
    character or after U+0000. U+0000 becomes U+FFFD, a name character, before tokens are read.
  - A url token: `5%url(`, `5.url(`, `.url(`, `+url(`, `-->url(`.

  **`judge(text, strict)`.** The browser's parser decides. One scratch `CSSStyleSheet` is made
  once and adopted nowhere: nothing in it loads or applies, and the page cannot see it. An
  `@import` in it is dropped (**verified**). One random name `M` is made once per engine start
  with `crypto.getRandomValues` (reference: the letter `k` and 3 numbers of 32 bits in base 36).
  1. A text that ends in an odd number of backslashes is refused. The last backslash would take
     the character written after the text, our `{` or `;`.
  2. `replaceSync('a{P:var(--Ma) TEXT var(--Mb)}M{}')`. `P` is `color` when `strict`, else the
     custom property `--M`.
  3. True only if the sheet has exactly 2 rules, the second has the selector `M`, and the value of
     `P` read back starts with `var(--Ma)` and ends with `var(--Mb)`. Any exception: false.

  Why it works (**verified**): `getPropertyValue` of a declaration that holds `var()`, custom or
  not, returns the author's text from the first to the last token, with comments, runs of spaces
  and CR LF kept. If the text left anything open, the mark after it is swallowed into a string, a
  block or a bad url, and the value does not end at the mark. A top-level `;` ends the declaration
  before the second mark. A `}` ends the rule. A property that is not custom refuses a top-level
  `{}` block next to other text and a top-level `!`, which is what `strict` means. A custom
  property takes `a {b} c`. The page cannot write the marks because it cannot know `M`: with a
  fixed name the text `x var(--kb)}k{}/*` passes.

  Why something must follow the text (**verified**): an open string or bracket at the end of a
  sheet is closed by the end of the file. `CSS.supports('background', 'var(--x, "open')` is true,
  and a parse of the text alone calls it valid too.

  Why `strict` (**verified**): inside a style rule a declaration that fails is read again as a
  nested rule when the text before `{` is a selector. `p{color:is(a) zz{color:red};--b:1}` gives a
  nested rule `& color:is(a) zz`. With a space after the colon
  (`color: is(a), html:has(&) zz {color:red}`) the text is no selector and nothing is made. So the
  value of a regular property must hold no top-level block.

  The test that the second rule is still there is not proven needed: with it taken out, the gate
  fuzz below finds no text that breaks a sheet. It is kept as a direct statement of what is asked.
  One question costs about 13 microseconds (10 000 questions, on a loaded machine).

  The gate, the judge, the scratch sheet and the random name live only in the engine, so only in
  the isolated world. In the page's own world a script could replace `replaceSync`, `startsWith`
  or `crypto.getRandomValues` and so steer the judge or read the name (**designed**,
  ARCHITECTURE.md section 8).

- **R53 Units.** A backslash and the character after it are one unit everywhere: in the scanner
  (R10), in the search for a closing parenthesis, in a split at commas or spaces, in the search
  for the comma of a `var()`. An identifier with an escape in it is copied whole and is never read
  as a colour keyword. No `trim()` may cut an escape in half: `tidy(text)` is a `trim()` that
  keeps an escaped space at the end whole. The first reference engine trimmed `#fff \ ` to
  `#fff \`, and the backslash then escaped our `;` (check T48).

  The helpers that only prepare text (`uncomment`, `tidy`, `declList`, `topComma`, `blankOut`, the
  scanner) cannot cause an injection. A mistake in one of them gives a wrong colour or a refused
  declaration, because what they return is checked when it is written (R55).

- **R54 `url()`.** The scanner hands over the whole `url(...)` token. Its argument, double quoted,
  single quoted or bare, is CSS-unescaped, resolved against the base of R11, and written back as
  `url(` + `cssString(absolute URL)` + `)`. A `data:` argument, a `#` argument and an empty
  argument are left as they are (R45 still looks at an SVG `data:` URL). This replaces the pattern
  replace that R11 first used. That replace turned `url('?a\') foo')` into a string that never
  closed, so the rules after it were lost (check T47). It also resolved the argument without
  unescaping it: `im\61 ge.png` became `im/61%20ge.png` (check T47b).

- **R55 The writers.** Everything that puts page text into a mirror goes through one of them.
  - `closed(text, strict)` is `sure(text) || judge(text, strict)`.
  - `fits(head, text)` checks a prelude. `head` is our own keyword with its space (`@media `,
    `@supports `, `@container `, `@layer `, `@scope `, `@keyframes `), or empty for a selector.
    With an empty head the text must not begin, after whitespace, with `-`, `\`, `/` or `@`. Then
    `sure(text)` must hold, or else `judge(text, true)`, and with an empty head the judge is asked
    only when the text holds no `@` at all. Why (**verified**): at the top level of a sheet
    `@media ...{}` begins an at-rule, and so does `<!--@media ...{}`, because the `<!--` is
    skipped there. Inside a style rule `--x:hover{...}` and `\2d-x:y{...}` are custom property
    declarations whose value swallows the block: `o{color:red;--x:hover{--b:1}}` gives `o` the
    properties `color` and `--x` and no nested rule. At the top level and directly inside `@media`
    Chrome drops such a rule, so no rule of a real sheet has a selector that begins this way.
    `o{-x:hover{}}` (one dash) is a nested rule and `x--y:hover{}` is a normal rule.
  - `wrap(head, text, inner)` writes `head text { inner }` if `fits(head, text)`. Otherwise it
    writes nothing and counts `unclosed`. Every block the engine writes goes through it: style
    rules, `@media`, `@supports`, `@container`, `@layer`, `@scope`, `@keyframes` and each
    keyframe, the wrappers of an `@import`, the `:where()` rules of inline styles and
    presentational attributes, the media wrapper of a whole sheet. Only `@starting-style` and the
    `:root, :host` rule of R36 are written directly: their preludes hold no page text.
  - `whole(declarations)` checks each declaration text as one unit, the property name included:
    `sure`, or else `judge` with our own `!important` taken off first. It is strict unless the
    declaration starts with `--`. In the walk over a block, what one page declaration adds is
    written whole or not at all: every companion of a custom property, or none. The declarations
    that come out of pending shorthands (section 6) are checked one by one. A refusal is counted
    in `unclosed`. Check T54: the inline value `env(t54, 'open` is not written, and the next
    inline rule is mirrored. Step 1 did not have `env()` on its list of raw inputs.
  - Text built only from numbers and our own words skips the check: a literal colour declaration,
    `color-scheme`, the 3 companions of a single literal colour. Nothing of the page is in it.
  - Names. A name of R50 kind 4 is written with `CSS.escape()` (reference: `propName()`, which
    leaves a name of only `[A-Za-z0-9_-]` unchanged). Check T50 for `style[i]`, check T53 for
    `CSSPropertyRule.name`: `@property --t53\}\#t53p\{...` became a live rule in step 1. A `var()`
    name found in raw text is already escaped, and it must be a whole custom property name
    (pattern `VAR_NAME`, escapes allowed). It ends at the first top-level comma (`topComma()`),
    never at a plain split: step 1 split `var(") } #p{...} x{ , " y)` at the comma inside the
    string and wrote the text before it as a name (check T52). A `var()` whose first part is not a
    name is not rewritten.
  - A declaration cut out of source text (R25) is used only if `CSS.supports(property, value)`
    says yes. The question is asked at the point of use and the answer is kept on the entry:
    asking for every hit of the scan was slow (PITFALLS.md P52). A declaration that the browser
    refused on the page is so never recovered from the source (check T52).
  - A keyframe (R37). Its own declarations come from `kf.style.cssText`, which is raw text. It is
    split with `declList()` and each declaration is checked with `whole`. A piece that was cut in
    the wrong place is not closed and is refused. Check T55: a keyframe that ends with
    `--t55:"open` keeps its `color` declaration. The name of the `@keyframes` rule is written with
    `CSS.escape()`.
  - The initial value of `@property` (R36) and the text of `@namespace` (R39) go through the same
    checks: `whole` on the companions, `closed(text, true)` on the text after the `@namespace`
    keyword. A refusal is counted in `unclosed`.
  - Neighbours. In our sheets a checked unit is followed only by `{`, `;`, `}`, `)`, `,`, `!` or a
    space, and preceded only by `:`, `(`, `,`, `{`, `}`, `;` or a space. Never write a `*`, a `(`,
    a letter, a digit or a `-` directly after page text, and never a `/` directly before it. Such
    a character could join the last or the first token of the page text and make a new token: a
    longer name, a function, the start of a comment. In the reference engine a checked unit is
    always a whole declaration or a whole prelude.
  - Counters in `stats`: `unclosed` (refused, not written) and `asked` (questions put to the
    parser).
  - **Designed** for production. `src/core/rewrite/gate.ts` holds `sure(text)` and
    `makeGate(judge)`, which returns `{ closed, fits, wrap, whole }` and the 2 counters. It is
    pure: the judge is a parameter. `src/engine/judge.ts` holds `makeJudge()`: the random name,
    the scratch sheet and the function. `mirrorBlock` (core) and the walker (engine) get the gate
    as a parameter, so product rule 5 of `CLAUDE.md` holds. The Node unit tests pass `() => false`
    as the judge: what `sure()` cannot decide is refused there. With templates the check runs on
    the declaration as it will be written (section 13).

**How it is tested.** All of it is **verified** on the reference engine. The commands are in
`research/README.md`.

- `mechanisms.mjs`: checks T46 to T56 (section 12). The check page ends with `unclosed` 4 (T51,
  T54, T55, T56) and `asked` 4.
- `fuzz-gate.mjs`, the gate against the browser's own parser. For a random text: whenever the gate
  lets it be written, a sheet built around it the way the engine builds it must hold exactly the
  rules and declarations that were written around it. 15 contexts: custom property value, property
  value, last in a block, before `!important`, inside our brackets, in a nested rule, selector,
  nested selector, selector in a block, `@media`, `@supports`, `@container`, `@layer`, `@scope`, a
  name in brackets. Half of the cases are built around `url(` (39 prefixes, 19 spellings, 22
  bodies), and 24 fixed rows come first. Seeds 1, 2 and 3 with 250 000 texts each: 750 000 texts,
  0 broke the sheet in all 15 contexts. `sure()` answered about 9.6% of this hostile mix alone
  (23 878 of 250 000 on seed 1).
- `fuzz-gate-mutants.mjs`, the test of that test. 15 copies of the engine, each with one part of
  the gate taken out: 8 in `sure()`, 5 in `judge()`, 2 in `fits()`. The gate fuzz must fail on
  every copy. 15 of 15 are caught, each by a fixed row. 2 tests that were in the judge at first
  (no nested rule in the scratch rule, exactly 2 declarations) survived this test, so they were
  redundant and were removed (PITFALLS.md P51).
- `fuzz-hostile.mjs`, the whole engine. Hostile text is put in 33 positions of a page, then the
  engine runs. A case fails when a parsed mirror holds a rule that the page does not account for
  or a property outside the engine's vocabulary, or when the rule after the hostile one is lost.
  Seeds 1, 2 and 3 with 8000 cases each: 24 000 cases, 0 failed, 0 engine errors (323, 357 and 340
  declarations or blocks refused). The same test with 6000 cases: 1058 failed on the first engine,
  592 on the engine of step 1.
- The 9 real pages: every count equal to the earlier runs, 0 errors, 0 blocked, `unclosed` 0 and
  `asked` 0 on all 9. Before `sure()` let a lone `<` through, github.com asked 39 times and
  tailwindcss.com 8 times, all for media queries such as `(width <= calc(-0.02px + 48rem))`. On
  24 saved github.com sheets the mirror text of the final engine is byte for byte the text of
  step 2.

**Designed** for production: the unit tests of the helpers and of `sure()`, the 3 tests above in
the browser layer, `pnpm test:gate` (`docs/milestones/M2-rewriter-walker.md`, tasks 1, 11 and 18,
TESTING.md section 2), and fixture F59 from M4. The invariant in words: the parsed mirror has
exactly the rules the walker wrote, with the same selector texts, and nothing else.

**Cost.** It was measured on one page with 17 556 rules and on a busy machine, so it is known
only as a band (`research/README.md`, "Output safety", "Cost"). The output gate adds between a
fifth and a third to a first walk, and about a third to a warm one. The gate of step 2 was in
the same band. On a calmer machine, measured in another way, the whole first walk took 12.6 ms
per 1000 rules with the first engine, which has no gate, and 18.6 ms with the final one. That is
more than the band, and above the budget of PLAN.md section 9. The final gate was chosen for
correctness, not for speed, and it may cost more than the gate of step 2 on a first walk. The
cost is paid once for each version of a sheet: a cached template and a parameter change need no
new check (section 13). A memo of the answers of `sure()` by text took about half of the cost
away in 3 of 4 runs. It is safe, because `sure()` is a pure function of its text. It is not in
the reference engine: it is a task of M6 (**designed**, `docs/milestones/M6-performance.md`,
task 2).

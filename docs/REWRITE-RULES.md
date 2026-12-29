# Rewrite rules

How one page style sheet becomes one mirror sheet, what becomes of the pictures of a page (section
18), and which parts keep the colours of the page (section 19). Every rule here is built in
`src/core/rewrite`, `src/core/images` and `src/engine`. It is checked by the 118 checks of section
12, by unit tests and by the fixtures, unless it is marked **designed**. The reference engine of the
spike (`research/spike/ref-engine.js`) came first and is history now: it does not know the rules
that were added or changed while the product was built. Where this document names it, a number or a
finding comes from there.

Rule ids (R1, R2, ...) are stable. Tests and commits refer to them.

## 1. Output shape

- **R1** A mirror rule has the same selector text and sits inside the same at-rules as its
  original. Importance is copied. Property order inside a block does not matter.
- **R2** A mirror rule contains only the properties listed in section 2, plus companion custom
  properties (section 5) and helper properties. The name of a helper begins with `--dm--` (section
  10).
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

| Role | Structured longhands (colours inside a larger value)                                                                                                                    |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bg` | `background-image` (gradient stops), `box-shadow` (a layer of it can be a line, R28), `text-shadow`, `scrollbar-color`, `filter` (the colour of a `drop-shadow()`, R57) |

Special: `color-scheme` (R30), `background-clip` (R27), `mix-blend-mode` (R56), a `filter` that
turns dark and light around (R58), `all` (R59).

The tables give the default role. Three kinds of properties are looked at more closely before it is
used:

- a border, outline or column rule colour is a **line colour**: what the line is drawn on can make
  it `bg`, `fg` or leave it unchanged (section 16, R47);
- `background-color` is ink behind a mask (R46) and a line colour on a thin shape (R49);
- `fill`, `stroke` and `stop-color` are ink, unless the root of their drawing asks for another
  colour (R44).

Never touched: `backdrop-filter`, `background-blend-mode`, `mask*`, `content`, `border-image*`,
`opacity`, and every other property that holds no colour. (`mask-image`, `mask`, `width`, `height`,
`transform` and `rotate` are read by R46, R47 and R49. They are never written. `content` is written
for the pictures of section 18, in a sheet of its own, never in a mirror.)

CSSOM expands literal shorthands, so `border: 1px solid #ddd` is seen as its longhands and needs no
special code. Shorthands that contain `var()` are the exception (section 6).

## 3. Colour tokens

- **R6** Kept as is, in every position: `transparent`, `currentcolor`, `inherit`, `initial`,
  `unset`, `revert`, `revert-layer`, `none`, `auto`, and the system colours of COLOR.md section 6.
  If the whole value of a pure longhand is one of these, the declaration is copied unchanged.
  One exception: `currentColor` inside the SVG of a `data:` URL is black and is replaced (R45).
- **R7** A literal (COLOR.md section 6) is replaced by its transformed colour. Every colour that we
  change is written together with the one of the page, `light-dark(#fff,#121212)` (R70). This
  document mostly names only ours.
- **R8** Any other colour function (`lab`, `lch`, `color`, `color-mix`, `light-dark`,
  `contrast-color`, or a literal syntax that contains `var()` or `calc()`) is wrapped as a whole in
  the CSS form of its role: `oklch(from <the function text> ...)`. One exception in role `bd`: a
  text with a `light-dark()` in it is copied. The page has a line for a dark ground there, and the
  floor of the role would make a dark grey one light (`rewriteCall()` in
  `src/core/rewrite/value.ts`, fixture F13).
- **R9** Fast path for `rgb(R G B / var(--a))` and `rgba(R, G, B, var(--a))` with literal channels
  (Tailwind 3 pattern): transform the three channels as a literal and keep the alpha variable:
  `rgb(R' G' B' / var(--a))`. This avoids one relative colour computation per use (check T9).
- **R10** The scanner skips quoted strings and the inside of `url(...)`, with one exception: an SVG
  in a `data:` URL is recoloured as a whole token (R45). Any other `url(...)` keeps its text and is
  put into a slot of its own, so that another picture can take its place (section 13, R68). A `#` is
  a colour only when followed by exactly 3, 4, 6 or 8 hex digits and then a non identifier
  character. An identifier is a colour only if it is in the named colour table and not in the R6
  list. Identifiers that start with `--` are never colours. A backslash and the character after it
  are one unit, inside and outside strings, and an identifier with an escape in it is never a colour
  (R53).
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
  `var(--x<S>, <CSS form>(var(--x, fallback)))`. The companion is used when the definition is known
  to us. Otherwise the browser transforms whatever the variable holds. The fallback is not
  rewritten, because the CSS form transforms the final colour. A text that names an alpha (a `/`,
  `transparent`, `rgba(` or `hsla(`) gets the form that leaves faint colours alone (COLOR.md section
  5). A bare `var(--x)` says nothing about its alpha, so a faint colour that only the browser sees
  is treated like an opaque one.
- **R13 struct.** `var(--x)` becomes `var(--x<S>, var(--x))`, and `var(--x, fallback)` becomes
  `var(--x<S>, var(--x, <fallback rewritten in struct mode>))`.
  If no companion exists the original value is used unchanged (it may be a length, not a colour).
- **R14 `background-image`, top level `var()`.** `var(--x)` becomes
  `var(--x--dmbgi, var(--x--dmbg, var(--x)))`. See R19 for what `--dmbgi` holds.
- **R15** `var()` nested inside a colour function is covered by R8: the function is wrapped as a
  whole. `var()` nested inside any other function (`calc`, `linear-gradient`, ...) is rewritten by
  R13 in place.
- **R16** Names that begin with `--dm--`, and names that end in `--dmbg`, `--dmfg`, `--dmbd`,
  `--dmbgc`, `--dmbgi` or `--dmbdc`, are ours and are never rewritten. Every other name belongs to
  the page, `--dm-accent` too.

## 5. Custom property definitions (companions)

For each declaration `--x: V` (also `@property --x { initial-value: V }`, R36):

- **R17** A literal colour becomes `--x--dmbg`, `--x--dmfg` and `--x--dmbd` with that colour in the
  three roles. Anything else is rewritten in struct mode once per role, and the three results are
  emitted the same way. Importance is copied. When the rewriting finds nothing to change (no colour
  token, no `var()`):
  - the three companions hold `V` itself if another definition of the same name in the document has
    companions, or if `V` is a colour word (`transparent`, `currentcolor`, a system colour).
    Companions are inherited like the variable: without this a block that sets `--x: transparent`
    would keep the companions of an outer `--x: #fff`;
  - otherwise nothing is emitted. Two values without a colour go on to R19 all the same: an image
    that stands beside other words (check T5), and one absolute address alone, `url(https://...)`.

  What the document knows about a name is its **level** (`Level` in `companions.ts`): 0, no
  definition has given it companions so far; 1, it has one for each role; 2, it also has parts of
  R19. A level only goes up, and it is known in the order of the walk. So a definition without a
  colour that is walked before the first one with a colour gets no such reset. A template notes the
  lowest level that a definition of each name was written for (section 13). When the document knows
  more by then, a copy of the sheet and a template from an earlier visit are not used but walked
  (RUNTIME.md, sections 6 and 12). A sheet without copies is not walked again for that. When a
  linked one is walked in part a second time, because it has lost a shorthand (R25), the rules that
  lack a reset by then are walked too. A definition that is the first one with parts of its name
  (`--z: 1px solid var(--l)`) gets the resets for the parts that it lacks in the same round, and
  none in a sheet that has lost nothing.

- **R18** If `V` is exactly one `var(--y)` or `var(--y, ...)` token, also emit
  `--x--dmbgc: var(--y--dmbgc)`, `--x--dmbgi: var(--y--dmbgi)`, `--x--dmbdc: var(--y--dmbdc)` so
  that alias chains keep working (check T25).
- **R19** If `V` has more than one token or more than one comma separated layer, or is one absolute
  `url(http...)`:
  - if any layer holds an image token (`url`, `image`, `image-set`, `cross-fade`, `element`,
    `paint`, any gradient function), emit `--x--dmbgi` = for each layer its image token rewritten in
    struct mode with role `bg`, or `none` for a layer without one, joined by `, `;
  - emit `--x--dmbgc` = the last colour token of the last layer as `bg`. Without one, and only if
    `V` holds an image, it is the last `var()` of that layer;
  - when there is exactly one layer, emit `--x--dmbdc` = that colour token as `bd`. Without one it
    is the last `var()`, and only if a line style stands beside it (`solid`, `dashed`, `dotted`,
    `double`, `groove`, `ridge`);
  - if another definition of the name has these parts, the ones that this definition lacks are
    written as `initial` (or as the CSS-wide word that `V` is), for the reason given in R17.

  A variable that holds one relative `url()` and nothing else gets no companion. Such an address
  counts from the sheet that uses the variable, not from the one that defines it, so what it means
  is not known here (limit L18).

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

- **R21 colour.** If `background-color` is pending: the literal colour of the last layer, as `bg`.
  If there is none, the top level `var()` token `V` of that layer that holds the colour. With
  several of them the names decide: names that say something else are set aside
  (`/width|size|style|offset|thick|weight|radius|position|repeat|image|icon|url/i`), then the first
  name that says colour is taken (`/colou?r|clr|paint/i`), else the first one that is left, else the
  first of all. In `background` the colour mostly stands in front. When `V` is the only token of the
  layer, `var(--x--dmbgc, var(--x--dmbg, <CSS form bg>(V)))`, otherwise
  `var(--x--dmbg, <CSS form bg>(V))`. If neither exists, emit nothing. Like every background colour
  it is written as the pair of R46.
- **R22 image.** If `background-image` is pending:
  - the value is one layer without an image token and with exactly one `var()` token, alone or
    beside other words: `var(--x--dmbgi, var(--x--dmbg, <the original token>))`. When the variable
    holds no image this is invalid, which is `none`, as on the page;
  - otherwise, only when at least one layer has a gradient or a `url()` **and** no layer has a
    `var()` token without an image token: for each layer its image token rewritten (struct, `bg`) or
    `none`, joined by `, `. In all other cases emit nothing, the original image stays. A plain
    `url()` is written too, because another picture can take its place (R68).

Why R22 is careful: if one of several layers is `var(--img) no-repeat`, we cannot know whether
`--img` holds an image, and writing `none` for it would delete a picture.

Border family, `outline`, `column-rule` (role `bd`, or the role that R47 gives a line colour),
`text-decoration`, `-webkit-text-stroke`, `text-emphasis` (role `fg`):

- **R23** `border-color`, `border-block-color`, `border-inline-color` hold 1 to 4 colours. Rewrite
  each as a pure colour (each token gets its own R47 decision) and assign them to sides the way CSS
  does (1 value: all, 2: vertical and horizontal, 3: top, horizontal, bottom, 4: top, right,
  bottom, left).
- **R24** The others: the last literal colour token as a pure colour of the role. If there is none,
  the top level `var()` token that holds the colour. With several of them the names decide as in
  R21, but here from behind: the last name that says colour, else the last one that says nothing
  else, else the last of all (`outline: var(--ring-color) solid var(--ring-width)`, fixture F21).
  When it is the only token, for the `bd` shorthands
  `var(--x--dmbdc, var(--x--dmbd, <CSS form bd>(V)))`, otherwise `var(--x<S>, <CSS form>(V))`. Emit
  the result for each pending target longhand. For the `bd` shorthands the role of a literal token,
  and of a `var()` token that stands beside other tokens (`border: 1px solid var(--c)`), is decided
  by R47 first: `bg` or `fg` gives `var(--c--dmbg, <CSS form bg>(V))` or the `fg` twin, a kept line
  copies the token. A `var()` that is the whole value keeps the `--dmbdc` form above: the walker
  cannot see the colour inside it.

An honest limit of R21 and R24: when the `var()` that was chosen is not a colour
(`border: 1px solid var(--w)`, or several names that say nothing), the wrapped value is invalid at
computed-value time and the longhand falls back to its initial value (`currentcolor` for borders,
`transparent` for `background-color`). For borders that equals what the browser would show for an
invalid colour. For backgrounds it can remove a colour when the variable held, for example, a
position. The spike took the last `var()` in every case. Real pages with the colour in front of a
width asked for the names.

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
  5. Keep `{ property, value, important }` with its block, and the block under that canonical
     selector text.

  The index is built when the first rule of a sheet has pending longhands that no readable shorthand
  explains. Then the blocks with the `selectorText` of the rule are looked up. A block belongs to
  the rule only when the browser reads the same declarations out of both: its text is parsed in the
  scratch sheet, and its `cssText` has to equal the one of the rule. Of several equal blocks each is
  used once, in order. So the same selector in two at-rules gets its own entries, and a rule that
  the page has edited since recovers nothing. The entries go into R20 to R24, after the readable
  shorthands, the last one of the block first. An entry is used only if
  `CSS.supports(property, value)` is true: the browser itself must accept the text as that
  declaration, so a declaration that it refused on the page is never recovered (check T52). Ask at
  this point of use and keep the answer on the entry. Asking for every hit of the scan was slow
  (PITFALLS.md P52). What the entries produce is checked again when it is written, like every
  declaration (R55).

- Source text comes from `<style>.textContent` (available at once), from the service worker fetch
  for cross-origin sheets, and for same-origin `<link>` sheets from a fetch of their URL, which
  begins with the first rule that has lost something (RUNTIME.md, "Late fix-up"). Constructed sheets
  have no source text, and none is fetched for a sheet that a readable sheet imports: there the
  pending longhands stay unmirrored. A rule with a longhand that stays unexplained is counted as
  `lost` (limit L4).

## 7. Gradients and gradient text

- **R26** `background-image` with any colour token or `var()`: rewrite in struct mode with role
  `bg`. `url()` layers are kept (made absolute, or recoloured when they are SVG icons in a `data:`
  URL, R45, or replaced by another picture, R68). A value without colours is still mirrored (R3).
  The colours of a gradient are no surfaces: a stop with a low alpha is one end of a fade, so the
  rule for faint colours (COLOR.md section 4) does not count in it.
- **R27** Text painted with a gradient (`background-clip: text` plus transparent text fill) needs
  ink colours, not background colours, and the clip is often declared in another rule than the
  gradient. The same trick serves R44 and R46, so here it is in full. Two custom properties are
  registered in the base sheet (section 10) with the syntax `*` and `inherits: false`: the
  **switch** `--dm--clip` and the **helper** `--dm--g`.
  - a value that holds a gradient and a colour or a `var()` is emitted as two declarations:
    `--dm--g: var(--dm--clip) <the value rewritten with role fg>;`
    `background-image: var(--dm--g, <the value rewritten with role bg>);`
  - a block that declares `background-clip: text` or `-webkit-background-clip: text` gets
    `--dm--clip: ;` (empty value) as its last declaration.

  On an element without the clip, `--dm--clip` is not set, `--dm--g` is invalid, and the fallback
  (the `bg` variant) is used. On an element with the clip, `--dm--g` is the `fg` variant.
  `inherits: false` stops both from leaking to children (checks T17, T17b, T17c).

## 8. Shadows, blend modes and filters

- **R28** Colours of a shadow use role `bg`: a dark shadow stays dark, a light glow or inset
  highlight becomes dark, a faint one too (checks T10, T10b, T10c). But a layer of `box-shadow` can
  be a line, and then it gets the role of a line: `0 0 0 1px rgb(0 0 0 / .1)` is the edge of a card,
  `0 1px 0 #ddd` a hairline below a row (`src/core/rewrite/shadows.ts`, fixture F23, "a thin shadow
  without blur is a line (R28)" in `tests/unit/rewrite/declarations.test.ts`).
  - It is a line when it has no blur (the third length is 0 or missing) and when its offsets and its
    spread are at most 4 px. What is wider is a ground of its own or a film over the page. `px`,
    `em` and `rem` are read, other units count as wide. Of `calc()`, `min()`, `max()` and `clamp()`
    the largest length in it counts, and a spread that stands in a variable counts as thin. A layer
    without an offset and without a spread draws nothing.
  - Its role comes from R47. A line inside the box (`inset`) lies on the ground of its own rule. One
    outside lies on what is around the element, so that is looked up as for a thin shape (R49). On a
    ground that stays the layer is copied.
  - A line along one side can also be a shine or a shade that gives a button its depth, and that is
    no line for the eye (`shadowRole()` in `lines.ts`). So where R47 says `bd`, these keep role
    `bg`: a line that is as light as its ground or lighter, because nobody sees it on the page
    either. When the ground is not known, one along a single side with an L of 0.6 or more, and a
    darker one along a single side with `inset`. A ring (no offset, only a spread) on an unknown
    ground is a line.
  - In a custom property (the companion `--x--dmbg`) the ground is never known. Nor is it known if
    the shadow is one of a box or of a text, so only a layer with all 4 lengths counts there: a
    `text-shadow` has 3 at most.
  - The colour of a line is no end of a fade, so an alpha below 0.305 is read as in a border
    (COLOR.md, section 4).
- **R56 blend modes.** A `mix-blend-mode` that darkens (`multiply`, `darken`, `color-burn`, or a
  `var()`, pattern `/multiply|darken|burn|var\(/i`) is written as
  `mix-blend-mode: var(--dm--blend, <value>)`. Any other value is copied. The base sheet sets the
  switch on pictures: `:where(img) { --dm--blend: normal }`. Shops multiply a product photo with a
  grey tile, so that its white plate is not seen. On a dark tile the whole photo would be gone. Now
  the photo is seen, and its plate too (limit L17). Everything that is no `<img>` keeps the mode of
  the page. In a survey of 36 shops such a mode always stood on the `<img>` itself (28.12.2026,
  limit L24).
- **R57 shadows in filters.** The colours in a `filter` are those of a `drop-shadow()`: role `bg`
  like every shadow with a blur (R28), and a `var()` as in R13. A filter without a colour is copied
  (R3). In a keyframe a filter is written only when it has a shadow, and in a `style=""` only when
  it has a shadow or a function that R58 turns. Nothing else competes with these two kinds of
  blocks, and a copy there would stop an animation of the page.
- **R58 filters that turn dark and light around.** A page makes a black icon white with `invert(1)`
  or `brightness(0) invert(1)`, because it knows the colour of the icon and of the bar it lies on.
  On a dark page both can be another colour already: the filter would turn a light icon black. So a
  filter is read as a curve from lightness to lightness (`effectOf()` in
  `src/core/rewrite/filters.ts`). `brightness()`, `contrast()` and `invert()` count. `grayscale()`,
  `sepia()`, `saturate()` and `hue-rotate()` are passed over. Every other function (`blur()`,
  `drop-shadow()`, `opacity()`, a `var()`) is the _rest_.

  | What the filter does                            | Example                   | Written as                                                                                                         |
  | ----------------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------ |
  | everything comes out in one grey below 0.5      | `brightness(0)`           | the filter, and behind it `var(--dm--keep, invert(1) hue-rotate(180deg))`                                          |
  | everything comes out in one grey of 0.5 or more | `brightness(0) invert(1)` | copied                                                                                                             |
  | dark comes out light, and light dark            | `invert(1)`               | `--dm--turns: 1; --dm--i: var(--dm--own, var(--dm--keep)) <the filter>; filter: var(--dm--i, <the rest, or none>)` |
  | anything else, also `invert(1)` twice           | `brightness(1.1)`         | R57                                                                                                                |

  An `invert()` of 0.3 to 0.7 leaves one grey, above 0.7 it turns. No mirror changes what an
  `<img>`, a `<video>` or a `<canvas>` shows, so what the page turns there has to stay turned: the
  base sheet sets `:where(img, video, canvas) { --dm--own: }`, and the helper then holds the filter
  of the page. An `<img>` with such a filter is left alone by section 18 (R60). `--dm--keep` does
  the same in a part that keeps the colours of the page (R71).

  `--dm--turns` only says that the page has turned the element. On `html` and `body` that can be its
  dark mode, and with our mirror in the page the filter itself cannot be seen any more (RUNTIME.md,
  section 10, "Pages that turn their colours around").

  A variable that holds a whole filter, 2 functions or more, gets only `--x--dmbg`, made in the same
  way, and `--dm--turns` where it is declared. One function alone can be a part of a filter that is
  put together somewhere else, so it is not read (limit L25). In a keyframe a filter is never read
  like this.

## 9. At-rules

| Rule                                                                                                         | Mirror                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **R29** `@media`                                                                                             | same condition. Skipped completely when the media list is print only: **every** query of the comma separated list starts with `print` or `only print` (per query: `/^\s*(only\s+)?print\b/i`). `@media not print` and `@media print, (min-width: 1px)` apply on screen and are mirrored (checks T19 to T19d)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| **R30** `color-scheme: X`                                                                                    | `color-scheme: dark`. A CSS-wide keyword is copied instead, like every tracked declaration (R3): a later `color-scheme: inherit` of the page must still beat the mirror of an earlier `color-scheme: light` (checks T18, T18b). Only `initial` is not copied: it means light, so it becomes `dark` too                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| **R59** `all: X`                                                                                             | a CSS-wide word is written for every property that has a mirror (`color-scheme` becomes `dark` for `initial`, R30). Without it the block would reset the colours of the page, and the mirrors of earlier rules would shine through. Not for `background-clip` and not for the properties that are only read. Beside other declarations `all` itself reads back empty, so the word is read from `math-depth`, a property that nobody sets. `all: var(--x)` gives nothing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| **R31** `@supports`, `@container`                                                                            | same condition text                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| **R32** `@layer name { }`                                                                                    | `@layer name { }`, which appends to the same layer. Statement form `@layer a, b;` is not copied. The first layer of a sheet is remembered for R42                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| **R33** `@scope (start) to (end)`                                                                            | same prelude (check T45). An `@scope` without a prelude is skipped and counted as `unscoped` (limit L2, check T45b)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| **R34** `@starting-style`                                                                                    | same                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| **R35** nesting                                                                                              | nested style rules are emitted nested, with their own `selectorText`. `CSSNestedDeclarations` (bare declarations after a nested rule) are emitted in place                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| **R36** `@property --x`                                                                                      | if `initial-value` yields companions (R17 to R19): `:root, :host { <companions> }`. `CSSPropertyRule.name` comes unescaped and is written escaped, and the initial value is raw text that is checked like any declaration (R55, check T53)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| **R37** `@keyframes`                                                                                         | if any keyframe has a colour declaration: emit the whole `@keyframes <name>` again, each keyframe with its original declarations plus the mirrored ones. The later definition of the same name replaces the page's. In a frame `background-color` has no helper (R46) and no switch is set: a custom property without a type changes in one jump, in the middle, where a colour fades. A paint needs its helpers (R44). So each frame has its own ones, with its number behind the name (`--dm--f-0`, `--dm--f1-0`, `--dm--f-1`), and all of them are written once in `from,to{...}`, by the gate like every other block: they have one value all the time, and the paint itself fades (`tests/e2e/odd-pages.spec.ts`, "a paint that fades in a drawing does not jump"). The original declarations come from the keyframe's `style.cssText`, which is raw text: it is split with `declList()` and every declaration is checked on its own, so one that ends open is left out and the others stay. The name is written with `escapeIdent()` (R55, check T55) |
| **R38** `@import`                                                                                            | the imported sheet is walked in place, wrapped in the import's `@layer`, `@supports` and `@media` conditions, with URLs resolved against the imported sheet: `@supports` inside `@media` inside `@layer`. Each wrapper is a block of R55. Sheets that import each other are walked once, and at most 5 deep                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| **R39** `@namespace`                                                                                         | copied to the top of the mirror when its text is closed (R55), in front of a `@media` wrapper                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| **R40** `@font-face`, `@page`, `@counter-style`, `@font-feature-values`, `@view-transition`, `@position-try` | ignored                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

A `<style media="...">`, `<link media="...">` or sheet with a `media` list: the whole mirror is
wrapped in `@media <that list>`, and dropped if it is print only. "Print only" is always the test
of R29, also for the media of an `@import` and in the surface index of R48. An earlier version
asked "contains `print`, and neither `screen` nor `all`", which wrongly dropped `not print`
(PITFALLS.md P35). A disabled sheet has no mirror.

Every sheet we adopt (curtain, base, attributes, mirrors, inline, images, kept) is created with
`new CSSStyleSheet({ media: 'screen, okdark' })`, so printing uses the page's original colours
(check T31). The unknown media type `okdark` never applies. It marks a sheet as ours, also for an
engine of another version of the extension that starts in the same document (`src/engine/own.ts`).

## 10. Base sheet

First of our sheets in the document. A shadow root gets it as well when one of its mirrors has a
switch of R56 or R58 in it, because the rules of a document do not reach the pictures inside a
shadow root (`hasSwitch` in `src/engine/sheets.ts`). It comes too when script adds the first such
rule later. `BASE` in `src/engine/attributes.ts`:

```css
:root {
  color-scheme: dark !important;
}
/* the same for each name of the table below */
@property --dm--clip {
  syntax: '*';
  inherits: false;
}
:where(:root) {
  fill: currentColor;
}
:where(img) {
  --dm--blend: normal;
}
:where(img, video, canvas) {
  --dm--own: ;
}
```

- `color-scheme: dark` switches native form controls, scrollbars, system colours, the default
  canvas and `light-dark()` to dark. This single rule is what fixes plain inputs, checkboxes,
  radios, selects and buttons that the page did not style.
- `fill: currentColor` at zero specificity: SVG shapes without any fill are black by default and
  would vanish. `fill` is inherited, so this makes them follow the text colour. Explicit
  `fill="none"`, fill attributes and inherited fills still win (4 checks T16).
- The helpers belong to one element, so they must not reach its children:

  | Name                                        | Kind   | Rule | Holds                                                                                          |
  | ------------------------------------------- | ------ | ---- | ---------------------------------------------------------------------------------------------- |
  | `--dm--clip`                                | switch | R27  | the background is clipped to the text                                                          |
  | `--dm--g`                                   | helper | R27  | the gradient in ink colours                                                                    |
  | `--dm--mask`                                | switch | R46  | the element is painted through the mask of an icon                                             |
  | `--dm--m`                                   | helper | R46  | the background colour as ink                                                                   |
  | `--dm--f`, `--dm--f1`, `--dm--s`, `--dm--o` | helper | R44  | another colour of `fill`, `stroke` and `stop-color`                                            |
  | `--dm--blend`                               | switch | R56  | the element is a picture: it is not blended with a dark ground                                 |
  | `--dm--own`                                 | switch | R58  | the element is a picture: a filter of the page that turns it stays (R69 sets it too)           |
  | `--dm--i`                                   | helper | R58  | the filter of the page                                                                         |
  | `--dm--turns`                               | helper | R58  | the page has turned the element. Nothing in a sheet reads it, only the detection of dark pages |

- The helpers of R44 in keyframes (`--dm--f-0` and so on, R37) are not registered. They are
  inherited, and that does no harm: each keyframe that reads one belongs to a rule that sets it in
  all its frames.
- Not registered on purpose, because they have to reach every shape of a drawing: the switches
  `--dm--flip`, `--dm--mixed`, `--dm--line`, `--dm--keep` and `--dm--bar` of R44. They are set at
  the root of a drawing and inherited. The same goes for `--dm--p0`, `--dm--p1` and so on, the
  pictures of R68: they are set at the root of the document. A kept part (R71) sets `--dm--keep` on
  itself and on everything in it.

## 11. Inline styles and presentational attributes

- **R41 inline `style=""`.** For an attribute text that matches
  `/color|background|border|outline|fill|stroke|shadow|mask|blend|invert|brightness|--/i`, run the
  block rules on `element.style` and emit what comes out changed:
  `:where([style="<exact attribute text>"]) { <declarations, all !important> }`. What stays as it is
  needs no rule, because an inline declaration is stronger than our sheets. The attribute text
  is written with `cssString()` (R51), never pasted: a form feed in it would otherwise end the
  string (check T46). An attribute text with U+0000 or half a surrogate pair gets no rule (R51).
  `!important` is needed to beat the inline declaration, which is not important itself. The
  `:where()` keeps the specificity at zero, so every mirrored page rule with `!important` and a
  specificity above zero still wins, as it does on the page: `.x { color: red !important }` beats an
  inline `color` (check T14c). With a bare `[style="..."]`, specificity (0,1,0), our later rule won
  that tie (PITFALLS.md P36). One tie remains: a page rule with `!important` and zero specificity
  (`*`, `:where()`) loses to ours, because ours comes later (rare). One rule serves every element
  with the same text.

  When the same declarations come with a second text, they get one rule for every text that has the
  parts they are from: `:where([style^="color: red;"][style*="; background: #eee;"]) { ... }`. So an
  element that script moves needs no new rule in each frame (DECISIONS.md, D58). That is right only
  where the declarations of the whole text are what its parts give one by one. A text where they are
  not (a property twice, a thin shape of R49, a mask) has its exact rule, which comes later than the
  ones for parts and then holds all its declarations. A part is found as text (limit L41). Order,
  numbers and lists: RUNTIME.md, section 7.

  A text of more than 2000 characters is known by its first and its last 400 characters:
  `:where([style^="..."][style$="..."])` (limit L30). In such a text mostly one value is long, a
  picture in a `data:` address. A declaration of ours that is longer than 2000 characters is left
  out, whatever the length of the text is, and the others are written.

- **R42 presentational attributes.** Emitted as `:where([attr="value"]) { ... }`, the value written
  with `cssString()` (R51, check T46c):

  | Attribute                               | On                                 | Property                                 | Role |
  | --------------------------------------- | ---------------------------------- | ---------------------------------------- | ---- |
  | `bgcolor`                               | any element                        | `background-color`                       | `bg` |
  | `bordercolor`                           | `table`                            | the 4 border colours                     | `bd` |
  | `text`                                  | `body`                             | `color`                                  | `fg` |
  | `link`, `vlink`, `alink`                | `body`, applies to the links in it | `color`                                  | `fg` |
  | `color`                                 | `font`                             | `color`                                  | `fg` |
  | `color`                                 | `hr`                               | `background-color`, the 4 border colours | `bd` |
  | `color`, `fill`, `stroke`, `stop-color` | `svg` and everything in it         | the property of the same name            | `fg` |
  - The HTML attributes are read the old way (`src/core/color/legacy.ts`): every text is a colour
    except an empty one and `transparent`. An SVG value has to be a literal colour, a `var()` or a
    colour function.
  - The rules for `fill`, `stroke` and `stop-color` name no `svg` ancestor. The copy that `<use>`
    makes of a drawing has none (PITFALLS.md P55).
  - **Their place in the cascade.** On the page an attribute loses to every rule. Zero specificity
    and a place **before** the mirrors do the same for rules outside of layers, but a rule inside a
    layer would lose to ours. So when a sheet of the root declares a cascade layer, the whole
    attributes sheet is put into the **first** one, the layer that loses to everything (`firstLayer`
    in `src/engine/sheets.ts`, checked as a prelude like any other name). This took limit L15 away.
    Such a sheet is there as soon as the layer is known, also without a rule: put in between later
    it would have the browser lay out the whole page again (PITFALLS.md P97).
  - One more rule joins the sheet when an element has a `placeholder`:
    `::placeholder { color: #a8a8a8 }`. The browser's own colour for it is made for a white field
    and stays the same in a dark one.

- Limits and the runtime side (changes, cost caps): RUNTIME.md, "Inline styles".

### Inline SVG

Icons are ink, pictures are not: in a chart with a white plate and black bars, ink would turn the
bars light and leave the plate white. The same `fill="#333"` can stand in an icon and in a chart,
and no element may be marked. So a paint is written together with the other colours that it may
need, and a rule for the root of a drawing sets the switches that choose one of them (the trick of
R27). A **drawing** is an outermost `svg` or a `symbol`. Code: `src/engine/drawings.ts`, `paints.ts`
and `shapes.ts` in `src/core/rewrite`. The reference engine has neither rule. Fixture F26.

- **R44 paints.** A literal `fill`, `stroke` or `stop-color` is ink with another colour behind a
  helper, wherever it comes from: an attribute, an inline style or a page rule. The first row that
  fits:

  | The paint                                                                  | Switch at the root | Its other colour         |
  | -------------------------------------------------------------------------- | ------------------ | ------------------------ |
  | _pale_: alpha 0.5 or more, L 0.8 or more, C below 0.05                     | `--dm--flip`       | role `bg`, a stroke `bd` |
  | _vivid_: L 0.5 or more, C 0.1 or more                                      | `--dm--mixed`      | the colour of the page   |
  | any other `stroke`                                                         | `--dm--line`       | the colour of the page   |
  | any other `fill` or `stop-color`                                           | `--dm--keep`       | the colour of the page   |
  | the same, a dark grey `fill`: alpha 0.5 or more, L below 0.6, C below 0.06 | also `--dm--bar`   | role `bd`                |

  `fill: #333` is written as:

  ```css
  --dm--f: var(--dm--keep) #333;
  --dm--f1: var(--dm--bar) <#333 as bd>;
  fill: var(--dm--f1, var(--dm--f, <#333 as fg>));
  ```

  A paint that goes through `var()` has no helper: its colour is not known, so it is always ink. In
  keyframes each frame has helpers of its own (R37).

- **R43 what a drawing is.** A drawing is looked at as a whole when the paints that were met in it
  weigh 2 or more: a literal paint or `currentColor` weighs 1, a pale one 2, and so do a text, a
  mask, a pattern, a `<style>` and `preserveAspectRatio="none"`. Below that it is an icon in one
  colour and needs no rule. The first class that fits:

  1. every text in it is pale: it was made for a dark ground. _Keep_;
  2. the first shape that can be seen covers the whole drawing (within 2%), and its colour stays
     (COLOR.md section 4), or it is the plate of a code to scan with at most 2 colours. _Keep_;
  3. it has a text: a chart. _Flip_, and `--dm--bar` for its shapes and for groups without a text,
     because the bars of a chart are large and must not be as light as its text;
  4. it has more than 3 colours that are not vivid: a picture. _Keep_;
  5. it is 1.2 to 2.2 times wider than high, has more than one colour, one of them with a C of 0.08
     or more, and a plate or a stripe from edge to edge: a flag or a card. _Keep_;
  6. it has a pale and a dark paint: an icon with inner contrast. A shape that names no paint is
     black. _Flip_;
  7. it has a vivid paint and another one: a logo. Only `--dm--mixed` is set;
  8. anything else is ink.

  _Flip_ sets `--dm--flip` and `--dm--mixed`. _Keep_ sets `--dm--mixed`, `--dm--keep` and
  `--dm--line` and takes `--dm--flip` back. A code to scan is a path of 200 characters or more that
  holds only straight lines and 30 outlines or more, or 25 `rect` or `use` elements of one height
  (`isCode()` in `src/core/rewrite/shapes.ts`). The question goes through the shapes one by one, and
  the markup of a drawing is never read as text.

  The rule is `svg:where(<what decided>)`: the selector names the attribute values of the paints
  that made the decision, with `:has()`, so all drawings with these paints share one rule. The rule
  of a _keep_ is `svg:not(a):where(...)`, one step stronger, because a picture has pairs of colours
  that also occur in icons. It adds `fill: #000` when a shape in the drawing names no paint. At most
  100 elements of a drawing are looked at. Four rules are always there: a `mask` keeps its paints,
  because they are luminance and no colour. A `mask` is black by default (without that rule its
  shapes would inherit the light ink of the page), except when it, or an element around it, has a
  `fill` attribute: its shapes inherit that one. A `pattern` flips. And a drawing that is stretched
  with `preserveAspectRatio="none"` flips and keeps the rest, because it is the edge of a section.

  Why at the root: a condition with `:has()` at every paint made a style recalculation 7 times
  slower (DECISIONS.md D34).

## 12. Acceptance: the mechanism checks

`tests/browser/mechanisms.spec.ts` runs them against the product. They were ported from
`research/spike/mechanisms.html` and `mechanisms.mjs` and kept their names:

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

## 13. Template format

A walk gives a **template**: mirror text with colour slots left open, so that a parameter change
needs no CSSOM walk. (The reference engine emits final CSS text.) Code: `src/core/template/slots.ts`
and `src/engine/walker.ts`. Templates are kept for the next visit (RUNTIME.md, section 12).

Eight slot kinds, written with control characters that page text cannot bring in:

```
\x01 L <role> \x02 <colour source text> \x03                      literal        (R7)
\x01 S <role> \x02 <colour source text> \x03                      faint literal in struct mode
\x01 A <role> \x02 <"rgb(R G B)"> \x02 <alpha var text> \x03      literal + alpha var (R9)
\x01 D <role> \x02 <expression text> \x03                         dynamic, wrapped in the CSS form (R8, R12)
\x01 T <role> \x02 <expression text> \x03                         dynamic, its text names an alpha
\x01 U <role> \x02 <colour source text> \x03                      literal inside a data URL (R45)
\x01 P b \x02 <the whole url() token, absolute> \x03             picture (R68)
\x01 N b \x02 \x03                                              the share of black for white (R69)
```

`S` and `T` exist because of faint colours (COLOR.md section 4). An `L` slot with a low alpha keeps
its look. In struct mode (section 4: gradients, shadows, values of several tokens) a low alpha is
taken for one end of a fade, so that colour is an `S` slot and is transformed like an opaque one. A
`T` slot gets the CSS form that looks at the alpha, a `D` slot the shorter one. Role `f` and struct
mode always take `D`.

A `U` slot is rendered like `L` and then passed through `encodeURIComponent`, because it sits
inside the percent-encoded SVG of R45. The SVG text around the slots is encoded at walk time. The
ink of black that R45 writes for `currentColor` and for the root `fill` is a `U` slot with the
source `#000`. A `U` slot carries role `f`, or `b` for a pale paint that the inner contrast rule
of R45 flipped.

A `P` slot is written for every `url()` token but the drawings of R45. A token that section 18 can
have another picture for (an `http(s):` address, or a `data:` image that is no SVG, up to 32 KB) is
rendered as `var(--dm--p<N>, <the token>)`, with one name for each token. In the page the switch of
a kept part stands around it (R68):
`if(style(--dm--keep):<the token>;else:var(--dm--p<N>, <the token>))`. Every other token, and all of
them when `processImages` is off, are rendered as they are. So is a new one when those with a name
have 4 000 000 characters in all (RUNTIME.md, section 15). The property has no value at first, so
the page's own picture is seen. A new picture becomes its value, and no mirror is written again.

An `N` slot (`SHADE`) holds nothing and becomes a number: the share of black with which white
becomes the ground of the page, `1 - <grey byte of the ground> / 255` with 2 decimals. It is 0.93
with the defaults, 1 for "oled" and 0.89 for "soft". It stands in the filters and mixtures of R67
and R69.

`<role>` is one character: `b`, `f`, `d`. Slots never nest. Page text that holds one of the three
control characters is refused by the output gate like open text and counted in `unclosed` (R52), so
a slot in a template is always ours.

`makeRender(params, { names, keeps })` gives the function that turns template text into CSS text: it
cuts the text at the slot marks and fills each part, with a memo of 4096 colours per role. `names`
holds the properties of the `P` slots. With `keeps`, which is what the engine does, every slot but
`U` and `P` is filled with the pair of R70, and a `P` slot gets the switch. That function has 2
more: `made()` says what a colour of the page becomes, and `sourcesOf()` goes the other way: which
colours of the page became this one of ours (RUNTIME.md, sections 10 and 16). It asks a map that is
filled with the memo and forgotten with it (PITFALLS.md P154). It lives in the core library and is
the only place that calls the role transforms at run time.

A template is plain data: `{ head, parts, stats, levels }`. `parts` holds the text of each top-level
rule, empty for a rule that needs no mirror, so that an edited sheet can replace single rules
(RUNTIME.md section 6). For a sheet that nobody edits it is one text. `head` holds the `@namespace`
rules, which have to stay in front of a media wrapper. `levels` holds the level of R17 for each
variable that the sheet defines. `stats` is
`{ rules, lost, unscoped, unclosed, asked, errors, layer, darkFor, movesAll }`. `unclosed` counts
the declarations and blocks that the writers of R55 refused, `asked` the questions they put to the
parser (R52), `layer` is the name of the first cascade layer (R42), `darkFor` holds the selectors of
the rules whose `color-scheme` is dark for everybody or a `var()` (RUNTIME.md, section 10),
`movesAll` the media lists of the rules for `*` that have a transition (RUNTIME.md, section 5).

The writers of R55 check a declaration as it will be written: the walker renders the declaration
with the current parameters and checks that text. The verdict does not depend on the parameters,
because they change only numbers inside our own text, so a parameter change needs no new check. A
prelude holds no slot and is checked as it is. A cached template was judged by the parser of the
browser that built it, so a cache record is bound to the browser's major version as well as to
the build: a record from another version is not used (RUNTIME.md, section 12).

What one declaration becomes is remembered per property, role and importance for up to 20 000 values
of a document, because style sheets repeat themselves. A value with a `url()` is not remembered: the
same relative URL is another file in another sheet.

The decisions of sections 15 and 16 are made at walk time and frozen into the template: a line that
became `bg`, `fg` or `bd` is an ordinary slot with that role character, a kept line is plain text
without a slot. This works because none of those rules reads a parameter (the "stays" test has fixed
numbers for exactly this reason) and because the surface lookup of R48 reads only the sheet that is
being walked. One thing reaches further than its own sheet: the resets of R17 depend on the names
that earlier sheets of the document gave companions to. That is what `levels` is for.

## 14. Known limits

| Id  | Limit                                                                                                                                                                                                                                                                                                                                                            | Effect                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Plan                                                                                                                                                                                                                                                                                                                                    |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L1  | anonymous `@layer { }` and anonymous layered imports cannot be reopened                                                                                                                                                                                                                                                                                          | their mirror lands in a new, last layer and can beat a later named layer for the same property                                                                                                                                                                                                                                                                                                                                                                                                                            | accept, fixture documents it                                                                                                                                                                                                                                                                                                            |
| L2  | `@scope` without a prelude (scoped to the parent of its `<style>`)                                                                                                                                                                                                                                                                                               | cannot be expressed in a constructed sheet, rules stay unmirrored                                                                                                                                                                                                                                                                                                                                                                                                                                                         | accept, counted as `unscoped`, not as `lost` (check T45b). The document is degraded                                                                                                                                                                                                                                                     |
| L3  | inline `style` with `!important`                                                                                                                                                                                                                                                                                                                                 | cannot be overridden by any sheet                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | accept                                                                                                                                                                                                                                                                                                                                  |
| L4  | lost shorthands inside constructed sheets and inside sheets that a readable sheet imports                                                                                                                                                                                                                                                                        | no source text, those longhands stay unmirrored                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | accept, count as `lost`. Of 131 real pages 10 have an `@import`, 7 of them one that can be read, and there 1 rule of 1 page is lost, for 0 elements (29.12.2026). In linked sheets 51 of the 131 pages have such rules, and R25 gets them back. For imported ones it would take about 20 lines and one more request for each such sheet |
| L5  | computed values of dynamic colours serialise as `oklch(...)`                                                                                                                                                                                                                                                                                                     | page scripts that parse computed colours with an `rgb(` pattern fail on them                                                                                                                                                                                                                                                                                                                                                                                                                                              | companions keep most values literal                                                                                                                                                                                                                                                                                                     |
| L6  | transforms are per colour, not per text and background pair                                                                                                                                                                                                                                                                                                      | contrast can drop on vivid backgrounds (COLOR.md, section 8)                                                                                                                                                                                                                                                                                                                                                                                                                                                              | accept. The parameters are chosen for it, "Check this page" in the popup finds such texts, and the pair rule was measured and is not worth its code (DECISIONS.md, D67)                                                                                                                                                                 |
| L7  | `<canvas>`, `<video>`, cross-origin iframes we may not script                                                                                                                                                                                                                                                                                                    | untouched: a dark drawing on a canvas stays dark, a video keeps its white ground. Image files are handled since M8 (section 18)                                                                                                                                                                                                                                                                                                                                                                                           | accept                                                                                                                                                                                                                                                                                                                                  |
| L8  | `attr()` colours, `border-image`, CSS `paint()` worklets                                                                                                                                                                                                                                                                                                         | untouched                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | none                                                                                                                                                                                                                                                                                                                                    |
| L9  | a page edits a rule through `rule.style` (CSSOM declaration edits), or a sheet's media through its `MediaList` object (`sheet.media.mediaText = ...`, `appendMedium`)                                                                                                                                                                                            | not noticed until that sheet is walked again                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | accept, RUNTIME.md section 9                                                                                                                                                                                                                                                                                                            |
| L10 | gone: SVG paints were treated as ink everywhere                                                                                                                                                                                                                                                                                                                  | R43 and R44 tell icons, charts and pictures apart (fixture F26). Left: a paint through `var()` is always ink, and a drawing is judged by its first 100 elements                                                                                                                                                                                                                                                                                                                                                           | closed                                                                                                                                                                                                                                                                                                                                  |
| L11 | gone: a mask and the colour behind it in different rules                                                                                                                                                                                                                                                                                                         | R46 joins them with a switch. Left: a mask set by script through `rule.style` (L9)                                                                                                                                                                                                                                                                                                                                                                                                                                        | closed                                                                                                                                                                                                                                                                                                                                  |
| L12 | a line and a surface that R48 cannot connect: different sheets, no shared selector path (Bootstrap 4: `.tooltip-inner` and `.bs-tooltip-top .arrow::before`), a surface inside a feature query                                                                                                                                                                   | the line gets role `bd`: the arrow of a black tooltip is grey beside a black bubble, and a dark line in a dark part becomes light                                                                                                                                                                                                                                                                                                                                                                                         | accept, no run-time probing (DECISIONS.md, D23). To fall back to the ground of the page changed nothing (COLOR.md section 10, item 6)                                                                                                                                                                                                   |
| L13 | a light shape on a light surface, both of them backgrounds (white knob on the grey track of a switch that is off)                                                                                                                                                                                                                                                | both go dark and stay close: 1.61 before, 1.48 after. A dark knob on a grey track is easy to see, a light one would look more usual. On a vivid track 3.12 to 2.8                                                                                                                                                                                                                                                                                                                                                         | open. It needs a rule of its own for round shapes that move, and the same pattern draws empty radio buttons, holes in coupons and the dots of a timeline, which must not turn white                                                                                                                                                     |
| L14 | R45 tells an icon from a picture only by its colours, its size and the shapes that R45 names, and sees default black only in simple SVGs                                                                                                                                                                                                                         | a large decorative shape in a `data:` URL with at most 3 colours that are not vivid and a near square `viewBox` is treated as an icon: its dark paints turn light. Default black is not detected when any `<g>` carries a `fill` or the SVG has a `<style>` element, so there pale paints are not flipped. An SVG with a mask whose outer shapes name no paint keeps those shapes black. A pale glyph with a dark outline on a surface that stays dark comes out as a dark glyph with a light outline (readable, changed) | accept in v1. SVG files are judged by their pixels (R61, R65)                                                                                                                                                                                                                                                                           |
| L15 | gone: a presentational attribute beat a page rule inside a cascade layer                                                                                                                                                                                                                                                                                         | R42 puts the attribute rules into the first layer of the page (fixture F41)                                                                                                                                                                                                                                                                                                                                                                                                                                               | closed                                                                                                                                                                                                                                                                                                                                  |
| L16 | text over a picture that is not found: over a film, a canvas or a picture below 200 x 80 px, text whose picture is more than 5 elements up or that comes behind 40 other pieces, text that comes after the look, an `<img>` that a rule of the page gives a `filter` (RUNTIME.md section 15)                                                                     | light text can end up on a light picture                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | accept                                                                                                                                                                                                                                                                                                                                  |
| L17 | a photo on a light plate (a product on white)                                                                                                                                                                                                                                                                                                                    | the plate stays light, also where the page had made it disappear with a blend mode (R56). A dark plate would need the product cut out                                                                                                                                                                                                                                                                                                                                                                                     | accept                                                                                                                                                                                                                                                                                                                                  |
| L18 | a relative `url()` that is the whole value of a custom property                                                                                                                                                                                                                                                                                                  | its address counts from the sheet that uses the variable (R19), so there is no companion and the picture is not looked at                                                                                                                                                                                                                                                                                                                                                                                                 | accept                                                                                                                                                                                                                                                                                                                                  |
| L19 | pictures that are not looked at: more than 500 in one document, files over 2 MB or 24 million pixels, addresses over 32 KB, formats other than PNG, JPEG, GIF, WebP, AVIF and SVG, a JPEG file that nobody calls a logo and that has no text on it, a file of another host whose address does not say that it is a drawing and that has no text on it (R60, R67) | they stay as they are. A picture of more than 2 million pixels is looked at but not recoloured                                                                                                                                                                                                                                                                                                                                                                                                                            | accept                                                                                                                                                                                                                                                                                                                                  |
| L20 | animated files: GIF, APNG, WebP, AVIF                                                                                                                                                                                                                                                                                                                            | they stay as they are, because only their first frame could be recoloured                                                                                                                                                                                                                                                                                                                                                                                                                                                 | accept                                                                                                                                                                                                                                                                                                                                  |
| L21 | a picture of another host whose address redirects                                                                                                                                                                                                                                                                                                                | it stays as it is: the service worker follows no redirect, because only the policy of the page says where it may lead                                                                                                                                                                                                                                                                                                                                                                                                     | accept                                                                                                                                                                                                                                                                                                                                  |
| L22 | a photo that looks like a drawing: a black product, in a PNG or WebP file, on a white or a clear ground                                                                                                                                                                                                                                                          | its blacks turn light                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | accept                                                                                                                                                                                                                                                                                                                                  |
| L23 | a code to scan on a clear ground                                                                                                                                                                                                                                                                                                                                 | it is ink (R62) and comes out light on dark. On a white plate it is left alone                                                                                                                                                                                                                                                                                                                                                                                                                                            | accept                                                                                                                                                                                                                                                                                                                                  |
| L24 | `background-blend-mode`, and a blend mode on an element around a picture                                                                                                                                                                                                                                                                                         | the picture goes dark together with the ground it is blended with                                                                                                                                                                                                                                                                                                                                                                                                                                                         | accept, 0 of 36 shops do it                                                                                                                                                                                                                                                                                                             |
| L25 | a filter that is put together from several variables (Tailwind), and a filter in a keyframe that turns colours                                                                                                                                                                                                                                                   | it is not read (R58): what the mirror has turned already is turned back                                                                                                                                                                                                                                                                                                                                                                                                                                                   | accept                                                                                                                                                                                                                                                                                                                                  |
| L26 | the colour parameters and pictures                                                                                                                                                                                                                                                                                                                               | pictures follow the preset and the darkness since `1624413`. Left: in an open page plates and textures have the old colours for about half a second after a change. And what counts as dark ink (R61) is told on the default ground: a line that just counts as visible there has 1.8 to 1 on the lightest ground (`A` at 0.35, `#3a3a3a`), and a file with nothing darker in it stays as it is                                                                                                                           | accept                                                                                                                                                                                                                                                                                                                                  |
| L27 | a `<picture>` with several `<source>` elements                                                                                                                                                                                                                                                                                                                   | the rule of R68 names the first one only. Two pictures that differ in a later one alone share a rule                                                                                                                                                                                                                                                                                                                                                                                                                      | accept                                                                                                                                                                                                                                                                                                                                  |
| L28 | one light file that is used with and without text, as a background or in `<img>` elements with the same address                                                                                                                                                                                                                                                  | it gets the shade of R67 in both places                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | accept                                                                                                                                                                                                                                                                                                                                  |
| L29 | a page whose own policy allows no address for a copy (`img-src`)                                                                                                                                                                                                                                                                                                 | its pictures are changed in place as in R69. 5 of 70 pages (28.12.2026)                                                                                                                                                                                                                                                                                                                                                                                                                                                   | accept                                                                                                                                                                                                                                                                                                                                  |
| L30 | 2 `style` texts of more than 2000 characters with the same first and last 400 characters                                                                                                                                                                                                                                                                         | they share one rule (R41), so the second gets the colours of the first                                                                                                                                                                                                                                                                                                                                                                                                                                                    | accept                                                                                                                                                                                                                                                                                                                                  |
| L31 | several variables in one shorthand with names that say nothing                                                                                                                                                                                                                                                                                                   | the one in front (`background`) or the last one (all others) is taken for the colour (R21, R24)                                                                                                                                                                                                                                                                                                                                                                                                                           | accept                                                                                                                                                                                                                                                                                                                                  |
| L32 | a closed background (R69) that is not alone in its element: an icon beside a text                                                                                                                                                                                                                                                                                | it stays as the page has it, so a dark icon stays dark                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | accept                                                                                                                                                                                                                                                                                                                                  |
| L33 | the filter that R69 makes for a background belongs to a selector, not to a picture                                                                                                                                                                                                                                                                               | where an `@media` or a state like `:hover` puts another picture there, that one is turned too until the next search. At most 50 elements of a rule are looked at, and a class that is set without new elements waits for the next search                                                                                                                                                                                                                                                                                  | accept                                                                                                                                                                                                                                                                                                                                  |
| L34 | what the style sheet of another site imports from a third site that the page has not used                                                                                                                                                                                                                                                                        | it is not asked for (RUNTIME.md, section 6), so its rules stay light                                                                                                                                                                                                                                                                                                                                                                                                                                                      | accept                                                                                                                                                                                                                                                                                                                                  |
| L35 | a blocker that stops single files of an origin, or one kind of request only                                                                                                                                                                                                                                                                                      | the extension can ask for such a file: an origin counts as used as soon as the browser has loaded one file from it, and the check of RUNTIME.md, section 6 is a `fetch()` and no request for a style sheet                                                                                                                                                                                                                                                                                                                | accept                                                                                                                                                                                                                                                                                                                                  |
| L36 | gone: on a ground that stays dark only buttons kept their colours                                                                                                                                                                                                                                                                                                | R76 to R79 do the same for lines, rings, dots, labels, logos, drawings and pictures (fixture F63). Left: L37 to L39, L49 and L50, and what is larger than a label, which is ours on purpose                                                                                                                                                                                                                                                                                                                               | closed                                                                                                                                                                                                                                                                                                                                  |
| L37 | a button on such a ground that is higher than 100 px or wider than 520 px, that holds more than 30 elements, or that has a drawing of R45 in it                                                                                                                                                                                                                  | it is not kept and becomes dark                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | accept                                                                                                                                                                                                                                                                                                                                  |
| L38 | tabs and fields on such a ground                                                                                                                                                                                                                                                                                                                                 | a tab is not kept, because it belongs to what lies above or below it. A field gets only the line of R73                                                                                                                                                                                                                                                                                                                                                                                                                   | accept                                                                                                                                                                                                                                                                                                                                  |
| L39 | a ground that does not tell if it was as dark on the page: a background picture of ours, a light colour that has no mirror yet, a colour that the page itself has written with `light-dark()` (PITFALLS.md P106). One that comes from light and from dark colours while its text says nothing counts as one that was light                                       | what is on it gets our colours                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | accept                                                                                                                                                                                                                                                                                                                                  |
| L40 | a linked file that was changed in the middle and has the same size as at the last visit                                                                                                                                                                                                                                                                          | the rules that have changed get the colours of the last visit until the page rests (RUNTIME.md, section 12)                                                                                                                                                                                                                                                                                                                                                                                                               | accept                                                                                                                                                                                                                                                                                                                                  |
| L41 | the parts of a `style` text are found as text (R41)                                                                                                                                                                                                                                                                                                              | an inline style that is broken, or that holds `;color: red;` inside a string, can match the rule of another element. Only our own colours can come out of it                                                                                                                                                                                                                                                                                                                                                              | accept                                                                                                                                                                                                                                                                                                                                  |
| L42 | a dark page that does not tell with its text: the ground is dark, and the colour of `body` is the black of the browser because each part names its own                                                                                                                                                                                                           | it is `mixed` (RUNTIME.md, section 10) and gets mirrors: 6 known dark sites of about 90 pages (29.12.2026). It stays dark, only its borders and small steps change                                                                                                                                                                                                                                                                                                                                                        | accept                                                                                                                                                                                                                                                                                                                                  |
| L43 | a dark page with a large light dialog on it, mostly the question for consent on the first visit                                                                                                                                                                                                                                                                  | it is `mixed` too. It is measured again at `load` and when an attribute of `html` or `body` changes, but not when the dialog goes                                                                                                                                                                                                                                                                                                                                                                                         | accept                                                                                                                                                                                                                                                                                                                                  |
| L44 | a closed shadow root that the parser makes on a plain element (`<div><template shadowrootmode="closed">`), in a page that the engine starts with                                                                                                                                                                                                                 | it stays light. Nothing reports such a root, and to ask every element for one is slow: 2.3 to 3.2 us for each, against 0.05 us for `shadowRoot` (20 000 `<div>`, 29.12.2026). An engine that starts late asks each candidate once, and custom elements are always asked (RUNTIME.md, section 5)                                                                                                                                                                                                                           | accept                                                                                                                                                                                                                                                                                                                                  |
| L45 | mostly gone: a line that is drawn with a shadow, `box-shadow: 0 0 0 1px rgb(0 0 0 / .1)`                                                                                                                                                                                                                                                                         | R28 gives it the colour of a line since `09b92f9`: 1.25 on the page, 1.01 before, 1.23 now. In 18 CSS frameworks 179 of 2181 shadows are such lines (29.12.2026). Left: a line that is the fallback of a `var()`, and a dark one along one side with `inset` on a ground that is not known (a rule without a background, a variable). They stay as dark as they were                                                                                                                                                      | accept                                                                                                                                                                                                                                                                                                                                  |
| L46 | a page that turns its colours around on an element inside of `body`, and turns its pictures back                                                                                                                                                                                                                                                                 | only a filter on `html` or `body` counts as a dark mode (RUNTIME.md, section 10). Here the element loses its filter (R58) and the pictures keep theirs, so photos come out as negatives. Seen in the code, not tried on a page                                                                                                                                                                                                                                                                                            | open                                                                                                                                                                                                                                                                                                                                    |
| L47 | a style sheet that has another address at the next visit                                                                                                                                                                                                                                                                                                         | the cache does not find it, and it is walked again. The main sheet of youtube.com names the experiment that its visitor is in, so the second visit is as slow as the first (STATUS.md, "Cost")                                                                                                                                                                                                                                                                                                                            | accept                                                                                                                                                                                                                                                                                                                                  |
| L48 | a `<style>` with a relative `url()`, on a page that has gone to an address in another folder with `pushState()` before the engine sees it: the engine starts late                                                                                                                                                                                                | the address in the mirror counts from the new folder, while the browser stays with the old one, so the picture is missing. An engine that starts with the page sees the `<style>` before that                                                                                                                                                                                                                                                                                                                             | accept, rare                                                                                                                                                                                                                                                                                                                            |
| L49 | a ground that is painted by a `::before` or `::after`, or only in a state like `:hover`                                                                                                                                                                                                                                                                          | the look asks the element alone, so what lies on such a ground gets our colours. Read in the code, not tried on a page                                                                                                                                                                                                                                                                                                                                                                                                    | open                                                                                                                                                                                                                                                                                                                                    |
| L50 | what is drawn behind the first 10 000 elements of a page (section 19)                                                                                                                                                                                                                                                                                            | it keeps its colours only if something like it has come before. Buttons are looked at everywhere, but what is out of view waits until it is in view. Read in the code, not tried on a page                                                                                                                                                                                                                                                                                                                                | accept                                                                                                                                                                                                                                                                                                                                  |
| L51 | a ground that gets another colour without any attribute that changes: a switch between day and night in CSS alone (`:root:has(:checked)`), or `@media` when the window gets narrower (section 19)                                                                                                                                                                | what is on it keeps the colours that it had, until something else leads to a look at everything. Read in the code, not tried on a page                                                                                                                                                                                                                                                                                                                                                                                    | accept                                                                                                                                                                                                                                                                                                                                  |
| L52 | a page that has the same style sheet with a cascade layer in it twice                                                                                                                                                                                                                                                                                            | each change of ours, and of the page itself, has Chrome style and lay out the whole page again. The copy is the page's, so we cannot take it away. For a colour that script moves there an animation is used in place of rules (RUNTIME.md section 7): a page that cancels all animations shows its own colour until the next change, and an animation that it starts later on the same property wins                                                                                                                     | accept                                                                                                                                                                                                                                                                                                                                  |

## 15. Icons written into the style sheet

Checks T36 to T37b. Style sheets carry small pictures as text: the arrow of a select, check marks,
close buttons. Before these two rules they stayed dark on a dark page
(`research/spike/controls.mjs`, PITFALLS.md P30, DECISIONS.md D25). Both rules go further in the
product than in the reference engine (D35, D36).

- **R45 SVG in a `data:` URL.** A `url(...)` token of at most 16 384 characters that holds
  `data:image/svg+xml` (plain, percent-encoded or `;base64`, quoted or not) is decoded and treated
  as an icon: its paints are ink, whatever property holds it. _Pale_, _vivid_ and _dark_ mean the
  same as in R44: dark is opaque with L below 0.6 and not vivid.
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
  - Inner contrast. The icon has a dark paint when a literal one is dark, when it has a
    `currentColor` paint, or when its shapes are black by default: the root is bare (as above), the
    SVG has no `<g>` tag with a `fill` attribute and no `<style>` element, and at least one shape
    tag has no fill of its own, pattern
    `/<(?:path|circle|rect|ellipse|polygon|polyline|text)\b(?![^>]*[\s"';]fill\s*[=:])[^>]*>/i`.
    When the icon has a dark paint and at least one pale paint, every pale paint takes role `bg`
    instead of `fg` (white becomes `rgb(18, 18, 18)`). Why: with plain `fg` a dark badge with a
    white glyph came out as a light badge with a white glyph, and a white plate with a dark glyph as
    a white plate with a light glyph. Both are unreadable (PLAN.md, principle P1). Flipped, the icon
    keeps its inner contrast (checks T36i, T36k). A translucent dark paint (alpha below 0.5) does
    not trigger the flip (check T36j). Without a dark paint nothing flips: a white tick stays white
    (check T36b).
  - On a surface in the colour of the text (the surface of R48 is `currentcolor`, in a checked box
    for example) every pale paint takes role `bg` too: that surface is light on our page.
  - Grounds. A drawing in `background-image` or `background` whose paints are all pale, with nothing
    black in it, is no icon when it is stretched (`preserveAspectRatio="none"`), or more than 3
    times wider than high (or the reverse) and no logo, or when one shape covers all of it. It is a
    light texture, or a wave in the colour of what follows it, so all its paints take role `bg`.
    (Not in a variable: there it is not known what the drawing is for.)
  - A vivid paint keeps its colour when the icon has another paint beside it: the blue of a logo. An
    icon in one colour is ink like a link, a vivid one too.
  - The result is written back as `url("data:image/svg+xml,<encodeURIComponent(svg)>")` whenever
    the SVG text changed.
  - Decoding: a quoted body is CSS-unescaped first. A `;base64` body is decoded as UTF-8. Any
    other body is percent-decoded, and a `%` that starts no escape is kept.
  - Left alone: a longer token; more than 3 distinct literal paint colours outside masks that are
    not vivid (a picture, not an icon); a flag or a card, and a code to scan on a plate, by the
    tests of R43; a root `viewBox` that is more than 3 times wider than high, or the reverse (a
    band: dividers, waves), unless the drawing is a logo; no root `<svg>` tag; a body that cannot be
    decoded, that is not well-formed text or that holds one of the characters of section 13. A logo
    has 5 outlines or more, because every letter is one, has a dark paint or shapes that are black
    by default, and is not stretched. The band test reads only the `viewBox` attribute of the root
    tag. Without a `viewBox` there is no such test, and the other tests take the size from `width`
    and `height`.
  - The rule lives in the value scanner, so it applies wherever a value is rewritten:
    `background-image` (R26), the image layers of a pending `background` shorthand (R22) and
    custom property values (R17, R19). Bootstrap 5 keeps its select arrow in
    `--bs-form-select-bg-img`: the companions carry the recoloured icon.
  - It amends R10 and R11. Pictures in other `data:` URLs, and SVG files that are referenced by
    their URL, belong to section 18. Its reader and its writer (`readDrawing()` and `repaint()` in
    `src/core/rewrite/svg-data.ts`) are shared with R65.
  - What it still gets wrong is limit L14.
- **R46 mask.** An element that is painted through a mask shows its `background-color` as the ink of
  the icon. The mask and the colour often come from two rules (`.icon { mask: ... }` and
  `.dark { background-color: #212529 }`), so they meet on the element, with the trick of R27
  (`src/core/rewrite/masks.ts`):
  - a block that declares `mask-image`, or `mask` with a `var()`, sets the switch `--dm--mask` as
    its last declaration: to the empty value when the mask is an icon, to `initial` when it is not,
    and to the same word when the value is a CSS-wide keyword. Importance is copied. No icon:
    `none`, a mask with a gradient (it only fades a surface out), a mask with more than one layer,
    and a drawing in a `data:` address that is stretched to its box (`preserveAspectRatio="none"`,
    also percent-encoded). That one is the edge of a surface, a wave for example;
  - every mirrored background colour, of the longhand and of a `background` with `var()`, is the
    pair
    `--dm--m: var(--dm--mask) <the colour as fg>; background-color: var(--dm--m, <the colour as bg>)`.
    When both texts are equal it is one declaration;
  - in the block that has the icon mask itself the colour is `fg` at once, before R49 is asked.

  Keyframes get neither the pair nor the switch: a helper property jumps at the middle of an
  animation where a colour changes smoothly. The mask itself is never rewritten. The rule works for
  `style` attributes too. What the pair costs is in STATUS.md, "Cost". This took limit L11 away.

## 16. Line colours

Checks T38 to T44b. A border colour alone does not say what the border is for (PITFALLS.md P29):
the same `#fff` is a hairline on a card, the tick of a checkbox, the arrow of a popover and the gap
between two buttons. The page tells them apart by what the line is drawn **on**. So the walker
looks at the block and at the sheet around it before it falls back to role `bd`. On the page of
controls drawn with CSS this, together with the border role for vivid colours, took the reference
engine from 14 to 21 acceptable marks out of 23 (`research/spike/controls.mjs`). With the lines of
29.12.2026 the product has all 23 (`tests/browser/controls.spec.ts`). Decision record: DECISIONS.md,
D23.

Terms:

- an **edge colour** is the value of a border colour longhand, of `outline-color` or of
  `column-rule-color` (the `bd` row of section 2), also when it comes out of a `var()` shorthand
  (R23, R24);
- a **thin shape** is defined by R49. Its `background-color` is handled like an edge colour, with
  the differences marked below;
- a **line drawn with a shadow** is defined by R28. Inside its box it is handled like an edge
  colour, outside of it like a thin shape;
- a **line colour** is one of the three;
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
6. Otherwise role `bd` (COLOR.md, section 4). A line that the page has written with `light-dark()`
   is copied then (R8).

"Equals" means the same text (two uses of `var(--x)`) or two literals with the same RGB bytes and
the same alpha.

**R48 surface of a block.** Read from the sheet text only, never from the page:

- _Edge colours._ The block's own `background-color` when it is an opaque literal (alpha 0.95 or
  more), one `var()` token or `currentcolor`. If the block has another background colour of its own
  (translucent, any other function) or a pending `background` shorthand, the surface is unknown. If
  it has no background colour of its own (nothing declared, or a keyword of R6): the lookup.
- _Thin shapes._ Always the lookup. Their own background is the line itself.
- _Lookup._ One index per style sheet, built in one pass before the walk: selector text to
  `background-color`, for every style rule whose `background-color` is an opaque literal, one
  `var()` token or `currentcolor`. Selector lists are split at top level commas. A later rule
  replaces an earlier one with the same selector. Indexed: top level rules, and rules inside
  `@supports`, `@layer` blocks and `@media` with media types only (not print only, by the test of
  R29). Not indexed: rules inside `@media` with a feature condition (the media text contains a
  parenthesis) and inside `@container`, because such a condition can stop matching; rules inside
  `@scope` and `@starting-style`; nested style rules. An imported sheet (R38) has its own index. For
  each selector of the rule at hand, the first hit wins:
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
other rules of the same sheet. The rules that asked are walked again (**verified**:
`src/engine/live.ts`, `tests/browser/live.spec.ts`, fixture F47, RUNTIME.md section 6).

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

Everything in this section is built in the product as in the reference engine
(`src/core/rewrite/gate.ts`, `src/engine/judge.ts`, `src/engine/walker.ts`) and **verified** by
checks T46 to T56 and by the tests under "How it is tested". Browser facts were checked on Chrome
for Testing 161. The design took 3 steps, each one after an automatic security review of the step
before (DECISIONS.md D30 and D32, `research/README.md`, "Output safety"). The first reference engine
gets 102 of today's 118 checks (`DM_ENGINE=/path/to/older/engine.js node mechanisms.mjs`). Among its
failures are real injections: a probe element that no rule of the page touches got the colour
`rgb(1, 2, 3)` from a rule that existed only inside page text.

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
     rule and the rest of the name is a rule. Such a name is written with `escapeIdent()` (R55,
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

  An attribute value with U+0000 or half a surrogate pair gets no rule at all (`isSelectable()`).
  CSS text cannot hold either, so no selector matches such a value: U+0000 becomes U+FFFD before
  tokens are read (**verified**).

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

  It is not sure about: `{`, `}`, `;`, `@`, `<!--`, one of the slot marks U+0001 to U+0003 (section
  13), the start of a comment, an escape anywhere in the name directly before a `(` (it may spell
  `url`), a backslash before a line end or at the end, any other text in `url(`, more than 64 open
  brackets, a string or bracket that is not closed.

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
  1. A text that ends in an odd number of backslashes is refused before the parser is asked. The
     last backslash would take the character written after the text, our `{` or `;`. So is a text
     that holds a slot mark of section 13: it could write a slot of ours.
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

  The gate, the judge, the scratch sheet and the random name live only in the engine, so only in the
  isolated world. In the page's own world a script could replace `replaceSync`, `startsWith` or
  `crypto.getRandomValues` and so steer the judge or read the name (ARCHITECTURE.md section 8).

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
    rules, `@media`, `@supports`, `@container`, `@layer`, `@scope`, `@keyframes` and each keyframe,
    the wrappers of an `@import`, the `:where()` rules of inline styles and presentational
    attributes, the rules for the root of a drawing, the layer of R42, the media wrapper of a whole
    sheet. Only the `:root, :host` rule of R36 is written directly: its prelude holds no page text.
  - `whole(declarations)` checks each declaration text as one unit, the property name included:
    `sure`, or else `judge` with our own `!important` taken off first. It is strict unless the
    declaration starts with `--`. In the walk over a block, what one page declaration adds is
    written whole or not at all: every companion of a custom property, or none. The declarations
    that come out of pending shorthands (section 6) are checked one by one. A refusal is counted
    in `unclosed`. Check T54: the inline value `env(t54, 'open` is not written, and the next
    inline rule is mirrored. Step 1 did not have `env()` on its list of raw inputs.
  - Text built only from numbers and our own words skips the check: a literal colour declaration,
    `color-scheme`, the switches of R27 and R46, the 3 companions of a single literal colour.
    Nothing of the page is in it.
  - Names. A name of R50 kind 4 is written with `escapeIdent()` of `src/core/rewrite/tokens.ts`. It
    gives what `CSS.escape()` gives, which the core cannot call (reference: `propName()`). Check T50
    for `style[i]`, check T53 for `CSSPropertyRule.name`: `@property --t53\}\#t53p\{...` became a
    live rule in step 1. A `var()` name found in raw text is already escaped, and it must be a whole
    custom property name (pattern `VAR_NAME`, escapes allowed). It ends at the first top-level comma
    (`topComma()`), never at a plain split: step 1 split `var(") } #p{...} x{ , " y)` at the comma
    inside the string and wrote the text before it as a name (check T52). A `var()` whose first part
    is not a name is not rewritten.
  - A declaration cut out of source text (R25) is used only if `CSS.supports(property, value)`
    says yes. The question is asked at the point of use and the answer is kept on the entry:
    asking for every hit of the scan was slow (PITFALLS.md P52). A declaration that the browser
    refused on the page is so never recovered from the source (check T52).
  - A keyframe (R37). Its own declarations come from `kf.style.cssText`, which is raw text. It is
    split with `declList()` and each declaration is checked with `whole`. A piece that was cut in
    the wrong place is not closed and is refused. Check T55: a keyframe that ends with `--t55:"open`
    keeps its `color` declaration. The name of the `@keyframes` rule is written with
    `escapeIdent()`.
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
  - Where it is. `src/core/rewrite/gate.ts` holds `sure(text)` and `makeGate(judge)`, which returns
    `{ closed, fits, wrap, whole }` and the 2 counters. It is pure: the judge is a parameter.
    `src/engine/judge.ts` holds `makeJudge()`: the random name, the scratch sheet and the function.
    `mirrorBlock` (core) and the walker (engine) get the gate as a parameter, so product rule 5 of
    `CLAUDE.md` holds. Every walk has a gate of its own, so its counters belong to that sheet. The
    rules for inline styles and attributes share one. The Node unit tests pass `() => false` as the
    judge: what `sure()` cannot decide is refused there. The check runs on the declaration as it
    will be written (section 13).

**How it is tested.** The same tests exist twice: for the reference engine in `research/spike`
(commands in `research/README.md`), with the numbers below, and for the product in `tests/browser`
(`pnpm test:browser`) and `tests/gate` (`pnpm test:gate`). The product gives the same results
(STATUS.md, "Test runs"), and its gate fuzz also demands that as many texts get through as with the
reference, so that the gate cannot become safe by refusing everything.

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

The helpers and `sure()` also have unit tests (`tests/unit/rewrite`), and fixture F59 brings hostile
text to the real extension. The invariant in words: the parsed mirror has exactly the rules the
walker wrote, with the same selector texts, and nothing else.

**Cost.** It was measured on one page with 17 556 rules and on a busy machine, so it is known only
as a band (`research/README.md`, "Output safety", "Cost"). The output gate adds between a fifth and
a third to a first walk, and about a third to a warm one. The gate of step 2 was in the same band.
On a calmer machine, measured in another way, the whole first walk took 12.6 ms per 1000 rules with
the first engine, which has no gate, and 18.6 ms with the final one. That is more than the band, and
above the budget of PLAN.md section 9. The final gate was chosen for correctness, not for speed, and
it may cost more than the gate of step 2 on a first walk. The cost is paid once for each version of
a sheet: a cached template and a parameter change need no new check (section 13). A memo of the
answers of `sure()` by text took about half of the cost away in 3 of 4 runs. It is safe, because
`sure()` is a pure function of its text. It is not in the product yet: it is a task of M6
(**designed**, `docs/milestones/M6-performance.md`, task 2).

## 18. Pictures

Rules R1 to R59 read style sheets. What is in a picture file no style sheet says: a black logo on a
clear ground is gone on a dark page, a chart on a white plate glares, a photo is fine as it is. This
section says which files are looked at, what they are taken for and what they become. When that
happens, who does it and what it may cost is in RUNTIME.md, section 15. Code: `src/core/images`
(pure, it runs in the service worker) and `src/engine/images.ts`. Tests: `tests/unit/images`,
`tests/unit/background/images.test.ts`, `tests/e2e/images.spec.ts`, fixtures F60, F61 and F62. Why
it is like this: DECISIONS.md, D44 to D48, D50 and D53.

One principle stands above the rules: **when in doubt it is a picture, and a picture is left
alone.** A drawing that was not recognised looks as it does without okdark. A photo that was turned
into its negative is a new fault.

- **R60 what is looked at.** Only files that can be a drawing, and pictures that have text on them.

  | File                                                                                             | Looked at                                                                                                                                  |
  | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
  | a `data:` address                                                                                | every kind of image but JPEG. An SVG in the `data:` address of a style sheet belongs to R45                                                |
  | the page calls it a logo: "logo" in its address, or in the `alt`, `class` or `id` of its `<img>` | always                                                                                                                                     |
  | `.jpg` or `.jpeg` at the end of its path, "avatar" in its address                                | not as a drawing                                                                                                                           |
  | any other file of the page's own host                                                            | always                                                                                                                                     |
  | any other file of another host                                                                   | when its address says that it can be a drawing: `.svg`, `.png`, `.gif`, or one of the words logo, brand, icon, chart, plot, graph, diagram |

  A picture that is not looked at as a drawing is still looked at when there is text on it (R67). An
  `<img>` has to be at least 8 px wide and high, and it is left alone when its own computed `filter`
  is one that R58 reads, or has a `url()` in it: there the page has chosen the colours for the
  place.

- **R61 what it is.** The pixels alone decide (`lookAt()` in `look.ts`). At most 250 000 of them are
  read, in whole rows. The words of this rule:
  - _clear_ is a pixel with an alpha below 20 of 255, _solid_ one from 128 on. _Dark_ is less than 3
    to 1 on the dark ground of the default parameters, _light_ is a luminance above 0.6;
  - the _plate_ is the colour that most of the outermost solid pixels have, more than half of them,
    or 35% for a logo, whose letters can touch the border. Along the rows less than 5% may be clear
    between the first and the last solid pixel: light letters have gaps between them, a plate has
    none. A plate is light when each channel is 225 or more;
  - _ink_ is every solid pixel that differs from a light plate by 12 or more in one channel;
  - _noise_ is the part of the neighbours in the ink that differ by 2 to 20. A photo changes a
    little from pixel to pixel, a drawing not at all or a lot;
  - _colours_ are counted with 4 bits for each channel, until 90% of the ink is covered;
  - a _drawing_ has a noise of at most 0.12. It may be 0.25 with at most 12 colours or with more
    hard changes than soft ones, 0.5 for letters and thin lines on a clear ground and for ink in one
    vivid colour, and 0.6 for a logo;
  - a _chart_ has thin grey lines or letters, at most 5 px wide and with the plate on both sides, on
    a clean plate: 2% of its ink where 92% of the plate have its exact colour, 30% where 88% have
    it. Its noise is at most 0.55, whatever is drawn in it.

  The first line that fits:

  1. there is a light plate, and it makes 30% or more of the solid pixels. With nothing on it (ink
     below 0.2%, clear below 2%) a background is a **surface**. A drawing in at most 70 colours (a
     logo 110) or a chart in at most 200 lies on a **plate**. Three things do not: an empty plate,
     ink that is light to 90% (a white thing, which would be gone without its shadows), and a code
     to scan, QR or bars. What reads such a code expects dark on light, so it is a **picture** at
     once;
  2. 30% of its border or 10% of the whole is clear. It is **ink** when it is a drawing in at most
     12 colours (a logo 24) and dark enough: 15% of the ink with at most 5 colours (a logo 12), else
     50%, because the more colours it has, the more of it can be seen as it is. Everything else is a
     **picture**;
  3. more than 2% is clear: a **picture**. From here on it covers what is behind it;
  4. a background without a vivid pixel that is light nearly everywhere, 97% of it above a lightness
     of 0.85: a **surface**;
  5. half of it has a lightness of 0.72 or more: it is **light** (R67);
  6. a **picture**.

- **R62 ink.** The drawing is made again in light ink (`inkOf()` in `recolour.ts`). Hue and chroma
  stay, the lightness L changes, with A, T and S of COLOR.md:
  - a grey (C below 0.04) gets the lightness of text, `max(L, T - S * L)`;
  - a colour (C above 0.11) is lifted only as far as it needs, `max(L, 0.74 - S * L)`, so that a
    dark blue stays a blue. In between the two are mixed;
  - when dark lines lie on light fills (along the rows dark grey meets light grey about as often as
    it meets nothing, or more often), light greys go dark as well: `T - (T - A) * L` with the
    default parameters. An icon with an outline and a white inside keeps its inner contrast. With
    other parameters white becomes their ground, and every grey keeps the contrast to it that it has
    with the defaults, at most as light as text (`flip()`). With `A` at 0 the plain formula would
    leave a line in `#777` with 2.30 to 1 instead of 3.17.

- **R63 plate.** The plate is taken out, as if the drawing had been made on nothing (`liftOff()`),
  and the dark ground of the page is seen in its place. Every pixel becomes the colour and the alpha
  that give the old pixel when they are laid over the plate. The channel that is furthest from the
  plate gives the alpha. Below 0.02 there is nothing, and a pixel that is lighter than the plate by
  less than 12 is noise. A grey can so become a thin black, but a colour that would need half the
  alpha or more is solid. Then R62 gives the ink its colour. What is clearly lighter than the plate,
  a white card on a grey one, is a surface and takes role `bg`.

- **R64 what lies on a coloured area keeps its colours.** White letters on a blue band were chosen
  for the blue, not for the page (`regions.ts`). The drawing is cut into regions of one kind: ground
  (clear or plate), dark grey, light grey, and colour (channels 60 or more apart).
  - An _area_ is a coloured region that is thicker than a line (3.2 px, or 0.8% of the short side of
    the image) and fills at least half of its box.
  - A _sign_ on it is a region with at least half of its outline at such areas (dark grey 60%), no
    larger than 40% of the area. In the colour of the plate it is also no larger than 15% of the
    image.
  - What is alike on one area is treated alike. It is kept when at least half of it can be told from
    the area (a contrast of 1.8), and for the colour of the plate when at least half of it has the
    form of letters. The ground between the bars of a chart has not: it is the plate, and it goes.
  - The area itself is kept when 5% of its outline lies at something that is kept. Where a kept part
    meets the plate, the plate is still taken out of its soft edge.
  - A _tile_ keeps its colour and all its marks: one flat dark colour with lighter marks on it, as a
    flag or the sign of an app has (`tilesOf()`). Its lightness is the same everywhere within a
    factor of 1.15, it is at least 16 px wide and high, and together with its marks it fills 74% of
    its box, which is a little less than a disc. No ground shows through it. The marks have a
    contrast of 1.8 or more against it and take from 1% of the flat part to 50% of the box. Before,
    the flag of the EU was light blue and the dark ground of a heat map light violet. Of 308 real
    pictures that get new colours these are the only 4 that change (29.12.2026,
    `tests/unit/images/recolour.test.ts`).

- **R65 SVG files** stay drawings, so they stay sharp (`svg.ts`). The SVG is drawn once as a small
  bitmap, R61 looks at that, and then the paints are changed in the text, with the reader of R45. A
  mask keeps its paints.
  - On a plate, the first shape in the colour of the plate is the plate: it goes dark and is not cut
    out. The greys are turned with it as in the last case of R62.
  - Whether a paint lies on a coloured area (R64) is a vote of the pixels that have exactly its
    colour.
  - Left alone: a text of more than 256 KB, a file with `prefers-color-scheme: dark` in it (it has
    its own colours for a dark page), a file with an `<image>` in it, a text without a root `<svg>`
    tag.

- **R66 surface.** A light texture behind a part of the page takes role `bg` pixel by pixel. Its
  pattern stays, and so does its alpha.

- **R67 a light photo under text.** Its colours stay, but it is mixed with black until light text
  can be read on it. The share of black is `1 - 74 / g`, where 74 is the lightest grey byte on which
  text of any kind can be read and `g` is the grey byte of the lightness below which 90% of the
  photo lie. A photo that is dark enough gets none.
  - A background becomes
    `-webkit-cross-fade(<the image of the page>, linear-gradient(#000, #000), <share>)`. It is one
    layer as before, so the positions and sizes that the page gives to its layers in other rules
    still fit (DECISIONS.md, D46).
  - An `<img>` gets `filter: var(--dm--keep, brightness(calc(1 - <share>)))`, which is the same
    mixing. It is a rule like those of R68, so a `filter` of the page wins. A new picture (R62 to
    R66) comes before the shade: with one there is no shade.
  - Where: on 200 x 80 px or more. A background counts when it has text in it. A background without
    text and an `<img>` count when dark text of the page lies on them with nothing in between
    (RUNTIME.md, section 15, "Text on a picture"; DECISIONS.md, D53). White text on a photo, text on
    a plate of its own and a photo without text change nothing.

- **R68 how it is shown.** No element of the page is touched. A new picture is the value of a custom
  property of the root element, `--dm--p0`, `--dm--p1` and so on, in one sheet for the whole
  document. Shadow roots inherit it. Its address is a `data:` one up to 64 KB and a `blob:` one
  above that, as far as the policy of the page allows them (RUNTIME.md, section 15).
  - An `<img>` gets a rule in the sheet `images` of its root, which comes after the mirrors and the
    inline rules:

    ```css
    /* the sheet of the document */
    :root {
      --dm--p7: image-set(url('...') 2x);
    }
    /* the sheet `images` of the root */
    :where(img[src='...'][srcset='...']) {
      content: var(--dm--keep, var(--dm--p7));
    }
    ```

    `--dm--keep` is the switch of R71. One rule serves every `<img>` with the same addresses.
    `[srcset]` is `:not([srcset])` where there is none, and `source[srcset="..."] ~ ` stands in
    front when the parent is a `<picture>`. The values are written with `cssString()` (R51) and the
    rule with `wrap()` (R55). The specificity is zero, so a `content` of the page wins. `content`
    replaces the natural size of the picture too, so the density is the width of the new picture
    divided by the natural width of the old one, and 1 for an SVG.

  - A background has the property in its `P` slot (section 13) already, in every mirror. The
    declaration asks for the switch of R71 itself:

    ```css
    background-image: if(style(--dm--keep): url('b.png') ; else: var(--dm--p0, url('b.png')));
    ```

    So an element of a kept part shows the picture of the page, also one that comes later, and no
    rule has to name a picture (DECISIONS.md, D76). `if()` is in Chrome since version 137.

  - The `#fragment` of an address is kept, because it can choose a part of an SVG file.

- **R69 a file that the page may not read.** What stands in our sheets the page can read, a copy of
  a picture too. So it gets a copy only of what it may read itself: a file of its own origin, or one
  that its server opens to everybody (`access-control-allow-origin: *`). Of any other file, a
  _closed_ one, it never gets one. The worker looks at it (R61) and says no more than what can be
  done to the page's own picture: ink and a plate can be _turned_, a plate and a surface _dimmed_.
  - An `<img>` is turned with `filter: invert(<share>) hue-rotate(180deg)`. The share is the one of
    the `N` slot (section 13), 0.93 with the defaults. White becomes the ground of the page, and
    every colour keeps about its hue. A surface cannot be turned: when dark text of the page lies on
    it (R67) it gets `filter: brightness(calc(1 - <share>))`, else it stays. All filters of this
    rule stand in `var(--dm--keep, ...)` (R71).
  - A background is turned with the same filter when the elements of its rule show nothing else: it
    is their only layer, they have no background colour, no filter with `url()`, no text that is
    seen and nothing in them that is larger than 1 px. Where the text is hidden (`text-indent`,
    `font-size`, a clear colour) only pictures and controls in them count. A `::before` or `::after`
    needs an empty `content`. Our rule has the selector of the page's rule, stands in the sheet
    `images` and goes when the page's rule goes. A filter that the page has on all of these elements
    stays in front of ours, and when it makes dark light already (R58) nothing is turned.
    `--dm--own` is set as well, so a stronger rule of the page that turns the picture gets its
    filter back.
  - A plate that is not alone, and a surface, are mixed with black as in R67, with the same share:
    white becomes the ground.
  - Everything else stays as the page has it (limit L32).

  A picture that the page may have a copy of is treated like this too when the policy of the page
  allows no address for the copy.

## 19. Parts that keep the colours of the page

A dark part of a light page stays as it is (product rule 3). So what was made for it has to keep its
colours too: a white button, a white line, a label, a logo, a picture. Which elements are looked at,
when, and what they lie on is in RUNTIME.md, section 16. This section says what is written. Code:
`src/core/template/slots.ts` (R70), `src/engine/keep.ts` (R71 to R74, R77 to R79),
`src/engine/places.ts` (R75) and `src/engine/drawn.ts` (R76). Tests:
`tests/unit/template/slots.test.ts`, `tests/e2e/keep.spec.ts`, fixtures F12 and F63. Why it is like
this: DECISIONS.md, D55, D75 and D76.

- **R70 every colour that we change stands beside the one of the page:**
  `light-dark(<the one of the page>,<ours>)`. The base sheet makes every element dark (section 10),
  and R30 keeps it dark, so ours is seen. An element that gets a light scheme from us shows the
  colours of the page, all of them at once, also in its other states.

  | Slot (section 13) | Written as                                                           |
  | ----------------- | -------------------------------------------------------------------- |
  | `L`, `S`          | `light-dark(#fff,#121212)`. Ours is written as hex when it is opaque |
  | `A`               | `light-dark(rgb(255 255 255 / var(--a)),rgb(18 18 18 / var(--a)))`   |
  | `D`, `T`          | `light-dark(var(--x),oklch(from var(--x) ...))`                      |
  | `U`               | only ours: it is part of a picture                                   |

  A colour that stays is written once, the way the page has written it.

- **R71 a kept part** is one rule for a selector, with one for everything in it inside. It has to be
  a single rule, because `insertRule()` takes no more than one (PITFALLS.md P136):

  ```css
  section.dark > div.row > a.btn.white {
    color-scheme: light !important;
    --dm--keep: ;
    & * {
      color-scheme: light !important;
      --dm--keep: ;
    }
  }
  ```

  - `color-scheme: light` turns every pair of R70 to the colour of the page. It is set on everything
    in the part, because an element in there can have a scheme of its own.
  - `--dm--keep`, set to nothing, takes back what is no colour. What is written for a filter (R58)
    or for a picture (R67 to R69) stands in `var(--dm--keep, ...)` for this.
  - The background pictures in the part ask for the same switch in their own declarations (R68). A
    drawing of R45 cannot be taken back, because its text was changed, so an element with one in it
    is not kept as a whole.

- **R72 which buttons.** The first row that fits:

  | Ground         | Button                                                                                                              | What it gets                                                              |
  | -------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
  | as on the page | a tab: `role="tab"`, or something that has turned dark goes on right above or below it in its own colour            | it is not kept                                                            |
  | as on the page | a field, or a button for which the ground gives no selector (R75)                                                   | the line of R73 when its edge cannot be seen                              |
  | as on the page | any other                                                                                                           | R71, for the buttons like it on this ground                               |
  | changed        | its colour is a strong one (a chroma of 0.07 or more after us) that was lighter on the page, or its text was darker | R71, for the buttons like it. Yellow stays yellow and does not turn brown |
  | changed        | it was as dark on the page, and its edge cannot be seen now                                                         | the line of R73                                                           |
  | changed        | any other                                                                                                           | nothing: it has the colours of its mirror                                 |

- **R73 the line.** A black button on a white ground is seen by its colour. When the ground goes
  dark as well, nobody sees where the button ends. So a box with a colour of its own gets a line of
  1 px inside: `box-shadow: inset 0 0 0 1px <#000 as bd> !important`. Its edge cannot be seen when
  neither that colour nor the border nor a shadow of the page has a contrast of 1.35 to the ground.
  The selector ends in `:where(:not(:focus-visible))`: pages draw their ring for the focus with the
  same property.

- **R74 text from outside.** A text in a kept button can have its colour from around the button
  (`color: inherit`), where it is light now. When its contrast to what is behind it is below 2.5,
  the selector of the button also gets `color: <the colour of the page>`: of the colours that become
  this one it is the one that can be read best.

- **R75 the selectors.** An element is named by its name and its classes, and the path goes up, 4
  steps at most, to the next element with a class or an id.
  - _The buttons like this one_ have exactly the same `class` attribute: `a[class="btn white"]`, or
    `:not([class])`.
  - _The buttons like it on this ground_ have at least the same classes (the first 8), so that
    others can come and go, and the path begins at the ground:
    `section.dark>div.row>a.btn.white`.
  - A ground that does not hold the button is no part of its path. Then the rule names the part of
    the page that the button is in, with exactly the classes that it has now. A header that gets a
    ground of its own while the page is scrolled mostly gets a class for it, and the rule no longer
    fits. For a small part (less than half of the window wide) that stays in place while the page is
    scrolled there is no such rule, because it comes to lie on everything.

  Names are written with `CSS.escape()`, values with `cssString()` (R51), and the rule goes through
  `wrap()` (R55).

- **R76 what is drawn on such a ground.** The first row that fits, for one of each kind of elements.
  "Stays" is a ground that looks as on the page. It has to go all around the shape.

  | What                                                                                                                                                                                                  | On                                                          | What it gets                                                                                                                                          |
  | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
  | an inline drawing (`<svg>`) of any size with a colour that we have changed                                                                                                                            | a ground that stays                                         | R71, all of it: a logo keeps every colour                                                                                                             |
  | a drawing whose paints were all nearly the colour of its ground (a contrast of 1.004 to 1.2)                                                                                                          | a light ground that turned dark                             | `--dm--flip` (R44): its paints change with the ground, so it is as faint as it was. Below 1.004 it was drawn for something else that nobody has found |
  | a light plate that is no larger than a label: up to 72 px high and 19 200 square px large, or up to 4 px thin, with at most 8 elements and no field in it. Labels, badges, dots, the bars of a slider | a ground that stays, or one with an edge that it hangs over | R71                                                                                                                                                   |
  | a plate in a strong colour (a chroma of 0.07 or more after us) of which only a rim is seen, because what is in it covers at least 60% of it: the yellow frame of a search                             | any                                                         | R78 for its fill                                                                                                                                      |
  | a border of something that is wider than half of the window. Or of something that stays, on a ground that has changed                                                                                 | itself, or the ground below                                 | R78 for its lines                                                                                                                                     |
  | a border, an outline, a ring made of a shadow, a faint gradient                                                                                                                                       | a ground that stays                                         | R71 when it is as small as a label, else R77                                                                                                          |
  | the same in a `::before` or `::after`, and a small fill there                                                                                                                                         | its element, or the ground below                            | R77 for the pseudo element alone                                                                                                                      |
  | a picture of ours with nothing behind its lines, or one of the page that our filter turns: a background, also of a `::before` or `::after`, or an `<img>`. Of any size                                | a ground that stays, or a fill of its own that stays        | R79                                                                                                                                                   |
  | the same with a light plate                                                                                                                                                                           | the same                                                    | R79 when the element is no larger than a label. When a larger one is among the pictures of its kind, all of them stay ours                            |

  What stays ours:
  - light panels, cards and menus: they are larger than a label. A menu that hangs out of a dark bar
    is not on that bar;
  - labels that make up a panel together, like the cells of a white table: 4 or more, in a common
    box of more than 19 200 square px that they cover by more than half (`isPanel()`);
  - a drawing, a line or a label that the page turns around with a filter, and a picture in an
    element that is turned (RUNTIME.md, section 16);
  - a picture that was mixed with black for the text on it (R67);
  - a shape that would be harder to see in its own colours, because its ground is not just the one
    of the page: a dark tick on a strong blue (RUNTIME.md, section 16, "What would be harder to
    see");
  - fields with a fill, tabs that go on in the page, and everything on a ground that has changed or
    is not known.

- **R77 only the element itself.** It gets the light scheme, and what is in it and its pseudo
  elements get the dark one back:

  ```css
  section.dark > div.news {
    color-scheme: light !important;
    :where(&) > *,
    :where(&)::before,
    :where(&)::after {
      color-scheme: dark !important;
    }
  }
  ```

  For a pseudo element it is `S::before { color-scheme: light !important }`.

- **R78 a fixed colour.** A clear bar over a picture very often gets a light ground of its own while
  the page is scrolled. With a light scheme that ground would be white on a dark page. So such lines
  and rims get their colour and nothing else: the rule is written with a light scheme, the browser
  is asked for the colour, and the rule is written again with it
  (`border-bottom-color: rgb(255, 255, 255) !important`). A line between a ground that stays and one
  that has turned dark must not stand out more than the one that we had drawn, else the rule is
  taken back.

- **R79 only the picture.** The element gets the switch and no light scheme, and what is in it and
  its pseudo elements have it no more:

  ```css
  :is(section.dark > div.pier) {
    --dm--keep: ;
    :where(&) > *,
    :where(&)::before,
    :where(&)::after {
      --dm--keep: initial;
    }
  }
  ```

  Then its background is the one of the page (R68), and an `<img>` has its own picture and filter
  back (R68, R69). For a pseudo element it is `:is(S)::before { --dm--keep: ; }`. The `:is()` makes
  it another key than the rule for the lines of the same element (R77), so an element can have both.

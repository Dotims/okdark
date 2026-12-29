# Runtime

What the engine does in a page, in time order. What has no mark is built (`src/engine`, `src/hook`)
and runs in the fixtures. **verified** marks a fact about the browser that was proven, in the spike
(`research/README.md`) or by the test that is named. **designed** marks what is not built yet.

## 1. Timeline of one frame

```
document_start
  hook script installs its wrappers (MAIN world)                         section 9
  engine starts (ISOLATED world)
    bail-outs                                                            section 2
    curtain sheet adopted, synchronously                                 section 3
    listeners on the document start, they only queue                     section 5
    gate: read settings and verdicts (async)                             section 4
gate opens
    mode off      -> remove curtain, stop everything
    mode invert   -> invert sheet, remove curtain                        section 11
    mode smart    -> output gate made, base sheet, observer started,
                     every root reconciled                               sections 5 to 8
    known as dark -> one small sheet, remove curtain, no walk            section 10
    cache answer (M6) may arrive now or later                            section 12
sheets load, DOM grows, page scripts add styles
    every change -> reconcile, before the next paint
curtain removed when no sheet of the document is pending                 section 3
after DOMContentLoaded
    one look for shadow roots that nobody reported, while idle           section 5
    native dark check                                                    section 10
    pictures, while idle                                                 section 15
idle
    cache write, revalidation (M6)
```

Nothing runs on an idle page: no interval and no frame loop (principle P5). Work happens only in
response to an event. Work with pictures waits for an idle moment. Some work is delayed once: the
status report by 250 ms, a look at the theme by 100 to 300 ms, the check of a style sheet of another
site by 200 ms (section 6), the end of the curtain by 1500 ms, the next search for backgrounds by a
multiple of what the last one took (section 15). Frames are watched only while a sheet is loading,
for at most 10 s (section 5).

## 2. Bail-outs

Checked synchronously, first thing. If any holds, the engine changes nothing in this frame:

- `document.contentType` is an image, a film, a sound or a PDF file
  (`/^(?:image|video|audio)\/|\/pdf$/`). Chrome's own viewers are left alone, and so is an SVG file
  opened in a tab (it is a picture). Every other document runs like a page: plain text and JSON
  (fixture F70), and by the same test XML, and a script or a style sheet in a tab, which Chrome
  shows as text on white.
- `matchMedia('(forced-colors: active)').matches` (the user has an OS high contrast theme).
- Chrome's own "Auto Dark Mode for Web Contents" flag is on. It darkens pages by itself. Whether a
  page can opt out depends on the Chrome version (**verified**, `research/spike/chrome-flag.mjs`).
  Chrome 156: nothing opts out. Chrome for Testing 161: an element with `color-scheme: only light`
  is left alone, `<meta name="color-scheme" content="only light">` frees the elements that have no
  `color-scheme` of their own, and `:root{color-scheme:only light}` in a style sheet does not free
  the elements inside. No opt-out works in both, so the engine does not try one: it detects the flag
  and stands down. Detection: with the flag on, an element styled
  `background-color: canvas; color-scheme: light` computes to `rgb(18, 18, 18)` instead of
  `rgb(255, 255, 255)` (**verified** on a probe element, in both versions). The engine may not add a
  probe element, so it does the same on the root: adopt a scratch sheet
  `:root{background-color:canvas!important;color-scheme:light!important}`, read
  `getComputedStyle(document.documentElement).backgroundColor`, drop the sheet, all in one task at
  `document_start` when the DOM is still empty. Only the top frame asks: in a frame inside, a
  question about style has the whole page around it laid out first (PITFALLS.md P98). It writes the
  answer to `chrome.storage.local` (`chromeFlag`) when it is another one than before, and the frames
  inside take the stored one from the read of section 4. So on the first page after the user has
  switched the flag, frames inside can still go by the old answer. The status says so
  (`chromeFlag`), and the popup tells the user to turn one of the two off. No test runs the
  extension with the flag yet.

## 3. Curtain

Purpose: no light frame may be painted before the mirrors exist. Code: `src/engine/curtain.ts`.

Adopted synchronously at `document_start` (**verified**: adoption works there, `<head>` does not
exist yet, and nothing is added to the DOM), when the document is still loading:

```css
:root {
  color-scheme: dark !important;
}
/* X, X::before, X::after with
   X = :is(html, body, body *:not(img, picture, video, canvas, svg, svg *, iframe, embed, object))
       :not(#okdark#okdark#okdark) */
X {
  background-color: #121212 !important;
  background-size: 0 0 !important;
  color: #e8e8e8 !important;
  border-color: #3a3a3a !important;
}
```

It makes everything uniformly dark and readable.

- `:not(#okdark#okdark#okdark)` is true for every element and gives the rule the specificity of 3
  ids. So it beats the `!important` of nearly every page rule. What still wins: an `!important` rule
  with more ids, one in a cascade layer, and an inline one.
- No layer, although `!important` in a layer would beat every rule outside of layers (PITFALLS.md
  P57). The curtain had one until 29.12.2026. It goes as soon as the page is ready, and when a sheet
  with a layer goes Chrome lays out all text of the page again (PITFALLS.md P97, DECISIONS.md D54).
- A background image is hidden by its size. The browser still loads it, so nothing is late when the
  curtain goes (**verified**). `background-image: none` would stop the load.

It is on while:

1. the gate has not opened, or
2. something of the document is awaited: a style sheet in state `pending` (waiting for a text, or
   being walked in time slices, section 6), the text of a cross-origin `<link>` whose media matches,
   or the text of a sheet that has lost shorthands ("Late fix-up").

Rules:

- Removed as soon as neither holds. Removing means dropping it from `adoptedStyleSheets`.
- Hard cap: 1500 ms after the gate opened it is removed no matter what.
- It may come back only while the document has had no first contentful paint
  (`performance.getEntriesByName('first-contentful-paint')` is empty) and the hard cap has not
  passed. After first contentful paint, or after the cap, it never comes back. Why: before anything
  was painted a curtain cannot be seen as a blink, and a sheet that is found a moment after the gate
  opened is the normal order of a slow page.
- It covers the document only. A shadow root inherits the dark scheme and the text colour and shows
  its own backgrounds until its mirrors are there, which is before the next paint for every readable
  sheet.
- With a warm cache (M6) condition 2 is normally never true.

Before any page sheet has loaded there is nothing to hide: `color-scheme: dark` alone gives a dark
canvas and light default text.

## 4. Gate (verified timings)

One read: `chrome.storage.local.get(['settings', 'verdicts', 'chromeFlag'])`.
Measured in a real extension: 5 ms warm, 37 to 124 ms in the top frame of a cold navigation, about
7 ms in subframes, independent of value size up to 200 KB. A message to the service worker took 5
to 131 ms. So nothing is decided synchronously, and the service worker is not needed to start.

Decision after the read (`decide()` in `src/core/settings/decide.ts`, pure, unit tested). If the
read fails, the engine stops and takes the curtain away:

1. Top origin: for the top frame `location.hostname`; for a subframe the last entry of
   `location.ancestorOrigins`.
2. `settings.enabled` false, or `onlyWhenSystemDark` and the OS is light: mode `off`.
3. Site rule for the top host (ARCHITECTURE.md, section 5): its mode, default `smart`.
   In list mode `on-list` a host without a rule is `off`.
4. Subframe and top mode is `invert`: this frame runs invert mode itself. The parent's sheet
   re-inverts the `<iframe>` element, so the two filters do not stack (section 11).
5. Mode `smart` and the site rule says `leaveNative`, or detection is on, the stored verdict of the
   top host (key `verdicts`) is `dark` and `forceSmart` is not set: start in **native** state
   (section 10). A stored verdict speaks for the page of the top frame: a frame inside looks for
   itself.

`chrome.storage.onChanged` re-runs the decision in every open frame, so the popup toggle works
without reload: `off` detaches all our sheets and observers, `smart` starts the engine, a parameter
change re-renders the templates (no walk). So does a change of the OS colour scheme. The decision
also says whether pictures are looked at (`images`, from `settings.processImages`). That switch
works on an open page as well (section 15).

`pageshow` with `event.persisted` (back/forward cache) and `prerenderingchange` (a page that was
loaded ahead is shown now) read the settings again and report the status again: the icon of the tab
had belonged to another page (`tests/e2e/returning.spec.ts`).

**Switching a site on in an open tab.** A tab that was loaded while its site was off has no script
in it: the scripts were not registered for that host (ARCHITECTURE.md, section 4), and a changed
registration only affects later navigations. So the worker, after it has updated the registration,
injects both scripts into the open tabs that a settings change has switched on, with
`chrome.scripting.executeScript`: the hook with `world: 'MAIN'`, the engine in the isolated world,
both with `allFrames: true` and `injectImmediately: true` (`src/background/inject.ts`). It asks for
all tabs that are not discarded and picks them by the host of their URL. After an install and an
update it does the same for every open tab whose site is on.

The engine then starts late: no curtain (the page is already painted), a full sweep and reconcile,
everything else the same. Both scripts are idempotent. A second injection into the same document
only re-runs the gate: the engine keeps its instance on `globalThis` of the isolated world, and the
hook marks the prototypes it wrapped with a `Symbol.for('okdark.hook')` property and skips each one
that has the mark. Switching a site off needs none of this: the running engine sees
`storage.onChanged` and detaches.

A reloaded or updated extension leaves an engine in the page that has lost its connection
(`chrome.runtime.id` is gone). The new engine fires `okdark:start` on the document. The old one
hears it, takes its sheets away and stops. Its sheets are known by their media text (section 5).

## 5. Roots and reconcile

A **root** is the document or a shadow root. Per root the engine owns an ordered list of sheets and
keeps `root.adoptedStyleSheets` equal to (`reconcile()` in `src/engine/engine.ts`):

```
[ ...the page's own adopted sheets, in their order,
  base            (the document, and a shadow root whose mirrors need it, REWRITE-RULES.md section 10)
  attributes      (R42, only if not empty, or if it has a cascade layer)
  mirror of each sheet in root.styleSheets that is in use, in order
  mirror of each page adopted sheet, in order
  inline          (R41, only if not empty)
  images          (section 15, only if not empty)
  the new pictures (section 15: one sheet, document only, only if there is one)
  the sheet of invert mode or of a dark site (document only, then without everything above)
  curtain         (document only) ]
```

Every sheet we adopt is created with `new CSSStyleSheet({ media: 'screen, okdark' })`, so print
keeps the page's own colours (REWRITE-RULES.md, section 9). The unknown media type is also how an
engine knows the sheets of an earlier one.

**In use.** A sheet with `disabled`, or with a print only media list, has no mirror. In a document
that is not enough: `document.styleSheets` also lists alternate sheets that are off, and `disabled`
is `false` for them (**verified**, fixture F24). So `inUse()` applies the rule of titles itself: a
sheet with a title counts only when it has the preferred one, which is the title of the first titled
sheet that is not `alternate`; an `alternate` link without a title is off; a link that script has
switched on (`link.disabled = false`) counts whatever its title is.

`reconcile(root)` computes that list and assigns it only if it differs from the current array
(every assignment invalidates style). It is the single entry point for all triggers:

| Trigger                                                                                                    | How it is seen                                                                                                                                                                                                                                                                                                           | Status                                                |
| ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------- |
| `<style>` or `<link rel=stylesheet>` added, removed, text changed, `media`/`disabled`/`href`/`rel` changed | `MutationObserver` on the root (`childList`, `subtree`, `attributes` with a filter that holds `media`, `disabled`, `href`, `rel` and the names of section 7), plus `characterData` on each `<style>`. A removed sheet is noticed by the number of `styleSheets`. `rel="preload"` switched to `stylesheet` is fixture F58 | standard                                              |
| `<link>` finished loading                                                                                  | `load` and `error` listeners on the root, capture phase                                                                                                                                                                                                                                                                  | **verified**: fired before first paint in 3 of 3 runs |
| a frame is about to paint while a `<link>`, or a sheet that a sheet imports, is still loading              | `requestAnimationFrame` loop that runs **only while** something is loading and at most 10 s after the last new one. It compares the sheet of each owner with the one it had. Needed: a sheet with `@import` is painted when its imports arrive, and its `load` event comes a task later (**verified**)                   | `tests/e2e/loading.spec.ts`                           |
| CSSOM edits, `sheet.disabled` set by script, `adoptedStyleSheets` assigned or pushed to                    | hook events (section 9)                                                                                                                                                                                                                                                                                                  | `tests/browser/hook.spec.ts`                          |
| shadow root created                                                                                        | hook event on the host, declarative roots by sweep                                                                                                                                                                                                                                                                       | fixtures F42 to F45                                   |
| `document.open()`                                                                                          | it removes the listeners of the document: a new child of the document adds them again                                                                                                                                                                                                                                    | fixture F57                                           |

`MutationObserver` callbacks and hook events both run before the next paint, so a sheet that is
readable is mirrored before the user can see it unmirrored.

### Shadow roots

- A root is found by: the hook event `okdark:root` (script created roots), and by looking at every
  custom element (name contains `-`) in the document and in each added subtree. No selector can ask
  for a part of an element's name, so an XPath expression finds them. Declarative roots on plain
  elements are reported by nobody: once after `DOMContentLoaded`, while the browser is idle, the
  engine looks at the elements that can have a root (`div`, `span`, `section` and 15 more).
- Closed roots are reached with `chrome.dom.openOrClosedShadowRoot(host)` (**verified**, including
  adopting a sheet into the closed root).
- Asking for a closed root is slow, so it is done for custom elements and for hosts that the hook
  reports. Only an engine that starts late (section 4) asks for every candidate of that look.
- `attachShadow` is often called on a host that is not connected yet. An event on a detached node
  never reaches `document`. The hook therefore keeps such hosts in a list (as `WeakRef`) and retries
  in a microtask and then on animation frames for up to 10 s, until the host is connected. An open
  root of a custom element is not kept: the engine finds it when the element is added.
- For each root the engine adds its own `okdark:root` listener **on the root**. A listener outside
  a closed tree cannot see the real target of an event from inside it.
- Sheets are shared: one `CSSStyleSheet` adopted by 70 component instances is walked once
  (`WeakMap<CSSStyleSheet, Entry>`) and its one mirror is adopted by all of them (**verified** on
  USOSweb: 72 roots). `<style>` elements with identical text in many shadow roots are walked once
  too. MDN has 142 roots with repeated styles, so this matters. Sharing is sound because a walk
  reads nothing outside its own sheet: the surface lookup of REWRITE-RULES.md R48 stays inside the
  sheet for this reason. Not shared: a sheet that script has edited, a text with `@import`, a sheet
  with another number of rules or another media list than its twin.
- Page code may assign `root.adoptedStyleSheets = [a, b]` and drop ours. The hook reports the
  assignment, the engine reconciles in the same task. `adoptedStyleSheets.push(x)` calls no setter,
  but the page has to read the list first, so the hook wraps the getter as well and the engine looks
  at the root again (**verified**: "a push into adoptedStyleSheets is one event, and the engine
  finds the sheet" in `tests/browser/hook.spec.ts`). A page that keeps an array it read long ago and
  pushes into it later is noticed at the next trigger (limit).

## 6. Sheet states

`WeakMap<CSSStyleSheet, Entry>` with `state`:

| State     | Meaning                               | Mirror                            |
| --------- | ------------------------------------- | --------------------------------- |
| `ok`      | walked                                | yes                               |
| `empty`   | walked, nothing to mirror             | none                              |
| `pending` | waiting for text, or walk in progress | none yet, counts for the curtain  |
| `failed`  | text could not be fetched or parsed   | none, counts as degraded coverage |

A sheet can also be `ok` and partial: something that it imports has not arrived. The entry is
dropped and the sheet walked again when it has.

Walking a readable sheet: `startWalk(content) -> template`, `render(template) -> css`, a new mirror
with that text (`src/engine/walker.ts`, `sheets.ts`). What it costs: STATUS.md, "Cost".

**A mirror that is written again** gets the new text with `replaceSync()`: after the late fix-up
below, after a large edit by script, and when the media list of the sheet or the colours in the
popup change. One with a cascade layer in its text does not: Chrome would lay out all text of the
page again (PITFALLS.md P97). `patch()` in `src/engine/patch.ts` makes it equal to the new sheet
instead. It compares the two rule by rule by their `cssText`, goes into grouping rules with the same
head, and takes out and puts in only what differs. When that does not work, or when the text is
longer than 200 000 characters, `replaceSync()` is used after all.

**Output gate.** Every block and every declaration that a walk writes passes the writers of
REWRITE-RULES.md R55. They need the judge of R52: one random name from `crypto.getRandomValues` and
one scratch `CSSStyleSheet`. Both are made once, when smart mode starts and before the first walk.
This is no write to the page: the scratch sheet is adopted nowhere, nothing in it loads or applies,
and page script cannot see it. The word "gate" alone means the start-up gate of section 4 in this
document.

**Time slicing.** All walks of one flush together may take 40 ms. A walk that is not done by then
goes on in slices of 40 ms with a `scheduler.yield()` between them. The time is looked at after
every 16 rules, no estimate is needed. The sheet is `pending` meanwhile, so during the first load
the curtain covers it. GitHub's 17 568 rules cost 616 to 790 ms in the reference engine: without
slicing that is one blocked frame of that length. (F54, which measures the longest frame, belongs to
M6.)

**Changes to a known sheet** (`src/engine/live.ts`). Hook events (section 9) are hints. A hint says
which sheet to look at: the sheet of the owner node the event was dispatched on. An event on
`document` is where a sheet without an owner node reports, so it means every known constructed
sheet, in whatever root it is adopted. An event on a shadow host means that the list of its root has
changed, so the root is reconciled.

A sheet that script can edit keeps its walk: every sheet that is not a `<link>`, and a `<link>` from
its first edit on. The engine holds the list of its top-level rule objects with the text of each. On
a hint it compares that list with `cssRules`. A rule object it knows keeps its text, a new one is
walked, a missing one drops out. That is right for any insert or delete at top level, whatever the
index, and only new rules cost time. Chrome gives the same object for the same rule across inserts
(**verified**: `tests/browser/live.spec.ts`, 3600 random edits, each compared with a fresh walk).

An edit inside a grouping rule (`CSSGroupingRule.insertRule`, `deleteRule`) leaves the top-level
rule object as it was. The hook reports it with its own event, `okdark:group`: then every rule of
the sheet that is no plain style rule is walked again.

The mirror is changed in the same way, with `insertRule` and `deleteRule` for the rules whose text
differs. It is written again, as described above, when more than 50 rules and more than half of the
sheet changed.

Hints of one task are collected and handled once, in a microtask, which is before the next paint. No
loop looks for changes, and no shortcut (number of rules, first and last rule) decides that nothing
has changed (DECISIONS.md, D28, D40).

**Line decisions.** The role of a line colour can depend on another rule of the same sheet
(REWRITE-RULES.md R48). That other rule may arrive later, which is the normal order for CSS-in-JS.
So:

- while walking, record per sheet every selector text that a line decision looked up in the surface
  index, hit or miss, together with the top-level rule that asked. For an edge colour that includes
  the rule's own selector (R48, step 1). Nothing is looked up, and nothing recorded, for an edge
  colour in a block that has a background of its own and for a thin shape with a single compound and
  no pseudo-element;
- when a new or a removed rule declares a background, the index is put together again from what is
  known about each rule. The rules that asked for a selector whose background is now another one are
  walked again in the same update;
- the result equals a full walk of the sheet as it now stands. The test above and F47 check it: the
  rule of a bubble is inserted after the rule of its arrow.

A `background-color` that a page changes through `rule.style` is not noticed (limit L9).

### Cross-origin sheets

`sheet.cssRules` throws `SecurityError` for a cross-origin sheet served without CORS (**verified**).
A `<link rel="stylesheet">` whose `href` is cross-origin and that has no `crossorigin` attribute is
such a sheet. The worker can read its text (`css.fetch`), and the engine does not wait for the
`load` event to find it (fixtures F49, F56, F58).

**What may be asked for** (`src/engine/origins.ts`, tests `tests/e2e/requests.spec.ts`). The worker
loads past the policy of the page and past every blocker. So the engine asks it only for what the
browser loads for this page anyway, style sheets and pictures (section 15) alike:

- files of the page's own site: the same host or a host below it, "www." ignored;
- files of an origin from which the browser has loaded something for this document. The `load`
  events of pictures, scripts and linked style sheets say so (`heard()` in `src/engine/engine.ts`),
  readable ones (`crossorigin`) too, and an `<img>` that has its picture when it is looked at. An
  event that a script of the page has made does not count.

It never asks for what the policy of the page has stopped: `securitypolicyviolation` events say so,
and for the time before the engine came the reports that the browser keeps (`ReportingObserver` with
`buffered: true`). Nor for what the browser could not load.

1. As soon as the element is seen (mutation record or first scan), its text is wanted. If it may be
   asked for, the `css.fetch` starts at once, in parallel with the browser's own load. If not, it
   waits until the browser has loaded this sheet, or something else from its origin. When the media
   of the link match, the curtain waits for the text from that moment. Texts are kept per absolute
   URL, once per document (`src/engine/texts.ts`).
2. For a `<link>`, or an `@import` in a readable sheet, the event can be over before the engine came,
   and an `error` of a `<style>` does not say which import it means. Then one request in the tab
   finds it out (`tryLoading()`):
   `fetch(url, { mode: 'no-cors', credentials: 'include', cache: 'force-cache' })`. A blocker sees
   it, and when the page has the file it comes out of the HTTP cache. That is why `credentials` is
   `include`: it has to be the request that the page made. The browser keeps only the latest 100
   reports (PITFALLS.md P93). With 100 of them one can be missing. Then an unknown address is not
   tried and counts as stopped: its sheet is `empty`, and the curtain does not wait for it. When the
   browser has loaded the file after all, its `load` event puts that right, and the sheet gets its
   mirror.
3. The worker follows no redirect (ARCHITECTURE.md, section 8). It answers `redirect`, and the
   engine asks once itself with `credentials: 'omit'`: from inside the page the rules of CORS decide
   what may be read. That is the page's own right and adds none.
4. The text is parsed by the browser, in the `<style>` of a document that is shown nowhere and loads
   nothing (`document.implementation.createHTMLDocument`). A constructed sheet would drop its
   `@import` rules (PITFALLS.md P9). There they are ordinary `CSSImportRule` objects, so nothing
   looks for `@import` in the text. Their URLs are resolved and their texts asked for, at most 5
   deep, but only what may be asked for at that moment, without a try and without waiting: no
   element of the page and no report tells whether the browser has loaded them. The import of a
   third site that nothing else was loaded from stays unread (limit L34).
5. The rules are walked with the sheet URL as base for `url()` (R11) and with the text as source for
   R25. If the text arrived first, it waits for the sheet object of the link. If the sheet came
   first, it stays `pending` until the text arrives. Then state `ok`, reconcile.

A sheet that was stopped or could not be loaded is `empty`, and so is one for which the worker gets
HTTP 404 or 410 or a file that is no style sheet: the browser has no rules of it either. Any other
failure of the fetch gives state `failed`.

A link whose media does not match the screen (the `media="print" onload` trick) is fetched too, but
nothing waits for it. A link with a `crossorigin` attribute is readable once it has loaded and is
walked like a same-origin sheet. Any other sheet whose `cssRules` throws (a same-origin URL that
redirects to another origin) takes the same steps from the moment the throw is seen. A text of the
page's own origin is asked for in the page first, with its own credentials, and only then in the
worker. The worker's own checks (ARCHITECTURE.md, section 8) apply to every `css.fetch`.

Why the curtain waits from the discovery on: an earlier draft began at `load`. A slow cross-origin
sheet that had not loaded when the gate opened then met no curtain (condition 2 of section 3 was
false) and showed its original colours for the length of our fetch (DECISIONS.md, D26 and D49).

**Imports of a readable sheet.** The browser loads them. An import that is still on its way has no
sheet yet, so what is there is mirrored, the entry is marked as partial, and the owner is looked at
in every frame until the import has arrived (section 5). A sheet that imports one that is not
readable (`@import url(https://other.example/x.css)`: its `cssRules` throws) waits for the text of
that one, which is asked for by the same rules and walked in place, inside the conditions of the
import (R38). If the fetch fails, the parent is mirrored without the import and the document is
degraded (`failed` + 1).

### Late fix-up for lost shorthands

If the sheet of a `<link>` reports pending longhands that no shorthand explains (R25, counter
`lost`), its text is fetched, the source index is built, and the sheet is walked again. For a text
of the own origin that is `fetch(href, { credentials: 'same-origin', cache: 'force-cache' })` from
the engine. The curtain waits for it too. Only sheets with `lost > 0` are fetched. Seen in the wild:
Wikipedia 19 rules, GitHub 111 rules. Not done for a sheet that such a sheet imports: what it lost
stays lost (limit L4).

## 7. Inline styles (R41) and attributes (R42)

- One `inline` sheet and one `attributes` sheet per root, filled with `insertRule`
  (`src/engine/rule-list.ts`, `attributes.ts`).
- The attribute text inside the selector (`[style="..."]`, `[bgcolor="..."]`) is written with
  `cssString()` (REWRITE-RULES.md R51), never pasted. A form feed or a carriage return in the text
  would otherwise end the string, and the rest of the attribute would become rules of ours (checks
  T46 to T46c). A text with U+0000 or half a surrogate pair gets no rule: no selector can match
  it.
- Every rule goes through the output gate before `insertRule`: the rule through `wrap`, its
  declarations through `whole` (REWRITE-RULES.md R55). That holds for the first scan and for every
  later mutation record. An inline value that ends open is left out, and the next inline rule is
  still written (checks T54 and T56).
- A map from the attribute text to its rule remembers which texts were seen. New texts come from the
  first scan and from mutation records (`attributeFilter` includes `style`, `bgcolor`,
  `bordercolor`, `text`, `link`, `vlink`, `alink`, `color`, `fill`, `stroke`, `stop-color`).
- A `style` text is considered only if it matches
  `/color|background|border|outline|fill|stroke|shadow|mask|blend|invert|brightness|--/i`. Most
  script driven inline styles (`transform`, `left`, `opacity`) are skipped by that test at no cost.
  A text of more than 2000 characters is known by its first and its last 400 characters, so the
  selector of its rule stays short (R41).
- The rules for inline drawings (R43, R44) are in the `attributes` sheet too. The paints of a
  drawing are counted as its elements are met. From the second one on, or at the first white one,
  text, `<style>`, `<mask>` or `<pattern>`, the drawing is looked at as a whole, once per batch of
  mutation records.
- No reference counting. When a sheet passes 2000 rules it is rebuilt from the live DOM in an idle
  callback, at the latest after 2 s. A page that needs so many gets twice that number as its next
  limit (`tests/e2e/whole.spec.ts`, "inline colours that are gone leave no rules behind").
- A form hides its own members behind its inputs: with `<input name="style">` in it, `form.style` is
  that input. So every element that may be a form is read through `real()` (`src/engine/form.ts`,
  PITFALLS.md P67).
- `body[link]`, `body[vlink]`, `body[alink]` map to `:where(body[link="..."] a:link)` and so on.
- Known limits: inline `!important` (L3). An element whose inline colour changes every frame gets a
  new rule per distinct text until the rebuild (acceptable, rare).

## 8. Coverage and status

The state of a document (`Status` in `src/engine/messages.ts`): what the engine does there (`mode`,
`native`), the last `verdict` of section 10, whether Chrome's flag is on (`chromeFlag`), whether
something could not be mirrored (`degraded`), whether the engine gave up (`gaveUp`), and the counts:

- sheets `ok`, `empty`, `pending`, `failed` (an import that could not be read counts here too);
- rules with `lost` longhands (R25), after the late fix-up;
- `@scope` blocks without a prelude (`unscoped`, REWRITE-RULES.md limit L2);
- declarations and blocks that the output gate refused because their text is not closed (`unclosed`,
  R55), and the questions that it put to the parser (`asked`, R52);
- `rules` walked, `roots`, `errors` caught;
- `mirrorChars`, the summed length of the mirror texts in the document. Only test builds measure it.

A document is degraded when `failed`, `lost`, `unscoped`, `unclosed` or `errors` is not 0. `asked`
and `mirrorChars` degrade nothing: a text that the parser judged closed is written like any other.
They are kept for the test report (TESTING.md sections 5 and 8). `mirrorChars` counts every mirror
once, with its current text. The other sheets we adopt (curtain, base, attributes, inline, images,
invert) are no mirrors of a page sheet and are not counted.

The top frame sends the status to the service worker when one of `degraded`, `chromeFlag` and
`gaveUp` has become true, and again when none of them is any more: 250 ms after the change, and
never while the page is only prerendered. The worker keeps the last one of each tab and puts a mark
on the icon of a tab that is degraded or gave up. The popup asks the engine of the top frame itself
(`status.get`). Inner frames report nothing (their coverage is not shown anywhere).

**Errors.** Every entry point of the engine runs inside `guard()` (`src/engine/guard.ts`): an error
of ours is counted and never reaches the page. At the third error in a document the engine takes
everything back, reports `gaveUp` and stays away until the next load. No test makes it fail 3 times
yet.

## 9. Hook script (MAIN world)

Size limit 2 KB (it has 2046 of 2048 bytes). No state except the retry list. It installs once per
document: it marks the prototypes it wrapped with a `Symbol.for('okdark.hook')` property and skips
each one that has the mark (section 4, switching a site on). It wraps with
`new Proxy(original, { apply })`. `Function.prototype.toString` of such a Proxy gives
`function () { [native code] }`: it looks native, but the method name is gone. That is accepted
(PITFALLS.md P32).

| Wrapped                                                                                                                   | After the original has run, dispatch                                                                         |
| ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `insertRule`, `deleteRule`, `replaceSync`, `addRule`, `removeRule` of `CSSStyleSheet`                                     | `okdark:sheet` on `sheet.ownerNode` if it has one, else on `document`                                        |
| `replace` of `CSSStyleSheet`                                                                                              | the same, when its promise resolves. Only the promise of a constructed sheet is waited for (PITFALLS.md P94) |
| `insertRule`, `deleteRule` of `CSSGroupingRule` and of `CSSStyleRule` (Chrome gives style rules two methods of their own) | `okdark:group` on the owner node of `rule.parentStyleSheet`, else on `document`                              |
| setter of `disabled` on `StyleSheet` and on `HTMLStyleElement`                                                            | `okdark:sheet` on the owner node of the sheet, else on `document`                                            |
| getter and setter of `adoptedStyleSheets` on `Document`                                                                   | `okdark:sheet` on the document                                                                               |
| getter and setter of `adoptedStyleSheets` on `ShadowRoot`                                                                 | `okdark:sheet` on the host, if it is in the page                                                             |
| `attachShadow` of `Element`                                                                                               | `okdark:root` on the host, retried while the host is not in the page (section 5)                             |

Events are plain `Event` objects without data. The engine treats them as hints and looks at the real
state itself (section 6, "Changes to a known sheet"). They bubble and are composed, so a listener on
the root sees them, and one on the document sees those from inside a shadow root.

**The engine asks, too.** Before it asks for a computed style it sends `okdark:style` to the
document (`freshStyle()` in `src/engine/style.ts`). The hook answers by calling
`document.getAnimations()`, which brings all styles up to date in the page's own world, so whatever
they need is loaded for the page, by its policy (PITFALLS.md P68). What `content-visibility` skips
is not brought up to date by that, so no element in there may be asked for its style (PITFALLS.md
P99). `isVisible()` says no for it without a look at its style. `isSkipped()` is for the one place
where an element that is hidden for another reason counts too (R69): it goes up to the first visible
element and asks that one for its `content-visibility`.
With an address in `detail` the hook also tries it with `new Image()` and answers with `okdark:load`
or `okdark:error` on the document: may the page show such a picture (section 15)? No answer within 1
s is a no. After `document.open()` the listener of the hook is gone. The engine then goes on without
it.

**One event per burst.** 1000 calls of `insertRule` in a row are one event per sheet and kind. It is
sent in a microtask, so after the last call. An event at the first call came too early: the engine
could look between two calls and miss the second (PITFALLS.md P78). The two events on a shadow host
are sent at once, because a host can leave the page before the burst ends.

**The page notices nothing.** The script takes its own copies of the globals it needs when it
starts, passes results, errors and promises through, and catches its own failures
(`tests/browser/hook.spec.ts`).

The hook holds no part of the output gate: no judge, no scratch sheet, no random name. Those live
in the isolated world only (ARCHITECTURE.md section 8).

Why the `disabled` setter: a page that switches themes with `sheet.disabled = true` changes no
attribute, so no mutation record tells us. A disabled sheet has no mirror. For a `<link>`,
`disabled` is an attribute and needs no hint.

Verified in the spike: a MAIN world script registered by the extension runs under a page CSP of
`script-src 'self'`, its events reach the isolated world synchronously (2 events for 2 `insertRule`
calls, 1 for `attachShadow`).

Not hooked on purpose: `CSSStyleDeclaration` methods. They are on the hot path of every animation
library. A page that edits a rule through `rule.style.setProperty(...)` is not noticed until
something else triggers a walk of that sheet (limit L9). The `MediaList` object of a sheet
(`sheet.media.mediaText = ...`, `appendMedium`) is not hooked either, with the same limit. Not
hooked and not measured: `appendRule` and `deleteRule` of a keyframes rule, `disabled` of an SVG
`<style>`, functions that the page saved before the hook came late (section 4), and a root that
`setHTMLUnsafe()` or a cloned template puts on an element without `-` in its name after the look of
section 5.

## 10. Native dark detection

Goal: a site that is already dark is left alone. Code: `src/engine/native.ts` and `start.ts`.
Fixture F11: with the engine the page is the same picture as without it. (F13, a site with its own
theme switch, and F53 are not built yet.)

Because dark colours map to themselves, a dark site already looks almost unchanged in smart mode.
Detection removes the remaining differences (borders, small lightness shifts) and the cost.

**The mirrors first.** They know from which colours of the page each colour of ours was made
(`sourcesOf()`, REWRITE-RULES.md section 13). So most light pages are known to be light without a
measure (`isSurelyLight()`). One of these is enough:

- the ground, of `body` or else of `html`, comes only from colours with an L of at least 0.35;
- there is no ground, and nothing can have made the canvas dark: not the OS, not the
  `<meta name="color-scheme">`, not the `style` of `html`, and no `color-scheme` rule that is for
  `html`;
- the text of `body` comes only from colours with an L of at most 0.6.

On 30 real pages 133 of 137 looks, 94 of them in frames, were answered like this, and the measure
came to no other result (28.12.2026; one page was `mixed`, which counts as light).

**When.** From `DOMContentLoaded` on, and not while the curtain is down: its colours are not those
of the page. When the engine rests the curtain counts as lifted (PITFALLS.md P95).

**Measure.** When the mirrors do not tell, in one task so that nothing is painted in between:

0. set `document.adoptedStyleSheets` to the page's own sheets and one scratch sheet:
   `*,*::before,*::after{transition:none!important}` and `:root{caret-color:canvas!important}`;
1. read the ground: `background-color` of `body`, else of `html`, else the canvas, which is what the
   scratch sheet has put into `caret-color`. A background counts from an alpha of 0.5 on;
2. read `color` of `body`;
3. sample a 5 by 5 grid of viewport points with `document.elementsFromPoint`, for each take the
   first element whose background counts, or the ground;
4. put our sheets back;
5. read one computed value again, then drop the scratch sheet.

Why steps 0 and 5: without them `getComputedStyle` returns the start value of a transition, and that
is our own dark colour, on every page that has `transition: background-color` on `body` or on a
panel. The verdict would be a false `dark` (PITFALLS.md P31). Measured on rossmann.pl: its consent
box (`transition: background-color 0.9s`) was `rgb(79, 79, 79)` 400 ms after the engine was applied
and `rgb(18, 18, 18)` after 3.4 s. The read in step 5 applies our sheets while transitions are still
off, so the page does not animate back. Side effect, accepted: transitions of the page that are
running at that moment end early. Shadow roots keep their mirrors meanwhile: what is in them counts
as its host.

**Verdict.** `dark` if the lightness of the ground (OKLCH L) is below 0.35, the body text lightness
is above 0.6, and at least 70% of the grid samples are below 0.4. `light` if the ground is above
0.6. Otherwise `mixed`, which is treated as light.

**Act.**

- Verdict `dark` in smart mode: switch to **native state**: remove mirrors, inline and attribute
  sheets, give back the pictures of the page (section 15), keep one rule
  `:where(:root) { color-scheme: dark }` (zero specificity, so any declaration of the page wins; it
  only darkens scrollbars and unstyled controls of a dark page that declared nothing). Store the
  verdict (below).
- Next visit starts in native state: no walk. The curtain is adopted at document start as always,
  because the verdict is only known when the gate's read returns (5 to 124 ms). It is dark like the
  page, and it is dropped when the gate opens. After `DOMContentLoaded` the measure runs again. If
  the verdict is no longer `dark`, switch to smart mode at once and update the stored verdict.
- Every frame measures itself. Only the top frame reads and stores the verdict of a host.
- The user can overrule per site: `leaveNative` or `forceSmart`, and the setting `detectNativeDark`
  switches detection off.

**Look again when the theme may have changed.** A cheap look comes first: in native state the
measure without the scratch sheet, in smart mode a comparison of four values with those of the last
measure (background of `body` and `html`, text colour, `color-scheme`; where a transition is
running, its end). Only a difference starts the full measure. An earlier `mixed` does too, at `load`
and after a change of `style`.

| When                                                                                                 | Delay  |
| ---------------------------------------------------------------------------------------------------- | ------ |
| an attribute of `html` or `body` changes (theme toggles set a class or `data-theme`)                 | none   |
| only `style` of `html` or `body` changes: scripts write numbers into it all the time                 | 200 ms |
| the colour scheme of the OS changes: always a full measure, our own dark scheme hides the difference | 100 ms |
| the page has loaded (`load`)                                                                         | none   |
| in native state a click, or a navigation inside the document: it can lead to a light page            | 300 ms |

**Storing the verdict.** Not in the cache record and not in `settings`. The engine of the top
frame sends `verdict.put { v }` to the worker. The worker writes
`verdicts[<hostname of sender.origin>]` in `chrome.storage.local` under the key `verdicts`:
`Record<string, { v: 'dark' | 'light'; at: number }>`, at most 500 hosts, the oldest `at` dropped
first. The gate reads it together with the settings (section 4), so detection does not depend on
the cache of M6. The engine sends a verdict only when it differs from what the gate read: a first
`light` is not stored, a missing entry means light.

## 11. Invert mode

The fallback for a site where smart mode fails. One sheet (`src/engine/invert.ts`):

```css
:root {
  color-scheme: light !important;
}
html {
  filter: invert(1) hue-rotate(180deg) !important;
  background-color: #fff !important;
}
img,
video,
canvas,
iframe,
embed,
object,
svg image,
[style*='background-image'] {
  filter: invert(1) hue-rotate(180deg) !important;
}
```

The filter is on `html` only: on the root element it does not turn `position: fixed` descendants
into scrolling ones. `picture` is not in the list: an `img` inside it would be inverted twice. Every
frame runs the same sheet (section 4, step 4), and the sheet of the parent re-inverts the `<iframe>`
element, so a frame is not inverted twice. The user picks it per site in the popup. It is never
switched on automatically in v1. Pictures are not looked at in this mode: the sheet turns them back,
so they look as on the page. `tests/e2e/whole.spec.ts` switches a page to it and back. No fixture is
scored in this mode yet.

## 12. Cache (M6)

Where and who: ARCHITECTURE.md, section 6. **The store in the worker is built**
(`src/background/cache-db.ts`, `tests/browser/cache-db.spec.ts`), with its messages, limits and
binding to build and browser. **The side of the engine is designed:** nothing asks for the cache or
fills it yet. Record of one origin:

```ts
type CacheRecord = {
  v: 1;
  build: string; // extension version, a different build invalidates the record
  browser: number; // major version of the browser whose parser judged the templates
  at: number; // last use: the newest `at` of its sheets
  sheets: Record<
    string,
    {
      // key: absolute URL, or 's:' + hash of the text for <style>
      fp: string; // fingerprint, see below
      tpl: string; // template text (REWRITE-RULES.md, section 13)
      lost: number;
      checked: number; // time of the last full revalidation
      at: number; // last use of this entry, set by the worker
    }
  >;
};
```

- **Request.** At document start the engine sends `cache.get` in parallel with the settings read. If
  the answer is not there when a sheet is ready, the sheet is walked normally. The answer is the
  whole record of the origin, also the templates that this page does not use. That is too slow for a
  large record. Measured from the message to the answer: 27 to 43 ms for 1 MB of templates, 112 to
  146 ms for 5 MB, 240 to 297 ms for 16 MB. The limit was 10 ms
  (`docs/milestones/M6-performance.md`, task 4). So M6 splits the answer: an index of keys and
  fingerprints first, then the templates that the page asks for by key (DECISIONS.md, D42).
- **What a template depends on.** Its own text, the text of the judge, and one thing outside of the
  sheet: which custom properties have got companions so far in the document (REWRITE-RULES.md R17).
  The resets of a definition without a colour are written only for such names. A template from the
  cache must not lack a reset that this page needs. M6 has to solve that.
- **Fingerprint** of a readable sheet: rule count, plus a hash of the `cssText` of the first, the
  middle and the last rule, plus `decodedBodySize` from the resource timing entry when available.
  Reading three rules is cheap. A match means: render the template, adopt, no walk.
- **Blocked sheets**: keyed by URL. The cached template is applied immediately (no curtain), the
  text is fetched as usual, hashed, and the mirror replaced only if the hash differs.
- **Revalidation.** A sampled fingerprint can miss an edit in the middle of a file. So once per
  24 h per sheet, in `requestIdleCallback` slices, the sheet is walked fully and compared with the
  template. A difference replaces the mirror and the record.
- **Not cached**: constructed sheets, `<style>` texts shorter than 2 KB, sheets that contain one
  of the template control characters (REWRITE-RULES.md, section 13).
- **Judged by one parser.** A template holds only text that the output gate let through, and for
  some of it the browser's own parser was the judge (REWRITE-RULES.md R52). Another browser
  version may read a text differently. So a record is bound to the browser's major version the
  way it is bound to the build: a record with another `browser` value is ignored and built again.
  A parameter change needs no new check, because parameters change only numbers inside our own
  text (REWRITE-RULES.md, section 13).
- **Write and last use.** After load, in an idle callback, the engine sends one `cache.put`. It
  carries the new or changed entries (`sheets`) and the keys of the entries that matched on this
  page (`used`), by fingerprint or, for a blocked sheet, by URL. The worker merges the entries
  into the record of `sender.origin` and sets the `at` of every entry that is new, changed or
  used, with its own clock. The `at` of the record is the newest `at` of its entries. When
  nothing is new and nothing changed, the message carries only keys. There is no extra message
  for the last use. Like everything in `cache.put`, the keys can touch only the record of the
  sender's origin.
- **Limits.** Sizes are characters: key, fingerprint and template text of an entry. Every write of
  the worker keeps both limits. An install and an update empty the store.
  - One origin holds at most 16 MB. The largest page measured has 5217 KB of mirror text
    (github.com, `research/README.md`, "Mirror size and parse cost"), the pages of one site share
    most of their sheets, and 3 times the largest page leaves room for the sheets that only some
    page types use. Over the limit the entries of that origin with the oldest `at` are dropped
    first, until the record fits. An entry that alone is over the limit is not stored.
  - The whole store holds at most 256 MB. Over it whole origins are dropped, the one with the
    oldest record `at` first.
  - The worker keeps the size of each record next to the record, so it does not read templates
    to count.
  - Dropping costs only time: a sheet without an entry is walked again.
  - A template is the mirror text with slots in place of the colours, so it is expected to be
    about the size of the mirror. That is an expectation, not a measurement. M6 measures the
    template text of the bench pages before it builds the store, and corrects the 2 limits by a
    plan correction if they are off (`docs/milestones/M6-performance.md`, task 4).
  - The first numbers of this plan were 5 MB per origin and 500 origins, with one `at` per
    origin. They dated from the time when the plan took the mirror of a page to be about a third
    of its CSS, which was true for the first prototype only. One page could fill its origin,
    nothing said what to drop inside an origin, and 500 origins of 5 MB allowed 2.5 GB, which
    nobody chose (STATUS.md, "Plan corrections").

## 13. Frames

- The two scripts run in every frame, including `about:blank`, `srcdoc` and `blob:` frames
  (`matchOriginAsFallback`).
- Every frame decides by the **top** origin's site rule, so a page and its embeds switch together.
  Chrome picks the frames that get the scripts by the address of the frame itself. So an embed from
  a host that is on starts the engine on a page that is off, reads the top host and stops. The other
  way round there is a gap: an embed from a host that is off, or not on the list in list mode, gets
  no script on a page that is on, and stays light.
- A frame created and scripted synchronously by its parent may get the hook too late (Chrome
  injects into such frames after the parent's script continued). The engine still reconciles on
  its first run, so the result is correct, only the first paint of that frame may flash.

## 14. What can still flash, and why it is accepted

| Case                                                                                             | Result                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| first visit, cross-origin sheet without CORS, or a sheet that lost shorthands                    | curtain (uniform dark) until the browser has loaded the sheet and we have its text. The two run in parallel when we may ask at once (section 6)                            |
| cross-origin sheet without CORS that is found after first contentful paint                       | original colours for the length of our fetch, or for what it lags behind the browser's own load when we may ask at once                                                    |
| first visit, walks that take more than 40 ms together                                            | curtain for the sliced walk                                                                                                                                                |
| huge sheet that arrives after the curtain is gone                                                | original colours until its sliced walk ends                                                                                                                                |
| `push()` into an `adoptedStyleSheets` array that the page read long ago                          | that component stays light until the next trigger                                                                                                                          |
| subframe scripted synchronously by its parent                                                    | one light frame inside that subframe                                                                                                                                       |
| backgrounds inside a shadow root while the curtain is on                                         | the page's colours until the root is reconciled, before the next paint for a readable sheet                                                                                |
| the page's own `!important` in a layer, in a `style` attribute or in a rule with more than 3 ids | the curtain does not cover that element                                                                                                                                    |
| a dark logo, a drawing on a white plate, a light photo under text                                | as the page shows it until it was looked at: after `DOMContentLoaded`, while idle, and after the file has arrived. That was 1 or 2 frames in fixture F60 and 3 to 5 in F62 |
| the page puts another picture into an `<img>`                                                    | the new picture as it is, until it was looked at                                                                                                                           |
| the style sheet of another site imports from a third site that the page has not used             | its rules stay light (limit L34)                                                                                                                                           |

## 15. Pictures

What a picture is and what it becomes: REWRITE-RULES.md, section 18. This section says when, where
and within which limits. Code: `src/engine/images.ts` and `src/engine/written.ts` in the page,
`src/background/images.ts` in the service worker, `src/core/images` for the pixels. It runs in smart
mode only, and only with the setting `processImages` on ("Images" on the options page). Tests:
`tests/e2e/images.spec.ts` and the fixtures F60, F61 and F62.

**The order.**

1. **Start.** After `DOMContentLoaded`, in an idle callback with a timeout of 1 s (`imagesLater()`
   in `src/engine/engine.ts`). Before that nothing of this section exists in the page, no observer
   and no listener: the colours of the page come first (DECISIONS.md, D47).
2. **An `<img>` is found** by one `IntersectionObserver` with a margin of half a view, which gets
   every `<img>` of every root. It is looked at when it is near the view, at least 8 px wide and
   high, and complete. The `load` event of an `<img>`, heard on the root, puts it under observation
   again. So a picture that comes late is found, and one that the page exchanges too. It goes on to
   step 4 when its address says that it can be a drawing (R60), or when the page has written on it
   ("Text on a picture" below), and unless a filter of the page changes it already.
3. **A background is found** through its `url()` token. A walk notes every token that it writes
   (`tokens` in `src/engine/sheets.ts`), and most of them stand in rules that no element of the page
   needs. Two things show that one is in use: an element shows it, or the browser says that it has
   loaded the address (`PerformanceObserver`, entries of the type `resource`). For the first, the
   rules with a token are gone through in idle callbacks: up to 4 elements of each selector that can
   be seen are asked for their computed `background-image`, `::before` and `::after` too. A turn
   takes as long as the browser is idle, and at least 4 ms, so that a page that is never idle gets
   on as well, and a search always goes to its end. After it the page has rest for 20 times as long
   as it took. New tokens do not wait for that. While a picture is turned (R69) a changed sheet
   starts a search too, and so do new elements as long as a rule with such a picture has none. When
   nothing of this happens nothing runs. An address with `data:` is taken without a search, and one
   that may not be asked for (section 6) waits until something was loaded from its origin.
4. **It is asked for.** The file of a background, and of an `<img>` that the page has written on, is
   loaded in the tab first (`new Image()`), because a style sheet names files that are not there,
   and files that a blocker stops. Then the engine sends the address and two facts, is it called a
   logo and is it the ground of something (`image.get`), and the service worker answers with one of
   these:

   | Answer   | Meaning                                                                                    | What the engine does                                                       |
   | -------- | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
   | `same`   | the picture stays. `light` says how light it is                                            | a light picture with text on it gets its shade (R67)                       |
   | `png`    | new pixels, how wide they are, and what `own` says                                         | shows them                                                                 |
   | `svg`    | the text of the new drawing, and what `own` says                                           | shows it                                                                   |
   | `own`    | the page may not read the file. `turns` and `dims` say what can be done to its own picture | does it, or leaves it (R69)                                                |
   | `ask`    | a file of the page's own host                                                              | reads it in the page and sends it (`image.make`)                           |
   | `source` | an SVG file of another host: only a document can draw it. `open`: may the page read it?    | draws it on a small bitmap and sends both, and `open` again (`image.make`) |

   The worker loads files of other hosts itself, without credentials, and the engine reads files of
   the own host with `fetch(..., { cache: 'force-cache' })`, so out of the HTTP cache.

5. **It is looked at in the worker**, so that the page has no work with it: its size is read from
   the file (`src/core/images/size.ts`), then it is decoded with `createImageBitmap`, drawn on an
   `OffscreenCanvas`, judged (R61) and coloured (R62 to R66). An animated file is known by its bytes
   and stays.
6. **An SVG file is drawn in the page.** `createImageBitmap` cannot decode an SVG in a worker
   (**verified**). So the engine puts the text into a `new Image()` that is in no document, with a
   `data:` address, and draws it on a canvas with a long side of 256 px. A long and thin drawing is
   drawn larger, until its short side has 128 px, up to 1024 px.
7. **It is shown** by the rules of R68: the new picture becomes the value of a custom property,
   which an `<img>` gets by a rule in the sheet `images` of its root and a background in its mirror.
   Pictures that are ready at about the same time are written together, in an idle callback with a
   timeout of 500 ms. No mirror is written again. A light picture under text gets its shade (R67),
   an `<img>` as a filter in the same sheet. For a file that the page may not read R69 says what
   happens instead.

**Text on a picture** (`src/engine/written.ts`). A background has its text inside. An `<img>` has
none, and many pages paint their photo on an empty element that lies behind the text. So for a
picture of at least 200 by 80 px the engine looks for text around it (`isWrittenOn()`): in up to 5
elements above the picture, at the first 40 pieces of text in each. A piece counts when all of this
holds:

- the middle of its box is inside the box of the picture, and it can be seen;
- its colour is light now and was dark on the page: a lightness between 0.7 and 0.94, which is where
  the role `fg` puts dark text. Whoever writes in a dark colour on a picture does it where the
  picture is light. White text is not one of them: it has a dark place already;
- nothing lies between: neither the text nor an element around it, up to the common one, has a
  background picture or a colour with an alpha above 0.5.

An empty background is asked in the same way, and one that has text in it gets its shade whatever
the colour of the text is. The look happens once, when the picture is found. Text that comes later
is not noticed: for an `<img>` until it loads again, for a background until the page does.

**What the search costs.** On a page with 400 rules for icons, 2500 icons and a new element every 50
ms the main thread was busy for 200 ms of every second, and for 123 ms without okdark. It was 654 ms
when every new element began the search again (29.12.2026).

**The policy of the page.** A page can name the hosts of its pictures (`img-src` in its Content
Security Policy). Then the browser refuses a `data:` or `blob:` picture in a sheet of ours, and
every refusal is an error in the console of the page. So the hook tries each kind of address once,
with a picture of 1 pixel (section 9), before the first copy is made: `data:` first, because more
pages allow it, and `blob:` only when `data:` is refused or the file is larger than 64 KB. When
neither is left the page's own picture is changed in place (R69). Such a page gets 2 errors in its
console, one that refuses only `data:` gets 1 (`tests/e2e/images.spec.ts`, "a page that allows
..."). Of 70 pages 42 have a policy for pictures: 15 of them refuse `blob:`, 5 refuse both (read
with `curl`, 28.12.2026).

Everything else here was tried under a strict policy too, `require-trusted-types-for 'script'`
included, and needs no right of the page (fixture F61/strict).

**Limits.** Beyond them a picture stays as it is.

| What                                            | Limit                                                                      |
| ----------------------------------------------- | -------------------------------------------------------------------------- |
| pictures of one document that are looked at     | 500, at most 4 at the same time                                            |
| a file                                          | 2 MB                                                                       |
| an address                                      | 32 KB (8192 characters where it is sent to the worker)                     |
| pixels that are decoded                         | 24 000 000, and none when the size of the picture is not found in the file |
| pictures that are decoded at the same time      | 3, over all tabs                                                           |
| pixels that are recoloured                      | 2 000 000. A larger picture is only looked at, in a size of 512 px         |
| the text of an SVG                              | 256 KB                                                                     |
| a copy under a `data:` address                  | 64 KB. A larger one gets a `blob:` address                                 |
| `<img>`                                         | 8 px wide and high at least                                                |
| elements of one rule that are looked at for R69 | 50                                                                         |
| a picture that gets a shade                     | 200 x 80 px at least, with text in it or on it                             |
| text on a picture that is looked for            | 5 elements around it, 40 pieces of text in each                            |

**Every file once.** A document asks once for each file and use (logo or not, a ground or not).
The worker does one job per picture at a time and keeps its answers for the browser session in
`chrome.storage.session`, so in memory and never on the disk. The key holds the use, the origin of
the document and the address: one origin never gets what was answered to another one. Not kept: an
answer of more than 512 K characters, a failed connection and a timeout (they are tried again),
anything from an incognito window or for a document without an origin of its own. When the store is
full the answers for all pictures go. The answers belong into the cache record of M6 later
(**designed**).

**Off.** With the setting switched off on an open page, in invert mode, in native state, when the
site is switched off and when the engine gives up, the observers and listeners go, the rules and the
new pictures go, `blob:` addresses are given back (`URL.revokeObjectURL`) and the mirrors are
written with the addresses of the page. A picture that is still on its way is dropped when it
arrives. An error in one picture is no error of the engine: that picture stays as it is.

**In a test build** the mark `images` says when the work began, also when there was none, and
`work.open` how much is left: jobs that wait or run, a search that is not at its end, pictures that
wait to be shown. The harness takes a page for settled only when it is 0 (TESTING.md, section 5).

# okdark: what, where and how

The first page to read: what the extension does, which file does what, and how to work with it. The
reasons and details are behind the links. Where the work stands is in [STATUS.md](STATUS.md).

## What it does

okdark is a Chrome extension that turns light websites dark. Beside each style sheet of a page it
puts one of its own, the mirror, with the same selectors and only the colours, each changed for what
it is used for. No element, no attribute and no style sheet of the page is changed. What is dark
already keeps its colours, a whole page as well as one part of it. Dark logos, icons and charts in
image files get new colours too, a photo keeps its own and gets darker only where text lies on it.

## From the first byte to a dark page

A file without a folder is in `src/engine`.

1. **Before the visit** the worker registers 2 scripts for the sites that are on
   (`src/background/registration.ts`). A site that is off gets none of our code.
2. **Before the page has any content** the hook starts in the world of the page and from then on
   says when a script changes a style sheet (`src/hook/hook.ts`). The engine starts in a world of
   its own (`src/engine/start.ts`) and lays a dark curtain over the page (`curtain.ts`).
3. **The settings arrive** and say what to do here: smart, invert, off, or leave a page that is
   known to be dark (`src/core/settings/decide.ts`). In smart mode the engine watches the document
   (`engine.ts`) and asks the worker what is kept from the last visit (`cache.ts`).
4. **Each style sheet** is recalled when it is the same as last time (`sheets.ts`), or walked rule
   by rule (`walker.ts`, `src/core/rewrite`). The text of a sheet that the page itself may not read
   comes from the worker (`texts.ts`, `src/background/fetch-css.ts`).
5. **The colours are filled in** (`src/core/template/slots.ts`, formulas in
   `src/core/color/roles.ts`). Text of the page that gets into our sheets has to pass the output
   gate (`src/core/rewrite/gate.ts`).
6. **Before the next paint** all mirrors go into `adoptedStyleSheets` in a fixed order
   (`reconcile()` in `engine.ts`). The curtain goes when no sheet is awaited, after 1.5 s at the
   latest.
7. **What stands in no style sheet** gets rules of its own: `style=""` (`inline.ts`), old attributes
   such as `bgcolor` (`attributes.ts`), and drawings in the page (`drawings.ts`).
8. **In the next frame** the engine looks at what lies on parts that were dark already. Buttons,
   lines, labels, logos and pictures keep the colours of the page there (`keep.ts`, `drawn.ts`).
9. **When the document has been read and has its colours** the engine asks if the page is dark by
   itself. If so, it takes the mirrors back (`native.ts`). When the browser is idle it looks for
   pictures (`images.ts`), and the worker recolours those that need it (`src/background/images.ts`).
10. **1 second after loading** what was written for the sheets is stored for the next visit
    (`cache.ts`, `src/background/cache-db.ts`).
11. **From then on** only what changes is done again: new elements and sheets, sheets that a script
    edits (`live.ts`), a new theme of the page, new settings. An idle page has no timer and no loop.

In detail: [RUNTIME.md](RUNTIME.md). The parts, their rights and their messages:
[ARCHITECTURE.md](ARCHITECTURE.md).

## Map of the repository

Files that belong together share a line, and what is said about them has the same order.

| `src/core/`: pure, no DOM, no `chrome`                                 | What is in it                                                                                                                             |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `color/parse.ts`, `named.ts`, `oklch.ts`                               | A colour text to OKLCH and alpha. The colour names of CSS. OKLCH to bytes and back                                                        |
| `color/roles.ts`, `css-form.ts`                                        | The formulas of the 3 roles, the 11 parameters, the 4 presets. The same formulas as CSS, for colours that only the browser knows          |
| `color/legacy.ts`, `contrast.ts`                                       | How old HTML attributes spell a colour. The contrast of 2 colours                                                                         |
| `rewrite/declarations.ts`, `types.ts`                                  | One block of declarations to its mirror, with the table of properties and their roles. Shared types                                       |
| `rewrite/value.ts`, `companions.ts`, `shorthands.ts`                   | One value: each colour in it becomes a slot. The companions of a custom property, and their levels. Shorthands with a `var()` in them     |
| `rewrite/lines.ts`, `shadows.ts`, `masks.ts`, `paints.ts`, `shapes.ts` | Which role a colour has in a line, in a shadow that is a line, behind a mask, and in a drawing. What the shapes of a drawing say about it |
| `rewrite/filters.ts`, `svg-data.ts`                                    | Filters that turn or darken. Drawings written into a style sheet                                                                          |
| `rewrite/gate.ts`, `tokens.ts`                                         | The output gate. Helpers for CSS text                                                                                                     |
| `images/look.ts`, `regions.ts`, `size.ts`, `animated.ts`               | What a picture is. Which of its parts keep their colours. How large it is. If it moves                                                    |
| `images/recolour.ts`, `svg.ts`                                         | New colours for a bitmap. The same for an SVG file                                                                                        |
| `settings/schema.ts`, `migrate.ts`, `decide.ts`                        | The settings and their defaults. Stored data to valid settings, and the range of each parameter. What to do on a host                     |
| `settings/site-match.ts`, `patterns.ts`, `host.ts`, `dark-reader.ts`   | The rule for a host. The match patterns for Chrome. What is a hostname. The import from Dark Reader                                       |
| `hash.ts`, `template/slots.ts`                                         | A short print of a text, for the cache. From a template to CSS text                                                                       |

| `src/engine/`: in the page, in a world of its own | What is in it                                                                                                                                                 |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `start.ts`, `engine.ts`                           | The start, the settings, when to ask if a page is dark, the status. Smart mode: roots, observers, what is adopted                                             |
| `sheets.ts`, `walker.ts`                          | From a sheet of the page to its mirror. From its rules to a template                                                                                          |
| `live.ts`, `patch.ts`                             | Sheets that a script edits. A mirror that is changed rule by rule                                                                                             |
| `cache.ts`                                        | What is kept between visits: asking for it, packing it, comparing it                                                                                          |
| `texts.ts`, `origins.ts`, `source-index.ts`       | Texts of sheets that the page may not read. What may be asked for. Shorthands that the browser has lost                                                       |
| `attributes.ts`, `inline.ts`                      | The base sheet, rules for old attributes, and how a rule for a `style` text is written. Which of these texts share a rule                                     |
| `moving.ts`                                       | Colours that script moves, by an animation in place of rules, in a page where every rule is dear                                                              |
| `rule-list.ts`, `drawings.ts`                     | A sheet that grows rule by rule. What an inline SVG is                                                                                                        |
| `keep.ts`, `drawn.ts`, `grounds.ts`, `places.ts`  | Buttons that keep the colours of the page, and all rules for it. The same for lines, dots, labels, logos and pictures. What an element lies on. The selectors |
| `images.ts`, `written.ts`                         | The pictures of a page: finding them, showing the new ones. If dark text lies on one                                                                          |
| `surface-index.ts`, `judge.ts`                    | Which background a selector has. The browser's parser as the judge of the output gate                                                                         |
| `style.ts`, `form.ts`                             | Brings styles up to date before the engine asks for one, and reads the colours at the end of a fade. The real members of a `<form>`                           |
| `native.ts`, `curtain.ts`, `invert.ts`            | If the page is dark by itself. The dark cover at the start. The sheet of invert mode                                                                          |
| `own.ts`, `guard.ts`, `status.ts`                 | The mark of our sheets. Catches errors, gives up after 3. Counts for the popup                                                                                |
| `messages.ts`, `chrome.d.ts`, `audit.ts`          | The types of all messages. Types of Chrome. "Check this page", which is a script of its own                                                                   |

| `src/hook/`, `src/background/`, `entrypoints/`                  | What is in it                                                                                        |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `hook/hook.ts`                                                  | Wraps the methods that change style sheets, and says so with events                                  |
| `globals.d.ts`                                                  | `__PROBE__`: is this a test build, which writes down what the engine did                             |
| `background/start.ts`, `messages.ts`                            | The listeners of the worker and the limits of the cache. The check of each message and its sender    |
| `background/registration.ts`, `inject.ts`                       | The 2 scripts for the sites that are on. The same in tabs that are open, and in frames that got none |
| `background/settings.ts`, `sync.ts`, `serial.ts`                | Reads and changes the settings. Registration and icon follow them. One job after the other           |
| `background/verdicts.ts`, `cache-db.ts`                         | Hosts that are dark by themselves. The store of the cache, in IndexedDB                              |
| `background/fetch-file.ts`, `fetch-css.ts`, `images.ts`         | What may be fetched for a page. The text of a style sheet. Pictures and their new colours            |
| `background/icon.ts`, `status.ts`, `commands.ts`                | The toolbar icon. Its `!`. The shortcuts                                                             |
| `entrypoints/background.ts`, `engine.ts`, `hook.ts`, `audit.ts` | What Chrome loads: each one starts the code above                                                    |
| `entrypoints/popup/`                                            | `index.html` and `main.tsx`: reads the settings, the tab and its status, then draws the popup        |
| `entrypoints/options/`                                          | `index.html` and `main.tsx`: reads the settings, then draws the options page                         |

| `src/ui/`: the popup and the options page                                  | What is in it                                                                                                                                                                                                                                                                                                                                                               |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api.ts`, `store.ts`, `hooks.ts`                                           | The only file of both pages that calls the browser. The settings while they are changed. React hooks                                                                                                                                                                                                                                                                        |
| `popup.ts`                                                                 | All that the popup knows and does, without a look: `usePopup()`                                                                                                                                                                                                                                                                                                             |
| `site-list.ts`, `settings-notice.ts`                                       | The same for the options page: the list of sites with its search, `useSiteList()`. Export, import and reset, `useSettingsFile()`, and deleting what is kept, `useKept()`, with what they say                                                                                                                                                                                |
| `look.ts`, `modes.ts`, `hosts.ts`                                          | Presets, darkness and dials. The modes. Which host a tab or a typed text means                                                                                                                                                                                                                                                                                              |
| `status-text.ts`, `report.ts`, `settings-file.ts`                          | The status in words. "Copy report". The settings as text for a file, and back                                                                                                                                                                                                                                                                                               |
| `dimmer/mark.ts`, `Mark.tsx`, `mark.css`                                   | The logo: its drawing, from which the toolbar icons are made too. As a part of the 2 pages. How it moves between on and off                                                                                                                                                                                                                                                 |
| `dimmer/machine.ts`, `hooks.ts`, `calm.ts`, `scale.ts`                     | The look of both pages. How its parts move, in one loop of frames that ends. That for React, and what a press does to the focus. Is less motion asked for. The marks and names on the dial                                                                                                                                                                                  |
| `dimmer/draw.ts`, `drawing.css`, `tokens.css`, `inks.ts`                   | How it is drawn: one light, points, shadows. The styles for it. The 4 materials, the font, the easings. The text colours on the display                                                                                                                                                                                                                                     |
| `dimmer/Disc.tsx`, `Key.tsx`, `key.css`, `RockerDrawing.tsx`, `rocker.css` | The face of a round knob. A key that goes down. The switch that rocks                                                                                                                                                                                                                                                                                                       |
| `dimmer/dial/`                                                             | The dial: `DialControl.tsx` for hand, wheel and keys, `DialDrawing.tsx`, `dial.css`, and its sizes in `shape.ts`                                                                                                                                                                                                                                                            |
| `dimmer/popup/`                                                            | The popup: `Popup.tsx`, with `Display.tsx` and its `Words.tsx`, `Lever.tsx`, the keys below in `Keys.tsx` and those that come out in `Strip.tsx`. The front is `Plate.tsx`, in one material after the other in `Skins.tsx`. Places in `layout.ts`, styles in `popup.css` and `skin.css`                                                                                     |
| `dimmer/options/`                                                          | The options page: `Options.tsx` with its 3 views. `Sites.tsx`, with a site in `SiteItem.tsx`. `Look.tsx`, with a parameter in `Fader.tsx`, and a sample page before and after in `Compare.tsx` and `Sample.tsx`. `General.tsx`. The small lever of 2 views is `Toggle.tsx`. Styles in `options.css`, `sites.css`, `look.css`, `compare.css`, `general.css` and `toggle.css` |

| Folder      | What is in it                                                                                                                               |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `harness/`  | Loads pages in a browser without a window, measures and scores them. `bench/` holds the budgets against the code ([TESTING.md](TESTING.md)) |
| `tests/`    | `unit/`, `browser/`, `gate/`, `bench/` and `e2e/`, see below, and `fixtures/`, a folder for each test page                                  |
| `public/`   | The toolbar icon, on and off, made by `node harness/icons.mjs`. The font of both pages                                                      |
| `research/` | The experiments from before the product, read only ([research/README.md](../research/README.md))                                            |

## How to

**Install, build, load it into Chrome:** `pnpm install`, `pnpm build`, then "Load unpacked" with
`.output/chrome-mv3`. **Into the Chrome that is open:** `pnpm live`. Both step by step in the
[README of the repository](../README.md). **What each test proves:**

| Command             | A pass means                                                                                                                                                                                  |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm test`         | The parts that need no browser are right: colours, values, settings, worker, popup                                                                                                            |
| `pnpm test:browser` | Mirrors are right against real style sheets, and hostile text gets no rule into them                                                                                                          |
| `pnpm test:gate`    | Of 750 000 texts none that the output gate lets through breaks a sheet, and each part of the gate is needed                                                                                   |
| `pnpm e2e smoke`    | The built extension works. `smoke` is one file of `tests/e2e`. Without a name all of them run, then the scoring                                                                               |
| `pnpm e2e F20 F21`  | These test pages are dark, can be read, are not changed, and show no light frame                                                                                                              |
| `pnpm bench`        | Every budget is kept: time, size, work at rest. It fails today (STATUS.md, "Bench"). 5 to 8 minutes, and nothing else should run then. `pnpm test:bench` shows that each of its rows can fail |
| `pnpm release`      | The package for the store has only what belongs in it, and works when it is installed                                                                                                         |
| `pnpm quick`        | After a small change, about a minute: types, unit tests, a test build and the smoke test of it                                                                                                |
| `pnpm check`        | What every commit needs. Its last step, the size, fails today ([STATUS.md](STATUS.md), open question 1)                                                                                       |

**Read the report:** `harness/out/latest/report.html` has a picture and a table for each test page,
the page without okdark first. What the numbers mean is in TESTING.md, sections 5 to 7. **Measure a
real page:** `pnpm sites https://example.com` takes the build of the last `pnpm e2e` and puts its
pictures into `harness/out/sites/`. It judges nothing.

## Recipes

**A page looks wrong.**

1. Switch the site off in the popup: is it the page itself? If not, "Copy report" there counts what
   could not be mirrored.
2. Find the declaration that paints the place, then its rule in
   [REWRITE-RULES.md](REWRITE-RULES.md). Section 2 has the table of properties, section 14 the known
   limits. Search [PITFALLS.md](PITFALLS.md) for what you see.
3. Build the smallest page that shows it: a folder in `tests/fixtures` or a part of one that is
   there, with a probe in its `expect.json` (TESTING.md, section 4). See it fail with
   `pnpm e2e F20`.
4. Change the general rule, never one for the site. What a colour becomes is in `src/core/rewrite`,
   what depends on the live page in `src/engine`. Run `pnpm check` and `pnpm e2e`. Write the rule,
   the limit or the pitfall down.

**I want another colour for backgrounds.** For yourself: the popup has the presets and the darkness,
the options page all 11 parameters. For everybody: compare candidates with
`pnpm tune F10 'dim={"A":0.15}'`, then change `DEFAULTS` or `PRESETS` in `src/core/color/roles.ts`.
The invariants have to pass, the test vectors are written again ([COLOR.md](COLOR.md), sections 3, 7
and 9), and `node harness/score.mjs F10 --as=soft` scores a test page with a preset. What a
parameter may be is in `PARAM_RANGES` (`migrate.ts`) and `DIALS` (`src/ui/look.ts`). Pictures follow
the parameters too (`SHADE` in `slots.ts`, `flip()` in `src/core/images/recolour.ts`).

**I add a setting.** In `src/core/settings`: its type and default in `schema.ts`, how it is read in
`migrate.ts`, what it does in `decide.ts`. A switch in `SWITCHES` of
`src/ui/dimmer/options/General.tsx`. A case in `tests/unit/settings`.

**I add a message between parts.** Its type in `src/engine/messages.ts`, the check of its content
and sender in `src/background/messages.ts`, its handler in `src/background/start.ts`, a case in
`tests/unit/background/messages.test.ts`, a row in ARCHITECTURE.md, section 7.

**I change the popup or the options page.** What they do is in `src/ui`, how they look in
`src/ui/dimmer`. Another look is another folder and other imports in the `main.tsx` of both. Calls
to the browser go into `src/ui/api.ts` only. `pnpm e2e ui.spec` tests both pages, and
`node tests/e2e/ui-shots.mjs <folder>` takes a picture of each state. After a change of the logo
(`mark.ts`) `node harness/icons.mjs` makes the toolbar icons from it.

## Why, which branch, what is open

- **Why it is like this:** [DECISIONS.md](DECISIONS.md) (ids D), each with its evidence and what was
  rejected. **Traps:** PITFALLS.md (ids P). **Rules and limits:** REWRITE-RULES.md (ids R and L). An
  id is never used twice.
- **What was planned:** [PLAN.md](PLAN.md), and the tasks of M0 to M9 in [milestones/](milestones).
- **For the store:** [STORE.md](STORE.md) has the description, the reason for each permission, the
  privacy policy, and what the owner has to decide.
- **Branches:** `main` has the plan and the experiments. The product is `feature/next`: each piece
  of work has a branch of its own and is merged into it when it is ready. What is in work:
  STATUS.md, "Branches".
- **What is open:** STATUS.md, "What is open", "Known defects" and "Open questions for the owner".

## Our own words

| Word      | What it means                                                                                                                                                                                      |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| mirror    | Our style sheet for one style sheet of the page                                                                                                                                                    |
| role      | What a colour is used for: background, text or line. It decides the formula                                                                                                                        |
| companion | A custom property of ours beside one of the page, with its colour for one role: `--x--dmbg`                                                                                                        |
| level     | Which companions a name has: 0 none, 1 one for each role, 2 also those for the parts of a shorthand (REWRITE-RULES.md, R17)                                                                        |
| kept part | A part of the page that shows the colours of the page, because it lies on a ground that stays: a button with all that is in it, a line, a dot, a label, a logo, a picture (RUNTIME.md, section 16) |
| curtain   | The dark cover over a page that is not ready                                                                                                                                                       |
| print     | A short text that tells if a style sheet is still the one that was stored (RUNTIME.md, section 12)                                                                                                 |
| look      | One pass over the buttons and shapes of a page. For a picture: finding out what it is                                                                                                              |
| walk      | One pass over all rules of a style sheet                                                                                                                                                           |

More of them are in PLAN.md, section 10.

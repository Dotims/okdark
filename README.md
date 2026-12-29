# okdark

A dark mode extension for Chrome. It turns light websites dark and changes nothing in the page
itself.

**Status: in development, no release yet.** Since 28 December 2026 it runs in the owner's own
Chrome, from a folder on the disk. Not good yet: heavy pages take their time on the first visit, and
white lines and dots on dark parts of a page can vanish. What is done, what is open and every number
is in [`docs/STATUS.md`](docs/STATUS.md).

![An order form, a page with dark parts and a weather page, each as it is and with okdark](docs/before-after.jpg)

3 pages of the test set. On the left as they are, on the right with okdark.

## What it is

- **Light pages get dark:** backgrounds, text, lines, forms, shadows, and also dark logos, icons and
  charts in image files. The colours are not simply inverted. Each one is changed for what it is
  used for, so a blue button stays blue.
- **What is dark stays:** a page that is dark by itself, and a dark header on a light page with its
  white buttons.
- **The second visit is quicker:** what was worked out for the style sheets of a site is kept in the
  extension. Nothing is kept of a private window.
- **No list of fixes for single sites.** When a page comes out wrong, a general rule is missing.
- **In the popup:** on or off, everywhere or for one site, the modes Smart, Invert and Off, 4
  presets, a dial for how dark it gets, and a check of how well the text of the page can be read.
  The options page has the list of sites, every colour parameter with a sample page beside it, and
  the import of a settings file, Dark Reader's too.

How it works, in short: next to each style sheet of the page the extension puts one of its own, with
the same selectors and only the colours, changed. No element and no attribute of the page is touched,
and a site that is switched off runs none of its code.

## Next to Dark Reader and Chrome's own dark mode

| 56 pages of our own test set                                  | okdark  | Dark Reader         | Chrome       |
| ------------------------------------------------------------- | ------- | ------------------- | ------------ |
| more than 5% of the page is still light                       | 0 pages | 10 pages            | 7 pages      |
| text falls below a contrast of 3:1 and was above it before    | 0 pages | 18 pages, 204 texts | not measured |
| a light frame while the page loads (55 pages have the number) | 2 pages | 40 pages            | not compared |
| more than one light frame                                     | 2 pages | 10 pages            | not compared |
| the markup of the page is changed                             | 0 pages | 54 pages            | 0 pages      |

Measured on 29 December 2026 in Chromium 161 without a window, one visit to each page, everything at
its default settings. okdark is the code of `7dca00c`, Dark Reader is version 4.9.138, and "Chrome"
is the forced dark mode of the browser itself, a flag.

- **The pages are ours.** They were written to find faults in okdark, so the set leans towards it.
  The table says nothing about the web as a whole. Dark Reader has been worked on since 2014, and
  it has fixes for single sites, which okdark does not have.
- The test set has 57 pages. The one that shows the print view is left out: it has to stay white in
  all 3.
- 151 of the 204 texts are on one page, F45, where components share their style sheets in shadow
  roots.
- Chrome's dark mode does not change the colours that a page can be asked for, so our measure of
  text cannot see what it does. Its light frames were recorded on 9 pages only.
- The 2 pages on which okdark shows light frames, F60 and F62, have pictures that it has to look at
  first.
- Light frames are counted for okdark from the start of its script on, and for Dark Reader from the
  first frame on. On all 40 pages of Dark Reader it is the page itself that is light, not the empty
  page of the browser.
- Dark Reader does not load style sheets from local addresses, and it is right not to. Our test
  pages are local. So the 9 pages that need a second server were measured with a copy of it without
  that check. With the check 4 of them come out much worse, for a reason that no real site has.

What Dark Reader has and okdark does not:

- It runs in Firefox and Safari too. okdark needs Chrome 140 or later.
- Sepia, and colours of their own for single sites. In okdark a site can have another mode, but all
  sites share one set of colours.
- A file with fixes for known sites. In okdark a site that comes out wrong stays wrong until a
  general rule is found.

And okdark leaves some things as they are: drawings on a canvas and films, the white plate under a
photo, animated and very large pictures, and colours that an element sets in its own `style` with
`!important` (limits L7, L17, L19, L20 and L3 in [`docs/REWRITE-RULES.md`](docs/REWRITE-RULES.md)).
What Dark Reader does with these was not compared.

How to repeat it: [`docs/TESTING.md`](docs/TESTING.md), section 6.

## Install it from the folder

It needs [Node](https://nodejs.org) 22.18 or later, [pnpm](https://pnpm.io) and Chrome 140 or later.

1. Build it:

   ```
   pnpm install
   pnpm build
   ```

2. Open `chrome://extensions` and switch on "Developer mode".
3. Choose "Load unpacked" and take the folder `.output/chrome-mv3`. Its name begins with a dot, so a
   file dialog may hide it.
4. Switch other dark mode extensions off, one is enough. While Dark Reader is on, okdark leaves the
   pages to it, and the popup says so.

Pages that are open get dark at once.

## Build, test, and put a new version into the open Chrome

Before the first test in a browser: `pnpm exec playwright install chromium`.

| Command             | What it does                                                                                                                                                                               |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `pnpm build`        | builds the extension into `.output/chrome-mv3`                                                                                                                                             |
| `pnpm live`         | builds it and puts it into the Chrome that is open, see below                                                                                                                              |
| `pnpm test`         | the unit tests, about 10 seconds                                                                                                                                                           |
| `pnpm quick`        | after a small change, about a minute: types, unit tests and one short test in a browser                                                                                                    |
| `pnpm check`        | before every commit: types, linter, formatting, unit tests, build, size. The size fails today: the engine is larger than planned ([`docs/STATUS.md`](docs/STATUS.md), open question 1)     |
| `pnpm e2e`          | before every merge: loads the extension into a browser without a window, tests it and scores 57 test pages. About 10 minutes. The report with pictures is `harness/out/latest/report.html` |
| `pnpm test:browser` | the parts that need real style sheets, half a minute. It needs a fresh `pnpm build`                                                                                                        |
| `pnpm test:gate`    | the long safety test, 2 minutes: can text of a page get into our style sheets as a rule?                                                                                                   |
| `pnpm bench`        | measures every budget of [`docs/PLAN.md`](docs/PLAN.md), section 9: 5 to 8 minutes, and nothing else should run then. It fails today: STATUS.md, "Bench"                                   |
| `pnpm release`      | makes the package for the store, looks at what is in it and tries it in a new browser. Nothing is sent anywhere                                                                            |
| `pnpm format`       | formats all files                                                                                                                                                                          |
| `pnpm sites <page>` | pictures and numbers of a real page, without and with okdark. It takes the build of the last `pnpm e2e`                                                                                    |
| `pnpm tune <page>`  | compares sets of colour parameters on one page                                                                                                                                             |

**A new version in the open Chrome.** Run `pnpm live` once and load the folder that it names,
`~/.local/share/okdark`, instead of `.output/chrome-mv3`. From then on every `pnpm live` is enough:
the extension sees the new version in its folder and reloads itself at the next change of a tab.
Developer mode has to stay on. The version tells when it was built: `0.1.1229.1539` is 29 December,
15:39. `OKDARK_LIVE` names another folder, `--no-build` takes the build that is there.

## Where to read what

New here? Read [`docs/README.md`](docs/README.md): what happens on a page step by step, what each
file is for, and how to change something. Then [`docs/STATUS.md`](docs/STATUS.md) up to "What is
open". Take the others when you need them.

| File                                             | What it answers                                                                                          |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| [`docs/README.md`](docs/README.md)               | what, where and how, on one page: the way of a page, a map of the files, recipes, our own words          |
| [`docs/STATUS.md`](docs/STATUS.md)               | where the work stands: what is built, open, measured, known to be wrong, and what waits for the owner    |
| [`docs/PLAN.md`](docs/PLAN.md)                   | what is built, why, in which order and within which limits. With a glossary                              |
| [`docs/milestones/`](docs/milestones)            | the tasks of each step, M0 to M9, and when it is done                                                    |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)   | the parts, the folders, the settings, the messages between the parts, and who is trusted                 |
| [`docs/COLOR.md`](docs/COLOR.md)                 | how one colour becomes another: formulas, parameters, presets                                            |
| [`docs/REWRITE-RULES.md`](docs/REWRITE-RULES.md) | what happens to each kind of CSS (rules R1 to R79), and what is not covered (limits L1 to L52)           |
| [`docs/RUNTIME.md`](docs/RUNTIME.md)             | what the engine does in a page, from the first moment on                                                 |
| [`docs/TESTING.md`](docs/TESTING.md)             | how it is tested and measured: test pages, limits, tools                                                 |
| [`docs/PITFALLS.md`](docs/PITFALLS.md)           | traps that were hit, what they look like and how to stay out of them (P1 to P163)                        |
| [`docs/DECISIONS.md`](docs/DECISIONS.md)         | why it is done this way, with the evidence and what was rejected (D1 to D76)                             |
| [`docs/STORE.md`](docs/STORE.md)                 | the texts for the Chrome Web Store, among them the privacy policy: what is kept, where, and for how long |
| [`research/README.md`](research/README.md)       | the experiments from before the product: a first engine, measurements, pictures                          |
| [`CLAUDE.md`](CLAUDE.md)                         | the working rules for coding agents                                                                      |

The code: `src/` has all of it, `entrypoints/` is what the browser loads, `tests/` holds the tests
and the test pages, `harness/` loads those pages and scores them. File by file:
[`docs/README.md`](docs/README.md).

## Licence

MIT

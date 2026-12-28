# okdark

A dark mode extension for Chrome that does not touch the page's DOM.

**Status: in development, no release yet.** It runs from a build of your own (below) and darkens
real pages, dark logos, icons and charts in image files too. Repeat visits are not cached yet, so
heavy pages take their time on every visit, and the script is over its size budget. The build plan
is in [`docs/PLAN.md`](docs/PLAN.md), the current state with all numbers in
[`docs/STATUS.md`](docs/STATUS.md).

## Why another dark mode extension

- Form controls, CSS variables, shadow DOM and unusual colour palettes should come out right
  without a database of per-site fixes.
- A page that is already dark should stay exactly as it is.
- A site that is switched off should run none of the extension's code.
- The page's DOM should not be modified at all.

## How it works

For each style sheet of the page the extension builds a mirror: the same selectors, only the colour
declarations, each colour transformed for its role (background, text, border) in the OKLCH colour
space. Mirrors are constructed style sheets added to `adoptedStyleSheets`, so they override the
page's colours through the normal cascade. Colours that depend on CSS variables are transformed by
the browser itself with relative colour syntax.

Details: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md),
[`docs/COLOR.md`](docs/COLOR.md), [`docs/REWRITE-RULES.md`](docs/REWRITE-RULES.md).

## Build and try it

Needs Node, pnpm and Chrome 140 or later.

```
pnpm install
pnpm build
```

Then open `chrome://extensions`, switch on developer mode, choose "Load unpacked" and take the
folder `.output/chrome-mv3`. Switch other dark mode extensions off first: two of them would change
the same colours twice.

`pnpm check` runs the type check, the linter, the unit tests, a build and the size check, which
fails today. `pnpm e2e` loads the extension into a headless browser and scores 50 test pages. More
in [`docs/TESTING.md`](docs/TESTING.md).

## Where it comes from

`research/` holds the spike that the plan is built on: a reference engine, 118 mechanism checks,
2 fuzz tests of its output safety, colour test vectors, performance measurements and comparison
pictures.

![Original, Dark Reader, Chrome's built-in flag, reference engine](research/evidence/wikipedia-4way.jpg)

How to run it: [`research/README.md`](research/README.md).

## Repository

| Path               | What                                                                       |
| ------------------ | -------------------------------------------------------------------------- |
| `src/`             | colour core, rewriter, engine, hook script, worker, popup and options page |
| `entrypoints/`     | what the browser loads                                                     |
| `tests/`           | unit, browser and extension tests, the test pages                          |
| `harness/`         | loads the test pages and scores them                                       |
| `docs/`            | the build plan                                                             |
| `docs/milestones/` | the steps, M0 to M9                                                        |
| `research/`        | spike code, measurements, evidence                                         |
| `CLAUDE.md`        | working rules for coding agents                                            |

## Licence

MIT

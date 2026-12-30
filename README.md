# okdark

A dark mode extension for Chrome. It turns light websites dark by adding style sheets of its own, and
it changes nothing in the page: no element, no attribute, none of the site's own style sheets.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/popup.png">
  <img src="docs/popup.webp" width="900" alt="A weather page in Chrome with the okdark popup open. The popup has 2 large words, dark and light. A click on dark turns the page dark, and a pink pen writes ok beside the word. A click on black makes it darker still.">
</picture>

The popup is two words. You click one, and the pen writes "ok" beside it. Below them you set how dark
it gets, and whether okdark runs at all.

## What happens to a page

![An order form, a page with dark parts and a weather page, each as it is and with okdark](docs/before-after.jpg)

Three pages of the test set, on the left as they are, on the right with okdark.

- Every colour is changed for what it is used for. A white ground gets dark, black text gets light,
  and a blue button stays blue.
- What is dark already keeps its colours: a site with a dark theme, and also a dark header on a light
  page with its white buttons.
- Logos, icons and charts in image files get new colours when they would be hard to see. Photos keep
  theirs, and get darker only where text lies on them.
- What was worked out for a site is kept on your computer, so the next visit is quicker.
- There is no list of fixes for single sites. When a page comes out wrong, a general rule is missing.

## Install

okdark is not in the Chrome Web Store yet, so you build it yourself. You need
[Node](https://nodejs.org) 22.18, [pnpm](https://pnpm.io) and Chrome 140, or later versions.

```sh
git clone https://github.com/Dotims/okdark.git
cd okdark
pnpm install
pnpm build
```

1. Open `chrome://extensions` and switch on "Developer mode".
2. Press "Load unpacked" and take the folder `.output/chrome-mv3`. File dialogs hide names that begin
   with a dot: Ctrl+H shows them on Linux, Cmd+Shift+. on a Mac.
3. Switch other dark mode extensions off. While Dark Reader is on, okdark leaves the pages to it.

Tabs that are open get dark at once.

## Next to Dark Reader and Chrome's own dark mode

| On 56 test pages                                  | okdark  | Dark Reader         | Chrome       |
| ------------------------------------------------- | ------- | ------------------- | ------------ |
| more than 5% of the page is still light           | 0 pages | 10 pages            | 7 pages      |
| text falls below a contrast of 3:1, and was above | 0 pages | 18 pages, 204 texts | not measured |
| a light frame while the page loads (55 pages)     | 2 pages | 40 pages            | not compared |
| more than one light frame                         | 2 pages | 10 pages            | not compared |
| the markup of the page is changed                 | 0 pages | 54 pages            | 0 pages      |

The pages are our own. They were written to find faults in okdark, so the set leans towards it, and
the table says nothing about the web as a whole. Dark Reader has been worked on since 2014. It also
runs in Firefox and Safari, has sepia and separate colours for single sites, and comes with fixes for
known sites. okdark has none of that.

<details>
<summary>How it was measured, and where the numbers are weak</summary>

Measured on 29 December 2026 in Chromium 161 without a window, one visit to each page, everything at
its default settings. okdark is the code of `7dca00c`, Dark Reader is version 4.9.138, and "Chrome" is
the forced dark mode of the browser itself, a flag. How to repeat it:
[`docs/TESTING.md`](docs/TESTING.md), section 6.

- The test set has 57 pages. The one that shows the print view is left out: it has to stay white in
  all 3.
- 151 of the 204 texts are on one page, F45, where components share their style sheets in shadow
  roots.
- Chrome's dark mode does not change the colours that a page can be asked for, so our measure of text
  cannot see what it does. Its light frames were recorded on 9 pages only.
- The 2 pages on which okdark shows light frames, F60 and F62, have pictures that it has to look at
  first.
- Light frames are counted for okdark from the start of its script on, and for Dark Reader from the
  first frame on. On all 40 pages of Dark Reader it is the page itself that is light, not the empty
  page of the browser.
- Dark Reader does not load style sheets from local addresses, and it is right not to. Our test pages
  are local, so the 9 pages that need a second server were measured with a copy of it without that
  check. With the check 4 of them come out much worse, for a reason that no real site has.

</details>

## What it cannot do yet

- Films and everything that a page draws on a canvas keep their colours: maps, games, some editors.
- A page with very large style sheets takes longer on the first visit.
- The script that runs in each page has 129 KB, 52 KB of them compressed. The plan was 30 KB.
- The white plate under a photo, animated and very large pictures, and colours that an element sets in
  its own `style` with `!important` stay as they are.

All known limits are in [`docs/REWRITE-RULES.md`](docs/REWRITE-RULES.md) (L1 to L52), and what is
open, with every number, in [`docs/STATUS.md`](docs/STATUS.md).

When a page looks wrong, an issue with its address and with what "copy report" in the popup gives you
helps most. The report has versions, numbers and the name of the site in it, and nothing of what the
page says.

## How it works

For each style sheet of the page okdark builds a second one, with the same selectors and only the
colours in it. They are computed in OKLCH, with one formula for backgrounds, one for text and one for
lines. A dark cover hides the page until the new sheets are in place. From then on okdark follows what
the page does: new elements, sheets that a script edits, another theme. A page at rest has no timer
and no loop of ours, and a site that is switched off gets none of the code.

[`docs/README.md`](docs/README.md) goes through it step by step and says what each file is for.

## Privacy and security

okdark has no server, no account and no statistics. It reads the style sheets and the pictures of the
pages that you open, and loads some of them once more: those of other hosts without cookies and
without saying for which page. Your settings and the colours that it has worked out stay on your
computer, and nothing of a page in a private window is stored. The whole text is in
[`docs/STORE.md`](docs/STORE.md), section 6.

Two parts deserve a second reader: how text of a page gets into our style sheets and cannot become a
rule there ([`docs/REWRITE-RULES.md`](docs/REWRITE-RULES.md), section 17), and what the service worker
trusts and fetches ([`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), section 8).

## Work on it

| Command      | What it does                                                                                                 |
| ------------ | ------------------------------------------------------------------------------------------------------------ |
| `pnpm test`  | the unit tests, about 10 seconds                                                                             |
| `pnpm check` | types, linter, formatting, unit tests, build and size. The size fails today, see above                       |
| `pnpm e2e`   | loads the extension into a browser without a window and scores 57 test pages. About 10 minutes               |
| `pnpm live`  | builds it into `~/.local/share/okdark`. A Chrome that has loaded this folder takes the new version by itself |

Before the first test in a browser: `pnpm exec playwright install chromium`. The other commands, some
recipes and the list of all documents are in [`docs/README.md`](docs/README.md).

## Licence

[MIT](LICENSE). The font of the popup is [Archivo](https://github.com/Omnibus-Type/Archivo), under the
[SIL Open Font License](public/font/OFL.txt).

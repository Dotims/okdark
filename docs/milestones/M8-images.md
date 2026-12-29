# M8. Images

**Goal.** Fix the three image problems seen in the spike, as far as they can be fixed without
writing to the DOM.

Seen in the spike:

1. Dark text on a light photo becomes light text on a light photo (Rossmann hero).
2. A dark logo with a transparent background disappears on the dark page (Wikipedia wordmark).
3. Images with a white background stay white (charts, product shots).

**Read first.** `docs/REWRITE-RULES.md` section 18, `docs/RUNTIME.md` section 15,
`docs/DECISIONS.md` D21, D43 to D50 and D53, `docs/ARCHITECTURE.md` section 8.

**Branches.** `feature/m8-images`, then `fix/m8-requests` and `fix/text-on-pictures`.

**State.** Built on 28.12.2026, commit `bd56090`. Changed on 29.12.2026: after a security review,
commits `22503e8`, `e22b84d` and `7a4170f` (task 9), with its edges in `3bcfcc7`, for photos beside
a text, `c886851` (task 5), and for the presets, which pictures follow since `1624413` (limit L26).
The tasks below are written as they were done. Where the first text of this milestone was wrong, the
line begins with "Plan correction", and the evidence is in `docs/STATUS.md`, "Plan corrections".

## Tasks

1. **Measure prevalence.** Done on 28 public pages, because the owner's list is not there yet: how
   many have dark ink on a clear ground, drawings and photos on a light plate, and text on a light
   picture. The table and the decision are in STATUS.md, section "Images". They were written before
   anything was built.
2. **Look at a picture.** Done: `src/core/images/look.ts` says what a picture is,
   `src/background/images.ts` loads and decodes it in the service worker (`createImageBitmap`,
   `OffscreenCanvas`) with the checks of `css.fetch`, which moved to `src/background/fetch-file.ts`.
   Answers are kept for the browser session, by origin, use and address.
   - Plan correction: three mean values (clear, lightness, share of light) do not tell a drawing
     from a photo. The pixels are looked at one beside the other, there are 5 answers (ink, plate,
     surface, light, picture), and the new colours are made in the same step (DECISIONS.md D45).
   - Plan correction: the worker cannot read a file of the page's own host with the rights of the
     user. It answers `ask`, and the engine reads the file out of the HTTP cache.
   - Plan correction: `createImageBitmap` decodes no SVG in a worker. The engine draws it
     (PITFALLS.md P82).
3. **Dark ink on a clear ground, and drawings on a light plate** (problems 2 and 3). Done:
   `src/core/images/recolour.ts` and `regions.ts` for pixels, `svg.ts` for SVG files. The new
   picture is the value of a custom property. An `<img>` shows it through `content` in a rule for
   its `src` and `srcset`, a background through its `url()` in the mirror (R68). A photo stays as it
   is, and so does every picture that is not surely a drawing.
   - Plan correction: `filter: invert(1) hue-rotate(180deg)` turns the coloured parts as well. A
     recoloured copy is shown in its place (DECISIONS.md D43 and D44).
   - Plan correction: the copy is not always a `data:` URL. A page with an `img-src` of its own can
     block it, and `blob:` too. So the kinds of address are tried first, and where none is allowed
     there is no copy (RUNTIME.md section 15).
4. **Light pictures under text** (problem 1). Done for CSS backgrounds: a texture without a drawing
   in it takes the colours of a surface (R66), a light photo is mixed with black, as much as its
   text needs (R67). An icon or a sprite gets no dark box: its ground is clear, so it is never taken
   for a photo.
   - Plan correction: a gradient layer in front of the photo moves the positions and sizes that
     other rules give to the layers. `-webkit-cross-fade()` keeps it one layer (DECISIONS.md D46).
5. **Photos beside a text.** Done on 29.12.2026, `src/engine/written.ts`. First it was left out,
   because none of the 28 pages had text on an `<img>`. Then one was found: the front page of
   apple.com. A large picture with dark text of the page on it is darkened now, as an `<img>` and as
   the background of an element without text (R67, DECISIONS.md D53). What the look does not find is
   limit L16. Photos of products on a white plate stay as they are (limit L17).
6. **Setting `processImages`** ("Images" on the options page) switches all of this off, on an open
   page too.
7. **Fixtures** F60, F61 (two pages) and F62, together 64 probes. Text on a picture is measured from
   painted pixels now (TESTING.md section 5). Until then such text was only counted.
8. **Rules for style sheets that the pictures asked for.** Not in the first plan. Real pages turn,
   mix and hide pictures with CSS, and our colours made that wrong:
   - blend modes that hide a white plate (R56), shadows in filters (R57), filters that turn dark and
     light around (R58);
   - `all: initial` in widgets (R59), the colour of a shorthand with several variables (R21, R24),
     very long `style` attributes (R41), masks that are stretched to a box (R46), masks inside
     drawings (R43), grounds inside icons (R45).
9. **What is asked for, and what the page may learn.** Not in the first plan. The worker loads past
   the policy of the page and past every blocker, and it did so for files that they had stopped. And
   the copy of a picture that the page may not read stood where the page can read it. Now the engine
   asks only for what the browser loads for the page itself (DECISIONS.md D49), the page gets no
   copy of such a file (D50, R69), and the size of a picture is read before it is decoded (limit
   L19). A readable sheet of another host opens that host too, a full list of reports counts as
   "stopped", and what the browser has not laid out yet is not asked for (`3bcfcc7`). Evidence:
   `tests/e2e/requests.spec.ts`, `tests/unit/images/size.test.ts`,
   `tests/unit/engine/origins.test.ts`.

## Acceptance

| Check                                                                                                                                                    | Result on 29.12.2026                                                                                                                                                                                                             |
| -------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The prevalence table and the decision exist                                                                                                              | yes, STATUS.md, section "Images"                                                                                                                                                                                                 |
| Each problem that was built has a fixture that passes: `below3` 0 on F60, the logo of F61 visible in painted pixels, `lightShare` of F62 under its limit | yes. F60 90.47% light before, 0% after, `below3` 0. F61/page 88.06% and 0.08%, F61/strict 99.82% and 0.10%, F62 99.02% and 0.11%. All 64 probes pass                                                                             |
| No earlier fixture regresses                                                                                                                             | yes: 49 of 50 pages pass, and F47 is over its time limit with the build from before these changes too (STATUS.md, "Test runs")                                                                                                   |
| At most one request for each address and session, none when `processImages` is off                                                                       | yes: "a file of the page is not loaded again, one of another host once" and "with the switch off nothing is asked for and nothing is changed" in `tests/e2e/images.spec.ts`. The browser's own request for the page comes on top |
| What could not be proven is left out and listed as a limit                                                                                               | yes: limits L16, L17 and L19 to L35 in REWRITE-RULES.md                                                                                                                                                                          |

Open: the engine is further over its size budget than before (STATUS.md, open question 1), and on
real pages with more than 5000 rules it works for 0.4 to 1.8 s on a busy machine. Since `1e54c57`
that is so on the first visit only (M6, task 4).

## Report to the owner

The prevalence table, before and after pictures, what stays unsolved.

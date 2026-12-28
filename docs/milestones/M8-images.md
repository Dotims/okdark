# M8. Images

**Goal.** Fix the three image problems seen in the spike, as far as they can be fixed without
writing to the DOM. This milestone starts with measurement, because none of it is verified yet.

Seen in the spike:

1. Dark text on a light photo becomes light text on a light photo (Rossmann hero).
2. A dark logo with a transparent background disappears on the dark page (Wikipedia wordmark).
3. Images with a white background stay white (charts, product shots).

**Read first.** `docs/DECISIONS.md` D21, `docs/ARCHITECTURE.md` section 8.

**Branch.** `feature/m8-images`.

## Tasks

1. **Measure prevalence.** On the owner's real pages count, per page: images over 100 px that are
   mostly light, transparent images that are mostly dark, text elements whose nearest background
   is an image. Decide from the numbers which of the three problems are worth solving. Write the
   table and the decision into `docs/STATUS.md` **before** building anything.
2. **Image analysis service** (only if task 1 says so): the service worker fetches the image
   (same rules as `css.fetch`, `content-type` must be an image), decodes it with
   `createImageBitmap` on an `OffscreenCanvas` at reduced size, and returns: share of transparent
   pixels, mean lightness of opaque pixels, share of light pixels. Results are cached by URL.
3. **Dark transparent logos**: for `img` elements whose analysis says "mostly transparent, opaque
   pixels dark", add a rule to the attributes sheet keyed by the `src` attribute value that applies
   `filter: invert(1) hue-rotate(180deg)`. No DOM write is needed.
4. **Light CSS background photos under text**: for rules whose `background-image` is a `url()` to
   an opaque, large, light image, the mirror puts a translucent dark gradient layer in front of the
   image. Never for small or transparent images (sprites and icons would get a dark box).
5. **`<img>` photos under text**: research only. Report what can be done without DOM writes and
   what it would cost.
6. Setting `processImages` switches all of this off.
7. Fixtures F60, F61, F62.

## Acceptance

- The prevalence table and the decision exist.
- For each problem that was built: its fixture passes (`below3` at 0 on F60, logo visible on F61
  by a probe on rendered pixels, `lightShare` threshold on F62), and no earlier fixture regresses.
- Image requests: at most one fetch per distinct URL per session, none when `processImages` is off.
- Anything that could not be proven is left out and listed as a limit, not shipped half working.

## Report to the owner

The prevalence table, before and after pictures, what stays unsolved.

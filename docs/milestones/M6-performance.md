# M6. Performance

**Goal.** Meet every budget of PLAN.md section 9, and make repeat visits skip the CSSOM walk.

**Read first.** `docs/PLAN.md` section 9, `docs/RUNTIME.md` sections 6 and 12,
`docs/ARCHITECTURE.md` sections 6 and 8, `docs/DECISIONS.md` D6, D11, D18,
`research/README.md` (the measurements), `research/spike/profile-walk.mjs`, `bench-*.mjs`.

**Branches.** `feature/m6-bench`, `feature/m6-walk-speed`, `feature/m6-cache`.

## Tasks

1. **Bench suite** (TESTING.md section 8): walk, cached, recalc, mirror size, idle, sizes. Median
   of 5. Fixtures F54 (20 000 rules) and F55 (animated inline colour). Record the numbers **before**
   any optimisation in `docs/STATUS.md`.
2. **Walk speed.** Profile first (`profile-walk.mjs` shows where the reference spent its time:
   reading `selectorText`, `style.cssText` and each longhand costs more than our own logic). Then,
   one at a time, measuring each:
   - memo for value rewrites keyed by role, mode and value text;
   - skip blocks without any tracked property using one cheap test per rule;
   - avoid reading a value twice, avoid string concatenation in loops.

   Stop when the budget of 15 ms per 1000 style rules is met.

   Two notes for the line rules of REWRITE-RULES.md sections 15 and 16, which made the reference
   walk 7 to 22% slower. Both are **designed, not run**, and each is kept only if the differential
   test of M2 stays equal:

   - the surface index reads `selectorText` and `background-color` of every style rule in a pass
     of its own. Build it from the blocks that already passed the prefilter (their text mentions
     `background`), and read the block facts (`color`, `width`, `height`, `transform`, `rotate`,
     `mask-image`) only in a block that has a line colour or a background colour;
   - a companion whose only change is a recoloured `data:` URL has the same text for all three
     roles. Emit it once, as `--x--dmbg`: only `background-image` reads it (R14).

3. **Time slicing** tuned on F54: no frame longer than 50 ms caused by the engine.
4. **Cache** (RUNTIME.md section 12, ARCHITECTURE.md section 6): IndexedDB store in the service
   worker, `cache.get` and `cache.put` keyed by `sender.origin`, fingerprints, template render
   from cache, blocked sheets from cache without curtain, revalidation in idle slices, eviction,
   invalidation by build. The record holds no verdict: stored verdicts are a key of
   `chrome.storage.local` (RUNTIME.md section 10).
   Security tests: a `cache.put` whose payload names another origin is stored under the sender's
   origin only; a record from another build is ignored.
5. **Parameter change** re-renders templates without a walk (assert with the probe counter).
6. **Idle check**: on a loaded fixture, 5 seconds without input: 0 engine callbacks.
7. **Real pages.** Run `pnpm sites` (it exists since M3) on the owner's list before and after,
   record walk time and cached time per page.

## Acceptance

- `pnpm bench` passes all budgets:
  first walk at most 15 ms per 1000 style rules; cached at most 3 ms per 1000 source rules; recalc
  at most 1.5 times; mirror text at most 50% of the source; engine 30 KB; hook 2 KB; idle 0.
- F49 (cross-origin CSS) on a second visit: no curtain frame at all.
- F54 first visit: curtain shown, no engine frame above 50 ms. Second visit: under 60 ms of engine
  time in total.
- All earlier fixtures still pass.

## Report to the owner

Before and after table for the bench and for his real pages.

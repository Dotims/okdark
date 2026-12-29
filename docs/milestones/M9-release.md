# M9. Release

**Goal.** A package that can be given to other people, and a repository that explains itself.

**Read first.** `docs/PLAN.md`, the current `docs/STATUS.md`.

**Branch.** `feature/m9-release`.

## Tasks

1. **Name.** Ask the owner to confirm "okdark" or choose another name. Rename everywhere if needed.
2. **Icon.** Propose three icon directions as pictures and let the owner choose. Export the sizes
   Chrome needs (16, 32, 48, 128).
3. **Full run.** `pnpm check`, `pnpm e2e`, `pnpm bench` on a clean clone. All thresholds and
   budgets pass, no waiver without a reason. The output safety tests are part of it and have no
   waiver at all: checks T46 to T56, the hostile fuzz and the gate fuzz (M2 task 18), fixture
   F59. Then run `pnpm test:gate`, which is not part of `pnpm check`: the gate fuzz with 3 seeds
   and the mutants. 0 texts broke a sheet, every mutant caught.
4. **README.** What it is, how it differs (the table of PLAN.md section 5 with current numbers from
   the harness), install from source, how it works in one screen, limits (REWRITE-RULES.md section
   14 in plain words), privacy statement, licence. Comparison pictures from the harness. The privacy
   statement says what ARCHITECTURE.md section 8 says: no data is collected. The only requests are
   for style sheets a page already uses: cross-origin ones by the service worker without
   credentials, and a same-origin sheet once more from inside the page when it has lost shorthands.
   From M8 also the page's own images. The wording waits for the owner: STATUS.md, open question 9,
   lists what it leaves out. A security section names the two things a reviewer should read:
   REWRITE-RULES.md section 17 (how page text gets into our sheets, and how it cannot become rules
   of ours) and ARCHITECTURE.md section 8 (what the service worker trusts and what it fetches).
   Before the release, read both against the code once more.
5. **Store material** (texts only, the owner submits): short and long description, the reason for
   each permission, privacy answers.
6. **Version** 1.0.0, `pnpm zip`, tag.
7. **Going public** is the owner's decision. The repository holds owner context today:
   `CLAUDE.md` (the machine rules, the laptop note, "talk to the owner in Polish"), `docs/PLAN.md`
   section 2 (his pain points), the Dark Reader profile path in M0, mentions in
   `docs/DECISIONS.md` and `docs/PITFALLS.md`, and the university site in `research/README.md` and
   `research/evidence/usosweb-4way.jpg`. All of it is in the history from the first commit. So
   going public means publishing from a fresh history (a squashed copy in a new repository),
   unless the owner decides otherwise. Before that, check the tree once more for anything private
   (paths, the owner's site list, real site snapshots).

## Acceptance

- The zip installs in a fresh Chromium profile and passes the smoke e2e.
- README claims are backed by a harness run named in `docs/STATUS.md`.
- The owner approved name, icon and README.

## Not the agent's job

Publishing to the Chrome Web Store, making the repository public, announcing it.

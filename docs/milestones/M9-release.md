# M9. Release

**Goal.** A package that can be given to other people, and a repository that explains itself.

**Read first.** `docs/PLAN.md`, the current `docs/STATUS.md`.

**Branch.** `feature/m9-release`. The first pieces are in `main` already.

## State

On 30.12.2026, in the code of `98f180f`. What is left to do: STATUS.md, "What is open".

| Task                    | State                                                                                                                                                                                           | Code and tests                                                   |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| 1 name                  | waits for the owner (STATUS.md, open question 3)                                                                                                                                                |                                                                  |
| 2 icon                  | built anew with the look of D77: the "ok" of the pen (`98f180f`). The one of 128 px has the clear space that the store asks for                                                                 | `public/icon`, `harness/icons.mjs`                               |
| 3 full run              | `bb324bf`, 29.12.2026, on the laptop: red in F47, in one page test that is repaired since, and in 14 rows of the bench. A clean clone was left out for this version (STATUS.md, "What is open") |                                                                  |
| 4 README                | written, and made anew for the public repository. Its pictures show the product                                                                                                                 | `README.md`, `harness/film.mjs`, `harness/readme.mjs`            |
| 5 store material        | the texts are written, with the way through the dashboard and what each sentence rests on. The pictures are not made in the new look yet, and STORE.md, section 8, waits for the owner          | [`docs/STORE.md`](../STORE.md)                                   |
| 6 version, package, tag | the check of the package is built (`9946f1a`). The version is 1.0.0 (`f3b680a`), merged into `main` and tagged `v1.0.0` on 30.12.2026                                                           | `pnpm release`: `harness/release.mjs`, `tests/e2e/smoke.spec.ts` |
| 7 going public          | done on 30.12.2026, on the owner's word: this repository, with its history. See task 7                                                                                                          |                                                                  |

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
   14 in plain words), privacy statement, licence. At the top is a film of the popup at work,
   `docs/popup.webp`, with a still for who asked for less motion, and below it
   `docs/before-after.jpg`, 3 fixtures as they are and with okdark. To make them again when the popup
   or colours have changed:
   `OKDARK_PROBE=1 pnpm exec wxt build`, then `node harness/film.mjs` and `node harness/readme.mjs`.
   The privacy statement says what ARCHITECTURE.md section 8 says: no data is collected. The only
   requests are for style sheets a page already uses: cross-origin ones by the service worker
   without credentials, and a same-origin sheet once more from inside the page when it has lost
   shorthands. From M8 also the page's own images. The wording waits for the owner: STATUS.md, open
   question 8, lists what it leaves out. The whole text is STORE.md, section 6. A security section
   names the two things a reviewer should read: REWRITE-RULES.md section 17 (how page text gets into
   our sheets, and how it cannot become rules of ours) and ARCHITECTURE.md section 8 (what the
   service worker trusts and what it fetches). Before the release, read both against the code once
   more.
5. **Store material** (texts only, the owner submits): short and long description, the reason for
   each permission, privacy answers, the privacy policy. All of it is in STORE.md.
6. **Version** 1.0.0, `pnpm release` (makes the zip and tries it, TESTING.md section 2), tag.
7. **Going public** was the owner's decision, made on 30.12.2026: this repository, with its whole
   history. This plan had proposed a squashed copy in a new one. With the history the commits that
   these docs name can be looked up.
   - Checked before that, in the changes and the messages of all commits: passwords, keys, tokens,
     paths of a home folder, names of people. There are none, apart from the author of the commits.
   - Checked too: the pictures. They show public pages without a login, and pages that were made for
     the tests.
   - `CLAUDE.md` with its machine rules stays, and so do the words "the owner" in these docs.

## Acceptance

- The zip installs in a fresh Chromium profile and passes the smoke e2e: `pnpm release`.
- README claims are backed by a harness run named in `docs/STATUS.md`.
- The owner approved name, icon and README.

## Not the agent's job

Publishing to the Chrome Web Store, and announcing it.

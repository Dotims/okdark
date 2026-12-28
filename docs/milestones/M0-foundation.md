# M0. Foundation

**Goal.** A repository where a change can be built, checked and scored with one command each. No
engine code yet. The harness must already be able to tell a good page from a bad one.

**Read first.** `docs/PLAN.md`, `docs/TESTING.md`, `docs/PITFALLS.md` (P22 to P28, P34 and P37),
`docs/ARCHITECTURE.md` sections 3 and 4.

**Branch.** `feature/m0-foundation` (split into several if it grows: tooling, harness, fixtures).

## Tasks

1. **Read the current docs** of WXT, Vitest and Playwright before installing anything: entrypoint
   conventions, how to switch off the automatic browser start of `wxt dev`, the Vitest plugin, how
   to load an extension in Playwright. Write the versions you install into `docs/STATUS.md`.
2. **Scaffold.** Generate a WXT React project in a temporary directory and move its files into this
   repository (the repository is not empty, so do not run the generator here). Use pnpm. Set
   `packageManager` in `package.json`. After install make sure the `postinstall` step ran and
   `esbuild` works (pitfall P24).
3. **Tooling.** TypeScript strict. ESLint flat config with `typescript-eslint`. Prettier uses the
   committed `.prettierrc.json`. Add the scripts named in TESTING.md section 2: `dev`, `build`,
   `zip`, `typecheck`, `lint`, `format`, `format:check`, `test`, `test:browser`, `e2e`, `bench`,
   `size`, `tune`, `sites`, `check`. Scripts whose code does not exist yet print "not yet" and exit 0.
   An ESLint rule forbids `window`, `document` and `chrome` inside `src/core/**`.
4. **Empty extension.** Manifest as in ARCHITECTURE.md section 4, without content scripts. A service
   worker that does nothing. A popup that shows the name and the version. `pnpm build` produces
   `.output/chrome-mv3`.
5. **Smoke e2e.** Playwright launches headless Chromium with the built extension
   (`channel: 'chromium'`, TESTING.md section 2: the default headless shell loads no extension,
   pitfall P34), waits for the service worker, opens the popup page by its `chrome-extension://`
   URL and reads the version.
6. **Fixture server** as in TESTING.md section 3, with a unit test for delay and headers.
7. **First fixtures** (pages and `expect.json`): F01 plain-document, F02 forms-native, F10 palettes
   (copy `research/spike/palettes.html`), F11 native-dark, F51 streaming.
8. **Harness.** Runner for the variants `none`, `flag` and optional `darkreader`; the metrics
   `lightShare`, `below3`, `below45`, `worse`, `probes`, `identity`, `domDiff`, `consoleErrors`,
   `flashFrames`; threshold evaluation that honours `milestone`, `later` and a `null` threshold
   (TESTING.md section 4); `report.html`, `summary.json`, side by side JPEG per fixture. Port the
   audit from `research/spike/palette-tune.mjs`: one sample per element (pitfall P37).
9. **Prove the metrics can fail.**
   - `flashFrames`: a throwaway test extension (kept under `tests/e2e/controls/`) that darkens the
     page 300 ms after load must score above 0 on F51.
   - contrast audit on F10 without any extension must give the numbers of COLOR.md section 8:
     69 samples, 15 below 4.5, 5 below 3.
   - `lightShare` of F01 without extension is high, with the `flag` variant low.
10. **Baseline table.** Run the harness on the 5 fixtures for `none`, `flag`, and `darkreader` if
    the owner provides an unpacked copy (ask him for the path; in a Chrome profile it sits under
    `Extensions/eimadpbcbfnmbkopoojfekhnkhdbieeh/<version>/`; copy it to a temporary directory,
    never into the repository). Put the table into `docs/STATUS.md`.
11. **CI (small).** One GitHub Actions workflow that runs `pnpm check` on push. No e2e in CI yet.
    The owner gets no e-mail from Actions, so look at the run yourself after the first push.

## Acceptance

- `pnpm check` passes from a clean clone (`pnpm install` then `pnpm check`).
- `pnpm e2e` produces a report for the 5 fixtures with at least the `none` and `flag` columns and
  exits 0 (all fixtures are tagged M3 or later, so nothing is enforced yet).
- The three control experiments of task 9 are recorded in `docs/STATUS.md` with their numbers.
- No browser window appeared at any point. No process is left listening afterwards.

## Out of scope

Any colour or engine code. Popup design. More fixtures than listed.

## Report to the owner

Versions installed, the baseline table, the path of the report, and one side by side picture of F10.

# okdark: instructions for coding agents

okdark is a Chrome extension (Manifest V3) that turns light websites dark by mirroring the page's
style sheets with transformed colours. It never writes to the page DOM.

The plan is complete and lives in `docs/`, and most of it is built. Your job is what `docs/STATUS.md`
names as open, milestone by milestone. Do not redesign the plan. If something in it is wrong, follow
"When the plan is wrong" below.

## Start of every session

1. Read `docs/STATUS.md`: it says where the work stands.
2. Read the file of the current milestone in `docs/milestones/`.
3. Read the docs that file lists under "Read first". Not the whole tree.
4. `git status` and `git log --oneline -10`: find unfinished work before starting new work.

## Map

| Path                    | What                                                                          |
| ----------------------- | ----------------------------------------------------------------------------- |
| `docs/README.md`        | the first page for people: a page step by step, every file of `src/`, recipes |
| `docs/PLAN.md`          | goals, principles, milestones, budgets, glossary                              |
| `docs/STATUS.md`        | current state, numbers, open questions, plan corrections                      |
| `docs/ARCHITECTURE.md`  | parts, manifest, settings, messages, trust model                              |
| `docs/COLOR.md`         | colour maths, parameters, invariants, vectors                                 |
| `docs/REWRITE-RULES.md` | rule by rule: how CSS is mirrored (ids R1 to R79, limits L1 to L52)           |
| `docs/RUNTIME.md`       | what the engine does in a page, in time order                                 |
| `docs/TESTING.md`       | test layers, fixtures, metrics, thresholds, machine rules                     |
| `docs/PITFALLS.md`      | traps already hit, with the fix (ids P1 to P169)                              |
| `docs/DECISIONS.md`     | why things are the way they are, with measurements (ids D1 to D77)            |
| `docs/STORE.md`         | texts for the Chrome Web Store: listing, permissions, privacy policy          |
| `docs/milestones/`      | M0 to M9: tasks and acceptance checks                                         |
| `research/`             | the spike: reference engine, experiments, evidence. Read-only history         |

## Product rules that are never traded away

1. The engine adds no node and no attribute to the page, and does not edit the page's style sheets.
2. No per-site rules or fix lists. A wrong site is a missing or wrong general rule.
3. Colours that are already dark backgrounds or light text stay bit-identical.
4. No timers and no frame loops on an idle page.
5. `src/core` has no DOM and no `chrome` calls. The engine and core have no runtime dependencies.
6. No telemetry. The only network requests are for style sheets a page already uses: cross-origin
   ones by the service worker without credentials, and a same-origin sheet once more from inside
   the page when it has lost shorthands. From M8 also the page's own images.
7. The engine never uses `innerHTML`, `eval` or inline script (pages with Trusted Types must work).
8. Page text reaches our sheets only through the serialisers and the output gate of
   `docs/REWRITE-RULES.md` section 17. Never build a selector or a value by pasting page text into
   CSS. Never write your own reading of CSS tokens to decide what is safe: the parser is asked.

Also never: mirror a shorthand property, skip a tracked declaration because its value did not
change, use CSS `@function`, register companion properties with `@property`. The reasons are in
`docs/PITFALLS.md` and `docs/DECISIONS.md`.

## Working rules

- **Git.** Work on `feature/*` or `fix/*` branches, never on `main`. Few, coarse commits. Commit
  messages and PR text are plain bullet points about what the change does. No AI attribution of
  any kind: no `Co-Authored-By`, no "generated with" lines, no `--author`. The commit author is
  the repository owner.
- **Push, merge, PR.** Commit and push working branches as the work goes on (the owner asked for that
  on 29.12.2026). Do not merge into `main` and do not open a pull request until the owner says so.
- **Verify before saying "done".** `pnpm check` (typecheck, lint, format check, unit tests, build,
  size). If the change can affect a page: `pnpm e2e`. If it touches the output gate or its judge:
  `pnpm test:gate`. Read the diff against the task and remove anything outside it. Search for
  references to anything you renamed.
- **Prove a bug before fixing it.** Reproduce it in a test or a fixture first. A plausible guess is
  not proof.
- **Never make a check pass by weakening it.** No raised thresholds, no skipped tests, no waiver
  without a written reason.
- **Read current tool docs** before scaffolding or using an API you have not used in this
  repository (WXT, Vitest, Playwright, Chrome extension APIs). Versions move fast.
- **Code comments**: one line at most, only where the code is not obvious. No commented-out code.
- **Language**: everything in the repository is English. Talk to the owner in Polish.
- **No em dashes** anywhere: docs, comments, commit messages, UI text.
- **Docs are part of the change.** Update `docs/STATUS.md` in the same branch. If you change
  behaviour that a doc describes, fix the doc.

## Machine rules

- Never open a visible browser window. Headless only. Switch off the automatic browser start of
  `wxt dev`. Ask the owner before anything that would show a window.
- Do not use `--remote-debugging-port`. Port 9222 belongs to another tool on this machine.
- Launch browsers with `--mute-audio`.
- One heavy command at a time. Never two browsers in parallel.
- Do not kill processes by name pattern (`pkill -f`). Kill by PID.
- Servers bind to `127.0.0.1` and are stopped by the script that started them. Check afterwards.
- Temporary files go to the OS temp directory with an `okdark-` prefix and are removed.
- On the laptop the CPU is throttled in minutes 50 to 59 of each hour: no benchmarks then.
- Never read the owner's browser profile, cookies or history. If you need his Dark Reader settings
  or a site list, ask him for a file.

## When the plan is wrong

1. Prove it with a command and its output.
2. Write it under "Plan corrections" in `docs/STATUS.md`: what the plan said, what is true, the
   evidence.
3. Fix the affected doc in the same branch.
4. Carry on. Stop and ask the owner only if the correction changes a product rule above, a budget,
   or the scope of a milestone.

## Reporting to the owner

After each finished task group and at the end of a milestone: a short report in Polish, summary
first, at most 5 points. Numbers from a real run, with the command. For anything visual, give the
absolute path of the picture so he can open it. At most one question, and only if you are blocked
on a decision that is his.

## Commands

Two of them are red today: `pnpm check` in its last step, the size, and `pnpm bench` in some of its
rows (`docs/STATUS.md`). The spike scripts are described in `research/README.md`.

| Command                  | Does                                                                          |
| ------------------------ | ----------------------------------------------------------------------------- |
| `pnpm check`             | typecheck, lint, format check, unit tests, build, size check                  |
| `pnpm test`              | unit tests                                                                    |
| `pnpm test:browser`      | tests against a real CSSOM, with the hostile fuzz and a short gate fuzz       |
| `pnpm test:gate`         | gate fuzz (3 seeds) and its mutants: after a change to the output gate        |
| `pnpm e2e`               | builds, loads the extension headless, scores every fixture, writes the report |
| `pnpm bench`             | performance budgets                                                           |
| `pnpm tune <page>`       | compare colour parameter sets                                                 |
| `pnpm sites`             | the owner's real sites without and with the extension, report only            |
| `pnpm build`, `pnpm zip` | the unpacked extension in `.output/chrome-mv3`, the package                   |
| `pnpm live`              | the release build into the folder that the owner's open Chrome has loaded     |

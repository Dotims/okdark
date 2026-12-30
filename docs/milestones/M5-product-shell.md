# M5. Product shell

**Goal.** The extension can replace Dark Reader for the owner: full settings, a real popup, an
options page, his site list imported, hotkeys.

**Read first.** `docs/ARCHITECTURE.md` sections 4, 5 and 7, `docs/RUNTIME.md` sections 4 and 11,
`docs/COLOR.md` section 10.

**Branches.** `feature/m5-settings`, `feature/m5-invert`, `feature/m5-popup`, `feature/m5-options`,
`feature/m5-import`, all merged. The look of today comes from `feature/words`.

## State

On 30.12.2026, popup and options page in the code of `98f180f`, the rest in that of `f3b680a`. What
is left to do: STATUS.md, "What is open".

| Task                   | State                                                                                                                                                 | Code and tests                                                                                                              |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| 1 settings             | built                                                                                                                                                 | `src/core/settings`, `tests/unit/settings`. The gate takes only numbers in their range as parameters since `2f865ad`        |
| 2 registration         | built. A frame of a site that is off, in a page that is on, gets the scripts too (`59dd60b`, DECISIONS.md D63)                                        | `src/background/registration.ts`, `sync.ts`, `inject.ts`. "500 sites register quickly" in `tests/e2e/worker.spec.ts`        |
| 3 invert mode          | built. F02 passes in it, F12 does not: the mode itself turns dark parts light (RUNTIME.md section 11)                                                 | `src/engine/invert.ts`, `tests/e2e/whole.spec.ts`, `node harness/score.mjs --as=invert`                                     |
| 4 popup                | built, and made anew on 30.12.2026: 2 words and a pen (`98f180f`, DECISIONS.md D77), see the note under task 4                                        | `src/ui/popup.ts`, `src/ui/words`, `entrypoints/popup/main.tsx`, `tests/e2e/ui.spec.ts`, `tests/unit/ui`                    |
| 5 options page         | built, and made anew in the same look (`98f180f`, DECISIONS.md D77), see the note under task 5. It also says what is kept, and deletes it (`ae6e14f`) | `src/ui/site-list.ts`, `settings-notice.ts`, `src/ui/words/options`, `entrypoints/options/main.tsx`, `tests/e2e/ui.spec.ts` |
| 6 Dark Reader import   | built, not tried with a real file                                                                                                                     | `src/core/settings/dark-reader.ts`, `tests/unit/settings/dark-reader.test.ts`                                               |
| 7 hotkeys              | built, the keys are open question 5                                                                                                                   | `src/background/commands.ts`                                                                                                |
| 8 badge                | built. It is also shown while Chrome's own dark mode is on (`59dd60b`) or Dark Reader (`a60fa38`), and never where okdark is off                      | `isMarked()` in `src/engine/messages.ts`, `src/background/status.ts`, `tests/e2e/chrome-dark.spec.ts`                       |
| 9 `onlyWhenSystemDark` | built                                                                                                                                                 | `src/core/settings/decide.ts`                                                                                               |

## UI rules (from the owner)

- English interface. Functional: no slogans, no decorative text, no illustrations.
- Motion is part of the design: switches and buttons have pressed and hover states and short
  transitions, panels do not jump. Everything respects `prefers-reduced-motion`.
- Dark interface (it is a dark mode tool), keyboard operable, visible focus.
- Show the owner pictures of the popup and options page for approval before polishing further.

## Tasks

1. **Settings**: full schema of ARCHITECTURE.md section 5, defaults, `migrate(v)` with a unit test
   per version step, site matching with parent domains, presets (`default`, `oled`, `soft`,
   `contrast`). A rule that only says `smart` is removed in list mode `off-list` and kept in
   `on-list` (section 5).
2. **Registration** follows list mode, site list and the global switch. Test with 500 sites in the
   list that registration still succeeds and how long it takes. If Chrome limits the number of
   patterns, fall back to "match everything, decide at the gate" above that number and record it.
3. **Invert mode** (RUNTIME.md section 11): `src/engine/invert.ts` with the one sheet (created with
   the media text `screen, okdark` like every sheet of ours), the `invert` branch of the gate, and
   subframes: every frame runs the same sheet and the parent re-inverts the `<iframe>` element.
   Switching between Smart, Invert and Off works without a reload.
4. **Popup** (about 340 px wide):
   - global switch;
   - this site: Smart, Invert, Off (segmented control), and "already dark, leave it" /
     "darken anyway" when detection exists (M7 wires it, the control may be hidden until then);
   - preset choice and one slider "background darkness" (parameter `A`, 0 to 0.25);
   - status: sheets ok and failed, a warning when Chrome's own force dark flag is on, a warning
     when the page is degraded;
   - link to options.

   Changes apply to the open tab immediately. That includes Off to Smart or Invert on a tab that
   was loaded while the site was off: the worker injects the scripts (RUNTIME.md section 4).

   **Since `98f180f` it has another form**, 340 px wide. The 2 large words "dark" and "light" are in
   place of the segmented control, and a pen writes "ok" beside the one that is so. On a page that is
   dark by itself they are "dark" and "as is", which is "darken anyway" and "leave it". "invert"
   stands with "check" and "copy report" behind "looks wrong?". A band with every dark side by side
   and the names of 3 presets on it is in place of the slider and of the choice of presets. The
   fourth one, "contrast", is chosen on the options page only: that is the one thing that the popup
   of 1.0.0 did and this one does not. The popup has the colour of the page. So it is light where
   okdark leaves a light page as it is, against the third rule above.

   The popup works on the active tab of the last focused window, or on the tab named by
   `?tab=<id>` in its URL. The e2e tests use that: they open the popup as a normal tab
   (ARCHITECTURE.md section 7).

5. **Options page**: site list with search, mode per site, remove; list mode; presets and the
   advanced parameters with a live preview (a built-in sample page); import and export of settings
   as a JSON file; reset.

   **Since `98f180f` it has another form**: the same 2 words at the left, larger, for every site, and
   below them the names of the 3 views, `#sites`, `#look` and `#general`. A site is one line that
   says only how it is, and offers the rest to a hand or to the keys. The parameters are faders that
   catch on the value of the preset, "reset" asks first and can be taken back, and it works in
   windows from 400 to 1600 px. It does the same things as before.

6. **Dark Reader import.** Ask the owner to export his Dark Reader settings to a file and give its
   path. Build the importer against that real file: enabled and disabled site lists, and whether
   it runs by default. Map patterns to hostnames, report entries that cannot be mapped. Keep his
   file out of the repository, commit a synthetic sample for the tests.
7. **Hotkeys** (`commands`): toggle this site, toggle everywhere. Suggest the keys Dark Reader uses
   (`Alt+Shift+A`, `Alt+Shift+D`) so the habit carries over, and tell the owner that Chrome gives a
   key to one extension only.
8. **Badge**: a mark when the active tab is degraded, nothing otherwise.
9. **`onlyWhenSystemDark`** option.

## Acceptance

- Unit tests: migration, site matching, import mapping, registration patterns.
- e2e: each popup control changes the open fixture page without reload, Off to Smart included; a
  site set to Off is not injected after reload; import of the sample file produces the expected
  site rules; export then import gives equal settings.
- Invert mode on F02 and F12: readable, images not inverted twice, fixed elements stay fixed.
- Popup and options pass an automated accessibility check (axe) with 0 serious findings, and work
  by keyboard alone.
- The owner approved the popup and options pictures.

## Dogfood

The owner imports his Dark Reader list, switches Dark Reader off, and uses okdark everywhere.

## Report to the owner

Pictures of popup and options, the import result for his file (how many sites, how many could not
be mapped), the hotkeys.

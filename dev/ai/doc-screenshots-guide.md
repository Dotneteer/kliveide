# Driving Klive For Screenshots And Verification

How to launch Klive under program control, put it into a chosen state, and capture exactly
the region you want. Written for documentation screenshots, but the launch-and-drive half
is the general answer to "check this in the running app" and is cheaper than the CDP
recipe in `ui-theming-intent-and-lessons.md`.

Everything below was verified in a working session, not inferred. Where something was
*not* tested, it says so.

## The harness

`dev/scripts/doc-shots/` — `harness.cjs` (launch, drive, capture), `run.cjs` (runner),
`recipes/` (one file per docs page). Requires a build in `out/`; it does not build for
you, and a stale `out/` silently screenshots old code.

```bash
npx electron-vite build --config build/electron.vite.config.ts   # out/ must be current
node dev/scripts/doc-shots/run.cjs scripting                         # one recipe, or all
```

Output stages to `.local/doc-shots/` (gitignored) for review. `DOC_SHOTS_OUT=docs/public/images`
publishes over the committed assets; git diff is then the review.

## Why Playwright's Electron driver

`_electron.launch({ executablePath: require("electron"), args: ["out/main/index.js"] })`
returns each `BrowserWindow` as a Playwright `Page`. It needs no CDP port, no hand-launched
dev server, and no macOS Screen Recording permission — which matters, because
`screencapture` is permission-blocked in this environment and window-id targeting is
fragile besides.

It complements, and does not replace, `dev/scripts/cdp/`:

| | `dev/scripts/cdp/` (CDP) | `dev/scripts/doc-shots/` (Playwright) |
|---|---|---|
| Target | An app you launched by hand | Launches its own isolated instance |
| State | Whatever your profile holds | Seeded, reproducible |
| Capture | Whole window | Any element, by selector |
| Best for | Poking at a session already open | Repeatable shots, before/after comparison |

`playwright` is a root devDependency. Install it with
`PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1` — only the Electron driver is used, never a bundled
browser. `sharp` is resolved from `docs/node_modules` (docs tooling; not duplicated at the
root), so `npm run doc:install` must have run.

## Determinism: seed the settings file before launch

`KLIVE_SETTINGS_FILE` (absolute path; `src/main/settings-path.ts`) points the process at a
throwaway settings file. **Write that file before launching and the app honours it.** This
pins, all verified by measurement:

- `theme` — seeding `"light"` vs `"dark"` moved mean window brightness from 26/255 to
  246/255.
- `accent` — seeding `phosphorGreen` vs `sinclairBlue` flipped the dominant channel of the
  window from blue to green. A real but small shift; accent touches few pixels.
- `globalSettings.ideViewOptions.sideBarWidth` / `.toolPanelHeight` — CSS strings
  (`"260px"`, `"33%"`). Visibly resized the captured tool area from 160 to 260 logical px.
- `globalSettings.editorOptions` / `.panelOptions` — `fontFamily` and `fontSize`, so a
  developer's font settings cannot change a screenshot's line wrapping.
- `startScreenDisplayed: true` — **required.** Without it the first-start dialog opens a
  modal backdrop that swallows every click, and recipes fail in a way that looks like a
  broken selector.

> **This corrects a claim in `ui-theming-intent-and-lessons.md`** ("Operational
> Knowledge") that `klive.settings` is rewritten at startup and cannot be used to set the
> theme or accent. That holds for editing the *live* `~/Klive/klive.settings` of an
> instance that is running or has run — it writes its own state back. It does not hold for
> a fresh file created before launch and pointed at by `KLIVE_SETTINGS_FILE`, which is what
> the harness does. Use the menu for a running app; seed the file for a scripted one.

Other global settings go in through the launch option `globalSettings`, merged into the seeded
file's `globalSettings`. The one needed so far: `{ emuOptions: { machineFavorites: [{ machineId:
"zx80", modelId: "zx80-16k" }] } }` — the Machine type menu lists only favourites, so a recipe can
select a ZX80 (`machine_zx80_zx80-16k`) only once it is one.

**The machine a session starts on, and its media, go in through `sessionSettings`** - top-level
entries of the seeded file, restored as a saved session is (`src/main/index.ts`): `{ machineId:
"sp128", modelId: "sp128", config: { interface1: true }, media: { microdrive1: { diskFile, writeProtected:
false } } }` (`recipes/microdrives.cjs`). Use it when the application menu cannot be driven: in some
environments a scripted instance's menu stays the bare top-level bar however the window is focused,
so `getMenuItemById` finds nothing (the Beta 128 and Microdrive IDE checks both met it). A media file
named there must exist before launch - write it when the recipe module loads.

Geometry that is not in settings is set through `app.evaluate` on the `BrowserWindow`:
`setContentSize(1280, 820)`, `setPosition`, `focus()`, and `hide()` on the EMU window so it
cannot overlap the IDE. Screenshots come out at the display's DPR — 2x on a retina Mac,
matching the 144 dpi of the hand-captured assets.

The harness launches with `--force-color-profile=srgb`. Without it a capture carries the display's own
profile, and a wide-gamut display shifts saturated colours (the Spectrum's bright red came out as
250,34,0 instead of 255,0,0).

## Drive through the IDE's command prompt, not the mouse

The single most useful discovery. The interactive prompt
(`input[class*="_prompt_"]`) accepts the IDE's full command set, so a recipe is a list of
typed commands rather than a pile of coordinates that rot when the layout moves:

| Command | Does |
|---|---|
| `newp <machineId> <name> [<template>] -p <folder> -o` | Creates a project and opens it. The folder is the **named option `-p`**, not positional. The template is a folder name under `src/public/project-templates/<machineId>/` (`zx-basic`, `sjasmplus`, …; `default` when omitted). `-o` is what opens it. |
| `open <folder>` | Opens an existing folder |
| `outp <paneId>` | Selects an output pane *and* switches the tool area to the OUTPUT tab. Pane ids: `emu`, `build`, `scripting` — **not** the `SCRIPT_OUTPUT_VIEWER` constant, which is a document id. |
| `script-run <path>` | Runs a script |
| `cls` | Clears the command pane, so shots start clean |
| `set [-u|-p] <key> <value>` | User/project settings — **not global ones.** Panel sizes live in `globalSettings` and must be seeded; `set -u ideViewOptions.toolPanelHeight` looks like it succeeds and changes nothing. |

Machine ids are in `src/common/machines/constants.ts` (`sp48`, …). The full command list is
`src/renderer/appIde/commands/`.

## Selectors

CSS-module class names carry a content hash that changes with the stylesheet
(`_toolArea_vexl8_9`), so **always match by prefix**: `[class*="_toolArea_"]`. There are
only ~26 `data-testid`s in the renderer, none on the tool area. Useful anchors found so
far: `_toolArea_`, `_commandPanel_`, `_outputWrapper_`, `_prompt_`, `_sideBarPanel_`,
`_toolsHeader_`, `_backDrop_` (a visible one means a modal is eating your clicks).

Prefer `locator.screenshot()` over a clipped page shot: the crop then follows the layout
instead of being a pixel rectangle that silently goes wrong.

## Driving the emulator itself

Learned scripting the Cambridge Z88 app pass (`dev/scripts/z88-app-pass.cjs`), which drives both backends
of a machine through the same session and compares them:

- **The EMU window is a second `Page`.** `app.windows().find(w => w.url().includes("?emu"))`. Show
  and focus it through `app.evaluate` on its `BrowserWindow` before sending keys; the harness hides it.
- **On macOS a menu item exists only while a Klive window is the focused window of the active app.**
  The app fills the submenus in for the focused window (`app-menu.ts`'s `templateTransform`); when
  neither is focused - Playwright's driving does not keep the app frontmost - the menu is the bare
  top-level bar (8 items) and `getMenuItemById` finds nothing, so a recipe fails *sometimes*. Before a
  menu click, `app.focus({ steal: true })`, then `show()`/`focus()` the window
  (`recipes/disks-tutorial.cjs`'s `menu`).
- **A native file dialog can be answered**: `app.evaluate(({ dialog }, file) => { dialog.showOpenDialog
  = async () => ({ canceled: false, filePaths: [file] }) }, path)`, then click the menu item that opens
  it (Machine › Disks › Insert Disk, in the disks tutorial).
- **Choose a machine or model through the application menu**, not the dialogs:
  `Menu.getApplicationMenu().getMenuItemById("machine_z88_OZ50-wasm").click()` inside
  `app.evaluate`. Machine-specific items (`z88_reset`, `z88_battery_low`, ...) are there too; set-once
  machine options (the Z88's LCD and keyboard layout, ROM files) are in the Settings dialog
  (`open_settings`, then `settings-page-machine` and `settings-select-<rowId>`), as
  `dev/scripts/z88-app-pass.cjs` does. **The app rebuilds its menu after state changes**, so an item can be missing or disabled for a
  moment: poll for it (the pass retries for 10 s) instead of failing on the first look.
- **Hold emulated keys for several frames.** `keyboard.press` releases at once, and a machine that
  scans its keyboard on an interrupt (the Z88: every 10 ms) never sees it. `keyboard.down`, wait
  ~120 ms, `keyboard.up`. Host keys map to machine keys through the machine's `KeyMappings`
  (Z88: F1 Help, F2 Index, F3 Menu).
- **The activity bar and the toolbars are found by `aria-label`**: `button[aria-label="Debug"]`,
  `"Show Memory Panel"`, `"Show/Hide keyboard"`. `getByRole(..., { name })` clicks on them timed out
  on actionability checks; `locator('button[aria-label="..."]').click({ force: true })` works.
- **Dialogs use a combobox**: `getByRole("combobox")` opens it, `getByRole("option", { name })` picks,
  then the button by its text (`Ok`).
- **The EMU status bar names the model** and shows the PC, so reading it after each step proves a
  rebuild kept the selected model. A paused machine shows a
  `Paused (PC: $xxxx)` overlay on the screen - the proof a breakpoint stopped it.
- **Two runs of the same script are not the same machine run.** Keys and menu clicks land on
  different emulated frames, so timers, R and the tact counter differ a little between two runs.
  Compare pictures and panel text for equality, and read a difference as a bug only
  when it is not time-dependent; exact machine state is the golden tests' job (`test/wasm/z88/`).

## Localized shots, markers and WebP

Added for the Get Started pages (`dev/ai/docs-site.md`, R3-R5):

- **`localized: true`** on a recipe makes `run.cjs` run it once per language of `--lang <id>`,
  `--lang de,hu` or `--lang all` (the `enabled` rows of `src/common/i18n/languages.ts`). The harness
  seeds `globalSettings.ideViewOptions.language`, so the IDE *and* the emulator show that language,
  and `shot()` prefixes every path with it: `images/<lang>/get-started/x.webp`. A recipe gets the
  language as `klive.lang` (and `{ lang }` in its second argument) for anything else it must vary.
  Verified in Hungarian: menus, panels, prompt output and the emulator's overlay all switch.
- **`.webp` paths** are written as near-lossless WebP, about a third of the PNG size for UI shots.
  New pages use WebP; the weight budget (`npm run doc:check:weight`, 1.5 MB of images per page)
  is why.
- **`markers`** on `shot()` (`{ name: selector }`, or `{ selector, x, y }` for a point inside the
  box) writes `<image>.json` beside the image with each point as a percentage of the captured
  element. The docs' `<Shot markers={["name", ...]}>` draws numbered badges there. The badges are
  HTML, so the text they refer to is translated with the page, and they follow the layout when a
  re-capture moves things.
- **`klive.emu({ width, height })`** shows, focuses and sizes the EMU window and returns its page;
  pass it as `shot(selector, path, { page })` to photograph the emulator. Without the sizing the
  window keeps a display-dependent size and the screen gets cut off.
- `body` is the wrong crop for a whole-window shot: it is larger than the app and leaves a black
  margin on the right and bottom. Use the app's root container instead.

## Fixture projects live under `~/KliveProjects`, guarded

Screenshots show absolute paths, so a temp-folder fixture puts
`/var/folders/6l/y2qnxq.../MyFirstKliveProject` in front of the reader. Fixtures are
therefore created where a real user's project would be — and `fixtureProjectFolder()`
**refuses to run if the folder already exists**, never opening, writing or deleting it.

This is not hypothetical. The author's own `~/KliveProjects/MyFirstKliveProject` is the
project the committed scripting screenshots came from; the guard fires on it before the app
launches. `DOC_SHOTS_PROJECT=<name>` renames the fixture for a run that must not disturb
it — at the cost of the screenshot then showing a name the prose does not use, so publish
with the documented name.

## What this is good for beyond screenshots

The pipeline is a visual regression detector. Regenerating one committed screenshot
surfaced that all Script Output text had become cyan: `sendScriptOutput` defaulted
`foreground: "cyan"` and spread an options bag in which thirteen call sites passed `color`,
a field nothing reads, so errors were indistinguishable from successes. Nothing else caught
it — the suite was green and the type bag was `Record<string, any>`. Fixed, with
`ScriptOutputOptions` and `test/main/script-output-styling.test.ts`.

Two lessons generalize. **Pixel-measure, don't eyeball** — a downscaled preview made a
correctly-rendered window look washed out and sent me chasing a focus bug that did not
exist; counting dominant colours answered it in one step. And **test the half that was
broken**: the first regression test covered `sendScriptOutput`, which was never at fault
and stayed green through the bug; only driving `concludeScript`, where the real call sites
are, actually fails when the bug returns. Mutation-test a regression test before trusting
it.

## Limits

- **A fractional device pixel ratio shifts element captures.** On a display at DPR 1.84,
  `locator.screenshot()` *and* `page.screenshot({ clip: boundingBox })` came out shifted left by
  part of the sidebar, while a whole-window `page.screenshot()` was right. Look at every staged
  element shot before publishing; generate published shots on a 2x display.

- **Emulator state is not yet deterministic.** Panels like `cpu-view.png` show live
  register values that differ every run. Pausing at a fixed point (reset, then a known
  frame count) is unsolved here.
- **Timings appear in output** — "completed after 1ms" varies run to run.
- **OS-level screenshots are out of scope**: installer dialogs, Finder, permission
  prompts (`getting-started/install-step-*.png` and friends) cannot come from this harness.
- **Hover states** need Playwright's hover with the patience the CDP notes describe;
  tooltips like `bp-explain.png` are untested here.
- Roughly 50-60 of the 91 images referenced by `docs/content/**/*.mdx` look automatable on
  this evidence; the rest are OS dialogs or annotated illustrations.

## Coverage so far

- `recipes/reverse-engineering.cjs` — the running-app check of G7.3–G7.6: the graphics finder on the
  48K ROM's font, compared pixel for pixel with the ROM's bytes; `ann-detect` and its apply; the
  Detect dialog from the Debug menu (poll for the item: the menu is rebuilt after state changes);
  `export-asm` verified byte-identical; `skool-export` and `skool-import`. The template project's
  code is at `$7C00`, in bank 5.

Eleven recipes; the rest of the pages were deliberately left ungenerated.

- `recipes/p-files.cjs` — the ZX81 `.P` viewer: verifies the parts list, the BASIC summary, the
  display file's picture (counts ink and paper pixels off the canvas, so a missing ROM font fails)
  and the popped-out listing, then stages `zx81/p-file-viewer.png` and `zx81/p-file-listing.png`.
  Not published yet: on a display with a fractional DPR the element shots come out cropped (see
  "Limits").
- `recipes/tapes.cjs` — the three `getting-started/tape-viewer*.png` shots. **Verifies before it
  photographs**: it reads the rendered block list, timeline and BASIC preview from the DOM and throws
  if they are wrong, so a broken viewer fails the run instead of publishing a picture of itself. It
  also photographs the **EMU window** — show it through `app.evaluate` on its `BrowserWindow`, then
  `page.screenshot()` on that window's `Page` — after `tape-load -r`, which proves the load path end
  to end.

- `recipes/zx81.cjs` — the three `zx81/*.png` shots of `howto/zx81.mdx`, from the **EMU window**:
  it picks the model from the application menu (`machine_zx81_zx81-16k`), shows the keyboard panel
  (`button[aria-label="Show/Hide keyboard"]`), types on the host keyboard, and runs `tape-load -r`.
  Two traps it hit: **park the mouse away from the toolbar before a shot**, or a toolbar tooltip is in
  the picture; and a machine whose frame pacing is wrong still passes every harness test - this
  recipe is what found the ZX81 running at a fifteenth of its speed in the app.

- `recipes/sprite-inspector.cjs` — the two `working-with-ide/sprite-inspector*.png` shots, and the
  running-app check of the Sprite Inspector. **A Next cannot run IDE-built code without NextZXOS on a
  card**, so it pokes a program into a paused machine instead: `em-debug`, `em-pause`, `setmem` four
  bytes a command, `setz80reg pc $8000`, `em-debug`, `em-pause`. The program's source is
  `recipes/sprite-demo.kz80.asm`; its bytes are pasted into the recipe (re-assemble after editing it).
  It passes `window.userHome`, because a Next launch writes `~/Klive/ks2.cim`. It verifies the table,
  the globals strip, the sheet and the `.spr` export before it photographs, and opens sprite #1's
  pattern as a read-only snapshot (`sprite-pattern-snapshot.png`), checking the editor shows no tools. **It resizes the IDE window
  between shots** (`klive.app.evaluate` → `setContentSize`) to photograph each width-driven layout,
  checks `data-layout` first, and scrolls the table sideways to prove the pinned columns hold. The
  window widths depend on the panel font: Iosevka at 12px is about 6px a `ch`.
- `recipes/tilemap-inspector.cjs` — the two `working-with-ide/tilemap-inspector*.png` shots, and the
  running-app check of the Tilemap Inspector, on the Sprite Inspector recipe's pattern (a program
  poked into a paused Next; source `recipes/tilemap-demo.kz80.asm`). It also **reads canvas pixels**:
  `getContext("2d").getImageData` on the map canvas proves a transparent cell is alpha 0 and a tile's
  frame opaque, in *Whole map* and again after clicking *As displayed*, where it checks the clip and
  the scroll moved the picture. A DOM check alone cannot see a wrong decode. It also opens cell (3, 10)'s tile
  as a snapshot (`tile-snapshot.png`) and checks *As shown* and *As stored* differ as the transform says.
- `recipes/layer2-inspector.cjs` — the two `working-with-ide/layer2-inspector*.png` shots, and the
  running-app check of the Layer 2 Inspector, on the same pattern (source `recipes/layer2-demo.kz80.asm`,
  which runs at 28 MHz so the 80K fill takes frames, not seconds). It reads canvas pixels for the
  *Displayed*, *Shadow* and *Write window* sources and after *As displayed*, and the inspector's decode
  of a clicked pixel. **Do not trust a reset value the firmware may have changed:** in the app `$14`
  read `$00` after boot, not the `$E3` the core resets it to, so the demo sets it before relying on
  index `$E3` being transparent.
- `recipes/layers.cjs` — the three `working-with-ide/layers*.png` shots, and the running-app check
  of the Next layer debug view, in **both windows**: the Layers strip and the pill in the EMU window,
  the probe's tooltip, the clip outlines, and the `$layers` document in the IDE. Same poke-a-program
  pattern (source `recipes/layers-demo.kz80.asm`: a Copper split that switches `$15` from SLU to LSU
  at line 96). Three lessons: **show the EMU window before the machine draws** - the harness hides it,
  and a paused machine does not repaint, so a canvas read after showing it is all zeros; **read the
  emulator screen through its canvas** (`getImageData` at `buffer × canvas.width / 720`), which proves
  the paused recompose without a screenshot diff; and **anything that turns a capture on while paused
  is approximate until a frame runs** - the recipe checks the pill says so, then runs one before
  probing, or the probe reports the registers as they are at the pause, not per line.
- `recipes/beam.cjs` — `working-with-ide/beam-position.png`, and the running-app check of the beam
  position overlay on the Next and the 48K. Same poke-a-program pattern (source
  `recipes/beam-demo.kz80.asm`: the layers demo's Copper split and a loop that changes the border every
  ~20 lines). Two lessons: **to stop mid-frame, use a hit count on a breakpoint inside a delay loop,
  and pick a period that drifts across the line** - `-hit *1000` landed every stop at nearly the same
  `hc` (all in horizontal blanking); `*1037` sweeps the line, so a few `em-debug` continues reach the
  middle of the paper. And **an SVG overlay's `<defs>` hold elements too**: query the shapes as
  `svg > line`, or `querySelector("line")` returns the hatch pattern's line, which has no layout box.
  It also checks geometry the way a user sees it: the beam line's on-screen `top` must equal its
  buffer row times the canvas scale (T5).
- `recipes/lite-step-back.cjs` — `working-with-ide/step-back-over.png` and `reverse-continue.png`,
  and the running-app check of lite step back on the 48K: it pokes a call tree into a paused machine,
  stops at a breakpoint, runs `step-back-over` and `reverse-continue` (with an `-if A == 2` condition)
  as typed commands, and reads the history band (`[aria-label="History cursor"]`), the status-bar
  chip (`_historyChip_`), the historical disassembly row (`[data-history-exec="true"]`) and the
  "present" bands (`[role="note"]`) before it photographs. It ends with `em-sti` and checks every band
  is gone: a machine command returns to the present.
- `recipes/landing-reverse.cjs` — the landing page's reverse-debugging video
  (`landing/reverse-debugging.mp4` and its WebP poster), **recorded with Klive's own IDE + Emulator
  recording**, started and stopped through the application menu (`recording_ide_emu_start_stop`),
  as are the reverse steps (`reverse_continue`, `history_present`), so no command text shows once
  recording starts. Lessons: seed `windowRecording.pointer`/`clicks` off (Playwright's clicks never
  move the system pointer, so a drawn one sits still); **the IDE keeps a file's text once it has
  opened it, even across closing the project**, so a recipe that writes its own program puts it in a
  file the IDE has not seen and makes it the build root while the project is closed; the recording
  lands in `<home>/KliveExports/video`, so give the run its own `userHome`; FFmpeg trims and
  re-encodes it, and `sharp` writes the poster (FFmpeg builds often lack libwebp).
  `LANDING_REVERSE_DIAG=1` photographs the emulator after each Reverse Continue instead: the check
  that found the emulator window kept the present's picture, PC and status bar while the machine was
  in the past (fixed in `EmulatorPanel.tsx` and `EmuStatusBar.tsx`).
- `recipes/code-coverage.cjs` — the running-app check of code coverage and the heat map on the
  48K (staged shots only; the page has no images yet). It verifies the editor strip, `coverage
  status`/`coverage smc`, the disassembly's coverage cell and the memory view's heat cells from the
  DOM. **A new project's build-root file is open the moment `newp` returns, and its Monaco model
  outlives `close`/`open`**: overwriting that file leaves the editor showing the template's text
  under the new program's decorations. Write the program as a *new* file, point
  `klive.project`'s `builder.roots` at it, then `close` and `open` the project.
- `recipes/profiler.cjs` — the three `working-with-ide/profiler-*.png` shots, and the running-app
  check of the profiler on the 48K: `profile start -calls`, `run`, `profile stop`, then `profile top`,
  `profile export` (read back from disk), the Routines, Call tree and Callers tabs from the DOM, and
  the editor's inlay hints. Three lessons: **find a table cell by its header, not its index** - a
  column that appears only on banked machines shifted every index; **Monaco renders an inlay hint's
  spaces as `&nbsp;`**, so match it with `\s`, not a space; and the harness's new
  **`ideViewOptions` window option** seeds a global IDE view setting (`profilerInlays`), which
  `set -u` cannot reach.
- `recipes/disk-explorer.cjs` — the `disk-explorer/*.png` shots: a +3 and a TR-DOS disk from
  `fixtures/disks/`, and a FAT16 card the `disk` command makes and fills.
- `recipes/disks-tutorial.cjs` — the nine `en/disks-tutorial/*.webp` shots of
  `guides/emulator/disks-tutorial.mdx`, taken by following the tutorial: `disk new`/`disk add` a +3
  disk (it generates the loading screen from the 48K ROM's font), the explorer, the disk inserted
  through the stubbed file dialog, write protection cleared, the +3 booted through its Loader
  (<kbd>Enter</kbd> in the EMU window), the file the +3 saved appearing in the explorer, the Layout
  view, an SD card image and Settings › Machine's esxDOS row. Rerun it after any change to the
  disk UI; it waits for each state's text before photographing it.
- `recipes/guides-*.cjs` — the Guides' WebP shots (`images/en/guides/...`, `dev/ai/docs-site.md`
  Phase 2): `guides-emulator` (EMU window, 48K/128K keyboards), `guides-media` (snapshot and RZX viewers,
  both files made in the recipe by `zx-snapshot-save` and `zx-rzx-record`/`zx-rzx-stop`), `guides-debugging`
  (breakpoints set on source lines with `bp-set [file]:line ...`, the Breakpoint dialog from the margin's
  context menu, Log pane, Watch, machine-state panels, memory, disassembly, `? bp`), `guides-basic` (Klive
  BASIC paused in a SUB), `guides-projects`, `guides-dialogs` (Settings; the SjasmPlus dialog through
  Settings › Integrations › Configure, because `display-dialog` refuses to run interactively), `guides-next`
  (Copper, NextReg/memory-mapping panels, NEX viewer). `microdrives`, `p-files`, `code-coverage` and
  `reverse-engineering` also emit their Guides WebPs. Shared helpers live outside `recipes/` (run.cjs treats
  every file there as a recipe): `guides-helpers.cjs` and `guides-helpers-shot.cjs` (`step` keeps going
  after one failed shot and saves window pictures to `.local/doc-shots/debug/`; `tag` marks an element without a
  class for capture; `panelShot` crops a side-bar panel to its last row). Lessons: **`shot()` takes `crop`**
  (`{ x, y, width, height }` in CSS px of the element) for a tight crop without a wrapper; **clicking the
  selected activity hides the side bar** (check `aria-selected` first); **`outp <pane>` removes the prompt**
  until the Commands tab is clicked again; **a file written into an open project may never reach the project
  tree**, even after `close`/`open` (write it while the project is closed); and Monaco's glyph decorations have
  no stable selector, so a marker on a breakpoint glyph points at a 1px pin placed over the glyph margin.
  Publish by copying `.local/doc-shots/en/guides` over `docs/public/images/en/`: running the adapted older recipes
  with `DOC_SHOTS_OUT` would also overwrite their legacy PNGs.
  `guides-mouse` photographs the Next's toolbar with the mouse capture button; it starts on the Next
  through `sessionSettings` and types nothing. **`sessionSettings` needs a `modelId` that the machine
  has**: without one the app takes the 48K's `"pal"`, and the session starts on a machine type it does
  not know (the Next's model is `standard`; its menu item is `machine_zxnext_standard`). Capturing the
  mouse is off by default (`emuOptions.mouseCapture`), which shows the button disabled.
  More single-purpose recipes: `guides-z88` (OZ v5.0B at the Index), `guides-timex` (a TS2068 listing a
  short program, and Settings › Machine's **Timex ROM** row), `guides-scorpion`, `guides-explorer` (the
  Project Explorer tree and two context menus), `guides-editing` (a label hover, the navigation history
  list, an inline error). Each starts on the machine it photographs and does nothing else: a recipe that
  first replays another machine's session is slow to iterate and photographs the wrong thing when a step
  fails. **A Playwright click on a hidden element waits forever here** (no default timeout), which looks
  like a hung app: give clicks a `timeout`. Folders of a reopened project come back expanded, so clicking
  one collapses it.
  **Every Guides image comes from a recipe**, and `doc:check:guide-images` fails on the screenshots taken
  before the Sept 2026 redesign. **Before a release, re-run the `guides-*` recipes** into `.local/doc-shots/` and
  compare them with the published ones: a shot that differs is a page whose picture (and maybe text) a UI
  change made stale.
- `recipes/readme.cjs` — the project README's `readme/klive-ide.webp`: the IDE with
  `readme-demo.kz80.asm` open and the EMU window running it, **composed into one image with
  sharp** (two windows cannot be captured in one shot). Leave the Commands pane in front: after
  `outp build` the prompt is gone, so a later `klive.cmd` times out.
- `recipes/scripting.cjs` — `scripting/script-output-pane.png`. The worked template.
- `recipes/disassembly.cjs` — `working-with-ide/disass-branch-verdicts.png`. Adds three
  techniques worth reusing:
  - **`window` can carry panel font settings.** `launchKlive` now takes `panelFontFamily` /
    `panelFontSize` (defaults unchanged, so no existing shot moved). Needed because the
    disassembly view swaps layout on a container query measured in `ch`, so the font's advance
    width and size together decide which layout is photographed. Iosevka at 12px puts the
    threshold near 680px; the default jetbrains-mono at 14px needs ~950px and yields a wider,
    coarser image.
  - **Drive to a state by *inspecting the DOM*, not by address.** The recipe single-steps
    (`em-sti`) until the rendered listing satisfies a predicate — an execution point carrying a
    condition clause, plus at least one fall-through mark in view — so it does not depend on where
    the ROM happens to be when the machine pauses, and it keeps the best state it found as a
    fallback. **`bp-set` was tried first and never fired, silently**; a step either moves PC or
    fails loudly. Prefer stepping.
  - **Shrink the tool panel to buy rows.** `toolPanelHeight: "110px"` with `height: 700` yields
    about twenty disassembly rows. The first attempt at 520px cropped to nine and showed one
    glyph repeated, which made the shot useless for a feature whose point is its vocabulary.

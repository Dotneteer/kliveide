# Icons plan

**Status: done.** Every step is built; what is left is listed under Open questions.

Replace the prototype's stand-in symbols (▶, ↻, ×, two-letter activity marks) with one icon set,
taken from [Lucide](https://lucide.dev), as the current Klive IDE does.

## How the current Klive IDE does it

Read in `/Users/dotneteer/source/kliveide` (`master`, `src/renderer`):

- **Two sources, merged by name** (`theming/icon-registry.ts`): about 80 stock icons in
  `theming/icon-defs.ts` (single-path, 16×16, filled; most are VS Code Codicons such as `close`,
  `chip`, `refresh`, `clear-all`, `memory-icon`), and 133 drop-in SVGs in `assets/icons/`, where
  the file name is the icon id. A drop-in file overrides a stock icon of the same name.
- **The drop-in SVGs are Lucide**: 24×24, `fill="none"`, `stroke="currentColor"`,
  `stroke-width="2"`, round caps and joins. Some are saved under their Lucide name (`cpu`, `files`,
  `gauge`, `folder`), some under a Klive name, the Lucide name kept in the `class` attribute
  (`restart` = `rotate-ccw`, `step-into` = `arrow-down-to-dot`, `step-over` = `redo-dot`,
  `step-out` = `arrow-up-from-dot`, `vm` = `monitor`, `stop` = `square`), and the `spr-*` sprite
  editor icons are Lucide copies under a prefix. About 25 are Klive's own in the Lucide style: the
  `bp-*` breakpoint kinds, the `branch-*` disassembly marks, the file kinds (`file-kz80-asm`,
  `file-zxbas`, `file-project`) and the debug family (`debug`, `debug-continue`, …), which knock a
  bug out of the play triangle with a `<mask>` (`assets/icons/README.md` explains them).
- **Colour comes from `currentColor`**: `Icon.tsx` sets the theme colour as CSS `color`, so every
  stroke and `fill="currentColor"` follows the theme; a concrete colour on an inner element stays.
- **A third source, images**: `@name` ids are base64 images (`@file-tap-tzx`, `@file-c`, …),
  mostly the coloured file kinds of the explorer.
- **Which icons are used most**: `chip`, `play`, `vm`, `debug`, `note`, `binary`, `preview`,
  `pencil`, `close`, `copy`, `warning`, `trash`, `plus`. The activity bar uses `files`, `debug`,
  `cpu`, `scroll-text`, `flask-conical`.

The weak points to fix: three vocabularies (Codicon names, Lucide names, Klive names) for the same
kind of thing, Lucide icons copied under other names, filled Codicons next to stroked Lucide icons,
and no record of which Lucide version a file came from.

## How the new Klive IDE stands

No icons yet. `Activity`, `Pane`, `Document` and `PaneCommand` (`Klive.Layout`) already carry an
`Icon` string, but it holds the text to show: two letters for activities and a symbol for
commands (`FakePanes`, `FakeDocuments`, `FakeEmulator`, `CodeFiles`), and the views put it in a
`TextBlock` (`ActivityBarView`, `RegionView`, `CommandButtons`). `MachineToolbar` and the panel's
tab-row commands in `MainWindow` map ids to symbols. `RegionView` draws the close (×) and unsaved
(●) marks as text. The icon-size tokens exist (`Klive.Icon.Xs/Sm/Md/Lg`, 12/16/20/24, zoomed).

## Decisions

- **I1. Lucide only, stroked.** Every icon is a Lucide icon or a Klive icon drawn by Lucide's rules
  (24×24 grid, stroke 2, round caps and joins, `currentColor`). No Codicons, no filled
  single-path icons. Why: one look, and the current IDE was already moving that way.
- **I2. Vendored, pinned, fetched by a script.** The SVGs live in the repository
  (`src/Klive.Theming/Icons/Lucide/`), so a build needs no network. A command,
  `dotnet run build/klive.cs -- icons`, downloads the `lucide-static` package of the version written
  in the manifest (`https://registry.npmjs.org/lucide-static/-/lucide-static-<version>.tgz`),
  checks its SHA-256 against the manifest, and copies only the icons the manifest lists, verbatim,
  with Lucide's licence. It fails on a name the package does not have, so a renamed Lucide icon
  shows up at once. Why: the same shape as `build/build-fonts.py` for the fonts, but in C#, since
  it needs no Python library; .NET reads `.tgz` (`GZipStream`, `System.Formats.Tar`).
- **I3. The manifest lists what we use, not all of Lucide.** `Icons/lucide.txt`: the version, the
  hash, then one Lucide name per line. Adding an icon is a line and a run of the command. Why:
  1,500+ files nobody uses would bloat the app and the reviews.
- **I4. File name = Lucide name.** A Lucide icon is never saved under another name (no `restart`
  for `rotate-ccw`, no `spr-copy` for `copy`). Klive's own icons go in `Icons/Klive/`, named
  `klive-<name>`, so the two never collide and a Lucide update cannot overwrite one.
- **I5. Meaning lives in code, not in file names.** `IconIds` (in `Klive.Shell`) maps what an icon
  means to its file: `IconIds.Refresh = "refresh-cw"`, `IconIds.StepInto = "arrow-down-to-dot"`.
  Commands, panes, activities and documents take their icon from `IconIds`, so Refresh looks the
  same everywhere, and changing it is one line. A test checks every `IconIds` value exists.
- **I6. Drawn as Avalonia geometry, no SVG library.** At first use an SVG is parsed into a list of
  (geometry, stroked?, filled?) parts, cached by name. The parser takes Lucide's subset: `path`,
  `circle`, `ellipse`, `rect` (with `rx`), `line`, `polyline`, `polygon`, `g`, and per-element
  `fill="currentColor"`, `fill="none"`, `stroke="none"`, `stroke-dasharray`, `opacity`. Anything
  else (masks, gradients, styles, scripts, text) is an error, which a test catches. The icon control
  draws the parts in a 24×24 box scaled to its size, with a pen of width 2 in that box, so the
  stroke scales with the icon as in Lucide (1.33 px at 16 px). Why: theme colour, hover and
  disabled states come for free from `Foreground`, no `currentColor` emulation, no extra package,
  and it works the same on every platform. The risk: Avalonia's path parser and SVG's path
  syntax differ at the edges (packed numbers such as `.5.5`, arc flags written together); step 2's
  test parses every vendored icon. (Step 2 found Avalonia 12 reads those forms as SVG does; a test
  holds it to that.)
- **I7. `KliveIcon` control in `Klive.Theming`.** Properties: `Icon` (the id), `Size` (default
  `Klive.Icon.Sm`), and the inherited `Foreground` (it adds itself as an owner of
  `TextElement.Foreground`, so a button's style colours it). An unknown id draws Lucide's
  `circle-help` and logs once.
- **I8. `Klive.Layout` stays free of Klive.** Its views do not reference `Klive.Theming`; they make
  the icon through a factory they are given (`Func<string, Control>`, defaulting to a `TextBlock`
  so tests and the layout keep working alone). `Klive.App` hands them `KliveIcon`.
- **I9. Composites without masks where Lucide has a glyph.** Lucide has `bug-play`, so Start with
  Debugging uses it instead of porting the masked `debug.svg`. Klive icons that need a knock-out
  are redrawn without one (I6 has no mask) when their feature comes.
- **I10. Port Klive's own icons with their feature.** The `bp-*`, `branch-*`, file-kind and sprite
  icons come when the breakpoints, the disassembly, the explorer and the sprite editor do, not now.
- **I12. Vector icons only, no images.** The current IDE's coloured file-kind images
  (`@file-tap-tzx`, `@file-c`, …) are not ported as images: each becomes a vector icon, a Lucide
  `file-*` icon or a Klive `klive-file-*` icon, when the explorer comes. If a file kind needs a
  colour, the parser of I6 learns a concrete colour on an inner element then (the current IDE's
  rule: a concrete colour stays as drawn, `currentColor` follows the theme). Decided by the project
  author.
- **I13. A lighter stroke: 1.5.** Lucide's 2-unit stroke looked too heavy. The project author
  compared eight weights (2, 1.75, 1.5, 1.25 and 1 unit, scaled with the icon, and 1, 1.25 and
  1.5 px fixed) and chose 1.5 units: 1 px at 16 px, 1.5 px at 24 px. `KliveIcon.StrokeWidth`
  (default 1.5) draws Lucide's 2 at that width and scales every stroke by the same ratio; the SVG
  files stay as Lucide ships them, and a Klive icon is drawn at Lucide's 2 too.
- **I14. Coloured toolbar icons, as in the current Klive IDE.** Its toolbar colours each icon by
  what it does to the machine (`ExecutionControls.tsx`, `componentAliases.ts`): green
  (`--status-success`) for Run, Continue and Restart; blue (`--accent-solid`) for Debug, Pause, the
  steps and the history buttons; red (`--status-error`) for Stop; orange (`--status-warning`) for
  Sync Breakpoints, Show Memory and Show Disassembly. The new tokens keep those meanings:
  `Klive.ToolbarIcon.Run`, `.Debug`, `.Stop` and `.View`, aliases of the status colours and the
  accent. A disabled button's icon is `Klive.Text.Disabled`, whatever its group. Asked for by the
  project author.
- **I15. Larger toolbar icons.** The toolbar's icons are a quarter larger than the other icons:
  `Klive.Icon.Md` (20) in `Klive.Size.ControlMd` (30) buttons, where they were `Klive.Icon.Sm`
  (16) in `Klive.Size.ControlSm` (24) ones, and `Klive.Strip.Toolbar` grew from 36 to 45 with
  them. The emulator window's toolbar takes the same sizes. Asked for by the project author.
- **I11. The licence ships.** Lucide is ISC-licensed (parts from Feather, MIT); the licence text
  goes to `Icons/Licenses/Lucide-LICENSE.txt` as an `AvaloniaResource`, like the fonts' licences,
  and the About window's notices list it if they list the fonts. *(The About window lists no
  notices yet, the fonts' included; the licence ships as a resource.)*

## The first icons

What the prototype shows today, and the proposed icon. The command in step 1 checks every name
against the pinned version, so a name Lucide has renamed fails there and is fixed in this table.

| Where | Today | `IconIds` | Lucide |
|---|---|---|---|
| Activity: Explorer | Ex | `Explorer` | `files` (as now) |
| Activity: Debug | Db | `Debug` | `bug` |
| Activity: Machine Info | MI | `MachineInfo` | `cpu` (as now) |
| Activity: Scripting | Sc | `Scripting` | `scroll-text` (as now) |
| Activity: Testing | Te | `Testing` | `flask-conical` (as now) |
| Toolbar: Run | ▶ | `Run` | `play` |
| Toolbar: Debug | ▷ | `RunDebug` | `bug-play` |
| Toolbar: Pause | ‖ | `Pause` | `pause` |
| Toolbar: Stop | ■ | `Stop` | `square` (as now) |
| Toolbar: Restart | ↻ | `Restart` | `rotate-ccw` (as now) |
| Toolbar: Step Into | ↓ | `StepInto` | `arrow-down-to-dot` (as now) |
| Toolbar: Step Over | ↷ | `StepOver` | `redo-dot` (as now) |
| Toolbar: Step Out | ↑ | `StepOut` | `arrow-up-from-dot` (as now) |
| Refresh | ↻ | `Refresh` | `refresh-cw` |
| Add (file, watch, breakpoint) | + | `Add` | `plus` |
| Remove All, Clear | × | `ClearAll` | `list-x` |
| Close tab | × | `Close` | `x` |
| Unsaved mark | ● | `Unsaved` | `dot` |
| Collapse All | − | `CollapseAll` | `chevrons-down-up` |
| Run All tests | ▶ | `RunAll` | `play` |
| Scroll Lock | ↓ | `ScrollLock` | `arrow-down-to-line` |
| Save | ✓ | `Save` | `save` |
| Make a Change (fake) | ✎ | `Edit` | `pencil` |
| Go to Address | → | `GoTo` | `arrow-right` |
| Keyboard | ⌨ | `Keyboard` | `keyboard` (as now) |
| Status bar: frame time | | `FrameTime` | `monitor-play` (the current IDE's `vm-running`) |
| Status bar: frame count | | `FrameCount` | `app-window` (the current IDE's `window`) |
| Maximize / Restore Panel | ▲ ▼ | `Maximize`, `Restore` | `chevron-up`, `chevron-down` |
| Move Panel Above / Below | ↑ ↓ | `PanelTop`, `PanelBottom` | `panel-top`, `panel-bottom` |
| Document: Welcome | ★ | `Welcome` | `house` |
| Document: Memory | ▦ | `Memory` | `memory-stick` |
| Document: Disassembly | ≡ | `Disassembly` | `binary` (as now) |
| Document: code file | ¶ | `CodeFile` | `file-code` |
| Fallback | | | `circle-help` |

The current IDE's Codicon stock icons, for when their features arrive: `chip` → `cpu`, `close` →
`x`, `note` → `sticky-note`, `preview` → `eye`, `warning` → `triangle-alert`, `trash` →
`trash-2`, `floppy`/`save` → `save`, `clear-all` → `list-x`, `refresh` → `refresh-cw`, `tools` →
`wrench`, `settings-gear` → `settings`, `undo`/`redo` → `undo-2`/`redo-2`, `question` →
`circle-help`, `memory-icon` → `memory-stick`, `chevron-*`, `copy`, `pencil`, `palette`,
`layers`, `code`, `lock`, `check`, `ellipsis`, `zoom-in`, `zoom-out` → the same name.

## Steps

Each step is one commit on `dotneteer/aui-icons`; stop after each for review.

1. **Fetch the icons.** *(Done: lucide-static 1.88.0, 34 icons; every name of the table exists in
   that version.)* The `icons` command in `build/klive.cs` (I2), the manifest
   `src/Klive.Theming/Icons/lucide.txt` with the latest `lucide-static` version and its hash
   (I3), the vendored SVGs of the table above, and Lucide's licence (I11). A test in
   `Klive.Theming.Tests`: the manifest and the folder list the same names. `README.md`'s command
   table gets the command.
2. **Draw them.** *(Done: `Klive.Theming.Icons`; `IconTests` renders to check fills, the nonzero
   rule and dashes.)* In `Klive.Theming`: the SVG subset parser and the cache (I6), `KliveIcon` (I7),
   the SVGs as `AvaloniaResource`s. Tests (headless): every vendored icon parses; an unsupported
   element is refused; the unknown-id fallback; the icon follows `Foreground` and the size tokens
   and the zoom; a filled part and a dashed part draw as such.
3. **Name them.** *(Done: `Klive.Shell.Icons.IconIds`; `IconIdsTests` also checks that every
   vendored icon has a meaning, so the manifest keeps nothing unused.)* `IconIds` in `Klive.Shell` (I5) with the ids of the table; a test that every
   value is a vendored icon.
4. **Use them.** *(Done: `LayoutIcons` in `Klive.Layout`, installed by `AppIcons`; two more icons,
   `chevron-right` and `monitor`, for the pane chevrons and the emulator; panes have no icon of
   their own yet, so an activity made from one draws the fallback. `IconViewTests` checks that
   every icon the main window shows is of the set and no button shows a symbol. Checked in both
   themes on macOS (headless renders); Windows not checked. The default pane icon became an
   empty id rather than `IconIds.Fallback`, because `Klive.Layout` cannot see `IconIds`.)* The
   icon factory in `Klive.Layout`'s views (I8); `ActivityBarView`,
   `RegionView` (the tab's icon, close and unsaved marks), `CommandButtons`, `MachineToolbar` and
   `MainWindow`'s panel commands draw `KliveIcon`s; the fakes and `CodeFiles` take `IconIds`;
   `Pane`'s default icon becomes `IconIds.Fallback` instead of initials. `ShellStyles.axaml`'s
   `TextBlock.icon` styles become `KliveIcon` styles, colours still from tokens. Check both themes,
   every accent, the zoom, hover and disabled, on macOS and on Windows.
5. **Document them.** *(Done: the Theming README says how to add a Lucide or a Klive icon and
   how to upgrade Lucide; `docs/architecture.md` has a paragraph; the UI shell plan's notes point
   here. Step 2 found no path-syntax trap but two others, in `.ai/avalonia-traps.md`.)* An Icons section in `src/Klive.Theming/README.md` (how to add a Lucide icon,
   the rules for a Klive icon, I4–I6), a line in `docs/architecture.md`, the UI shell plan's notes
   that the icon set "arrives with the toolbar" pointed here, this plan marked done, and a
   `.ai/avalonia-traps.md` note if step 2 finds path-syntax traps.

## Open questions

- **The debug family.** The toolbar uses Lucide's `bug-play` (I9). Whether to port the current
  IDE's `debug`, `debug-continue` and `debug-continue-with-bug` glyphs, redrawn without a mask, is
  for the debugger's plan, which needs the continue variants anyway.
- **Stroke at small sizes.** With the 1.5 weight (I13) a line is 0.75 px at 12 px
  (`Klive.Icon.Xs`). No view uses that size yet; if one does and it looks too faint, set a heavier
  `StrokeWidth` on it or give `KliveIcon` a minimum width in pixels.
- **Pane icons.** The fake panes have no icons, so an activity made from one shows the fallback.
  The real panes get icons in their own plans.
- **Windows and Linux.** The icons were checked on macOS only (headless renders). They are drawn
  as geometry, so they should not differ, but the next look at the app on Windows should confirm
  it.

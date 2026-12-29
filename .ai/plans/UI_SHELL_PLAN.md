# UI shell plan

**Status: done.** Every step is built; what the plan left for later is listed at the end.

## Goal

The main window of the new Klive IDE: one window that holds the IDE and the emulator together, with
documents, side bars and a panel that the user can arrange freely. Its features follow the current
Klive IDE's IDE window (inventory Part 4, `.ai/current-klive-features.md`). Its behavior follows
the conventions of today's widely used code editors, so that it feels familiar.

## How to read this plan

- Statements without a mark are the agreed design.
- Items marked *Proposed* follow from the general direction ("behave like a modern code editor")
  and wait for the project author's yes or change. Once confirmed, the mark is removed.
- Design items are numbered by section: L (layout), C (main content area), P (panes), K (commands),
  M (moving), W (pop-out windows), EM (emulator document), B (bars and menus), S (saving),
  V (visual style), CE (code editor), TC (technology).

## How this differs from the current Klive IDE

| | Current Klive IDE | New Klive IDE |
|---|---|---|
| Windows | An emulator window (the main window) and a separate IDE window, plus up to 4 floating document windows | One main window, plus up to 16 pop-out windows for documents |
| Emulator | Has its own window | A document, like a Z80 assembly file |
| Side bars | One side bar, left or right | A primary side bar (left by default) and a secondary side bar (right by default, hidden) |
| Tool area / panel | Two fixed tabs (Commands, Output) | Tabs that each hold one to three panes |
| Arranging views | Side bar panels are fixed to their activity | Panes can move between side bars, activities and the panel |
| Menus | One menu, shown in both windows | One menu for the whole IDE; pop-out windows have toolbars or commands instead |
| Processes | One process per window | One process for all windows (rewrite goal) |

## Terms

- **Document:** an item in the main content area, such as a code editor, a file viewer, the memory
  view, or the emulator. Documents are shown as tabs.
- **Region:** a part of the main content area (or of a pop-out window) that holds documents as tabs.
- **Pane:** an item in a side bar or in the panel, such as Breakpoints, Watch, Output or Commands.
- **Activity:** a named group of panes with an icon on the activity bar. The activity bar selects
  which activity the primary side bar shows.
- **Panel tab:** a tab of the panel. It holds one to three panes.
- **Sizes** are in logical pixels, as Avalonia measures them. On a 200% display, 1024 × 768 covers
  2048 × 1536 physical pixels.

## 1. Window layout

```text
┌──────────────────────────────────────────────────────────────────┐
│ Toolbar                                                          │
├──┬────────────┬╥┬───────────────────────────────┬╥┬──────────────┤
│A │ Primary    │║│ Main content area             │║│ Secondary    │
│c │ side bar   │║│ (regions of documents:        │║│ side bar     │
│t │            │║│  editors, viewers, emulator)  │║│ (hidden by   │
│i │            │║│                               │║│  default)    │
│v │            │║╞═══════════════════════════════╡║│              │
│i │            │║│ Panel: Output │ Commands │ …  │║│              │
│t │            │║│                               │║│              │
│y │            │║│                               │║│              │
├──┴────────────┴╨┴───────────────────────────────┴╨┴──────────────┤
│ Status bar                                                       │
└──────────────────────────────────────────────────────────────────┘
  ║ and ═ are splitters
```

- **L1. One main window** with these parts: toolbar (top), activity bar, primary side bar (left by
  default), main content area, secondary side bar (right by default, hidden by default), panel
  (below the main content area), status bar (bottom).
- **L2. The side bars run from the toolbar to the status bar.** The panel belongs to the middle
  column, between the two side bars.
- **L3. The activity bar sits on the outer edge, next to the primary side bar.** When the primary
  side bar moves to the right, the activity bar moves with it, and the secondary side bar moves to
  the left.
- **L4. Splitters** separate the side bars from the middle column, the main content area from the
  panel, and neighboring regions, panes and panel panes.
- **L5. Minimum sizes.**
  - The main window: 1024 × 768.
  - Side bars: 128 pixels wide. The panel: 128 pixels high.
  - Each region of the main content area: 128 × 128.
  - With every part at its minimum, the layout needs about 700 × 600 pixels, so it always fits
    the minimum window.
- **L6. Dragging a side bar's or the panel's splitter below the minimum hides it.** Past half of
  the minimum it snaps closed; dragging the edge back out opens it again at the minimum.
  Regions and panes stop at their minimum instead of hiding.
- **L6a. A snap shows that it is on purpose.** Added later, at the project author's request, so
  the snap does not look like a bug. Below the minimum the splitter's cursor points one way
  (towards closing, or towards opening while the part is hidden and dragged back out). Between
  the minimum and half of it, the part's content fades as it nears the closing point. A part
  that snaps closed or open slides there over `Klive.Duration.Base` instead of jumping. The
  selected activity's marker fades with the primary side bar and slides out with it. The model
  is unchanged: only the views draw this (`src/Klive.Layout/README.md`).
  - Tried and left out, after a prototype with a switch for each: a guide line following the
    pointer below the minimum, a status bar note on how to get the part back, and a strip to drag
    a hidden part back out from after the drag has ended. Chosen by the project author.
- **L7. When the window shrinks, the main content area gives up space first.** Its regions shrink
  in proportion. Once they reach their minimum, the side bars and the panel shrink, down to their
  own minimum. When the window grows, the main content area takes the extra space; the side bars
  and the panel keep their size.
- **L8. Showing and hiding.** Each side bar and the panel has a show/hide command with a keyboard
  shortcut. Clicking the icon of the activity that is already shown hides the primary side bar.
- **L9. The panel can be maximized** to fill the middle column, and restored to its previous size.
  It can sit below (the default) or above the main content area.

## 2. Main content area: regions and documents

- **C1. The main content area is split into regions.**
  - Each region holds documents as tabs.
  - A new region can be created to the left, right, top or bottom of an existing one.
  - There are at most three regions vertically and three horizontally. Any region can be split
    again, but a straight line across the main content area never crosses more than three
    regions. For example, the left column can hold three regions above each other while the
    right column holds one.
- **C2. The emulator is a document.** It has a tab and moves like any other document, but it
  cannot be closed (section 7).
- **C3. There is only one emulator document.** Opening the emulator when it is already open, in the
  main window or its pop-out window, brings it to the front.
- **C4. A region's tab row** shows, for each document: its name, an icon for its kind, a marker
  for unsaved changes, and a close button. Tabs that do not fit can be scrolled, and a menu lists
  every open document of the region.
- **C5. Temporary documents.** A document opened with a single click (for example from the
  project tree) opens as a temporary tab, shown in italics. The next single-click opening replaces
  it. Editing it, double-clicking it or its tab makes it permanent. The current Klive IDE has the
  same behavior.
- **C6. One region is active**: the one that last had the focus, marked visually. Commands such as
  Save act on its active document. Opening a document puts it into the active region.
- **C7. When the last document of a region closes, the region disappears** and its neighbors take
  its space. The last region of the main content area always stays, empty.
- **C8. A tab's context menu** offers: Close, Close Others, Close to the Right, Close All; Split
  Left / Right / Up / Down; Move to another region; Pop Out to a new window.
- **C9. A code editor can be split into a new region.** Both regions then show the same file, and
  an edit in either one appears in the other at once.
  - The views share the undo history (CE7), breakpoints and error marks.
  - Each view has its own cursor, selection, scroll position and folding.
  - Closing one view leaves the other open. The file closes, and asks about unsaved changes,
    only when its last view closes.
- **C10. Code editors are the only documents that can be open in more than one place at once.**
  Opening any other document that is already open brings its tab to the front.

## 3. Side bars, activities, the panel and panes

- **P1. The side bars hold panes** that can be expanded and collapsed.
  - Expanded panes are stacked, with splitters between them. A collapsed pane shows only its
    header.
  - An activity, and the secondary side bar, each hold at most eight panes (M6).
- **P2. The activity bar selects what the primary side bar shows.** The secondary side bar has no
  activity bar: it always shows the same panes.
  - The activity icons can show a badge, such as the number of breakpoints. The current Klive IDE
    has these.
  - Activities can be reordered by dragging their icons.
- **P3. The panel holds tabs, and each tab holds one to three panes.**
  - The panes sit side by side, with splitters between them.
- **P4. A pane has a header.**
  - In a side bar, clicking the header collapses or expands the pane, and the pane's command icons
    appear in the header while the mouse is over it.
  - In a panel tab with two or three panes, each pane has a header with its name and its commands.
    The commands are always shown there, and panel panes do not collapse.
  - In a panel tab with a single pane, the pane has no header: the tab shows its name, and the tab
    row shows its commands (K4).
- **P5. Panes can be hidden** from their context menu, and brought back from a list of all panes.
  A **Reset Layout** command puts every pane back where it started and shows the built-in ones
  again.
- **P6. A pane is in exactly one place at a time.**

## 4. Commands on documents and panes

- **K1. Documents and panes have a name and optional commands.** Each command is shown as an icon,
  and its name is the icon's tooltip.
- **K2. Commands travel with their document or pane** when it moves.
- **K3. Where commands appear:**
  - documents: in the region's tab row, for the active tab (K4);
  - panes in a side bar: in the pane's header, on hover (P4);
  - panes in a panel tab: in the pane headers when the tab has several panes (P4); in the tab row
    when it has one.
- **K4. A tab row shows the commands of its active document or pane**, at its right end. They
  change when another tab is selected.

## 5. Moving documents and panes

- **M1. Moves are made by drag and drop or from a context menu.** Both offer the same moves.
- **M2. Documents stay in document regions.** They never move to the panel, a side bar or the
  activity bar. A pop-out window's regions count as document regions (W1).
- **M3. Panes stay in the side bars and the panel.** They never move into a document region.
- **M4. What can move where:**

| Item | Drop target | Result |
|---|---|---|
| Document | Its own tab row | Reorders the tabs |
| Document | Another region's tab row or middle | Moves it into that region |
| Document | The edge of a region | Creates a new region on that side, within the C1 limit |
| Document | A pop-out window's region | Moves it into that window |
| Pane | Another place in the same side bar | Reorders it |
| Pane | The other side bar | Moves it there |
| Pane | Empty space on the activity bar | Creates a new activity holding only this pane |
| Pane | An activity's icon | Adds it to that activity |
| Pane | The panel's tab row | Creates a new panel tab holding only this pane |
| Pane | Inside an existing panel tab | Adds it next to the panes already there |

- **M5. Drag feedback.** While dragging, the place where the item would land is highlighted. A
  target that does not accept it shows no highlight, and dropping there does nothing.
- **M6. A panel tab holds at most three panes; an activity and the secondary side bar hold at most
  eight.** A full one does not accept another pane; dropping one there shows no highlight (M5).
- **M7. Activities and panel tabs made from a pane** take that pane's name and icon.
- **M8. Empty built-in activities and panel tabs stay; made ones disappear.** A built-in activity
  or panel tab whose last pane moves out or is hidden stays, empty, and a pane can be dragged back
  into it. An activity or panel tab made from a pane (M7) goes away when emptied, since dropping a
  pane on the activity bar or the panel's tab row makes it again.

## 6. Pop-out windows

- **W1. Any document can pop out into its own window.**
  - The window is not modal: the main window stays usable.
  - It can be moved to another monitor.
  - It has no menu; it shows its document's commands (B4).
  - It works like a main content area of its own, with regions and tab rows, and
    documents can be dragged between it and the main window.
- **W2. At most 16 pop-out windows are open at once.** When 16 are open, Pop Out is disabled
  until one closes. The emulator's pop-out window counts as one of them. The current Klive IDE
  allowed 4, because each window ran as a separate process; the new Klive IDE runs them all in
  one process, so the limit can be higher.
- **W3. Moving a document back:** drag its tab into the main window, or use **Move to Main Window**
  from the tab's context menu. Closing a pop-out window closes its documents, asking first about
  unsaved changes.
- **W4. Any window can go full screen**, a pop-out window too, on whichever monitor it is on.
  The popped-out emulator's full-screen mode is EM7.
- **W5. These rules are for documents in general.** The emulator's pop-out window differs: see
  section 7.

## 7. The emulator document

- **EM1. The emulator document is always open.** It cannot be closed or hidden: it is either a tab
  in the main window or in its own pop-out window.
  - Its tab has no close button, and Close Others and Close All leave it open.
- **EM2. It can be popped out into its own window and put back among the document tabs.**
  - Closing its pop-out window puts it back, because it cannot be closed (EM1). It
    returns to the region it came from, or to the active region if that one is gone.
- **EM3. The emulator window holds only the emulator.** Unlike other pop-out windows (W1), it has
  no regions or other tabs, because it has its own toolbar and minimum size.
- **EM4. The main toolbar has everything the current Klive IDE's toolbars have**, the emulator's
  controls included. Its content does not change when the emulator pops out.
- **EM5. A popped-out emulator window has its own toolbar, with only the emulator's controls.**
- **EM6. The popped-out emulator window cannot be smaller than 720 × 480.**
- **EM7. The popped-out emulator window supports full-screen mode.**
  - As in the current Klive IDE, full screen shows only the machine's picture, and the
    toolbar slides in when the mouse touches the top edge. A shortcut and Esc leave it.
- **EM8. Keyboard focus.**
  - Popping the emulator out gives its window the focus.
  - Key presses go to the active window only. While another window is active, the machine gets no
    keys.
  - In the main window, the machine gets keys only while the emulator tab has the
    keyboard focus, not merely while the main window is active.
- **EM9. Some actions move the focus to the emulator:** its tab in the main window comes to the
  front and gets the focus, or its pop-out window is activated. Starting a project from the IDE is
  one of them.
  - The others are Run and Debug, Start, Restart and Continue of the machine, and loading a tape,
    snapshot or disk that starts the machine.
  - The current Klive IDE's setting "Focus the emulator after Run/Debug" stays, on by default, so
    users who keep typing in the editor can turn it off.
- **EM10. The machine keeps running, with sound, while another tab is in front of the emulator
  tab.** Only drawing the picture stops until the emulator tab is in front again.
- **EM11. The virtual keyboard, the media strip and the emulator's status information are always
  part of the emulator document**, both as a tab and in its own window. The status information
  (frame time, frame count, clock speed and so on) can be turned on and off.
  - *Changed by the project author (2026-12-28):* the emulator shows the status information only
    in its own window. The main window's status bar always shows it (B2), so as a tab the emulator
    would repeat it. Its items are turned on and off from either bar's context menu, for both;
    the document's Show/Hide Status Information command is gone.

## 8. Toolbar, status bar and menus

- **B1. One toolbar** at the top of the main window. Its content is EM4.
- **B2. One status bar** at the bottom of the main window.
  - The left side shows items about the whole IDE, such as the machine's state and the build
    result. The right side shows items about the active document, such as a code editor's line and
    column.
  - *Changed by the project author (2026-12-28):* the left side shows the machine's frame time and
    frame count, each with an icon, and the right end the machine's type and clock, as the current
    Klive IDE's emulator status bar. No machine state, which the overlay on the picture shows, and
    no build result until the build plan. The active document's items stand before the machine's type.
  - Its context menu hides and shows individual items.
- **B3. Where the menus are shown.**
  - On macOS the menus are in the native menu bar at the top of the screen, by default.
  - A setting switches macOS to the in-window menu bar, to check how the menus look on Windows and
    Linux. The project author works on a Mac.
    - The setting is available in every build, not only in development builds; it is
      harmless and lets anyone compare.
    - It takes effect when the app starts again: Avalonia turns native menus off with
      `MacOSPlatformOptions.DisableNativeMenus`, which it reads only when the platform starts.
      The Settings dialog says so.
  - On Windows and Linux the menus are in a menu bar inside the main window, below the title bar,
    as in the current Klive IDE.
  - **What Avalonia offers on macOS** (from the docs, 2026-12-06):
    - `NativeMenu.Menu` on the `Application` (in `App.axaml`) fills the application menu, the
      leftmost menu with the app's name. Avalonia adds the standard items after ours, Quit with
      Cmd+Q among them.
    - `NativeMenu.Menu` on a `Window` sets that window's menus (File, Edit and so on) in the
      global menu bar.
    - Items are `NativeMenuItem` and `NativeMenuItemSeparator`. They have `Command`, `Gesture`
      (e.g. `Meta+O`, where Meta is Cmd), `ToggleType` and `IsChecked`.
    - Sources: https://docs.avaloniaui.net/docs/reference/controls/nativemenu and
      https://docs.avaloniaui.net/docs/platform-specific-guides/macos
  - **What step 6 found** (Avalonia 12.2.1, macOS 26, checked by hand):
    - `NativeMenu` is used on macOS only. The in-window bar, on every platform, is an Avalonia
      `Menu` built from the same menu model, so Windows and Linux do not depend on `NativeMenu`'s
      platform support.
    - The application menu must be set while the application initializes; set later, Avalonia
      keeps its default one ("About Avalonia"). The app's `Name` titles it and its Hide item.
    - A window's menus show only while its app is the active one.
    - macOS adds its own "Enter Full Screen" to a menu titled View, so the native View menu
      leaves out Toggle Full Screen; its shortcut still works.
    - `Gesture` shortcuts work while the menu is closed. A shortcut that is both a native menu
      key equivalent and a window key binding (Cmd+, for Settings) runs once.
    - Items enable and disable after startup: About and Settings start disabled (no window yet)
      and enable when the main window opens. Adding and removing items after startup is still
      to check, when the machine menus arrive.
    - With native menus off, macOS's application menu is empty, so the in-window File menu holds
      Settings and Quit, and Cmd+Q is the app's own key binding.
    - What macOS shows when a pop-out window is in front (B4) waits for pop-out windows.
- **B4. One menu for the whole IDE.** There are no separate menus for the emulator and the IDE.
  - Pop-out windows have no menu of their own. They have a toolbar or commands instead, depending
    on what kind of document they hold: the emulator window has its toolbar (EM5), other documents
    their commands (K1).
  - On macOS the global menu bar stays the same whichever window is in front. On
    Windows and Linux only the main window has a menu bar. The menu's shortcuts also work while a
    pop-out window is active, as they do in the current Klive IDE's floating windows.
- **B5. The menus are the current Klive IDE's menus, as they are** (inventory Part 4 §4,
  `src/main/menus/*` and `src/main/machine-menus/*` in the current Klive IDE).
- **B6. The first menus are for the IDE alone.** Work starts with the IDE and no emulators, so the
  first menu structure holds only items whose features exist then. Other items join the menus with
  their features. The first structure (items in italics replace an item of the current
  Klive IDE that belongs to the old two-window layout):

  | Menu | Items |
  |---|---|
  | Klive (macOS only) | About Klive IDE; Settings... (Cmd+,); Hide Klive IDE, Hide Others, Show All; Quit |
  | File | New Project..., Open Folder..., Open Recent ›, Make Klive Project...; Open File...; Close Folder; Settings... (Windows and Linux); Exit (Windows and Linux) |
  | Edit (macOS only, as today) | Undo, Redo; Cut, Copy, Paste, Paste and Match Style, Delete; Select All |
  | View | Toolbar, Status Bar, *Primary Side Bar*, *Secondary Side Bar*, *Panel*; Go Back, Go Forward; Zoom › Actual Size, Zoom In, Zoom Out, the zoom levels; Toggle Full Screen; Theme › every accent in dark, every accent in light; *Reset Layout* (P5) |
  | Help | About (Windows and Linux); Klive IDE Home Page; Welcome Screen |

  - **Added later, with their features:** the Machine, Debug and Build menus; View › Machine
    Views; File's snapshot and machine-state items, File Manager... and Automation ›; Install
    Command Line Tool... in the Klive menu; Help's machine resources.
  - **Changed when the emulator arrives**, because the emulator window is gone:
    - View's "Emulator window" items (Toolbar, Status Bar, Virtual Keyboard) become commands of
      the emulator document (EM11).
    - Fit Window to Screen and Fit Window to Screen at 1x apply to the popped-out emulator window.
    - Show IDE is dropped: the IDE is always the main window.
  - "Developer Tools" was the browser's developer tools in the current Klive IDE. Avalonia 12
    removed its free inspector, and its successor is a commercial product, so the item is left
    out.

## 9. Saving the layout

- **S1. The IDE saves the layout and restores it the next time it starts.** It saves:
  - the position and size of the main window and of every pop-out window;
  - the regions, their sizes, the documents open in each, their order, and the active tab;
  - the state of each document, such as a code editor's cursor and scroll position;
  - where each pane is (side bar, activity or panel tab), its size, and whether it is collapsed or
    hidden;
  - the activities and panel tabs, their order, and the active one;
  - the sizes, positions and visibility of the side bars and the panel.
- **S2. Where it is saved:**
  - in the user's settings, the same for every project: window positions, and the arrangement of
    side bars, activities, panes and panel tabs;
  - in the project: the regions and the documents open in them, because they name the project's
    files. Without an open project, these go to the user's settings.
- **S3. A window whose monitor is gone** moves onto a connected monitor, and shrinks to fit when the
  screen is smaller. A pop-out emulator left on an unplugged second monitor is the likely case.

## 10. Style system

The current Klive IDE's style system is described in `dev/ai/ui-design-system.md` (architecture
and numbers) and `dev/ai/ui-theming-intent-and-lessons.md` (rules and lessons, about 3,900 lines)
in `/Users/dotneteer/source/kliveide`. The new Klive IDE starts from them.

- **V1. Every color, spacing, size and font comes from design tokens.** No control or view uses a
  literal value.
- **V2. Light and dark themes, and accents.** The theme and the accent are two separate user
  settings.
- **V3. The token layers of the current Klive IDE stay:**
  - **Layer 1, primitives:** 12-step color ramps (gray, accent, and red/amber/green/blue for status).
    Light and dark are two sets of values with the same names, and step *n* has the same role in
    both.
  - **Layer 2, semantics:** what a color means, not what it is: surfaces (canvas, chrome, panel, raised,
    overlay, hover, selected), text levels, borders, accent, focus ring, status colors.
  - **Layer 3, dimensions:** spacing, radii, strip and row heights, font sizes, icon sizes, durations.
    These are the same in both themes.
  - **Layer 4, component tokens,** are left out. They existed only to migrate the old stylesheets, which
    the new Klive IDE does not have.
- **V4. The six accents carry over** with their light and dark values and their derived secondary
  accents: Sinclair Blue (the default), Spectrum Magenta, Ember, Ultraviolet, Deep Teal, Phosphor
  Green.
- **V5. Emulated hardware does not follow the theme.** Keyboards, bezels and machine colors look
  the same in light and dark, as in the current Klive IDE.
- **V6. Tests guard the tokens**, as in the current Klive IDE: both themes define the same tokens,
  every token that is used exists, and every accent and theme pair keeps its contrast (4.5:1 for
  text, 3:1 for indicators) and stays far enough from the status colors.
- **V7. The shell's sizes are tokens too:** toolbar, status bar, tab row and pane header heights,
  the activity bar's width, splitter thickness. The current Klive IDE's values (toolbar 38, status
  bar 26, tab row 36, side bar header 34, activity bar 48 pixels) are the starting point.

### Fonts

What the current Klive IDE has (`src/common/settings/monospace-fonts.ts`,
`src/renderer/assets/styles/fonts.css`, `src/common/settings/font-sizes.ts`):

| Font | Kind | Width of a character | Used for |
|---|---|---|---|
| Inter | Proportional | n/a | All UI text (labels, menus, tabs, buttons) |
| Iosevka (default) | Monospace | 0.5 em | Code and data; fits about 17% more columns |
| Inconsolata | Monospace | 0.5 em | Code and data |
| Noto Sans Mono | Monospace | 0.6 em | Code and data |
| JetBrains Mono | Monospace | 0.6 em | Code and data; the only one with a true italic |
| Fira Code | Monospace | 0.6 em | Code and data; ligatures turned off |
| ZX Spectrum | Monospace | about 1 em | The Spectrum ROM's character set; 122 characters, the rest fall back to Iosevka |
| Consolas (Windows) / Menlo, DejaVu Sans Mono (macOS, Linux) | Monospace, system | 0.55-0.6 em | Code and data |

- Two settings pick from the same list of monospace fonts: the **editor font** (Monaco) and the
  **panel font** (memory, disassembly, registers, watch, breakpoints, output, the status bar's
  values, address inputs). Each has its own size: the editor 12-24 pixels (default 16), the
  panels 10-16 pixels (default 12).
- Every bundled font is under the SIL Open Font License 1.1, except the ZX Spectrum font. The
  current Klive IDE records no source for it.
- The ZX Spectrum font was repaired: its `x` was wider than the other characters.
- Inter uses tabular figures everywhere, so changing numbers do not jitter. Ligatures are off for
  code and data.

What Avalonia offers (checked in the Avalonia 12.2.1 packages):
- Avalonia draws all text itself, with Skia and HarfBuzz, on every platform. A bundled font
  therefore looks the same on macOS, Windows and Linux; only a system font differs.
- `Avalonia.Fonts.Inter` ships Inter as TTF files (Thin to Bold, no italic), registered with
  `WithInterFont()`. Klive does not use it (V10).
- Any other TTF or OTF file can be embedded as an Avalonia resource and used as a font family.
- `FontFeatures` turns OpenType features on and off (tabular figures, no ligatures).
  `FontVariations` exists, but in 12.2.1 a variable font draws only its default instance: the
  `wght` axis has no effect, and a bold weight is a simulated (smeared) bold.
- Two font collections that both hold a family of the same name do not merge their styles: an
  italic of our own cannot be added to `Avalonia.Fonts.Inter`'s Inter.
- No support for WOFF or WOFF2 appears in Avalonia's API, and the current Klive IDE ships its
  fonts only as WOFF2.

The design:
- **V8. All fonts are bundled, and the defaults look the same on every platform.** Inter for the
  UI, Iosevka for the editor and the panels.
- **V9. The bundled monospace fonts can be used everywhere, not only in Monaco.** Monaco and
  Avalonia load the same font files: the WebView from the app's local files (CE3), Avalonia as
  embedded resources. So a panel showing a memory dump and an editor showing the source use the
  same font, at the same width, on every platform.
  - The editor font and the panel font stay two settings, picking from the same list, each with
    its own size, as in the current Klive IDE.
  - The monospace fonts are for code and data only. Menus, tabs, headers, buttons and dialogs use
    Inter.
- **V10. The fonts ship as TTF files**, subset to Latin and Latin Extended as in the current
  Klive IDE, because Avalonia does not read WOFF2. WebViews read TTF too, so one copy of each
  file serves both. A TTF is larger than a WOFF2, roughly twice; the fonts stay a small part of
  the installer.
  - Klive ships Inter itself, from Inter 4.1: Regular, Medium, SemiBold, Bold and Italic, with
    tabular digits built in, so numbers in the UI line up without a font feature.
  - Every font ships as static instances (Regular, Bold, and Italic where the family has one),
    cut from the variable fonts, because Avalonia draws a variable font only at its default
    instance.
  - All fonts sit in one font collection, `fonts:Klive`, which is also the default family.
- **V11. The system fonts (Consolas, Menlo, DejaVu Sans Mono) are dropped.** They are the only
  choices that look different on each platform, and every bundled font is available everywhere.
 
- **V12. Klive draws its own ZX Spectrum font.** A script builds a TTF from the 8 × 8 character
  set in the Spectrum ROM, which Klive ships anyway, so the font has no third-party licence. It
  keeps the current font's role: a monospace choice for the editor and the panels, with Iosevka
  for the characters the ROM does not have. One pixel of the ROM's grid becomes one square
  of the outline, and every character is 8 pixels wide, like the machine's own.
  The current Klive IDE's font cannot be carried over (checked on 2026-12-06):
  - Its file names its source: "ZX-Spectrum", "WhoAmI Design, July'98 --
    www.btinternet.com/~whoami", made with FontMonger. It has no licence text, and the website is
    long gone. Its embedding flags (`fsType` 6) are restrictive.
  - It is not the "ZX Spectrum" font on DaFont (https://www.dafont.com/zx-spectrum.font, by Mark
    sensen, 2019): their outlines, widths and character sets differ. That font's licence, the
    FontStruct Commercial EULA in its download, forbids redistributing and modifying it, so it
    cannot be used either.
  - "The 8bit Font Collection"
    (https://spectrumcomputing.co.uk/entry/25364/ZX-Spectrum/The_8bit_Font_Collection), by Paul
    van der Laan (2007), is 8 × 8 fonts for the Spectrum itself, on a tape file, "Freeware (free
    but copyrighted)". It is not a TTF and not the source of Klive's font.

### Zoom

The current Klive IDE uses the browser's own page zoom: View > Zoom > Actual Size, Zoom In and Zoom
Out, with the usual shortcuts. Each window has its own zoom factor, saved between runs (the IDE
window's and the emulator window's); pop-out windows use the IDE window's factor. Each step is
about 10%. The emulator's picture is not affected, because it fits its panel by itself.

Avalonia has no page zoom. Two ways to build one:
- **Scaling the tokens:** the zoom factor multiplies every font size and every dimension token
  (V3, V7), and controls are laid out at the new sizes. Text is drawn at its real size, so it
  stays sharp. Popups, tooltips and menus are scaled too, because they read the same tokens.
  This works only if nothing uses a literal size, which V1 already requires.
- **A layout transform** at the root of each window (`LayoutTransformControl` with a scale): no
  token work, but popups are separate windows outside that root and need their own transform, and
  custom-drawn views are drawn scaled rather than at their size.

WebViews are not scaled by either; each needs the factor sent to its page.

- **V13. The whole UI can be zoomed**, with View > Zoom > Actual Size, Zoom In and Zoom Out, and
  their shortcuts.
  - One zoom factor for the whole IDE: the main window, every pop-out window, popups, tooltips and
    dialogs. The current Klive IDE's two factors came from its two windows.
  - Steps of 10%, from 50% to 300%.
  - The zoom works by scaling the tokens. The layout transform is the fallback if the prototype
    finds a problem.
  - Editors and other WebView pages get the same factor, through the page protocol (TC5).
  - The emulator's picture is not zoomed; it keeps fitting its area. Its keyboard and status
    information are zoomed like the rest of the UI.
  - The native macOS menu bar is not zoomed: it belongs to the system.
  - The zoom is saved in the user's settings (S2).
  - It is separate from the editor and panel font sizes (V9): those change the text in their own
    area, while the zoom changes everything.
  - **How it works** (step 6's prototype, step 8): the zoom rewrites every dimension token
    (sizes, spacing, insets, radii, font sizes) to its base value times the factor; durations
    stay. Fluent's controls have no size tokens of their own: they inherit the font size of their
    window, which a style takes from a token. A popup does not inherit the window's font size, so
    the same style sets it on every top level and overlay popup host. Fluent fixes the tooltip's
    size, so a style gives it a token too. Fluent's paddings and minimum heights do not zoom; its
    controls grow with their text. The layout transform was not needed.
  - **The minimum window at 300%** (checked by hand): the toolbar and status bar take 186 of the
    768 pixels, so the frame fits. The status bar's two sides meet at 1280 pixels wide and
    overlap at 1024: status bar items need to trim or drop out when space runs short (B2).
  - The minimum window stays 1024 × 768 at every zoom, and the layout minimums of L5
    (128 pixels for side bars, the panel and regions) are not zoomed. At 300% a zoomed side bar
    minimum alone would be 384 pixels, and L5's sum would not fit the window.

## 11. Code editor

- **CE1. The code editor is the Monaco Editor in a WebView.** The project author has already tried
  this successfully.
- **CE2. The editor's colors come from the tokens.** The IDE builds the Monaco theme from the
  current theme and accent, and sends a new one when either changes. The syntax colors are tokens
  too, as in the current Klive IDE.
- **CE3. Monaco ships with the Klive IDE** and loads from local files, so the editor works without
  a network connection.
- **CE4. The file's text is owned by the IDE (C#), not by the WebView.** The WebView shows and
  edits it, and reports changes back. This keeps unsaved text safe when a WebView is reloaded or
  moved to another window, and lets the compilers read the current text. The Monaco prototype
  (TC3) found this to be one of the conditions for the editor to work well.
- **CE5. Editor views stay alive.** Switching tabs does not rebuild a document's view. In the
  prototype, rebuilding the view rebooted Monaco on every tab switch: a blank flash and a lost undo
  history.
- **CE6. IDE shortcuts are forwarded from the editor.** While Monaco has the focus, the WebView gets
  every key first; Cmd+S, for example, reaches only Monaco. The editor page therefore passes the
  IDE's shortcuts (F5, F10, the menu shortcuts) on to the IDE, and keeps the editing keys. The
  keyboard shortcuts plan decides which keys are the IDE's.
- **CE7. The IDE keeps each file's undo history, in the document model (CE4)**, not in Monaco.
  - Every view of a file uses it, so undo in one view of a split editor (C9) undoes the last edit
    to the file, whichever view made it. Each view still has its own cursor and selection.
  - The history does not depend on a WebView, so it survives a WebView being reloaded, moved to a
    pop-out window, or shared between editors (TC5).
  - The editor page hands Undo and Redo to the IDE instead of using Monaco's own history, and
    applies the edits the IDE sends back. The editor-host prototype (TC5) builds this on the same
    message protocol, and checks that typing stays grouped into sensible undo steps.

## 12. Technology

- **TC1. The layout is our own library**, not a docking library. It is built on Avalonia's own
  panels and `GridSplitter`, with our own drag and drop, so it can follow the rules of sections
  1-6 exactly: what may move where (M2-M4), the limit on regions (C1), panel tabs of one to three
  panes (P3), and panes becoming activities (M4). It keeps document views alive (CE5).
- **TC2. Platform:** Avalonia 12 and .NET 10, the versions the prototypes used (Avalonia 12.2.1 in
  `/Users/dotneteer/source/AvaloniaTutorial`).
- **TC3. The WebView is `NativeWebView` from the `Avalonia.Controls.WebView` package.**
  - It uses the operating system's own browser engine: WebView2 on Windows, WKWebView on macOS,
    WebKitGTK on Linux. No browser is bundled, which keeps the installer small.
  - The prototype measured Monaco ready in about 0.2 s, and a call from .NET to the page in about
    5 ms (Avalonia 12.2, .NET 10, macOS; source: `book/21-capstone.md` in the tutorial repository).
  - **To check:** the package's licence, and which system packages Windows and Linux users need
    (the WebView2 runtime, WebKitGTK). The packaging plan must cover them.
- **TC4. Nothing Avalonia draws can appear over a WebView** (the "airspace" limit). The prototype
  confirmed this. Anything that must appear over an editor is either a popup, which Avalonia shows
  as a separate native window, or drawn inside Monaco.
  - Tooltips, menus and other popups are therefore fine.
  - Drop highlights while dragging (M5) are not drawn by the layout itself over an editor region.
    The layout library shows them in a transparent popup over the region, or replaces the
    region's WebViews with a still picture of them during the drag. The editor host prototype
    (TC5) decides which works.
- **TC5. The editor host: a model that can switch WebView strategies and measure them.** A session
  will have a dozen or two dozen editor files open. Which of these uses less memory and works
  better is decided by measuring, not guessing:
  - **one WebView per editor view**;
  - **shared WebViews**, for example one per region, each holding several Monaco editors and
    showing the active one.

  The design keeps the switch between the two as small as possible:
  - **The document model** (CE4) holds the file's text, its version and its change events. It
    knows nothing about WebViews.
  - **An editor view** is what the layout shows in a tab. The layout, the tabs and the rest of the
    IDE only see this abstraction, never a WebView.
  - **A view provider** creates editor views for documents, and is the only part that knows about
    WebViews. Each strategy is one provider: a dedicated-WebView provider and a shared-WebView
    provider. A setting chooses the provider when the IDE starts.
  - **One message protocol between .NET and the editor page**, the same for both providers: open
    and close an editor, apply edits, report changes, set the theme, forward a shortcut. The page
    can hold one editor or several, so both providers use the same page.
  - **A measurement command** opens a given number of files (for example 12 and 24) and reports
    memory and timings: total memory, the WebView engine's own helper processes included (WebView2
    and WKWebView run in separate processes, so the app's own memory alone is misleading), the time
    to open an editor, and the time to switch tabs.

## Not in this plan

- What the panes, documents and panel tabs contain. They come from the inventory's Part 4 in later
  plans.
- The full token values and the theming rules; section 10 only sets the direction.
- The code editor's language features (completion, hover, diagnostics and so on), and how they
  talk to the compilers.
- Localization, settings, and the command system.
- How the emulator runs on background threads. This plan only sets where its picture is shown.
- **Separate plans:**
  - How Start and Debug work, depending on whether a Klive project is open.
  - Keyboard shortcuts: F5, F10 and the other function keys, and which keys reach the machine
    while the emulator has the focus. Several machines use function keys themselves: the
    Commodore 64 has F1-F8, and the current Klive IDE maps the ZX Spectrum Next's hardware buttons
    to F1-F10.

## Steps

The steps build the shell with **fake content**: every document, pane and the emulator is a simple
placeholder that names itself and says in a few lines what it will show when it is built ("The
Breakpoints pane will list the breakpoints of the project: address, condition, hit count."). The
shell around them is real: layout, moving, pop-out windows, menus, themes, zoom and saving.

**Before step 1:** the build plan's foundation steps F1-F4 and the documentation plan's steps 1-2
are done, so every step below lands with CI, kits and documentation checks already running.

**Every step:**
- is one commit on the work branch `dotneteer/aui-prototype`, small enough to review in one
  sitting, and is reviewed before the next step starts. The project author merges the branch into
  `dotneteer/aui` when and how they choose, not after every step;
- adds something that can be seen or tried in the running app;
- comes with its tests: plain unit tests for the models, headless UI tests for the views, a
  rendered-frame test only where the step is about looks;
- updates the documentation it changes (documentation plan, M1): `docs/architecture.md` when a
  part is added, the project's `README.md`, and `.ai/` notes for what an agent must know;
- keeps the kits' smoke test passing.

**Projects.** The steps add these projects to `src/`, each with its `.Tests` project:
`Klive.Theming` (tokens, fonts, zoom), `Klive.Layout` (the layout library, TC1: models and views,
nothing about Klive), `Klive.Shell` (commands, menus, settings, documents, panes, the fakes) and
`Klive.App` (startup and windows). The layout models are plain C# with no Avalonia, so most of the
behavior is tested without a UI.

**Shortcuts.** Commands get placeholder shortcuts from one table; the keyboard shortcuts plan
replaces them.

### Phase 1: style, fonts and the window frame

- [x] **1. Design tokens** (V1-V7).
  - The Layer 1 ramps, Layer 2 semantics and Layer 3 dimensions as Avalonia resource
    dictionaries: one per theme, one swappable dictionary per accent; the shell's sizes as tokens
    (V7).
  - **Tests:** both themes define the same keys; every token used resolves; every accent and theme
    pair meets 4.5:1 for text and 3:1 for indicators and keeps its distance from the status colors
    (V6).
  - As built:
    - `src/Klive.Theming`: `Palette` (layer 1), `SemanticTokens` (layer 2), `Dimensions`
      (layer 3), `TokenKeys`, `ColorMath` (WCAG contrast, CIEDE2000) and `KliveTheme`, which
      installs the tokens: one dictionary with dark and light theme dictionaries, one accent
      dictionary (also dark and light) that `SetAccent` swaps. Color tokens are brushes, named
      like `Klive.Surface.Canvas`. The app starts dark with Sinclair Blue; the main window's
      background, text and font size use tokens.
    - **Layer 1 is not 12-step ramps.** The current Klive IDE's code (`palette.ts`) holds named
      neutral roles (canvas, chrome, panel, raised, overlay, hover, active, selected, three
      borders, four text levels), one solid and one secondary value per accent, and one value per
      status color; its design note's "12-step ramps" describe an earlier stage. Layer 1 carries
      those values over as they are rather than inventing ramps. V3 waits for the project
      author's review of this.
    - **The toolbar is 36, not 38** (45 since the icons plan's I15 enlarged its icons): the current Klive IDE's `dimensions.ts` changed it to 36
      when its toolbar buttons shrank (a 26-pixel button with 3 pixels around it). The splitter
      thickness, 4, is new.
    - **Two light secondary accents are darker** than the current Klive IDE's, which failed
      4.5:1 as text: Ember's #658A00 (4.05:1 on white) is now #5B7C00, Phosphor Green's #6D7A16
      (4.44:1 on the panel) is now #6B7816; hue kept.
    - Tertiary text promises 4.5:1 on the canvas and the panel only, as in the current Klive IDE;
      on the chrome and raised surfaces it is 4.3-4.4:1.
    - Left for the steps that need them: the data-panel, heat-map, ANSI, syntax and keyboard
      colors, the shadows, and the header-band surfaces.
    - Tests: 47 in `tests/Klive.Theming.Tests` (the contrast and ΔE00 checks for all 12 accent
      and theme pairs, the published CIEDE2000 test data, no color written in an `.axaml` file),
      two in `tests/Klive.App.Tests`.
    - The documentation checker learned two things on the way: a dotted name written in the code
      as it is (a resource key) passes, and a bare extension such as `.axaml` is not a path.
- [x] **2. Fonts** (V8-V11).
  - Inter, with its italic; Iosevka, Inconsolata, Noto Sans
    Mono, JetBrains Mono and Fira Code as TTF files, subset by a script in `build/`; one registry
    of the monospace fonts.
  - Check whether Avalonia draws the variable fonts correctly; record the answer in V10.
  - **Tests:** every font loads as a resource; a monospace character measures 0.5 em in Iosevka and
    0.6 em in JetBrains Mono; digits in Inter have equal widths (tabular figures).
  - As built:
    - `build/build-fonts.py` (Python with fonttools) subsets and instances the fonts into
      `src/Klive.Theming/Fonts`: 17 TTF files, 1.8 MB, with each family's OFL licence. Sources:
      Iosevka from the current Klive IDE's fontsource WOFF2 files (its slashed zero, `cv76`,
      built in); Inter 4.1, JetBrains Mono 2.304 and Fira Code 6.2 from their releases;
      Inconsolata and Noto Sans Mono from google/fonts.
    - `KliveFonts` registers the collection (`WithKliveFonts()`, used by the app and the tests),
      makes Inter the default family, and holds the monospace registry: id, name and width.
    - **Avalonia's variable-font check failed** (V10): only static instances ship.
    - **Inter is ours, not `Avalonia.Fonts.Inter`** (V10): its italic could not join that
      package's family, and the package cannot carry tabular digits.
    - **Fira Code is 0.615 em**, not 0.6.
    - Tests: every face loads as itself, not simulated; every monospace font measures its
      registered width; Inter is the default; Inter's digits are equal; every file has a licence.
      The theme tests now run in the headless session too: Avalonia objects made on another test
      thread broke the session's cleanup.
- [x] **3. The window frame** (L1, L5, B1, B2's frame).
  - The main window with a toolbar, a status bar and an empty middle; 1024 × 768 minimum.
  - **Tests (headless):** the window cannot be made smaller than its minimum; the toolbar and
    status bar have their token heights. One rendered-frame test each for light and dark.
  - As built:
    - `MainWindow` is a dock of three parts: `Toolbar` (36) and `StatusBar` (26), both on the
      chrome surface with a subtle border towards the middle, and `Middle`. The status bar has a
      left and a right side (B2). Each part shows a placeholder line in tertiary text.
    - **A new token, `Klive.Inset.Strip`**, a `Thickness` of 8 pixels left and right: the strips'
      padding. A double token cannot set a padding through a dynamic resource.
    - Tests: the minimum size holds when the window asks for less; the strips' bounds match their
      tokens; the status bar's sides sit at the inset. The rendered-frame test reads pixels of the
      strips, their borders and the middle in both themes; it decodes RGBA and BGRA frames, since
      the headless frame's byte order is not fixed.
- [x] **4. Settings storage.**
  - A user settings file with source-generated JSON: theme, accent, zoom, the menu bar mode, and
    later the layout. Unknown or broken values fall back to defaults. Just enough for this plan;
    the Settings dialog is its own plan.
  - **Tests:** save and load round-trip in a temporary folder; a damaged file loads the defaults
    and is not overwritten silently.
  - As built:
    - `src/Klive.Shell` starts here, with its tests. `UserSettings` (theme, accent, zoom in
      percent, the macOS menu bar) and `SettingsStore`; `App` reads the settings at startup and
      applies the theme and accent. Zoom and the menu bar are stored, not used yet.
    - **The file is `~/Klive/klive-preview.settings`**, beside the current Klive IDE's
      `klive.settings` but separate, because the formats differ. `KLIVE_SETTINGS_FILE` overrides it
      with an absolute path, as in the current Klive IDE. The name is to be reviewed when the
      preview ends.
    - Values are camelCase names with kebab-case strings (`"accent": "sinclair-blue"`). Each value
      is read on its own, so one broken value does not reset the others. Comments and trailing
      commas are accepted.
    - **"Not overwritten silently"** means: the next save keeps the damaged file as
      `klive-preview.settings.damaged` (numbered when one exists), and the load result says the
      file was damaged. Showing that to the user waits for a notification surface.
    - Values the file holds that this version does not know are written back unchanged.
    - `.editorconfig` now names constants in PascalCase; private fields keep the `_` prefix.
    - Tests: 20 in `tests/Klive.Shell.Tests` (round-trip, broken values, damaged files and
      backups, unknown values, the path), one in `tests/Klive.App.Tests` (the settings choose the
      theme and accent).

### Phase 2: commands, menus, themes and zoom

- [x] **5. Commands.**
  - A command registry: id, name, icon, shortcut, whether it can run now. Menus, toolbars and tab
    rows show commands from it (K1).
  - **Tests:** registering, running, can-run changes, duplicate ids rejected.
  - As built:
    - In `src/Klive.Shell/Commands`: `Command` (an `ICommand`; `NotifyCanRunChanged` when its
      can-run check may answer differently), `CommandRegistry` (by id, in registration order,
      duplicates rejected, `BindShortcuts`), `Shortcuts` (the one table) and `CommandIds`.
    - The command gets its shortcut from the table when it is registered; it does not name one
      itself. `Cmd` in the table means the platform's command key.
    - **To try it:** the first real command, View › Toggle Full Screen, with the current Klive
      IDE's Ctrl+Shift+F9. `App` registers it; creating the main window binds the shortcuts, so
      it works with no menu yet. Full screen goes back to the state the window had before.
    - Icons are names for now; the icon set comes with the toolbar. *(It came with the icons plan (`ICONS_PLAN.md`).)*
    - Tests: 12 in `tests/Klive.Shell.Tests`, two in `tests/Klive.App.Tests` (the command is
      registered with its shortcut; pressing it toggles full screen and back).
- [x] **6. Menus** (B3-B6).
  - The first menu structure of B6, built from the command registry, holding only the items that
    work by now: About (a fake About dialog), Quit or Exit, Settings (opens a small dialog with
    theme, accent, zoom and the menu bar mode), Klive IDE Home Page, Welcome Screen (opens a fake
    Welcome document once documents exist). Other items join with their steps.
  - Native menu on macOS, in-window menu bar on Windows and Linux, and the setting that switches
    macOS to the in-window bar.
  - Answer B3's open checks (switching while running, Windows and Linux behavior, changing items
    after startup, shortcuts while the menu is closed) and record them in B3.
  - **Tests:** the menu model holds the B6 items in order, per platform; headless: with native
    menus off, the in-window bar shows and its items run their commands. The native macOS menu is
    checked by hand, with the list of checks in the step's pull request.
  - As built:
    - `src/Klive.Shell/Menus`: `MenuStructure` writes B6 once, for the native macOS bar and for
      the in-window bar, with every item's command id (`CommandIds` names them all). A menu
      shows only the commands registered so far; separators and menus left empty disappear.
      `MenuBars` makes Avalonia's in-window `Menu` or macOS's `NativeMenu` from it.
    - Working items: About Klive IDE (a fake dialog with the version and platform), Settings...
      (a small dialog: theme, accent, zoom, and on macOS the menu bar; theme and accent apply at
      once and everything is saved), Quit or Exit, Toggle Full Screen, Klive IDE Home Page.
      Welcome Screen waits for documents.
    - The menu bar is fixed at startup: `Program` reads the settings before the platform starts.
    - Shortcuts: Cmd+, for Settings and Cmd+Q for Quit, on macOS only. The table now gives each
      shortcut per platform.
    - A new token, `Klive.Inset.Dialog` (24 pixels), pads the dialogs. The dialogs use Fluent's
      controls as they are; restyling them waits for the Settings dialog's plan.
    - B3's checks are answered in B3 above.
    - Tests: 6 more in `tests/Klive.Shell.Tests` (the B6 order per bar, registered commands only,
      separators, shortcuts), 6 more in `tests/Klive.App.Tests` (the in-window bar and an item
      running its command, the native menus, the dialogs).
- [x] **7. Theme and accent switching** (V2).
  - View > Switch to Light/Dark Theme; the accent from the Settings dialog; both apply at once,
    with no restart, and are saved.
  - **Tests:** switching swaps the resource dictionaries and a control's brush changes; the
    setting is saved. Rendered frames: one per accent in dark.
  - As built:
    - View › Switch to Light Theme / Switch to Dark Theme (`view.toggleTheme`, no shortcut, as in
      the current Klive IDE). Its name says what it will do; `Command.Rename` changes it, and
      both menu bars follow.
    - `App.ChangeSettings` applies and saves; the theme command and the Settings dialog both use
      it. Nothing needs a restart but the menu bar.
    - **Fluent's accent follows ours:** the accent dictionary also sets Fluent's
      `SystemAccentColor` and its three lighter and three darker steps, so Fluent's controls
      (selections, focus borders) use the Klive accent instead of the system's.
    - Nothing in the shell shows the accent yet; it appears in Fluent's controls and, later, in
      the tabs and the activity bar.
    - Checked by hand on macOS: the native item switches the theme at once, renames itself, and
      the setting is saved.
    - **Changed later, at the project author's request:** View › Theme, a submenu, replaced
      Switch to Light/Dark Theme. It lists every accent in dark, a separator, then every accent in
      light (`view.theme.<theme>.<accent>`, from `CommandIds.ThemeWithAccent`), the current pair
      checked. The theme and the accent left the Settings dialog.
    - Tests: one in `tests/Klive.Shell.Tests` (renaming), three in `tests/Klive.App.Tests`
      (switching changes a brush and renames the in-window item; an accent switch swaps the
      dictionary and Fluent's accent; both are saved), and six rendered frames, one per accent in
      dark, switched while the window is open.
- [x] **8. Zoom** (V13).
  - View > Zoom > Actual Size, Zoom In, Zoom Out: 10% steps from 50% to 300%, by scaling the
    tokens; popups and dialogs follow; saved in the settings.
  - Check that the minimum window sizes still make sense at 300%; record the answer in V13.
  - **Tests:** the factor stays within its range; at 150% every size and font token is 1.5 times
    its base; a popup's text grows with the window's.
  - As built:
    - `KliveTheme.SetZoom` rewrites the dimension tokens from `Dimensions.Scaled`; the app sets
      it from the zoom setting in `App.Apply`. A style in `src/Klive.App/App.axaml` gives every
      top level, overlay popup host and tooltip a font size token, so Fluent's controls zoom too.
    - View › Zoom › Actual Size, Zoom In, Zoom Out with Cmd+0, Cmd+= and Cmd+- (Ctrl on Windows
      and Linux), as in the current Klive IDE. Each command can run only when it would change
      something. The Settings dialog's zoom applies at once too. All are saved.
    - **Changed later, at the project author's request:** View › Zoom also lists the zoom levels
      of `UserSettings.ZoomLevels` (50%, 60%, 75%, 90%, 100%, 110%, 150%, 175% and 200%;
      `view.zoom.<percent>`), the current one checked. 75% and 175% are off the 10% steps: they
      are valid zooms too, and Zoom In and Zoom Out go from them to the next step (75% to 80% or
      70%). Zoom In still reaches 300%. The zoom left the Settings dialog, which
      keeps only the macOS menu bar; Settings is registered on macOS only.
    - V13 records how the zoom works and the 300% check; its one *Proposed* item, the unzoomed
      minimums, was confirmed when the plan closed.
    - Checked by hand on macOS: five Zoom In steps reach 150% at once; the Settings dialog opens
      at 150%, Fluent's controls included; the setting is saved; 300% from the settings file.
    - Tests: three in `tests/Klive.Theming.Tests` (every token at 150%, base values untouched, a
      bound size follows), one in `tests/Klive.Shell.Tests` (the steps and the range), four in
      `tests/Klive.App.Tests` (the commands and their limits, can-run changes, saving, and the
      window's, a menu item's, a popup's and a tooltip's text growing).

### Phase 3: the layout

- [x] **9. The layout model** (L1-L9, TC1).
  - Plain C# in `Klive.Layout`: the activity bar, the two side bars, the middle column with the
    main content area and the panel; sizes, visibility, which side the primary side bar is on, the
    panel's position and maximized state.
  - **Tests:** minimum sizes (L5), snapping closed below half the minimum and reopening at the
    minimum (L6), the shrink and grow order (L7), moving the primary side bar to the right also
    moves the activity bar and the secondary side bar (L3).
  - As built:
    - `src/Klive.Layout`, a new library with no Avalonia in it yet. `WindowLayout` covers the
      space between the toolbar and the status bar; `Columns` and `Rows` give what is shown, in
      order and with sizes; `Drag`, `Resize`, `SetVisible`, `Toggle`, `MaximizePanel` and
      `RestorePanel` change it; `Changed` tells the views.
    - Choices the rules left open: the side bars start at 256 pixels and the panel at 200 (step
      10 changed this to the current Klive IDE's 25% and 33%); past the main content area's minimum the
      side bars shrink in proportion to what each has above its minimum; a hidden part keeps its
      size and shows again at it; a maximized panel stays maximized while hidden; dragging the
      panel's splitter ends its maximized state; splitters take no space in the model.
    - The activity bar's width is given by the view, because it follows the zoom; the L5
      minimums are not zoomed (V13, confirmed at step 28).
    - Tests: 19 in `tests/Klive.Layout.Tests`, among them the four the step names, every part at
      its minimum fitting the minimum window at 300%, and showing a side bar that does not fit.
- [x] **10. The layout view** (L2, L4, L8, L9).
  - Avalonia views over the model, with splitters; View > Toolbar, Status Bar, Primary Side Bar,
    Secondary Side Bar and Panel; maximizing the panel and moving it above the main content area.
  - **Tests (headless):** dragging a splitter with simulated mouse input resizes and snaps;
    the View commands show and hide each part; resizing the window keeps the L7 order.
  - As built:
    - `LayoutHost` and `LayoutSplitter` in `src/Klive.Layout/Views`: our own control with five
      slots and our own splitters, not a `Grid` with `GridSplitter`s, because the model decides
      every size (snapping, L7) and a `GridSplitter` would fight it. TC1 still holds: Avalonia's
      own layout, no docking library.
    - The side bars start at 25% of the width and the panel at 33% of the height, as in the
      current Klive IDE's settings; sizes stay whole pixels.
    - View › Toolbar, Status Bar, Primary Side Bar, Secondary Side Bar and Panel are check-mark
      items (the current Klive IDE's are too), with `IsCheckedWhen` on `Command`. Shortcuts,
      VS Code's: Cmd+B, Cmd+Alt+B (Option on macOS), Cmd+J; none for the toolbar and status bar,
      as today. A splitter drag that hides a part clears its check mark.
    - Maximize Panel / Restore Panel and Move Panel Above / Below are commands
      (`view.togglePanelMaximized`, `view.togglePanelPosition`) with no menu item, since B6 lists
      none; two buttons on the fake panel run them until its tab row arrives.
    - What the View commands change is not saved yet; saving the layout is phase 8.
    - Checked by hand on macOS (AOT build): dragging the primary side bar's splitter resizes it
      and, far enough, snaps it closed; Maximize, Restore and Move Panel Above work; View ›
      Secondary Side Bar and Status Bar work from the native menu. The 4-pixel splitter is
      narrow to grab; a wider grab area is a choice for review.
    - Tests: 12 in `tests/Klive.App.Tests/LayoutViewTests.cs` (the parts' places, splitter drags
      with simulated mouse input on both sides, the View commands and their check marks, the
      shortcuts, the panel's commands, shrinking and growing the window), one model test for
      whole pixels, one for a command's check mark.
- [x] **11. Activities and side bar panes with fakes** (P1, P2, P4, K3).
  - Fake panes for the current Klive IDE's activities (for example Explorer, Debug with
    Breakpoints, Watch, Call Stack, Machine Info), each with one or two fake commands; the activity
    bar selects the primary side bar's activity; clicking the shown activity's icon hides the side
    bar (L8); a fake badge; the secondary side bar with fixed fake panes.
  - Pane headers collapse and expand; their commands show on hover; expanded panes are stacked
    with splitters.
  - **Tests:** the model keeps at most eight panes per activity and in the secondary side bar
    (P1); headless: clicking a header collapses it, hovering shows its commands, selecting an
    activity swaps the side bar's panes.
  - As built:
    - In `src/Klive.Layout`: the model (`Pane`, `PaneGroup`, `Activity`, `ActivityBarModel`) and
      the views (`ActivityBarView`, `SideBarView`, `PaneGroupView`, `PaneHeader`).
      `LayoutSplitter` now reports how far it moved, so the pane splitters reuse it.
    - A pane's commands are `PaneCommand`s (a name, an icon, an `ICommand`), so `Klive.Layout`
      stays free of `Klive.Shell`; `Klive.Shell` references `Klive.Layout` and holds the fakes
      (`Fakes/FakePanes`): Explorer, Debug, Machine Info, Scripting and Testing with the current
      Klive IDE's panes; Debug's badge counts fake breakpoints; the secondary side bar has
      Outline and Notes.
    - No icon set yet (it comes with the toolbar): activities show two-letter marks and pane
      commands a symbol (+, ×, ↻, ▶, −), with their names as tooltips. *(Replaced by Lucide icons
      in the icons plan (`ICONS_PLAN.md`).)*
    - Choices the rules left open: an expanded pane's content stops at 64 pixels when a splitter
      is dragged; a splitter sits only between two neighboring expanded panes; the selected
      activity's marker is a 2-pixel accent line on the window's edge, which moves with the
      activity bar (new tokens `Klive.Indicator.Left/Right`, and `Klive.Inset.Badge`).
    - Checked by hand on macOS (AOT build): the activity bar with the Debug badge; selecting
      Debug swaps the panes; Breakpoints and Call Stack share the height with a splitter between
      them. Hovering a header was checked headless only: the test tool cannot move the mouse
      over a window in the background.
    - Tests: 9 model tests in `tests/Klive.Layout.Tests/PaneGroupTests.cs` (eight panes at most,
      arranging, whole pixels, splitters and their minimum, activity clicks, badges); 10
      headless in `tests/Klive.App.Tests/SideBarViewTests.cs` (activities, swapping panes,
      hiding by the shown icon, badges, collapsing headers, commands on hover, a command not
      collapsing its pane, dragging a pane splitter, the secondary side bar, the marker's side).
- [x] **12. Panel tabs with fakes** (P3, P4, K3, K4).
  - Fake Output and Commands panes, and a fake tab holding three panes side by side; headers only
    in tabs with several panes; a single pane's commands in the tab row.
  - **Tests:** a panel tab holds one to three panes; headless: the tab row shows the active
    single pane's commands and changes them when another tab is selected.
  - As built:
    - In `src/Klive.Layout`: `PanelTab` and `PanelModel`, and the views `PanelView` and
      `PanelTabView`. A tab's view is kept while another tab is shown, so nothing is re-parented.
    - Fakes: Output (Clear, Scroll Lock) and Commands (Clear History), as in the current Klive
      IDE, and Machine Log with Events, Ports and Interrupts side by side.
    - The panel's Maximize/Restore and Move Above/Below commands moved from the fake buttons to the
      tab row's right end, after the tab's own commands and set apart from them, as symbols
      (▲ ▼ ↑ ↓) with their names as tooltips until the icon set arrives (the icons plan (`ICONS_PLAN.md`)). A new token,
      `Klive.Indicator.Bottom`, marks the selected tab.
    - A tab with one pane takes the pane's name; a tab with several has its own. A tab keeps at
      least one pane: emptying a tab removes it, which comes with moving panes (M8).
    - A panel pane stops at 128 pixels wide when a splitter is dragged.
    - Checked by hand on macOS (AOT build): the tab row with Output selected and its commands;
      Machine Log's three panes with their headers and commands.
    - Tests: 4 model tests in `tests/Klive.Layout.Tests/PanelTabTests.cs` (one to three panes,
      single-pane names and commands, side by side and splitters, the selected tab); 5 headless
      in `tests/Klive.App.Tests/PanelViewTests.cs` (the tabs, the tab row's commands following
      the selected tab, headers only with several panes, a splitter drag, the panel's commands).
- [x] **13. Hiding panes and Reset Layout** (P5, P6).
  - Hide from a pane's context menu, bring back from a list of all panes; View > Reset Layout.
  - **Tests:** a pane is in exactly one place after every operation; Reset Layout restores the
    built-in arrangement and shows hidden built-in panes.
  - As built:
    - In `src/Klive.Layout`: `PaneArrangement`, which records the built-in arrangement and hides,
      shows and resets; and `Views/PaneMenus`, the context menus, built each time they open.
    - Hide: a pane header's menu, and a single-pane tab's button's menu (the tab stands for its
      pane, P4), offer "Hide <pane>". The list of all panes is in every such menu and on the
      activity bar, a side bar's title row and the panel's tab row: each pane, grouped by where it
      starts, checked while shown; choosing it hides or shows it.
    - Choices the rules left open: a pane shown again goes back where it started, among the
      panes still there, in the built-in order; an activity or tab left empty goes (M8) and comes
      back with its pane. Reset Layout restores the panes, activities, tabs and expanded states,
      not the side bars' and panel's sizes or visibility; the selected activity and tab stay.
    - The activity bar and the panel now drop the button and view of an activity or tab that
      goes, and keep the model's order. A dropped tab view lets go of its panes' content first,
      the same trap as step 11's crash.
    - Checked by hand on macOS (AOT build): View › Reset Layout. Right-click menus were checked
      headless only: the test tool cannot open a context menu in a window in the background.
    - Tests: 4 model tests in `tests/Klive.Layout.Tests/PaneArrangementTests.cs` (the list of
      panes, hide and show with one place per pane, empty activities and tabs going and coming
      back, Reset Layout); 4 headless in `tests/Klive.App.Tests/PaneMenuTests.cs` (a header's
      menu hides and checks, the list brings back an activity in place, a single-pane tab comes
      back showing the same content, View › Reset Layout).

### Phase 4: documents and regions

- [x] **14. Regions and fake documents** (C1, C4, C5, C6).
  - The main content area with one region and its tab row: name, icon, unsaved marker, close
    button, scrolling and a list of the region's documents.
  - Fake documents: a Welcome document, and fake viewers (memory, disassembly) opened from fake
    commands of the fake panes. The active region (C6); temporary tabs in italics (C5).
  - **Tests:** opening goes into the active region; a single-click open replaces the temporary
    tab, editing or double-clicking makes it permanent; headless: the tab row shows the markers
    and the overflow list.
  - As built:
    - In `src/Klive.Layout`: the model (`Document`, `Region`, `DocumentArea`) and the views
      (`DocumentAreaView`, `RegionView`). Until step 16 the area has one region; the views
      already show several side by side, and the model tests add a second one internally.
    - Fakes (`Klive.Shell`'s `FakeDocuments`): Welcome, opened at start; Memory and Disassembly,
      opened by Z80 CPU's new Show Memory and Show Disassembly commands; three project files in
      the Klive Project pane, which open temporary on a click and permanent on a double click.
      A file's Make a Change command shows the unsaved marker and makes the tab permanent; Save
      clears the marker.
    - Choices the rules left open, as in the current Klive IDE: a temporary opening takes the
      temporary tab's place, any other goes to the end; closing the active document activates
      the one active before it. Opening a document of an id that is open brings it to the front
      (C10), which step 15 refines for code editors.
    - Looks: the tab row is the panel surface at `Klive.Strip.DocumentHeader`; the active tab
      is on the canvas with a bottom line, the accent in the active region and a strong border
      elsewhere; the unsaved marker (●) sits before the close button (×). Icons are symbols
      until the icon set arrives (the icons plan (`ICONS_PLAN.md`)). The row's right end has the active document's commands and a
      ⌄ button whose menu lists the region's documents.
    - Checked by hand on macOS (AOT build): Welcome at start; a click on a file opens it in
      italics and the next click replaces it; Make a Change shows the marker and turns the tab
      upright. The viewers' commands and the overflow were checked headless only: the commands
      show on hover, which the test tool cannot do in a window in the background.
    - Tests: 5 model tests in `tests/Klive.Layout.Tests/DocumentAreaTests.cs` (the active region
      and C10, replacing the temporary tab, making it permanent, closing, changes reaching the
      region); 6 headless in `tests/Klive.App.Tests/DocumentViewTests.cs` (Welcome's tab,
      temporary tabs from the tree, double clicks, the tab row's commands and the unsaved
      marker, the viewers, scrolling and the document list). The frame test now samples the
      tab row and the document.
- [x] **15. The fake code editor** (CE4, CE7, C10).
  - File > Open File... opens a file in a fake code editor: a plain text box over the document
    model, which holds the text, the unsaved state and the undo history (CE7). The text box says
    the real editor (Monaco) comes later. Edit > Undo and Redo act on the model. Saving writes the
    file.
  - **Tests:** the document model's edits, undo grouping and redo; opening a file that is open
    brings its tab to the front; saving clears the unsaved marker; closing a changed file asks
    first.
  - As built:
    - In `src/Klive.Shell/Documents`: `TextBuffer` (the text, the unsaved state and the undo
      history), `FakeCodeEditor` (a text box with its own undo off, over a buffer) and
      `CodeFiles` (opening, saving, undo and redo, the question before closing). In
      `Klive.Layout`: `Document.ConfirmClose`, `Region.RequestCloseAsync`, which the tab's close
      button calls, and `DocumentArea.DocumentsChanged`. In `Klive.App`: `SaveChangesWindow`.
    - Undo grouping: typing joins a step while it goes on where the last character went, and so
      does deleting backwards or forwards; a new line, a paste, a jump elsewhere, a save or an
      undo starts a new step. Undoing back to the saved text clears the unsaved marker. The
      text box reports its whole text; the buffer turns it into the edit that ends at the caret.
    - Commands: File › Open File... (Cmd+O, a file picker, several files at once); Edit › Undo
      (Cmd+Z) and Redo (Cmd+Shift+Z on macOS, Ctrl+Y elsewhere), shown on macOS only, as the
      Edit menu is (B6); a new Save command (Cmd+S) in no menu, as in the current Klive IDE, and
      a Save icon in the tab row. They act on the active document's file and are disabled for
      other documents. The Edit menu shows only Undo and Redo until Cut, Copy and the rest are
      registered.
    - The question before closing: "Do you want to save the changes you made to <file>?" with
      Save, Don't Save and Cancel. Don't Save drops the changes; the file is read again when it
      opens next.
    - The fake project files of step 14 stay fakes; Open File opens real files.
    - Saves of one file wait for each other, and an edit made while the file is being written
      leaves the marker on. The Save command writes in the background, so a test of it waits for
      the marker to go before reading the file: on Windows the file is locked while it is written.
    - Checked by hand on macOS (AOT build): File › Open File... shows the system's file picker.
      The test tool cannot type into it in the background, so the editor itself was checked
      with a headless rendering: the note line, the text on the document surface in the
      monospace font, and the unsaved marker after typing.
    - Tests: 10 model tests in `tests/Klive.Shell.Tests/TextBufferTests.cs` (edits, typing and
      deleting steps, redo, the unsaved state, turning a whole text into an edit); 1 more in
      `tests/Klive.Layout.Tests/DocumentAreaTests.cs` (closing asks the document); 6 headless
      in `tests/Klive.App.Tests/CodeEditorTests.cs` (an open file comes to the front, typing and
      Undo/Redo, saving, and the question before closing with each answer). The native menu
      test now expects File and Edit.
- [x] **16. Splitting regions** (C1, C7, C8).
  - Split Left, Right, Up and Down from the tab's context menu; regions disappear when their last
    document closes; the last region stays.
  - **Tests (mostly the model):** the three-region rule along any straight line (C1), including the
    example of three regions in the left column and one in the right; closing documents removes
    regions and gives their space to the neighbors.
  - As built:
    - In `src/Klive.Layout`: `RegionTree.cs` (`RegionNode`, `RegionSplit`, `SplitSide`, the
      slots and edges); `DocumentArea` holds the tree, splits, removes empty regions, arranges
      and moves edges. `DocumentAreaView` now places the regions itself, with a splitter over
      each edge, as `PanelTabView` does; `RegionView` gives each tab its context menu.
    - Choices the rules left open:
      - Split moves the document into the new region; the region split must keep another
        document, so a region's only document cannot be split (step 17 lets a code editor be
        shown twice instead). The new region takes half of its neighbor's space and becomes
        active.
      - The three-region rule is counted on the tree, not on the pixels: a line crosses every
        child of a split across it and one child of a split along it. So it holds wherever the
        splitters are dragged. It refuses some layouts whose splitters happen to line up, such as
        two rows of two regions each with a region split down on the left above and on the
        right below; those would cross four regions once the splitters stand apart.
      - A closed region's space goes to its siblings in proportion to theirs; a split left with
        one child gives way to it, and a row inside a row (or column in a column) joins it. The
        region active before it becomes active.
      - An edge stops at `MinimumRegionSize` (128 pixels) for each region across on its side.
      - The tab menu holds only the four Split items for now; step 18 adds the rest of C8.
    - Checked headless only, with a rendering of a split layout (Welcome on the left, Memory
      above Disassembly on the right, the active region's tab with the accent): the test tool
      cannot open a context menu in a window in the background.
    - Tests: 6 model tests in `tests/Klive.Layout.Tests/RegionTreeTests.cs` (splitting to each
      side, the plan's example, the rule wherever the splitters are, removing regions and
      giving their space, collapsing splits and keeping the last region, whole pixels and edge
      minimums); 5 headless in `tests/Klive.App.Tests/RegionSplitTests.cs` (the tab menu,
      Split Right, activating a region by a click, closing a region's last document, dragging
      a splitter). The first test of `DocumentAreaTests` now makes its second region by a
      split.
- [x] **17. Split code editor** (C9, C10).
  - A fake code editor can be split into a second region; both views show the same document.
  - **Tests:** an edit in one view shows in the other; undo in either view undoes the file's last
    edit; each view keeps its own caret; closing one view keeps the file open; any other kind of
    document is never shown twice.
  - As built:
    - In `Klive.Layout`: `Document.CreateView`. `DocumentArea.Split` keeps a document that has
      it and opens a second view in the new region; any other document moves (C10). A code
      editor can therefore be split when it is its region's only tab.
    - In `Klive.Shell`: each view of a file is its own `Document` and `FakeCodeEditor` over the
      file's one `TextBuffer`, with the same id, so opening the file brings a view to the front.
      `CodeFiles.ViewsOf` lists a file's open views; closing one view loses nothing and does not
      ask, only the last one does. Splitting a temporary tab makes it permanent.
    - Carets: the view with the focus, where Undo or Redo was asked for, puts its caret after
      the change; any other view keeps its caret where its text is (`CaretAfter`). Scroll
      position and folding come with the real editor.
    - The fake project files of step 14 are still not code editors, so they move like any other
      document.
    - Checked headless only: File › Open File... needs the system's file picker, which the test
      tool cannot type into in the background.
    - Tests: 1 model test in `tests/Klive.Layout.Tests/RegionTreeTests.cs` (a second view versus
      moving); 7 cases in `tests/Klive.Shell.Tests/FakeCodeEditorTests.cs` (a caret after an
      edit elsewhere); 3 headless in `tests/Klive.App.Tests/CodeEditorTests.cs` (a lone file
      splits and edits show in both views, Undo across views with each view's caret, closing
      one view and asking only for the last).
- [x] **18. The tab context menu** (C8).
  - Close, Close Others, Close to the Right, Close All; Move to another region; Pop Out comes in
    step 23.
  - **Tests:** each command on the model, including the unsaved-changes question.
  - As built:
    - The menu: Close, Close Others, Close to the Right, Close All; Split Left, Right, Up, Down;
      Move to Previous Region, Move to Next Region (the current Klive IDE's previous and next
      editor area, in "left to right, top to bottom" order). Items that cannot act are disabled.
    - In `Klive.Layout`: `Region.CloseOthersAsync`, `CloseToTheRightAsync`, `CloseAllAsync`;
      `DocumentArea.Move` and `RegionNextTo`.
    - Choices the rules left open:
      - Closing several documents asks about each changed one in turn; Cancel keeps that one
        and stops, leaving the rest open, as the documents before it are already closed.
      - Close All in a split region removes the region (C7); in the last region it stays, empty.
      - A moved document becomes permanent, so it never replaces the target's temporary tab,
        and its new region becomes active. A code view moved where another view of its file is
        shown closes, and that view comes to the front (C9, C10).
    - Checked headless only: the test tool cannot open a context menu in a window in the
      background.
    - Tests: 4 model tests in `tests/Klive.Layout.Tests/TabCommandTests.cs` (closing with
      questions and stopping, Close All removing a split region, moving and the regions next to
      each other, moving a code view onto another view); 1 headless in
      `tests/Klive.App.Tests/RegionSplitTests.cs` (the menu's items, Close to the Right, Move to
      Next Region showing the content) and 1 in `tests/Klive.App.Tests/CodeEditorTests.cs`
      (Close Others asking about a changed file and stopping).
- [x] **19. The status bar** (B2).
  - Fake items: the machine's state and the build result on the left, the fake code editor's line
    and column on the right; its context menu hides and shows items.
  - **Tests:** the right side follows the active document; hidden items stay hidden after a
    restart.
  - As built:
    - In `Klive.Layout`: `StatusBarItem` (an id, a menu name, a text that can change),
      `StatusBarModel` (the IDE's items on the left, the active document's `StatusItems` on the
      right, hidden items by id) and `StatusBarView`. In `Klive.Shell`: `FakeStatusItems`
      ("Machine: stopped", "Build: not built yet") and `FakeCodeEditor.Position` ("Ln 2, Col 3").
    - The hidden items are a user setting, `hiddenStatusBarItems`, a list of ids; `App` saves it
      when the menu hides or shows an item. `UserSettings` compares the list by its items.
    - Choices the rules left open:
      - The context menu lists the items on the bar now: the IDE's, a separator, the active
        document's. An item hidden by id stays hidden while it is not on the bar, so hiding a
        code editor's line and column hides it in every code editor.
      - Each code editor view has its own item, since each view keeps its own caret (C9).
      - The items do not trim or drop out yet when space runs short (the note on the minimum window at
        300% zoom): the real items come with the emulator and the build.
    - Checked with a headless rendering: the two fake items on the left and the line and column
      on the right. The context menu is checked by headless tests.
    - Tests: 3 model tests in `tests/Klive.Layout.Tests/StatusBarTests.cs`; 3 headless and 6
      cases in `tests/Klive.App.Tests/StatusBarViewTests.cs` (the right side following the active
      document and the caret, hiding and showing from the menu surviving a restart, a document's
      hidden item staying hidden in another file, line and column); the settings round trip and
      the broken-value test in `tests/Klive.Shell.Tests/SettingsStoreTests.cs` cover the new value.

### Phase 5: the fake emulator

- [x] **20. The emulator document** (C2, C3, EM1, EM4, EM8-EM11).
  - A fake emulator: a dark area with "the machine's picture will be here", a fake frame counter
    that counts while the fake machine runs, a fake virtual keyboard, media strip and status
    information (EM11), and the emulator's controls on the main toolbar (Start, Pause, Stop,
    Restart, Step and so on) changing the fake machine's state.
  - It is always open: no close button, untouched by Close Others and Close All (EM1); opening it
    again brings it to the front (C3).
  - It shows the last key it received, only while its tab has the keyboard focus (EM8); Start
    focuses it (EM9); the counter keeps counting while another tab is in front, while drawing
    stops (EM10).
  - **Tests:** the model's state changes from the toolbar commands; headless: keys reach it only
    with the focus; closing commands leave it open; drawing stops and the count goes on behind
    another tab.
  - As built:
    - In `Klive.Layout`: `Document.CanClose`. In `Klive.Shell`: `FakeMachine` and
      `FakeEmulator`; the status bar's machine state follows the machine. In `Klive.App`: the
      machine's commands, the toolbar's buttons, a 20-millisecond clock and `FocusEmulator`.
    - The toolbar has the current Klive IDE's execution controls: Run Machine and Debug Machine
      (Continue and Continue Debugging while paused), Pause, Stop, Restart, Step Into, Step Over
      and Step Out, with its shortcuts (F5, Ctrl+F5, Shift+F5, F4, Shift+F4, F10, and F12 and
      Shift+F12 on macOS, F11 and Shift+F11 elsewhere). The buttons show symbols until the icon
      set arrives (the icons plan (`ICONS_PLAN.md`)). The current Klive IDE's split buttons (Run or Debug), its step-mode and
      history buttons and the emulator toolbar's toggles come with their features.
    - New tokens: `Klive.Device.Text` (text on the bezel and the keyboard, 4.5:1 on both),
      `Klive.Inset.Stage` (around the screen) and `Klive.Size.Keyboard` (the fake keyboard).
    - Choices the rules left open:
      - The emulator is the first tab at start, with Welcome in front of it.
      - Clicking the emulator's screen gives it the keyboard; clicking its tab does not, so a
        key pressed after choosing the tab still goes nowhere. Run, Debug, Continue and Restart
        focus it (EM9). The setting that turns this off comes with the Settings plan.
      - The emulator does not mark keys handled, so the IDE's shortcuts (F5 and so on) work
        while it has the focus.
      - "Drawing" is counted: the fake draws a frame only while it is in the window and shown.
    - Checked by hand (macOS 26, AOT build): Run brings the emulator to the front with the
      keyboard, the frame counter counts, counts on behind Welcome and shows the new count when
      the tab comes back, a key shows on the screen after a click on it, and the toolbar's
      buttons enable and disable with the state.
    - Tests: 2 model tests in `tests/Klive.Layout.Tests/UncloseableDocumentTests.cs`, 2 in
      `tests/Klive.Shell.Tests/FakeMachineTests.cs`, 5 headless in
      `tests/Klive.App.Tests/EmulatorTests.cs` (the toolbar's controls and Run's focus, keys only
      with the focus, closing commands and opening again, drawing behind another tab, the
      keyboard and status toggles), 1 in `tests/Klive.Theming.Tests/TokenTests.cs` (device text
      contrast). Tests that counted the starting region's tabs now count the emulator too.

### Phase 6: drag and drop

- [x] **21. Moving documents** (M1, M2, M4, M5).
  - Drag a tab within its tab row, to another region, or to a region's edge to make a new region
    within the C1 limit; drop highlights; the context menu's Move offers the same moves.
  - **Tests:** the model accepts and refuses each move of the M4 table; headless: a simulated drag
    reorders and moves tabs, and a refused target shows no highlight.
  - As built:
    - In `Klive.Layout`: `DocumentDrop` (`DropOnTabRow`, `DropOnRegion`, `DropOnEdge`),
      `DocumentArea.CanDrop` and `Drop`, `Region.Reorder`; `DocumentAreaView` runs the drag and
      shows `DropHighlight`. Our own drag (TC1), with the mouse, not the system's drag and drop.
    - A drag starts after 4 pixels; a shorter move is a click. On a tab row the tab goes before
      the tab whose middle is right of the mouse; within a quarter of a region's width or height
      from an edge it goes to a new region on that side; elsewhere into the region.
    - Highlights: a bar as thick as a splitter on a tab row, in the solid accent; the region's
      body, or the half toward the edge, in the subtle accent with a hairline border.
    - A tab row whose tabs do not fit: a dragged tab held within a row's height of either end
      scrolls the row 8 pixels every 20 ms, so every place in it can be reached; the insert bar
      stays where the tabs show. A tab that becomes active and is cut at either end is scrolled
      just enough to show it whole (C4); the scroll is set from the tab's place after layout,
      not with `BringIntoView`.
    - As in the current Klive IDE, an overflowing tab row has a thin scroll bar over the tabs'
      bottom, shown only while the mouse is over the row (at once: the current Klive IDE's fade is
      left for when the shell gets transitions), and the mouse wheel scrolls it sideways, either way it turns. New tokens:
      `Klive.Size.ScrollBarThin` (10, the track) and `Klive.Inset.ScrollBar` (2, around the handle);
      the handle uses `Klive.Text.Disabled`, `Tertiary` on hover and `Secondary` while dragged.
    - Choices the rules left open:
      - Dropping on its own region's edge is Split (M1), so a code editor gets a second view;
        dropping on another region's edge moves the document.
      - A region the drag empties goes (C7), and the C1 count leaves it out, so a lone document
        can move to the edge of another column when there are already three.
      - Reordering keeps a temporary tab temporary; moving to another region makes it
        permanent, as Move does.
      - The context menu got Move Tab Left and Move Tab Right for reordering. Moving to the
        edge of another region is drag only: the menu's Splits make regions beside the
        document's own region.
      - The highlight is drawn by the layout. Over a WebView it will need TC4's popup or still
        picture, which comes with the editor host.
    - Checked by hand (macOS 26, AOT build): dragging Welcome to the right edge made a region on
      the right. The highlights were checked in headless renderings: the tool cannot pause a drag.
    - Tests: 4 model tests in `tests/Klive.Layout.Tests/DocumentDropTests.cs` (reordering, moving
      into another region's tab row or middle, edges within C1 with an emptied region left out,
      a code view joining its file's view); 3 headless in
      `tests/Klive.App.Tests/DocumentDragTests.cs` (reordering with the insert bar, an edge and
      a middle, a refused target with no highlight and a short move as a click).
- [x] **22. Moving panes** (M3, M4, M6-M8, K2, P2).
  - Every pane row of the M4 table: reorder, the other side bar, a new activity from the activity
    bar's empty space, onto an activity's icon, a new panel tab, into a panel tab; reordering
    activity icons; full targets refuse; empty activities and tabs disappear; commands go with
    their pane.
  - **Tests:** the model for every row and limit; headless: one drag per kind of target.
  - As built:
    - In `Klive.Layout`: `PaneDrop` (`DropInGroup`, `DropOnActivityBar`, `DropOnActivity`,
      `DropOnPanelTabRow`, `DropInPanelTab`), `PaneArrangement.CanDrop` and `Drop`,
      `ActivityBarModel.Reorder`, and `Pane.Icon` for M7. `LayoutHost` runs the drag with
      `DropHighlight`, as `DocumentAreaView` does for tabs, and asks the activity bar, the side
      bars and the panel where a drop lands.
    - Drag sources: a side bar's pane header, a panel pane's header, a panel tab and an
      activity's icon. Along the panel's tab row a dragged tab reorders the tabs; elsewhere a
      single-pane tab stands for its pane (P4), and a tab of several panes goes nowhere. A side bar's header now collapses and
      expands on letting go, so a press can start a drag.
    - Highlights: an insert bar in a side bar, the panel's tab row or among a panel tab's panes;
      the icon of the activity a pane would join; the activity bar's empty space for a new one.
    - Choices the rules left open:
      - The activity or panel tab a pane lands in is shown, with the primary side bar if needed.
      - A pane alone in its activity or panel tab cannot make a new one: nothing would change but
        the name.
      - A panel tab keeps the name it was made with when other panes join it, so Output stays
        Output.
      - A default pane icon is the first letters of its first two words ("Klive Project" → KP)
        until the icon set comes. *(Since the icons plan (`ICONS_PLAN.md`): no icon, drawn as the fallback.)*
      - M1's context menu moves for panes are not built in this step: its rules list leaves out M1.
    - After review, M8 changed: an emptied built-in activity or panel tab stays, so it is never
      lost. Its side bar or tab shows "Drag a pane here." and takes a dropped pane as a whole. A
      built-in activity's or tab's lone pane can now make a new one, leaving the built-in one empty.
    - After review, the panel's tab row scrolls as a region's does: the wheel, the thin bar shown
      while the mouse is over the row, the selected tab shown whole, and auto-scroll while a pane
      or panel tab is held near either end. Both rows share `TabStrip`, taken out of `RegionView`;
      `AutoScrollStep`, `AutoScrollInterval` and `WheelStep` moved to it.

### Phase 7: pop-out windows

- [x] **23. Popping out documents** (W1-W5, B4, C8's Pop Out).
  - Pop Out opens a document in its own window with its own regions and tab rows; Move to Main
    Window; closing the window closes its documents, asking about unsaved ones; at most 16 windows;
    full screen for any window; the menu's shortcuts work while a pop-out window is active.
  - **Tests:** the 16-window limit disables Pop Out; headless: a pop-out window opens with the
    document, and Move to Main Window brings it back.
  - As built:
    - In `Klive.Layout`: `DocumentWindows` over the main window's `DocumentArea` and one area per
      pop-out window, with `PopOut`, `MoveToMain`, `CloseAsync`, `ActiveArea` and the events the
      app shows, closes and fronts windows by. The tab menu gets Pop Out, and Move to Main Window
      in a pop-out window. In `Klive.App`: `PopOutWindow`, and the shell's styles moved from the
      main window into `ShellStyles.axaml` for every window.
    - Choices the rules left open:
      - A pop-out window closes when its last document leaves it, by a move or a close.
      - A document alone in its pop-out window cannot pop out again: nothing would change.
      - The emulator does not pop out here: its own window is step 25 (EM2, EM3).
      - The commands (Save, Undo, Redo, Toggle Full Screen) act on the window active last.
      - Opening a document already open in a pop-out window brings that window to the front (C10).
      - The IDE quits when its main window closes, closing the pop-out windows without asking,
        as the main window's documents close.
      - On macOS the pop-out window gets its own copy of the native menus, so the menu bar stays
        the same (B4); on Windows and Linux it has none, only the shortcuts.
    - The status bar still shows the main window's active document only.
    - Checked by hand on macOS (AOT build): Pop Out from a tab's menu opens a window titled with
      the document, its tab styled as in the main window, with the full menu bar; in it, Pop Out
      is disabled and Move to Main Window brings the tab back and closes the window.
- [x] **24. Dragging between windows** (M4's pop-out row, W1).
  - **Tests:** a simulated drag moves a tab between the main window and a pop-out window, both
    ways.
  - As built:
    - `DocumentWindows.CanDrop` and `Drop` move a document into another window's tab row, region
      or region's edge, within rule C1, and front that window; a pop-out window emptied this way
      closes. The emulator goes into no pop-out window (step 25).
    - `DocumentAreaView` finds the view under a tab dragged out of its window through screen
      coordinates, and that view shows the highlight. Avalonia does not tell which window is in
      front, so pop-out windows count as above the main window, and the pop-out window active
      last above the other pop-out windows. Auto-scroll works on the tab row of the window under
      the mouse.
    - Checked by hand on macOS (AOT build): a tab dragged from a pop-out window onto the main
      window's region edge made a new region there and the emptied pop-out window closed; a tab
      dragged from the main window onto a pop-out window's tab row joined it there.
- [x] **25. The emulator's pop-out window** (EM2, EM3, EM5-EM8, W2).
  - Its own window with only the emulator and its own toolbar; 720 × 480 minimum; full screen
    showing only the fake picture, with the toolbar sliding in at the top edge; closing it puts the
    emulator back where it came from, or into the active region; popping out focuses it; it counts
    toward the 16 windows.
  - **Tests:** where the emulator returns when its region is gone; the window's minimum size;
    focus after popping out.
  - As built:
    - `DocumentWindows` pops a document that cannot be closed out alone (`Alone`) and keeps its
      region and place; `PutBack` returns it there, or into the active region. `EmulatorWindow`
      in `Klive.App` shows it with the machine's controls (`MachineToolbar`, shared with the
      main toolbar) and the menus' shortcuts.
    - Full screen: `FakeEmulator.PictureOnly` hides the keyboard, media and status strips and
      brings them back as they were; the toolbar slides over the picture with
      `Klive.Duration.Base`, and Esc leaves full screen before the machine gets the key.
    - Choices the rules left open:
      - The toolbar slides in while the mouse is within the toolbar's height of the top, not
        only at the very edge: in macOS full screen the system menu bar takes the mouse there.
      - The emulator returns as a permanent tab at the index it had, made active, and the main
        window comes to the front.
      - The emulator still goes into no pop-out window of documents (EM3), by Pop Out or drag.
    - Checked by hand on macOS (AOT build): Pop Out on the emulator tab opens its window with
      the toolbar and the keyboard focus; Run runs the machine from there; Ctrl+Shift+F9 fills
      the screen with the picture alone; the toolbar slides in near the top and away below it;
      Esc leaves full screen with the strips back; closing the window puts the emulator back as
      the first tab.

### Phase 8: saving the layout

- [x] **26. Saving and restoring** (S1, S2).
  - Everything S1 lists, the pop-out windows included, saved when the app closes and restored when
    it starts. With no projects yet, the project part goes to the user settings (S2).
  - **Tests:** round-trip of a complex layout through the settings file; a file from an older
    layout version, or a broken one, falls back to the default layout.
  - As built:
    - The models save to plain records (`SavedLayout.cs` in `Klive.Layout`) and restore from
      them: `WindowLayout`, `PaneArrangement`, `DocumentArea` and `DocumentWindows`. The
      settings file holds two parts, each with a version: `"layout"` (`SavedShell`: the main
      window's place, the side bars, the panel and the panes) and `"documents"`
      (`SavedDocuments`: the regions and documents of every window, the pop-out windows' places,
      and the emulator's window's place when it was popped out). A part of another version, or
      a broken one, is left out and the default stands.
    - Choices the rules left open:
      - The pop-out windows' and the emulator window's places go with the documents, since the
        windows exist for their documents; the main window's place goes with the user part (S2).
      - A document that cannot come back, such as a file that is gone, is left out, with any
        region it leaves empty; documents restore only if the main window's regions do,
        otherwise the emulator and Welcome open.
      - An id saved twice comes back as a second view (C9), or is left out for a document with
        none.
      - The emulator always comes back (EM1): popped out again if it was, otherwise in the
        active region behind the active document if the saved layout lacks it.
      - The code editor's state is its caret; the fake editor has no scroll position worth
        keeping until the real editor comes.
      - A window comes back maximized with the size it had before; full screen is not restored.
        Step 27 puts a window on the screens connected now.
      - The layout saves when the main window closes, not on each change: a crash keeps the
        last layout saved.
    - Checked by hand on macOS (AOT build), with a scratch settings file: with main.kz80.asm
      opened, the Debug activity shown and the panel moved above, closing the main window wrote
      `"layout"` and `"documents"`; the next start came back with the window in the same place,
      Debug shown, the panel above and the same three tabs, main.kz80.asm in front. Pop-out
      windows were checked by the tests only: the check tool could not drag in the background.
- [x] **27. Windows on missing monitors** (S3).
  - **Tests:** a pure function moves a window rectangle onto the connected screens and shrinks it
    when the screen is smaller, for every case (screen gone, smaller screen, partly off-screen).
  - As built:
    - `WindowFit.Fit` (in `Klive.Layout`) takes a saved window and the screens' working areas
      with their scaling (`ScreenArea`). `WindowPlaces.Apply` runs it for the main window, the
      pop-out windows and the emulator's window as they come back.
    - Choices the rules left open:
      - A window whole on one screen stays where it is. Any other moves onto the screen it is
        most on, or, on none, the screen nearest its centre, keeping as much of its place as
        fits; it shrinks only where that screen is smaller. A window saved over the edge between
        two screens comes back whole on one of them.
      - Places are screen pixels and sizes device-independent pixels, as Avalonia gives them;
        the fit uses each screen's scaling. The title bar is outside the size on macOS, so a
        window moved to a screen's bottom may still reach under the dock by its height.
      - Only windows coming back are fitted. A monitor unplugged while the IDE runs is left to
        the system, which moves its windows.
    - Checked by hand on macOS (AOT build), with a scratch settings file: the main window saved
      at (-6000, -4000), 1400 × 900, came back whole at the screen's top left corner with its
      size, and saved its new place on closing.

### Phase 9: finishing

- [x] **28. Review and close the plan.**
  - The kits' smoke test opens every fake document and pane once.
  - The documentation review of a finished plan (documentation plan, M4): `docs/architecture.md`
    tells the shell's story; the design facts that describe the code move there (H4).
  - **Status: done** at the top of this plan.
  - As built:
    - `--smoke-test` now takes a tour (`MainWindow.TourSteps`), one step a frame: each fake
      document, each activity and the secondary side bar with every pane expanded, and each
      panel tab, 16 steps. A step that throws fails the test. It starts from the default layout
      and writes no settings, so a kit tried on a developer's machine leaves their layout alone.
      The AOT build on macOS passed it.
    - `docs/architecture.md` tells the shell's story (the main window, regions and pop-out
      windows, the emulator, saving the layout); the READMEs' openings say what each project
      holds now.
    - V13's last *Proposed* item, the minimum window and the layout minimums staying unzoomed,
      was confirmed by the project author.

### Left for later plans

- The Monaco code editor (CE1-CE3, CE5, CE6, TC3-TC5), with the build plan's E2E tests, replaces
  the fake code editor.
- The ZX Spectrum font built from the ROM (V12), when the first Spectrum emulator brings its ROM.
- The real emulators, the real panes and documents, the Settings dialog, projects, Start and
  Debug, and the keyboard shortcuts, each in its own plan.
- View > Go Back and Go Forward, with the code editor's navigation history.

# Klive.App

The app itself: it starts Klive, opens the main window and the pop-out windows, and saves and
restores their layout. It builds the executable `Klive`, which the kits pack. Its tests are in `tests/Klive.App.Tests`.

## Main types

- `Program`: the entry point. It runs Velopack's install hooks first, then reads the user's
  settings (`SettingsStore`), because the macOS menu bar setting must reach the platform before
  it starts. Then it starts Avalonia with the desktop platform, the bundled fonts (`KliveFonts`)
  and an `App` with those settings.
- `App`: the Avalonia application. It installs the design tokens (`Klive.Theming`), applies the
  theme and accent of the user settings, and creates `MainWindow` once the framework is ready.
  Created without a store, as the tests do, it uses the default settings: dark, Sinclair Blue.
  It owns the command registry (`Commands`) and registers the commands that work so far: About,
  Settings, Quit or Exit, Toggle Full Screen, View › Theme (every theme with every
  accent, the current one checked), View › Zoom (Actual Size, Zoom In, Zoom Out and the checked
  zoom levels), View ›
  Toolbar, Status Bar, Primary Side Bar, Secondary Side Bar and Panel (checked while shown), the
  panel's Maximize and Move commands, View › Reset Layout, File › Open File..., Edit › Undo and
  Redo, Save (Cmd+S, in no menu), the home page, and the machine's controls on the toolbar (Run
  and Debug Machine, which become Continue while paused, Pause, Stop, Restart, Step Into, Over and
  Out, with the current Klive IDE's F-key shortcuts; then, past dividers as in the current
  IDE's toolbar, Show/Hide Keyboard, Fast Load and Rewind Tape; no Debug menu yet). A button
  whose command is on or off has an accent border while it is on (`MachineToolbar`). Save, Undo and Redo act on the active
  document's file (C6). `ChangeSettings` applies new settings (theme, accent, zoom) at once and saves them.
  A style in `App.axaml` takes every window's and popup's font size from a token, so the zoom
  reaches Fluent's controls too. On macOS with native menus it
  fills the application menu while it initializes. Creating the main window gives it its menus,
  native or in-window, and binds the commands' shortcuts to it.
- `AboutWindow`, `SettingsWindow`: the About dialog (a fake: the version and the platform) and a
  small settings dialog for the ROMs of the user's own (a `RomSettingRow` each: TR-DOS, the Scorpion's and the
  three Timex machines') and, on macOS, the menu bar. The theme, the accent
  and the zoom are in the View menu.
- `SaveChangesWindow`: asks Save, Don't Save or Cancel before a file with unsaved changes closes.
  `MainWindow.CodeFiles` asks through it; the tests answer through `AskToSaveOverride`.
- `MainWindow`: the IDE's main window, 1280 × 800 at first, never smaller than 1024 × 768. A
  toolbar on top and a status bar at the bottom, both on the chrome surface at their token heights,
  frame the middle. The status bar is `Klive.Layout`'s `StatusBarView` over `StatusBarModel`: the
  machine's frame time and frame count on the left (`Emulator.FrameTimeItem`, `FrameCountItem`), the active
  document's items on the right, and the machine's type at the right end (`MachineTypeItem`). The items
  hidden from its context menu are a user setting, which `App` saves when one is hidden or shown. Between them, `Klive.Layout`'s `LayoutHost`
  holds the activity bar, the side bars, the main content area and the panel. The activity bar,
  the side bars and the panel show `Klive.Shell`'s fake activities, panes and panel tabs; the main window's styles give
  them their look. Its `Arrangement` (a `PaneArrangement` over those fakes) gives the views
  their menus for hiding panes and bringing them back, and Reset Layout acts on it. The main content area shows `Klive.Layout`'s `DocumentAreaView` over `Documents`, and the
  fake documents (`FakeDocuments`) open there, starting with the emulator (`Emulator`, always
  open) and Welcome; the panel's own two commands sit at the right end of its tab row. The
  toolbar's `MachineControls` show the machine's commands (`BindToolbar`); a clock completes a
  frame of the fake `Machine` every 20 milliseconds while it runs, and `FocusEmulator` brings the
  emulator's tab to the front with the keyboard focus (EM9).
- `PopOutWindow`: a pop-out window (W1): a `DocumentAreaView` over one of
  `MainWindow.DocumentWindows`' pop-out areas, titled with its active document's name, with no
  menu. `App` opens one for each document popped out, a little apart from the main window's
  corner, binds the commands' shortcuts to it and, on macOS with native menus, gives it the same
  menus (B4); it closes when its area goes. Closing it closes its documents first, asking about
  unsaved ones (W3); quitting the app closes it at once. The IDE quits when its main window closes.
  Toggle Full Screen acts on the window active last (`ActiveWindow`, W4; `FullScreen`), and Save,
  Undo and Redo on that window's active document.
- `EmulatorWindow`: the emulator's own window (EM2, EM3, EM5-EM7), opened when the emulator pops
  out: the emulator alone under a toolbar of the machine's controls (`MachineToolbar`, as on the
  main window's toolbar), no menu but the shortcuts, never smaller than 720 × 480. It takes the
  focus when it opens (EM8). In full screen only the picture shows (`Emulator.PictureOnly`),
  the toolbar slides in over it while the mouse is within its height of the top edge, and Esc
  leaves full screen. Closing it puts the emulator back (`DocumentWindows.PutBack`).
- Saving the layout (S1, S2): `App.CreateMainWindow` makes the main window from the layout in the
  settings (`MainWindow(SavedShell)`), puts it where it was, then opens the saved documents
  (`MainWindow.OpenDocuments`), or the emulator and Welcome when there are none or they cannot
  come back. The pop-out windows and the emulator's window come back where they were, once the
  main window shows. Closing the main window saves everything into the settings file
  (`App.SaveLayout`); the app's own settings keep the layout they started with, so the tests'
  next main window starts from the same. `WindowPlaces` follows each window's place and size
  while it is neither maximized nor full screen, saves them with whether it is maximized, and
  puts a window coming back on the screens connected now (`WindowFit`, S3).
- `ShellStyles.axaml`: the shell's styles, which `App.axaml` includes for every window, so the
  main window and the pop-out windows look the same.
- `AppIcons`: gives the layout's views the icon set at start (icons plan, I8): every icon is a
  `KliveIcon`, and the views' own marks take their `IconIds`. The machine's commands carry their
  icons (`Command.Icon`), which `MachineToolbar` shows, coloured as the current Klive IDE colours
  them: each button has the class of its group (`run`, `debug`, `stop`), which picks a
  `Klive.ToolbarIcon` token in `ShellStyles.axaml`; a disabled button's icon is grey.
- `SmokeTest`: the `--smoke-test` switch. From the default layout, without touching the settings
  file, the main window draws a frame, then each step of `MainWindow.TourSteps`, one a frame:
  every fake document, every activity and the secondary side bar with every pane expanded, and
  every panel tab. The app exits with 0 once done, or with 1 when a step throws or a minute
  passes.

## Rules

- `VelopackApp.Build().Run()` stays the first thing `Main` does: Velopack may finish the process
  there while it installs or updates.
- The project publishes with Native AOT (`PublishAot`), so its code must not need reflection that
  trimming removes; the build reports such code as an error.
- `App` works on the headless test platform too, where there is no desktop lifetime: the tests
  open their own windows.

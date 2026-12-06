# Klive.App

The app itself: it starts Klive and opens the main window. It builds the executable `Klive`, which
the kits pack. Its tests are in `tests/Klive.App.Tests`.

## Main types

- `Program`: the entry point. It runs Velopack's install hooks first, then starts Avalonia with
  the desktop platform, the bundled fonts (`KliveFonts`) and an `App` that reads the user's
  settings file (`SettingsStore`).
- `App`: the Avalonia application. It installs the design tokens (`Klive.Theming`), applies the
  theme and accent of the user settings, and creates `MainWindow` once the framework is ready.
  Created without a store, as the tests do, it uses the default settings: dark, Sinclair Blue.
  It owns the command registry (`Commands`) and registers the commands that work so far: Toggle
  Full Screen. Creating the main window binds the commands' shortcuts to it.
- `MainWindow`: the IDE's main window, 1280 × 800 at first, never smaller than 1024 × 768. A
  toolbar on top and a status bar at the bottom, both on the chrome surface at their token heights,
  frame the middle. The status bar has a left side (`StatusBarLeft`, the whole IDE) and a right
  side (`StatusBarRight`, the active document). For now each part shows a line saying what it
  will hold.
- `SmokeTest`: the `--smoke-test` switch. The app exits with 0 once the main window has drawn a
  frame, or with 1 after a minute.

## Rules

- `VelopackApp.Build().Run()` stays the first thing `Main` does: Velopack may finish the process
  there while it installs or updates.
- The project publishes with Native AOT (`PublishAot`), so its code must not need reflection that
  trimming removes; the build reports such code as an error.
- `App` works on the headless test platform too, where there is no desktop lifetime: the tests
  open their own windows.

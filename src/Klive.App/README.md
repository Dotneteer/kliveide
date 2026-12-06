# Klive.App

The app itself: it starts Klive and opens the main window. It builds the executable `Klive`, which
the kits pack. Its tests are in `tests/Klive.App.Tests`.

## Main types

- `Program`: the entry point. It runs Velopack's install hooks first, then starts Avalonia with
  the desktop platform and the bundled fonts (`KliveFonts`).
- `App`: the Avalonia application. It installs the design tokens (`Klive.Theming`), starts in the
  dark theme with the Sinclair Blue accent, and creates `MainWindow` once the framework is ready.
- `MainWindow`: the IDE's main window, 1280 × 800 at first, never smaller than 1024 × 768.
- `SmokeTest`: the `--smoke-test` switch. The app exits with 0 once the main window has drawn a
  frame, or with 1 after a minute.

## Rules

- `VelopackApp.Build().Run()` stays the first thing `Main` does: Velopack may finish the process
  there while it installs or updates.
- The project publishes with Native AOT (`PublishAot`), so its code must not need reflection that
  trimming removes; the build reports such code as an error.
- `App` works on the headless test platform too, where there is no desktop lifetime: the tests
  open their own windows.

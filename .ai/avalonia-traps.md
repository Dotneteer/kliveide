# Avalonia traps

What Avalonia 12.2 does that is easy to get wrong, found while building the new Klive IDE. Read it
before writing tests that touch Avalonia objects, or before changing the menus or the fonts.

## Tests

- In a test project with `[AvaloniaTestApplication]`, every test that makes an Avalonia object (a
  `ResourceDictionary`, a brush, a `TextLayout`) is an `[AvaloniaFact]` or `[AvaloniaTheory]`.
  A plain `[Fact]` runs on another thread, in parallel, and can break the headless session's
  cleanup with "The calling thread cannot access this object". The failure moves between tests
  from run to run.

## Windows and menus

- A control added in code after the window loaded cannot join its name scope ("NameScope is
  completed"): keep a reference to it instead of finding it by name.
- macOS's application menu (`NativeMenu.SetMenu` on the `Application`) must be set during
  `Initialize`; set later, Avalonia's default menu with "About Avalonia" stays. `Name` in
  `src/Klive.App/App.axaml` titles it.
- A window's `NativeMenu` shows only while the app is active: a test tool that leaves the app in
  the background sees only the application menu.
- macOS adds "Enter Full Screen" to any menu titled View.
- Quitting the app with AppleScript (`quit app id ...`) reports "User cancelled" (-128), yet the
  app quits. Check the process, not the error.
- `MacOSPlatformOptions.DisableNativeMenus` is read once, when the platform starts; it leaves an
  empty application menu.

- A popup's content does not inherit the window's `FontSize`: on the desktop it is a top level
  of its own, and the headless platform's `OverlayPopupHost` sets 14. Fluent's `ToolTip` fixes
  12, its `TabItem` 24. Style them explicitly.
- Read `Bounds` only after a layout pass (`UpdateLayout`); a resource change alone does not
  update them.

## Fonts

- A variable font draws only at its default instance: `FontWeight.Bold` gives a simulated bold,
  and `FontVariations` (`wght=700`) has no effect. Ship static instances; `build/build-fonts.py`
  makes them.
- Two font collections holding a family of the same name do not merge their styles: the first
  collection wins and the other's faces are never found. Keep every face of a family in one
  collection.
- `GlyphTypeface.FontSimulations` tells whether a face was faked; `FontTests` checks it is `None`.

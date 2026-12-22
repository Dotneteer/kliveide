# Avalonia traps

What Avalonia 12.2 does that is easy to get wrong, found while building the new Klive IDE. Read it
before writing tests that touch Avalonia objects, or before changing the menus, the fonts or the
icons.

## Tests

- In a test project with `[AvaloniaTestApplication]`, every test that makes an Avalonia object (a
  `ResourceDictionary`, a brush, a `TextLayout`) is an `[AvaloniaFact]` or `[AvaloniaTheory]`.
  A plain `[Fact]` runs on another thread, in parallel, and can break the headless session's
  cleanup with "The calling thread cannot access this object". The failure moves between tests
  from run to run.
- A headless window that is already shown takes a new `Width` or `Height` only after
  `Dispatcher.UIThread.RunJobs()`; then `UpdateLayout()` lays it out at the new size.
- `window.MouseDown`, `MouseMove` and `MouseUp` (`Avalonia.Headless`) drive a drag; positions are
  in the window's coordinates (`TranslatePoint`).
- A drag into another window: headless windows keep their `Position`, and `PointToScreen` and
  `PointToClient` honor it, so place the windows apart and send the other window's point, in the
  source window's coordinates, to the source window (`WindowDragTests`). The pressed control
  keeps getting the moves, as a captured pointer does on the desktop.
- The machine runs on its own thread and posts each frame to the UI thread, so frames arrive
  during `Dispatcher.UIThread.RunJobs()` in a headless test. Wait for them with a loop of
  `Thread.Sleep` and `RunJobs` (`EmulatorTests.WaitForFrames`); assert counts relative to a value
  read after the last `RunJobs`, or check them before the dispatcher runs.
  - A state the machine thread holds for a frame or two (a typed keystroke's keys) can come and go
    between two polls on a slow CI runner. Watch it from a sampler thread that spins until the
    work is done, then assert what it saw (`EmulatorTests`, the virtual keyboard's extended mode).
  - Settings sent one after another reach the machine as separate commands: wait until all of
    them show, not the first (`MachineMenuTests.A_new_window_gets_the_saved_settings`).
  - A thread of its own posts to a dispatcher read on the UI thread (`var dispatcher =
    Dispatcher.UIThread;` then `dispatcher.Post`), never to `Dispatcher.UIThread` read on that
    thread. A test leaves windows and their machine threads running; the headless session resets
    the UI dispatcher between tests, and a post that reads it then may make it on the machine
    thread. The next test's setup then fails with "The calling thread cannot access this object"
    in `DefaultRenderLoop.Add`, on CI and now and then.
  - Close every window whose machine ran (`EmulatorTests.Dispose`): closing ends the machine's
    thread. A machine left running posts its frames into the next tests' dispatcher, and a later
    test's cleanup (`Dispatcher.ResetForUnitTests`) lays out that old window and fails with "Could
    not create glyphTypeface" for Inter, on CI and now and then, in whichever test comes next.
  - A command sent to the machine thread runs between frames, after the frame it is making: a
    pause empties the sound ring on the thread as well as on the UI thread, or that frame is left
    in it.
  - To count what the UI does with frames that piled up, pause the machine before the UI
    catches up (`RunJobs`): under coverage the catching up is slow, and frames made meanwhile
    are counted too (`EmulatorStatusTests`).
- `Focus()` on a control that is not shown does nothing and reports nothing: after
  `FocusEmulator`, a document in the same region as the emulator is behind it, so open its tab
  again before focusing its content.
- Do not count on a `DispatcherTimer` to tick in a headless test, even with `Thread.Sleep` between
  `RunJobs` calls, nor on it not ticking: it may fire now and then. A test of a timer's work calls
  its step itself (`DocumentAreaView.AutoScroll`, reached through `InternalsVisibleTo`) and
  asserts what holds however many ticks came first.
- `RequestAnimationFrame` asked for from inside an animation frame's callback that itself was
  asked for from inside another one did not come in the headless tests, however many
  `ForceRenderTimerTick` calls followed. Post the follow-up to the dispatcher and ask for frames
  from there (`SmokeTest`).
- Headless hit testing uses the last frame drawn: after changing a `ScrollViewer`'s offset, call
  `window.CaptureRenderedFrame()?.Dispose()` before clicking, or the click lands where the old
  offset put things.
- To look at a control as drawn, a throwaway headless test can save the window:
  `window.CaptureRenderedFrame()!.Save(path)` (obsolete overload, so `#pragma warning disable
  CS0618`), then read the PNG. The main window opens on Welcome: call
  `window.Documents.Open(window.Emulator.Document)` first to see the emulator and its keyboard.
  Delete the test before committing.

- A `RenderTargetBitmap`'s bytes are in the platform's order: RGBA on macOS, BGRA elsewhere.
  A pixel test reads `bitmap.Format` (`PixelFormats.Rgba8888`) before picking the red byte
  (`IconTests`).

## Drawing

- `StreamGeometry.Parse` fills even-odd unless the data starts with `F1`; SVG fills nonzero. Put
  `F1 ` in front of path data taken from SVG (`SvgIconParser`).
- A `DashStyle`'s dashes are in stroke widths, not in units: SVG's `stroke-dasharray` has to be
  divided by the stroke width (`KliveIcon`).
- Avalonia's path parser does read SVG's compact path data (`.5.5`, `a2 2 0 011 1`, implicit
  repeats); `IconTests` checks it, so an Avalonia update that changes this shows up there.

## Windows and menus

- A control added in code after the window loaded cannot join its name scope ("NameScope is
  completed"): keep a reference to it instead of finding it by name.
- macOS's application menu (`NativeMenu.SetMenu` on the `Application`) must be set during
  `Initialize`; set later, Avalonia's default menu with "About Avalonia" stays. `Name` in
  `src/Klive.App/App.axaml` titles it.
- A window's `NativeMenu` shows only while the app is active: a test tool that leaves the app in
  the background sees only the application menu.
- `NativeMenuItem.IsEnabled` does nothing on an item with a submenu: macOS still opens it. Disable
  the commands inside it too (`MachineModel.HasUlaOptions`); the in-window `MenuItem` does grey.
- macOS adds "Enter Full Screen" to any menu titled View.
- `NativeMenuItem.ToggleType` takes a `MenuItemToggleType`, the same enum as `MenuItem`'s; there is
  no `NativeMenuItemToggleType` in Avalonia 12.
- Quitting the app with AppleScript (`quit app id ...`) reports "User cancelled" (-128), yet the
  app quits. Check the process, not the error.
- Avalonia does not tell which window is in front, so a drag that lands in another window picks
  one by a rule of its own (`DocumentAreaView.TargetAt`: pop-out windows over the main window).
- A context menu item clicked right after the menu opens, with no pointer move over it, may not
  run when the app is driven by hand with a test tool: move the pointer onto the item first.
- In macOS full screen the system's menu bar takes the mouse at the screen's top edge: the
  window gets no pointer moves there, so an edge-triggered reveal needs a band, not a pixel
  (`EmulatorWindow`).
- `MacOSPlatformOptions.DisableNativeMenus` is read once, when the platform starts; it leaves an
  empty application menu.

- A popup's content does not inherit the window's `FontSize`: on the desktop it is a top level
  of its own, and the headless platform's `OverlayPopupHost` sets 14. Fluent's `ToolTip` fixes
  12, its `TabItem` 24. Style them explicitly.
- Read `Bounds` only after a layout pass (`UpdateLayout`); a resource change alone does not
  update them.

## Controls

- A control that draws in `Render` is hit-tested only where it draws: fill its bounds with
  `Brushes.Transparent` first to make all of it take the mouse (`LayoutSplitter`).
- A control has one visual parent. Removing a `ContentControl` from the tree does not free its
  content: set its `Content` to `null` first, or the next view that shows the same content
  throws "already has a visual parent" on its first measure (`PaneGroupView`).
- `BringIntoView` on a control that has not been laid out yet does nothing: post it to the
  dispatcher at `DispatcherPriority.Loaded`, after the layout pass (`RegionView`).
- A style's type selector matches only that exact type: `Border.x` does not style a class
  derived from `Border`. Override `StyleKeyOverride` to return the base type, and the base's
  styles and the theme's template apply (`MachineStateOverlay`).
- `AvaloniaProperty.Register` belongs in a static field initializer or static constructor; a
  helper method that calls it fails the build (AVP1001).

- A `Button` marks the pointer press handled and keeps the pointer captured until release. To
  drag from a button (a document tab), listen with `AddHandler(..., handledEventsToo: true)`;
  the moves keep coming to the button while the mouse is elsewhere. Mark the release handled in
  the tunnel phase when a drag ended there, or the button clicks.
  A source that is not a button (a pane header, a `Border`) captures nothing by itself: capture
  the pointer on the press (`e.Pointer.Capture`), or the moves go to whatever is under the mouse.
  `PaneDrag.Attach` does both kinds.

## Native libraries

- On macOS and Linux, `Environment.SetEnvironmentVariable` changes .NET's own copy of the
  environment only: a native library's `getenv` does not see it. Pass a setting to SDL as a hint
  (`SDL_SetHint`), as `SdlAudioOutput.TryOpen` does with the tests' `dummy` audio driver.
- SDL3 comes from `ppy.SDL3-CS`, whose package carries the native library for each runtime;
  `dotnet run`, the tests and the kits find it with no step of ours. Its functions are
  `DllImport`s and its callbacks unmanaged function pointers, so a callback is an
  `[UnmanagedCallersOnly]` static method that finds its object through a `GCHandle`.

## Fonts

- A variable font draws only at its default instance: `FontWeight.Bold` gives a simulated bold,
  and `FontVariations` (`wght=700`) has no effect. Ship static instances; `build/build-fonts.py`
  makes them.
- Two font collections holding a family of the same name do not merge their styles: the first
  collection wins and the other's faces are never found. Keep every face of a family in one
  collection.
- `GlyphTypeface.FontSimulations` tells whether a face was faked; `FontTests` checks it is `None`.

# Klive.Shell

The IDE's shell: what the user works with around the documents. It holds the user settings, the
commands, the menus, the code files, the machine's controller, and the fake documents, panes and
emulator that stand in for the real ones until their plans. Its tests are in `tests/Klive.Shell.Tests`.

## The settings

`UserSettings` holds the user's settings, the same for every project: the theme, the accent, the
zoom, where macOS shows the menus, the status bar items the user hid, and the Machine menu's
choices (ZX Spectrum 48K plan, U1, U2): the model, the clock multiplier, the sound level, Fast
Load, Snow Effect and Late ULA Timing; View › Emulator Screen's scaling; and whether the
emulator shows its virtual keyboard. Every property has its default in the record. The Settings
dialog is a plan of its own. The layout saved when the IDE closed last is there too (S1, S2):
`Layout` (`SavedShell`: the main window, the side bars, the panel and the panes) and `Documents`
(`SavedDocuments`: the regions and documents of the main window and the pop-out windows, with
their windows' places). The documents are a project's part of the layout; while there are no
projects they stay in the user settings.

`SettingsStore` reads and writes them as JSON, in `~/Klive/klive-preview.settings`:

```json
{
  "theme": "light",
  "accent": "sinclair-blue",
  "zoomPercent": 100,
  "macMenuBar": "native",
  "hiddenStatusBarItems": ["machine.frameTime"],
  "machineModel": "sp48/pal",
  "clockMultiplier": 1,
  "soundLevel": 0.8,
  "fastLoad": true,
  "snowEffect": true,
  "lateUlaTiming": false,
  "emulatorScreen": "fit",
  "showKeyboard": true
}
```

- The file sits beside the current Klive IDE's `klive.settings` but is a file of its own: the
  formats differ, and both IDEs are installed side by side for now.
- The environment variable `KLIVE_SETTINGS_FILE` names another file, by an absolute path, for
  isolated test runs.
- A value that is missing or broken (an unknown accent, a zoom that is not a step) falls back to
  its default; `SettingsLoad.Problems` says which. The other values stay.
- A file that cannot be read as JSON loads the defaults (`SettingsFileState.Damaged`). The next
  save first keeps it as `klive-preview.settings.damaged` (then `.damaged-2` and on), so a typo
  never costs the user their settings.
- Values this version does not know, written by a newer one, are kept when it saves.
- `"layout"` and `"documents"` each carry a `version`. A part of another version, without one, or
  with anything missing or broken, is left out with a problem reported, and the IDE starts with
  the default layout or documents; the other values stay.

## The commands

A `Command` is something the user can do: an id (`view.toggleFullScreen`), a name for menus and
tooltips, an optional icon, a shortcut, and whether it can run now. It is an `ICommand`, so menu
items, buttons and key bindings run it directly. When the answer of its can-run check may have
changed, its owner calls `NotifyCanRunChanged`, and whatever shows the command asks again. A
command whose name says what it will do next changes it with `Rename`; the menus show the new
name. A command that shows or hides something, such as View › Panel, or picks one of a set, such
as an item of View › Theme or View › Zoom, gives `IsCheckedWhen`: menus show it with a check mark, and its owner calls
`NotifyCheckedChanged` when that may have changed.

`CommandRegistry` holds every command by id, in the order they were registered, and rejects a
second command with the same id. `BindShortcuts` binds the shortcuts on a window, so they work
whether or not a menu shows the command.

The shortcuts come from one table, `Shortcuts.Table`, by command id. They are placeholders until
the keyboard shortcuts plan. `Cmd` in the table is the Command key on macOS and Ctrl elsewhere.
`CommandIds` names the IDE's command ids.

## The menus

`MenuStructure` holds the IDE's one menu structure (UI shell plan, B6), written once with every
item, for two menu bars (`MenuBarKind`): macOS's own bar, with the application menu first and an
Edit menu, and the in-window bar of Windows and Linux. `Build` turns it into `TopMenu` records
with only the commands registered so far, so an item joins the menus when its feature registers
its command. Separators never start, end or repeat, and an empty menu or submenu is left out.

`MenuBars` makes Avalonia's menus from the model: a `Menu` control for the in-window bar, or
`NativeMenu` objects for macOS. The application menu must be set while the application
initializes (`SetNativeApplicationMenu`); the window menus come with the window.

## Documents

`TextBuffer` (in `Documents/`) is a file's text as the IDE owns it (CE4): the text, whether it
differs from what was saved, and the undo history (CE7). Typing joins one undo step while it goes
on where the last character went, and so does deleting backwards or forwards; a new line, a
paste, a jump elsewhere, a save or an undo starts a new one. Undoing back to the saved text
clears the unsaved state. `SetText` turns a text box's whole new text into one edit, ending at
the caret.

`CodeFiles` opens files in `FakeCodeEditor`, a plain text box over a `TextBuffer` with its own
undo turned off, and a line saying the real editor (Monaco) comes later. A file already open
comes to the front (C10). A split makes a second view of the file (C9): another document and
editor over the same buffer, so an edit in either shows in both and Undo undoes the file's last
edit whichever view made it. Each view keeps its own caret: an edit from elsewhere moves it only
as the text around it moves (`FakeCodeEditor.CaretAfter`). Closing one view keeps the file open;
only its last view asks about unsaved changes. Each view's `Position` is a status bar item with
its caret's line and column (`FakeCodeEditor.LineAndColumn`), which the status bar's right side
shows while the view is active. It saves, undoes and redoes the active document's file, and asks before
a file with unsaved changes closes (`SaveChoice`). `Restore` makes the document of a saved
`code:` id when the layout comes back, reading the file at once; a file that is gone gives
nothing. A view saves its caret (`FakeCodeEditor.SaveState`) and gets it back.

## The fakes

`FakePanes` (in `Fakes/FakePanes.cs`) fills the activity bar with the current Klive IDE's activities (Explorer,
Debug, Machine Info, Scripting, Testing) and some of their panes, gives the secondary side
bar two panes, and fills the panel with Output and Commands (one pane each, as in the current
Klive IDE) and Machine Log (three panes side by side). Each pane is a line of text with one or two commands that do little; Debug's
badge counts fake breakpoints. Their icons come from `IconIds`; the panes have no icons of their
own, so an activity made from one draws the fallback. These are the built-in panes that Reset
Layout brings back.

`FakeDocuments` (in `Fakes/FakeDocuments.cs`) opens fake documents in a `DocumentArea`: Welcome,
a memory and a disassembly viewer (opened by Z80 CPU's Show Memory and Show Disassembly
commands), and three project files listed in the Klive Project pane. A click on a file opens it
in a temporary tab, a double click in a permanent one; a file's Make a Change command shows the
unsaved marker, Save clears it. Each document is made once, so opening it again brings its tab
to the front; `Restore` makes one from its id when the layout comes back. Real panes replace
them in later plans.

## The machine

`Machines/` runs an emulated machine (`IMachine`, from `Klive.Emulation`) for the IDE (ZX Spectrum
48K plan, R1-R4):

`Emulator` (in `Machines/Emulator.cs`) is the emulator document (C2, C3, EM1): the machine's
picture (`MachineScreen`, a dark rectangle before the first picture) with its state over it
(`MachineStateOverlay`), the machine's virtual keyboard (`ZxSpectrum48Keyboard`, `ZxSpectrum128Keyboard` for the 128K, its clones and the +2A/+3, or
the ZX81's or the ZX80's), the media strip
with the tape (T4) and, only in its own window (`InOwnWindow`), the status information (EM11). A `LayoutSplitter` between the screen and
the keyboard sets the keyboard's height, at least `MinKeyboardHeight` (200), leaving the screen at
least `MinScreenHeight`; it hides with the keyboard. The keyboard keeps a margin around its keys
(`Klive.Inset.Keyboard`). The keyboard is shown and hidden by its
document's command. Its document cannot be closed. It gets keys only while it has the keyboard
focus (EM8), and draws only while it is shown, while the machine counts on (EM10).

- `MachineController` keeps the current Klive IDE's states (stopped, running, paused) and the
  rules of the toolbar's controls. Start after Stop and Restart begin with a hard reset; Continue
  goes on. Debug runs as Run, and the Step commands stay disabled, until the debugging plan.
- The machine runs on a thread of its own, one frame per frame time, and nothing else touches it.
  A command changes the state at once on the UI thread and queues the work, which the machine
  thread does between frames; keys go the same way. What the thread reports comes back through
  the post delegate, on the UI thread; a report of a run that was stopped since is dropped. A
  frame's report has one post in flight at most: while it waits, newer frames update it, so a busy
  UI thread gets the newest frame, not a queue of old ones. The controller allocates nothing per
  frame, and a test holds it to that; in the app, Avalonia's post allocates about 150 B.
- `MachineFrames` hands the finished picture over in two buffers, swapped under a lock: the UI
  reads only the newer one, so a slow UI drops pictures and never slows the machine.
- `FrameStatistics` is a diagnostic of where a frame's time goes (ZX Spectrum 48K performance
  plan, step 1). It is off unless `KLIVE_FRAME_STATS=1` is set when the app starts; then it writes
  one line a second to stderr: the machine's run, the handover, the post's wait in the UI queue,
  the UI's draw, the bytes each thread allocated, and the GC's counts and pauses. Off, it costs
  nothing.
- A frame's report costs the UI thread only the picture: the emulator's status information
  follows the frames at most every 250 ms (`Emulator.StatusInterval`), and the state overlay
  follows the state, not the frames.
- `MachineScreen` draws the newer picture: a bitmap the size of the machine's picture, scaled
  into the control in proportion and centred on whole units, with nearest-neighbour sampling so
  the pixels stay sharp. View › Emulator Screen sets the scale (`ScreenScaling`, a user setting),
  as the current Klive IDE's zoom steps: Fit to Space (the default), Half Steps (0.5x, 1x, 1.5x)
  or Whole Steps (1x, 2x, 3x), the fit snapped down to the step. The scale is never under 0.5x;
  a picture that then does not fit is cut at the control's edges. Only a picture that has to shrink is smoothed, as nearest-neighbour would drop its
  lines. The Timex's pixels are half as wide as they are high (`IMachine.PixelAspectRatio`): its 704 pixels show
  as 352, so its picture has the Spectrum's shape, and the scales mean the same as for the others (ZX Spectrum
  clones plan, U4). It copies the newest frame when it renders (`Source`): once per render, however many
  frames arrived, and not at all while it is not shown (EM10). A frame only invalidates it.
- `MachineKeys` passes the host's keys to the machine by their place on the keyboard
  (`SpectrumKeyMapping`, from the current Klive IDE's default mapping). Keys go in only while the
  machine runs and the emulator has the focus; a key with Command or Ctrl is the IDE's shortcut;
  every held key is let go where key-ups stop arriving (Command released, focus lost, the window
  deactivated, a pause or a stop). It also holds the virtual keyboard's clicks: a click's keys
  stay down until the button goes up, and a shift clicked alone latches until the next key's
  click ends.
- `SpectrumKeyboard` draws a Sinclair keyboard as the current Klive IDE does, in its units
  scaled to fit, and each legend is a place to click (K3, `KeyZone`). `ZxSpectrum48Keyboard` and
  `ZxSpectrum128Keyboard` give its keys and legends; the emulator shows the one of the machine it
  runs: the +2A/+3 has the 128K's, and the Timex the 48K's. A 128K key that stands for two (INV VIDEO, the arrows, EXTEND MODE) clicks both and
  latches neither (`MachineKeys.Click`'s `latch`). The extended-mode and graphics legends have
  the machine type their keys: `MachineController.Type` presses and releases a queue of
  keystrokes around the frames, on the machine thread, as the current IDE's `queueKeystroke`.
- The ZX80 and the ZX81 have keyboards of their own (`Zx80Keyboard`, `Zx81Keyboard`) and their own host keys
  (`Zx8081KeyMapping`, given with `MachineKeys.UseLayout`). Both follow the ROM, not the machine: a ZX80 with the 8K ROM
  has the ZX81's (ZX80 and ZX81 plan, K1, K2). Their full stop is the key that is Symbol Shift on a Spectrum, and is no shift.
- `Configure` changes the machine on its thread, between frames, and reads its clock and frame
  again (`Configured`); `ClockMultiplier` sets the speed. `SwitchMachine` runs another machine
  object from the next turn, with its clock, frame, picture size, sound ring and tape deck
  (ZX Spectrum 128K plan, R1). The controller keeps the tape and the speed and gives them to the
  machine again after each hard reset, as the 128K's and the +2A/+3's take the tape out and set the
  multiplier back to 1. `MachineModels` lists the models by the current Klive IDE's ids
  (`sp48/pal`, `sp48/ntsc`, `sp48/pal-16k`, `sp128/sp128`, `sp128/pentagon`, `scorpion/zs256`, the three of the Timex,
  such as `timex/tc2048`, the +2A/+3's eleven, such as `spp3e/plus3-fdd1`, the ZX81's five, such as `zx81/zx81-16k`,
  and the ZX80's three, such as `zx80/zx80-16k`; the last four groups have submenus
  of their own in Machine Type); the `machineModel` setting holds one,
  and the 48K's old values (`pal48`, `ntsc48`, `pal16`) still load. `MachineSettings` gives the
  machine the Machine menu's settings that changed: another model is another machine, as in the
  current Klive IDE, so a running one stops, its picture goes and it waits to be started
  (`HasStarted`). A model of the same machine (the 48K's, the 128K's with the Pentagon, the Timex's, or the +2A/+3's) is a hard reset of the
  same object; a model of another machine is a new object. The Scorpion is one, though its class is the
  128K's, and so are the ZX80 and the ZX81, which share a class, so tell the machines apart with `MachineModels.MachineIdOf`, not by the class. The rest take effect as it runs. The machine's own submenu
  is named after the machine through a `MenuLabel`, which the menus follow, and is disabled for a
  machine without the ULA's options (`MachineModel.HasUlaOptions`). At a pause and a stop
  the thread reads the program counter (`ProgramCounter`).
- `MachineStateOverlay` shows the machine's state over the top left of its picture, with the
  current Klive IDE's texts: not yet started, paused or stopped at the program counter, or
  debugging. A click hides it; a click on the picture brings it back. The status information (`Emulator.StatusBar`)
  follows the current Klive IDE's: on the left, each with an icon, the machine's time for the last frame and on
  average, and the frame count; at the right end the model and the clock with the multiplier. It does not name
  the state, which the overlay shows. The main window's status bar always shows the same items; the emulator
  shows them itself only when popped out, and an item hidden in one window is hidden in both.
- `IFrameClock` is the thread's clock. `SystemFrameClock` waits without spinning (performance
  plan, step 8): on Windows on a high-resolution waitable timer, as a plain wait ends on a timer
  tick (about 15.6 ms); elsewhere in halving waits, as macOS ends a wait late by about a sixth of
  its length. Frames start about 0.6 ms late. The controller disposes a clock it made, which on
  Windows holds the timer. The tests give a fake clock and turn the thread's loop by hand
  (`RunIteration`); `SystemFrameClockTests` checks the real one on each system CI runs, all but
  its accuracy, which shared CI machines cannot keep.

## The tape

The machine's tape deck (ZX Spectrum 48K plan, T1-T4):

- `MachineController` holds the deck of a machine that has one (`ITapeDeck`, from
  `Klive.Emulation`): `InsertTape`, `RewindTape` and `EjectTape` go to the machine thread as the
  other commands do, and the thread posts back where the tape plays (`TapeChanged`). Fast loading
  follows Machine › Tape › Fast Load.
- After each block a SAVE completes, the thread posts the SAVE so far as a TZX file
  (`TapeSaved`), and the window writes it with `SavedFiles` into `~/Klive/SavedFiles`, over the
  file of the same name. `SavedFiles` keeps a name inside the folder and legal on every system.
- Machine › Tape holds Select Tape File..., Load and Run, Rewind Tape, Eject Tape and Fast Load; Fast Load and
  Rewind Tape are on the toolbar too, as in the current Klive IDE. The emulator's media strip shows the tape, its block and why a file could not be read.
- The 128K loads a tape through its start-up menu's Tape Loader, which runs the 48 BASIC's
  loader in ROM 1; its hard reset takes the tape out, and the controller puts it back (ZX
  Spectrum 128K plan, T1, T1a). The +2A/+3 does the same through its Loader.
- The controller keeps a tape for each `TapeSystem`: the Spectrums', the ZX81's and the ZX80's (ZX80 and ZX81 plan, R1). A
  machine finds only its own system's tape in the deck, and `TapeName` and the others tell of that one.
  The window reads the files of the machine's system, and refuses another's with the reason.
- Machine › Tape › Load and Run (`MachineController.LoadAndRunTape`) restarts a ZX80 or a ZX81 and types `LOAD`, then
  `RUN` once the ROM has loaded the program (`ZxProgramLoad`). RUN waits in the background: `IsTyping` is false
  meanwhile, so the virtual keyboard works through a real-time load. A program that runs itself gets no RUN (`Keystroke.GivesUp`).
- A ZX81's SAVE is written as a `.p` file. A ZX80's is not captured, as in the current Klive IDE.

## The floppy disks

The disks of a machine with drives (`IDiskDrives`; ZX Spectrum +2A/+3 plan, D5, R1, U3, U4):

- `MachineController` keeps a disk for each of its two drives, as it keeps the tape, and puts them in
  again after a hard reset and a machine change, with what the machine wrote on them. The +3's disks and
  TR-DOS's are apart (`MachineController.DiskSlot`): a machine never gets the other system's. A model with
  fewer drives leaves the others' disks out; they come back with a model that has the drive.
- After each frame, and before a disk or the machine changes, the machine thread collects what was
  written and hands it to the disk's `DiskFile`. That call must not wait: `DiskFile` writes on
  a thread of the pool, one write at a time and in order. It patches the written sectors in the file,
  and writes the whole file only for a new layout (FORMAT) or after a failure.
- A failed write loses nothing: the machine and `DiskFile` keep the disk, the media strip says why,
  and the next write, the eject or the window's close tries again. A track that no DSK file can hold
  is such a failure, until the disk is formatted anew.
- To read a disk's file, or to eject it, call `WaitForCommands` first and then `DiskFile.Flush`: only
  then does the file have the last frame's writes. The window does both when it closes.
- `DiskFile` patches by the disk it opened, or the last new layout, and never by the file read again: a
  TRD's shape is in a sector the machine writes. It opens a TRD by its extension, as nothing in the file tells.
- An SCL file cannot take changes (`DiskFile.SavesChanges`): the media strip says so, and Save Disk as
  TRD... (`DiskFile.SaveAs`) gives the disk a file that can.
- Machine › Floppy Disks › Boot Disk in Drive A (`MachineController.BootDisk`) restarts a Pentagon or a Scorpion
  and has it type its way into TR-DOS (`TrdosBoot`). It is disabled with the Scorpion's own ROM, whose menu is
  another. A keystroke can wait for the machine (`Keystroke.After`), so the keys come when the ROM reads them.
- The Pentagon has drives only with a TR-DOS ROM, which Klive does not ship (ZX Spectrum clones plan, R1).
  `UserSettings.TrdosRomFile` names the user's, `RomFile` reads it, and `MachineSettings` gives it to the
  machine before the hard reset that connects the drives. Without one the media strip says what is missing
  (`Emulator.SetRomNote`).
- The Scorpion's own ROM is `UserSettings.ScorpionRomFile`, and goes the same way. TR-DOS is in it, so while
  it is in use another TR-DOS ROM does not restart the Scorpion. Without it, or when the file is wrong, the
  Scorpion boots the 128K's ROMs and takes the TR-DOS ROM, as the Pentagon does.
- `UserRoms` holds all the ROMs of the user's own, as last read, and says what the media strip tells of them.
  The Timex machines have a setting each (`UserSettings.Tc2048RomFile` and so on). Without its ROM a Timex boots the
  48K's; they share one object, so `MachineSettings` puts the new model's ROM, or the 48K's, in at each change.
- Machine › Floppy Disks is there for every machine, and disabled without drives. A disk goes in
  write-protected, as in the current Klive IDE. One file cannot be in both drives: it would have
  two writers.
- Machine › Cartridge puts a `.dck` file's DOCK bank in a Timex 2068's port (`ICartridgePort`, ZX Spectrum clones
  plan, U3), and is disabled for the others. The ROM looks for a cartridge only when it starts, so one that goes
  in or out restarts a machine that runs or is paused, as in the current Klive IDE. The controller keeps it for the next 2068.

## The sound

`Audio/` plays the machine's sound (ZX Spectrum 48K plan, A1-A3):

- `SdlAudioOutput` is the audio device, through SDL3 (`ppy.SDL3-CS`, which ships the native
  library for every kit). It opens the default output at the device's own rate, 32-bit float
  stereo; SDL's audio thread asks for samples. Where no device opens, the IDE runs silent.
- `AudioRing` holds the samples between the machine thread and the device, with the current
  Klive IDE's rules: it holds back three frames before playing, drops the oldest beyond five, and
  fades out when it runs dry. Its `PaceFactor` nudges the frame timing by up to 1%, so the machine
  keeps the device's pace and the queue neither empties nor overflows.
- `MachineController` sets the machine's sample rate to the device's, writes each frame's samples
  into the ring at the sound level (`SoundLevels`), and plays or pauses the device with the
  machine.

## The icons

`IconIds` says what each icon means (icons plan, `.ai/plans/ICONS_PLAN.md`, I5): `Refresh`,
`StepInto`, `Explorer`, `CodeFile` and so on, each the id of an icon of the set in
`Klive.Theming` (`KliveIcons`). Commands, panes, activities and documents take their icon from
`IconIds`, never as a literal id, so one meaning has one icon everywhere and changing it is one
line. `IconIdsTests` checks both ways: every meaning names an icon of the set, and every vendored
icon has a meaning, so the Lucide manifest keeps nothing unused.

## Rules

- The JSON is source-generated (`SettingsJsonContext`): the app publishes with Native AOT, and
  `IsAotCompatible` makes the analyzers report code that needs reflection.
- A menu item is a command id in `MenuStructure`, never a separate click handler.
- A command's shortcut goes into `Shortcuts.Table`, not into the command; no two shortcuts of the
  table may share a gesture.
- A new setting gets a default in `UserSettings`, a name in `SettingsStore`, a check of its values,
  and a round-trip test.
- The generated JSON code sets a record member the file leaves out to `null` (or `0`, `false`),
  whatever default the record gives it, and lists may hold `null` items: check a saved object
  whole before using it (`SettingsStore.IsWhole`). A change to the saved layout's format raises
  its `CurrentVersion`.
- Loading never throws for the file's content. Saving writes a new file and then swaps it in, so a
  crash leaves the old one whole.
- What runs once a frame allocates nothing: on the machine thread no closure, boxing or string,
  and on the UI thread nothing beyond what Avalonia's post and draw allocate (ZX Spectrum 48K
  performance plan). A lambda that captures a pattern variable of an `if` allocates its closure
  each time the enclosing block runs, so a rare post goes into a method of its own
  (`PostSavedTape`).
- A frame's report touches only the picture; anything else the UI shows follows a state change
  or the status interval. Measure a change to the frame's path with `KLIVE_FRAME_STATS=1` and
  `build/zx-spectrum-48-benchmark.cs`, before and after.

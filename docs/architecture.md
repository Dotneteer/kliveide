# Architecture

This is the big picture of the new Klive IDE: the parts of the app, how they work together, and
how the app is built, tested and shipped. It tells the story as far as the code goes today and
grows with it. The details live next to the code, in each project's `README.md`.

## Where the app stands

Klive is the shell of an IDE that holds the emulator: one main window with a toolbar, a status
bar, an activity bar, two side bars, a panel and a main content area of documents, which the user
arranges freely, and pop-out windows for documents and the emulator. The UI shell plan
(`.ai/plans/UI_SHELL_PLAN.md`, done) built it with fakes where the real parts come later: a fake
emulator and machine, fake panes and documents, and a plain text box for the code editor. The
plans that follow replace the fakes one by one.

The code is five projects so far:

| Project | What it does |
|---|---|
| `src/Klive.App` | Starts the app, opens the main window and the pop-out windows, and wires the libraries together |
| `src/Klive.Emulation` | The emulated machines, in plain C# with no UI: the Z80, the ZX Spectrum 48K, 128K and +2A/+3, the Pentagon 128, the Scorpion ZS-256, the Timex TC2048, TC2068 and TS2068, and the ZX80 and ZX81, ported from the current Klive IDE's C cores |
| `src/Klive.Layout` | The layout of side bars, panes, the main content area and the panel, its regions and documents, and its views, with nothing about Klive in it |
| `src/Klive.Shell` | The shell around the documents: settings, commands, menus, the code files, the machine's controller, and the fakes |
| `src/Klive.Theming` | The design tokens and the fonts, for both themes and every accent |

`Klive.Layout` keeps the layout as a model in plain C#: the sizes and the rules, such as the
minimum sizes and which part gives up space when the window shrinks. Its views draw the model
and turn splitter drags, tab and pane drags and window sizes into calls on it, so the rules live
in one place and are tested without a UI. `Klive.Shell` holds what is about Klive: the commands,
the menus, the settings and the documents and panes. `Klive.App` stays thin: it starts the app
and wires the libraries together.

`Klive.Emulation` is ported from the current Klive IDE's C cores, function by function, so a fix
can be carried between the two (`.ai/plans/ZX_SPECTRUM_48_PLAN.md`,
`.ai/plans/ZX_SPECTRUM_128_PLAN.md`,
`.ai/plans/ZX_SPECTRUM_P3_PLAN.md`,
`.ai/plans/ZX_SPECTRUM_CLONES_PLAN.md`,
`.ai/plans/ZX80_ZX81_PLAN.md`). A machine connects to its
Z80 through a bus struct, which the JIT inlines into the CPU's code, as the C core's macros were.
The Spectrum models derive from `ZxSpectrumCore`, which holds what they share: the ULA, the
keyboard, port $FE, the beeper, the AY sound chip, the tape device and the frame loop. A machine
gives the core its own numbers (the frame, the interrupt's length, the sound's scale) and keeps
its own memory: the 48K a flat 64K, the 128K and the +2A/+3 their ROMs and RAM banks paged into four slots. The ZX80 and
the ZX81 are a machine of their own (`Zx8081Machine`), whose Z80 draws the picture. The tape files (TAP, TZX, and the ZX80's and ZX81's programs)
are read into blocks and the disk images (DSK, TRD, SCL) into tracks and sectors in `Klive.Emulation/Media/`,
apart from any machine.

The machine runs on a thread of its own, never on the UI thread. `MachineController` in
`Klive.Shell` owns that thread: the UI sends it commands, which it takes between frames, and gets
back the finished frames, handed over in two buffers so neither side waits for the other. Keys
go the same way: the host's, the virtual keyboard's clicks, and the keystrokes the machine types
by itself, which the thread presses and releases around its frames. Each frame's sound goes into
a ring that SDL3's audio thread reads; the ring's queue nudges the frame timing, so the machine
keeps the sound device's pace. `MachineModels` lists the machine types the IDE offers; choosing
one of another machine has the controller swap the machine object on its thread.

## How the app looks

Every color and size comes from a design token; no view writes one. `Klive.Theming` holds them in
three layers. The palette holds the raw values, the only place a color is written. The semantic
tokens say what a color means: a surface, a level of text, a border, the accent. The dimensions
are the shell's sizes: strip heights, spacing, font sizes.

Every font is bundled, so text looks the same on macOS, Windows and Linux: Avalonia draws all text
itself. Inter is the UI font; five monospace fonts, Iosevka first, are for code and data. They ship
as TTF files inside `Klive.Theming`, cut down to the Latin characters by `build/build-fonts.py`.

Every icon is a vector icon from [Lucide](https://lucide.dev), or a Klive icon drawn by its rules
(`.ai/plans/ICONS_PLAN.md`). The SVG files of the icons Klive uses are in the repository, inside
`Klive.Theming`, fetched at a pinned version by `dotnet run build/klive.cs -- icons`; the build
needs no network. `KliveIcon` draws one as Avalonia geometry in the colour of the text around it,
so the themes, the accents, hover and disabled states and the zoom reach icons as they reach
text. What an icon means lives in one table, `IconIds` in `Klive.Shell`: Refresh looks the same
everywhere. `Klive.Layout` knows no icon set; the app hands its views the icons at start.

The app has a dark and a light theme, and six accents, chosen apart from each other. At startup
`App` installs the tokens into its resources with `KliveTheme`: Avalonia's theme variant picks the
dark or light values, and the accent sits in a dictionary of its own that can be swapped. Views
refer to the tokens by name, such as `Klive.Surface.Canvas`, so they follow both choices without
knowing about them, and both switch while the app runs. The accent dictionary also feeds Fluent's
accent colors, so Avalonia's own controls follow it too. The zoom works the same way: it
multiplies every dimension token, and a style takes each window's and popup's font size from a
token, so everything grows or shrinks at once. Tests guard the tokens: both themes
define the same ones, and every accent stays readable and apart from the status colors in both
themes.

## The main window

```mermaid
flowchart TB
    Toolbar["Toolbar: the machine's controls"]
    subgraph Middle["The layout (WindowLayout)"]
        direction LR
        Bar["Activity bar"] --- Primary["Primary side bar: an activity's panes"]
        Primary --- Content["Main content area: regions of documents"]
        Content --- Secondary["Secondary side bar"]
        Content --- Panel["Panel: tabs of panes"]
    end
    Status["Status bar"]
    Toolbar --- Middle --- Status
```

`WindowLayout` holds the sizes and the visibility of the side bars and the panel, which side the
primary side bar is on and where the panel is; `LayoutHost` draws it. A pane is an item of a side
bar or a panel tab. Activities group the panes of the primary side bar, the activity bar switches
between them, and the panel shows one tab at a time. `PaneArrangement` keeps every pane in one
place, or hidden: dragging a pane moves it into another place, or makes a new activity or panel
tab of it, and Reset Layout puts every pane back.

The main content area (`DocumentArea`) is a tree of regions, each with a row of tabs over its
active document. Splitting and dragging tabs make regions, at most three across either way;
temporary tabs, second views of a file and documents that cannot be closed, such as the
emulator, follow rules that the tests keep. `DocumentWindows` adds the pop-out windows: each has
an area of its own, tabs drag between the windows, and the emulator pops out alone, into a window
with its own toolbar that can fill the screen with the picture.

The emulator is a document (`Emulator`, in `Klive.Shell/Machines/`): it is always open and
gets the keyboard only while it has the focus. Commands act on the window active last and its
active document, so Save, Undo and Redo work in pop-out windows too.

When the main window closes, the app saves the layout into the settings file: the windows'
places, the side bars, the panel, the panes, the regions and their documents with each one's
state. The next start brings it back, puts each window on a screen that is connected now
(`WindowFit`), and leaves out what cannot come back, such as a file that is gone. A saved layout
from another version, or a broken one, gives way to the default layout. The documents are a
project's part of the layout; until there are projects they stay in the user settings.

## How the app starts

```mermaid
flowchart LR
    Main["Program.Main"] --> Velopack["VelopackApp.Run"]
    Velopack --> Avalonia["Avalonia app builder"]
    Avalonia --> App["App"]
    App --> Window["MainWindow"]
```

`Program.Main` first hands control to Velopack, the installer and updater. When the installer
starts the app to run an install, update or uninstall step, Velopack does that and exits; on a
normal start it returns at once.

Then Avalonia starts. `Program.BuildAvaloniaApp` picks the platform's windowing system and
registers the bundled fonts (`KliveFonts`). `App` loads its styles, installs the design tokens,
reads the user settings (`SettingsStore`) and applies their theme and accent. Once the framework
is ready, it creates `MainWindow` from the saved layout, makes it the main window, and opens the
saved documents and pop-out windows. Everything runs on Avalonia's UI thread.

When the app is started with `--smoke-test`, `SmokeTest` watches the main window from the default
layout: once it has drawn a frame, it shows every fake document and pane in turn, one a frame,
with the emulator as each model but the 48K's, whose ROMs are in the app itself,
and the app exits with code 0; if that takes more than a minute, or a step throws, with code 1.
The kit workflow uses this to check that each packed app starts on its own platform.

Everything the user can do is a command, kept in one registry (`CommandRegistry`) by id. Menus,
toolbars and tab rows show commands from it; the main window binds their shortcuts, which come
from one table, so they work whether or not a menu is open. The menus are one structure
(`MenuStructure`) that lists command ids and shows only the commands registered so far. On macOS
they go to the system's menu bar, elsewhere (or when the user asks) to a menu bar in the window.

The user settings live in a JSON file in the user's `Klive` folder. Reading it never fails the
start: a broken value falls back to its default, and a damaged file loads the defaults and is kept
as a backup when the settings are next saved.

## How it is tested

The tests run the real `App` on Avalonia's headless platform (`TestAppBuilder` in the tests):
the same windows and controls, with simulated input and no screen. Skia draws real pixels, and
the app's own font makes text measure the same on every machine. Plain C# code, such as the
layout model and the settings, is tested without Avalonia at all. The emulation's tests are
ported from the current Klive IDE's core tests, so both cores answer to the same cases, and the
machines' runs are compared with runs recorded from the C core, frame by frame. The
accuracy kit's third-party test programs run on both, and their results are checked against real
machines.

## How it is built and shipped

- **Shared settings.** `Directory.Build.props` holds what every project shares: .NET 10, nullable
  reference types, warnings as errors, the analyzers, and the one version number.
  `Directory.Packages.props` holds every package version.
- **Developer commands.** The plain `dotnet` commands do most of the work. `build/klive.cs`, a
  .NET file-based app, runs the ones with several steps: all tests, coverage, and the kits.
- **CI.** `.github/workflows/ci.yml` builds and tests every pull request on Linux, Windows and
  macOS, and checks the formatting. Its `ci` check must pass before anything merges into
  `dotneteer/aui`.
- **Kits.** The app is published with Native AOT, so it starts fast and needs no .NET installed.
  Velopack packs it into the kits: an installer and a portable zip on Windows and macOS, an
  AppImage on Linux. `.github/workflows/kits.yml` builds them on each platform's own runner.
- **Documentation checks.** `dotnet run build/klive.cs -- docs` checks that the documents match
  the code: links, paths and type names exist, and the size limits hold. The rules live in a small
  library, `build/Klive.DocsCheck`, with its own tests; CI runs them on every pull request.
- **The `master` guard.** `master` holds the current Klive IDE. A required check there,
  `guard-rewrite`, stops anything from this rewrite from merging into it.

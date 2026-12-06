# Architecture

This is the big picture of the new Klive IDE: the parts of the app, how they work together, and
how the app is built, tested and shipped. It tells the story as far as the code goes today and
grows with it. The details live next to the code, in each project's `README.md`.

## Where the app stands

Today Klive is the frame of its main window: a toolbar on top, a status bar at the bottom, and an
empty middle. The UI shell plan (`.ai/plans/UI_SHELL_PLAN.md`) fills it next: side bars,
documents, panes and the emulator, first as simple fakes.

The code is four projects so far:

| Project | What it does |
|---|---|
| `src/Klive.App` | Starts the app and opens the main window |
| `src/Klive.Layout` | The layout of side bars, the main content area and the panel, its regions and documents, and its views, with nothing about Klive in it |
| `src/Klive.Shell` | The shell around the documents: settings, commands and menus so far |
| `src/Klive.Theming` | The design tokens and the fonts, for both themes and every accent |

`Klive.Layout` keeps the layout as a model in plain C#: the sizes and the rules, such as the
minimum sizes and which part gives up space when the window shrinks. Its views draw the model
and turn splitter drags and window sizes into calls on it, so the rules live in one place and
are tested without a UI.
`Klive.Shell` grows the commands, menus, documents and panes. `Klive.App` stays thin: it starts the app and wires the libraries together.

## How the app looks

Every color and size comes from a design token; no view writes one. `Klive.Theming` holds them in
three layers. The palette holds the raw values, the only place a color is written. The semantic
tokens say what a color means: a surface, a level of text, a border, the accent. The dimensions
are the shell's sizes: strip heights, spacing, font sizes.

Every font is bundled, so text looks the same on macOS, Windows and Linux: Avalonia draws all text
itself. Inter is the UI font; five monospace fonts, Iosevka first, are for code and data. They ship
as TTF files inside `Klive.Theming`, cut down to the Latin characters by `build/build-fonts.py`.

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
is ready, it creates `MainWindow` and makes it the main window. Everything so far runs on
Avalonia's UI thread.

When the app is started with `--smoke-test`, `SmokeTest` watches the main window: once it has
drawn a frame, the app exits with code 0, and if that takes more than a minute, with code 1. The
kit workflow uses this to check that each packed app starts on its own platform.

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
layout model to come, is tested without Avalonia at all.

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

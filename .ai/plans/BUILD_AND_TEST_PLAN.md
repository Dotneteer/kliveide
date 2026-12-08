# Build and test plan

**Status: ready.** The design is agreed and the steps are written. The foundation steps F1-F4 are built.

## Goal

How the new Klive IDE is built, tested and packaged, from its first commit:

- unit tests for everything that can be unit tested, as the main check of code quality;
- a few end-to-end tests with Playwright, only where a unit test cannot do the job;
- install kits for every supported platform, built by a GitHub workflow;
- CI on every pull request and every merge, and optionally on every push;
- short commands to build, test and start the app.

## How to read this plan

- Every statement is the agreed design.
- Items are numbered by section: R (repository), U (unit tests), Q (code quality), E (end-to-end
  tests), I (install kits), G (GitHub workflows), D (developer commands), B (branches).

## Reference points

- **The tutorial prototypes** (`/Users/dotneteer/source/AvaloniaTutorial`, chapters 19 and 20)
  used xUnit v3 and `Avalonia.Headless.XUnit`, and measured the publish options:

  | Publish | Size | First window (warm) |
  |---|---|---|
  | Self-contained | 113 MB | about 340 ms |
  | Self-contained, trimmed | 46 MB | about 395 ms |
  | Trimmed, ReadyToRun | 61 MB | about 210 ms |
  | Native AOT | 37 MB | about 110 ms |
  | Native AOT in a macOS `.app`, thinned libraries | 26 MB | about 110 ms |

  Its 20 tests (view models and headless UI) ran in under a second, with no display server, on
  Linux too.
- **The current Klive IDE** builds six kits in `.github/workflows/release-artifacts.yml`, run by
  hand or by the release workflow: a Windows x64 installer and a portable zip, Linux x64 and arm64
  AppImages, and macOS x64 and arm64 `.pkg` files. They are not signed. Its v0.68.1 installers
  were 151-196 MB. Its `test.yml` runs the tests on every push and pull request, on Linux only.
  It uses Playwright only for documentation screenshots, through Playwright's Electron driver.
- **The repository** is public on GitHub, so GitHub's hosted runners, macOS included, cost
  nothing. The rewrite lives on the `dotneteer/aui` branch; `master` holds the current Klive IDE.

## 1. Repository layout

- **R1. One solution, central settings.**
  - `Klive.slnx`, the solution, at the root.
  - `Directory.Build.props`: the shared project settings (target framework, nullable reference
    types, warnings as errors, analyzers, the version number).
  - `Directory.Packages.props`: every package version in one place (central package management),
    as in the tutorial.
  - `global.json`: pins the .NET SDK, so every machine and every CI runner builds with the same
    one.
- **R2. Folders.**
  - `src/`: the app and its libraries, one project per concern (for example the shell, the
    layout library, the editor host).
  - `tests/`: one test project for each project in `src/`, named after it with `.Tests`.
  - `tests/E2E/`: the end-to-end tests (section 4).
  - `web/`: the editor page and other WebView pages, with Monaco (CE3 in the UI shell plan).
  - `packaging/`: icons, `Info.plist`, entitlements, installer scripts.
  - `build/`: the developer commands' script (D1), and the libraries only it uses, such as the
    documentation checks.
  - `.github/workflows/`: CI and kits.
- **R3. The root stays short** (AGENTS.md): only the solution, the shared `.props` and `.targets`
  files, `global.json`, `README.md`, `AGENTS.md` and the licence sit there.

## 2. Unit tests

- **U1. Unit tests are the main check of code quality.** Everything that can be tested without the
  operating system has unit tests, written with the code, not afterwards.
- **U2. xUnit v3**, as in the tutorial.
- **U3. Three kinds of unit tests:**
  - **Plain tests** for everything that does not need Avalonia: the layout model (what may move
    where, the region limits, saving and restoring), view models, commands, settings, the editor's
    document model and undo history, and later the emulators, assemblers and debugger.
  - **Headless UI tests** (`Avalonia.Headless.XUnit`) for views: bindings, key bindings, focus,
    drag and drop inside a window, tab rows, splitters and minimum sizes. They run the real controls
    with simulated input, with no window on the screen and no display server.
  - **Rendered-frame tests**, a few, for what something looks like: a theme, an accent, the zoom.
    They read pixels from a headless frame. They break on any visual change, so each one is there
    for a reason.
- **U4. Tests are deterministic.** The bundled fonts, a fixed theme, a fixed window size and a
  fixed scaling, so text measures the same on every machine. No test depends on the clock, the
  network or the user's settings.
- **U5. The whole unit test run stays fast**: a few seconds now, under a minute when the emulators
  arrive. Tests that need longer (for example running a machine for many frames) are marked
  `Slow` and run in CI, not on every local run.
- **U6. Coverage is measured and reported**, on every CI run, as a summary on the pull request.
  It is not a gate: no minimum percentage fails the build.

## 3. Code quality checks beside the tests

- **Q1. Warnings are errors**, in every build, locally and in CI.
- **Q2. The .NET analyzers are on**, at the "recommended" level, with the few rules that do not
  suit the project switched off in `.editorconfig`, each with a reason.
- **Q3. Formatting is checked.** `.editorconfig` holds the style; CI runs
  `dotnet format --verify-no-changes`, and `dotnet format` fixes it locally.
- **Q4. The publish settings are checked in CI.** If kits are trimmed or built with Native AOT
  (I3), their warnings are errors too, so a change that breaks trimming fails the pull request,
  not the release.

## 4. End-to-end tests

What Playwright can and cannot reach in this app:
- Playwright drives web pages. The new Klive IDE's own UI is drawn by Avalonia, not by a browser,
  so Playwright cannot click its buttons, tabs or menus. The headless UI tests (U3) cover those.
- Playwright **can** drive the WebView pages: the Monaco editor and any other page in `web/`.
  - In its own browsers (Chromium and WebKit) with the page loaded from the local files.
    Chromium is the engine of WebView2 (Windows), WebKit the engine of WKWebView (macOS) and
    WebKitGTK (Linux).
  - Inside the real app on Windows: WebView2 accepts a Chrome DevTools Protocol connection when
    the app starts it with `--remote-debugging-port`, and Playwright attaches with
    `connectOverCDP` (https://playwright.dev/docs/webview2). WKWebView and WebKitGTK offer no
    such connection to Playwright.

- **E1. End-to-end tests are few**, and each covers something no unit test can: the real page, the
  real browser engine, or the real app. The first set:
  - **The editor page in Chromium and WebKit**, with a test double standing in for .NET at the
    other end of the message protocol (TC5 in the UI shell plan): Monaco loads with no network
    access, text and edits pass both ways, the IDE's shortcuts are forwarded (CE6), Undo and Redo
    go to the IDE (CE7), and the theme and zoom messages apply.
  - **The real app on Windows**: start it, open a file, type, save, and check the file on disk and
    the editor's undo through the IDE.
- **E2. The E2E tests are written in C# with Playwright for .NET** (`Microsoft.Playwright`), as an
  xUnit project, so `dotnet test` runs them and no Node.js is needed. They are marked `E2E` and are
  left out of the default test run.
- **E3. Every kit gets a smoke test** in the kit workflow, on its own platform: the installed app
  starts with a `--smoke-test` switch, opens the main window and the editor page, and exits with
  code 0, or with an error code and a message. This needs no Playwright, so it runs on macOS and
  Linux too.

## 5. Install kits

- **I1. Kits from the first commit.** A workflow builds every kit from the start, so packaging
  problems show up while they are small.
- **I2. Platforms**, the same as the current Klive IDE's kits: Windows x64, macOS arm64 and x64,
  Linux x64 and arm64. Windows arm64 is added if it costs nothing more than another runner.
- **I3. Publish mode:** self-contained, so users need no .NET installed. Native AOT where it works,
  because it gives the smallest kit and the fastest start; trimmed ReadyToRun otherwise. The first
  kits try Native AOT; the WebView, the JSON of the page protocol and the settings must then use
  source-generated serializers instead of reflection. Each kit is built on its own platform,
  because Native AOT cannot cross-compile.
- **I4. Velopack makes the kits**, on every platform. Its formats match the current Klive IDE's:
  - Windows: an installer `.exe` and a portable `.zip`;
  - macOS: a `.pkg` installing `Klive IDE.app`;
  - Linux: an AppImage.

  Velopack also brings automatic updates, which a later plan can switch on. If Velopack does not
  fit (for example with Native AOT, I3), the fallback is one tool per platform: Inno Setup on
  Windows, `pkgbuild` or `hdiutil` on macOS, `appimagetool` on Linux.
- **I5. The kits are not signed**: there are no certificates.
  - macOS bundles get an ad-hoc signature, which Apple silicon needs to start the app at all.
    macOS still blocks a downloaded unsigned app; the user allows it once with System Settings >
    Privacy & Security > Open Anyway, or removes the download's quarantine flag with
    `xattr -dr com.apple.quarantine`.
  - Windows kits are unsigned, and SmartScreen warns until the user chooses to run them anyway.
  - The download page and the README say both.
  - The kit workflow keeps a place for signing, used only if signing secrets are added later, so
    signing can come without reworking the workflow.
- **I6. Kit size is tracked.** The kit workflow writes each kit's size to its summary, so growth
  is seen when it happens. The goal is well under the current 151-196 MB.
- **I7. One version number**, in `Directory.Build.props`. Kits are named
  `KliveIde-<version>-<platform>-<arch>`, and a kit built from a commit that is not a release adds
  the short commit hash.

## 6. GitHub workflows

- **G1. `ci.yml`: build and test on every pull request and every merge.**
  - Runs on every pull request and on pushes to `dotneteer/aui` (a merge is a push). Only the
    rewrite's branches hold `ci.yml`, so in practice these are pull requests into `dotneteer/aui`
    or into a work branch made from it.
  - **Optional runs on every push:** a repository variable turns on CI for pushes to any branch,
    so it can be switched on and off without editing the workflow.
  - Jobs:
    - build and unit tests on Linux, Windows and macOS, because the platforms differ (fonts, file
      paths, line endings, WebView engines);
    - the format check (Q3) and the coverage summary (U6), once, on Linux;
    - the editor page's E2E tests in Chromium and WebKit, on Linux;
    - the Windows app E2E test (E1), on Windows;
    - the documentation check (M3 in `DOCUMENTATION_PLAN.md`), on Linux.
  - A newer push to the same pull request cancels the older run.
  - One job, `ci`, collects the others' results; it is the check a ruleset requires.
  - Changes only to `.ai/` or other documentation finish the run at once, with success. The
    workflow still runs: a required check (G2) whose workflow is skipped by a path filter stays
    "pending" and blocks the merge.
- **G2. Merging into `dotneteer/aui` requires `ci.yml` to pass** (a ruleset on that branch).
- **G3. `kits.yml`: build the install kits.**
  - Started by hand from the Actions page, for any branch, and reused by the release workflow
    (G4).
  - One job per platform and architecture, each on a runner of its own platform; each builds its
    kits, runs the smoke test (E3), and uploads the kits as workflow artifacts.
  - It never publishes anything: the kits stay workflow artifacts, as in the current Klive IDE.
- **G4. A release workflow** that tags the commit, runs `kits.yml`, and publishes a GitHub release
  with the kits. It comes when there is something to release, not in the first steps.
- **G5. Workflows use pinned versions** of the actions and of the .NET SDK (`global.json`), and
  cache the NuGet packages and the Playwright browsers.

## 7. Developer commands

- **D1. Short commands for everyday work.** The plain `dotnet` commands work on their own; a small
  script, `build/klive.cs`, runs the ones that take several steps. It is a .NET 10 file-based
  app, run with `dotnet run`, so it works the same on macOS, Windows and Linux with nothing else
  installed:

  | Task | Command |
  |---|---|
  | Build | `dotnet build` |
  | Start the app | `dotnet run --project src/Klive.App` |
  | Unit tests (without `Slow` and `E2E`) | `dotnet test` |
  | All unit tests, `Slow` included | `dotnet run build/klive.cs -- test-all` |
  | E2E tests (installs Playwright's browsers the first time) | `dotnet run build/klive.cs -- e2e` |
  | Fix the formatting | `dotnet format` |
  | Build this platform's kits locally | `dotnet run build/klive.cs -- kit` |
  | Coverage report | `dotnet run build/klive.cs -- coverage` |

- **D2. The commands are documented in one place**, the README's "Building" section, and CI runs
  the same commands, so a passing local run means a passing CI run.

## 8. Branches

- **B1. `dotneteer/aui` is the rewrite's main branch**, for the next several months. Work branches
  start from it and merge back into it; CI (G1) and the kits (G3) run for it.
- **B2. Nothing from the rewrite merges into `master`.** `master` keeps the current Klive IDE and
  its releases. The rule stays until the project author revokes it.
- **B3. How the rule is enforced.** Several layers, because no single one covers every path:
  - **Separate histories.** The rewrite started from an empty history: `dotneteer/aui` and `master`
    have no common commit. GitHub refuses a pull request between them ("entirely different commit
    histories"), and `git merge` refuses them unless given `--allow-unrelated-histories`. This
    stops the accidental case, not a deliberate one.
  - **A guard check on pull requests into `master`.** A workflow on `master`,
    `guard-rewrite.yml`, fails a pull request when either holds:
    - its commits include the rewrite's first commit, `845fa309719fa7b9e3eb084d7d69445cbf7a5e2a`
      (every branch made from `dotneteer/aui` has it);
    - it adds files that only the rewrite has: anything under `.ai/`, or `*.cs`, `*.csproj`,
      `*.axaml` or `*.slnx` files. This catches rewrite files copied or cherry-picked without
      their history.

    It runs on `pull_request`. GitHub blocks `pull_request_target` on public repositories by
    default (enforced since 2026-12-02), so the first version, which used it, never started. With
    `pull_request`, a pull request runs its own copy of the check, so one that edits the guard can
    weaken it; the guard stops accidental merges, and editing it is a deliberate act. It only runs
    `git` commands on the pull request's commits, never their code.
  - **`master` requires that check.** A ruleset on `master` makes the guard a required
    status check, requires pull requests (no direct pushes), and blocks force pushes, with no
    bypass, not even for the repository's admin. Today `master` requires pull requests, but its
    protection does not apply to admins, so the owner can still push to it directly.
  - **Revoking the rule:** set the repository variable `ALLOW_REWRITE_INTO_MASTER` to `true`, which
    makes the guard pass; or remove the ruleset. Both are deliberate steps in the repository's
    settings, which is the point.
- **B4. Setting it up changes `master` and the repository's settings**: it adds one workflow file to
  `master` and creates a ruleset. It is done once, with the project author's go-ahead, as the
  first step of this plan; the current Klive IDE's code is not touched.

## Not in this plan

- Performance tests and benchmarks for the emulators; they get their own plan with the emulators.
- The documentation site.
- The developer and AI documentation; `DOCUMENTATION_PLAN.md` covers them.
- Changesets, release notes and the release process beyond G4.

## Steps

These are the foundation steps. They come before the UI shell plan's steps, and each is one pull
request into `dotneteer/aui`. The documentation plan's steps 1-2 run beside steps F2-F3.

- [x] **F1. Guard `master`** (B3, B4). Asks the project author's go-ahead first, because it changes
  `master` and the repository's settings.
  - Add `guard-rewrite.yml` to `master` and the ruleset on `master`, with no bypass.
  - **Tests:** a throwaway branch made from `dotneteer/aui`, and one with a copied `.ai/` file,
    each opened as a pull request into `master`, both fail the guard and cannot be merged; a
    harmless pull request into `master` passes. The throwaway pull requests are closed and their
    branches deleted.
  - As built: the guard came in Dotneteer/kliveide#1712 and was moved to `pull_request` in #1716;
    the ruleset is "Keep the rewrite out of master" (id 28865367). Tested with #1713 (joined
    history: blocked), #1714 (copied `.ai/` file: blocked) and #1715 (harmless: passed), all
    closed. A reopened pull request did not rerun the check; a new commit on its branch did.
- [x] **F2. The empty app** (R1-R3, U1-U5, Q1-Q3, D2; TC2 of the UI shell plan).
  - `global.json` (SDK 10.0.400 or a later 10.0 band), `Directory.Build.props`,
    `Directory.Packages.props`, `.editorconfig`, `Klive.slnx`.
  - `src/Klive.App`: an Avalonia app that opens an empty main window titled "Klive IDE", with
    Inter registered.
  - `tests/Klive.App.Tests`: the headless test setup and one test that the main window opens with
    its title.
  - `build/klive.cs` with its first commands, `test-all` and `coverage` (D1), and the README's
    "Building" section listing them (D2).
  - The test rules (U1, U3-U5) apply from here on to every step of every plan.
  - As built: `dotnet test` leaves out `Slow` and `E2E` through `build/default.runsettings`
    (set in `Directory.Build.props`); `test-all` passes `build/all.runsettings` instead, because a
    `--filter` on the command line only narrows the run further.
  - **Tests:** `dotnet build` has no warnings, `dotnet test` passes, `dotnet format
    --verify-no-changes` passes, on macOS.
- [x] **F3. CI** (G1, G2, G5, U6).
  - `ci.yml`: build and unit tests on Linux, Windows and macOS; format check and coverage summary
    on Linux; the optional any-branch runs behind a repository variable; documentation-only
    changes finish at once.
  - The ruleset on `dotneteer/aui` that requires `ci.yml` (asks the go-ahead first).
  - **Tests:** a pull request with a failing test and one with a formatting error are both
    blocked; a documentation-only pull request passes quickly.
  - As built: `.github/workflows/ci.yml`, with the repository variable `CI_ON_EVERY_PUSH` for the
    any-branch runs (since documentation step 1, in `ci-push.yml`, which calls `ci.yml`; its
    checks are named `push / …`, so a skipped push run never reports a check named `ci`);
    `.gitattributes` keeps LF line endings in Windows checkouts; the `coverage`
    command also writes its table to the job summary. A push CI ignores still shows as a skipped
    run in the Actions list. Tested with pull requests into the prototype branch: a failing test
    (#1718) and a formatting error (#1719) failed `ci` (about 80 seconds); a documentation-only
    change (#1720) passed in about 10 seconds; all closed. Dotneteer/kliveide#1717 (the prototype
    branch into `dotneteer/aui`) passed on all three platforms.
  - The ruleset is "Require CI on the rewrite" (id 28869494) on `dotneteer/aui`: the `ci` check,
    a pull request, no force pushes or deletion, no bypass. #1721, a failing test into
    `dotneteer/aui`, was blocked, and closed. Found while testing it: a push run also reported a
    skipped `ci`, which GitHub counts as passing, so a pull request looked mergeable until its own
    run finished. Now only `ci.yml`'s own runs (pull requests and `dotneteer/aui`) report `ci`.
- [x] **F4. Kits** (I1-I7, E3, G3, Q4).
  - The `--smoke-test` switch: open the main window, wait for it to render, exit with 0.
  - `kits.yml` with Velopack, one job per platform and architecture, ad-hoc signing on macOS, kit
    sizes in the summary, kits as workflow artifacts.
  - Native AOT first; if it fails, trimmed ReadyToRun, and the reason recorded in I3.
  - Found in F2: SDK 10.0.201 restored `Microsoft.DotNet.ILCompiler` 10.0.5 for Native AOT, which
    NuGet flags with a high-severity advisory (GHSA-p3jp-9v83-76w9). `global.json` now asks for
    10.0.400 or a later 10.0 feature band (the C# Dev Kit also needs 10.0.400); with SDK 10.0.404
    the AOT restore brings 10.0.15 and no advisory.
  - **Tests:** every kit's smoke test passes on its own runner; a kit installed by hand on the
    project author's Mac starts after Open Anyway.
  - As built:
    - Native AOT works on all six platforms, Windows arm64 included (runner `windows-11-arm`),
      with no trimming or AOT warnings; I3's fallback was not needed. `PublishAot` is set in the
      app project, so the AOT analyzers run in every build (Q4).
    - Velopack 1.2.161 is a local tool (`.config/dotnet-tools.json`). `--signAppIdentity -` signs
      the macOS bundle ad hoc, with the hardened runtime; without it only the binary carried a
      linker signature and `codesign --verify --strict` failed.
    - `dotnet run build/klive.cs -- kit` does the whole job, in CI too (D2): publish, pack, keep
      the Setup, Portable and AppImage kits (the update feed files wait for the release plan),
      name them `KliveIde-<version>-<commit>-<rid>-<kind>`, write their sizes, and start the
      packed app with `--smoke-test` (the portable zip on Windows and macOS, the AppImage with
      `APPIMAGE_EXTRACT_AND_RUN` under `xvfb-run` on Linux).
    - Kit sizes: 18.5-26.7 MB (Windows Setup 24-27 MB, every other kit 18-21 MB), against
      151-196 MB for the current Klive IDE.
    - While the current Klive IDE is in use, the kits install as "Klive IDE Preview"
      (`dotneteer.kliveide.preview`, Velopack id `KliveIdePreview`), so they do not replace it.
      The name is set in one place, the `kit` command.
    - `kits.yml` starts from the `kits` label on a pull request. `workflow_dispatch` is in it too,
      but GitHub offers it only for workflows that are also on the default branch, `master`.
    - On macOS, a `clang` other than Apple's first on the `PATH` (Homebrew's) fails the link with
      "library 'dl' not found". Put Apple's first for the command:
      `PATH=/usr/bin:$PATH dotnet run build/klive.cs -- kit`.
    - Tested with Dotneteer/kliveide#1722: all six kits built and passed their smoke tests in
      under four minutes. The project author installed the macOS arm64 `.pkg`, downloaded in a
      browser, by hand: after Open Anyway, "Klive IDE Preview" started.

The E2E tests (E1, E2) start with the code editor's plan: until Monaco is in, there is no page
for Playwright to test, and the smoke test covers the real app. The release workflow (G4) comes
with the first release.

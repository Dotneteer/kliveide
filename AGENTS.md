# AGENTS.md

Guidance for AI assistants working in this repository.

## Project Context

- This is the rewrite of Klive IDE (a retro-computer emulator and IDE) in **C# with Avalonia UI**.
  It starts from an empty history; the Electron/React version lives on the `master` branch of the
  same repository and is the reference for features and behavior, not for code structure.
- Naming used in conversations and plans:
  - **"the new Klive IDE"** is this workspace (the C# / Avalonia rewrite).
  - **"the current Klive IDE"** is the Electron/React version checked out at
    `/Users/dotneteer/source/kliveide`. Read it for reference; do not change it while working on
    the rewrite unless asked.
- AI-oriented notes live in `.ai/`; read the relevant ones before related work.
- `.ai/current-klive-features.md` is the inventory of everything the current Klive IDE does
  (machines, debugging, languages, UI, infrastructure). Check plans against it so nothing is lost
  by accident.
- Implementation plans live in `.ai/plans/` (conventions in `.ai/plans/README.md`). Before
  starting a larger change, look for its plan there; when asked to plan, write the plan there.

- The project author develops on macOS. Windows and Linux are supported targets, so check how a
  change behaves there too.

## Working Rules

- Preserve user changes in the working tree. Do not revert unrelated files.
- Prefer focused, reviewable changes with tests around touched behavior.
- Build and test with the .NET CLI (`dotnet build`, `dotnet test`) before reporting work as done.
- Keep the repository root short: developer-only material goes under `.ai/` (or a later agreed
  folder), not next to the source.

## Working Through Plan Steps

- Unless the project author says otherwise, stop after each step of a plan and wait for review.
  Do not start the next step on your own.
- When the author says to go on, first commit the previous step's changes, then start the next
  step.
- Do not merge branches or pull requests: the author decides the merging strategy.

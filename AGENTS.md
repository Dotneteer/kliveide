# AGENTS.md

Guidance for AI assistants working in this repository. Read it at the start of every task; read
the rest only when the task needs it.

## The project

- This is the rewrite of Klive IDE (a retro-computer emulator and IDE) in **C# with Avalonia UI**,
  on the `dotneteer/aui` branch. It starts from an empty history.
- **"The new Klive IDE"** is this workspace. **"The current Klive IDE"** is the Electron/React
  version on `master`, checked out at `/Users/dotneteer/source/kliveide`. It is the reference for
  features and behavior, not for code structure. Read it; do not change it unless asked.
- The project author develops on macOS. Windows and Linux are supported targets, so check how a
  change behaves there too.

## Where things are

- `README.md`: the build, test and start commands.
- `docs/architecture.md`: the big picture. `docs/contributing.md`: branches, tests, pull requests
  and the documentation rules, which apply to agents too.
- `src/<Project>/README.md`: what a project is for and the rules it keeps.
- `.ai/README.md`: the index of the AI notes, one line each, with when to read them.
- `.ai/plans/`: the implementation plans. Before a larger change, find its plan there; when asked
  to plan, write the plan there.

## Commands

| Task | Command |
|---|---|
| Build | `dotnet build` |
| Unit tests | `dotnet test` |
| All tests but E2E | `dotnet run build/klive.cs -- test-all` |
| Formatting | `dotnet format` (CI runs `dotnet format --verify-no-changes`) |
| Kits for this platform | `dotnet run build/klive.cs -- kit` |
| Documentation checks | `dotnet run build/klive.cs -- docs` |
| Lucide icons (after editing `src/Klive.Theming/Icons/lucide.txt`) | `dotnet run build/klive.cs -- icons` |

## Working rules

- Preserve user changes in the working tree. Do not revert unrelated files.
- Prefer focused, reviewable changes with tests around touched behavior.
- Build, test and check the formatting before reporting work as done.
- Documentation ships with the code it describes (`docs/contributing.md`). When you learn
  something a future task needs (a trap, a rule, a command), update the right note in `.ai/` in
  the same change.
- Keep the repository root short: developer material goes under `docs/` or `.ai/`.

## Working through plan steps

- Unless the project author says otherwise, stop after each step of a plan and wait for review.
  Do not start the next step on your own.
- When the author says to go on, first commit the previous step's changes, then start the next
  step.
- Do not merge branches or pull requests: the author decides the merging strategy.
- When the author has merged the work branch's pull request, start the next step on a new branch
  from `dotneteer/aui` (`docs/contributing.md`, Branches); do not merge `dotneteer/aui` back.

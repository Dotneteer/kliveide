# Contributing

How to work on the new Klive IDE: branches, tests, pull requests, and keeping the documentation
current. The build commands are in the [README](../README.md); the big picture is in
[architecture.md](architecture.md).

## Branches

- `dotneteer/aui` is the rewrite's main branch. Start work branches from it, and merge them back
  with a pull request.
- `master` holds the current Klive IDE. Nothing from the rewrite merges into it: a required check,
  `guard-rewrite`, fails any pull request that brings the rewrite's history or its files there.
- Larger changes follow a plan in `.ai/plans/`. A plan's steps each land as one reviewable commit
  on a work branch, such as `dotneteer/aui-prototype`. One draft pull request from the work branch
  into `dotneteer/aui` stays open, so CI checks every push; it is merged when the project author
  chooses, not after every step. After that merge, the next steps start on a new work branch from
  `dotneteer/aui`, with a new draft pull request; the merged branch is not merged back.

## Tests

Write tests with the code, not afterwards. There are three kinds:

- **Plain tests** for everything that does not need Avalonia: models, commands, settings, and
  later the emulators and languages.
- **Headless UI tests** (`[AvaloniaFact]`) for views: the real controls with simulated input and
  no screen.
- **Rendered-frame tests**, a few, that read pixels of a headless frame, for what something looks
  like. Each one is there for a reason, because any visual change breaks it.

Tests are deterministic: no clock, network or user settings. A test that takes long is marked
`[Trait("Category", "Slow")]`; `dotnet test` leaves it out, and CI runs it. End-to-end tests are
marked `E2E`.

Some tests need a ROM that Klive cannot ship, so they are skipped unless an environment variable names
your own copy: `KLIVE_TRDOS_ROM` (16K), `KLIVE_TC2048_ROM` (16K) and `KLIVE_TS2068_ROM` (24K, the HOME ROM
and then the EXROM). Never commit such a ROM.

## Pull requests

- CI builds and tests every pull request on Linux, Windows and macOS. Its `ci` check must pass.
- Add the `kits` label to build the install kits for every platform; each later push builds them
  again until the label is removed.
- The pull request template asks whether the documentation needed a change.

## Documentation

**One source for each fact.** Write a fact once, where its readers look for it, and point to it
from everywhere else.

| What | Where |
|---|---|
| What Klive is, how to build, test and start it | `README.md` |
| The big picture, as a story | `docs/architecture.md` |
| How to work on Klive | `docs/contributing.md` (this file) |
| What a project is for, its main types and rules | `README.md` in the project's folder |
| What a public type or member is for | Its XML documentation comment |
| Rules and traps for AI agents, plans | `AGENTS.md` and `.ai/` |

The rules:

- **Documentation ships with its code**, in the same pull request. A change to the big picture
  updates `architecture.md`; a change inside a project updates its `README.md` when it changes
  what the README says.
- **`architecture.md` tells a story**, top to bottom: what each part does and why, then how it
  connects to the parts around it. It names types and folders, but has no code listings and does
  not list every class. Diagrams are Mermaid.
- **Comments say why, not what.** Public members of the libraries have an XML documentation
  comment: one sentence on what it is for, and the rules a caller must keep. In a library, a
  missing one fails the build.
- **Notes for AI agents are standing briefs, not logs.** A note in `.ai/` is rewritten when
  something changes: new learning goes into the right section, outdated text goes, and history
  stays in git. Notes hold what agents need beyond `docs/`: rules, traps, how to check a kind of
  work. They point to `docs/` instead of retelling it.
- **Backticks mean it exists.** A path or a type name in backticks must exist in the repository;
  write a planned one in plain text. `dotnet run build/klive.cs -- docs` checks this, with the
  links and size limits, and CI runs it on every pull request.
- **Style:** short sentences, present tense, plain words, and the terms the plans define (region,
  pane, activity, document). Start each document with two or three sentences on what it covers.
- **When a plan is done**, its design facts that still describe the code move into
  `architecture.md` or a project's `README.md`. The plan stays in `.ai/plans/` as the record of why.

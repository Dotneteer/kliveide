# Documentation plan

**Status: ready.** The design is agreed and the steps are written. Steps 1 and 2 are built.

## Goal

The new Klive IDE is documented as it is built, in two kinds of documents:

- **for AI agents**: what they need to work well in this repository, laid out so they read as
  little as possible;
- **for contributors**: very concise, kept up to date, and easy for a person to follow. It explains
  the big picture as a fluent story and leaves the details to the code.

## How to read this plan

- Every statement is the agreed design.
- Items are numbered by section: H (human documentation), A (AI documentation), M (keeping it
  current).

## What the current Klive IDE teaches

Measured on its `master` branch (2026-12-06):
- `AGENTS.md` has 527 lines. An agent reads all of it at the start of every session, whatever the
  task.
- `dev/ai/` holds 34 notes, about 9,800 lines. One of them, the theming notes, has 3,937 lines.
  `dev/ai/README.md` is an index of "read this before that" rules, which works, but its entries
  have grown to paragraphs.
- Its best idea: a note is a **standing brief, not a log**. New learning is folded into the right
  section and replaces what it supersedes; history stays in git.
- There is no short, human-readable overview of the architecture. A contributor has to piece it
  together from plans, notes and code.

## The principle

**One source for each fact.** A fact is written once, where its readers look for it, and every
other place points to it. The contributor documentation is that source for how the code works;
the AI documentation adds only what an agent needs on top (rules, traps, where to look) and points
to the rest. Two copies of a fact drift apart; one copy can be checked.

## 1. Documentation for contributors

- **H1. A small, fixed set of documents.**

  | Document | What it holds | Size |
  |---|---|---|
  | `README.md` | What Klive is, how to build, test and start it (the commands of the build plan's D1), where to go next | One screen |
  | `docs/architecture.md` | The big picture, as a story: the parts of the app, how they talk, which thread runs what, how a key press reaches the emulator and a build reaches the editor | Under 10 pages |
  | `docs/contributing.md` | How to work on Klive: branches, tests, pull requests, the documentation rules of this plan | Two or three pages |
  | `README.md` in each project folder of `src/` | What the project is for, its main types, the rules it keeps, where its tests are | Under a page |

- **H2. `docs/architecture.md` tells a story.** It reads from top to bottom like a guided tour:
  each section opens with what the part does and why it exists, then how it connects to the parts
  around it. It names the important types and folders so a reader can jump into the code, but
  shows no code listings and does not list every class. Diagrams are Mermaid, which GitHub draws
  and which stays a text file that is easy to update.
- **H3. Details live next to the code.** A project's `README.md` holds what matters only inside
  that project. Public types and members of the libraries have XML documentation comments: a
  sentence on what it is for, and the rules a caller must keep. Comments say why, not what.
- **H4. Finished plans feed the documentation.** When a plan is done, its design facts that still
  describe the code move into `docs/architecture.md` or a project's `README.md`, in the story's
  own words. The plan stays in `.ai/plans/` as the record of why, marked done.
- **H5. Writing style**: short sentences, present tense, plain words, the terms the plans define
  (region, pane, activity, document). Each document starts with two or three sentences on what it
  covers, so a reader knows at once whether to read on.
- **H6. `docs/` is the agreed folder for contributor documentation** (AGENTS.md asks for an agreed
  folder for developer material outside `.ai/`). The root keeps only `README.md`.

## 2. Documentation for AI agents

- **A1. `AGENTS.md` stays short: under 80 lines.** It holds only what applies to every task: the
  project in two sentences, the working rules, the build and test commands, and a map of where
  things are. Everything else is in `.ai/` and is read only when a task needs it.
- **A2. `.ai/README.md` is the index, one line per note**: the note's name and when to read it
  ("Before changing the layout library, read `layout.md`"). Agents read the index, then only the
  notes their task names.
- **A3. Notes are standing briefs, not logs**, as in the current Klive IDE. A note is rewritten
  when it changes: new learning goes into the right section, outdated text is removed, history
  stays in git.
- **A4. Notes are small and shaped for skimming.**
  - Under 200 lines each. A note that grows past that is split by topic.
  - It starts with a three-line summary, so an agent can stop after it if that is enough.
  - Stable headings and numbered rules and decisions, so a note or a code comment can cite one
    ("rule L3") instead of repeating it.
  - File paths and type names instead of pasted code.
- **A5. Notes hold what the contributor documentation does not**: rules for agents (what to ask
  before doing, what never to do), traps met before, how to run and check a kind of work, and
  pointers into `docs/` and the code. They do not retell the architecture.
- **A6. Large reference material stays out of the reading path.** Documents such as
  `current-klive-features.md` (2,848 lines) are for searching, not reading: the index says so, and
  agents grep them for what they need.
- **A7. `.claude/CLAUDE.md` only imports `AGENTS.md`**, as now, so every agent reads the same rules.

## 3. Keeping it current

- **M1. Documentation changes ship with the code they describe**, in the same pull request. A
  change that alters the big picture updates `docs/architecture.md`; a change inside a project
  updates its `README.md` when it changes what the README says.
- **M2. The pull request template asks**, in one line, whether the documentation needed a change.
  Reviewers, human or AI, check it.
- **M3. CI checks what can be checked** (a job in `ci.yml`, the build plan's G1):
  - every link and every file path written in the documentation exists;
  - every type name in backticks in `docs/` and the project READMEs still exists in the code
    (a small checker, part of `build/klive.cs`);
  - the size limits of A1 and A4;
  - every project in `src/` has a `README.md`;
  - the build reports public library members without an XML documentation comment (H3).
- **M4. A documentation review at the end of each plan**: before a plan is marked done, its
  documentation is read once as a newcomer would read it, and fixed where it no longer matches the
  code. An AI agent can do the first pass.
- **M5. Agents keep their notes current as they work.** When an agent learns something a future
  task needs (a trap, a rule, a command), it updates the right note in the same change, as the
  project author asked for some notes in the current Klive IDE.

## Not in this plan

- The user documentation and the website (`kliveide.net`).
- A generated API reference site.

## Steps

Steps 1 and 2 run beside the build plan's foundation steps (F2-F3). After them, the documentation
grows with every step of every plan (M1), and step 3 repeats at the end of each plan.

- [x] **1. The skeleton** (H1-H3, H5, H6, A1-A3, A5, A7).
  - `README.md` with what Klive is and the build, test and start commands.
  - `docs/architecture.md` with its opening and the story so far (an app that opens a window), and
    `docs/contributing.md` (branches, tests, pull requests, the documentation rules).
  - `AGENTS.md` cut to under 80 lines, pointing to `docs/` and `.ai/README.md`; `.ai/README.md`
    as a one-line-per-note index, with `current-klive-features.md` marked as searched, not read
    (A6).
  - A pull request template with the documentation question (M2).
  - The writing rules (H2, H3, A3, A5) go into `docs/contributing.md` and apply from here on.
  - **Tests:** read through once as a newcomer: the README alone is enough to build, test and
    start the app on a clean machine.
  - As built: `AGENTS.md` has 52 lines; `src/Klive.App/README.md` is the first project README;
    the pull request template is `.github/pull_request_template.md`. Tested on a fresh clone with
    only the README's commands (build, both test commands, start with `--smoke-test`, the format
    check), and with a script that every link and path in the documents exists. Pull request
    Dotneteer/kliveide#1723.
- [x] **2. The checks** (M3).
  - A `docs` command in `build/klive.cs`: links and paths exist, backticked type names exist in
    the code, the size limits hold (A1, A4), every project in `src/` has a `README.md`.
  - XML documentation comments required on the public members of the libraries (the compiler's
    warning, an error under Q1 of the build plan).
  - The check runs as a job of `ci.yml`.
  - **Tests:** the checker's own unit tests, one per rule, each with a passing and a failing
    sample.
  - As built:
    - The rules are a library, `build/Klive.DocsCheck`, so they have unit tests
      (`tests/Klive.DocsCheck.Tests`, 13 tests); `build/klive.cs` references it with `#:project`.
    - Covered: `README.md`, `AGENTS.md`, `docs/`, the project READMEs and the notes in `.ai/`.
      The plans and `current-klive-features.md` are not checked, because plans name what does
      not exist yet.
    - A path is a backticked name with a known file extension, or with `/` and a first folder
      that exists, so branch names such as `dotneteer/aui` are not paths.
    - A type name is a backticked PascalCase name; each part must be a word of the code files. A
      dotted name that starts like a namespace or project must start with a real one, so a planned
      `Klive.Layout` fails even though both words occur in the code. This gave the rule
      "backticks mean it exists" in `docs/contributing.md`: a planned name goes in plain text.
    - Web links are not checked: the check must not depend on the network (U4).
    - Missing XML comments (CS1591) are errors in libraries only: `Directory.Build.targets`,
      read after each project file, turns the warning off when `OutputType` is not `Library`.
    - CI runs the checks as the `documentation checks` job, also for documentation-only changes.
    - The first run found four problems, all fixed: two planned libraries in backticks in
      `docs/architecture.md`, and two sample plan names in `.ai/plans/README.md`.
- [ ] **3. The end-of-plan review** (M4, H4), at the end of each plan: the plan's design facts
  that describe the code move into `docs/`, and a newcomer's read-through fixes what no longer
  matches.
  - Done for the UI shell plan (its step 28): `docs/architecture.md` gained the main window's
    story, and the READMEs' openings were brought up to date. The step stays open for the plans
    to come.

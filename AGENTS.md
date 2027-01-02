# AGENTS.md

Guidance for AI assistants working in this workspace.

## Project Context

- This is `klive-ide`, an Electron shell application with React renderers.
- Renderer code lives mainly under `src/renderer`.
- Future and archived implementation plans live in `dev/plans/`.
- Human- and AI-readable implementation pattern docs live in `dev/patterns/`; read the relevant docs before changing established patterns.
- Additional AI-oriented notes live in `dev/ai/`; read them before related work.
- Everything that is for Klive's developers and never ships lives in `dev/` (`dev/README.md`):
  `dev/ai/`, `dev/patterns/`, `dev/plans/`, `dev/changes/`, `dev/scripts/`, `dev/vendor/`,
  `dev/research/` and `dev/experiments/`. These were root folders until 2026-11-04 (`.ai/`,
  `.docs/`, `.plans/`, `.changes/`, `scripts/`, `vendor/`, `_input/`, `_experiments/`); an old
  path in a commit message, an old branch or the CHANGELOG means the `dev/` one. Keep the root
  short: a new developer-only folder goes in `dev/`, not next to `src/`.
- Local output of the checks and tools (doc-shot staging, visual-test runs, IDE-check homes,
  `i18n:todo` batches, ...) goes to the git-ignored `.local/`, one subfolder per tool.

## Working Rules

- Preserve user changes in the dirty worktree. Do not revert unrelated files.
- Prefer focused, reviewable changes with tests around touched behavior.
- Use direct imports to the file that owns a component. Avoid compatibility wrapper files that only re-export moved components.
- For layout primitives, import from `@renderer/controls/layout/<ComponentFile>`.
- Keep legacy folders only for components that still genuinely live there.
- Run focused tests first, then `npm run build:check`; run `npm run lint:renderer` when touching renderer React code.
- After moving or deleting component files, scan both alias and relative imports, then run `npx electron-vite build --config build/electron.vite.config.ts` to catch Vite import-analysis errors.

## Changesets And Releases

- User-visible changes are recorded as changesets in `dev/changes/`, **never by editing
  `CHANGELOG.md`** (it has no `## Unreleased` section any more). Read `dev/ai/changesets-guide.md`
  before writing one; the format is `dev/changes/README.md`.
- **Whenever the user asks for a commit, the commit includes a changeset** — create it with
  `npm run change -- --type <feature|fix|breaking|known-issue|internal> [--issue <n>] --text "..."`
  before committing, written in the CHANGELOG's voice (bold lead-in for a feature, a full sentence
  saying what was wrong for a fix).
- **Exception: a commit that completes only some steps or phases of a longer plan gets no
  changeset.** The changeset comes with the commit that completes the plan and describes the
  plan's result as a whole, not its last step. Say in one line that it is deferred and why.
- **The same applies without being asked** when a plan is finished or a bug is fixed: the commit
  that delivers it carries the changeset.
- **If it is not clear whether a changeset is needed, ask the user before committing** — e.g. the
  change may not be user-visible (refactor, tests, build, CI, docs only), it is unclear whether the
  work completes a plan or only a step of it, or it could be a `fix` or a `feature`. Offer the
  choices, including an `internal` changeset (no CHANGELOG entry, no version bump) and none.
- **One changeset per change, not per commit.** When a later commit on the same branch extends or
  corrects the same change, edit the existing changeset instead of adding a second one.
- **Every time a changeset is created or edited, show it to the user:** its path, its kind —
  **minor** or **patch** (or *none* for `internal` / `known-issue`) — and its full content in a
  fenced block. `npm run change` prints exactly this; after a hand edit, run
  `npm run change -- --show <file>`.
- Releases: `npm run release:prepare` opens the release PR; merging it runs
  `.github/workflows/release.yml`. Read `dev/ai/release-guide.md` first. `release-artifacts.yml` is the
  author's **private** build (workflow artifacts only) and must never tag, release or deploy. Its
  decisions (D1-D16) are at the end of `dev/ai/release-guide.md`.

## Documentation Site (`docs/`)

The docs site is a **separate npm package** with its own `package.json` and
`package-lock.json`. It is deliberately not an npm workspace: workspaces hoist,
which would force the Electron renderer and the docs site onto the same React
version. The Electron app stays on React 18; the docs site runs Nextra 4 +
React 19 + Next 16.

- Install its dependencies with `npm run doc:install`, not a root `npm ci`.
- Only `docs/content/` produces routes. `docs/authoring/` holds working notes
  that must stay off the public site.
- Pages live under `docs/content/<lang>/` (English in `en/`), in five navbar areas -
  `get-started/`, `guides/`, `reference/`, `under-the-hood/` (Klive's own documentation) and
  `library/` (the machines' own manuals, one folder per machine, always the last tab) - plus the
  book, which is reachable by URL but deliberately not linked anywhere (decision D6). The site's rules
  (R1-R7) and decisions are in `dev/ai/docs-site.md`.
- **The Library's manuals are imported, not written here.** The Cambridge Z88 User Guide, the
  Z88 Developers' Notes and the BBC BASIC (Z80) Reference Guide
  (`content/en/library/cambridge-z88/{user-guide,developers-notes,bbc-basic}/`) come from the
  cambridgez88.jira.com Confluence spaces through
  `node dev/scripts/import-z88-wiki.cjs --space UG|DN|BBCREF` (pictures to `public/images/en/z88-*/`, key
  legends to `<Key>`/`<Typed>` from `page-components/Z88.tsx`; links between the spaces stay on the
  site). BBCREF's one wiki page embeds a Google Doc: the script exports it and splits it into a page
  per section. A machine's guide in `guides/machines/` links to its manuals. They are English only.
  Once the reviewed pages are edited by hand, do not re-run the import over them; `--out <dir>`
  writes a fresh import elsewhere to compare against.
- **The website is translated through its own workflow**, never by hand-editing
  `docs/content/<lang>/`: `npm run doc:i18n:todo -- <lang>` / `doc:i18n:merge` (read
  `docs/i18n/TRANSLATING.md`). The landing page's and the chrome's texts are in
  `docs/i18n/{landing,ui}/en.json` with translator context, like the app's catalogs. The site's
  languages are the app's enabled languages (`docs/i18n/languages.json`, checked by
  `doc:i18n:check`, part of `doc:check`); a language is published once it has a `content/<lang>/`.
  Only `get-started/` is translated; other areas link to English.
- **After adding or removing a site language, delete `docs/.next`** before building: Nextra writes
  the locale list into a webpack module, and a cached build keeps the old list and fails with
  "{(intermediate value)}[a] is not a function" while collecting page data. CI builds are clean.
- Landing-page features carry a `since` version (`docs/landing/features.ts`) and appear only when
  the latest release tag has them.
- **Moving or renaming a page needs an entry in `docs/redirects.json`** (old path -> new path);
  `dev/scripts/build-doc-redirects.cjs` writes a redirect stub for it, and the route golden fails the
  build when an old URL disappears. **Every link to the old path moves too**, translations and the
  landing page's `features.ts` included: the stub is for outside links, and `next dev` writes no stubs,
  so a stale link is a "missing param in generateStaticParams" error there. `doc:check:links` fails
  on a link to any `redirects.json` key.
- **`docs/package.json` must keep `--webpack` on `dev` and `build`.** Next 16
  defaults to Turbopack, which rejects Nextra's non-serializable `mdxOptions` -
  and those options are what register the custom `z80klive` Shiki grammar used
  by 436 code blocks. The flag does not exist before Next 16.
- **The site's fonts are committed, not fetched** (`docs/fonts/*.woff2`, OFL licences beside them).
  `docs/app/fonts.ts` is generated by `node dev/scripts/build-doc-fonts.cjs`, which is run by hand to
  update them; never switch back to `next/font/google`, which downloads the fonts on every build and
  failed the v0.64.0 release's docs deploy on a Google response it could not parse.
- Adding a code fence in a language not listed in `mdxOptions...langs` in
  `docs/next.config.mjs` **fails the build**: Shiki v3 throws on unregistered
  languages where 0.14 fell back to plain text.
- `docs/patches/` carries a one-line `patch-package` fix for
  `nextra-theme-docs@4.6.1`, whose `<Layout>` cannot render without it
  (upstream shuding/nextra#5036; fixed in an unpublished 4.6.2). When
  `patch-package` starts failing, the upstream fix has shipped - delete the
  patch and the `postinstall`.
- Production is served from the root of the custom domain `https://kliveide.net/`
  (`docs/public/CNAME`, which must stay: without it the next deploy unbinds the
  domain). The deployment path is `NEXT_PUBLIC_BASE_PATH` (empty in
  `docs/.env.production`, `/preview/<branch>` for previews), never a hardcoded
  path and never keyed off `NODE_ENV`.

- **Guides screenshots are generated, never hand-captured**: the `guides-*` recipes in
  `dev/scripts/doc-shots/recipes/` write `docs/public/images/en/guides/<group>/<page>/*.webp`, shown with
  `<Shot>`. `doc:check:guide-images` fails on the pre-redesign images. The structure and page standard
  are `dev/ai/docs-site.md`, "The Guides".
- **Links in `docs/content/` are absolute** (`/en/guides/...`): pages are served with a trailing slash,
  so a relative `./sibling` link resolves *under* the page; `doc:check:links` now resolves and fails them.
- **Klive's own pages pass a wording check** (`doc:check:prose`, part of `doc:check`): no em dashes or
  spaced en dashes, no buzzwords ("powerful", "seamless"), no filler ("simply", "easily", "let's",
  "Note that", "just" that adds nothing). Under the Hood keeps "let's", "simply", "just" and "easily":
  its voice is the author's (`dev/ai/hardware-articles-guide.md`). A line that must keep one says why
  with `{/* prose-ok: <why> */}`. The landing page's design rules are `docs/design.md`.

- **Before planning or writing an "Under the hood" article about how a machine works** (like the ZX
  Spectrum Next screen series in `docs/content/en/under-the-hood/emulator-internals/next-display/`),
  **read `dev/ai/hardware-articles-guide.md`**: the structure, the explaining and figure rules, and the
  corrections the project author made while reviewing that series. Fold any new lesson from a review into
  that file.

- **Screenshots can be generated rather than hand-captured.** `dev/scripts/doc-shots/` launches
  Klive under Playwright's Electron driver, drives it through the IDE's own command prompt,
  and captures element-scoped PNGs — no manual cropping, no window chrome. Output stages to
  `.local/doc-shots/` for review; `DOC_SHOTS_OUT=docs/public/images` publishes. Read
  `dev/ai/doc-screenshots-guide.md` before using or extending it: it carries the command
  vocabulary, the settings-seeding that makes runs reproducible, and the fixture-project
  guard that keeps a recipe away from a real `~/KliveProjects` folder.

A pull request that touches the site runs `doc:build` and `doc:check` in CI (`.github/workflows/check-doc.yml`;
its `paths` list what the build reads, so a new input goes there too).
Verify a docs change with `npm run doc:build && npm run doc:check`, which
diffs routes and assets against `docs/goldens/`, audits every
internal link, and asserts the Z80 syntax highlighting actually rendered. The
last of those exists because a lost grammar leaves every page present and
merely uncoloured, which no route diff can see.

## Localization (UI languages)

- **Every new user-facing text goes through `t()`** with an English entry and translator context in
  `src/common/i18n/locales/en/`; read `dev/ai/i18n-guide.md` before adding or changing UI text. No
  string concatenation or hand-made plurals; keys at definition, text at display.
- Run `npm run i18n:keys` after adding keys; `npm run i18n:check` (part of `build:check`) is the gate.
- Never write translations for other languages in a feature change: they come through
  `npm run i18n:todo` / `i18n:merge` (`src/common/i18n/locales/README.md`). How it is built, and the
  pattern for localizing a new language or area, is `dev/ai/localization.md`.

## Feature Roadmap And Competitive Analysis

- `dev/plans/CLOSING_THE_GAPS_PLAN.md` is the roadmap for features where Klive is weaker than other
  Spectrum/Next tools; its Decisions section (standalone IDE, DeZog-compatible conventions, ROM
  annotations written from scratch) is binding.
- **Whenever a feature from that plan is implemented, update the comparison table (§2) and the
  gap table (§4) in `dev/plans/LANDING_PAGE_COMPETITIVE_ANALYSIS.md` in the same change**, and mark
  the feature as done in the roadmap. This is a standing instruction from the project author.

## The Klive assembler: CPU-neutral core and the Z80

- `src/main/compiler-common/` is the **CPU-neutral assembler core** (lexer, parser, expressions, symbols,
  macros, structs, loops, fixups, segments); it imports no CPU and no machine
  (`test/architecture/assembler-boundaries.test.ts`). `src/main/z80-compiler/` layers the target machines
  (`Z80MachineAsmParser`, `Z80MachineAssembler`: models, banks, `.savenex`, `.dma`, `.copper`, `.defzx`) and
  then the Z80 (`Z80AsmParser`, `Z80Assembler`). `test/asm-core/toy-cpu.ts` is a minimal CPU built on the core
  alone: read it before adding a CPU or moving code between the layers.
- `src/main/m6502-compiler/` is the **Klive 6502 assembler** on the same core (no Z80 import, pinned by
  `assembler-boundaries.test.ts`): `.k6502.asm` files, `.model C64|VIC20|C264|C128`, zero-page
  optimisation with `z:`/`a:` overrides, `<`/`>` byte selectors (the core's `supportsByteSelectors`
  hook), undocumented opcodes behind `asm6502.undocumentedInstructions`. Its opcode table
  (`m6502-opcodes.ts`) is the one source of the mnemonics: the highlighter reads it, and
  `test/m6502-assembler/m6502-roundtrip.test.ts` checks all 256 opcodes against the 6502 disassembler.

## Shared Z80 back end and source-level debugging

- **Every language Klive compiles itself is a front end on one back end** (`src/main/z80-backend/`):
  it lowers to MIR and calls `compileModule` (`link/compile-module.ts`); it never optimises, selects
  instructions, writes Z80 text (only the source's own inline asm), runs the assembler or builds debug
  tables of its own. Read `dev/patterns/z80-backend-frontend-guide.md` before adding or changing a language.
- MIR types are representations (`mir/representations.ts`), and **every operation whose meaning
  differs between languages states it** (`rounding`, `overflow`, `toInt`, `shift`, `truth`); the
  verifier rejects a missing one and one not implemented yet. Klive BASIC states its own in
  `src/main/kbasic/ir/types.ts`. A new meaning needs selector support, the folder and a MIR-level test.
- The runtime is in packages: the back end's `core` and `zx` (`src/main/z80-backend/runtime/`, read
  its README) and each language's own (Klive BASIC's in `src/main/kbasic/runtime/`). A module declares
  its register contract with `; @abi Name(regs)`. Run `npm run runtime:bundle` after changing a module.
- `test/architecture/boundaries.test.ts` enforces the boundaries (the back end imports no language; a
  language imports only the front-end API files; the debug core imports no language and names no
  language construct). `test/z80-backend/snapshot/` pins every corpus program's output at every level:
  a back-end refactoring keeps it byte-identical (`BACKEND_SNAPSHOT_UPDATE=1` re-records it, a reviewed
  change). The test-only "mini" language (`test/z80-backend/minilang/`) must keep compiling and running.
- **The source-level debugger is language-neutral** (`dev/patterns/source-debugging-model.md`):
  the model (version 2) speaks in representations and neutral call/activation kinds; language
  specifics come from the producer (`typeLabel`, `errorStop`, labels) or a plugin in
  `src/renderer/appIde/debugger/languages/` (watch parser, value formatting), which only `registry.ts`
  imports. Old sidecars are upgraded on read (`src/common/utils/source-debug-upgrade.ts`).

## Klive BASIC (the ZX BASIC compiler)

- **Switched off (2026-11-04):** Boriel BASIC builds every BASIC program; Klive BASIC stays in the
  codebase, its tests keep passing, and the switch is commented out at every `KLIVE-BASIC-OFF:`
  marker (`dev/ai/klive-basic-switch.md`, which says how to turn it back on). Its user docs
  are off the site in `docs/authoring/klive-basic/`. User-facing docs name Boriel BASIC (a beta) only.
- The plan was implemented and closed (2026-11-04); its durable record is `dev/ai/kbasic/compiler.md`.
  Read its "Provenance (hard rule)", "Decisions" (D1-D12, D-C1-D-C6) and "Guarantees" (G1-G6)
  before any work on it; "Readiness (R1-R18)" and "Open" say what is left.
- **Provenance rule — a hard requirement of the project author:** no code from upstream
  `boriel-basic/zxbasic` (AGPL compiler, runtime, libraries) or from NextBuild's compiler fork is
  copied, converted or translated into Klive, and the upstream compiler is never read for design.
  Upstream may be read only to discover language and interface facts, recorded in Klive's own words.
  **Running** an installed upstream `zxbc` as a behavioural oracle is allowed (plan D12): only the
  observed results of Klive's own test programs are recorded, never generated code, and never in CI.
- References: `dev/ai/zxbasic-syntax/` (the language spec, the only language reference; refresh with
  `node dev/scripts/zxbasic-syntax-check.cjs`) and `dev/ai/kbasic/` (runtime ABI, CODEBANK contract,
  integration map, documented library API).
- The standard library is Klive BASIC source in `src/main/kbasic/stdlib/` (read its `README.md`),
  written only from the documented API in `dev/ai/kbasic/stdlib-api.json`. Regenerate the bundle with
  `npm run runtime:bundle` after changing it.
- Execution tests run on the real WASM cores: `test/harness/sp48/` (48K with the real ROM, booted
  to BASIC; read its README) and `test/harness/zxnext/`.
- New language behaviour gets a program in the test corpus, `test/kbasic/corpus/<area>/<name>.zxbas`,
  with `'@expect` header lines (`test/kbasic/corpus/corpus-run.ts`'s header comment lists them); the runner also fails on
  the debug-info validator's problems and checks SP at every statement entry (G4).
  `dev/scripts/kbasic-ide-check.cjs` checks breakpoints, the execution point and the source-level debugger
  (stepping, return points, the Call Stack and Variables panels, error stops) in the running IDE.

## Boriel BASIC (the external zxbc 2.x)

- Boriel BASIC is **the** BASIC compiler, a beta (`zxbasic.compiler` is ignored while Klive BASIC is
  switched off; see the Klive BASIC section). Its plan is closed; the record is `dev/ai/boriel/`.
  Read `dev/ai/boriel/README.md` and `dev/ai/boriel/integration.md` (how it is built, the decisions)
  before touching `src/main/boriel-integration/`; the other notes record what zxbc 2.0.0-beta29
  actually does. **What is still open is `dev/ai/boriel/technical-debt.md`**: when an item there is
  done or decided, record it and remove it.
- The setup kits live in `dev/vendor/boriel-basic/` (`kit.json` tracked, archives fetched and
  git-ignored). Test fixtures in `test/boriel/fixtures/` are zxbc output: regenerate them with
  `npm run boriel:fixtures`, never edit them. `dev/scripts/boriel-ide-check.cjs` checks the running IDE.
- **When the developer asks to update Klive to the latest (or a particular) Boriel BASIC version,
  follow `dev/ai/boriel/updating.md`**: the action list for a bump, from finding the version and the
  licence question to the fixtures, the checks and the records.
- The Klive BASIC provenance rule still applies: the kit's runtime and stdlib are never read to
  design Klive BASIC.

## LZ80N (the external lz80nc) and the tool setup dialog

- `.lz80n` files build with the user's `lz80nc` (ZX Spectrum Next only, `src/main/lz80n-integration/`). Source-level
  debugging needs 2.2.0 (`--debug`). `lz80n-debug-adapter.ts` also reads facts from the exact code LZ80N writes, so a new
  LZ80N version means renewed fixtures and a test run: `dev/plans/LZ80N_INTEGRATION_PLAN.md`, §10.
- `lz80nc` never runs in CI: tests replay the recorded output in `test/lz80n-int/fixtures/` (read its README).
  `dev/scripts/lz80n-ide-check.cjs` checks the running IDE with a real compiler.
- A tool that is one executable is set up through one dialog (`dialogs/toolSetup/`) and one service
  (`src/main/tool-install/external-tool-service.ts`): a new one is an entry in `src/common/tools/externalTools.ts` and
  `src/main/tool-install/external-tools.ts`, not a copy.

## Sinclair BASIC listings

- `.sbas` files (language `sinclairbas`) are Spectrum BASIC as numbered text: the ROM itself checks
  every line, Run puts the program at PROG and types RUN, Export writes a tape or disk, and the BASIC
  Listing panel saves the machine's program back as a listing (`expbas`). No debugging, by decision.
  **Read `dev/ai/sinclair-basic.md` before changing them**: where things are, the pinned ROM entry
  points, the round-trip guarantee, and that zmakebas is only ever run as an oracle.

## ZX Spectrum Next Test Harness

- **Test ZX Spectrum Next hardware behaviour with the harness in `test/harness/zxnext/`; read its
  `README.md` first.** It runs the real machine (the WASM core) and drives it only through
  ports, NextRegs, memory, registers, the displayed picture and audio - no mocks.
  - Scripted tests (`createSession`): any component - Copper, sprites, Layer 2, tilemap, palette,
    TurboSound, DAC, CTC, DMA, interrupts, MMU. They live in `test/zxnext-hw/<component>/`.
  - Screen cases (`test/visual/<suite>/<case>/`): pixel tests judged by probes, goldens and AI
    review, optionally through real NextZXOS `.nexload` in Chrome - `npm run test:visual`.
    Read `dev/ai/visual-tests-guide.md` before writing one.
- New tests for Next hardware behaviour go in `test/zxnext-hw/` through the harness. The mock-based
  device tests are gone: there is one Next machine, the WASM core, and its reference is the VHDL of
  the model's core version, fetched by `npm run next-fpga:fetch` into `dev/vendor/next-fpga/<version>/`
  (never committed; Klive's VHDL comments are patches in `dev/vendor/next-fpga/comments/`), not a second
  emulator.
  `test/wasm/zxNext/` keeps what the harness cannot reach - the loader, the machine lifecycle,
  checkpoints, the debug loop, boot traces, IDE-facing state.
- Missing a capability? Add a session method (README: "Adding a method"), do not reach into
  `session.machine`.

## ZX Spectrum Next models (board and core versions)

- Each Next model is a profile (`src/emu/machines/zxNext/nextProfiles.ts`): a board and a core
  version, with its own WASM artifact, VHDL version, NextReg set (`nextRegSets/`), ROM set and SD
  card. Read `dev/ai/zxnext-models.md` before adding a model or a version-dependent
  behaviour. Nothing reads "which Next" from a literal: it comes from the active profile.
- **The Next's ROMs are read from the distribution's image, never from a file** (`src/main/next-distro/`,
  plan `dev/plans/NEXT_DISTRIBUTION_PLAN.md`): System/Next is SpecNext's, so Klive downloads it to the
  user's computer. `npm run next-distro:fetch` makes the images in the git-ignored `.local/next-distro/`
  for tests, tools and a development Klive; never commit, publish or upload them. Tests use
  `readNextRom()`, `readPublicFile()`, `nextSdBaseImage(setId)` and `copySdCard()` (an image is
  read-only); tools use `dev/scripts/next-distro/images.cjs`. A set is recorded in
  `src/common/zxnext/nextRomSets.json`; its facts (key-wait loop, tape trap) are proved by
  `test/zxnext-hw/rom/rom-facts.test.ts`.
- **A Next model starts only when its distribution is here**: `ensureNextDistribution` is the first step of
  `setupZxSpectrumNext`, and opens the download dialog (`dialogs/nextDistro/`). Declining keeps the running
  machine; at startup a stand-in runs and the settings keep the Next. A model's SD card is a writable copy
  of the distribution's image (`workingCards.ts`).
- **No file of the distribution and no SD card image may be committed or packaged**: `npm run next-files:check`
  (a unit test, and a step of every release job) fails on one, by name or by bytes. Klive's own `.rom.dis`
  sidecars stay. A new ROM set is recorded with `npm run next-distro:record -- <setId> --ref <ref>`.
- A version-sensitive hardware test runs every profile (`createSession({ profile })`,
  `forEachProfile`); one that runs only one profile is a review smell.

## Sinclair ZX80 / ZX81

- One C/WASM core runs both machines: `src/emu/machines/zx8081/wasm/` - read its `README.md` (how
  the ULA maps onto the shared Z80's hooks, the picture, the tape) before changing it. The decisions of both
  ZX80/ZX81 plans (closed 2026-11-04), the provenance rules, the virtual keyboard's design and what is
  open are in `dev/ai/zx8081.md`; the ULA logic is ported from Clock Signal (MIT), so derived files keep
  its copyright line and `THIRD_PARTY_NOTICES.md` carries the notice.
- Test with the harness in `test/harness/zx81/` (real ROM, boot to the K cursor, typing, `.P`/`.O`
  loading, the debugger); hardware tests go in `test/zx8081-hw/`. Screen goldens are recorded only
  after the picture was checked by eye (`ZX8081_GOLDENS_PNG=<dir>` writes them).
- Typed keys need 4 key-free frames between them (the ROM's debounce); see `Zx8081WasmHost.typeText`.
- Machine code for them (`.model ZX80`/`ZX81`, `.defzx`, Run/Debug as a `1 REM` program, `.p`/`.o`
  export) is recorded in `dev/ai/zx8081.md`, "Machine code decisions" and "How code injection works". The program image is
  built in one place, `src/common/zx8081/programImage.ts`, for injection and export alike.

## Videoton TVC

- One C/WASM core runs the TVC 64K and 64K+: `src/emu/machines/tvc/wasm/` - read its `README.md`
  (the half-T clock, the clock stretch, the video steps, sound, tape, the HBF card) before changing
  it. The decisions, as-built notes and what is open are `dev/ai/videoton-tvc.md` (the plan was closed on 2026-11-04); the research pack is
  `dev/research/videoton-tvc/` (`TVC_VIDEO_GENERATION.md` for the picture).
- Provenance (plan D1): Klive's own code. rtvc (MIT) and MAME (BSD) are read for interface facts;
  rtvc's ROM listings never feed shipped `.rom.dis` sidecars.
- Test with the harness in `test/harness/tvc/` (real ROMs, `bootToBasic`, typing, tapes, disks, the
  debugger); hardware tests go in `test/tvc-hw/`. Pictures are pinned by hashes only after they
  were checked by eye.
- Run puts code in $1A30-$BBFF and has BASIC call it (`LOMEM`, `C=USR(entry)`); the rules are one
  module, `src/common/tvc/codePlacement.ts`, shared by Run, Inject and the `.cas` export.
- The HBF floppy card (`MC_TVC_HBF`) runs on the shared WD1793 (`src/emu/machines/common/wasm/wd1793.c`,
  also the Beta 128's): a change there rebuilds both cores, and the 128K core must stay unchanged.

## Enterprise 64/128

- One C/WASM core runs the Enterprise 128 and 64 (machine `ep`, models `ep128`, `ep64`):
  `src/emu/machines/enterprise/wasm/` - read its `README.md` (the half-T clock and NICK's exact
  rational phase, the slot stepper and the LPT, the stretch, DAVE, sound, `FILE:`, tape) before
  changing it. The research pack is `dev/research/enterprise128/`.
- Provenance: Klive's own code, written from the research pack. Clock Signal (MIT) and MAME
  (BSD) may be read for interface facts; GPL sources (ep128emu, Xep128, the FPGA core) are not read for
  design, and ep128emu is only run as an oracle, recording observed results. The ROMs are bundled under
  the rights holder's free-use permission (`src/public/roms/ep-roms-readme.txt`); the `FILE:` ROM is
  Klive's own source (`src/emu/machines/enterprise/fileio/`), pinned by a test to its image.
- Test with the harness in `test/harness/enterprise/` (real ROMs, `bootToBasic`, typing, the LPT and
  `screenText()`, DAVE, a bare machine); hardware tests go in `test/ep-hw/`. Pictures are pinned by
  hashes only after they were checked by eye (`EP_SHOTS_PNG=<dir>` writes them).
- Run stages the program as `KLIVE.COM`, served from memory by the `FILE:` device, and types
  `LOAD "FILE:KLIVE.COM"` at IS-BASIC's prompt; EXOS starts it at $0100, so the program sets its own
  stack. The rules ($0100-$BFFF, the `JP entry`) are one module, `src/common/enterprise/codePlacement.ts`,
  shared by Run and the `.com` export.
- The EXDOS card (`MC_EP_EXDOS`, `ep-exdos.c`) runs on the shared WD1793 (`src/emu/machines/common/wasm/wd1793.c`)
  in its 1770 variant (`WD1793_VARIANT == 1770`): a change there rebuilds the Beta 128's and the TVC's
  cores, which must stay byte-identical.

## SAM Coupé

- One C/WASM core runs the SAM Coupé 512K and 256K (machine `sam`, models `sam512`, `sam256`):
  `src/emu/machines/samcoupe/wasm/` - read its `README.md` (one clock and the frame from the frame
  interrupt, the cell stepper, contention, the picture, the SAA, the drives, the boot loader, tape) before
  changing it. Decisions, rules and what is open: `dev/ai/sam-coupe.md`; the research pack
  `dev/research/sam-coupe/`.
- Provenance (D1): Klive's own code from the research pack. SimCoupé, MAME's GPL SAM driver, ZEsarUX,
  the FPGA cores and pyz80 are not read for design (ZX-Uno's core not at all); SimCoupé is only run as an
  oracle. The ROMs (3.0 default, 3.1) are bundled under Andy Wright's 2008 grant
  (`src/public/roms/sam-roms-readme.txt`); `SamRoms.ts` is the one place that names them. ROM 3.0 ships
  annotated to level 2, both pages (`sam-rom30.rom.dis`), and ROM 3.1 by `inherits` (`sam-rom31.rom.dis`). Read
  `dev/ai/rom-annotations/sam-authoring-guide.md` first: rule D4, the decoder's inline data, the helper method.
- Test with the harness in `test/harness/samcoupe/` (real ROM, `bootToCopyright`, `bootToBasic`, typing,
  pages, ports, a bare machine in `test/sam-hw/bare.ts`); hardware tests go in `test/sam-hw/`. Contention is
  pinned to Simon Owen's measured timings; pictures are pinned by hashes only after they were checked by
  eye (`SAM_SHOTS_PNG=<dir>`). ROM landmarks (the copyright key wait) come from running the ROM.
- Run boots the program from a disk: Klive's own boot loader (`src/public/sam/sam-klive-boot.asm`, at most
  501 bytes, image pinned by a test) loads it through the emulated VL1772 after a key leaves the copyright
  screen (that key is consumed) and F9 is pressed. The placement rules (page 1 at 8000h, Run's HMPR = 1)
  are one module, `src/common/samcoupe/codePlacement.ts`, shared with the `.mgt` export.
- The drives are two WD1772s on the shared `wd1793.c` (`WD1793_VARIANT 1772`, the file included twice): a
  change there rebuilds the Beta 128's, TVC's and Enterprise's cores, which must stay byte-identical.

## Southern Cross

- One C/WASM core runs the Southern Cross Z80 trainer (machine `scross`, model `sc33`, `.model SouthernCross`):
  `src/emu/machines/southernCross/wasm/` - read its `README.md` first. Decisions D1-D13, the rules and the open
  questions are `dev/ai/southern-cross.md`; every hardware number is cited in
  `dev/research/southern-cross/README.md`. Do not add a hardware fact without a citation.
- It has no screen: it shows a **front panel** (digits, LEDs, keypad) built on the shared framework in
  `dev/ai/front-panel-machines.md`, which the next machine without a screen reuses.
- Provenance (D1): Klive's own code. The SCM 1.8 monitor (MIT) ships unchanged; its annotations are imported
  from its own listing (`dev/ai/rom-annotations/sc-authoring-guide.md`), an exemption to rule D4.
- Test with the harness in `test/harness/southernCross/` (real monitor, keypad, `systemCall(n)` from the
  monitor's table); hardware tests go in `test/sc-hw/`. Timings are pinned by counting cycles.
- Run injects the code and presses Fn 0 (GO) on the keypad model; the placement rules are one module,
  `src/common/southernCross/codePlacement.ts`, shared by Run, the Intel HEX export and the `.hex` import.
- The shared opt-in I/O log (`src/emu/z80/wasm/z80-io-log.c`) and the I/O Log document work for any core that
  includes it; a machine's port map (`IoPortMap`) names devices, masks port breakpoints and comments the
  disassembly.

## TEC-1

- One C/WASM core runs the Talking Electronics TEC-1 and its revisions (machine `tec1`, models `tec1`, `tec1b`,
  `tec1d`, `tec1f`, `.model TEC1`): `src/emu/machines/tec1/wasm/` - read its `README.md` first. Decisions D1-D13,
  the rules, the monitors' run recipes and the open questions are `dev/ai/tec-1.md`; every hardware
  number is cited in `dev/research/tec-1/README.md`. Do not add a hardware fact without a citation.
- It shares the trainer layer with the Southern Cross (`src/emu/machines/common/wasm/trainer/`,
  `TrainerWasmMachine.ts`, `src/common/trainer/codePlacement.ts`, `test/harness/trainer/`): a change there runs both
  machines' suites. Unlike the Southern Cross, a key raises **NMI**, shown as a row in the I/O log.
- ROMs (D2): MON-1, 1A, 1B and 2 ship under the GPL with their readme; SCM 1.8 (TEC-1F) under MIT. **JMON and the
  utilities ROM are the user's files: never ship, fetch or commit them.**
- Test with the harness in `test/harness/tec1/` (real monitors, keypad, `litText()`); hardware tests go in
  `test/tec1-hw/`. JMON tests run only when `TEC1_JMON` names an image. Monitor facts come from the listings and are
  proved on the core; MON-1 itself drops about one key in 35, so a test typing many keys checks for the beep.
- Run waits at the monitor's key loop, writes its address variable and presses its keys
  (`src/common/tec1/monitors.ts`); the placement rules are one module, `src/common/tec1/codePlacement.ts`, keyed
  by monitor and shared by Run, Export and the `.hex` import.

## TEC-1G

- One C/WASM core runs the TEC-1G (machine `tec1g`, model `tec1g`, `.model TEC1G`): `src/emu/machines/tec1g/wasm/` -
  read its `README.md` first. Decisions D1-D16, the rules, the traps and the open questions are `dev/ai/tec-1g.md`;
  the plan is `dev/plans/TEC1G_PLAN.md`; every hardware number is cited in `dev/research/tec-1g/README.md`. Do not
  add a hardware fact without a citation.
- It is on the trainer layer with the TEC-1 and the Southern Cross (a change there runs all three suites) and adds the
  shared HD44780 (`common/wasm/hd44780.c`) and the bit-banged serial line (`common/wasm/trainer/bitbang-serial.c`),
  which the machine-neutral Serial Terminal document talks to (`SERIAL_MACHINES`).
- ROMs (D2): DIAGs ships under the GPL; the TEC-1's monitors are reused. **MON3 is the user's file** (Q2): never commit
  or ship it; tests that need it skip without `.local/tec1g/mon3.rom` or `TEC1G_MON3`. JMON stays the user's file.
- Test with the harness in `test/harness/tec1g/` (`lcdText`, `litText`, `serialSend`, `serialText`); hardware tests
  go in `test/tec1g-hw/`. `diags.test.ts` runs the shipped DIAGs as the integration test, with no MON3. Cross-core
  suites run the 1G under MON-1B on keypad NMI. `dev/scripts/tec1g-ide-check.cjs` checks the running IDE.
- Run waits at the monitor's key loop, writes its address and presses AD and GO (`src/common/tec1g/monitors.ts`); the
  placement rules are `src/common/tec1g/codePlacement.ts`, keyed by the monitor the chip and switches select.

## Z80-MBC2

- One C/WASM core runs the Z80-MBC2 (machine `mbc2`, `.model Z80MBC2`): `src/emu/machines/mbc2/wasm/` - read its
  `README.md` first. Decisions D1-D13, the rules, the traps and the open questions are `dev/ai/z80-mbc2.md`; every
  hardware number is cited in `dev/research/z80-mbc2/README.md`. Do not add a hardware fact without a citation.
- The board has no ROM and no screen: its firmware **IOS** is modelled as a device behind two ports, and a VT100 terminal
  in the core (`common/wasm/vt-terminal.c`) is the screen. It extends `Z80BoardWasmMachine`, the layer under the
  trainers' classes: a change there runs the trainers' suites too.
- **None of the board's software ships, is committed or is fetched in CI** (D2): the SD card is a folder the user picks.
  `npm run mbc2-sd:fetch` gets it into `.local/z80-mbc2/` for the local tests that need it, which skip without it.
- Operations are named from one table, `src/common/mbc2/iosOperations.ts`. A card request is raised at an `OUT` and
  answered before the next instruction. CP/M disks are `src/common/diskfs/cpmfs.ts`, edited only while the machine is stopped.
- Test with the harness in `test/harness/mbc2/`; hardware tests go in `test/mbc2-hw/`.
  `dev/scripts/mbc2-ide-check.cjs` checks the running IDE.
- Run boots the program through IOS without a card, or as `KLIVE.COM` under CP/M 2.2 on a drive P: that Klive keeps in
  memory; the rules are `src/common/mbc2/codePlacement.ts`, shared by Run and the exports.

## RC2014

- One C/WASM core runs the RC2014 kits (machine `rc2014`, models `classic2`, `mini2`, `mini2cpm`, `pro`, `zedpro`, `zed2`, `zedpro2`,
  `.model RC2014`): `src/emu/machines/rc2014/wasm/` - read its `README.md` first. Decisions D1-D14, the rules, the traps and
  the open questions are `dev/ai/rc2014.md`; every hardware number is cited in `dev/research/rc2014/README.md`. Do not add a
  hardware fact without a citation. **Ask the project author before writing to the kits' designer or community.**
- A model is a kit, a set of modules named by its profile (`rc2014Profiles.ts`). The chips are shared and know no machine:
  `common/wasm/mc6850.c`, `z80-sio.c`, `uart16550.c`, `cf-ide.c`, `ds1302.c`, `sst39sf040.c`. The terminal layer (`TerminalBoardWasmMachine.ts`) is the Z80-MBC2's too:
  a change there runs both suites.
- **Only the Small Computer Monitor 1.0 ships** (D2; write its name in full, the Southern Cross has another "SCM"). BASIC, CP/M, the
  card images and RomWBW are the user's files, never committed or fetched in CI; `npm run rc2014-roms:fetch` gets them into
  `.local/rc2014/` for the local tests, which skip without them.
- The Compact Flash card is an image file; its CP/M drives and RomWBW's slices are `src/common/diskfs/cpmCard.ts`, edited only while the machine
  is stopped.
- Test with the harness in `test/harness/rc2014/`; hardware tests go in `test/rc2014-hw/`.
  `dev/scripts/rc2014-ide-check.cjs` checks the running IDE.
- Run goes through the monitor's prompt for code at $8000, takes the ROM's place for code at $0000, or runs `KLIVE.COM` under
  CP/M from a drive Klive keeps in memory; the rules are
  `src/common/rc2014/codePlacement.ts`, shared by Run, Inject, the exports and the `.hex` import.

## Commodore 64

- One C/WASM core runs the C64 and drive 8 (machine `c64`, nine models): `src/emu/machines/commodore/c64/wasm/` -
  read its `README.md` (the VIC-II's cycle stepper and fast paths, the CIAs, the SID and its analog stages, the
  glue, cartridges, the Datasette, the 1541) before changing it. Start with `dev/ai/commodore.md`: where things
  are, the rules and the models; the plans are `dev/plans/commodore/` (`COMMODORE_PLAN.md`, `C64.md` with Phase 8
  in §11, `IDE_INTEGRATION.md`).
- Provenance (plan D1): Klive's own code. VICE, reSID and the other GPL emulators are read for facts only;
  x64sc and sidplayfp are run as oracles, recording observed results. The ROMs are committed under the author's
  decision (`src/public/roms/commodore/cbm-roms-readme.txt`, `cbmRomSets.json`).
- A model is a profile (`c64Profiles.ts`): chip, timing, CIAs, SID, KERNAL and the parts it has. Nothing reads
  "which C64" from a literal.
- Test with the harness in `test/harness/c64/` (`createC64Machine(config, modelId)`, `bootMachineToBasic`);
  hardware tests go in `test/c64-hw/`. The VICE testprogs (`npm run cbm-tests:fetch -- vice`, never committed)
  are pinned by pass lists that only grow and known-failure lists (`wasm/*-testprogs-{pass,known}.txt`).

## VIC-20

- One C/WASM core runs the VIC-20 and the VIC-1001 with drive 8 (machine `vic20`, models `vic20-pal`, `vic20-ntsc`, `vic1001`,
  `.model VIC20`): `src/emu/machines/commodore/vic20/wasm/` - read its `README.md` first, then `dev/ai/commodore.md` (what it
  shares with the C64). The decisions and as-built notes are `dev/plans/commodore/VIC20.md`.
- Shared Commodore code (`CbmMachineBase.ts`, `common/wasm/`, the menus, `CbmKeyboard.tsx`) asks the machine and never names one:
  a change there runs both machines' suites. Settings and media ids that say `c64` stay as they are.
- Provenance (D1) as the C64's. The VIC is judged by dumps of real chips, then by xvic's pictures and recordings, run as an
  oracle (`test/vic20-hw/xvic-references/README.md`).
- The RAM expansion is a machine setting (`MC_VIC20_RAM`), and BASIC's start and the screen follow it: the placement rules are
  one module, `src/common/commodore/vic20CodePlacement.ts`, shared by Run, the exports, ca65 and opening a `.prg`.
- Test with the harness in `test/harness/vic20/`; hardware tests go in `test/vic20-hw/`. `dev/scripts/vic20-ide-check.cjs` checks
  the running IDE. The core has a size limit (`npm run check:vic20-wasm-size`).

## ROM Annotations (reverse engineering the ROMs)

- The shipped ROM sidecars (`src/public/roms/*.rom.dis`) are written from scratch: **read
  `dev/ai/rom-annotations/README.md` first** — the D4 provenance rule (nothing from a remembered or
  published commented disassembly, names included), the levels and the tools. Then the per-ROM
  guide: `sp48-authoring-guide.md` (the 48K ROM, done to level 2, and the method to reuse) or
  `zx81-authoring-guide.md`. Every session appends to `dev/ai/rom-annotations/PROVENANCE.md`.
- Work happens in the working copy (`~/Klive/RomAnnotations/<rom>.dis`), written back only if the
  file is unchanged since read (the IDE may be editing it); shipping copies it over the shipped
  file, and some tests pin the shipped file's content.

## WASM Cores And The Debugger

- **Read `src/emu/z80/wasm/README.md` before adding a hook, a debugger feature or a core.** Every core
  shares the Z80, its export forwarders (`z80-cpu-exports.c`) and the debugger's in-core loop
  (`z80-debug-loop.c`); the hosts share one debug loop (`src/emu/machines/wasmDebugLoop.ts`). Its
  decisions, traps and measured budgets are `dev/ai/wasm-core-debug.md`.
- The rule: the core decides *whether* to stop, TypeScript decides *what a stop means*. A new stop goes
  in as a core candidate, with `test/wasm/debug-loop-equivalence.test.ts` proving the in-core run stops
  exactly where the instruction-by-instruction one does.
- Anything a debug run writes in a core and a fast frame does not must be volatile, or replays stop
  matching the runs they replay.

## Current Useful Commands

- Type-check: `npm run build:check` - runs `dev/scripts/check-types.cjs`, which type-checks both
  referenced projects and compares the result against `build/type-errors-baseline.json`. It fails
  on errors that are **new**, not on the backlog that accumulated while the command was a no-op
  (plain `tsc` on a solution-style root config resolves no inputs and exits 0). Clearing an entry
  from the baseline is a normal part of touching a file; run `npm run build:check -- --update` to
  record it. Raising a count needs a reason in the PR.
- Renderer hook lint baseline: `npm run lint:renderer`
- Tests: `npm test` runs the **unit tier** (projects `node` and `jsdom`, ~40 s) always, and each
  **fast end-to-end tier** - `e2e-cores` (tests that run the WASM machine cores) and `e2e-kbasic`
  (Klive BASIC programs compiled and run on them) - only when its inputs changed since it last
  passed on this machine (`dev/scripts/run-tests.cjs`; `npm test -- --dry-run` says which and why).
  `npm run test:e2e` forces the fast e2e tiers; `npm run test:fast` runs unit + fast e2e (what CI
  and `release:prepare` run; ≤ 3 min locally, ≤ 10 min on GitHub).
  - **The slow tier, `e2e-slow`, runs only on request**: `npm run test:slow` (or `npm run test:all`,
    unit + fast + slow) **when a plan is about to complete and before `npm run release:prepare`** - not
    after every step. GitHub runs it only from the manual "Slow tests" workflow; push, PRs and the
    release never do. `release:prepare` warns when it has not passed on the current sources
    (`npm run test:slow-status`).
  - **The slow tier is a smoke set with an 8-minute budget**:
    `npm run test:timings -- --slow` fails over it. A slow file that does not fit is made cheaper or
    moves to `E2E_ARCHIVED_TESTS` (project `e2e-archive`), which only `npm run test:archive` (and the
    workflow's `archive` choice) runs; the full VICE testprogs and Harte's full set are there. To put a
    file back, move its line to `E2E_SLOW_TESTS` and re-run the budget check.
  - The tiers are listed in `build/e2e-tests.ts`. **A new test that runs a core goes there**: in the
    unit tier, instantiating a core fails with a message saying so (`test/vitest.setup.ts`).
  - **Keep the fast set fast**: a fast-tier file over 20 s in a full run (`npm run test:timings`)
    moves to `E2E_SLOW_TESTS` in `build/e2e-tests.ts`, or gets cheaper. Exhaustive sweeps (every
    machine, every ROM, whole corpora) belong in the slow tier; one representative case stays fast.
  - Focused runs: `npm test -- <paths>` runs those files whatever their fast tier;
    a slow file needs `--project e2e-slow`, an archived one `--project e2e-archive`. `npm test -- --project jsdom <test files>` still
    selects one project.
- Docs build: `npm run doc:build`
- Docs verification: `npm run doc:check`
- Docs preview at the production path: `npm run doc:serve`

## Icons

- To add an icon, drop an `.svg` file into `src/renderer/assets/icons/`. The file
  name is the icon ID (`sun.svg` -> `<Icon iconName="sun" />`). Do **not** hand-add
  entries to `src/renderer/theming/icon-defs.ts`; that array is the legacy stock.
- File icons override stock icons of the same name.
- Lucide icons can be saved verbatim: they paint with `currentColor`, which the
  `Icon` component wires to the theme colour.
- The folder's `README.md` documents the naming rules, the sanitizing, and the
  theming contract. `src/renderer/theming/svg-icon-parser.ts` is the parser and
  `icon-registry.ts` owns the override precedence.

## Theming, Tokens, And Shared UI Primitives

- Colour, spacing, type and motion come from the four token layers in
  `src/renderer/theming/tokens/` (L1 primitives -> L2 semantics -> L3 dimensions -> L4 legacy
  aliases). **Do not put a colour literal in a stylesheet or a component**; alias it at L4 or add it
  to L1/L2. The light theme is *derived*, not hand-copied.
- Data-dense panels build on `@renderer/controls/data` (`DataPanel`, `DataRow`, `DataLabel`,
  `PanelHeader`, `EmptyState`, `HexValue`, ...). `controls/layout`'s `Label`/`Value`/`Secondary`
  delegate to those and add only tooltip behaviour.
- Three rules have tests that will fail you: no `em` font sizes (M1), no px column widths - use `ch`
  (M2), and no component-private row-height constants - use `theming/tokens/rowSizes.ts` (M3).
  M1/M2 live in `test/theming/type-scale-contract.test.ts`, M3 in `row-size-contract.test.ts`.
  **The M1/M2 baseline (`build/style-mandate-baseline.json`) is empty** - the 57 violations that
  predated the test are all cleared - so both are plain rules again and a new one fails immediately.
  The baseline mechanism stays for the next backlog: it fails on anything new *and* on any count
  that has dropped without being locked in (`npm run style:baseline`), only ever to lower a count.
  **`calc(var(--some-token) * n)` is the sanctioned form** for a size that must stay proportional to
  a named base; `em` is not, because it takes its base from whatever ancestor happens to set one.
  M2's rule is narrow by design - a numeric literal passed as a column width - because the general
  case is a *type* problem, not a lint one. The test's header explains what was tried and rejected.
  **Note `controls/layout`'s `width` prop is px for a number and a CSS length for a string**, so a
  column wants `width="7ch"`, never `width={7}`.
- The Monaco syntax palette is settled: a **fixed multi-hue table** in which only *keyword* follows
  the accent. It replaced an earlier accent-derived scheme (`dev/ai/ui-design-system.md`, M5),
  which put nine of eleven classes in one blue and comments in neutral grey. Before changing
  `theming/tokens/syntax.ts`, read its own header comment (which records the per-class hue
  choices and why `keyword`/`error` are absent from the table) and the Monaco entry in
  `dev/ai/ui-theming-intent-and-lessons.md`. Three tests guard it: a comment saturation floor, hue
  spread, and every class held clear of the keyword for all six accents.
- **Any style, theming or visual change must update `dev/ai/ui-theming-intent-and-lessons.md` in the
  same change** — a standing instruction from the project author. Record the durable rule the change
  taught, not what happened: fold it into the existing sections, replace anything it supersedes, and
  keep no history. That file is how style decisions reach sessions that never saw the work.
- **Read `dev/ai/ui-theming-intent-and-lessons.md` before this kind of work.** It records the settled
  product decisions, how to run and visually inspect the app (CDP, the app menu, the
  `dev/scripts/cdp/` scripts), and the failure modes this work already hit.
- Every accent has a **primary and a secondary hue** (`--accent-*` / `--accent-secondary-*`) — the
  secondary exists for two things in one view that must both read as accent-tied yet stay clearly
  apart (see the memory dump's hovered byte and disassembly's opcode column). The memory dump, the
  disassembly view **and the converted register/state panels** (Z80 CPU, 6502 CPU, ULA & I/O, Next Registers, Next Memory Mapping, Call Stack, Watch, Breakpoints, Copper, Sprite Inspector, Tilemap Inspector, Layers — one shared
  `--color-state-value`) are the deliberate exceptions to the otherwise-neutral data hierarchy;
  unconverted panels stay neutral. Full detail in `dev/ai/ui-theming-intent-and-lessons.md` and
  `dev/ai/ui-design-system.md`.
- **A `DataRow` can contain another `DataRow`.** `Bit16Value`/`Bit8Value`/`SimpleValue`/`FlagValue`
  each render their own row for their label/value pair, so a register row is a row inside a row.
  Any horizontal padding put on the row primitive therefore lands *twice* on register rows and once
  on rows built from bare divs. See the alignment traps in `dev/ai/ui-theming-intent-and-lessons.md`.
- **Verify panel geometry in the running app, not in a standalone HTML replica.** A replica that
  omits one wrapper "proves" an alignment that is wrong on screen; this cost two failed rounds. Use
  the CDP recipe in `dev/ai/ui-theming-intent-and-lessons.md`.
- Type-check with `npx tsc --noEmit -p build/tsconfig.web.json`; tests need an explicit project
  (`--project=jsdom` or `--project='!perf'`) and the `build/vitest.config.ts` config.

## Notes For React Refactors

- Dialogs with async orchestration use a Model/Controller/View split so their behavior can be
  tested without rendering. Read `dev/ai/ui-mvc-guide.md` before adding or migrating one; the full
  pattern is in `dev/patterns/dialog-mvc-pattern.md` and the reference implementation is
  `src/renderer/appIde/dialogs/toolSetup/`.
- Fix conditional hook calls before tuning dependency arrays.
- Prefer extracting hooks/components over broad rewrites.
- When moving files, update consumers to the new direct path and delete the old file if it only re-exported the moved symbol.

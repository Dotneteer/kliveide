# LZ80N Compiler Integration Plan

Status: **stages A and B (phases 1-6) are implemented.** LZ80N 2.2.0 writes the debug information §4 asked for; how stage B
was built is §10. §1, §2 and §4 are the assessment of 2026-12-29, against LZ80N 2.1.0 (commit `f73b67d`).

Goal: let a Klive project use [LZ80N](https://github.com/zstarczali/LZ80N) (Zsolt Tarczali, MIT) as a
compiler for the ZX Spectrum Next, the way it can use sjasmplus today: set up the executable in a
dialog, build the `.lz80n` build root, run it, see its errors in the editor, and debug it in its own
source.

LZ80N is a statically typed, Lua-like language. Its command-line compiler, `lz80nc`, is written in Rust,
has its own Z80N assembler and writes a `.nex` file.

---

## 1. Verdict

**LZ80N is ready for edit, build, run and export. It is not ready for source-level debugging**, which
sjasmplus projects have. The missing piece is in LZ80N, not in Klive: it writes no table that connects
machine code addresses to source files and lines.

So the work splits in two:

- **Stage A (phases 1-4)** needs no change in LZ80N.
- **Stage B (phases 5-6)** starts with a change in LZ80N (§4), agreed with its author.
  Exact positions for errors in `asm` blocks need the first, smallest step of that change.

### What was checked

`lz80nc` was built from source on macOS arm64. The published release archives were **not** downloaded or
run; their names and contents come from the release page, `release.yml` and `dist/README.txt`.

| Check | Result |
|---|---|
| Upstream tests | 201 passed, 8 ignored, 0 failed |
| The 28 example programs | all compile, each in 0.03 s or less |
| Eight programs on Klive's Next core (harness, direct NEX load, 150 frames) | all ran without failing. Pictures of `hello`, `shooter`, `layer2` and `modules` built with `--bank-all` were checked by eye and are right |
| Paths with spaces and accented letters | work |
| Errors in the main file, an included file, a missing include, a missing asset | `FILE:LINE:COL: error: message` on stderr, exit code 1 |

Not checked: NextZXOS `.nexload` in the running IDE, programs that need 2 MB, sound, input, Windows and Linux.

## 2. Suitability in detail

| Need | sjasmplus | LZ80N 2.1.0 | Enough? |
|---|---|---|---|
| Licence | BSD | MIT | ✅ Running it is fine, and bundling it would be allowed |
| Binaries | GitHub releases | GitHub releases for Windows, macOS and Linux, x64 and arm64, with `SHA256SUMS.txt` | ✅ |
| Version query | yes | `lz80nc --version` prints `lz80nc 2.1.0` | ✅ |
| Command line | options, exit codes | `-o`, `-S`, `-O0`, `--sym`, `--bank-all`; exit codes 0, 1, 2 | ✅ |
| Output location | Klive's choice | `-o` moves the `.nex`; the `.asm` and `.sym` go beside it | ✅ |
| Program output | binary, listing | `.nex` only | ✅ Klive already runs a compiler's own `.nex` (`prebuiltNex`: Boriel BASIC, z88dk) |
| Compile errors | file, line | file, line, column | ✅ |
| Several errors at once | yes | yes for semantic errors; only the first syntax error | ◐ |
| Errors in inline `asm` | source line | **a line of the generated `.asm`**, not of the source | ❌ gap 2 |
| Warnings | yes | none are issued | ◐ |
| Address to source map | SLD file | **none** | ❌ gap 1 |
| Symbols | with page and kind | `--sym`: names and 16-bit addresses, no page, type or source line | ❌ gap 3 |
| Speed | fast | fast enough for a check on every edit | ✅ |
| Machines | many | ZX Spectrum Next only (the NEX header asks for core 3.0.0) | ✅ by design |
| Maturity | long established | first releases in November 2026; twelve from 1.1.0 to 2.1.0 in under six weeks; practically one author | ◐ risk, §7 |

### The gaps

**Gap 1: no source map (blocks breakpoints and stepping).** The generated `.asm` has comments such as
`; line 26: call border`. They look usable but are not:

- They give no file. In `modules.lz80n`, `line 8` means one thing in the main file and another in an include.
- The built-in library modules (Layer 2, sprites, sound, ...) are LZ80N source too, and their lines are
  numbered the same way, so library code cannot be told from the user's code.
- `return` and `break` have no comment. In `hello.lz80n` the whole of `function square` has none.
- The `.asm` holds no addresses. Klive would have to assemble it again to get them.

Parsing these comments would bind breakpoints to wrong lines, so this plan does not do it (decision D3).

**Gap 2: assembler errors.** An unknown instruction in an `asm` block is reported as
`out/prog.asm:41: error: unknown instruction ...`. `-S` does not find these at all, because it stops before
the assembler runs.

**Gap 3: symbols.** `f_square`, `g_colour`, `l_main_i_1` and `p_square_x` can be decoded by convention, but
the convention is not documented. A function in banked code always has an address in `$4000-$5FFF`, and the
file does not say in which 8K page.

### What makes stage B realistic

- The compiler's `Pos` already holds file, line and column, and every statement has one. The assembler
  already knows the address and the 8K page of every line it assembles. They only have to be joined.
- Globals, parameters and locals live at fixed addresses, so the Variables panel needs no frame offsets.
- Functions build no stack frame, which looks like Klive's existing `fastcall` frame convention.

## 3. Decisions

| # | Question | Recommendation |
|---|---|---|
| D1 | Names | Language `lz80n`, compiler id `Lz80nCompiler`, extension `.lz80n`, settings `lz80n.root`, `lz80n.executablePath`, `lz80n.version`, `lz80n.optimize`. (`lz80n.keepTempFiles` was dropped: the outputs always stay in `_klive/lz80n/`.) |
| D2 | How the user gets it | Like sjasmplus: pick a local copy or download a release in the dialog. Verify the download against `SHA256SUMS.txt`. Do not bundle it: it changes too often |
| D3 | Debugging before LZ80N has a source map | (Superseded by stage B: the editor offers breakpoints, and a compiler before 2.2.0 gets a warning on Debug.) None at source level. The editor offers no breakpoints in `.lz80n` files, and the docs say so. The disassembly, memory and Next panels work as for any `.nex` |
| D4 | Setup dialog | Klive has two near-copies already (sjasmplus and z88dk), and `PASMO_INTEGRATION_PLAN.md` D4 proposes making the dialog generic. **Do that here**, behind a tool descriptor, with sjasmplus moved first and its tests unchanged. The alternative, a third copy, is quicker now and costs more with each change |
| D5 | Minimum version | 2.1.0 for stage A, the first version with the source map for stage B. Klive accepts newer versions and shows which one it was tested with |
| D6 | Other machines | Refuse before running the compiler, with a message that LZ80N builds for the ZX Spectrum Next only |
| D7 | Inject | Not offered. The program sets up its own interrupts, screen and memory pages, so it starts from its `.nex` |
| D8 | Provenance | Run LZ80N as an external tool. The highlighting is ported from its VS Code grammar; keep the MIT notice in `THIRD_PARTY_NOTICES.md` |
| D9 | CI | `lz80nc` does not run in CI. Its output for small programs of our own is committed as fixtures, as for Boriel BASIC. Tests that need the real tool skip without it |

## 4. What to ask of LZ80N

The request is a document of its own, written for LZ80N's author:
[`LZ80N_DEBUG_INFO_PROPOSAL.md`](LZ80N_DEBUG_INFO_PROPOSAL.md). LZ80N 2.2.0 has all four steps. It asked for:

| Step | What | Gives Klive |
|---|---|---|
| 1 | Assembler errors at the source file, line and column | Navigation to every error (phase 1) |
| 2 | `--debug`: files, statements with 8K page, functions | Breakpoints and stepping (phase 5) |
| 3 | Variables with scope, type, array sizes and address; struct layouts | Variables and watch expressions (phase 6) |
| 4 | Return address of every call | Call stack and step out (phase 6) |

**Tried in a prototype** (a patch on `f73b67d`, kept in the git-ignored `.local/lz80n/`): marker comments travel
through the optimizer to the assembler.

- The `.nex` is identical with and without the option in 124 builds, and LZ80N's 201 tests still pass.
- Eight examples in three builds each (`-O0`, optimized, `--bank-all`) were stepped on Klive's Next core. At all
  65,823 statement starts reached outside `asm` blocks, the function was the expected one and SP was the same at every
  statement of an activation. That is guarantee G4.
- Variables of every type tried were read correctly from the running program.

Use `-O0` for debug builds. The optimizer drops some statements and moves some instructions.

## 5. Stage A: build and run (no LZ80N change)

### Phase 1: the compiler in the main process

- `src/main/lz80n-integration/`: `lz80n-config.ts`, `lz80n-resolver.ts`, `lz80n-diagnostics.ts`,
  `Lz80nCompiler.ts`. Follow `Z88dkCompiler.ts` (an injectable runner, a timeout, errors returned and never
  thrown), not `SjasmPCompiler.ts`: the output is a ready `.nex`.
- Build into `_klive/lz80n/` with `-o`. Always pass the source as an absolute path, because errors repeat the
  path as it was given; normalize the paths of included files.
- Parse `FILE:LINE:COL: error: message`. The path may contain a Windows drive letter. LZ80N's columns start
  at 1 and Klive's at 0.
- **Every error must be navigable.** An error with a file name, `line` and `startColumn` gets a link in the Build
  output (`compile-code.ts`) and a marker in the editor (`MonacoEditor.tsx`) with no further work. LZ80N gives no
  end column, so the marker covers the line's text.
- **Errors in `asm` blocks** arrive with a source position once LZ80N has step 1 of the proposal. Until then they
  point into the generated `.asm`. Link to that file and line, say in the message that it is generated code, and do
  not guess a source line.
- Return `modelType: Next`, `nexConfig.filename`, `prebuiltNex` and `sourceType: "lz80n"`. Pass on the
  compiler's note when a program needs 2 MB.
- `checkFile` for the background check: a full build into a separate folder, since `-S` misses errors.
- Register it in `compiler-registry.ts`.
- Tests: the resolver, the diagnostics and the compiler with a fake runner, on fixtures in
  `test/lz80n-int/fixtures/`.

**Done when** Build, Run and Export work for a hand-configured path, and a click on an error opens its line, in the
main file and in an included file.

### Phase 2: the editor

- `src/renderer/appIde/project/lz80nLanguageProvider.ts`: `--` and `--[[ ]]` comments, keywords, types,
  built-in functions, `$`, `0x` and `0b` numbers, strings, character constants, and Z80 colours inside
  `asm ... end`. `supportsBreakpoints: false` for now.
- **The highlighting rules exist**: LZ80N's VS Code extension (MIT) has a TextMate grammar,
  `editors/vscode/syntaxes/lz80n.tmLanguage.json`. Tokenizing its 28 examples and a benchmark (2,475 lines) left no
  keyword uncoloured, and it knows every public library function of 2.1.0. It also covers Z80N instructions and
  directives in `asm` blocks. Klive's editor uses Monarch rules, so the grammar must be **ported**, not loaded.
  Correct one detail in the port: it colours `<<` and `>>` as comparisons.
- The same extension has the comment, bracket and indentation settings (`language-configuration.json`), signatures
  and descriptions of the built-in functions for later hovers and completion (`builtins.js`), and snippets.
- The docs site can use the grammar as it is, because Shiki reads TextMate grammars.
- `src/renderer/registry.ts`: the provider, the `.lz80n` file type (can be a build root) and an icon,
  `src/renderer/assets/icons/file-lz80n.svg`.
- All colours come from the existing syntax tokens.

### Phase 3: setup

- Done as `dialogs/toolSetup/`, `src/common/tools/externalTools.ts` and `src/main/tool-install/external-tool-service.ts`.
- Make the sjasmplus dialog generic (D4): first move sjasmplus with its tests green, then add LZ80N as a
  descriptor. Move z88dk later, in its own change.
- Service: probe a folder or file, search the PATH, list and download releases, read the version, and test the
  executable by compiling a small program and checking the `.nex` header.
- The release list also contains `lz80n-<version>-zxnext-sdcard.zip`, PDFs and text files. None of them may be
  offered as a compiler.
- Entry points: Settings › Integrations, `dialog-ids.ts`, `ui-action-ids.ts`, `ui-actions.ts`, an
  `lz80n-setup` command, and a build without a configured compiler.
- User texts go through `t()` in English with translator context.

### Phase 4: command line, template, docs

- `klive build` and `klive run`: `--lz80n <path>`, the `LZ80N` environment variable, the settings, then the
  PATH; `.lz80n` in `src/cli/project.ts`.
- Template `src/public/project-templates/zxnext/lz80n/` with a program of our own.
- Docs page `guides/languages/lz80n.mdx` with generated screenshots. It says that source-level debugging is not
  available yet.
- A checking script for the running IDE: build, run through NextZXOS, an error in an included file, a 2 MB
  program.
- Add LZ80N to the external toolchains row of `LANDING_PAGE_COMPETITIVE_ANALYSIS.md`.

**Stage A can ship on its own.**

## 6. Stage B: source-level debugging (needs §4)

### Phase 5: breakpoints and stepping

- Agree on the debug file with LZ80N's author, by discussion or by a pull request to LZ80N.
- `lz80n-debug-adapter.ts` turns it into `sourceFileList`, `sourceMap`, `listFileItems`, `symbols` and
  `SourceLevelDebugInfo`, with the 8K page as the partition. Use the existing validator; its problems become a
  build warning.
- Turn on `supportsBreakpoints`, add `lineCanHaveBreakpoint`, and use `-O0` in debug builds.
- The debugger relies on the same SP at every statement entry (guarantee G4 in
  `dev/patterns/source-debugging-model.md`). The prototype run confirmed it for eight examples (§4). Keep a test for
  it, and add cases those programs may not cover: `break` inside nested loops and struct results.
- The existing NEX sidecar then lets `nex-run -d` debug an exported program.

### Phase 6: variables, call stack, watches

- Variables at fixed addresses, structs, classes, arrays and `far` arrays. New decoders are needed for `fixed`
  (8.8) and for LZ80N's strings; `fixed16` fits `fix16.16`.
- A recursive function saves its variables on the stack while the inner call runs. Only the innermost
  activation can be shown from the fixed addresses, so the panel must not show those values for outer ones.
- **Watch expressions** need the variables and struct layouts of the debug file, and a language plugin,
  `debugger/languages/lz80n.ts`. The plugin parses LZ80N expressions (`balls[i].x`, `self.pos.y`, `..`, `~=`) and
  formats values. Struct and string parameters hold an address (`byRef`), which the evaluator must follow.
- **Banked calls**: `rt_bcall` pushes the old code page and its own return address, so the caller's return address is
  4 bytes further up. Klive's far-call support expects a shadow stack, so the call stack needs an addition here.
- Update the docs page and take out the limitation.

## 7. Risks

| Risk | What to do |
|---|---|
| LZ80N changes fast. New library functions take names that programs may already use (2.1.0 added `layer2_clip`) | Set a minimum version, show the tested one, and refresh the editor's word list from a script |
| Practically one author | Stage A depends only on documented options. Offer the debug file as a pull request |
| The debug file is not accepted or takes long | Stage A stands alone. A maintained fork is not planned |
| macOS blocks a copy the user downloaded in a browser, as LZ80N's readme warns | The probe has a timeout and says what is wrong, as for Boriel BASIC |

## 8. Changesets

Stage A gets one `feature` changeset with the commit that completes phase 4, stage B one with phase 6. Commits
that complete single phases get none.

## 9. Open questions for the project author

1. Ship stage A on its own, or only together with debugging? *Recommended: on its own.*
2. Make the setup dialog generic now (D4)? *Recommended: yes.*
3. Who contacts LZ80N's author, and does Klive offer a pull request for the debug file? *Recommended: the
   project author writes first and sends
   `LZ80N_DEBUG_INFO_PROPOSAL.md`.*

## 10. Stage B as built

- **Builds.** `lz80nc --version` is asked once per executable. From 2.2.0 every build passes `--debug`, which does not change
  the `.nex`; the `debug` profile adds `-O0`; the background check is `--check`. The debug file is trusted only when its
  size and FNV-1a hash match the `.nex`. A file that cannot be used is a warning, never a failed build.
- **What the debug file does not say is read from the program's code**, by the exact instructions LZ80N writes, in
  `lz80n-debug-adapter.ts`: the variables a recursive call saves (from the code that restores them), the banked call
  (`rt_bcall`), the interrupt routine's calls of the handlers, and the main program's SP. When a pattern is not
  found, that feature is left out and the build output says so. **An LZ80N update can break these patterns**: renew the
  fixtures (`test/lz80n-int/fixtures/README.md`) and run the tests.
- **Values of outer activations are shown**, better than phase 6 expected: they are on the stack beside the call's return
  address (`savedVariables`). Right after a return they are still there, until the caller's code restores them.
- **A banked function has two return layouts**: through `rt_bcall`, or straight, when the caller is in the same page. So the
  return slot's offset belongs to the call site.
- **Parts of a large main program** are hidden functions in pages; the debugger shows them as the main program. The call
  left behind and the part's first statement are one statement.
- **Library modules** have no source file, so their code counts as runtime code.
- Known limits: the file has no end of a block (a name declared twice means the last declaration before the line).
- **Worth proposing to LZ80N**: the end line of a variable's scope, the calls of main parts and interrupt handlers, and what
  each call saves on the stack. They would replace the reading of code patterns.

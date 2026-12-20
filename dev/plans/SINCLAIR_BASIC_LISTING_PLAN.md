# Sinclair BASIC Listings Plan (issue #1769)

Status: **done** (2026-12-19). Phase 0 (the spike) results are in §4.1, and the as-built notes of
Phase 1 (the listing language) in §5.1, Phase 2 (compiler, ROM check, Run) in §6.1 and Phase 3 (the IDE,
export, templates, CLI, docs) in §7.1. The durable record is `dev/ai/sinclair-basic.md`; what is left
is §8.

Issue: [Dotneteer/kliveide#1769](https://github.com/Dotneteer/kliveide/issues/1769), "Implement ZX
BASIC", by spectrumcomputing. It asks for Sinclair BASIC (the interpreter in the Spectrum's ROM) as
a project language: a text listing, as zmakebas and InkSpector read it, that Klive checks for errors
and then puts into the emulated Spectrum.

Goal: a project file holding a Sinclair BASIC listing as text can be built, Run, Injected and
Exported like a build root (not debugged, D7). Build tokenises it the way the ROM stores a program and reports
mistakes as editor markers before the emulator sees it. Run puts the program where `LOAD ""` would
and types `RUN`. Export writes a `.tap`/`.tzx` program block (with its name and autostart line) or a
bootable disk.

The other direction too: the **BASIC Listing panel** of the Spectrum machines exports the program in
the emulated machine's memory as a Sinclair BASIC listing file. With a project open, the file goes
into the project and opens in the editor; with no project open, the user picks where to save it.
A listing exported this way builds back to the same program bytes (D8).

This is **not** Boriel BASIC (a compiler, already integrated) and not Klive BASIC (switched off).
The program stays interpreted by the machine's own ROM.

§1 lists what Klive already has. §2 sets the scope. §3 holds the decisions, with the ones the project
author accepted marked as such. §4 to §8 are the phases, §9 the tests, §10 the risks.

---

## 1. What already exists (the pieces to build on)

| Piece | Where | State |
|---|---|---|
| Text to tokens | `src/common/basic/spectrumBasicTokenizer.ts` (`tokenizeBasicProgram`, `tokenizeStatementText`, `basicNumberBytes`, `BasicTokenizeError`) | Written for the disk plan's B4 (bootable-disk loaders, `.bas` import onto disks). Keywords from `ZxSpectrumChars`, longest first, whole words; `GOTO`/`GOSUB`/`DEFFN` aliases; `plus128` adds `SPECTRUM`/`PLAY`; hidden 5-byte numbers. **Gaps:** any character above 7Fh throws (no £, ©, block graphics, UDGs), no escapes, no colour control codes, no labels or auto-numbering, no line continuation, errors carry a line index but no column, lines are not sorted or checked for duplicates. Tests: `test/basic/spectrum-basic-tokenizer.test.ts` |
| Tokens to text | `src/renderer/appIde/DocumentPanels/basicListing.ts` (`decodeBasicProgram`, `basicListingText`) | The live BASIC panel, tape/disk viewers, file manager. Gives a round-trip check for the tokeniser |
| BASIC Listing panel | `src/renderer/appIde/DocumentPanels/BasicPanel.tsx` (header: refresh, copy to clipboard, auto refresh, show codes); decodes PROG..VARS through `decodeBasicProgram` for the Spectrums and through its siblings for the ZX80/81, HT-1080Z, TVC, Enterprise and C64 | Copy gives display text (`getBufferText()`), not a listing that tokenises back |
| Saving files | `mainApi.showSaveFileDialog({ title, defaultPath, filters, settingsId })` (remembers the folder per `settingsId`), `mainApi.saveTextFile(path, text)`; the project folder is `state.project.folderPath` | No panel saves a new file into the project yet; Phase 3 adds the pattern |
| Character set | `src/common/machines/char-codes.ts` (`ZxSpectrumChars`) | 60h = £, 7Fh = ©, 80h-8Fh block graphics, 90h-A4h UDG A-U, A5h-FFh tokens |
| Program into memory | `test/spectrum-hw/if1/if1TestSupport.ts` `installProgram()` / `runBasic()` | **Test-only.** Writes the program at PROG, the VARS end mark, an empty E_LINE, and VARS/E_LINE/K_CUR/WORKSP/STKBOT/STKEND, then types R, ENTER. Proven on the 48K and on 48 BASIC under the 128K |
| Run path for programs | ZX81: `src/common/zx8081/programImage.ts` + `Zx8081WasmHost.injectCodeToRun` and its flow (Inject, KeepPc, Start, QueueKey R + NEWLINE) | The model to copy for the Spectrum (`dev/ai/zx8081.md`, D3) |
| Run via tape | `KliveCompilerCommands.ts` `injectCode()`, the `programFile` route (~line 1083): `setTapeFile` + `startTapeLoad` | Works today for any compiler output with `programFile`; refuses Inject |
| Injection flows | `ZxSpectrum48WasmHost.ts:117`, `ZxSpectrum128WasmHost.ts:188` (`sp48` = menu, 48 BASIC; `sp128` = 128 BASIC), `ZxSpectrumP3eWasmHost.ts:181`; steps in `src/emu/abstractions/CodeInjectionFlow.ts` | `ZxSpectrumBase.injectCodeToRun` writes machine code only and never touches the BASIC area |
| Tape writers | `src/common/diskfs/tapefs.ts` `tapeFileBlocks(name, "basic", data, autostart, varsOffset)`; `src/renderer/appIde/commands/spectrumTapeBlocks.ts`; framing in `ExportCodeCommand.saveDataBlocks()` | A program header with autostart is already written for loaders |
| Disk export | `src/common/diskfs/diskExport.ts` `buildExportDisk`, `importFiles.ts` `hostFileToDiskFiles` (`.bas` becomes a tokenised file with autorun) | `+3 DISK`, TR-DOS, Microdrive |
| Language plumbing | `IKliveCompiler` + `compiler-registry.ts`; `fileTypeRegistry` and `customLanguagesRegistry` in `src/renderer/registry.ts`; Monaco providers in `src/renderer/appIde/project/*LanguageProvider.ts`; background check in `MonacoEditor.tsx` (`startBackgroundCompile`, `isBuiltInCompiler`) | Pattern: `asm6502LanguageProvider.ts`, `ca65LanguageProvider.ts` |
| Harnesses | `test/harness/sp48/`, `test/harness/sp128/` (`bootToBasic`, `typeKeys`, `screenLine`, `peek`/`poke`, `loadTap`) | Can run a program and read the screen |

**The `.bas` conflict.** Text `.bas` files are Boriel source today: `registry.ts` maps `.bas` to
subType `zxbas` (after the content-sniffed HT-1080Z entry), and so do `src/cli/project.ts`
`languageOf()`, `MakeProjectModel.ts` (`BASIC_EXTENSIONS`), `IdeStatusBar.tsx`,
`zxBasLanguageProvider.ts` and `cli/run/inputs.ts` (a lone `.bas` on the CLI is an HT-1080Z program).
Sinclair listings and Boriel source are both plain text, so content sniffing cannot tell them apart
the way it tells a tokenised HT-1080Z program from text (§3, D1).

## 2. Scope

In scope:

- ZX Spectrum 48K, 128K/+2 (128 BASIC and 48 BASIC) and +2A/+3 (`sp3e`), with the 128K keywords
  `SPECTRUM` and `PLAY` where the machine has them.
- A zmakebas-compatible listing format (§3, D3), so existing listings and zmakebas users' files work.
- Errors and warnings before the emulator runs anything (the issue's request), shown in the Build
  output and as editor markers while typing.
- Run, Inject, Export to `.tap`/`.tzx`, bootable `.dsk`/`.trd`/`.mdr`.
- Export from the BASIC Listing panel to a listing file, into the open project or to a file of the
  user's choice (D8), on the machines this plan covers: 48K, 128K/+2, +2A/+3.
- A project template per Spectrum machine, the CLI, docs, i18n.

Out of scope for this plan (listed in §8 as follow-ups):

- ZX81/ZX80 BASIC listings (zmakebas `-p`; a different character set and tokens).
- NextBASIC (different tokens and editor), Timex/Scorpion BASIC extensions, Beta BASIC etc.
- Any debugger support for Sinclair BASIC (D7).
- A variables area in the output (zmakebas has none either).

## 3. Decisions

- **D1. How a file is known to be a Sinclair listing (accepted by the author, 2026-12-19).** A new language id
  `sinclairbas` with its own extension, recommended **`.sbas`** ("Sinclair BASIC"; `.zxbasic` was
  rejected because ZX Basic is Boriel's old product name). A project that keeps its
  listings as `.bas` maps `.bas` to `sinclairbas` in the existing `languages` project setting, which
  `getFileTypeEntry()` already honours before the extension table. Nothing about Boriel's `.bas`
  default changes. Alternatives rejected: a first-line directive (every `.bas` would need reading
  before its editor opens), sniffing (impossible, see §1). The author may prefer another extension; only the string changes.

- **D2. Run puts the program straight into memory; Export writes tape and disk.** Run writes
  the tokenised program at PROG, set the system variables as `installProgram()` does (moved
  into product code, §5), then type `RUN` (or `GO TO n` for an autostart line other than the first).
  This takes a frame, not a tape load, and matches the ZX81 path. A tape route (write a `.tap`,
  return it as `programFile`) needs no emulator change but takes seconds and refuses Inject; it stays
  available as the fallback if Phase 0 finds 128 BASIC unwilling to accept an injected program.
  **Inject** puts the program in memory and stops at the editor without running it, so the user
  can `LIST`, edit and `RUN` it.

- **D3. The listing format is zmakebas's, plus a little.** zmakebas (`ohnosec/zmakebas`, man page
  1.8.6) is read for its **interface only** (the input format and options), as recorded here in
  Klive's words; its source is not read for design. Klive accepts:
  - one input line per BASIC line; a trailing `\` continues the line; blank lines and lines
    starting with `#` are ignored;
  - line numbers, or **label mode**: lines without numbers, `@label:` defines a label at the start of
    a line, `@label` is replaced by its line number (outside strings too: zmakebas also replaces them
    inside strings, Klive keeps that for compatibility); start line and step are settings;
  - the `9000+2` form (this line 9000, later unnumbered lines step by 2);
  - escapes: `\a`..`\u` UDGs (`\t`, `\u` 48K only), `\*` ©, block graphics as `\` plus a 2x2 drawing
    of space, `.`, `'`, `:`, `\@`, `\\`, `\{n}` / `\{0xnn}` raw bytes (colour codes), backquote for £;
  - Klive's addition: a number literal followed by `\{14}` and five raw bytes keeps that hidden
    form instead of the computed one (written by the panel export, D8; zmakebas would add a second);
  - Klive's addition: the Unicode characters themselves (£, ©, U+2580-U+259F block elements), so a
    listing copied out of Klive's BASIC panel or a web page reads back;
  - keywords case-insensitively, spaces optional where the ROM's tokeniser allows (`GOTO`, `GO TO`),
    `RANDOMISE` as `RANDOMIZE`; `BIN` literals, and `BIN 0x...` stored as `BIN` with binary digits
    (§4.1.6);
  - **directives** in `#!` comment lines, which zmakebas ignores, so a file still builds with it:
    `#!name "GAME"` (tape name, 10 characters), `#!autostart 10|@label|none`, `#!labels start=10 step=2`,
    `#!model 48|128` (whether `SPECTRUM`/`PLAY` are keywords). Project settings give the defaults.
  zmakebas can be **run** as an oracle in development (never in CI): Klive's output for the test
  listings is compared with its `-r` raw output, and every difference is explained in the tests.

- **D4. Two levels of error checking** (level 2 proved by Phase 0, §4.1).
  1. **Listing errors**, always, from Klive's own code: an unclosed string, a character the Spectrum
     has not got, a bad escape, a line number outside 1..9999, an out-of-order number (warning;
     the program is built sorted, as typing the lines would store it) or a duplicate one (warning;
     the later line replaces the earlier, as retyping it would), both errors with `#!strict`, an undefined or duplicate label,
     a line longer than the editor accepts, a number out of the 5-byte range. Each carries a line
     and a column range.
  2. **Syntax errors, by the ROM itself.** The issue asks for error checking because a tokenised
     line that the ROM's syntax check would have refused (`PRINT AT 1;`) only fails when `RUN`
     reaches it, with a "Nonsense in BASIC" far from the cause. Writing a Sinclair BASIC grammar
     duplicates the ROM and drifts from it. Instead, each line is put in E_LINE of a headless 48K
     (or 128K) core and the ROM's own line check is called with the syntax flag set; the ROM
     reports the error position in X_PTR, which maps back to a column of the source line. As a
     bonus, the ROM inserts the hidden 5-byte numbers itself, so they are exactly what typing the
     line would give (zmakebas warns its numbers are not always ROM-identical, e.g. 0.5). Phase 0
     settles whether a WASM core can do this in the main process fast enough for the background
     check. If not, level 2 runs on Build only, and the background check keeps level 1.

- **D5. Output shape.** A new `SinclairBasicCompiler` (`IKliveCompiler`, `language = "sinclairbas"`)
  returns a new output kind, `BasicProgramOutput`: `modelType`, the tokenised program, autostart
  line, tape name and the usual `errors` (with source columns). No source map: there is no
  debugging (D7). `injectCode()` routes it by kind, like the `programFile` route, to a new emulator call;
  it is not dressed up as a machine-code segment.

- **D6. Where the injection happens.** A new `CodeToInject` kind (or a `basicProgram` field) is
  handled by `ZxSpectrumBase` with a new step that writes the program and the system variables;
  the flows stay those of each host (48K: reach $12AC; 128K: menu, then 128 or 48 BASIC; +3 the
  same), followed by KeepPc, Start and the queued keys. In 128 BASIC the keys type `RUN` through
  the 128 editor (tokens are typed as letters there), in 48 BASIC as the keyword key.

- **D7. No debugging.** Sinclair BASIC does not work with the debugger, and no such feature is
  planned (the project author's decision). A listing offers Build, Run, Inject and Export only: the
  language provider does not support breakpoints, the compiler produces no source map or debug
  information, and the Debug command on a `sinclairbas` build root is refused with a message saying
  so, instead of starting a machine-level session that looks like it could step the program.

- **D8. Exporting the BASIC Listing panel's program as a listing.**
  - **Where it appears.** A "Save as Sinclair BASIC listing" button in the panel header, next to
    Copy, shown only when the machine is a 48K, 128K/+2 or +2A/+3 (the panel also lists the ZX80/81,
    HT-1080Z, TVC, Enterprise and C64 programs; they keep their panels as they are). The button runs an
    IDE command (named next to `expc` in Phase 3) with an optional file argument, so the same export
    works from the command prompt and in tests.
  - **Where the file goes (accepted by the author, 2026-12-19).** With a project open, the save dialog opens in the project's
    `code/` folder (the project root when there is none), proposing a file name not yet used
    (`program.sbas`, `program-2.sbas`, ...). A file saved inside the project shows up in the Explorer
    and opens in the editor as a Sinclair BASIC listing. With no project open, the save dialog opens
    in the folder last used for this export (`settingsId`) and the file is only written. If `.bas`
    is mapped to `sinclairbas` in the project's `languages` setting, `.bas` is proposed instead of
    `.sbas`.
  - **What is written.** The **listing writer** (`sinclairListingWriter.ts`, the inverse of the
    listing reader, Phase 1) produces text the reader turns back into **the same bytes**, a tested
    guarantee:
    - line numbers as stored; keywords as the ROM lists them, one space where the listing puts one;
    - printable ASCII as it is; £ as backquote and © as `\*`; block graphics and UDGs as zmakebas
      escapes, so zmakebas builds the file too (the reader also accepts their Unicode forms);
    - embedded control codes (INK, PAPER, FLASH, BRIGHT, INVERSE, OVER, AT, TAB with their
      parameter bytes) and any other non-printable byte as `\{n}`;
    - hidden 5-byte numbers are dropped when they are what the digits give. When they are not (the
      memory-saving tricks, such as a `0` whose hidden value is 32768, or a number poked after
      entry), the digits are followed by the hidden form as raw bytes `\{14}\{..}...`; the reader
      adds no hidden number of its own when one follows the digits. The export reports how many
      such numbers it kept this way;
    - a `#!model 128` line when the program contains `SPECTRUM` or `PLAY` ($A3/$A4), and a header
      comment naming the machine and the time of the export.
  - **What cannot round-trip** is exported with a warning in the output pane, never silently
    changed: line numbers above 9999 or 0 (protection tricks), a line whose length field disagrees
    with its ENTER, a program that runs past VARS. The variables area is not exported (§2).
  - The tape and disk viewers' BASIC views (`TapeBlockViewerPanel`, `DiskExplorerPanel`) can reuse the
    command later with the header's name and autostart line (§8).

## 4. Phase 0: Spike (no product code)

1. On the 48K harness: install a program the way `installProgram()` does, run it, and repeat on
   the 128K harness in **128 BASIC** (not only 48 BASIC as the IF1 tests do). Check that `LIST`,
   editing a line and `SAVE ""` work afterwards (the 128 editor keeps its own state). Write down the
   system variables 128 BASIC needs on top of the 48K ones.
2. Find the 48K ROM's entry that checks one line in E_LINE in syntax mode and returns with ERR_NR
   and X_PTR (from Klive's own annotated ROM, `src/public/roms/*.rom.dis`), and call it on the
   harness with good and bad lines. Do the same for the 128K's ROM 0 for `SPECTRUM`/`PLAY` and the
   +3's.
3. Time it: 200 lines checked in a fresh headless core, in Node, from the main process
   (`src/main/`), including core start. Decide D4.2's background vs Build-only.
4. Run zmakebas over a set of listings (`-r`) and diff against `tokenizeBasicProgram`; record the
   format facts this plan marks as unknown (DEF FN parameters, `-3` header, `\t`/`\u` with `-3`).

Result: a short note appended to this plan (the facts, the timings, D4 settled).

### 4.1 Phase 0 results (2026-12-19)

Measured with throwaway tests on the harnesses (removed afterwards; Phases 1 and 2 bring the real
ones). Programs were installed as `installProgram()` does.

1. **Injection works everywhere (D2 settled: no tape fallback needed).** A 4-line program
   installed at PROG RUNs correctly on the 48K, in 128 BASIC and 48 BASIC on the 128K, and in +3
   BASIC and 48 BASIC on the +3. In 128 BASIC, after the injected program ran, `list` listed it,
   retyping line 20 replaced it, and `run` ran the edited program: the 128 editor needs no state
   beyond the 48K system variables. (Typed keys right after a report are swallowed by the report
   key-wait; a test presses ENTER first.)
2. **The tokeniser and the ROM disagree in three ways** (128 BASIC typed the lines, its bytes were
   compared with `tokenizeBasicProgram`):
   - a space before a keyword is dropped by the 128 editor (`1 TO` stores `31 .. CC`, not
     `31 .. 20 CC`; also before `AND`, `OR`, `THEN`, `INK`, `RANDOMIZE`); Klive keeps it, and the
     128 editor then lists `1  TO`. **The listing reader drops one space before a keyword**, outside
     strings and REM;
   - decimal fractions: the ROM's conversion gives `0.5` as `7F 7F FF FF FF`, Klive's exact one
     `80 00 00 00 00` (zmakebas documents the same difference). Whole numbers, `1e3`, `65536`, `BIN`
     agree;
   - `DEF FN a(x,y)`: the ROM puts `0E` and 5 bytes after each parameter (their contents do not
     matter until `FN` is called); Klive puts nothing, so `FN` would fail at run time.
   REM text, strings and `BIN` were byte-identical.
3. **The ROM checks a line (D4.2 settled: yes).** On the 48K, after `bootToBasic()` (PC = $12AC),
   write the line into E_LINE (its number as ASCII digits, then the tokens without hidden numbers,
   $0D, $80; K_CUR, WORKSP, STKBOT, STKEND after it), restore SP to its $12AC value, set PC = $12B4
   (MAIN's `CALL CHECK_LINE`, $1B17) and run to $12B7. ERR_SP already points at the slot that
   `CALL` fills, so a syntax error returns there too. Then:
   - ERR_NR ($5C3A) = $FF: correct; E_LINE (to WORKSP - 1) now holds **the ROM's own bytes**, hidden
     numbers and DEF FN slots included. This fixes both differences above, so Build takes the
     program bytes from the ROM, not from `basicNumberBytes`;
   - ERR_NR = $0B (Nonsense in BASIC): X_PTR ($5C5F) - E_LINE is the error's offset **in the bytes as
     the ROM left them**, i.e. with the hidden numbers before the error already inserted. Mapping it
     back to a source column: skip the `0E`+5 groups, then the tokeniser's byte-to-column map.
   Refused, as typed: `PRINT AT 1;`, `GO TO "a"`, `LET a=(1+2`, `PRINT 1 2`.
4. **Timing.** 200 lines in 308 ms (1.5 ms a line) with the harness stepping instruction by
   instruction from JavaScript; a fresh 48K core plus boot in 51 ms. Fast enough for Build, and for
   the background check when results are cached per line text (only edited lines are re-checked).
   It runs in Node through the existing headless factory (`src/common/headless/HeadlessMachineFactory.ts`,
   used by the unit-test runner's worker), so no new way to host a core is needed.
5. **128 BASIC's own check (`SPECTRUM`, `PLAY`).** The 48K ROM refuses lines with `SPECTRUM`/`PLAY`
   ($A3/$A4 are UDG codes there). The 128K's ROM 0 has its own line entry, named in Klive's own
   annotations (`src/public/roms/sp128-0.rom.dis`): `LINE_ENTER` ($026B) points ERR_SP at the RAM
   copy of the error return ($5B1D) and $5B8B at `ENTER_HANDLER` ($02BA), then calls ROM 0's
   `CHECK_LINE` ($17AF), whose statement loop has its own entries for $A3 and $A4. Both a correct
   line and a syntax error end at `ENTER_HANDLER`; ERR_NR and X_PTR are read as on the 48K.
   - Getting there: the editor reaches `LINE_ENTER` through a bank and stack switch ($2CC6). The
     simplest exact state is the editor's own: after the 128 BASIC flow, type a character and ENTER,
     run to $026B (ROM 0), release ENTER, and keep that SP (bank 0 and ROM 0 are paged). Then every
     line: fill E_LINE as on the 48K, SP back, PC = $026B, run to $02BA with ROM 0 paged.
   - Results: `PLAY "abc"` and `SPECTRUM` correct; `PLAY 1` and `PLAY "a",` refused with their
     positions; every other line gives the 48K's bytes and errors. 200 lines in 457 ms (2.3 ms a
     line).
   - The +3 ROMs need no entry of their own: the check runs on a headless core chosen by the
     listing's dialect (`#!model 48|128`), not by the machine that will run it, and +3 BASIC has
     128 BASIC's tokens. So the checker needs two cores, the 48K and the 128K.
6. **zmakebas compared** (ohnosec's fork, commit 787890f of 2025-06-20, built into the git-ignored
   `.local/tools/zmakebas/` and only run, never read). Its `-r` output for a test listing was
   compared, line by line, with the bytes the 128K ROM gives for the same line with zmakebas's
   hidden numbers removed:
   - identical: keywords (`GOTO`, `go sub`, `<>`, `<=`, `>=`), REM, `BIN 1010`, `VAL`, `USR`,
     `PLAY`/`SPECTRUM`, whole numbers (`65536`, `65537`, `-65535`, `2e10`, `123456789`) and every
     escape. The escapes' codes, recorded as facts: `\a` 90h, `\b` 91h, `\u` A4h (PLAY's token in
     128K mode, hence 48K only), `\*` 7Fh, `\'.` 86h, `\:.` 8Eh, `\` + two spaces 80h, `\::` 8Fh,
     `\{17}` 11h, `\{0x02}` 02h, backquote 60h, `\\` 5Ch, `\@` 40h;
   - spaces: zmakebas removes every space outside strings and REM (`i, 0.5` becomes `i,0.5`); the
     128 editor removes only a space before a keyword. Both are correct BASIC. Klive follows the
     editor (§5): the listing keeps the user's spacing apart from that one space;
   - decimal fractions and small exponents differ in the last mantissa bits (`0.5`: zmakebas
     `80 00 00 00 00`, ROM `7F 7F FF FF FF`; `0.1`: `..CD` against `..CC`; `1e-5`: `..47` against
     `..46`). Klive takes the ROM's;
   - `DEF FN a(x,y)`: zmakebas puts `0E` and five zeros after each parameter, the ROM `0E` and five
     bytes copied from the text after it (only `FN` fills them). Klive writes zeros after the check,
     so its output does not depend on the text after a parameter and matches zmakebas;
   - **hex**: zmakebas accepts `BIN 0x5c00` and keeps `0x5c00` in the line with the right hidden
     number. That runs (the interpreter reads the hidden number) but cannot be typed: the ROM's
     check refuses it at the `x`. Plain `0x5c00` without `BIN` is refused too. Klive accepts
     `BIN 0x...` and stores what typing could: `BIN` and the value's binary digits (16 bits at
     most, as the ROM's `BIN` allows). A listing that relies on the hex text staying visible in
     `LIST` is the one zmakebas difference this choice makes.

## 5. Phase 1: The listing language in `src/common/basic/`

- Split `spectrumBasicTokenizer.ts` into a **listing reader** (`sinclairListing.ts`: `#` comments,
  continuation, labels, auto-numbering, directives, escapes, Unicode, column-tracked diagnostics)
  and the existing tokeniser, which gains a 256-code input (so the reader can hand it graphics,
  UDGs and control codes) and keeps its current behaviour for its present callers (disk export,
  disk import). Errors become `{ line, startColumn, endColumn, code, message, isWarning }`.
- The reader drops one space before a keyword, as the 128 editor does (§4.1.2), and keeps a
  byte-to-source-column map per line for the ROM check's error positions.
- The reader returns the listing as **BASIC line blocks**, not only bytes: each block is one BASIC
  line with its number (and the span of the number's text), its source range including its `\`
  continuation lines, and the `#` comment lines directly above it, which belong to it. Directives
  and the comments at the top belong to the header. Build only needs the bytes, but this is what
  the future sorting editor (§8) moves around, so the reader is shaped for it now and tested on it:
  reordering the blocks by number and re-reading gives the same program.
- `sinclairListingWriter.ts` (D8): tokenised program bytes to listing text, with its warnings.
  `test/basic/sinclair-listing-roundtrip.test.ts`: bytes to text to bytes is the identity for a
  corpus covering graphics, UDGs, £/©, colour codes, `DEF FN`, `BIN`, 128K keywords and kept hidden
  numbers, plus programs saved from real tapes (the tape fixtures the tests already have); text to
  bytes to text is the identity for listings the writer produced.
- `basicProgramImage.ts`: the tokenised program plus the system variables to set, for a given
  model (the product version of `installProgram()`), shared by Run, Inject and the tests.
- Extend `test/basic/spectrum-basic-tokenizer.test.ts`; new `test/basic/sinclair-listing.test.ts`
  (every D3 form, every D4.1 error with its column, round trip through `decodeBasicProgram`).

### 5.1 Phase 1 as built (2026-12-19)

Files: `src/common/basic/spectrumBasicTokenizer.ts` (reworked), `sinclairListing.ts` (the reader),
`sinclairListingWriter.ts` (the writer), `sinclairMessages.ts` (`sinclairMessage(code, args)`),
`basicProgramImage.ts`; the texts are `compiler.sinclair.S001`-`S021` (reader) and `W001`-`W005`
(writer) in `src/common/i18n/locales/en/compiler.json`. Tests: `test/basic/sinclair-listing.test.ts`,
`sinclair-listing-roundtrip.test.ts`, `basic-program-image.test.ts`; the Interface 1 hardware tests'
`installProgram()` now uses `installBasicProgram()`, so it runs on the 48K and 128K cores there.

What the code settled that the plan left open:
- **The tokeniser's core reads units** (`tokenizeUnits`): a code and a raw flag; raw units (from
  escapes) are copied and never start a keyword, a number or a string. Each output byte names the
  unit it came from, which is how errors, and later the ROM's X_PTR, get their columns. The string
  API is unchanged for the disk code, with one fix for every caller: **DEF FN parameters now get
  their slot** (`0E` and five zeros), so a `.bas` with `DEF FN` imported onto a disk works.
  Dropping the space before a keyword is an option only the reader sets.
- **Continuation** needs the `\` to be a line's very last character: `\` and two spaces at a line's
  end is the empty block graphic, not a continuation. The next line's indentation is dropped.
- **Directives (`#!`) belong to the header**, never to a block's comments; a label alone on its line
  (`@loop:`) belongs to the next line's block.
- **Labels** follow zmakebas as observed: `@name:` defines (alone: the next line), a reference is the
  longest defined label matching at the `@` (so `@loop)` and `@start,1` work), in strings too; only
  with `#!labels`. In a numbered listing `@` is a plain character, as in zmakebas.
- **The reader gives each line twice**: `typed` (no hidden numbers, no DEF FN slots: what goes into
  E_LINE for the ROM's check, with `typedOrigins` for every byte) and `bytes` (Klive's own hidden
  numbers). Hidden numbers written out as `\{14}...` are taken out of `typed` into `kept` (their
  offset), for Phase 2 to put back after the ROM's check.
- **Unicode**: the block elements U+2580-U+259F map to $80-$8F by quadrant (bit 0 top right, 1 top
  left, 2 bottom right, 3 bottom left); tabs are read as spaces; trailing spaces are dropped unless
  an escape holds them.
- **The writer's round trip** is exact for programs Klive made. For programs the ROM made it is
  exact except two things Build handles: a fraction's hidden form (the ROM's rounding; the writer
  drops it when the value agrees to 2^-30 and Build makes the ROM's again) and DEF FN slot contents
  (always dropped, written as zeros). The writer reads every line back and reports one that does
  not come back (`W005`). A line 0 (Float Spy has one) is written, reported (`W001`), and refused by
  the reader (`S006`), as the plan says.
- **Writer spacing**: a keyword gets a separator space before it unless it follows a space or `(`,
  and after it when it is a word; a space the program stores next to a keyword is written as two.
- **Program image**: PROG and RAMTOP are read from the machine; a program that would leave less
  than 512 bytes below RAMTOP is refused (`BasicProgramTooLargeError`, for Phase 2's message).

## 6. Phase 2: Compiler, syntax check and Run

- `src/main/sinclair-basic/SinclairBasicCompiler.ts`, registered in `compiler-registry.ts`; a
  `checkFile` for the background check.
- The ROM syntax check (§4.1.3, §4.1.5): `src/main/sinclair-basic/romSyntaxCheck.ts`, headless
  cores from `HeadlessMachineFactory` (the 48K for `#!model 48`, the 128K in 128 BASIC for
  `#!model 128`), each booted once and reused, results cached per line text. Build's program bytes
  are the ROM's, with the DEF FN parameter slots zeroed (§4.1.6); X_PTR becomes a source column.
  The addresses ($12B4/$12B7 on the 48K, $026B/$02BA on the 128K) are named once, from the
  annotated ROMs, and a test pins them to the shipped ROM images.
- `BasicProgramOutput` in `CompilerInfo.ts`; the route in `injectCode()`; the `CodeToInject` kind and
  `ZxSpectrumBase` step (D6); the `sp48`, `sp128` and `sp3e` hosts' flows.
- A Spectrum code-injection hardware test does not exist yet: add
  `test/spectrum-hw/basic-run.test.ts` and `test/sp128-hw/basic-run.test.ts` (Run prints the
  expected screen; Inject leaves the program listed; autostart other than the first line; 128 BASIC
  and 48 BASIC). They run cores, so they go in `build/e2e-tests.ts`.

### 6.1 Phase 2 as built (2026-12-19)

Files: `src/main/sinclair-basic/` (`romSyntaxCheck.ts`, `buildSinclairListing.ts`,
`SinclairBasicCompiler.ts`, registered in `compiler-registry.ts`), `BasicProgramOutput` in
`CompilerInfo.ts`, `basicProgram` in `CodeToInject.ts`, `src/emu/machines/zxSpectrum/basicProgramFlow.ts`
(the flow and the injection, used by `ZxSpectrumBase`, the 128K and +3 hosts and `MachineController`),
`src/renderer/appIde/utils/basic-program-run.ts` (the route `injectCode` takes). Messages:
`compiler.sinclair.S100`/`S101`, `commands.compile.sinclair*`. Tests: `test/sinclair-basic/` (the
checker, the build, the compiler, on the production cores; in `E2E_CORE_TESTS`),
`test/spectrum-hw/basic-run.test.ts`, `test/sp128-hw/basic-run.test.ts`.

What the code settled:
- **The dialect without `#!model` is the emulated machine's BASIC**: 128 BASIC on the 128K and the
  +2A/+3, 48 BASIC otherwise (`defaultSinclairModel`). Run takes a 48 BASIC build to 48 BASIC on
  any Spectrum (the menu's 48 BASIC on the 128K and +3), a 128 BASIC build to 128 BASIC (+3 BASIC on
  the +3), and refuses a 128 BASIC build on the 48K and every listing on other machines.
- **Run types `RUN n` for an autostart line**, not `GO TO n`: the same start, with RUN's CLEAR, as a
  freshly loaded program has no variables anyway. `RUN` alone without one.
- **Inject plays the same flow without the keys**: the program is in memory, the editor running.
- **The 128 editor's first key waits 50 frames**: it lists the program before it reads the keyboard,
  and the 25 the Microdrive loader's flow uses lost the `r` after a program.
- **Debug builds first, then refuses** with `sinclairNoDebug` (D7): the route is after `compileCode`
  like every other output kind, so the user also sees the build's errors.
- **No `checkFile`**: the background check is `compileFile` (level 1 and the ROM's check), each
  process booting its own two cores once (51 ms for the 48K) and caching lines by their bytes. A
  check that does not come back reboots the core and leaves the line unchecked (`S101`, a warning).
- **The ROM's reports are named by their code** (`C` for Nonsense in BASIC, `S100`'s `report`),
  at the column of the byte X_PTR points at, through the reader's `typedOrigins`.
- **A size check before Run** against the standard PROG and RAMTOP (`sinclairTooLarge`); the
  emulator's `installBasicProgram` checks again against the machine's own.
- The ROM entries are pinned by a test: the 48K ROM's `CALL $1B17` at $12B4, and the 128K's ROM 0
  labels `LINE_ENTER` and `ENTER_HANDLER` in `sp128-0.rom.dis`.
- Not reachable from the IDE yet: `.sbas` has no `fileTypeRegistry` entry until Phase 3, so a build
  root never resolves to `sinclairbas` today. The route was tested through the same functions the
  IDE calls (`basicProgramToInject`, `injectionFlowFor`), not in the running app.

## 7. Phase 3: IDE, export, templates, CLI, docs

- Editor: `sinclairBasicLanguageProvider.ts` (keywords from `ZxSpectrumChars`, strings, numbers,
  `REM` to end of line, line numbers, labels, escapes, `#`/`#!` lines), registered in
  `customLanguagesRegistry`; the `fileTypeRegistry` entry and an icon in `src/renderer/assets/icons/`;
  `isBuiltInCompiler` in `MonacoEditor.tsx`. Colours from the existing syntax tokens (no literals).
- Export: `expc` and the Export dialog accept the new output: `.tap`/`.tzx` through `tapeFileBlocks`
  (program block, name, autostart), `.dsk`/`.trd`/`.mdr` through `buildExportDisk`. Tests next to
  `test/dialogs/exportCode/`.
- BASIC Listing panel export (D8): the header button, the export command, the save logic (project
  `code/` folder and a free name, or the remembered folder without a project), opening the new file
  in the editor; the button's icon from `src/renderer/assets/icons/`; texts through `t()`. Tests: the
  command with a project and without one (the main API mocked), the button only on the Spectrum
  machines, and an e2e check on the 48K harness that a program typed into the machine, exported and
  built again gives the same bytes at PROG.
- Templates: `src/public/project-templates/{sp48,sp128,sp3e?}/sinclair-basic/` (`__$klive.project`,
  `build.ksx` with Build, Run, Inject and Export but no Debug, a short program); the New Project
  dialog lists them. The Debug refusal (D7) is one `t()` message and a test.
- CLI: `src/cli/project.ts` `languageOf()` and `klive build/run`; `.sbas` on the CLI.
- i18n: every new text through `t()` with context (`dev/ai/i18n-guide.md`), `npm run i18n:keys`.
- Docs: a Guides page (`docs/content/en/guides/...`) on writing a listing, the format table, the
  escapes, the directives, errors, Run/Export; screenshots from a `guides-*` doc-shots recipe.
- `dev/ai/sinclair-basic.md`: the durable record (decisions, format, the ROM-check entry points),
  and an AGENTS.md pointer.

### 7.1 Phase 3 as built (2026-12-19)

- **Editor**: `sinclairBasicLanguageProvider.ts` classes the tokens $A5-$FF from `ZxSpectrumChars` as
  `function` ($A5-$C4), `operator` (OR, AND, `<=`, `>=`, `<>`: $C5-$C9) or `statement` (the rest; TO and
  STEP are statements, not operators), matched in any case and spacing, longest first. Tested through a
  small Monarch simulator (`test/renderer/sinclairBasicLanguage.test.ts`).
- **Icon**: `file-sinclairbas.svg`, a white "S" on the Spectrum-stripe red `#E33939`. A first draft (a
  near-black tile with the four stripes) failed the badge rule (≥3.5:1 for the tile on both explorer
  rows); the rule's narrow luminance band is now recorded in `dev/ai/ui-theming-intent-and-lessons.md`.
- **Export**: a separate module, `src/common/basic/basicProgramExport.ts`, not `buildExportDisk`: a BASIC
  program has no code segments or loader, so the disk gets the program itself as the file its boot runs
  (`DISK`, `boot.B`, `run`). The Export dialog offers tape plus the machine's disk formats, never hex,
  when the build root is a listing (`formatOptionsFor(machineId, language)`). `-n` overrides `#!name`.
- **Panel export**: the command is `expbas [filename]`. The dialect of the program in memory comes from
  FLAGS bit 4 (set by the 128 editor), proved on the real 128K ROM. The header comment names the
  machine's display name and the time. With a project, the save dialog has no `settingsId` (it opens
  in `code/`); without one it uses `basicListingExport`.
- **Templates**: `sinclair-basic` for sp48, sp128 and spp3e (the +3 shares the 128 program). Their
  `build.ksx` has no `debugCode`; the Debug button then runs the predefined `debug`, which builds and
  refuses (D7).
- **CLI**: `.sbas` in `languageOf`; the CLI hands the ROM check its own machine factory
  (`useSinclairCheckMachines` with `createCliMachine`), because the app's paths to cores and ROMs do not
  exist next to the CLI bundle. `klive run` uses the same plan and flow as the IDE; `klive build --out`
  writes `.tap/.tzx/.dsk/.trd/.mdr`.
- **Docs**: `guides/languages/sinclair-basic.mdx` with two generated shots (recipe
  `guides-sinclair-basic`), the `expbas` reference, the `.sbas` row in File types, the BASIC Listing
  page's new button.

## 8. Follow-ups (not in this plan)

- **A sorting editor** (the project author intends it): as a numbered listing is edited, the editor
  keeps its BASIC lines in ascending order of their numbers, moving a block (§5's line blocks:
  the line, its continuation lines, the comments above it) when its number changes so that it sits
  where the ROM would list it. Questions for that plan: when to move (on leaving the line, not
  per keystroke, so typing `1` on the way to `100` moves nothing), keeping the cursor and the
  undo stack whole (one Monaco edit per move), what a duplicate number does (keep both and mark
  the clash, the way the build warns), and that label-mode listings, which have no numbers, are
  left as they are. The reader's blocks and the out-of-order and duplicate warnings (D4) are the
  parts it builds on.
- ZX81/ZX80 listings (zmakebas `-p`), on `programImage.ts`.
- NextBASIC listings on the Next.
- The same listing export from the tape block viewer, the Disk Explorer and the File Manager's BASIC
  views, with `#!name` and `#!autostart` from the file's header (D8's command, a new source).

## 9. Tests (summary)

| Level | Files |
|---|---|
| Listing reader, tokeniser, writer round trip | `test/basic/*.test.ts` (unit tier) |
| Panel export | the export command with and without a project; a 48K harness program exported and rebuilt |
| ROM syntax check | `test/sinclair-basic/rom-syntax-check.test.ts` (runs a core: e2e tier) |
| Run / Inject | `test/spectrum-hw/basic-run.test.ts`, `test/sp128-hw/basic-run.test.ts` |
| Export | `test/dialogs/exportCode/*`, a `.tap` loaded back with `loadTap` on the harness |
| Templates | a build of each new template, like `test/ht1080z-hw/project-templates.test.ts` |
| zmakebas parity | recorded expectations only (the oracle is never run in CI) |

## 10. Risks

- **128 BASIC and an injected program.** The 128 editor keeps its own screen-line buffer and state;
  writing PROG may leave it showing nothing or listing stale lines. **Retired by Phase 0** (§4.1):
  LIST, editing and RUN work after injection. The fallback would have been the
  tape route (D2).
- **ROM check in the main process.** A WASM core per check must be cheap enough; otherwise level 2
  runs on Build only (D4).
- **Extension choice.** Users with zmakebas `.bas` files must find the `languages` setting; the
  template and the docs say so, and the Boriel status-bar selector could offer "Sinclair BASIC" for a
  `.bas` (a small addition if the author wants it).
- **zmakebas compatibility quirks** (labels replaced inside strings, the 5-byte forms) are kept or
  changed on purpose, each with a test saying which.

## Bookkeeping

- The changeset (`feature`, `--issue 1769`) comes with the commit that completes the plan
  (AGENTS.md: no changeset for a partial step).
- The feature is not in `CLOSING_THE_GAPS_PLAN.md`; ask the author whether the competitive analysis
  should gain a row (bas2tap/zmakebas-style listings are offered by other Spectrum IDEs).

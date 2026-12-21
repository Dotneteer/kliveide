# Sinclair BASIC listings (`.sbas`, language `sinclairbas`)

The durable record of the Sinclair BASIC listings work (issue #1769, closed 2026-12-19). Read it before
changing the listing format, the ROM check, Run/Inject or the panel export.

## What it is

A text file of numbered Spectrum BASIC lines (zmakebas's format plus `#!` directives) that Klive turns
into the ROM's own program bytes, checks line by line with the ROM's syntax check, puts at PROG and
RUNs in the ROM's BASIC; or exports as a tape or a disk. The reverse, the BASIC Listing panel's Save
(`expbas`), writes a listing that builds back into the same bytes. No debugging (D7): Debug builds and
then refuses with `commands.compile.sinclairNoDebug`.

## Where things are

| Part | Files |
| --- | --- |
| Reader, tokenizer, writer, program image | `src/common/basic/sinclairListing.ts`, `spectrumBasicTokenizer.ts`, `sinclairListingWriter.ts`, `basicProgramImage.ts`, `sinclairMessages.ts` (`compiler.sinclair.*`) |
| ROM check, build, compiler | `src/main/sinclair-basic/romSyntaxCheck.ts`, `buildSinclairListing.ts`, `SinclairBasicCompiler.ts` (registered in `compiler-registry.ts`) |
| Run / Inject | `src/emu/machines/zxSpectrum/basicProgramFlow.ts` (the flow), `src/renderer/appIde/utils/basic-program-run.ts` (the plan, refusals) |
| Export | `src/common/basic/basicProgramExport.ts` (`.tap/.tzx/.dsk/.trd/.mdr`), the BASIC branch at the top of `ExportCodeCommand.exportCompiledCode`, `formatOptionsFor(machineId, language)` in the Export dialog |
| Panel export | `src/renderer/appIde/commands/ExportBasicListingCommand.ts` (`expbas`), `utils/basic-listing-export.ts`, the button in `DocumentPanels/BasicPanel.tsx` |
| Editor | `appIde/project/sinclairBasicLanguageProvider.ts` (keywords from `ZxSpectrumChars` $A5-$FF), `file-sinclairbas.svg`, the `.sbas` entry in `registry.ts` |
| Templates, CLI | `src/public/project-templates/{sp48,sp128,spp3e}/sinclair-basic/`; `src/cli/project.ts` `languageOf`, `cli/compile.ts` (`useSinclairCheckMachines`), `cli/verbs/build.ts`, `cli/run/inputs.ts` |
| Docs | `docs/content/en/guides/languages/sinclair-basic.mdx` (recipe `guides-sinclair-basic.cjs`); `sinclair-basic-machines.mdx`, the per-machine guide, whose programs are `dev/scripts/doc-shots/fixtures/guides/sinclair-basic/*.sbas`, run on their machines and matched against the page's code blocks by `test/sinclair-basic/guide-programs.test.ts` (recipe `guides-sinclair-basic-machines.cjs`) |

## Rules

- **The ROM is the grammar.** Klive writes no Sinclair BASIC grammar: listing errors (S0xx) are Klive's,
  syntax errors are the ROM's (S100, from ERR_NR and X_PTR). A line the checker could not run is a
  warning (S101), never silently accepted as checked. The one hint on top of the ROM: when 48 BASIC
  stops in or right after the word PLAY or SPECTRUM (X_PTR is on PLAY's L), the error is S102, which
  names the word as 128 BASIC (`keyword128At`); the ROM still decides that the line is wrong.
- **ROM entry points are pinned by a test** (`test/sinclair-basic/rom-syntax-check.test.ts` reads the
  shipped ROM bytes and the 128K annotations): 48K `CALL $1B17` at $12B4, stop at $12B7; 128K ROM 0
  `LINE_ENTER` $026B to `ENTER_HANDLER` $02BA. The 128K core ignores `terminationPartition`, so
  `runTo` checks the paged ROM itself.
- **The +2A/+3 checks with its own ROM set.** 128 BASIC on the +3 runs the same pair in the +3's ROM 1
  (the syntax ROM), at each set's addresses (`P3RomSet.lineEnter`/`enterHandler` in `p3RomSets.ts`,
  pinned against every set's `-1.rom.dis`). The 128K's ROM refuses the +3's disk commands (`CAT "a:"`,
  `ERASE`, `MOVE`, `COPY ... TO`, `FORMAT`), so the checker boots one station per dialect: `48`, `128`,
  `p3:<set>`. The compiler picks the set from the emulated model (`sinclairCheckRomSet`); the CLI's
  machine factory takes the config that selects it.
- **The dialect**: `#!model`, else the machine's own BASIC (128 on sp128/spp3e). In memory, FLAGS
  ($5C3B) bit 4 tells 128 BASIC from 48 BASIC (proved on the real ROM by
  `listing-export-roundtrip.test.ts`); the 48K is always 48.
- **Round trip is a guarantee**: what the writer writes, the reader reads back as the same bytes
  (every line is read back, W005 otherwise). What cannot come back is written and reported (W001-W005).
- **zmakebas is an oracle only**: run from the git-ignored `.local/tools/zmakebas/`, never read for
  design, never committed, never in CI.
- **`.mdr` only where an Interface 1 can be** (`isInterface1Machine`: the 48K and the 128K/+2, not the
  +2A/+3 or the Pentagon). The Export dialog does not offer it elsewhere, and `expc` and `klive build`
  refuse it, for compiled code too in `expc`.
- **Typing into the 48K harness** needs slow keys (`hold: 5, gap: 10`); the default drops keys.

## Open

A sorting editor that keeps lines in number order; ZX81/ZX80 listings; NextBASIC; the same export from
the tape viewer, Disk Explorer and File Manager BASIC views.

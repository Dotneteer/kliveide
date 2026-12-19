# Sinclair BASIC listings (`.sbas`, language `sinclairbas`)

The durable record of `dev/plans/SINCLAIR_BASIC_LISTING_PLAN.md` (issue #1769, closed 2026-12-19). Read
it before changing the listing format, the ROM check, Run/Inject or the panel export. The plan keeps the
decisions in full (§3, D1-D8) and the as-built notes of every phase (§4.1, §5.1, §6.1, §7.1).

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
| Docs | `docs/content/en/guides/languages/sinclair-basic.mdx`, recipe `dev/scripts/doc-shots/recipes/guides-sinclair-basic.cjs` |

## Rules

- **The ROM is the grammar.** Klive writes no Sinclair BASIC grammar: listing errors (S0xx) are Klive's,
  syntax errors are the ROM's (S100, from ERR_NR and X_PTR). A line the checker could not run is a
  warning (S101), never silently accepted as checked.
- **ROM entry points are pinned by a test** (`test/sinclair-basic/rom-syntax-check.test.ts` reads the
  shipped ROM bytes and the 128K annotations): 48K `CALL $1B17` at $12B4, stop at $12B7; 128K ROM 0
  `LINE_ENTER` $026B to `ENTER_HANDLER` $02BA. The 128K core ignores `terminationPartition`, so
  `runTo` checks the paged ROM itself.
- **The dialect**: `#!model`, else the machine's own BASIC (128 on sp128/spp3e). In memory, FLAGS
  ($5C3B) bit 4 tells 128 BASIC from 48 BASIC (proved on the real ROM by
  `listing-export-roundtrip.test.ts`); the 48K is always 48.
- **Round trip is a guarantee**: what the writer writes, the reader reads back as the same bytes
  (every line is read back, W005 otherwise). What cannot come back is written and reported (W001-W005).
- **zmakebas is an oracle only**: run from the git-ignored `.local/tools/zmakebas/`, never read for
  design, never committed, never in CI.
- **Typing into the 48K harness** needs slow keys (`hold: 5, gap: 10`); the default drops keys.

## Open (§8 of the plan)

A sorting editor that keeps lines in number order; ZX81/ZX80 listings; NextBASIC; the same export from
the tape viewer, Disk Explorer and File Manager BASIC views.

# Authoring the Commodore ROM sidecars

Read `README.md` beside this file first: rule D4, the levels, the file format, the tools. This guide adds what is
particular to the Commodore ROMs. The plan is `dev/plans/commodore/ROM_ANNOTATIONS.md`, and its decisions are
D-CR1 to D-CR5.

## The ROMs and their files

| ROM | File (under `src/public/roms/`) | Kind | Listed at |
|---|---|---|---|
| C64 BASIC V2 | `commodore/c64-basic-901226-01.rom` | `c64-basic` | $A000 |
| C64 KERNAL (the default) | `commodore/c64-kernal-901227-03.rom` | `c64-kernal` | $E000 |
| The other KERNALs | `commodore/c64-kernal-901227-01.rom`, `-02`, `sx64-kernal-251104-04.rom`, `c64gs-kernal-390852-01.rom` | `c64-kernal` | $E000 |
| 1541 DOS | `commodore/1541-dos-325302-01-901229-05.rom` | `cbm-1541-dos` | $C000 (the drive's CPU) |

- Each file is one page (page 0) and gets one sidecar beside it: `commodore/<file>.dis`. Its working copy is
  `RomAnnotations/commodore/<file>.dis`.
- The character ROM holds no code and gets no sidecar.
- The kinds come from `cbmRomSets.json` through `KNOWN_ROM_PAGES`, and `romKindCpu` makes them 6502.
- A sidecar stores page offsets ($0000-$1FFF or $3FFF), like every Klive sidecar; its `offsetIndex` stays 0 (it counts
  16K steps and cannot say $A000 or $E000). A ROM page document lists a 6502 page at its run address
  (`romExportBase`: $A000, $E000, $C000) with the Offset choice locked, and the editor's next-target link and
  Go to use that address too.
- In the running C64, BASIC is partition 1 and the KERNAL partition 2. An address is named by the chip only
  while the PLA maps it there (`C64WasmV2Machine.getPartition`, `c64BankSpace`). The 1541's DOS runs on drive 8's
  own CPU: the Disassembly view annotates it when its CPU selector is on drive 8 (`c64Drive8BankSpace`).

## Sources (D-CR1)

**Allowed:**
- The ROM bytes, through Klive's 6502 disassembler: `tools/c64-dis.cjs`, `npm run rom:annotations -- skeleton`,
  and the IDE's ROM page document.
- Klive's own runs: `npm run rom:annotations -- coverage c64` (BASIC statements, the screen editor, disk LOAD,
  SAVE and VERIFY), probes on `test/harness/c64/`, and breakpoints in the IDE.
- Interface facts from Commodore's manuals, recorded in Klive's own words with the manual named in
  `PROVENANCE.md`:
  - the KERNAL jump table's names and addresses (`src/common/commodore/kernalJumpTable.ts`, from the
    Programmer's Reference Guide);
  - the documented zero-page and page 2-3 variables, the BASIC tokens and the error messages as the user sees
    them;
  - the 1541 User's Guide's DOS commands and error messages.
- The 6502's own facts from its data sheet: the NMI, reset and IRQ/BRK vectors at $FFFA-$FFFF, and what each
  instruction does.

**Off limits:**
- Every commented disassembly of these ROMs, in print or online, and the ones in `dev/research/commodore/`.
- Their label and symbol files.
- Anything remembered from any of them (trap T10): routine names, comments, region boundaries.

A name that comes to mind before you have read the routine is a remembered one: name the routine from what its
code does.

## Method

1. **Coverage first.** Run `npm run rom:annotations -- coverage c64`. `c64-dis.cjs` then marks each row: `x`
   fetched as code, `r` only read, blank not touched.
2. **Manual anchors.** Import the jump table as `manual` names (`rom-ann-import-names` with a `NAME ADDRESS` list
   made from `kernalJumpTable.ts`). The jump table's entries become labels; their targets get Klive's own names,
   `observed`, after you read them.
3. **The skeleton.** Work through `npm run rom:annotations -- skeleton commodore/<file>.dis` until it is empty:
   label every JSR, JMP and branch target in a code region.
4. **The data.** Mark every data region from the bytes and the coverage: vector and address tables (words),
   texts and keyword tables (`defc` when their entries end with bit 7 set), constants, fill.
   - The reset, NMI and IRQ vectors at $FFFA-$FFFF are words.
   - A run of `.defb` rows in a code region (an undocumented opcode) is a sign of data.
5. **Each chip on its own.** Each chip's sidecar names its own offsets only. Where code runs on from one chip
   into the other, or a jump goes across, find the boundary from the cross-references and the coverage, never
   from memory.
6. **The gates.** `npm run rom:annotations -- level`, `--check`, and "Export as source" (`rom-ann-export`), which
   must say *Ready to ship*.

## Style for the 6502 (D-CR5)

The README's house style applies, with this contract at the end of a synopsis:

- `Entry:` the inputs: `A`, `X`, `Y`, flags, and memory read before it is written; "none".
- `Exit:` the outputs on success; a flag carrying a result is named singly (`C set if ...`).
- `Error:` how failure is signalled, when it can fail.
- `Changes:` the registers whose values change: `A`, `X`, `Y`, `P`; `SP` only when it does not come back
  balanced. Other state after a semicolon.
- `Keeps:` the registers that hold their values; optional.
- `Observed:` probe results.

Zero-page and page 2-3 variables are written by their documented names (`C64SysVars.ts`); an undocumented
one by its address and its use.

## State and what was found

- KERNAL 901227-03 and BASIC 901226-01 are at level 2 (`PROVENANCE.md`, 2026-12-05). The other KERNALs inherit
  -03's and are at level 2 too (Phase 4); the 1541 DOS is at level 2 (Phase 5).
- **A variant KERNAL** starts from `tools/c64-variant.py <variant sidecar> <workdir>`: the base spans that fail
  to bind, side by side (`review.md`), and a starting draft (`carry.json`). Binding is per label span, so a
  span whose bytes are all unchanged keeps its synopsis even when a change elsewhere made it wrong (a caller
  gone, `USER` no longer set, tape unreachable): search the inherited synopses for every name and variable the
  changes touch, and give the variant its own synopsis there (it wins over the inherited one, field by field).
- **Variable names** come from `src/emu/machines/commodore/c64/C64SysVars.ts` (the Programmer's Reference Guide's
  memory map). `c64-dis.cjs` names operands by them and by this chip's labels (`NONAMES=1` for bare addresses).
  The resolver also names an indexed operand by its base (`lsr R6510,x` in the shifter is $01,X, a mantissa
  byte): read such a name as an address there, not as the variable.
- Level 2 was drafted with `helper-briefs/c64-draft-synopses.md`, from a listing, a callers index and the level-1
  notes; the helpers found the notes wrong in a dozen places, so notes are a start, never evidence.
- The work was split into 2K ranges, one helper each, briefed with `helper-briefs/c64-draft-a-range.md`; the
  drafts' `notes` (one line per label: what the code does) are in `.local/rom-annotations/work-*/draft-*.json`
  and seed the synopses. Read the merged names for remembered ones before shipping: helpers reach for
  conventional names (the zero-page character fetch's was caught this way).
- **BASIC's code continues in the KERNAL chip** ($E000-$E4D2: EXP's tail, the polynomial evaluators, RND, the
  trigonometric functions, SYS/LOAD/SAVE/VERIFY/OPEN/CLOSE, BASIC's start-up). Those routines are labelled in
  the KERNAL's sidecar, the chip that holds their bytes.
- **Dispatch tables name routines.** BASIC's statement table ($A00C) holds address - 1 (reached by `RTS`), the
  function table ($A052) plain addresses, the operator table ($A080) a precedence byte and address - 1; read
  against the keyword texts at $A09E they give each routine its keyword. The KERNAL's RAM vector defaults are at
  $FD30, copied to $0314-$0333.
- **Shared bytes.** $ECE7 is read as the last VIC-II start value and as the first byte of the shift+RUN text:
  the two regions meet there.
- **The 1541 DOS** (Phase 5) was done the same way, with the addenda `helper-briefs/c64-draft-dos-range.md`
  (level 1: the drive's map, its VIAs, the sources allowed) and `c64-draft-dos-synopses.md` (level 2: openings by
  command, job code and error message). Its coverage comes from drive 8's CPU in the coverage run's disk
  scenarios (`coverage-c64-dos.json`; only the boot's code marks are kept, because the power-on checksum reads the
  whole ROM). The drive's RAM has no documented names: a RAM address is written by its address and its use. Read
  the DOS's job codes, error numbers and command letters from its own tables ($E4FC holds the error texts), never
  from memory. On VIA1 port B, setting PB1 or PB3 pulls the line low, hence `SER_DATA_PULL`/`SER_DATA_RELEASE`.
- **5-byte floats** are a `bytes` region each with no `rowBytes` (the checker takes 1-4), so each lists as one
  row.

## Traps

- **The `a:` override.** An absolute-mode instruction whose operand is below $0100 (`lda $0012`) reassembles to
  the zero-page form unless it is written `lda a:$0012`. Source export does this itself (`needsAbsoluteOverride`).
  Do not "fix" such an instruction into zero page: the ROM's bytes are what they are.
- **Labels.** `a`, `x` and `y` are registers and every mnemonic is a keyword, so none of them can be a label.
  Labels are at most 16 characters.
- **No inline data is decoded.** The Commodore kinds have no custom decoder: if a routine takes bytes after its
  `JSR`, the decode after it is wrong. Mark those bytes as data regions, and note the routine in this guide so a
  decoder can be written for it.
- **Undocumented opcodes** are listed as `.defb` (decision Q2): in a ROM's code region they mean data, or a
  decode that went wrong.

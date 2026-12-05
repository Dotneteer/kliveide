# Commodore ROM Annotations — Plan

**Status:** Done (2026-12-05): the BASIC 901226-01 sidecar, all five KERNAL sidecars and the 1541 DOS
sidecar ship at level 2 (901227-03 complete, the other KERNALs by `inherits`). The open questions are answered
(§5); the as-built notes are at the end of §3 and under each phase in §4.
**Goal:** shipped sidecars for the C64's BASIC (901226-01), its KERNALs (901227-03 first, then -01, -02,
the C64GS and the SX-64 ones) and the 1541's DOS (325302-01/901229-05), each at level 2, written from
scratch under D4.

This is the follow-up "ROM annotations for the shipped Commodore ROMs" in `COMMODORE_PLAN.md` §8.

Read first:
- `dev/ai/rom-annotations/README.md`: D4, the levels, the tools and the file format.
- `dev/patterns/annotations.md`: the "ROM Annotations" section.
- `dev/ai/commodore.md`.
- `CPU_NEUTRAL_DEBUGGING.md`, beside this file: the `cpu` descriptor and `createDisassembler`.

---

## 1. Decisions

- **D-CR1. D4 applies unchanged.** The commented C64 and 1541 disassemblies in `dev/research/` and any
  published one, their labels, comments, region boundaries and symbol files are off limits. That includes
  what an AI author remembers of them.
  - Allowed sources: the ROM bytes through Klive's own 6502 disassembler, Klive's coverage runs and probes,
    and interface facts from Commodore's manuals.
  - The interface facts include the KERNAL jump table's names (already in `kernalJumpTable.ts`, from the
    Programmer's Reference Guide), the zero-page and page-2/3 variables the manuals document, and the DOS
    commands and error messages of the 1541 User's Guide.
  - Each manual is named in `PROVENANCE.md`.
- **D-CR2. The order:**
  1. Phase 0: the pipeline.
  2. Phase 1: KERNAL 901227-03 to level 1.
  3. Phase 2: BASIC to level 1.
  4. Phase 3: both to level 2.
  5. Phase 4: the other KERNALs by `inherits`.
  6. Phase 5: the 1541 DOS.

  The KERNAL goes first because its jump table gives `manual` anchors on day one, and BASIC calls into it
  far more than the reverse. The 1541 goes last: it is another CPU in another address space, with no
  profiling yet.
- **D-CR3. One sidecar per ROM file.** For example `commodore/c64-kernal-901227-03.rom.dis` (shipped in
  `src/public/roms/commodore/`, beside its ROM) and `RomAnnotations/commodore/…` as its working copy.
  - Each file is one page (page 0), listed at the address it runs at: BASIC at $A000, KERNAL at $E000, DOS at
    $C000 (`romKindOrigin`).
  - The character ROM holds no code and gets no kind and no sidecar, like the HT-1080Z's character
    generators.
- **D-CR4. The pipeline becomes CPU-neutral by asking the ROM kind for its CPU.** It does not get a second,
  6502-only copy.
  - `romKindCpu(kind)` returns `"m6502"` for the Commodore kinds and `"z80"`/`"z80n"` for the rest.
  - Everything that builds a disassembler goes through `createDisassembler`.
  - The Z80 kinds' output stays byte-identical, pinned by the existing sidecar and export tests.
- **D-CR5. The 6502 synopsis contract.** It follows the README's order (`Entry:`, `Exit:`, `Error:`,
  `Changes:`, `Keeps:`, `Observed:`), adapted to the 6502:
  - The registers are `A`, `X`, `Y`, `P` and `SP`.
  - Flags are named singly where they carry a result, for example `Exit: C set if ...`.
  - Zero-page variables are written as their documented names.
  - Recorded in `c64-authoring-guide.md`.

## 2. What the pipeline assumes today (2026-12-05)

Four gaps keep every C64 ROM page away from the sidecar machinery:

- **G1. Decoding is Z80-only.**
  - `romDecoder.ts` (`decoderAtZero`, `prepareRomDisassembler`) and `annotatedDisassembly.ts` (line ~391)
    construct `Z80Disassembler` directly.
  - `sourceExport.ts` types `prepareDisassembler` on it, checks names with `isZ80Keyword`, renders
    `.kz80.asm` and checks canonical encoding with Z80 rules.
  - `MainApi.assembleText` runs the Z80 assembler.
  - `M6502Disassembler` already shares `DisassemblerBase`, `MemorySection` and `DisassemblyItem`, so the
    swap is mostly at construction sites.
- **G2. No identity.** `RomPageKind` and `KNOWN_ROM_PAGES` have no Commodore entries.
  - `isShippedSidecarShape` accepts only flat names and `zxnext/<set>/<file>`, so `commodore/<file>.dis` is
    not a shipped sidecar.
  - The index builder already walks subfolders.
- **G3. The C64 reports no ROM sources.**
  - `C64WasmV2Machine` does not override `getRomPartitionImages`. The default looks for negative
    partitions, finds none (BASIC is 1, KERNAL is 2), and reports the first 16K of the CPU's view (RAM) as
    `-1`.
  - The drive's DOS ROM is not a partition at all.
- **G4. No bank space.** `bankSpaceFor()` has no C64 case, so `siteAt` never says "ROM", and the ROM
  layers and the `"rom"` symbol source never apply.
  - `getCurrentPartitions()` is `[]` by D-7.9.
  - Only the `"machine"` source (the KERNAL jump table, matched by plain address) names anything today.

The pieces that already work:
- The C64 core's access profile (`setProfiling`/`readProfileFlags`, layout `profile/layouts/c64.ts`: BASIC at
  0x10000, KERNAL at 0x12000).
- `M6502Assembler().compile()`, with `.org`, `.defb`, `.defw`, `.defm`, `.defc` and `.fillb`.
- `branch` info on the 6502's jsr, jmp, rts, rti, brk and branches.
- `isUndocumented6502` and the `m6502Undocumented` option.

## 3. Phase 0 — The pipeline handles 6502 ROMs

**Done when:**
- An empty sidecar for each of the three C64 ROM files (BASIC, KERNAL -03 and the DOS) passes
  `npm run rom:annotations -- level`, `skeleton` and `--check`.
- Its "Export as source" reassembles to the ROM byte for byte.
- The C64's Disassembly view shows the KERNAL and BASIC sidecars' labels whenever the PLA maps those ROMs
  in.
- `npm run rom:annotations -- coverage c64` writes code/data maps for both chips.
- Every existing Z80 sidecar test and export test is unchanged.

Code changes wait for the slow-test run that is in progress in another session to finish: files changed
mid-run can be read by tests that load them late.

### 0.1 Identity and paths (G2)
- `romIdentity.ts`:
  - New kinds `c64-basic`, `c64-kernal` and `cbm-1541-dos`.
  - `romKindOrigin`: $A000, $E000 and $C000.
  - `romKindCpu(kind)`.
  - `KNOWN_ROM_PAGES` entries for the BASIC, the five KERNALs and the DOS, with CRCs taken from
    `cbmRomSets.json` (a test keeps them in step, as `romIdentity.test.ts` does for the others).
- `romSidecarPaths.ts`: `isShippedSidecarShape` accepts `commodore/<file>`, and
  `workingCopyRelativePath` maps it to `RomAnnotations/commodore/<file>.dis`.
- Shipped pages are read at the file's real length (8K or 16K) wherever the code slices 16K
  (`readShippedRomPage`, `shippedRomSidecars.test.ts`, `findRomFilePage`). Most slices already clamp with
  `Math.min`; a test pins 8K files.

### 0.2 CPU-neutral decoding (G1)
- `romDecoder.ts`:
  - `decoderAtZero` builds through `createDisassembler(romKindCpu(kind), …)`.
  - `prepareRomDisassembler` takes a `DisassemblerBase` and installs the Z80 custom disassemblers only for
    Z80 kinds.
  - The 6502 kinds have no inline-data decoding unless an author finds some from the bytes. That would be a
    new `ICustomDisassembler`, added in a later phase.
- `annotatedDisassembly.ts`: `createAnnotatedDisassemblyItems` takes a `cpu` option (default `"z80"`, so
  every caller is unchanged), threads it to the one construction site, and types `prepareDisassembler` on
  `DisassemblerBase`.
- Undocumented opcodes in ROM decoding: see Q2.
- Zero-page operands: `M6502Disassembler` resolves only absolute operands through `operandLabelResolver`.
  Level 2 wants `lda TIME` rather than `lda $a2` for documented zero-page variables, so zero-page operands
  are resolved too, behind the same resolver. A unit test covers it, and the Disassembly view gains it as
  well. See Q4 for when.

### 0.3 Source export and the reassembly check (G1)
- `sourceExport.ts`:
  - `cpu` option.
  - A `k6502` dialect (`.k6502.asm`).
  - Names checked against the 6502 assembler's keywords (mnemonics, `x`, `y`, `a`).
  - A 6502 `nonCanonicalReason`: an absolute-mode instruction whose operand is below $0100 is written with
    the `a:` override (the assembler would pick zero page otherwise), and an undocumented opcode becomes
    `.defb`.
- `romSourceExport.ts`:
  - A ROM page is listed and assembled at `romKindOrigin` instead of $0000, so labels in operands are the
    addresses the code jumps to.
  - `compareRomAssembly` expects each segment to start at the page's origin. For every Z80 kind except the
    HT-1080Z extension, TVC, Enterprise, Z88 and SAM ROM1 that origin is 0, so those exports are unchanged.
    The non-zero Z80 ones keep listing at $0000 unless a test shows the origin works for them too: the
    change is gated on `romKindCpu === "m6502"`.
- `MainApi.assembleText(source, cpu?)`: the main process picks `M6502Assembler` for `"m6502"`.
- Test: an empty sidecar for each Commodore ROM exports and reassembles byte for byte. This is the first
  gate: it proves the canonical-encoding rules on 24K of real code and data. It goes in the unit tier,
  because no core runs.

### 0.4 The C64 machine reports its ROMs (G3, G4)
- `C64WasmV2Machine.getRomPartitionImages()` returns partitions 1 (BASIC) and 2 (KERNAL) with the chip
  bytes. `getRomSources` then finds each file through `_loadedRoms`, whose 16K-page compare must accept an
  8K file.
- `c64BankSpace`:
  - A new `AnnotationMachine` `"c64"`, with `isRomPartition` (1 and 2; the precedent is the Enterprise's
    positive ROM partitions).
  - `romBase` ($A000, $E000).
  - `siteAt(address, …)`, which names the ROM partition only when the PLA maps that chip at that address
    now. How `siteAt` learns the read map is Q1.
- `symbolResolver.ts`:
  - The `"rom"` source then applies on the C64, ahead of `"machine"`.
  - The KERNAL jump-table source stays as the fallback for a KERNAL Klive has no sidecar for (a user's
    replacement ROM later), and the sidecar's own jump-table labels win where both exist.
- The drive's DOS ROM is not reported here; the live drive view is Phase 5. Phase 0 covers the DOS file
  only offline: decode, level, skeleton and export.

### 0.5 Coverage (the author's code/data map)
- `test/rom-annotations/c64-coverage.test.ts` (tier `e2e-cores`):
  1. `createC64Machine`, profiling on, `bootMachineToBasic`.
  2. Type scenarios that drive BASIC and the KERNAL. A typing helper goes into `test/harness/c64/machine.ts`
     (the `session.ts` one drives the bare core).
  3. Read `readProfileFlags` over the BASIC and KERNAL regions of the C64 profile layout.
- The scenarios are statements, expressions, string and float functions, the screen editor, and LOAD/SAVE
  on tape and disk. LOAD/SAVE on disk exercises the KERNAL's serial bus without needing the drive's own
  profile.
- `rom-annotations.cjs coverage [sp48|c64]` writes `.local/rom-annotations/coverage-c64-{basic,kernal}.json`.

### 0.6 The authoring kit
- `dev/ai/rom-annotations/tools/c64-dis.cjs <from> <to> [sidecar]`: lists a Commodore ROM through
  `romDecoderFor` and the 6502 disassembler, as `OFFS @ADDR BYTES INSTRUCTION`, with the sidecar's regions
  shaping it. Plus its row in `tools/README.md`.
- `dev/ai/rom-annotations/c64-authoring-guide.md`:
  - D-CR1's sources and the ones off limits.
  - D-CR5's contract.
  - Pages listed at their origin.
  - The `a:` rule.
  - How to import the jump table as `manual` names (`rom-ann-import-names` from `kernalJumpTable.ts`).
  - The method borrowed from `sp48-authoring-guide.md`.
- A README pointer to the guide.

### 0.7 Records
- `dev/ai/rom-annotations/README.md`: the tools list and the machine-guides list.
- `dev/patterns/annotations.md`: 6502 kinds, `romKindCpu`, `c64BankSpace`.
- `COMMODORE_PLAN.md` §8: points here.
- The "every shipped ROM annotated" claim: `LANDING_PAGE_COMPETITIVE_ANALYSIS.md` §2 (and the landing page
  if it says so) is narrowed now to name the C64's ROMs as not annotated yet, and widened again per phase.
  See Q5. *Done 2026-12-05.*

### Phase 0 as built (2026-12-05)

- **Identity and paths:** `c64-basic`, `c64-kernal` and `cbm-1541-dos` come from `cbmRomSets.json` by role
  (`cbmRomPages()` in `romIdentity.ts`), and `romKindCpu` gives the CPU. The ROM Annotations menu lists the
  C64's BASIC, KERNALs and DOS (`romAnnotationCatalog.ts`).
- **Decoding:** a new zero-page operand pragma, `z`, is resolved by `M6502Disassembler` and named by the
  system-variable resolver (Q4). The C64 has no zero-page name table yet (Phase 3).
- **Q1 as built:** not through `getCurrentPartitions`. The slots the IDE reads are `getPartition(slot * $2000)`,
  so the C64 overrides `getPartition` to name BASIC or the KERNAL wherever the PLA maps them, and nothing
  else.
  - Checked consumers: the Memory panel's map, the breakpoint engine (no C64 partition
    breakpoints), the CPU state's `pcPartition`, source stepping (RAM programs are not banked), and the
    history (its own decoder).
  - The Memory view's partition writes are unchanged: they read `getCurrentPartitions`, which stays empty.
  - The amendment is recorded at D-7.9 in `IDE_INTEGRATION.md`.
- **Coverage:** on the bare core (`C64Session`, which can already type) with the shared `WasmProfileSource`.
  This replaced a typing helper in `machine.ts`. The scenarios include disk LOAD, SAVE and VERIFY. The run
  takes about 12 s.
- **Tests:**
  - `test/annotations/cbmRomPages.test.ts`: identity, paths, decoding.
  - `test/reverse-eng/cbmRomSourceExport.test.ts`: all three ROMs reassemble from an empty sidecar and from one
    with every target labelled. This exercises both 6502 rules: BASIC has 5 `a:` rows, the KERNAL 2, and the
    KERNAL and DOS have `.defb` rows.
  - `test/c64-hw/rom-sources.test.ts`.
  - `test/rom-annotations/c64-coverage.test.ts`.

## 4. Later phases (outline)

- **Phase 1: KERNAL 901227-03 to level 1.**
  1. Import the jump table as `manual` names.
  2. Run the coverage.
  3. Label from `skeleton`.
  4. Mark the data regions (vectors, tables, messages) from the bytes and the coverage.
  5. Find where BASIC's code and the KERNAL's meet in each chip from cross-references, never from memory.
  - *As built (2026-12-05):* 719 labels, 58 regions, level 1; drafted in four ranges by helpers
    (`dev/ai/rom-annotations/helper-briefs/c64-draft-a-range.md`), merged and reviewed (`PROVENANCE.md`).
    BASIC's code continues in this chip at $E000-$E4D2; those routines are this sidecar's.
- **Phase 2: BASIC 901226-01 to level 1.** The same method. Keyword and message tables become `defc`
  regions where their entries end in bit 7.
  - *As built (2026-12-05):* 664 labels, 57 regions, level 1, the same way. The statement, function and
    operator tables name their routines by keyword. Both sidecars' export reassembles to the ROM
    (`test/reverse-eng/cbmRomSourceExport.test.ts`).
- **Phase 3: both to level 2.** Synopses with D-CR5's contract, probes on the C64 harness for `Observed:`,
  and zero-page variables named.
  - *As built (2026-12-05):* `C64SysVars.ts` (the Programmer's Reference Guide's memory map names, 179
    entries) names the operands of both ROM pages and fills the C64's System Variables panel. Synopses on
    all 1,383 labels and 3,510 comments, drafted in sixteen 1K ranges (`helper-briefs/c64-draft-synopses.md`),
    merged and reviewed (`PROVENANCE.md`). No probes yet: no `Observed:` lines.
- **Phase 4: the other KERNALs.** A sidecar each that `inherits` -03's, starting from
  `rom:annotations:carry` where bytes moved, then works through the review list.
  - *As built (2026-12-05):* `tools/c64-variant.py` lists the base label spans that fail to bind on a
    variant's bytes (`review.md`) and writes a starting draft (`carry.json`); one helper per ROM
    (`helper-briefs/c64-draft-variant.md`) gave back each dropped span, labelled the new targets and
    rewrote the inherited synopses the new bytes made wrong (the variant's own synopsis wins, field by
    field). All four ship at level 2 with `inherits` and reassemble from their own entries
    (`cbmRomSourceExport.test.ts`). What differs from 901227-03 is in `PROVENANCE.md`; no ROM moves code,
    so `rom:annotations:carry` was not needed.
- **Phase 5: the 1541 DOS.**
  - Profile hooks in `drive1541.c` and a drive region in the profile layout. This is a core change: rebuild
    the C64 core and run the e2e and debug-loop equivalence tests.
  - `getRomSources` for the drive's CPU (`addressSpace: "drive8"`).
  - A bank space for the drive.
  - Annotations on in the Disassembly view when the CPU selector is on drive8.
  - Then levels 1 and 2 as before, with drive-side coverage from disk scenarios.
  - *As built (2026-12-05), the drive's view:* `getRomSources(withBytes, "drive8")` reports the DOS (16K, as
    partition -1) through a new `getAddressSpaceRomImages` hook; the plain `getRomSources()` still names BASIC and
    the KERNAL only. `c64Drive8BankSpace` (`bankSpaceForAddressSpace`) names $C000-$FFFF as the DOS page and
    nothing else. `RomAnnotationsHost` loads the DOS's sidecar into a separate store (`setAddressSpaceRomPartitions`),
    and the Disassembly view annotates the drive listing through `addressSpaceListing` (labels, data regions,
    operand names, synopses and comments; the ROM labels toggle honoured). Annotation editing from the drive
    listing is turned off: the Disassembly view gives the editor no bank space while another CPU is selected,
    because the computer's would put drive 8's $E000 on the KERNAL. The DOS is edited from its ROM page document,
    listed at $C000; routing editing through the drive's own space is a follow-up. Tests: `test/annotations/c64Drive8Annotations.test.ts` (fixture sidecar),
    `test/c64-hw/drive8-rom-source.test.ts`.
  - *As built (2026-12-05), coverage and levels:* no drive region was added to the profile layout: the core
    keeps a separate 64K drive coverage array (`c64SetDriveCoverage`, `c64DriveCoveragePtr`, volatile) with the
    profiler's E/C/R/W bits, so the `.kcov` fingerprint and the IDE's coverage views are unchanged. The
    coverage run's disk scenarios fill it (`coverage-c64-dos.json`). Level 1 in eight 2K ranges, level 2 in
    sixteen 1K ranges (`helper-briefs/c64-draft-dos-*.md`): 1,116 labels, 3,907 comments, 42 regions, level 2,
    and the export reassembles (`PROVENANCE.md`).
- **Records:** each phase updates `PROVENANCE.md`, the authoring guide and the competitive-analysis
  claim.

## 5. Questions (answered 2026-12-05)

The author took the recommended answers:
- **Q1:** option (a). Before taking it, check every consumer of `getCurrentPartitions()` on the C64, and
  record the change as an amendment to D-7.9 in `IDE_INTEGRATION.md`.
- **Q2:** off for the ROM kinds. The level report flags any `.defb` inside a code region.
- **Q3:** one changeset, with the commit that closes the plan. This follows the AGENTS.md rule that a
  commit completing only some phases of a plan carries none.
- **Q4:** in Phase 0, together with the rest of the decoder work.
- **Q5:** narrowed now. `LANDING_PAGE_COMPETITIVE_ANALYSIS.md` names the Commodore ROMs as not annotated
  yet. Each phase that ships a ROM at level 2 widens the claim again. The landing page itself makes no such
  claim.

The questions as they were put:

- **Q1. How `c64BankSpace.siteAt` learns where the ROMs are mapped.** D-7.9 made `getCurrentPartitions()`
  empty because the PLA maps 4K pages, not the IDE's 8K slots. But both code ROMs are 8K-aligned ($A000,
  $E000). There are two options:
  - **(a)** `getCurrentPartitions()` names a ROM partition in slot 5 or 7 only when the whole slot reads
    that chip, and `undefined` elsewhere. This is small, but it amends D-7.9, and every consumer of the
    slots (Memory view labels) would need checking.
  - **(b)** `BankSpace.siteAt` gets an optional read-map argument that the C64 feeds from
    `c64GetReadMap`. This leaves D-7.9 alone but widens a shared interface.

  Recommended: (a), if the consumer check is clean.
- **Q2. Undocumented opcodes when decoding a ROM.** Off (`m6502Undocumented: false`) makes an undocumented
  byte inside a code region `.defb`, a signal that it is data. On lists it as code. Recommended: off for the
  ROM kinds, with the level report flagging any `.defb` inside a code region for the author to explain.
- **Q3. Changesets.** One per ROM that reaches level 2 (each is user-visible), or one for the whole plan
  when it closes? Phase 0 alone is internal, unless the C64 view showing sidecar labels counts as a feature.
- **Q4. Zero-page operand names.** In Phase 0, with the rest of the decoder work, or in Phase 3, when
  level 2 needs them?
- **Q5. The landing claim.** Narrow it now (the C64 already ships, so the claim is already untrue), or
  annotate first, as `COMMODORE_PLAN.md` §7 allowed?

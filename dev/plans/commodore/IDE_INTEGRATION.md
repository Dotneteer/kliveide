# IDE integration for the Commodore machines

Part of `COMMODORE_PLAN.md` (Phase 7 for the C64; repeated per machine in Phases 9–11). The debugger's
CPU-neutral work is `CPU_NEUTRAL_DEBUGGING.md`; this file covers everything else a machine touches.

## 1. Registry, build, packaging (per machine)
As in `dev/ai/videoton-tvc.md` "Integration checklist"; **(2×)** marks a list kept in two places.
- `constants.ts`: `MI_C64` (added back), `MI_VIC20`, `MI_C264`, `MI_C128`; the `MC_*` keys (`MC_VIC20_RAM`,
  `MC_CBM_DRIVE8/9`, `MC_CBM_SID_MODEL`, `MC_CBM_ROM_SET`, `MC_C128_SCREEN`); `MEDIA_INFO_MACHINE_IDS`,
  `BEAM_POSITION_MACHINE_IDS`.
- `machine-registry.ts`: the `cpus` descriptor (CPU_NEUTRAL_DEBUGGING.md §3.1), features (`MF_TAPE_SUPPORT`,
  `MF_INJECT_SUPPORT`, `MF_EXEC_HISTORY`, `MF_REVERSE_DEBUG`, `MF_PROFILE`, `MF_BANK` where banking applies),
  models, media ids (drive 8/9, tape, cartridge), tool info (`createDisassembler`, the machine's custom
  disassembler), `charSet` read from the bundled character ROM (D2).
- `machine-renderer-registry.ts`, `hardware-specs.ts` (+ `hardware.*` i18n keys), `NewProjectModel.ts`
  `MACHINE_FAMILIES` (a new "Commodore" family), templates in `src/public/project-templates/<machine>/`.
- `dev/scripts/build-<m>-wasm.cjs` (from `build-sam-wasm.cjs`: export allow-list, volatile symbols, build
  lock, layout stamp), `check-<m>-wasm-size.cjs`, `benchmark-<m>-wasm.cjs`; `package.json` `build:<m>-wasm`,
  `check:<m>-wasm-size`, `build:all-wasm` and `extraResources` → `wasm/<m>` **(2×)**;
  `check-wasm-cpu-contract.cjs`, `wasmArtifacts.ts`, `unitTestMachines.ts`, `headlessMachines.ts` +
  `HeadlessMachineFactory.ts`, `reverse/exportContract.ts`.
- State: `STATE_MACHINES` in `state-menus.ts` **and** `MachineStateCommands.ts` **(2×)**; `coreIdOfMachine`.
- Menus: `machine-menu-registry.ts` + `<m>-menus.ts` (drives, eject, write protect, tape, cartridge, SID
  model, joystick port swap, VDC/VIC view on the C128, RAM configuration on the VIC-20).
- Messaging: `MainToEmuProcessor.ts`/`EmuApi.ts` getters for each chip panel.
- Tests infrastructure: `test/vitest.setup.ts` `CORE_EXPORT`; `build/e2e-tests.ts` (`test/<m>-hw/**`).

## 2. ROM sets (decision D2)
- `src/common/commodore/cbmRomSets.json`: every ROM with part number, size, CRC32, SHA-1, the machines,
  models and roles that use it (hashes from the research pack; recomputed from good images where the pack
  says so, VIC20 OQ10, TED OQ8). A `test/machines/cbm-rom-sets.test.ts` checks the manifest's shape.
- The ROM images in `src/public/roms/commodore/` with `cbm-roms-readme.txt` (D2, COMMODORE_PLAN.md §0.2),
  in the installer through the existing ROM resources; a test checks each image against the manifest.
- `cbmRomFile(id)` in tests and tools; `npm run cbm-roms:check` checks the folder against the manifest.
- **Klive test ROMs** (one per machine, Klive's 6502 source in `src/public/commodore/test-roms/`, built by a
  script with Klive's assembler, image pinned by a test): reset/IRQ/NMI vectors, a frame-interrupt handler,
  a "test done" trap. They test a chip without the KERNAL in the way; real-ROM tests run in CI beside them.

## 3. The assembler (decision D10)
- **A new Klive 6502 assembler**, `src/main/m6502-compiler/`, built on `compiler-common` (the shared
  parser, expressions and fixups the Z80 assembler uses), written fresh (the old `m6510-compiler` is removed
  by D4).
  - Syntax and directives follow the Klive Z80 assembler where they apply (`.org`, `.defb`, `.defw`,
    `.include`, macros, `.if`, structs, `.model`), so a Klive user meets one language; 6502 mnemonics and
    addressing modes with the common `#`, `(zp,X)`, `(zp),Y` forms; undocumented opcodes behind an option
    with their usual names; zero-page optimisation of absolute operands with an override.
  - `.model C64 | VIC20 | C264 | C128` (`VALID_MODELS`, a new `CbmModelType` set beside
    `SpectrumModelTypes.ts`), choosing the default load address, the BASIC stub (`.basicstart` emits the
    `SYS` line; the address follows the model and RAM configuration) and the export formats.
  - Output: segments with load addresses, a list file, a symbol table, and source maps for the debugger
    (the same model the Z80 assembler feeds the IDE: breakpoints on lines, the disassembly's labels).
  - Language provider and completion data (`m6502-completion-data.ts`); the file type `.asm` in a
  Commodore project (no special extension needed: the project's machine decides), `.s` for ca65.
- **As built (2026-11-30): the assembler and its highlighter.** `src/main/m6502-compiler/`
  (`M6502TokenStream`, `M6502AsmParser`, `M6502Assembler`, `M6502Compiler`, `CbmModelTypes.ts`,
  `m6502-opcodes.ts`); `asm6502LanguageProvider` and the `.k6502.asm` file type (language `k6502-asm`;
  the machine-dependent `.asm` is still open). Decisions:
  - Every opcode has one canonical form (`nop` $EA, `sbc #` $E9, `anc #` $0B, `jam` $02, `nop #` $80,
    `nop zp` $04, `nop zp,x` $14, `nop abs` $0C, `nop abs,x` $1C); `lax #n` is $AB. Aliases in common
    use (`isb`, `dcm`, `asr`, `axs`, `xaa`, `lar`, `ahx`, `shs`, `sxa`, `sya`, `kil`, `hlt`, ...) assemble too.
  - Undocumented instructions are errors (M1005) unless `asm6502.undocumentedInstructions` is on (Settings ›
    Integrations › Assemblers; a project's value wins). `nop` and `sbc #n` assemble to the documented $EA and $E9, so they never need it.
  - Zero page when the address is known to be $00-$FF on reaching the line; a later symbol is absolute
    unless the mode has no absolute pair (`stx zp,y`, `(zp),y`), which then takes a range-checked fixup
    (`FixupType.ZeroPage`, M1006). `z:`/`a:` force the size, as in ca65.
  - `(expr)` at the start of an operand is indirect; `(expr)+1` and `(expr),x` are expressions (the
    parser looks ahead for the matching `)`); `[ ]` always groups.
  - `<expr`/`>expr` take the low/high byte of the whole expression that follows (the core's unary
    operators bind that way), so `#<addr+1` is the low byte of `addr+1`.
  - `jmp ($xxFF)` warns (M1007). Models get IDs from 101 so a 6502 `modelType` never reads as a Spectrum
    model; the default code address is the model's start of BASIC ($0801, $1001, $1001, $1C01).
  - `.basicstart` (Phase 7b): no argument; emits `10 SYS <the byte after the stub>` at the current address
    (`c64BasicStub` in `src/common/commodore/codePlacement.ts`, shared with Run).
  - Text (2026-12-22, the author's choice of functions over an `.encoding` pragma): `petscii()` and `scrcode()`
    (`m6502-functions.ts`, `src/common/commodore/petscii.ts`), through the core's `evalCpuFunction` hook. The
    printable characters' codes are the ones observed from ca65 2.19 (`a`-`z` $41-$5A, `A`-`Z` $C1-$DA). Plain
    strings stay ASCII. Not as ca65: `\r` and `\n` are both $0D, and codes from $7F up are kept.
  - Open: the machine-dependent `.asm`.
- **ca65/ld65 integration** (zlib) in `src/main/compiler-integration/` like the SjasmPlus integration: a
  user-installed cc65, project build settings, VICE-label (`-Ln`) and `--dbgfile` import so breakpoints and
  source mapping work on ca65 projects (EXISTING §6.1). KickAssembler, ACME and 64tass are follow-ups.
- **Label files:** import and export VICE label files (`al C:xxxx .name`), the de-facto exchange format.

## 4. Run, Debug, export (decision D11)
- `src/common/commodore/codePlacement.ts`: per machine and configuration, the BASIC start, the BASIC
  pointers to set after an injected load (C64 §9.5: $2B/$2C start, $2D/$2E, $2F, $31, $AE end; the
  VIC-20's, the Plus/4's and the C128's from their packs, confirmed by running each ROM), the keyboard
  buffer address and length (C64 $0277/$C6), and the rule for `RUN` vs `SYS <entry>`.
- **Run/Debug:** boot to the READY landmark (found by running the ROM; harness `bootToBasic` logic shared
  with the IDE), inject the segments, fix the pointers, type `RUN` or `SYS`; Debug stops at the entry point.
  One code path for Run, the CLI (`klive run --machine c64`) and unit tests.
- **As built (Phase 7b):** `src/common/commodore/codePlacement.ts` (`placeC64Code`): any RAM but the 6510's port
  ($0000-$0001); Run types `RUN` when the code starts with a BASIC program at $0801 (a `.basicstart` stub), else
  `SYS <entry>` (`.ent`, else the lowest segment); code in $0801-$9FFF moves $2D/$2F/$31/$AE past its end, code
  elsewhere leaves BASIC's pointers. The host's flow (`C64WasmV2Machine.getCodeInjectionFlow`): to the KERNAL's
  key wait ($E5CD), inject, type through the keyboard buffer, keep the PC; Debug arms the breakpoints for the
  whole run (no forced stop at the entry, as on the other machines). Tests: `test/c64-hw/run-inject.test.ts`,
  `test/c64/c64-code-placement.test.ts`, `test/m6502-assembler/m6502-basicstart.test.ts`.
- **Run from disk** (a project setting and a command): build a D64 with the program (`cbmdos.ts`), insert it
  in drive 8, type `LOAD"*",8,1` and `RUN`: the true drive does the loading.
- **Export:** PRG (all machines), D64, TAP (KERNAL format), CRT for the C64 (normal 8K/16K, from `.org $8000`
  segments), and VIC-20 `.prg` cartridges at $A000.
- **Load and Run** for dropped/opened `.prg`, `.p00`, `.t64` (extract), `.d64`/`.g64` (attach and `LOAD"*"`),
  `.tap` (attach and `LOAD`), `.crt` (attach and reset); `dropped-file-action.ts`, `src/main/open-file.ts`,
  `sniff-content-kind.ts`.

## 5. Debug formats and tools (EXISTING §6)
- VICE label files and cc65 `.dbg` import (§3).
- The disassembler's custom hooks per machine: KERNAL jump-table names as labels (names written by Klive
  from the Programmer's Reference Guide's documented API, never from a commented disassembly).
- A VICE binary-monitor server is a follow-up (COMMODORE_PLAN §8).

## 6. Panels (Debug activity, `restrictTo` the machine)
All on `@renderer/controls/data`, `ch` widths, row-size tokens (M1–M3), `--color-state-value`, i18n through
`t()`; any visual change records its rule in `dev/ai/ui-theming-intent-and-lessons.md`.
- **6502 CPU** (shared; CPU_NEUTRAL_DEBUGGING.md §3.3), with a CPU selector on multi-CPU machines.
- **VIC-II:** raster line/cycle, BA/AEC, display/idle, VC/RC/VMLI, border flip-flops, mode, bank and
  pointers, the 8 sprites (position, pointer, MC, DMA, expansion, colours), IRQ sources, the light pen.
- **CIA 1/2:** timers with mode and latch, ICR, TOD, SDR, ports with direction.
- **SID:** per voice frequency (Hz), pulse width, waveform, gate, ADSR and envelope phase/level, OSC3/ENV3,
  filter cutoff/resonance/routing, volume, the chip model.
- **Drive:** the drive CPU (through the CPU selector), VIA1/VIA2, head track/half-track, motor, LED, zone,
  SYNC, the byte under the head, the image and its write state.
- **VIC (VIC-20), TED, MMU, VDC** in their milestones.
- **Memory panel:** the CPU's view and each address space (RAM under ROM, colour RAM, the drive, the VDC
  RAM, C128 banks) through partitions and `bankSpace.ts` entries.
- **SysVars / BASIC listing:** BASIC V2/3.5/7.0 token tables (documented in the Programmer's Reference
  Guides) for a detokenised listing in `BasicPanel.tsx`; zero-page variables by their documented names.
- **Virtual keyboards** per machine from photographs (after design approval), colours as tokens.
- **Emulator status bar:** drive LED and track, tape counter and motor.

## 7. Documentation (each milestone)
- `docs/content/en/guides/machines/commodore-64.mdx` (and `vic-20`, `commodore-16-plus4`, `commodore-128`),
  screenshots from `guides-<m>.cjs` doc-shots recipes; `reference/machine-types.mdx`;
  `reference/m6502-assembler/` (the language); the Under the Hood articles
  (the VIC-II's badlines, the 1541's read logic) under `dev/ai/hardware-articles-guide.md`.
- Docs say the ROMs are included and carry Commodore's copyright, claiming no licence for them (D2); they
  never link to ROM downloads.
- `dev/plans/LANDING_PAGE_COMPETITIVE_ANALYSIS.md` (machine table) and `docs/landing/features.ts`
  (`since`); its claim that every shipped ROM is annotated is narrowed or kept true by annotating first (COMMODORE_PLAN.md §7).
- `AGENTS.md`: a "Commodore machines" section like the SAM's; `dev/ai/commodore.md` for decisions, as-built
  notes and open items.

## 8. i18n
Every new UI text through `t()` with an English entry and translator context in
`src/common/i18n/locales/en/`; `npm run i18n:keys`; no translations written by hand.

## 9. The work, in commits (Phase 7, accepted by the author on 2026-12-03)

Branch `dotneteer/c64-ide`. One commit per step, no changeset (D14: the C64's comes with M1 in Phase 8).
Decisions taken with the list (the author accepted the proposals):
- **D-7.1** The C64 is offered in New Project from 7c, still marked "(experimental)" (the machine stays
  experimental in the Machine menu and the Select Machine dialog until M1). This amends D14's 2026-12-03 note.
- **D-7.2** The template keeps the `.k6502.asm` extension; the machine-dependent `.asm` stays open.
- **D-7.3** Cartridge types in 7n: normal 8K/16K, Ultimax, Ocean, Magic Desk, EasyFlash (read only in 7n; written since
  2026-12-22, D-7.17).
- **D-7.4** ca65 (7o) comes after 7n; installing cc65 to test it needs the author's permission.
- **D-7.5** The virtual keyboard (7p) waits for an approved design (C64.md §5).
- **D-7.6** The machine guide and the assembler reference go to Phase 8 with M1; speed stays M1's gate.
- **D-7.7** (taken in 7d) The unit-test runner stays Z80-only: its test library (`TEST_A`, `TC_END`, ...) is Z80
  macros, and a 6502 one is a design of its own (a later step, after 7o). The C64 joins the headless machines
  and `klive run`; `klive test` names it among the machines it does not run on yet.
- **D-7.8** (taken in 7g) The history records the C64's CPU only. A stop the timeline cannot return to - the
  C64 inside an instruction, or drive 8 owing cycles (`c64GetPositionExact` 0: a drive breakpoint, a drive
  step) - ends the reverse-debugging timeline with a message (`TimelineMachine.reverseUnreachableStop`), once
  for a series of such stops. Exact positions for drive stops are a later step.
- **D-7.9** (taken in 7h) The C64's partitions are whole chips: the 64K of RAM, the BASIC, KERNAL and character
  ROMs and the colour RAM (`c64Partitions.ts`), each with its real size. The PLA maps 4K pages, not the IDE's 8K
  slots, so no slot names a partition (`getCurrentPartitions` is empty): the 64K view shows what the CPU reads,
  a partition's view shows the chip, and the ROM flags (the 64K strip's ROM bands) follow the read map
  (`c64GetReadMap`). Partition breakpoints are not offered (the machine has no ROM or bank feature).
  *Amended 2026-12-05 (`ROM_ANNOTATIONS.md` §3.4, Q1):* `getPartition(address)` names an address by BASIC (1) or
  the KERNAL (2) while the PLA maps that chip there, and nothing else, so the ROM annotations find the C64's ROM
  pages (`c64BankSpace`). `getCurrentPartitions` stays empty, and no slot is ever named after RAM: a RAM-named
  slot at $C000 would send a Memory-view write at $D000 into I/O.
- **D-7.10** (taken in 7h) The KERNAL's jump table (39 entries, the Programmer's Reference Guide's names, allowed
  by the annotation rule D4) is a fifth source of the shared resolver, "machine", after the ROM sidecars and
  under the **ROM labels** toggle. It names - whatever the PLA pages in (the C64 has no slot paging to
  judge by). In the 6502 editor a KERNAL completion is listed by name and inserts its address (`jsr `).
- **D-7.11** (taken in 7h) The Memory view's Chars column reads PETSCII in the power-on upper-case/graphics mode;
  graphics characters have no glyph (".", "graphics character" in the tooltip) rather than look-alike Unicode.
  The BASIC Listing view lists as LIST does (keywords outside quotes, after REM too; π is FFh); control codes
  inside quotes and bytes CCh-FEh are `` cells when codes are shown.
- **D-7.12** (taken in 7i) The chip panels read without side effects: a register as a read returns it, through the
  core's peek, so the panel never clears the VIC-II's collision latches. A sprite's pointer is the VIC-II's last
  p-access (what it fetched), not the byte in screen memory now. All eight sprites are listed always; one that is
  off recedes.
- **D-7.13** (taken in 7j) The two CIAs are one panel with a CIA 1 / CIA 2 selector, as a second CPU is a choice in
  the CPU panel; the interrupt line is named by the chip (IRQ, NMI). The SID panel shows frequencies in Hz from the
  machine's clock beside the register values.
- **D-7.14** (taken in 7k) Drive 8 is one panel, "1541 Drive": the disk (the image, write protect, the half-tracks
  written, the disk-change sequence), the head (motor, LED, track and half-track, the stepper phase, the density,
  the angle and the bit cell), the read logic (SYNC, the latched byte, BYTE READY, SOE, write mode), then **one VIA
  at a time** behind a VIA 1 / VIA 2 selector (VIA 2 first: the disk's). The drive's 6502 stays the CPU panel's.
  The status bar's drive state is the media strip's drive 8 card (motor, a red activity LED, the track), shown with
  "Show Media Information" like the other machines' drives; the C64's tape card comes with 7m. The motor and head
  sounds are Klive's own, synthesised from the drive's state (no recordings, so nothing is downloaded), and off by
  default (7k part 2).
- **D-7.15** (taken in 7l, the author's answers) One commit for the step. A dropped or opened `.prg`, `.p00` or `.t64`
  is injected as Run injects code (RAM at its load address, BASIC's pointers, then `RUN` or `SYS`), not loaded through
  the drive; a `.d64`/`.g64` goes into drive 8 and the C64 restarts and types `LOAD"*",8,1` and `RUN`. On another
  machine a C64 file is refused with a message, the machine is not switched. A `.tap` is left to 7m (on the C64 it
  gets the "no tape deck" message until then). Run from disk is a **project** setting, `c64.runFromDisk` in the
  project file's `settings` (Machine › Disks › Run from Disk), plus a command, `klive.rundisk`, that runs from disk
  once whatever the setting. A PRG is one block from the lowest address to the end of the highest segment, gaps
  zero-filled; a block that reaches $D000-$DFFF is refused for the PRG/D64 export and Run from disk (LOAD writes the
  I/O chips there, where Run's injection writes the RAM under them); plain Run is unchanged. Found on the way: the
  `saveWithProject` flag of a setting definition is not written to the project file (no setting used it), so the
  project setting goes through `applyProjectSettingAction`, as `sjasmp.*` and `export.sourceFolder` do; the store
  keeps a dotted key nested (`c64RunsFromDisk`).
- **D-7.16** (taken in 7m, the author's answers) Two commits: the core with its harness tests, then the IDE. The
  Datasette plays and records: a SAVE is recorded as TAP v1 from the write line and handed over as a new `.tap`
  through the "saved to tape" path the other machines use; an inserted tape is never changed. Inserting a tape holds
  PLAY (the sense line low) until it is ejected; Rewind goes back to the start. With an empty deck LOAD keeps
  asking for PLAY; Machine › Tape › Record holds RECORD & PLAY on a blank tape, and Eject releases it. The media
  strip's tape card shows the tape's time as m:ss (of the total) and a motor lamp. The export writes the KERNAL's
  format as the KERNAL's own SAVE writes it on Klive's core (measured, `tape-save.test.ts`: the leaders, the gap
  after the header, the layout; pulses of 384/528/696 cycles, which a v1 TAP holds exactly), which settles the
  pulse lengths the research left open: x64sc 3.9, its tape traps off, loads and runs both the export and a tape
  Klive recorded from SAVE (`dev/scripts/c64-tape-oracle.ts`, local only). The tape's and the recording's bytes are volatile (the host's medium, as the
  file behind a disk); the deck's mode, position and counter are machine state. Load and Run presses C= when KERNAL
  901227-03 waits after FOUND <name> (its loop at $E4E0-$E4EB), as a user does, instead of waiting out its ~12 s
  timeout; a LOAD typed by hand waits as on the real machine.
- **D-7.17** (taken in 7n, the author's answers) D-7.3's types only: normal 8K and 16K, Ultimax, Ocean, Magic Desk
  and EasyFlash read only (its 256 bytes of RAM at $DF00 included); Fun Play, C64GS/System 3 and the freezers are
  later steps. Inserting or removing a cartridge power-cycles the machine, so it boots at once. The `.crt` export
  takes its type from the segments ($8000-$9FFF 8K, with $A000-$BFFF 16K, $E000-$FFFF Ultimax); Run and Debug stay
  as they are (a `.crt` runs through File › Open File; running a build as a cartridge is a later step). Two
  commits: the core with its harness tests, then the IDE. The EasyFlash control bits (C64 §5.4 names them) are
  read as: bit 2 gives GAME to bit 0 (1 = low), else the boot jumper holds it low; bit 1 = 1 pulls EXROM low. A
  self-checking cartridge of each type passes on Klive's core and on x64sc 3.9 with its defaults
  (`dev/scripts/c64-cart-oracle.ts`, local only).
  *Run as cartridge (2026-12-22):* the project setting `c64.runAsCartridge` (Machine › Cartridge › Run as Cartridge)
  and the one-shot `klive.runcart`, as Run from disk has. The build's `.crt` export goes to
  `KliveExports/<project>-run.crt` and into the port of the stopped machine, and the run's flow is the power-on alone
  (`isC64CartridgeRun`), so breakpoints hold from the first instruction and the C64GS runs code too. The two settings
  exclude each other. A build nothing starts (no CBM80, or no Ultimax reset vector) is refused
  (`c64RunCartridgeFile`). A later Run without the cartridge takes a `-run.crt` out of the port.
  *EasyFlash writing (2026-12-22, the author's answer: saved automatically, as disks are):* the core has the two
  Am29F040B chips (`common/wasm/am29f040.c`, C64 §5.7), written in Ultimax mode, all 64 banks there whatever the file
  holds. ROML and ROMH are machine state now, not the host's medium: a state file carries the cartridge, detached from
  its file (D11). `C64CartPort.ts` publishes the dirty 8K banks once the flash stood still for half a second, and at a
  pause, a stop or a power-on; `EmulatorPanel` puts them into the media store's image, the main process into the `.crt`
  (`updateCrt`: only the written banks change, a new bank is added as a Flash packet). Before the cartridge leaves,
  main takes what is left (`takeC64CartridgeChanges`). Klive ships no EAPI and does not replace a cartridge's.
- **D-7.18** (taken in 7o, the author's answers) cc65 is installed on the author's Mac with Homebrew to develop and
  check 7o; CI never needs it: tests use committed ca65/ld65 output (`test/ca65/fixtures/`), regenerated by a
  script. Klive locates a user-installed cc65 (a Settings path, then PATH and Homebrew's folders, probed with
  `ca65 --version`), without a download. The setup is two rows in Settings › Integrations, not a dialog (the
  author's later answer): the cc65 folder in use and ca65's version, with Browse and Reset (back to finding it), and,
  for a C64 project, the project's linker configuration. A ca65 project's build root
  (`.s`) is built by `cl65 -t c64` with the target's `c64-asm.cfg` (a PRG at $0801), or a linker config the project
  names; Klive reads the binary, the `--dbgfile` debug info (lines, symbols) and the `-Ln` VICE labels, and Run,
  Debug and the exports work as for Klive's own assembler. Two commits: the compiler (running cl65, the readers,
  fixtures, tests), then the IDE (the Settings rows, the `.s` file type, a template, VICE label import, VICE
  label export `expc -f lbl`, the IDE check). VICE label files are imported per project: a C64 project lists them
  (`c64.labelFiles`), they load with it, refresh when a file changes and feed the symbol resolver as an imported
  source below the build's own labels; `vice-labels <file>` adds one. As built: ca65 and ld65 run one after the other (`-t c64 -g`, then
  `-C <config> --dbgfile -Ln ... c64.lib`), the same build cl65 makes, because cl65 always writes its object file
  beside the source; everything they write goes to a temporary folder. The `.dbg` file gives the segments (from the
  output files they name; a PRG's load address is not a segment), the lines (a macro's body maps to the line that
  invokes it) and the symbols (scopes joined with dots, `main.inner`; a cheap local under its symbol, `main.@loop`;
  the assembler's predefined `__C64__` left out); the `-Ln` file adds only labels the `.dbg` file lacks, without the
  linker's `__NAME__` values (sizes and offsets).
- **D-7.19** (taken in 7p, the author's answers) The virtual keyboard is the breadbin C64's (1982: dark brown
  character keys, lighter F1-F8 on the right), drawn from a photograph viewed in the browser (nothing downloaded)
  and approved as an HTML mockup before the component is written, as the SAM Coupé's was. The caps' front-face
  PETSCII graphics are drawn and clickable: the left glyph presses C= with the key, the right one SHIFT with the
  key. SHIFT LOCK toggles: one click holds the left SHIFT until the next, and the key is drawn pressed while
  latched. RESTORE drives /NMI (`C64_RESTORE_CODE`); colours are `--device-*-c64` tokens. The author approved the
  mockup (`.local/c64-wip/keyboard-mockup.html`): the legends and the glyphs come from the KERNAL's key tables
  ($EB81 normal, $EBC2 SHIFT, $EC03 C=) and the character ROM, and the colour names on 1-0 press CTRL with the key.
  At the review of the component the author asked for the Commodore logo on the C= key (drawn, not the text "C=")
  and upper-case legends on the function keys (F1-F8).
- **D-7.20** (taken in 7q, the author's answer) The C64's Machine menu had fourteen first-level items, over the menu
  redesign's thirteen (`test/main/app-menu-structure.test.ts`): the "Commodore 64" submenu held only the PAL delay
  line and the SID filter. The SID filter moved to Machine › Sound (the `soundItems` slot, `c64SoundRenderer`); the
  PAL delay line became the Settings row `c64PalBlend` (Machine page, "Commodore 64" group, `set:c64PalBlend`,
  which restarts the machine as the menu item did). The submenu is gone.

| Step | Content | Done when |
|---|---|---|
| 7a Debug host ✅ (core README "The debugger") | `executeMachineFrame` runs the shared host debug loop (`wasmDebugLoop.ts`) on the core: breakpoints (execution, memory, conditions), step into/over/out, call stack, stop report; `c64` in `debug-loop-equivalence` and the CPU contract check | equivalence passes for `c64`; a KERNAL breakpoint, stepping and the call stack work in the app |
| 7b Run/Debug/inject ✅ (§4 "As built") | `src/common/commodore/codePlacement.ts` (BASIC pointers, keyboard buffer, `RUN` vs `SYS`); inject shared by Run, Debug (stops at the entry) and tests; `.basicstart`; source-line breakpoints for `.k6502.asm`; `MF_INJECT_SUPPORT` | a `.k6502.asm` program runs and debugs from the IDE with a source-line breakpoint; core tests |
| 7c New Project ✅ | the "Commodore" family ("Commodore 64 (experimental)"), a template in `src/public/project-templates/c64/` (a `.basicstart` program printing two lines); completion data moved to 7h, beside the KERNAL labels (the Z80's is a full language service, `z80-providers.ts`) | a new C64 project is created, runs and debugs in the app (`dev/scripts/c64-ide-check.cjs`: the template runs; source breakpoint, step into/over/out, a KERNAL breakpoint) |
| 7d CLI and headless ✅ | `headlessMachines` + factory, `wasmArtifacts`, `klive run --machine c64` (a 6502's registers by their own names: a, x, y, s, p, pc); the core in `build:all-wasm` and `extraResources` → `wasm/commodore/c64` (§1, missing until now: a release build had no `c64.wasm`); unit tests deferred (D-7.7) | the CLI e2e runs a C64 program (`runc64`) |
| 7e State files ✅ | the core's state layout and volatile list (the whole sound output: the SID's analog filter and decimators, the audio buffer, the filter tables and host settings: T9a), `STATE_MACHINES` (2x); `coreIdOfMachine` needed nothing; a state's disk comes back detached (D11, `CbmDisks.afterStateLoad`). Found on the way: 7a's `c64FinishInstruction` ran past the frame's end and reset the audio buffer, so only ~1 frame in 6 had sound; the frame is now taken at the start of a run (`c64AudioTakeFrame`) | determinism and layout suites list `c64`; `test/c64-hw/state-files.test.ts`; save mid-LOAD and load in the app (`c64-ide-check.cjs` step 5) |
| 7f History, profile, reverse ✅ (core README "Execution history and the access profile") | `m6502-history.c` and the profile in `c64.c`; reverse stepping, the history panel's 6502 columns, the export's register columns (from Phase 2). As built: the history records the C64's CPU only (drive 8's with 7g); a record's context is the read map, its partitions one module (`c64Partitions.ts`); the timeline runs `c64ExecuteHostFrame` (a frame, then the instruction it ended in) and reads positions through `m6502HistoryExports` (`TimelineMachine.reversePositionExports`); the frame-completed flag is volatile. Found on the way: `CbmDisks` and the host's RAM writes (memory edits, the typed keyboard buffer, a disk's tracks) bypassed the journal; they now go through the live exports and `writeCoreBytes` | export contract, journal-replay determinism (fast and debug paths), the controller's reverse suite and debug recordings list `c64`; `test/c64-hw/history-profile.test.ts`; the benchmark unchanged; history and Step Back, Step Forward, Reverse Continue in the app (`c64-ide-check.cjs` 2b, 2c) |
| 7g `drive8` debugger ✅ (1/3 core, 2/3 TypeScript, 3/3 panels) | DRIVE_1541.md 6g5's design. As built, the core (1/3): indexed CPU exports, a stop table and access log per CPU, `c64SetDebugTarget`, exact drive stops (owed drive cycles run first), `c64GetPositionExact`. The TypeScript side (2/3): `BreakpointInfo.cpuIndex` and the `DRIVE8:` key (`bp-set drive8:$EBFF`, `-r`/`-w`/`-hit`/`-once`; no `-if`/`-log` yet: conditions read CPU 0); DebugSupport keeps another CPU's breakpoints in a store of their own (`cpuStore`), routed by `cpuIndex` and listed with the rest; the shared loop's `stopStore()` gives the step policy the debug target's store, so Step Into/Over/Out follow drive 8 when it is the target; the other CPU's stop (`c64GetStopCpu`, read right after each run) is decided by that CPU's breakpoints only; `getCpuState({ cpuIndex })`, `setRegisterValue(..., cpuIndex)`, `get/setDebugTarget`; D-7.8. The panels (3/3): the 6502 CPU, Memory and Disassembly panels have a CPU selector (`cpuChoices`, shown only for a machine with more than one CPU); the selector in the CPU panel sets the debug target; `getMemoryContents(..., { cpuIndex })` reads the drive's 64K side-effect free (`getCpuMemoryOf`, `c64DrivePeek`); the drive's views show none of the computer's labels, partitions, heat map or annotations, its memory is read-only, its gutter commands name `drive8:`, and its row menu has no Run to Here or graphics finder. Found in the app: a pause leaves the drive inside an instruction, its PC already past the operands, so a run with the drive as the target first finishes it (as `c64FinishInstruction` does for the C64), or a drive breakpoint at that PC stopped at once and Step Into only finished the instruction in flight; the Breakpoints panel disassembled the C64's bytes for a `DRIVE8:` breakpoint (each breakpoint is now sampled from its own CPU's memory); `em-sti` and the other steps report the debug target's PC. Known limit: a conditional C64 breakpoint while drive 8 is the target is evaluated by the core on the drive's registers | equivalence with drive breakpoints (`test/c64-hw/drive-debugger.test.ts`), the host (`drive-debug-host.test.ts`), keys, stores and `bp-set` (`test/commands/drive8-breakpoints.test.ts`); `test/renderer/cpu-choices.test.ts`, the controller and the message processor (`test/c64-hw/drive-step-controller.test.ts`); in the app, `c64-ide-check.cjs` 4b (a drive breakpoint stops at the drive's PC, the drive's listing and memory) |
| 7h Memory and labels ✅ | As built: the partitions (D-7.9: `getPartitionLabels`/`Descriptions`/`Info`, `getMemoryPartition` straight from the core's buffers, `writeMemoryPartition` for the RAM and the colour RAM, `getRomFlags` from the core's read map; I/O stays in the 64K view only, its registers have side effects); `PetsciiChars` (D-7.11); the BASIC V2 listing (`c64BasicListing.ts`, keywords in `common/commodore/basicV2Tokens.ts`, the View menu's BASIC Listing for the C64, read from the RAM partition); the KERNAL's names (D-7.10: `kernalJumpTable.ts`, the resolver's "machine" source, `machineLabels.ts`); 6502 completion (`m6502-providers.ts`: mnemonics with descriptions, the dotted pragmas and statements after ".", the directives after "#", functions, KERNAL entries, the build's symbols; descriptions through `t()`, `compiler.m6502.*`). Found in the app: the CPU panel showed drive 8's PC past the operands of the instruction a pause interrupted, an address a `drive8:` breakpoint never hits; it now shows that instruction's address (`c64GetCpuOpStart(1)`) | the partitions and ROM flags (`test/c64-hw/partitions.test.ts`); PETSCII against the ROMs' messages and typed £ ↑ ← (`petscii-chars.test.ts`); the keyword table against the BASIC ROM's own and the listing against LIST on the core (`basic-listing.test.ts`); every KERNAL entry is a JMP (`kernal-labels.test.ts`); the resolver (`test/annotations/symbolResolver.test.ts`); completion (`test/m6502-assembler/m6502-completion-provider.test.ts`); in the app, `c64-ide-check.cjs` 4c (the partition chips and the BASIC ROM's bytes, `jsr CHROUT` in `dis`, the BASIC Listing view, CHROUT completed) |
| 7i VIC-II panel ✅ | As built: the Debug activity's VIC-II panel (`C64VicPanel.tsx`, restricted to the C64): the beam (chip, frames, line, cycle, X, the raster compare; BA, AEC, badline), the display logic (display/idle, VC, VCBASE, RC, VMLI, the main and vertical border flip-flops), the mode ($D011/$D016 decoded, DEN, RSEL, CSEL, the scrolls), memory ($D018, the bank, screen, character base with the character ROM marked, bitmap), the colours as swatches, the eight sprites (one row each: X, Y, pointer, MC, the flag letters, the colour), the interrupts (EN/LAT per source, /IRQ, $D01E, $D01F) and the light pen; D-7.12. The state is `C64DebugState.ts` (`readC64VicDebugState`) over new core exports (`c64GetVicRegister`: `vic2Peek`, a read without its side effect, which `vic2Read` now calls; the counters; `c64GetVicFlags`; `c64GetSpritePointer`), through `getC64VicState` in the EmuApi | the state at READY and after a program sets up sprites and interrupts, the collision latch read twice (`test/c64-hw/vic-panel-state.test.ts`); in the app, `c64-ide-check.cjs` 4d (mode, bank and pointers, eight sprite rows, the frame count moving on); theming lessons: "A Chip Panel Reads Without Side Effects; A Unit That Is Off Recedes" |
| 7j CIA and SID panels ✅ | As built: the CIA panel (`C64CiaPanel.tsx`; D-7.13: one panel, a CIA 1 / CIA 2 selector): the chip model, the ports (PRA/PRB, DDRA/DDRB, the pins as a read sees them), both timers (counter, latch, CRA/CRB decoded: running, one-shot, PB6/PB7 output, toggle, what it counts), the interrupt sources (EN/LAT) and the /IRQ or /NMI line, the time of day and the alarm, the serial port. The SID panel (`C64SidPanel.tsx`): the chip, the volume, per voice the frequency (register and Hz), pulse width (and duty cycle), the control register and the waveforms, GATE/SYNC/RING/TEST, ADSR and the envelope's level and phase; the filter (cutoff, resonance, routing, LP/BP/HP, 3OFF); OSC3/ENV3. Both read without side effects (D-7.12) through new core exports `c64GetCiaField` and `c64GetSidField` (field numbers `C64_CIA_F`/`C64_SID_*_F` in `C64DebugState.ts`) | the KERNAL's CIA set-up at READY, the ICR latch read twice, the TOD text, a SID voice, the filter and the volume a program sets up (`test/c64-hw/cia-sid-panel-state.test.ts`); in the app, `c64-ide-check.cjs` 4e (CIA 1's timers and TOD, the selector to CIA 2, the SID's chip and voices) |
| 7k Drive panel, status bar ✅ (1/2 panel and strip, 2/2 sounds) | VIAs, head, motor, zone, SYNC; LED and track; motor and head sounds (off by default). As built (1/2, D-7.14): the "1541 Drive" panel (`C64DrivePanel.tsx`): the disk (image, IN, WP, the half-tracks written, the disk-change sequence), the head (MOTR, LED, TRK/HT, the stepper phase, DS, the angle, the bit cell of the half-track's bits), the read logic (SYNC, BRDY, the latched byte, SOE, WRT), and VIA 1 or VIA 2 by a selector (ports, T1 with its mode, T2, ACR/PCR decoded, SR and its mode, IFR/IER, IRQ, the handshake lines); core exports `c64GetViaField`/`c64GetDriveField` (the head's angle and bit cell brought to the drive's cycle in closed form, the lazy read logic untouched); the media strip's drive 8 card (`describeC64Media`): the motor lights the icon, a red LED (`--device-led-on`), the track, fed by the controller's `driveStatus` (`common/commodore/driveStatus.ts`, `SET_DRIVE_STATUS`); the card's insert and eject run the C64's own disk commands. As built (2/2): the motor and head sounds (`drive-sound.c`, Klive's own synthesis: a whir and hum while the motor runs, a tick per stepper phase change, a knock when the phase changes but the head cannot move), mixed into both of the C64's mixes per host sample; Machine › Disks › Drive Sounds (`MC_C64_DRIVE_SOUND`, off by default, live, saved with the configuration); the state is on the volatile list. Found on the way: READY finds the head on track 19 (power-on half-track 34, then the floating port's and the DOS's first phases), and LOAD runs the motor up before it steps to 18 and lights the LED | `test/c64-hw/drive-panel-state.test.ts` (READY, LOAD"$",8, a run that reads the panel every frame equals one that does not), `test/c64-hw/drive-sound.test.ts` (off by default, silent with the motor off, heard during LOAD, the run unchanged), `test/controls/SpectrumMedia*.test.*`; in the app, `c64-ide-check.cjs` 5b, 5c; a recording to listen to, `.local/c64-wip/drive-sounds.wav` (not committed) |
| 7l Disk workflow ✅ | export PRG and D64; Run from disk; drag-and-drop `.d64`/`.g64`; Disk Explorer for D64; Load and Run `.prg`/`.p00`/`.t64`. As built (D-7.15): `common/commodore/programFiles.ts` (the PRG image and its I/O refusal, the program disk, the `.prg`/`.pNN`/`.t64` readers, the Run-from-disk setting and option), `createFormattedD64` in `cbmdos.ts` (a disk as `NEW` formats it); the Export dialog offers `.prg`, `.d64` and HEX on the C64 (`renderer/appIde/utils/c64-code.ts`, `expc -f prg|d64`); Run from disk saves the D64 export as `KliveExports/<project>-run.d64`, puts it into drive 8 through the media store (`MainApi.insertC64Disk`, the strip shows it and the program's writes go to that file) and sets `c64RunFromDisk` on the injected code: the C64 writes nothing and types `LOAD"*",8,1` before Run's `RUN`/`SYS`; File › Open File and a drop route `.prg`/`.pNN`/`.t64` and `.d64`/`.g64` (`dropped-file-action.ts`, `open-file.ts`); the Disk Explorer opens a `.d64` (the 1541's tracks of 21-17 sectors, the image's error bytes as CRC errors, a CBM file's type as its kind; host files added as the File Manager copies them) | `test/c64/c64-program-files.test.ts` (PRG, I/O refusal, the program disk, the readers, the export and its dialog, the drop routing, the setting), `test/diskfs/disk-explorer-actions.test.ts` (the D64's layout and adding), `test/c64-hw/disk-workflow.test.ts` (the program disk through the true drive with `RUN` and `SYS`; Run from disk through the machine's flow); in the app, `c64-ide-check.cjs` 5d |
| 7m Tape ✅ (1/2 core, 2/2 IDE) | `cbm-tape.c` (sense, motor, read to FLAG), TAP load and export, tape counter, menu. As built (D-7.16), the core (1/2): the shared Datasette `common/wasm/cbm-tape.c` (TAP v0/v1 played to CIA 1's /FLAG, the sense line on the 6510's P4, the motor from P5; recording from P3 as TAP v1, pulse by pulse from rising edge to rising edge, a new revision at each motor stop) and `c64-tape.c`; the tape and recording buffers are volatile; `TapFile.ts` (the TAP reader and writer, the KERNAL format's decoder, `kernalTap`: the export as the KERNAL's own SAVE writes it on Klive). The IDE (2/2): `CbmTape.ts` (insert holds PLAY, Record, Eject, the status, a finished recording handed over as `SAVED_TO_TAPE`, `<name>.tap` in SavedFiles); fast load (25 machine frames per frame while the tape moves); Load and Run types `LOAD`/`RUN` and presses C= after FOUND; Machine › Tape (Insert, Load and Run, Rewind, Record to a Blank Tape, Eject, Fast Load); File › Open File and a drop put a `.tap` in the deck and load it; the media strip's Datasette card (the motor lamp in the drive LED's style, the counter m:ss / m:ss, `common/commodore/tapeStatus.ts`, `SET_TAPE_STATUS`); the Export dialog's `.tap` (`expc -f tap`) | `test/c64-hw/tape-load.test.ts` (PRESS PLAY on an empty deck, the export's BASIC and machine-code programs through the KERNAL, the counter, rewind, eject), `tape-save.test.ts` (a SAVE's recording, its layout, loaded again), `tape-host.test.ts` (Load and Run through the machine controller with fast load and C= after FOUND, real time, PLAY held at READY and the counter at the tape's end, Record and Eject in the host), `test/c64/tap-file.test.ts`, `test/c64/c64-program-files.test.ts` (the export and the dialog), `test/controls/SpectrumMedia.test.ts` (the status and the card); the oracle `dev/scripts/c64-tape-oracle.ts` (x64sc loads the export and a recorded tape, local only); in the app, `c64-ide-check.cjs` 5e |
| 7n Cartridges ✅ (1/2 core, 2/2 IDE) | `c64-cart.c`, `CrtFile.ts`, attach/reset, CRT export from `.org $8000` segments. As built (D-7.17), the core (1/2): `c64-cart.c` (normal 8K/16K/Ultimax, Ocean, Magic Desk, EasyFlash read only with its $DF00 RAM; GAME/EXROM into the PLA's maps, ROML/ROMH reads, I/O1/I/O2, the VIC's Ultimax fetches from ROMH; the ROM volatile, the registers machine state, cleared at power-on and RESET); `CrtFile.ts` (the CRT reader and writer, raw 8K/16K binaries, `placeCartridge`: where the core wants each chip); the harness's `insertCart`/`removeCart`. The IDE (2/2): the media id `c64Cartridge` (with the tape, now in the C64's `mediaIds`, so a rebuilt machine gets both back); `C64WasmV2Machine.applyCartridge`; `EmuApi.setC64CartridgeFile`/`ejectC64Cartridge` power-cycle a running machine (`restartWithMedia`, shared with the Timex DOCK); Machine › Cartridge (Insert/Change, Remove; `c64-cart-menus.ts`), restored at start-up; File › Open File and a drop put a `.crt` in and power the machine on with it; the media strip's third card (the `chip` icon, insert and eject); the Export dialog's `.crt` (`expc -f crt`, `c64CartridgeFile`: the segments at $8000-$9FFF, $A000-$BFFF and $E000-$FFFF as 8K chips, $FF-filled; anything else, or $A000 with Ultimax, is refused); refusals in the user's language (`common/commodore/crtProblems.ts`) | `test/c64-hw/cartridges.test.ts` (each type boots, its banking and lines, the Ultimax VIC fetch, the export's 8K, 16K and Ultimax CRTs booted as read back), `cartridge-host.test.ts` (the media store's cartridge through the host, power-cycle in and out), `test/c64/crt-file.test.ts` (the reader, writer, raw binaries, placement and the export's rules), `test/c64/c64-program-files.test.ts` (the dialog, `-f crt`, the drop routing), `test/controls/SpectrumMedia.test.ts` (the card); the oracle `dev/scripts/c64-cart-oracle.ts` (a self-checking cartridge of each type on Klive and x64sc 3.9, local only); in the app, `c64-ide-check.cjs` 5f |
| 7o ca65 ✅ (1/2 compiler, 2/2 IDE) | like the SjasmPlus integration; `.dbg` and VICE labels in, VICE labels out. As built (D-7.18), the compiler (1/2): `src/main/ca65-integration/` (`Ca65Compiler`, the `.dbg` reader, the message reader, `cc65-resolver.ts`), `common/commodore/viceLabels.ts`, fixtures `test/ca65/fixtures/` (`npm run ca65:fixtures`). The IDE (2/2): the `ca65` language (`.s`, `ca65LanguageProvider.ts`, mnemonics from the 6502 opcode table, every dotted word a control command), the `.s` file type (subType `ca65`, a build root: the IDE sends a build root's subType as its language, and without the entry no compiler was found, which only the IDE check showed), the template `project-templates/c64/ca65/` (`newp c64 <name> ca65`; its message is in lower case: ca65's C64 target turns strings into PETSCII, where lower-case letters print as the start-up set's capitals and upper-case ones as graphics); Settings › Integrations' `cc65` row (the folder in use and ca65's version, which main probes at startup and after Browse/Reset into the `cc65` app state: `cc65-main.ts`, `SET_CC65_INFO`; the setting keys in `ca65-config.ts`, free of Node imports for the shared Settings pages) and, for a C64 project (`c64Project` condition), the `ca65LinkerConfig` row (Browse keeps a file inside the project relative, Forget); VICE label import: `c64.labelFiles` (`importedLabels.ts`, `ImportedLabelsHost.tsx`), followed through a second `AnnotationFileWatcher` that accepts any absolute path (`MainApi.watchLabelFile`, `IdeApi.labelFileChanged`), the resolver's "imported" source after "build" (a row shows it in the build's style), C64 only; `vice-labels [<file>] [-r]` adds, removes, lists; VICE label export `expc -f lbl` and the dialog's "VICE labels (.lbl)" (`c64LabelFile`, the build's code labels sorted, `al C:XXXX .name`). Tests `test/ca65/` (`ca65-ide.test.ts`; `ca65-build.test.ts` builds the template where cc65 is installed), `c64/c64-program-files`; `dev/scripts/ca65-ide-check.cjs` | a ca65 project builds and debugs at source level |
| 7p Virtual keyboard ✅ | after design approval | in the app. As built (D-7.19): `C64Keyboard.tsx` (the breadbin layout: four rows, the space bar, F1-F8 on the right; `--device-*-c64` tokens sampled from Evan-Amos's photo; the Commodore logo on C=), picked by `KeyboardPanel.tsx`; the legends and the front-face graphics are generated from the ROMs (`dev/scripts/c64-key-legends.cjs` → `c64KeyLegends.generated.ts`: the KERNAL's tables at $EB81/$EBC2/$EC03, the character ROM's upper-case set); zones: the cap (the right button adds SHIFT), a shifted legend and the right graphic add SHIFT, the left graphic C=, a colour name CTRL; SHIFT LOCK latches the left SHIFT and is drawn pressed; RESTORE sends `C64_RESTORE_CODE` (/NMI). Tests: `test/c64/c64-key-legends.test.ts` (the generated file against the ROMs), `test/controls/C64Keyboard.test.tsx` (every key, no overlaps, the legends, each zone's keys, the latch, RESTORE); in the app, `dev/scripts/c64-keyboard-check.cjs` (a line typed and LISTed through the keyboard's zones); theming lessons: the three rules after "Two key colours on one keyboard" |
| 7q Close ✅ | the remaining cross-core suites, machine-select, menu structure, an app check for Run/Debug, the plan's rows, the slow tier | Phase 7's exit criteria. As built: the cross-core suites already listed `c64` (debug-loop equivalence, the 6502 CPU contract, export contract, journal replay, state layout and determinism, reverse, debug recordings) except the hardware sheet against the core, now added (`test/machines/hardware-specs-cores.test.ts`); machine-select already covered it. The menu structure test, given the C64, found fourteen first-level Machine items: D-7.20 moved the SID filter to Machine › Sound and the PAL delay line to a Settings row; the C64 is in the Audio Mixer, size-limit and translated-labels cases. The slow tier found `c64CartInsert`/`c64CartRemove` (7n) unclassified in the export contract: both journaled. Run/Debug in the app: `c64-ide-check.cjs`, 82 checks; the slow tier passes (3249 tests, 41 minutes, then the contract's two files rerun) |

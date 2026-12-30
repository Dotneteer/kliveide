# The VIC-20 (milestone M2, Phase 9)

**Status: closed on 2026-12-30: M2 is done** (accepted on 2026-12-29). The steps are §8; the
author accepted the decisions D-9.1 to D-9.10 (§9) as recommended on 2026-12-29.

Part of `COMMODORE_PLAN.md`. Research: `dev/research/commodore/VIC20.md` (cited as VIC20 §n, its open questions as
VIC20 OQn) and `DRIVE_1541.md`. §1-§7 are the design of 2026-11-23, brought up to date with the C64 as built;
§8-§11 are the implementation plan. Read `dev/ai/commodore.md` and the two core READMEs (`c64/wasm/README.md`,
`common/wasm/README.md`) before starting.

The simplest of the four machines: the VIC chip uses its own half of every cycle and never stalls the
CPU (VIC20 §9), so the core reuses the 6502, the VIA, the IEC bus, the 1540/1541, the tape module and the
debugger work of M1 almost unchanged.

## 1. Files
The layout follows the C64 as built (one machine class, no separate host or typer):
```
src/emu/machines/commodore/
  common/wasm/drive8-host.h     drive 8's place in a core, with drive8-exports.c, -debug.c, -coverage.c (step 9b)
  CbmMachineBase.ts             what the C64's machine class has that is not the C64's (step 9b)
  vic20/
    Vic20WasmV2Machine.ts, vic20Profiles.ts, vic20MachineInfo.ts, vic20Palette.ts,
    Vic20KeyCode.ts, Vic20KeyMappings.ts, Vic20DebugState.ts, Vic20SysVars.ts, Vic20CartPort.ts
    wasm/Vic20WasmLoader.ts, README.md
    wasm/vic20/vic20.c          the TU (m6502 NMOS, two VIAs, iec, drive1541, cbm-tape)
    wasm/vic20/vic6561.c        video of the 6560/6561
    wasm/vic20/vic20-audio.c    its sound and the way to the host's rate
    wasm/vic20/vic20-memory.c   RAM blocks, ROMs, cartridge areas, what the VIC sees
    wasm/vic20/vic20-input.c    the keyboard and the VIAs' pins
src/common/commodore/           vic20Partitions.ts, vic20CodePlacement.ts
```

## 2. Models and configuration (VIC20 §1, §3)
- Profiles `vic20-pal` (6561, 1 108 405 Hz, 71 x 312 cycles) and `vic20-ntsc` (6560, 1 022 727 Hz, 65 x 261).
  The VIC-1001 is a model of its own, not an option of the NTSC one (D-9.1): it differs only in its two ROMs.
- `MC_VIC20_RAM` (machine config, not a model): any combination of 3K ($0400), BLK1, BLK2, BLK3, BLK5,
  with presets "unexpanded", "+3K", "+8K", "+16K", "+24K", "+32K (+BLK5)". BLK5 write protect as an option
  (VIC20 OQ6). The configuration is part of the machine identity for state files and Run (VIC20 §9 item 4).
- The VIC sees only internal RAM and the character ROM; **expansion RAM, including the 3K block, is
  invisible to it** (the majority view, VIC20 §10; floooh disagrees): one constant.

## 3. The VIC 6560/6561 (VIC20 §2)
- **Master tick = one CPU cycle**; the VIC does one fetch per half cycle (matrix, then character) and emits
  4 dots per cycle (one character every two cycles).
- Screen origin/size registers, 8×8 and 8×16 characters, multicolour, reverse, auxiliary colour, the
  colour RAM nibble (upper nibble from the VIC's last fetch: open bus, VIC20 §9 item 5), interlace (NTSC), the
  raster register, the light pen, POT X/Y (VIC20 OQ4).
- Sync and blanking positions per model are constants (VIC20 OQ1: the MAME rewrite and Lance Ewing's
  die-shot schematic as references, the latter's licence first, OQ14).
- **Sound:** three square voices as shift registers (viznut's model) and the noise voice as the 16-bit
  shift register worked out from the die (VIC20 §2); the counter reload and noise clock disagreements
  (VIC20 §10) as constants. **CLK's noise table is not ported** (it is marked as taken from VICE).
- Palette: Klive's own (D15).

## 4. VIAs, input, tape, cartridges (VIC20 §4–§7)
- VIA1 ($9110): RESTORE → NMI, joystick bits, serial bus lines, tape motor/sense; VIA2 ($9120): keyboard
  matrix, joystick right, tape read on CA1, the jiffy IRQ from T1. The `$9000–$93FF` mirror decode as VICE's
  `via_mapping` and `vic_9000test` observe (VIC20 OQ8).
- IEC through `iec.c` with the VIC-20's inversions; the SRQ wiring (VIC20 OQ7).
- Tape through `cbm-tape.c` (VIC20 OQ9: one module if the pulse widths fit).
- Cartridges: `.prg` with load address $A000 (and the others for BLK1–3), raw binaries, VICE `.crt` for
  the VIC-20 (type IDs from VICE's documentation, facts only, VIC20 OQ12). Mega-Cart/Final Expansion are
  follow-ups.

## 5. Run and loading (VIC20 §6–§7, §9.6)
`src/common/commodore/vic20CodePlacement.ts` holds the VIC-20's rules; what it shares with the C64's
`codePlacement.ts` (`isBasicProgram`, the `SYS` stub, the pointer bytes) moves to a common module. BASIC start
$1001 unexpanded, $0401 with 3K only, $1201 with 8K or more (VIC20 OQ5 for 3K + BLK1), the screen moving
to $1000 when BLK1+ is fitted; inject after the READY landmark, fix the BASIC pointers, type `RUN` through
the keyboard buffer (the C64's addresses, confirmed on the running ROM in 9k, VIC20 OQ11).

## 6. Tests
- Harness `test/harness/vic20/` (`bootToBasic(model, ram)`, the Klive test ROM bare machine); `test/vic20-hw/`:
  memory per RAM configuration, the $9000 decode, VIC timing and fetch, sound, VIAs, input, tape, cartridges.
- VICE testprogs `VIC20/` (fetched; pass lists beside the core, as the C64's); a 1541 fast loader. §10 says what
  they cover and what they do not.
- Oracle: VICE xvic 3.9, installed on the author's Mac.

## 7. Open questions (one constant each)
| # | Question | Default | Research |
|---|---|---|---|
| V1 | Sync/blanking/burst positions | **answered in 9e as far as a program can see**: fetches and comparisons to the cycle, from real dumps; sync and blanking are not modelled | VIC20 OQ1 |
| V2 | 3K block visible to the VIC | no | VIC20 §10 |
| V3 | Voice counter reload, noise clock | **answered in 9f**: reload is value + 1, so $7F counts 128 steps; the noise steps every 2 cycles times its period | VIC20 §10 |
| V4 | `$9000–$93FF` decode | **answered in 9e**: A8 = A9 = 0 the VIC, A4 VIA1, A5 VIA2, independently | VIC20 OQ8 |
| V5 | POT timing | **answered in 9g as far as the sources go**: a measurement takes 512 cycles (`paddlescope`); its halves are taken from the SID, its start is not known | VIC20 OQ4 |
| V6 | KERNAL VIC init and jiffy latch per region | **answered in 9c**: PAL $0C/$26, latch $4826; NTSC $05/$19, latch $4289 | VIC20 OQ3 |
| V7 | NTSC raster offset and the late change on line 0 | **answered in 9e**: the vertical reset comes 33 cycles into line 261, so line 0 has 32 | VIC20 §2.3, §10 item 5 |
| V8 | Serial SRQ on the VIC-20 | not connected | VIC20 OQ7 |
| V9 | Power-on RAM pattern | $FF at even addresses, $00 at odd ones, the commonest in `raminitpattern`'s dumps (9c) | VIC20 §8.4 |
| V10 | Pixel delay, and when a `$900E`/`$900F` write shows | **answered in 9e**: 11 dots from the matrix fetch; a write shows at once, `$900F` bit 3 two dots later | VIC20 §2.4 |

---

## 8. Steps

One commit per step, tests with each. As on the C64 (D14), no changeset until the last step, which carries M2's
`feature` changeset. Until then the registry entry is marked `experimental`.

The order puts the refactoring first, so the C64's tests judge it before the VIC-20 depends on it, and brings the
machine into the IDE early (9d), so everything after can be seen running.

| Step | Content | Done when |
|---|---|---|
| **9a ROMs and test material** ✅ | The ROMs of D-9.1 into `src/public/roms/commodore/`, `cbmRomSets.json` and `cbm-roms-readme.txt`; the 1541 DOS entry gains `vic20` in `machines`. `cbm-tests:fetch -- vice` also takes `VIC20/` without photos (4 MB), `interrupts/irqnmi/` and `testbench/xvic-testlist.txt` with its published results. | `cbm-roms:check` and the ROM tests pass; the material is fetched at the commit already pinned |
| **9b Shared parts out of the C64** ✅ | No VIC-20 code. **C:** drive 8's block in `c64.c` (disk exports, the debugger's stop table and access log, coverage, the lazy drain, the panel's fields) becomes `common/wasm/drive8-host.c`, with the machine's export prefix as a macro, as `m6502-cpu-exports.c` does it. **TypeScript:** `CbmMachineBase.ts` takes history, profile, the two-CPU debug host, disks, tape, state files, the keyboard buffer and queued keys. `CbmDisks.ts` and `CbmTape.ts` read neutral names that each loader maps to its core's (`c64Disk*`, `c64Tape*`). The drive panel, the media strip's drive and tape cards and drive 8's bank space stop naming the C64. | Every C64 and drive test passes unchanged; `c64.wasm` is byte-identical, or the difference is explained and `fast-paths` and `drive-lazy` pass; the benchmark is still 10x |
| **9c Core skeleton** ✅ | `vic20.c`: the master tick, the memory map with every RAM block, both VIAs, the keyboard matrix, RESTORE on VIA1's CA1, the VIC's text picture on the real cycle table, frame loop, CPU exports. Build, size-check and benchmark scripts; the harness `test/harness/vic20/` with `bootToBasic(model, ram)`; Klive's test ROM. | READY on both KERNALs in every RAM configuration, with the free bytes BASIC prints checked; V6 and VIC20 OQ5 answered from the running ROM |
| **9d The machine in the IDE** ✅ | `MI_VIC20`, the registry entry (experimental), `Vic20WasmV2Machine`, the loader, the positional keyboard, the palette (D15: computed from luma and phase, not from any emulator's table), the TV window, `build:all-wasm` and `extraResources`, the RAM menu (D-9.2). | Typing BASIC in the running app, on PAL and NTSC, unexpanded and with 8K |
| **9e The VIC exact** ✅ | Fetch timing and open bus (the colour RAM's upper nibble too), 8x16 characters, multicolour, reverse, register writes in mid-line with V10's delay, the raster register (V7), interlace, the `$9000-$93FF` decode (V4), the light pen. | The `VIC20/` entries for the VIC, the mapping and open bus pass; the reference pictures of D-9.6 match; pass and known lists recorded |
| **9f Sound** ✅ | The three shift-register voices and the noise LFSR (V3), volume and its clicks, band-limiting to the host's rate, four mixer channels. | Klive's test programs measured against xvic's recordings within pinned tolerances, as `sid-oracle.ts` does; the 16 waveforms of VIC20 §2.7 |
| **9g Input** ✅ | The single control port: joystick across VIA1 and VIA2 (right shares PB7 with the keyboard), two paddles (V5), the light pen from the host mouse; Machine › Input. | `test/vic20-hw/input.test.ts`; `paddlescope` and `joystick` probes agree with xvic |
| **9h Drive 8** ✅ | The IEC lines on VIA1 and VIA2 with their inversions; the drive's rate against this clock (PAL 16 000 000 / 17 734 475 drive cycles per host cycle, NTSC 14 000 000 / 14 318 181); `CbmDisks`, the Disks menu, the panel, `drive8:` breakpoints. | LOAD, SAVE and the directory through the real DOS; the written D64 equals xvic's after the same commands; Klive's own fast loader ported to the VIC-20 |
| **9i Tape and cartridges** ✅ | The Datasette on VIA1 CA2/PA6 and VIA2 CA1/PB3, TAP with the VIC-20's platform byte, the KERNAL's pulse widths measured (VIC20 OQ9). Cartridges: `.crt` of VICE's `VIC20 CARTRIDGE` kind, raw images, `.prg` at a block's address (D-9.4). | SAVE then LOAD; a tape saved by Klive loads in xvic and the other way round; the testbench's own `.crt` files run; an autostart image boots |
| **9j Debugger, history, state** ✅ | The shared debug loop, the 6502 history with this machine's partitions, profile, reverse debugging, state files. The RAM configuration and cartridge are part of the state's identity. | `vic20` is in every cross-core suite the C64 is in, with equivalence proven for both CPUs |
| **9k Run, Debug, export, projects** ✅ | `vic20CodePlacement.ts` (D-9.3), `.basicstart` and `.model VIC20`, `.prg`/`.d64`/`.tap`/`.crt` export, Run from disk and as a cartridge, opening `.prg` and the media files (D-9.5), the New Project template, `klive run --machine vic20`. | A new project runs and stops at a source breakpoint in each RAM configuration; the CLI e2e |
| **9l Panels and listings** ✅ | The VIC panel (beam, geometry, matrix and character addresses, colours, voices, light pen, paddles) and a VIA panel shared with the drive's view, memory partitions, BASIC listing at the three start addresses, KERNAL names checked against this ROM, system variables, the VIC-20 virtual keyboard from its own ROM's tables. | Panels agree with the core's registers after boot; every key types what its cap shows |
| **9m ca65** ✅ | The compiler's target from the project's machine (`-t vic20`, `vic20.lib`). cc65 has no `vic20-asm.cfg` (2026-12-29, the author's Homebrew install), so Klive brings its own small linker configuration per BASIC start. | The template builds, runs and debugs; fixtures from the installed cc65 |
| **9n Close and ship M2** ✅ | The speed gate (10x with the drive, COMMODORE_PLAN.md §4.1), the hardware sheets, machine guide with generated screenshots, assembler reference page, machine types, landing feature, `dev/ai/commodore.md`, AGENTS.md, the competitive analysis's tables, `vic20-ide-check.cjs` in the built app, `experimental` dropped, the changeset. | Every gate of COMMODORE_PLAN.md §4.1, the slow tier and its 8-minute budget included |

As built:
- **9a** (2026-12-29): the six ROMs, copied from the author's VICE 3.9 and checked against the research pack's CRC-32s and
  SHA-1s. A ROM's annotation page kind came from its role alone, so the VIC-20's BASIC would have been listed as the C64's
  at $A000: `romIdentity.ts` now gives a kind only to ROMs the C64 uses, until the VIC-20's are annotated (D-9.9). The
  fetch brings every program the xvic list runs by itself, but for the three RAM-cartridge ones §10 leaves out.
- **9b** (2026-12-29, pull request 1839, on master): drive 8's block is a header, `drive8-host.h`, and three files a core
  includes at fixed places (`drive8-exports.c`, `drive8-debug.c`, `drive8-coverage.c`), not one `drive8-host.c`: the drive
  has to be declared before the core's bus and its debugger comes after the core's cycle. The core names itself with
  `CBM_CORE_PREFIX`; on the host, `cbmCore.ts` finds the prefix from the exports.
- **9c** (2026-12-29): READY on all three KERNALs; the PAL one in all 32 combinations of the RAM blocks, the others in the
  six presets. Free bytes 3583, 6655, 11775, 19967, 28159. V6 is answered above. VIC20 OQ5: with 3K and BLK1 both fitted
  BASIC takes BLK1's layout ($1201, screen $1000) and leaves the 3K unused. The keyboard matrix was not in the research
  pack: it was read from the running KERNAL (VIC20 §4.5). The serial lines and drive 8 are wired already, because
  `drive8-host.h` needs them; 9h proves them. Klive's test ROM moved to `test/harness/commodore/`, shared with the C64.
  132 KB; 26x real time with the drive, without sound. The loader comes with the machine class in 9d, which also adds the
  core to `build:all-wasm` and to `wasm-shared-m6502-cpu-contract.test.ts`.
- **9d** (2026-12-29): typing BASIC checked in the running app by `dev/scripts/vic20-ide-check.cjs` (PAL and NTSC, unexpanded
  and with 8K), the pictures by eye. The registry entry says only what works: no drive, tape, sound, joystick, history or
  Run, each added by its step; the host creates no `CbmTape` on a model without a Datasette, so the core needs no tape
  exports before 9i. `MC_VIC20_RAM` is the core's block mask, so a project may fit any combination. RAM Expansion was
  a first-level submenu until 9i. The palette's facts are VIC20 §8.6; the conversion to RGB is
  shared with the C64 (`cbmColour.ts`). The TV window has equal borders around the text: 224 x 272 on PAL, 208 x 224 on NTSC.
  `project-templates/vic20/default` exists because every registered machine must ship one; a test runs its program, and Run
  refuses it until 9k. The virtual keyboard came with 9l.
- **9e** (2026-12-29): the VIC's timing comes from the dumps of real chips: raster register, bus and light pen match all six
  split-tests dumps, and the six interlace scans, byte for byte, but for the idle bus, where two of the four chips differ from
  the other two (the core's README, "The idle bus"). What a mid-line write does comes from xvic 3.9, run on Klive's own probes:
  54 of them and 19 `vic6561/` pictures match dot for dot. In two places a real machine's report beats xvic (§11's rule): a line too
  wide to finish, and a window that reaches past the frame. Not modelled: the jumps `vic_9000test` reports at three values of
  `$9000`. **The author's check of the reference pictures by eye (D-9.6) is still open.**
  Of xvic's 74 automatic entries 58 pass, 7 need a cartridge or hardware Klive lacks, and **9 fail**: `via_sr` in the
  modes that shift by timer 2 (8) and `via_T2wrap2a`. They need a change in the shared `via6522.c`, which the 1540/1541 uses
  too, so it goes with 9h's drive tests. The light pen's line has a core export; the mouse drives it in 9g. An interlaced
  picture ran 0.6% fast until 9f.
- **9f** (2026-12-29): Klive's 20 sound cases (three pitch ranges, noise, the 16 waveforms, volume, chords; PAL and NTSC) are
  measured against xvic 3.9's recordings of the same ROMs: changes within 5 cycles, swing within 1.3 dB, loudness within
  0.6 dB; the tolerances pinned are a little wider. xvic records no sound in warp mode. In two places Klive follows the die-shot
  model, not xvic: a voice switched off runs its ring empty, and a new pitch waits for the counter's reload (the core's
  README, "Sound"). The controller now reads the frame's length before every wait, so an interlaced field keeps its own
  pace. The registry needed `MF_AUDIO_MIXER`; only the app check found it missing. Drive 8's sounds are mixed in (tested in 9h). **The author's listening check is open**: `.local/vic20-oracle/sound/` has each case from xvic and from Klive.
- **9g** (2026-12-29): Machine › Input › Control Port plugs in a joystick (the default), paddles, a light pen or nothing, live and
  saved. The host's left joystick plays; the captured mouse turns the paddles, as on the C64. The light pen needs a place, not
  movement, so it follows the pointer over the screen without a capture (`IHostLightPenMachine`, `useEmulatorLightPen.ts`); its switch, the
  left button, is on the up line, which is one of several wirings pens had. xvic's VIAs read the same in eight joystick
  positions on PAL and NTSC, `joystick` shows the same screens, and `paddlescope` the same samples at the paddles' two ends. **Not
  compared:** paddle values in between and xvic's light pens, which follow a mouse that a run without a window has not. The
  C64's and the VIC-20's input menus share `cbm-input-items.ts`.
- **9h** (2026-12-29): LOAD, SAVE and the directory work through the real DOS on PAL and NTSC, and three sessions leave byte for
  byte the D64 xvic leaves. The nine failing VIA programs pass: T2's low byte is itself the shift clock, and an access of SR
  does not restart a byte in progress. `via6522.c` is shared, so the 1541's own programs were run again and still pass. Klive's
  fast loader reads at exactly one offset per machine (`host-vic20.k6502.asm`), which pins the drive's rate. **The KERNAL hangs if
  it calls the drive in the first 20 frames after READY**, on xvic too, so the core keeps it and Load and Run waits for the
  drive; Run from disk (9k) must go the same way. Load and Run types `LOAD"*",8` without `,1`, because BASIC's start depends on
  the RAM. The disk menu is `cbm-disk-menus.ts` for both machines, and `cbm-disk-ide-check.cjs vic20` checks the running app.
- **9i** (2026-12-29): SAVE and LOAD work on all three KERNALs, and `vic20-tape-oracle.ts` exchanges a tape with xvic both ways on
  PAL and NTSC. OQ9: the pulses are 354, 505 and 672 cycles, the leaders and the format are the C64's, and there is no wait for a key at
  FOUND (VIC20 §5). **One difference from xvic's recording:** after a block's second copy the KERNAL turns the motor off and
  writes the end marker and 78 shorts for 29 262 cycles before it turns it on again. xvic keeps them, as a coasting motor would;
  Klive's deck stops at once and drops them. No loader seen needs them. *Open:* a measured run-down time of a real
  C2N, before the shared deck (and the C64) models one. Cartridges: `.crt`, raw images whose address comes from the
  file's name ("-6000", ".a0", else $A000), and `.prg`; a small ROM repeats through its block, and a cartridge wins over RAM. *Not now:*
  a game split into two files ("-2000" and "-a000") is not put together; a `.crt` holds both. The four `mountcrt:` entries pass,
  so xvic's list is at 71 of 74. RAM Expansion moved to Settings › Machine, as §11 foresaw: Tape and Cartridge filled the Machine menu.
- **9j** (2026-12-29): the core already had the shared parts, so the step gave the IDE this machine's side: the history's context, the
  profile's layout, the features, the reverse-debugging export contract and the state files. `vic20` is in every cross-core suite the C64 is in
  and passed them with no change to the core; the in-core debug loop equals the instruction-by-instruction run on both CPUs. A state file's
  RAM expansion is the machine's configuration, so loading it fits the RAM again; the cartridge travels in the image, and a hard
  reset now keeps the one a state brought (it took the media store's before). Two machines are compared without the C stack
  (`machineImage`): state files keep its stale bytes, which differ after a debug run. The app check found the history's address
  column too narrow for `KERNAL`, on the C64 too; it now follows the machine's labels.
- **9k** (2026-12-29): a project stops at a source breakpoint in all six RAM presets, injected, from disk and as a cartridge, in the
  running app; `klive run` runs one on PAL, NTSC and with 8K. The rules for where BASIC starts and ends are checked against the KERNAL in all 32
  combinations of blocks, and the pointers and the keyboard buffer are the C64's (OQ11). The parts both machines share are
  `basicProgram.ts` (the stub, the pointers), the flow in `CbmMachineBase`, `cbm-code.ts` (a build's machine and its exports) and
  `cbm-run-items.ts` (the two menu items); each machine has only its placement rules and its refusals. The settings are `vic20.runFromDisk` and
  `vic20.runAsCartridge`. An export is for the smallest expansion the code runs with, not the machine that runs; xvic 3.9 starts
  Klive's `.prg`, `.d64` and `.tap` at all three BASIC starts and its `.crt` (`vic20-export-oracle.ts`). Opening a `.prg` keeps the RAM when the
  program runs with it, else fits the smallest preset; one at $A000 goes into the port. Run refuses while an autostart
  cartridge is in the port, since BASIC never starts then. **The user's docs wait for 9n**, with the changeset.
- **9l** (2026-12-29): the author approved the keyboard's screenshot (D-9.8) by starting 9m. The VIC's and the VIAs' panels read the core through
  `vic20GetVicField` and `vic20GetMachineViaField`, which change nothing; tests compare them with the registers after boot. The VIA's rows
  are the drive's (`CbmViaSections.tsx`). The KERNAL's 36 jump-table names are proved on the vectors RESTOR copies, the BASIC listing at all
  three starts, the partitions against the CPU's view. The system variables are the C64's minus the processor port's and
  plus the VIC-20's own; the Programmer's Reference Guide gives no names, so they are the C64 guide's where the meaning is the same, and the
  ROM uses all but four of them the same way (`sysvars.test.ts` names the four).
  The virtual keyboard is the C64's component (`CbmKeyboard.tsx`, `cbmKeyboardLayout.ts`) with the VIC-20's key codes, legends and colours
  (sampled from Evan-Amos's photo). `virtual-keyboard.test.ts` clicks every printed mark on the PAL, NTSC and Japanese machines and checks what the
  KERNAL types; a graphic is compared with what the screen then shows. The VIC-1001 has its own legends: ¥ for £, the graphics of its KERNAL,
  and no RVS ON on 9, because its KERNAL has reverse on at CTRL and R. The kana of the real VIC-1001's caps are not drawn.
- **9m** (2026-12-29): `ca65-target.ts` gives ca65's target, library and linker configuration for the project's machine; any machine but
  the VIC-20 still builds for the C64. The VIC-20's configuration is written into the build's temporary folder from the RAM fitted: from where
  BASIC starts to the end of its memory, so one source runs in every RAM configuration, as the template (`vic20/ca65`) shows. A project's own
  configuration still wins. The command line now passes the machine's configuration to the compiler, which only had its ids. The
  Settings row and the imported VICE labels (`c64.labelFiles`, whose name stays) apply to the VIC-20 too. Fixtures `vic20-1001`, `-0401` and `-1201`
  hold ld65's output with the configuration Klive writes, and run on the core. The user docs came with 9n.
- **9n** (2026-12-30): the guide, the development page and the programs on it are checked on the core (`docs-examples.test.ts`), which also proves
  that RUN/STOP with RESTORE ends a wait for a drive that was not ready. The speed gate: 19x with drive 8. The landing page lists the
  machine from 0.73.0; it has no feature section of its own, because the page shows five and the C64's is one of them.

**Open after M2.** The author's checks of the 9e reference pictures (D-9.6) and the 9f recordings; the paddles by hand in the running app; a
real C2N's run-down time (9i); a RAM expansion chosen in Settings leaves the machine stopped, though its text says "restarts", as the other
Settings › Machine rows do; the ROMs' annotations (D-9.9).

**What depends on what.** 9b needs nothing. 9c needs 9a. 9d needs 9b and 9c. 9e, 9f, 9g, 9h and 9i are independent of each
other after 9d, but all of them touch `vic20.c`, so they go one at a time. 9j needs 9h (the second CPU). 9k needs 9j; its
disk, tape and cartridge parts need 9h and 9i. 9l needs 9e to 9h. 9m needs 9k.

---

## 9. Decisions (accepted as recommended by the project author on 2026-12-29)

- **D-9.1 Models and ROMs.** *Recommendation:* three models: VIC-20 PAL (default), VIC-20 NTSC and VIC-1001. ROMs: BASIC
  901486-01, the KERNALs 901486-07 (PAL), -06 (NTSC) and -02 (Japan), the character ROMs 901460-03 and -02 (Japan). They
  fall under D2 (bundled, no licence claimed). The author's VICE 3.9 has all six; their SHA-1s match the research
  pack's (checked 2026-12-29, which answers VIC20 OQ10's first half). *Not now:* the Swedish/Finnish ROMs.
- **D-9.2 RAM expansion.** *Recommendation:* a machine setting, not more models: Settings › Machine (a menu until 9i) offers none, 3K, 8K,
  16K, 24K and "all" (3K + 24K + BLK5). The core takes any combination of blocks; only the presets are in the menu. A
  change restarts the machine. Default: none, as sold.
- **D-9.3 Code that needs RAM the machine lacks.** *Recommendation:* Run refuses and names the preset that would fit; it
  never changes the machine by itself. `.basicstart` keeps `.model VIC20`'s $1001 unless the source says `.org $0401` or
  `.org $1201`, so a build does not depend on what is running. Run also refuses a BASIC stub whose address is not
  where the fitted RAM puts BASIC. *Alternative:* Run fits the RAM the code needs.
- **D-9.4 Cartridges.** *Recommendation:* generic ROM cartridges in BLK1, 2, 3 and 5 only. Mega-Cart, Final Expansion 3,
  UltiMem and Behr Bonz are follow-ups. BLK5 write protection is a follow-up too, unless software that needs it turns
  up (VIC20 OQ6).
- **D-9.5 Opening a `.prg`.** *Recommendation:* opening a file, unlike Run, may choose the RAM: $0401 means 3K, $1201 at least
  8K, $1001 none, $A000 a cartridge. Klive says so in the output. A downloaded program otherwise fails with nothing to
  explain why.
- **D-9.6 Reference pictures.** VICE's list has no picture test for the VIC (§10). *Recommendation:* record xvic 3.9's
  pictures of the `VIC20/` programs that only draw, have the author check them by eye, and commit them as
  `test/vic20-hw/xvic-references/`, as was done for the 6567R56A (`test/c64-hw/x64sc-references/`).
- **D-9.7 The 1540.** *Recommendation:* drive 8 is the 1541 Klive already has; it is the common partner and its ROM is shipped.
  The 1540 (its upper ROM half, 325303-01, is the only difference this plan needs) is a follow-up. This narrows D12,
  which put the 1540 in scope.
- **D-9.8 The virtual keyboard.** The C64's needed a design approved first (step 7p). *Recommendation:* reuse its component with
  the VIC-20's legends and case colours; the author approves a screenshot before 9l closes.
- **D-9.9 ROM annotations.** *Recommendation:* ship M2 without them and annotate the BASIC and KERNALs afterwards under D4, as the
  C64's were, in a plan of their own. Any text claiming every ROM is annotated is checked in 9n.
- **D-9.10 Shipping the refactoring.** *Recommendation:* 9b goes to master as its own pull request with an `internal` changeset,
  before the VIC-20 exists: it touches the shipped C64, and later work on either machine would otherwise conflict.

---

## 10. What the test material proves, and what it does not

Read from the pinned testprogs commit on 2026-12-29.

- `testbench/xvic-testlist.txt` has 90 entries: 74 automatic by exit code, 4 by screenshot (the testbench's own self-test)
  and 12 interactive. Results are written to `$910F`, the VIC-20's debug cartridge register.
- **It is mostly a VIA test:** `via_sr` (32 entries), `viavarious` (15), then wrap-around, T1 acknowledge, PB7 and mapping. The
  shared `via6522.c` already passes the drive's versions of `viavarious`, so this should go quickly. `via_sr`'s real
  CB1/CB2 use is new to it.
- **No automatic entry tests the VIC's picture.** The programs exist (`vic6561/`, `vic_9000test/`, `vic_vert0/`, `vic_line0/`,
  `vic_interlace/`, `split-tests/`) but are judged by eye. Hence D-9.6 and Klive's own cycle tests in 9e.
- `split-tests/timing/dumps/` and `lightpen/dumps/` hold dumps for the 6560, 6560-101, 6561E and 6561-101. The timing
  README names the real machines they were taken on, so they are the best evidence for V1 and VIC20 OQ2; 9e turns them
  into tests.
- The published xvic result file has 74 entries: 70 pass, and the 4 errors are the self-tests that are meant to fail.
  So the target is every automatic entry, except `GEO-RAM` and `memory-expansions` (hardware Klive does not have).
- Sound has no test at all: no register reads it back (VIC20 §2.7). Only recordings and the author's ear judge 9f.

---

## 11. Risks

- **9b changes the shipped C64.** The biggest risk, and the reason it comes first and alone. Its gate is the C64's own
  suite with no test edited.
- **The speed gate has no margin on the C64** (9.9 to 10.0x). A shared file made more general must not cost it: macros
  resolved at compile time, no run-time dispatch. The VIC-20 should clear 10x with room: no VIC-II, no SID, no stalls.
- **C64 names in shared places.** The media id `c64Cartridge`, the settings `c64.runFromDisk` and `c64.runAsCartridge` and the
  commands `klive.rundisk`/`klive.runcart` are in users' projects and habits. Commands are widened to the VIC-20; stored
  names stay as they are and the VIC-20 gets its own.
- **The Machine menu's limit** is thirteen first-level items (`test/main/app-menu-structure.test.ts`, where the VIC-20
  joins the list). RAM Expansion moved into Settings in 9i, as the C64's PAL blend did; the VIC-20 now has all thirteen.
- **Provenance traps** (VIC20 §8): Clock Signal's noise table, and every published palette. Neither is used.
- **One picture reference, one emulator.** xvic's pictures are an oracle, not hardware. Where the real-chip dumps disagree
  with xvic, the dumps win and the README says so.

## 12. Not in M2
The 1540, the Mega-Cart, Final Expansion 3 and UltiMem cartridges, RS-232 and the user port, IEEE-488, the Swedish and
Finnish ROMs, JiffyDOS, ROM annotations.

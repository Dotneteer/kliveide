# The current Klive IDE: feature inventory

The full list of what the current Klive IDE contains: machines and emulators, debugging (reverse
debugging included), languages and tools, views, windows, commands, and the infrastructure behind
them. It is the baseline for the new Klive IDE's plans. When a plan asks "do we keep this, change
it, or drop it?", this is the list it answers against.

- **Source:** the current Klive IDE, `/Users/dotneteer/source/kliveide`, v0.70.0, HEAD
  `f0f84414ca`. All paths in this file are relative to that folder.
- **Made:** 2026-12-06, by reading the source, `dev/plans`, `dev/ai` and the documentation site.
  It is a survey, not a proof. Each item names its source file, so check it there before a plan
  depends on a detail.
- **Status markers:** each part marks items that are not plainly shipped. The words vary a little
  between parts, but they mean the same: *done/shipped*, *partial* (built with known gaps),
  *experimental*, *off* (code exists but is switched off), *planned/draft/deferred* (not built),
  and *doc-drift* (the docs and the code disagree).

## At a glance

| Area | What the current Klive IDE has |
|---|---|
| Machines | 14 machine families, more than 50 models: ZX Spectrum 48K/16K, 128K and Pentagon, +2A/+3/+2E/+3E, ZX Spectrum Next (4 board/core profiles), Timex TC2048/TC2068/TS2068, Scorpion ZS-256, Cambridge Z88 (10 OZ versions), ZX80, ZX81, HT-1080Z, Videoton TVC, Enterprise 64/128, SAM Coupé, Commodore 64 (9 models, with a 1541 drive running its own 6502) (Part 1) |
| Emulation cores | All in C, compiled to WebAssembly, with a shared Z80/Z80N core and a 6502-family core. The TypeScript emulators were removed (Part 1 §0) |
| Media | Tapes, disks, snapshots, cartridges, Microdrives, SD cards and hard-disk images for every machine; 8 disk file systems; RZX; Klive's own machine-state files (`.kls`) (Part 1 §14-15) |
| Debugging | Breakpoints of every kind, Next hardware stops among them; conditions compiled to bytecode and evaluated in the core; logpoints; DeZog source-comment breakpoints; source-level debugging for BASIC and C (Part 2 §1-3) |
| Time travel | Execution history, step back, full reverse debugging (keyframes plus input journal, deterministic replay), debug recordings (`.klr`) (Part 2 §6) |
| Analysis | Coverage, heat map, exact profiler, annotations, ROM annotations, code/data detection, graphics finder, export as source, SkoolKit import and export (Part 2 §7-8) |
| Machine views | A state panel for every chip of every machine; for the Next, inspectors for registers, Copper, interrupts, DMA, palettes, sprites, tilemap, Layer 2 and layers (Part 2 §4, §9) |
| Languages | Built-in Z80/Z80N and 6502 assemblers; Boriel BASIC; sjasmplus, z88dk (C), ca65, PASTA/80 (Pascal); Klive BASIC exists but is switched off (Part 3 §1-4) |
| Build and project | Project file and templates, `build.ksx` build scripts, export to more than 15 formats, KSX scripting, DeZog-compatible Z80 unit tests (Part 3 §5-9) |
| Editor | Monaco, with rich Z80 language support, background compilation and navigation history (Part 3 §10) |
| UI | Emulator window, IDE window, up to 4 floating document windows, full-screen mode; 5 activities, about 30 side bar panels, about 50 document and viewer types; 178 interactive commands; native menus; a Settings dialog of 89 rows (Part 4) |
| Infrastructure | `klive` command line (build, run, test, disk, and driving a running IDE); a JSON-RPC automation API; headless machines; 6 UI languages; video recording; File Manager; tool installers (Part 4 §6, Part 5 §3-4, §8) |
| Engineering | About 1,700 test files (about 17,600 cases), WASM core build scripts, release automation, changesets, the kliveide.net docs site with about 845 pages (Part 5 §5-7) |

## What the inventory says about the rewrite's goals

These are observations, not decisions. They connect what the survey found to the goals stated
for the new Klive IDE.

- **Speed and multiple cores.** Every emulator runs on the emulator window's UI thread, paced by
  `setTimeout`. There are no workers and no shared memory on that path; only compiling and unit
  tests use worker threads (Part 5 §0). The C64 reaches about 6x real time against a 10x target
  (Part 1 §13).
- **Single process, multiple windows.** Today there are 3-7 processes: main, the emulator window,
  the IDE window and up to 4 floating windows. Each holds a full copy of the application state,
  kept in step by forwarded actions, and they call each other through about 320 RPC methods
  (Part 5 §0, §10). A single process removes most of this layer.
- **Installer size.** The v0.68.1 installers were 151-196 MB. The bundled Next SD card alone is
  24 MB, the Boriel BASIC kit and FFmpeg are bundled too, and the WASM cores are only about
  0.2-0.6 MB each (Part 5 §4-5).
- **Simplification candidates.** The survey found code that is switched off or has no compiler
  behind it: Klive BASIC and the shared Z80 back end only it uses, and the `.lua` and `.zxb.asm`
  build roots. It also found two FAT implementations, a leftover TypeScript tape model, and an
  empty, unused `src/renderer/appIde/6510-disassembler/` folder (Part 1 §0, Part 3 §3-4,
  Part 5 §4).
- **Contracts worth keeping.** These are already free of the UI and could be kept as they are, so
  existing users and scripts keep working: the project file, the automation protocol, the CLI
  verbs and exit codes, the `.kls`/`.klr`/`.dis` file formats, and the i18n catalogs
  (Part 5 §10).
- **Docs lag the code in places.** The parts mark these as *doc-drift*. Where they disagree, this
  inventory follows the code.

## Contents

1. Machines and emulation
2. Debugging, reverse debugging and analysis
3. Languages, compilers, build, scripting and testing
4. User interface: windows, views, commands, settings
5. Architecture, infrastructure, build, tests and docs

The parts were surveyed separately, so some items appear in more than one part, each time seen from
that part's angle. The reverse-debugging commands, for example, are in both Part 2 and Part 4.


---

## Part 1. Machines and emulation

Main sources for the registry:
- `src/common/machines/constants.ts`: machine IDs, config keys and feature flags.
- `src/common/machines/machine-registry.ts`: machines, models and features.
- `src/common/machines/hardware-specs.ts`: the per-model hardware sheet.
- `src/main/machine-menus/machine-menu-registry.ts`: the menus each machine gets.

---

### 0. Architecture facts a rewrite must know

- **Every machine now runs as a C core compiled to WebAssembly.** Each core is one C translation unit built with clang `wasm32` (no Emscripten). A TypeScript "host" (`*WasmHost.ts` / `*WasmV2Machine.ts`) drives it one frame at a time. Docs: `docs/content/en/under-the-hood/emulator-internals/wasm-cores.mdx`.
- **The TypeScript emulators were removed:**
  - the TS Z80 interpreter (`dev/plans/commodore/COMMODORE_PLAN.md`, Phase 2 step 4);
  - the TS ZX Spectrum Next (model aliases `compatibility` and `standard` now point to `ks2-30201`; see `modelIdAliases` in machine-registry.ts);
  - the TS Z88 (the `-ts` and `-wasm` model aliases);
  - the old TS C64 (COMMODORE_PLAN Phase 0, decision D4).
- Leftover TS bases remain: `src/emu/machines/Z80MachineBase.ts`, `ZxSpectrumBase.ts`, `M6502MachineBase.ts`, `WasmMachineBase.ts`, `BeeperDevice.ts`, `AudioDeviceBase.ts`, and the TS tape model in `src/emu/machines/tape/*`.
- **Shared CPU cores:**
  - **Z80** in `src/emu/z80/wasm/z80.c`, plus `z80-history.c/.h`, `z80-profile.c/.h`, `z80-condition.c`, `z80-cpu-exports.c` and `z80-debug-loop.c`.
    - It has hook macros for contention (`Z80_DELAY_MEMORY_READ/WRITE`, `Z80_DELAY_PORT_*`, `Z80_DELAY_ADDRESS_BUS_ACCESS`, `Z80_DELAY_REFRESH_BUS_ACCESS`, `Z80_DELAY_OPCODE_FETCH`).
    - **Z80N / T80N mode** (`Z80_T80N`, Next only) follows the FPGA's T80N flag behaviour, adds the Z80N opcodes (LDIRX, PIXELDN, and so on), and runs `ED B6` LDIRSCALE as LDIRX.
    - It is verified against 115,854 VHDL differential cases (`test/vhdl/f1/`) and against ZEXALL.
    - README: `src/emu/z80/wasm/README.md`.
  - **6502 family** in `src/emu/m6502/wasm/`: `m6502.c`, `m6502-ops.gen.c` (generated by `dev/scripts/m6502-gen.cjs`), and history, conditions and exports.
    - It is cycle-stepped with pins (RDY, SO, IRQ/NMI pipelines) and has the processor port for the 6510, 8500, 8502 and 7501.
    - Variants are NMOS 6502, 6510, 8500, 8502 and 7501. Only the 6510/8500 (C64) and 6502 (1541 drive) are used today.
    - It is checked with Harte, Dormann and Bruce Clark decimal tests. README: `src/emu/m6502/wasm/README.md`.
- **Shared peripheral C files:**
  - `src/emu/machines/common/wasm/wd1793.c`: a WD1793 / WD1770 / VL1772 floppy controller, used by Beta 128, TVC HBF, Enterprise EXDOS and SAM.
  - `src/emu/machines/common/wasm/audio-channels.c`.
  - The Spectrum family's common files in `src/emu/machines/zxSpectrum/wasm/common/`: ULA, beeper, PSG, tape, keyboard, ports, frame, RZX, SCLD, DivMMC, SD, IF1, Beta128 and audio channels.
  - The Commodore chips in `src/emu/machines/commodore/common/wasm/`: CIA 6526, VIA 6522, IEC, 1541, GCR disk, SID (plus analog, decimator), cbm-tape and drive-sound.
- **WASM artifacts** live in each core's `dist/`:
  - `zx-spectrum48.wasm`, `zx-spectrum128.wasm`, `zx-spectrum-p3e.wasm`, `zx-timex.wasm`, `cambridge-z88.wasm`, `zx8081.wasm`, `ht1080z.wasm`, `tvc.wasm`, `ep.wasm`, `sam.wasm`, `c64.wasm`;
  - four Next artifacts, one per model: `zx-spectrum-next.wasm`, `-ks2-30204`, `-ks2-30303`, `-ks3-30303`.
- **Capability flags per machine** (`MF_*` in constants.ts): tape, mouse, joystick, inject, PSG, ULA, BLINK, clock multiplier, scan lines, execution history (`MF_EXEC_HISTORY`), reverse debug (`MF_REVERSE_DEBUG`), access profile/coverage (`MF_PROFILE`), and audio mixer (`MF_AUDIO_MIXER`).
  - Every machine sets history, reverse debug and profile.
  - Every machine except ZX80/ZX81 sets the audio mixer flag.
- **"Experimental" flag:** `MachineInfo.experimental` exists and the menus show "(experimental)", but **no registry entry sets it today**. The Timex/Scorpion guide still calls those machines experimental (`docs/content/en/guides/machines/timex-scorpion.mdx`).

---

### 1. Sinclair ZX Spectrum 48K / 16K (`sp48`)

- **Models** (`machine-registry.ts`):
  - `pal`: 48K PAL, 3.5 MHz, 224 T × 312 lines = 69,888 T.
  - `ntsc`: 48K NTSC, 3.5275 MHz, 264 lines = 59,136 T.
  - `pal-16k`: 16K.
- **Core:** `src/emu/machines/zxSpectrum48/wasm/sp48/sp48.c` and `sp48-memory.c`, plus the shared Spectrum common files. Host files: `ZxSpectrum48WasmHost.ts`, `ZxSpectrum48WasmV2Machine.ts`. TS-side 48K system variables: `ZxSpectrum48SysVars.ts`.
- **ULA** (`zx-spectrum-ula.c`):
  - memory and I/O contention, IR (refresh) contention, and the floating bus;
  - **Late ULA timing** option (`SETTING_EMU_ULA_LATE_TIMING`) and **Snow effect** option (`SETTING_EMU_ULA_SNOW`). These apply to the 16K/48K/128K only (`ULA_TIMING_MACHINE_IDS`);
  - border and screen timing, and a 32-bit tact counter with an epoch rebase (`sp48ShiftTactOrigin`, see `zxSpectrum48/wasm/README.md`).
- **Accuracy evidence** (`docs/.../under-the-hood/emulator-internals/spectrum-accuracy.mdx`): passes the Butler timing tests (48K and 128K), HALT2INT, Float48K/128K, FloatSpy, Border Time/Screen Time, Rak's Timing Test, the azesmbog ULA pictures and IR Contention.
  - **Partial:** the snow pattern does not yet match real machines.
- **Sound:** beeper, MIC and tape sources (mixer). No AY on the 48K.
- **Keyboard:** the 40-key matrix (`zx-spectrum-keyboard.c`, `SpectrumKeyMappings.ts`, `SpectrumKeyCode.ts`). The host mapping is remappable with a `.keymap` JSON (`src/public/keymappings/default.mapping.json`, `alternate.keymap` for a QWERTZ Y/Z swap, `src/main/key-mappings/keymapping-parser.ts`, with `$merge` support).
- **Joysticks: none.** Kempston exists only in the Timex build, and there is no Kempston/Sinclair joystick option for 48K/128K/+3.
- **Snapshot warnings:** Issue 2 keyboard and "alternate ULA timings" in a snapshot are reported as not emulated (`docs/content/en/guides/media/snapshots.mdx`).
- **Custom 48K ROM:** a per-project ROM (`MC_SP48_ROM_FILE` / `sp48RomFile` in `klive.project`).
  - `src/public/roms/sp48-alt1.rom` exists but nothing in src references it (possibly stale).
- **Interfaces** (Machine › Interfaces, mutually exclusive because both decode port $E7):
  - **ZX Interface 1** with 2 Microdrives (`MC_INTERFACE1`).
  - **DivMMC** with esxDOS (`MC_DIVMMC`).
  - Details are in §13.
- **Media:** tape (TAP/TZX), Microdrive 1 and 2 (`.mdr`), and the DivMMC SD card.
- **RZX** play and record are supported (§14).
- **Snapshots:** SNA, Z80, SZX load and save (§14).
- **Custom disassembly:** 48K ROM report codes after `RST 08` and calculator literals after `RST 28`.

### 2. ZX Spectrum 128K and Pentagon 128 (`sp128`)

- **Models** (`src/emu/machines/zxSpectrum128/sp128Timings.ts`):
  - `sp128`: 128K, 3.5469 MHz, 228 T × 311 lines = 70,908 T, INT 35 T, contention and floating bus.
  - `pentagon`: Pentagon 128, 3.5 MHz, 224 × 320 = 71,680 T, INT 36 T, **no contention, no floating bus**, and the Beta 128 with 2 drives. Its timing is derived from the Next FPGA's Pentagon mode.
- **Core:** `zxSpectrum128/wasm/sp128/sp128.c`, with $7FFD paging, 8 banks and 2 ROMs (`sp128-0` editor, `sp128-1` 48 BASIC).
- **Sound:** AY-3-8912 PSG (`zx-spectrum-psg.c`, MAME ay8910-compatible model, clocked at CPU/2), beeper, MIC and tape. The mixer shows AY channels A, B and C.
- **Pentagon only:** Beta 128 / TR-DOS (§13). The TR-DOS ROM is supplied by the user (`SETTING_EMU_TRDOS_ROM`); without it the drives are off.
- **128K only (not Pentagon):** DivMMC or Interface 1, the late ULA timing and the snow options.
- **Known reproduced quirk:** the 128 BASIC editor's error with the Interface 1 is reproduced on purpose (`guides/media/microdrives.mdx`).
- **Snapshot mapping:** "+2 (grey)" snapshots run on the 128K with a warning.

### 3. ZX Spectrum +2A / +3 / +2E / +3E (`spp3e`)

- **Models** (`src/emu/machines/zxSpectrumP3e/p3RomSets.ts`), all on the Amstrad gate-array core (`spp3e.c`):
  - `nofdd` +2E, `fdd1` +3E (1 FDD), `fdd2` +3E (2 FDD). These use Garry Lancaster's +3E ROMs (`spp3e-0..3.rom`) and are the defaults.
  - `plus2a` (v4.1), `plus2a-es` (Spanish v4.1).
  - `plus3-fdd1` and `plus3-fdd2` (v4.1).
  - `plus3-v40-fdd1` and `plus3-v40-fdd2` (v4.0 ROMs).
  - `plus3-es-fdd1` and `plus3-es-fdd2` (Spanish v4.1).
  - ROM sets: `spp3-40-*`, `spp3-41-*`, `spp3-41es-*` (`MC_SP3_ROM_SET`).
- **Hardware:**
  - $7FFD/$1FFD paging, including special (all-RAM) paging, 4 ROMs and 8 banks;
  - gate-array contention on memory only (`z80/wasm/README.md`);
  - AY-3-8912;
  - **NEC µPD765 floppy controller** (in `spp3e.c`, `SPP3E_FDC_*`) with 0, 1 or 2 drives, CPC DSK/EDSK images and weak-sector support (`src/emu/machines/disk/*`);
  - the $1FFD disk motor.
- **DivMMC** is offered under Machine › SD Card. Interface 1 is **not** available (the +2A has no ROMCS line).
- **No IDE/hard-disk interface is emulated** for the +3E. IDEDOS images can only be browsed in the Disk Explorer (`src/common/diskfs/idedos.ts`).
- **RZX:** yes.
- **Accuracy:** the azesmbog +3 picture test passes. **Unproven:** the +2A/+3 contention start (Klive uses 14,364) and the +2A/+3 floating bus (`spectrum-accuracy.mdx`, "Not yet proven").

### 4. Timex TC2048 / TC2068 / TS2068 (`timex`)

- **Models** (`src/emu/machines/timex/timexModels.ts`):
  - `tc2048`: 3.528 MHz, 224 × 312.
  - `tc2068`: PAL, 24K ROM (HOME plus EXROM).
  - `ts2068`: NTSC, 262 lines = 58,688 T.
- **Core:** `timex/wasm/timex/timex.c`. It is the 48K core with `SP48_SCLD` switched on (`timex/wasm/README.md`).
- **SCLD** (`zx-spectrum-scld.c`), via port $FF:
  - screen modes: normal, second screen at $6000, extended colour (8×1 attributes) and 512×192 two-colour hi-res, with ink selection and BRIGHT handling per model;
  - interrupt inhibit (port $FF bit 6).
- **TC2048:** built-in Kempston joystick port.
- **2068s:**
  - 8K chunk map HOME/DOCK/EXROM via ports $F4 and $FF bit 7 (partitions H0–7, D0–7, X0–7);
  - AY-3-8912 on ports $F5/$F6 at 1.764 MHz;
  - two joysticks read through AY register 14;
  - DOCK cartridge (`.dck`, `src/common/timex/dckFile.ts`; menu in `timex-menus.ts`);
  - full low-byte port decoding.
- **ROMs are not shipped.** The user sets them (`SETTING_EMU_TC2048_ROM`, `TC2068_ROM`, `TS2068_ROM`). Without one, the machine falls back to the Sinclair 48K ROM.
- **IDE flows (Run/tape) need a known ROM:** the TS2068 ROM (CRC `48004230`) or the 48K ROM traits.
- **Snapshots:** SZX/Z80 keep the Timex state. SNA saving loses it.
- **Status:** called "experimental" in the docs. No RZX (the RZX menu is not registered for Timex).

### 5. Scorpion ZS-256 (`scorpion`)

- **Model:** `zs256`, on the 128K core (`ScorpionWasmV2Machine.ts`, `ScorpionMachineFactory.ts`, the timing profile `scorpion` in `sp128Timings.ts`).
- **Hardware:**
  - 3.5 MHz, 224 × 312, no contention, floating bus kept;
  - 256K in 16 banks via $7FFD plus $1FFD (RAM at $0000, service ROM, banks 8–15);
  - 4 ROMs: editor, 48 BASIC, service monitor, TR-DOS (partitions R0–R3 and B0–B15);
  - AY;
  - built-in Beta 128 with 2 drives.
- **ROM:** the user supplies a 64K ROM (`SETTING_EMU_SCORPION_ROM`). Otherwise the 128K ROMs plus the TR-DOS ROM setting are used. With the real Scorpion ROM, the IDE Run/tape/disk flows do not work.
- **Status:** "experimental" in the docs. No RZX, DivMMC or IF1.

### 6. ZX Spectrum Next (`zxnext`)

- **Models are "profiles"** (`src/emu/machines/zxNext/nextProfiles.ts`; AI note `zxnext-models.md`):

| Model | Board | Core | NextZXOS | WASM |
|---|---|---|---|---|
| `ks2-30201` | KS2 issue 4 | 3.02.01 | 2.08 | `zx-spectrum-next.wasm` |
| `ks2-30204` | KS2 | 3.02.04 | 2.10 | `-ks2-30204` |
| `ks2-30303` | KS2 | 3.03.03 | 26.11 (2.10a) | `-ks2-30303` |
| `ks3-30303` | KS3 issue 5 | 3.03.03 | 26.11 | `-ks3-30303` |

  - Aliases `standard`, `compatibility`, `ks2-30300` and `ks3-30300` still resolve.
  - New projects default to `ks3-30303`. Projects without a model mean `ks2-30201`.
  - Each profile has its own NextReg description set (`zxNext/nextRegSets/30204.ts`, `30303.ts`), ROM set (`src/public/roms/zxnext/nextzxos-2.08|2.10|26.11/`: enNextZX, enAltZX, enNxtmmc, enNextMf, enNextLG, and bootrom_ab in two sets) and SD working copy.
  - **Partial:** core 3.03 VHDL is not published, so 3.03.03 behaviour comes from the distribution's docs (`ZXNEXT_3_03_PLAN.md`, phase 7 open). The KS3 follow-up plan is partially open (`ZXNEXT_KS3_FOLLOWUP_PLAN.md`).
- **CPU:** Z80N (T80N semantics) at 3.5, 7, 14 or 28 MHz (NextReg $07). 28 MHz wait states are per core version. The IDE clock multiplier is disabled for the Next.
- **Core files** (`src/emu/machines/zxNext/wasm/zxnext/`), by area:
  - CPU and memory: `cpu`, `memory` (MMU, 8K pages, 1792K RAM shown; the KS3 has 4 MB with the upper 2 MB as partitions U00–UFF, reached via config mode $04 bit 7 or DMA physical addresses).
  - Registers and ports: `nextreg`, `ports`.
  - Video: `ula` (ULA, ULA+, Timex hi-res and hi-colour, LoRes), `layer2` (256×192 / 320×256 / 640×256), `tilemap` (40×32 / 80×32), `sprites` (128 sprites with mirroring and anchors), `palette` (dual 9-bit palettes), `copper`.
  - DMA: `dma` (zxnDMA plus Z80-DMA compatibility on port $0B; 3.03 adds physical addressing, rectangles, fill and transparency).
  - Timers and interrupts: `ctc` (4 channels), `interrupts`, `int-events`, `nmi`.
  - Sound: `psg` (TurboSound, 3 × AY/YM, port of ym2149.vhd), `dac` (4-channel SpecDrum/Soundrive DAC), `beeper`, `audio-mixer` (outputs: jack, speaker or HDMI; setting `SETTING_EMU_NEXT_AUDIO_OUTPUT`), `pi-i2s` (Pi I2S audio input fed from a WAV file or tone, `zxNext/piI2s/*`, `pi-audio` command).
  - Storage and expansion: `divmmc`, `multiface`, `sd` (two SD cards on the KS3), `expansion`.
  - Serial and clock: `uart` (2 UARTs), `i2c` (DS1307 RTC).
  - Input: `keyboard` (Next extended keys), `input` (joysticks and the Kempston mouse).
  - Timing and debugging: `clock28`, `frame`, `tape`, `trace`, `diagnostics`, `debug`.
- **RTC:** DS1307 on I2C. It can follow the host clock or emulated time, and can be kept between sessions (`~/Klive/zxnext-rtc.json`; `src/main/zxnext-rtc*.ts`, `zxNext/nextRtc*.ts`).
- **Joysticks:** 2 ports with machine modes Sinclair 1/2, Kempston 1/2, Cursor/Protek, Mega Drive 1/2 and user-defined joymap (NextReg $05). They can be driven by the host keyboard or a host gamepad (Gamepad API, `renderer/features/emulator/useEmulatorJoystick.ts`), with configurable bindings (`SETTING_EMU_JOYSTICK_BINDINGS`).
- **Mouse:** Kempston, with host mouse capture, sensitivity and pointer display options (`mouse-menus.ts`).
- **Tape:** the 48K ROM routines via the Next's EAR input, with fast load or real time (real time only at 3.5 MHz). SAVE produces a `.tzx`.
- **SD card:** `.cim` images, one default image per model.
  - The 2.08 and 2.10 images are downloaded from kliveide.net; the 3.03.03 images ship with the installer (`src/main/next-sd/*`, `src/common/zxnext/nextSdCard*.ts`).
  - Klive checks that a card is bootable and handles broken cards.
  - The KS3 has a second SD slot (`.cim`, `.img`, `.hdf`).
  - The `ncp` copy command and the FAT32 engine (`src/main/fat32/*`).
- **Menus:** F1–F10 hardware hotkeys (hard reset, scandoubler toggle, 50/60 Hz, soft reset, expansion bus on/off, scanline weight, CPU speed cycle, Multiface NMI, DivMMC NMI), TBBLUE.TBU and TBBLUE.FW viewers, and NEX file run (`nex-run`, the `_klive` folder on the SD card).
- **Not code-injectable** (`MF_INJECT_SUPPORT` false). Programs are delivered as NEX files.
- **Known gaps** (`src/emu/machines/zxNext/wasm/README.md`, "Known Differences"):
  - Memory and I/O: banks 5/7 share one memory; no I/O contention; no ULA I/O contention; read decoding is a priority chain, not an OR of all devices.
  - Audio: sampled mixing rather than a continuous sum.
  - Video: no scandoubler, scanlines or HDMI buffer; sprites are drawn per frame, not per line.
  - Interrupts: expansion-bus interrupts are not wired; NMI copies IFF1 to IFF2.
  - DMA: bus handover happens only at instruction boundaries; DMA cycles are not contended.
  - CTC: no $00 at terminal count on 3.02.01.
  - SPI: byte-level, without clock timing.
  - **No ESP Wi-Fi and no Raspberry Pi on the UARTs** (`NEXT_WIFI_EMULATION_PLAN.md`: draft, nothing implemented; `SEND_TO_NEXT_WIFI_PLAN.md`: draft).
  - Input: no PS/2 keymap path, no membrane scan timing, no joystick pin-7 I/O mode, and the NMI-button F-keys are not modelled.
  - RTC: no I2C bus timing.
  - Fidelity proof plan: draft, not implemented (`ZX_NEXT_FIDELITY_PROOF_PLAN.md`).
- **No RZX** on the Next.

### 7. Cambridge Z88 (`z88`)

- **Models** (the `Z88_MODELS` array in machine-registry.ts):
  - `OZ50` (OZ 5.0B, 512K AMD flash slot 0, 512K RAM)
  - `OZ47` (OZ 4.7, flash)
  - `OZ40` (4.0 UK, 128K ROM, 128K RAM)
  - `OZ40FI` (4.01 SE/FI)
  - `OZ30` (3.0 UK, 32K RAM)
  - `OZ323IT`, `OZ326FR`, `OZ319ES`, `OZ321DK`, `OZ318DE`
  - ROMs: `src/public/roms/z88*.rom`.
- **Core** (`z88/wasm/z88/`): `z88-blink.c` (BLINK: segment registers SR0–SR3, COM, INT/STA, timers, RTC, snooze/coma, keyboard lines), `z88-screen.c` (LCD), `z88-cards.c`, `z88-memory.c`, `z88-keyboard.c`, `z88-beeper.c`. It runs at 3.2768 MHz. Parity with OZvm is documented in `z88/wasm/README.md`.
- **LCD:** 640×64. Configurable to 640×256, 640×320 or 640×480.
- **Cards** (`CardIds.ts`, `z88CardCatalog.ts`, `CardSlotState.ts`):
  - slots 0–3, with internal RAM of 32K, 128K or 512K;
  - card types: RAM (32K–1M), ROM, UV EPROM (32K/128K/256K), Intel flash 28F004S5 and 28F008S5, AMD flash 29F040B and 29F080B;
  - flash and EPROM programming and erase are emulated (AMD and Intel command sets);
  - card insert/eject signals the flap;
  - export-card dialog: `renderer/appEmu/dialogs/Z88ExportCardDialog.tsx`.
- **Keyboard layouts:** UK, DE, FR, ES, IT, DK, SE (`Z88KeyLayout.ts`, `Z88_KEYBOARD_LAYOUTS`).
- **Menu actions:** soft reset, hard reset, press both SHIFT keys, and the battery-low signal.
- **UART:** TX only, echoed to the IDE output as a debugging aid (`z88UartTx.ts`). There is no real serial line.
- **Snapshots:** `.z88` files from OZvm are loaded and viewed (`src/common/z88/z88Snapshot*.ts`, `z88Zip.ts`, `z88Rtc.ts`).
- **No code injection:** programs must go on cards.

### 8. Sinclair ZX81 (`zx81`) and ZX80 (`zx80`)

- **ZX81 models:** `zx81-16k`, `zx81-1k`, `zx81-64k`, `zx81-16k-us` (TS1000, NTSC), `zx81-1k-us`.
- **ZX80 models:** `zx80-16k`, `zx80-1k`, `zx80-8krom-16k` (8K ROM upgrade).
- Model definitions are in `src/emu/machines/zx8081/zx8081MachineInfo.ts`.
- **Core** (`zx8081/wasm/zx8081/`): `zx8081-ula.c` (NMI generator, forced NOPs above 32K, WAIT), `zx8081-video.c` (CPU-generated display, so FAST/SLOW and hi-res work), `zx8081-tape.c`, `zx8081-memory.c`.
  - Clock: 3.25 MHz. Frames: 65,000 T (PAL) and 54,167 T (NTSC).
  - TV-noise display while sync is lost (`TV_NOISE_MACHINE_IDS`, `SETTING_EMU_TV_NOISE`).
- **No sound** (no audio ABI; no mixer).
- **Programs:**
  - `.p` / `.81` (ZX81) and `.o` / `.80` (ZX80), with fast load or real-time load (`ZxPFile.ts`, `src/common/zx8081/programImage.ts`).
  - ZX81 SAVE writes a `.p` file. **ZX80 4K ROM SAVE to `.o` is not implemented.**
- **Code injection:** a `1 REM` line plus RUN.
- **Open items** (AI note `zx8081.md`, "Open"):
  - no unit-test runner and no checkpoints;
  - no Chroma 81, ZonX/Quicksilva AY, VSYNC buzz, TZX ZX81 blocks, TZX/WAV fast load, CHR$128/UDG boards, TS1500 or Lambda 8300.

### 9. HT-1080Z (TRS-80 Model I compatible, `ht1080z`)

- **Models** (`ht1080z/ht1080zMachineInfo.ts`):
  - `ht1080z-s1` and `ht1080z-s2`: 16K, 1.774 MHz.
  - `ht1080z-64`: 48K, 1.7774 MHz, with an AY-3-8910.
  - `ht1080z-s1-48k` and `ht1080z-s2-48k`.
  - Each model has its own BASIC, extension and character-generator ROMs (`src/public/roms/ht1080z-s1|s2|s64*.rom`).
- **Core** (`ht1080z/wasm/ht1080z/`):
  - 112 T × 312 lines, no interrupts;
  - 64×16 text with 2×3 semigraphics, a 528×288 picture, and the video-RAM access "dash" artifact (toggle `SETTING_EMU_HT_CPU_DASH`);
  - the VIDEO CUT switch and the latching PAGE key (32-column mode);
  - the RESET key (NMI);
  - a beeper on port FF (three levels, muted by the relay);
  - the AY on ports $1E/$1F at the CPU clock (/64 only);
  - the cassette relay.
- **Tape:** `.cas`, `.cmd` (converted to a SYSTEM tape) and tokenised `.bas` (converted to a CLOAD tape), with fast load via the ROM routines or real time. CSAVE writes `.cas`. Files: `Ht1080zTapeFile.ts`, `src/common/ht1080z/*`.
- **Code injection:** answers the MEMORY SIZE prompt and starts the code as SYSTEM would.

### 10. Videoton TVC (`tvc`)

- **Models** (`tvc/tvcMachineInfo.ts`):
  - `tvc64`: BASIC 1.2, 1 video bank.
  - `tvc64p` (64K+): BASIC 2.2, 4 video banks.
  - ROMs: `tvc12-d3/d4/d7`, `tvc22-d4/d6/d7`, `tvc-vtdos`.
- **Core** (`tvc/wasm/tvc/`):
  - Z80 at 3.125 MHz, 200 T × 314 lines;
  - `tvc-crtc.c` (6845 CRTC), `tvc-video.c` (2/4/16-colour graphics at 512/256/128×240, no text mode), `tvc-timing.c` (clock stretch and an M1 wait via `Z80_DELAY_OPCODE_FETCH`);
  - `tvc-audio.c`: a tone generator with a 4-bit DAC and the sound interrupt;
  - keyboard: a Hungarian layout, with the built-in joystick as matrix row 8;
  - `tvc-memory.c` paging: U0–U3, VID0–3, SYS, CART, EXT.
- **HBF floppy card** (`MC_TVC_HBF`, `tvc-hbf.c` on the WD1793) with VT-DOS: 2 drives taking raw FAT12 `.dsk` (720K/360K) with write-back (`TvcDiskImage.ts`, `TvcHbfDisks.ts`).
- **Tape:** `.cas`, fast load implemented as a turbo (25× frames) rather than a ROM trap, and SAVE to `.cas`.
- **Not built** (AI note `videoton-tvc.md`, "Open"):
  - sub-character palette/border/mode timing;
  - the TVC 32K and other ROM revisions;
  - other cartridges and expansion cards;
  - printer and light pen;
  - a host joystick;
  - keyboard rows 9–10;
  - a TVC disk viewer.

### 11. Enterprise 64 / 128 (`ep`)

- **Models** (`enterprise/epMachineInfo.ts`):
  - `ep128`: 128K, EXOS 2.1, IS-BASIC 2.1.
  - `ep64`: 64K, EXOS 2.0, IS-BASIC 2.0.
  - ROMs: `ep-exos20/21`, `ep-basic20/21`, `ep-exdos13`, `ep-klive-fileio.rom` (Klive's own, source `enterprise/fileio/ep-klive-fileio.asm`).
- **Core** (`enterprise/wasm/ep/`):
  - Z80A at 4 MHz;
  - `ep-nick.c`: NICK video, its own 14.24 MHz clock, line parameter table, up to 256 colours, character modes of 40/84 columns;
  - `ep-dave.c`: DAVE paging of 256 × 16K segments, interrupts and timers, wait states;
  - `ep-audio.c`: 3 tone channels plus noise, stereo, ring modulation and filters;
  - `ep-keyboard.c`: 10×8 matrix plus 2 external joysticks;
  - `ep-tape.c`, `ep-timing.c`, `ep-exdos.c`.
- **Options:** IS-BASIC cartridge (`MC_EP_CARTRIDGE`; off boots the word processor), resistor vs linear palette (`MC_EP_PALETTE`), and the Klive **FILE: host-folder device** (`MC_EP_HOSTFS`; `~/Klive/FILEIO`; `EpHostFs.ts`).
- **EXDOS card** (`MC_EP_EXDOS`): a WD1770 with 2 drives taking FAT12 `.img`/`.dsk` at 9 sectors/track (720K/360K/180K).
- **Tape:** `.tap` in the ep128emu and EPTE formats, plus `.wav` (8/16-bit PCM). Played with a turbo. SAVE writes an ep128emu `.tap`. The oldest headerless ep128emu tapes are not read.
- **Run:** stages the program as a `.com` `$$APP` and loads it through FILE:.
- **Status:** the plan is complete (`ENTERPRISE_PLAN.md`). The open item is the Q1 VINT edge.

### 12. SAM Coupé (`sam`)

- **Models** (`samcoupe/samMachineInfo.ts`):
  - `sam512` and `sam256`.
  - Options: drives 0/1/2 (`MC_SAM_DRIVES`), the 1 MB external memory pack (`MC_SAM_EXTMEM`, one pack), the SAM mouse (`MC_SAM_MOUSE`), ROM 3.0 or 3.1 (`MC_SAM_ROM`; `sam-rom30.rom`, `sam-rom31.rom`, shipped with permission).
- **Core** (`samcoupe/wasm/sam/`):
  - Z80B at 6 MHz, 384 T × 312 lines;
  - `sam-asic.c`: status, frame/line/MIDI-OUT interrupts;
  - `sam-video.c`: modes 1–4, 128-colour palette with a 16-entry CLUT, SOFF, ATTR, LPEN;
  - `sam-memory.c`: LMPR/HMPR/external page registers;
  - contention modelled;
  - `sam-saa.c`: SAA 1099, 6 channels, stereo;
  - beeper;
  - `sam-fdc.c`: 2 × VL1772 on wd1793.c;
  - `sam-mouse.c`, `sam-keyboard.c` (72 keys, 2 joysticks read as keys), `sam-tape.c`.
  - Verified against SimCoupé oracle runs (`SAM_SIMCOUPE_PARITY_PLAN.md`, done).
- **Disks:** `.mgt` and raw `.dsk` (also gzip), `.sad`, normal-format EDSK, and `.sbt` (read-only, wrapped into a bootable disk), with whole-image write-back.
- **Tape:** TZX/TAP. The deck starts itself, and fast load is a turbo.
  - **Discrepancy:** the hardware sheet says ".CSW", but the code accepts only TAP/TZX.
- **Run:** builds an MGT boot disk with Klive's own loader and presses F9 (`src/common/samcoupe/samBootDisk.ts`, `samKliveBootImage.ts`).
- **Open** (AI note `sam-coupe.md`):
  - MIDI devices, printer, Atom Lite/B-DOS, more than one external pack, Spectrum mode, SAM Élite;
  - SAM BASIC listing;
  - the SAA1099 is not verified against a real chip.

### 13. Commodore 64 (`c64`)

- **Models** (`commodore/c64/c64Profiles.ts`):

| Model | VIC-II | SID | CPU | Notes |
|---|---|---|---|---|
| `c64-pal` | 6569 | 6581 | MOS 6510 | |
| `c64-ntsc` | 6567R8 | 6581 | MOS 6510 | |
| `c64-pal-old` | 6569R1 | 6581 | MOS 6510 | KERNAL -02 |
| `c64-ntsc-old` | 6567R56A | 6581 | MOS 6510 | KERNAL -01 |
| `c64c-pal` | 8565 | 8580 | 8500 | new CIAs |
| `c64c-ntsc` | 8562 | 8580 | 8500 | new CIAs |
| `sx64` | 6569 | 6581 | 6510 | no Datasette, built-in drive |
| `c64gs` | 8565 | 8580 | 8500 | no keyboard, tape, IEC or BASIC |
| `c64-drean` | 6572 | 6581 | 6510 | PAL-N |

  - PAL-M (6573) is hidden.
  - ROMs in `src/public/roms/commodore/`: BASIC 901226-01, KERNAL 901227-01/02/03, SX-64 251104-04, C64GS 390852-01, CHARGEN 901225-01, 1541 DOS 325302-01/901229-05. Hashes are in `src/common/commodore/cbmRomSets.json`.
- **Core** (`commodore/c64/wasm/c64/`):
  - `c64.c`: the master tick per φ0 cycle.
  - `vic2.c`: cycle-exact VIC-II with badlines, BA/AEC, sprites, collisions, borders, light pen, per-revision flags, and a palette from Pepto's model with an optional PAL delay-line blend (`MC_C64_PAL_BLEND`).
  - CIAs: 6526 and 6526A, timers, TOD, serial register.
  - SID: 6581/8580 with analog stages. The filter has an accurate non-linear 6581 mode or a linear mode, plus a bias setting (`MC_C64_SID_FILTER`, `MC_C64_SID_FILTER_BIAS`).
  - `c64-memory.c`: PLA with its 32 modes; `c64-pot.c`; `c64-input.c`; `c64-tape.c`; `c64-audio.c`.
  - Cartridge port: CRT types Normal 8K/16K, Ultimax, Ocean (5), Magic Desk (19), EasyFlash (32, read-only), plus raw `.bin`/`.rom` (`CrtFile.ts`).
- **Drive 8: a 1541 with its own 6502 and two VIAs** (`drive1541.c`, `via6522.c`, `iec.c`, `gcr-disk.c`).
  - Real DOS, bit-level GCR.
  - Fast loaders (Krill, Spindle, Bitfire) work.
  - Drive motor and head sounds (`MC_C64_DRIVE_SOUND`).
  - The second CPU is debuggable (`drive8:`).
- **Disk formats:** D64 (with error bytes), G64 (read and write), P64 and NIB (read-only; written back as G64). NBZ is not read.
- **Tape:** Datasette with TAP v0/v1. v2 (C16) is refused. Record to blank tape is supported.
- **Programs:** `.prg`, `.p00`, `.t64` load directly.
- **Control ports:** joystick, paddles, 1351 mouse or none per port, with a port swap (`MC_C64_PORT1/2_DEVICE`, `MC_C64_SWAP_PORTS`).
- **Status:**
  - M1 shipped (COMMODORE_PLAN Phase 8, done 2026-12-05) at 6× realtime against a 10× target.
  - VICE testprogs pass lists are in `c64/wasm/*-pass.txt`; the remaining failures are pinned in `*-known.txt`.
  - The README section "Not yet modelled" is partly stale.
- **Planned, not started:** VIC-20 (M2, `plans/commodore/VIC20.md`), C16/C116/Plus/4 (M3, `TED_C16_PLUS4.md`), C128 (M4, `C128.md`, which would include the Z80).

---

### 14. Spectrum-family add-ons and disk systems

- **Beta 128 / TR-DOS** (`zx-spectrum-beta128.c`, a lazy WD1793):
  - Pentagon and Scorpion only, 2 drives;
  - `.trd` (read/write) and `.scl` (converted to a disk; save as `.trd`);
  - Create Disk File (TR-DOS 80/40 tracks, one or two sides);
  - Boot Disk in Drive A;
  - TR-DOS ROM shown as partition R2.
  - Files: `zxSpectrum128/Beta128Disks.ts`, `trdosFlows.ts`, `disk/trd/trdImage.ts`.
- **DivMMC** (`zx-spectrum-divmmc.c` shared with the Next, plus `zx-spectrum-divmmc-classic.c`):
  - 48K, 128K (sp128 timing) and +2A/+3/+2E/+3E;
  - 8K esxDOS ROM supplied by the user (`SETTING_EMU_ESXDOS_ROM`), 128K RAM, automap;
  - an SD card image (`.img` / `.hdf` / `.cim`) in its own media slot (`MEDIA_DIVMMC_SD_CARD`);
  - an NMI button.
- **ZX Interface 1 and Microdrives** (`zx-spectrum-if1.c`, `zxSpectrum/if1/*`, `microdrive/mdrImage.ts`):
  - 48K and 128K;
  - the second-edition ROM ships (`if1-2.rom`); a custom ROM can be set;
  - up to 8 drives in the core, 2 in the UI;
  - `.mdr` cartridges with insert, new blank, save as, write protect, boot and Fast Microdrive;
  - **RS232 and network are present but not connected**;
  - the "IN 0" hang is reproduced.
- **+3 floppy:** µPD765 and CPC DSK/EDSK (§3).
- **Not emulated:**
  - joysticks on 48K/128K/+3;
  - ZX Printer;
  - MGT +D/DISCiPLE as hardware (only the `.mgt` file system exists, in `src/common/diskfs/mgtfs.ts`);
  - Multiface on classic machines;
  - Pentagon 512/1024, SamRam, Spectrum SE and Didaktik (refused as snapshots).

### 15. Media and file formats (cross-cutting)

- **Tape (Spectrum family):**
  - TAP and TZX. The TZX parser covers blocks $10–$19, $20–$28, $2A, $2B, $30–$35, $40 and $5A, including CSW ($18) and generalized ($19) blocks (`src/emu/machines/tape/*`, `TzxReader.ts`, `TapReader.ts`, `TapeDevice.ts`).
  - Fast load is a ROM trap, with a real-time option, rewind, and auto "Load and run".
  - SAVE is captured as `.tzx` (`savedTapeTzx.ts`) into the project's `SavedFiles` folder or `~/Klive/SavedFiles`.
  - **No PZX and no standalone WAV/CSW for Spectrum.** WAV exists only for the Enterprise.
- **Other tapes:** ZX81/80 `.p/.81/.o/.80`; HT-1080Z `.cas/.cmd/.bas`; TVC `.cas` (machine detected from content); Enterprise `.tap/.wav`; SAM `.tap/.tzx`; C64 `.tap`, plus `.t64` programs.
- **Disks:**
  - +3 `.dsk` (standard and extended CPC DSK, weak sectors; blank types `ss/ds/sse/dse/dse80` in `disk/blank-dsk.ts`);
  - TR-DOS `.trd/.scl`; SAM `.mgt/.dsk/.sad/.sbt/.gz`; TVC and EP FAT12 `.dsk/.img`;
  - C64 `.d64/.g64/.p64/.nib`; Microdrive `.mdr`;
  - hard disk / SD `.img/.hdf/.cim` (FAT16/FAT32; `src/main/hard-disk-images.ts`, `src/main/fat32/*`).
- **Disk file systems** (Disk Explorer and File Manager, `src/common/diskfs/`): FAT, +3DOS, IDEDOS, TR-DOS, MDR, MGT (+D/DISCiPLE/SAM), CBM DOS, and tape-as-FS. Disk export of built code to dsk/trd/mdr: banked code is not supported yet (`diskExport.ts`).
- **Snapshots:**
  - Spectrum `.sna`, `.z80` (v1–v3) and `.szx`, read and write, with loss reporting (`src/common/spectrum/snapshot/*`). The machine is mapped automatically (16K/48K/NTSC/128/+2/+2A/+3/+3e/Pentagon/Timex/Scorpion). SZX links disks, Microdrive cartridges and the tape by name.
  - Z88 `.z88` (OZvm).
  - Next `.nex` (run and inspect).
  - C64 `.prg/.p00/.t64`.
- **RZX** v0.13 play, record, rollback and render-to-video on 48K/128K/+3 (`src/common/spectrum/rzx/*`, `zxSpectrum/rzx/*`, `zx-spectrum-rzx.c`). Signed files are not verified. External-snapshot and encrypted input blocks are refused.
- **Cartridges:** Timex `.dck`; C64 `.crt/.bin/.rom`; Enterprise IS-BASIC (built-in toggle); Z88 card images.
- **Klive state files:** `.kls` (chunked container with a core layout fingerprint; `src/common/machineState/*`, `src/emu/machines/state/wasmLayout.ts`, `wasmStateImage.ts`).
  - Supported for all 14 machine IDs (`STATE_MACHINES` in `src/main/machine-menus/state-menus.ts`). The machine-state guide lists fewer machines (outdated).
  - Spectrum states fall back to an embedded `.szx` when the layout changes.
  - The Next SD card is not stored in the state; only a fingerprint is kept.
  - Quick save/restore slot.

### 16. Runtime features

- **Run, pause, stop, restart, CPU reset, step into/over/out, source step** (`src/emu/machines/MachineController.ts`, `DebugStepMode.ts`, `FrameTerminationMode.ts`). Frame-paced execution. The debug loop runs inside the C core (`z80-debug-loop.c`).
- **Speed:** clock multipliers 1, 2, 4, 6, 8, 10, 12, 16, 20 and 24 (`CLOCK_MULTIPLIERS` in `emulator-levels.ts`). Disabled on the Next. Forced to 1× during RZX. Turbo is used automatically for fast-load and Fast Microdrive.
- **Audio pipeline:**
  - each core produces stereo samples at the host rate;
  - the renderer plays them through an AudioWorklet (`src/renderer/features/emulator/AudioRenderer.ts`, `Sampling.worklet.js`, `useEmulatorAudio.ts`);
  - volume levels Mute, Low (0.2), Medium (0.4), High (0.8) and Highest (1.0);
  - **audio mixer** per source with mute, solo, gain up to 1.5×, and spectrum/scope/spectrogram views (`src/common/audio/*`, `audioMixerMonitor.ts`, per-core `*-audio-channels.c`; plan done). Sources per machine are listed in `docs/.../guides/emulator/audio-mixer.mdx`; the list is missing SAM and C64.
- **Display:**
  - zoom steps, scanline effect, TV noise (ZX80/81), sharp scaling (`scanlineEffect.ts`, `tvNoiseEffect.ts`, `sharpScale.ts`);
  - instant screen and beam-position overlay while paused (`BEAM_POSITION_MACHINE_IDS`);
  - Next layer strip and pixel probe;
  - **full-screen mode** with edge-reveal bars (`src/main/emu-full-screen-mode.ts`, `renderer/appEmu/fullScreen/*`; plan done);
  - stay-on-top, fit window.
- **Media strip:** tape, disks, Microdrives, cartridges, drive LED and track (`MEDIA_INFO_MACHINE_IDS`). Z88 slots have their own strip (`renderer/appEmu/machines/*`).
- **Keyboard:**
  - per-machine positional host mappings (`*KeyMappings.ts` in each machine folder);
  - text typers for IDE flows (`*Typer.ts`);
  - virtual keyboards for Sp48 (also Timex), Sp128 (also +3, Scorpion, Pentagon), Next, ZX81, ZX80, Z88 (7 layouts), HT-1080Z, TVC, Enterprise, SAM and C64 (none on the C64GS) (`src/renderer/appEmu/Keyboard/*`);
  - the keyboard panel height can be resized per machine.
- **Joysticks and mouse:** the host keyboard or a gamepad drives the Next, Timex, Enterprise and C64 joysticks. Mouse capture drives the Next Kempston mouse, the C64 1351 and paddles, and the SAM mouse.
- **Video recording:** bundled FFmpeg; MP4, WebM or MKV; emulator-only or IDE plus emulator (`src/main/recording`, `renderer/appEmu/recording`).
- **Machine selection:** favourites, the hardware sheet, and "download needed" badges for Next models.
- **Custom ROM settings:** 48K, TR-DOS, esxDOS, IF1, Timex ×3, Scorpion.
- **IDE flows needing known ROM entry points:** code injection/Run, tape-load flows, disk boot and Microdrive boot.


---

## Part 2. Debugging, reverse debugging and analysis

**Docs lag the code on machine coverage.** The docs often say "every Z80 machine". The machine registry (`src/common/machines/machine-registry.ts`) sets `MF_EXEC_HISTORY`, `MF_REVERSE_DEBUG` and `MF_PROFILE` on all 14 machine families:
- ZX Spectrum 48K/16K/NTSC, ZX Spectrum 128K (Pentagon is a model of it), ZX Spectrum +2A/+3/+2E/+3E, ZX Spectrum Next
- Timex TC2048/TC2068/TS2068, Scorpion ZS-256
- Cambridge Z88, ZX80, ZX81, HT-1080Z
- Videoton TVC, Enterprise 64/128, SAM Coupé, Commodore 64

The per-machine decoders behind this are `src/common/history/contexts/index.ts` (history) and `src/common/profile/layouts/index.ts` (profiler).

**One feature switch gates a whole group.** `features.advancedDebugging` (`src/common/features/advancedDebugging.ts`) is on by default and is read once at startup. Off, it hides and disables the execution history, step back, reverse debugging, `.klr` recordings, coverage and heat map, the profiler and unit tests.

---

### 1. Run control and stepping
- **Start / Pause / Continue / Continue Debugging / Stop / Restart**, with a Run vs Debug split button. Restart rebuilds and reruns in the same mode. All machines. Docs: `docs/content/en/guides/debugging/run-debug.mdx`. Commands: `em-start` (`:s`), `em-debug` (`:d`), `em-pause` (`:p`), `em-stop` (`:h`), `em-restart` (`:r`) in `src/renderer/appIde/commands/MachineCommands.ts`.
- **Step Into / Step Over / Step Out** (`em-sti` `:`, `em-sto` `.`, `em-out` `:o`).
  - Step Over runs a whole CALL, RST or block instruction (LDIR).
  - Step Out uses the core's step-out shadow stack.
  - Machine-specific inline-byte calls are stepped over as one unit: Enterprise `RST 30h` + EXOS function byte, SAM `RST 8` + hook byte, TVC `RST 30h`.
  - Keys: F11/F12, F10, Shift+F11/F12.
- **Source-level stepping** for Boriel BASIC and z88dk/sccz80 C (SDCC builds are disassembly-only); Klive BASIC exists but is switched off.
  - Step-mode toggle: statements vs Z80 instructions (`em-src on|off`, `-i` also stops inside interrupt handlers).
  - **Step Over Line** (Shift+F10, `em-stl`).
  - **Step Into Target**: a drop-down of the routines the statement calls (`em-sit`).
  - **Run to frame** (`em-rtf`).
  - **Just My Code** (`em-jmc`) and **Stop at runtime errors** (`em-err`).
  - Language plugins: `src/renderer/appIde/debugger/languages/{basic,c,registry}.ts`; model in `src/renderer/appIde/debugger/source/*` (`step-targets.ts`, `call-stack-model.ts`, `variables-model.ts`, `value-decoder.ts`, `watch-expression.ts`).
- **Run to Cursor / `run-to`** (`rtc`): a temporary, session-owned breakpoint that is never saved. `src/renderer/appIde/commands/RunToCursorCommand.ts`.
  - Accepts every `bp-set` address form, including `05:+$0100`, `cu:` and `sp:`.
  - Also: editor context menu, Ctrl/Cmd+click in the Disassembly gutter, "Run to Here".
  - Refused while running in normal (non-debug) mode.
- **NEX launch** (Next): `nex-run <file> [-d] [-e]`. It copies the file to the SD card's `_klive/`, boots NextZXOS and types `.nexload`. `-e` sets a one-shot breakpoint at the NEX entry point. Explorer and NEX-tab buttons do the same. `src/renderer/appIde/commands/NexLaunchCommand.ts`; record of decisions in `dev/ai/nex-debugging.md`.
- **Snapshot, state and media launch in debug mode**, stopping at the saved PC: `zx-snapshot`, `state-load`, `z88-snapshot`, `tape-load -d/-e`, `zx-rzx -d`.
- **Register and memory editing**:
  - `setz80reg` (`sr`, Z80 registers incl. WZ) in `SetZ80RegisterCommand.ts`.
  - `setmem` (`sm`; 8/16/24/32-bit, `-be`) in `SetMemoryContentCommand.ts`, plus `src/renderer/appIde/dialogs/SetMemoryDialog.tsx`.
  - Editing while in the past asks to "take over" (section 6).
- **Automation API** (headless or external): `machine.debug`, `machine.step`, `cpu.get`/`cpu.set`, `memory.read`/`memory.write`, `breakpoints.list`/`set`/`remove`/`clear`, `events.subscribe`. `src/common/automation/protocol.ts`; headless helpers in `src/common/headless/`.
- **Settings › Debugging** (`src/common/settings/settings-pages.ts`, `src/common/settings/setting-const.ts`):
  - step in interrupts, Just My Code, stop on errors, sync breakpoints, group breakpoints by kind;
  - advanced debugging, reverse debugging, reverse-debug memory budget;
  - coverage/profile reset on start and after injection, counters on/off, coverage line tint, profiler inlays.
- **Debug menu extras**: "Sync Source with Breakpoint", "Debugger Settings...".

### 2. Breakpoints

#### 2.1 Kinds
Model: `src/common/abstractions/BreakpointInfo.ts`. Commands: `src/renderer/appIde/commands/BreakpointCommands.ts`. Docs: `guides/debugging/breakpoints.mdx`, `guides/next/next-breakpoints.mdx`, `reference/commands.mdx`.

- **Execution**: all machines.
- **Memory read / memory write**: data access only (opcode fetches do not count). `-len 1..65536` watches a range.
- **I/O read / I/O write**: 16-bit port with an optional mask `-m`. Z80 machines only; hidden on the 6502.
- **Partition-scoped**: `r1:$32ac`, `B12:$C000`, Next `X0`, `DM`, `M0-MF`, `00-DF`, `U00-UFF`. Fires only while that partition is paged in.
  - Old Next names `Q0`/`Q1` are still accepted.
  - Not offered on the C64.
- **Bank-relative** `<bank>:+<offset>`, with 16K bank numbering. Fires wherever the bank is paged in.
  - Next (00-6F, resolved to the 8K half), 128K/+3/Pentagon (00-07), Scorpion (00-0F).
  - 48K and Timex use 128K numbering (bank 5/2/0).
  - Not ZX80/ZX81; not I/O.
  - Also as memory watchpoints (`05:+$0100 -w`).
- **Annotation-label-anchored**: `07:MainLoop` follows the label when the code moves.
- **ROM-label**: `ROM:SA_BYTES`, scoped to the ROM page.
- **Watch-symbol watchpoint** `WS:<symbol>`: follows the build symbol across rebuilds; created from the Watch panel.
- **Source-line**: `[file.asm]:12`, resolved at build time. Also per-statement inline markers on ZX BASIC lines (`src/renderer/features/editor/monaco/statementBreakpoints.ts`).
- **ZX Spectrum Next hardware stops** (event-based, no address). All support condition, hit count, logpoint and one-shot.
  - NextReg write `nr:$07[=$03/$0f]`, with `-v`, `-m`, `-c` (also Copper writes). It reports old → new value and the writer PC and partition. `nr:$02` stops *before* the reset is carried out.
  - Copper instruction `cu:$000-$3FF`: a MOVE when issued, a WAIT when satisfied. Logic in `src/renderer/features/copper/copperSourceBreakpoints.ts` (margin of a `.copper` line).
  - Sprite attribute write `sp:$00-$7F [-attr 0,1|0-3]`, through port $57 or the NextReg mirrors, by the CPU, DMA or Copper. Logic in `src/common/zxnext/sprites/spriteBreakpoints.ts`.
  - Palette write `pal:ula|l2|spr|tm|any[1|2][:$nn[-$mm]]`, `pal:tm:live` (bank flip), `-c`, `-changed`. Condition vars `palNew`, `palOld`, `palSlot`, `palIndex`. Single-steps while enabled (slower). `src/common/zxnext/palette/paletteStops.ts`.
  - Interrupt event `int:ack[:src]`, `int:lost[:src]`, `int:retn`, `int:reti`, `int:wait:<T>[:src]`, `int:nmi[:multiface|divmmc]`. `src/common/zxnext/interrupts/interruptStops.ts`.
  - DMA event `dma:enable|load|end|count:N|write:$a-$b|held:T|problem`. `src/common/zxnext/dma/dmaStops.ts`.
- **6502 / C64 multi-CPU breakpoints** (`BreakpointInfo.cpuIndex`): drive 8's 6502 has its own breakpoints, e.g. `drive8:$EB4B`.

#### 2.2 Modifiers and owners
- **One-shot** (`-once`, Shift+click): removed after the first stop that its condition and hit rule allow; never saved.
- **Hit-count rules** `-hit N | =N | >N | >=N | <N | <=N | *N` (1-65535). Counters reset on machine restart or `bp-reset-hits` (`bprh`).
- **Enable/disable** (`bp-en`/`be`, `-d`).
- **Owners/persistence**: project (`.kliveproject`), annotation sidecar (`<file>.dis`, incl. `.nex.dis`), session, source-comment annotation, unit test. `BreakpointOwner` in `BreakpointInfo.ts`.

#### 2.3 Conditions, logpoints and source-comment breakpoints
**Conditions** (`-if`). Evaluated inside the WASM core (`src/emu/z80/wasm/z80-condition.c`); compiled in `src/common/utils/breakpoint-condition/` (`condition-lexer.ts`, `-parser.ts`, `-bytecode.ts`, `-checker.ts`, `-machine.ts`, `-types.ts`, `integer-symbols.ts`). The language:
- Registers incl. shadow registers and WZ; flags SF ZF YF HF XF PVF NF CF; `VAL` and `ADDR` (not on execution breakpoints).
- Memory reads `[a]`, `b`, `w`, `wbe`, `l`, `lbe`, signed variants; partition and bank reads `b[05:$C010]`, `b[0A:+$0100]`, `b[05:Label]`.
- Functions: `page()`, `nr()`, `s8`/`s16`/`s32`, `tstates()`, `cpufreq()`, `frame()`, `slots()`.
- Strings, characters, partition literals `@B5`, C-like operators. Build labels, re-resolved after each build.
- Inactive (hollow mark) when a label is undefined; checked at set time with a column caret.
- The 6502 has its own register vocabulary (plan: `dev/plans/commodore/CPU_NEUTRAL_DEBUGGING.md` §3.3).

**Logpoints** (`-log "..."`). `src/common/utils/breakpoint-condition/logpoint-template.ts`.
- `{expr[:hex8|hex16|uint8|uint16|int8|int16|bits|string]}` placeholders and `[GROUP]` prefixes.
- Log pane line format `[GROUP] msg @ $addr`, at most 256 lines per frame.
- Groups: `lp-en`/`lpe`, `lp-groups`/`lpg`.
- Docs say Z80 machines only.

**DeZog source-comment breakpoints**: `LOGPOINT`, `ASSERTION` (stops when false, C precedence), `WPMEM [addr[,len[,r|w|rw]]]`.
- Klive assembler and sjasmplus (needs `SLDOPT COMMENT ...`).
- Build-owned: cannot be deleted, can be disabled. Switches `as-en`/`ase`, `wp-en`/`wpe`.
- Parser/printer: `src/common/utils/breakpoint-condition/dezog/{dezog-parser,dezog-printer,wpmem-args}.ts`. Docs: `guides/debugging/source-comment-breakpoints.mdx`.

#### 2.4 Breakpoint UI and commands
- **Commands**: `bp-set` (`bp`), `bp-del` (`bd`), `bp-en` (`be`), `bp-list` (`bpl`; prints `bp-set`-syntax lines plus comment breakpoints), `bp-ea` (`eab`), `bp-reset-hits`.
- **Editor margin marks**: dot, dot with "=", hollow, dot with "1", diamond. Margin menu (`src/renderer/features/editor/monaco/marginBreakpointMenu.ts`) offers Add / One-Shot / Conditional / Logpoint, Edit Condition, Edit Hit Count, Convert to Logpoint, Remove/Keep After It Stops, Disable, Reset Hit Count.
- **Breakpoints panel** (`src/renderer/appIde/SideBarPanels/BreakpointsPanel.tsx`, `BreakpointsBadge.tsx`):
  - enable checkbox, type icon, resolved address, disassembly, live hits/rule/condition;
  - group by kind; Add to Watch;
  - sections for LOGPOINT/ASSERTION/WPMEM comments and log groups;
  - Next stops show old → new value.
- **Breakpoint dialog** (`src/renderer/appIde/dialogs/BreakpointDialog.tsx`, `useBreakpointDialog.ts`, `src/renderer/appIde/utils/breakpoint-*.ts`):
  - pages Trigger / Condition / Action with summaries;
  - CPU types plus Next hardware types (NextReg, Copper, Sprite with per-byte checkboxes, Palette, Interrupt event, DMA event);
  - Length, Port mask, Partition, Enabled, Hits so far + Reset.
- **Disassembly gutter**: right-click to toggle, double-click to edit, Shift+click for one-shot, Ctrl/Cmd+click for run-to. `src/renderer/appIde/DocumentPanels/BreakpointIndicator.tsx`, `breakpointRowMatch.ts`.

### 3. Watch, call stack, variables, system variables
- **Watch panel** (`src/renderer/appIde/SideBarPanels/WatchPanel.tsx`, `WatchBadge.tsx`; `src/renderer/appIde/commands/WatchCommands.ts`).
  - `w-add [>]sym[:b|w|-w|l|-l|f|a|s[:len]]`, `w-del`, `w-list`, `w-ea`.
  - Row menu: Break on write / read / access (creates `WS:` watchpoints). Shows a glyph when a memory breakpoint covers the bytes.
  - **[planned]** Annotation labels in the Watch panel (`dev/plans/NEX_DEBUGGING_FOLLOWUP_PLAN.md` §2).
- **Call Stack panel** (`src/renderer/appIde/SideBarPanels/CallStackPanel.tsx`, `src/renderer/appIde/debugger/source/SourceCallStack.tsx`).
  - Source frames: SUB, FUNCTION, C function; Go to / Run to this frame.
  - Assembly: top 16 stack words with `LABEL+off` names.
  - In history: rebuilt from recorded CALL/RST/INT/NMI (`src/renderer/appIde/debugger/history/HistoricalCallStack.tsx`).
  - C64 uses the 6502 stack.
- **Variables panel** (`src/renderer/appIde/debugger/source/VariablesPanel.tsx`). Source-level programs only.
  - Sections: Returned, Locals, Globals, Watch (BASIC expressions).
  - Edit values; z88dk C scalars and pointers only.
- **System Variables panel** (`src/renderer/appIde/SideBarPanels/SysVarsPanel.tsx`): filter, changed highlight, bit tooltips, collapsible arrays.
  - Tables for 48K, 128K, +3E, Next, ZX80, ZX81, Enterprise (EXOS variables), SAM, C64: `src/emu/machines/*/*SysVars.ts`.
  - The same names label disassembly operands (`src/renderer/appIde/disassemblers/sys-var-operand-labels.ts`, `src/renderer/appIde/DocumentPanels/useSysVarOperandLabels.ts`, `src/renderer/appIde/annotations/romSysVars.ts`).
- **Measuring T-states**: the CPU panel's `TSP` (T-states since the last resume) and `CLK`. Docs: `guides/debugging/measure-t-states.mdx`.

### 4. Machine-state side-bar panels (Debug / Machine info activities)
All are registered in `src/renderer/registry.ts` with `requireFeature`/`restrictTo`. Files are in `src/renderer/appIde/SideBarPanels/` unless noted.
- **Z80 CPU** (`Z80CpuPanel.tsx`), all Z80 machines.
  - F flags; AF..HL', IX, IY, PC, SP, I, R, WZ.
  - LMR/LMW (last memory read/write), IRV/IWV (last I/O read/write), IM, SNZ, IF1/IF2, INT, HLT, CLK, TSP.
  - History band: step, frame, Present link, changed registers with "Now:" value.
- **6502 CPU** (`M6502CpuPanel.tsx`), C64. A, X, Y, S, P (NV-BDIZC), PC, port $00/$01, cycles, interrupt lines, jammed. CPU selector C64 / drive 8 (`src/renderer/features/cpus/cpuChoices.ts`).
- **ULA & I/O** (`UlaPanel.tsx`), Spectrum family.
  - FCL, FRM, RAS, POS, PIX phase, BOR, FLO (floating bus), CON/LCO (contention), EAR/MIC, ROMP/RAMB.
  - Clickable keyboard lines KL0-KL7.
- **BLINK** (`BlinkPanel.tsx`), Z88: COM/INT/STA/TMK/TSTA, timers, screen bases, SR0-SR3, keyboard.
- **PSG (AY-3-8912)** (`PsgPanel.tsx`): 128K, +3, Timex, Scorpion, HT-1080Z.
- **NEC uPD765 log** (`NecUpd765Panel.tsx`): disk-equipped models. Floppy controller port traffic with phase and comments.
- **TVC Video** (`TvcVideoPanel.tsx`): registers, counters, mode, palette and border, blanking and IRQ, paging ports.
- **Enterprise NICK** (`EpNickPanel.tsx`): ports, beam line and slot, the current LPB decoded, the whole LPT. **DAVE** (`EpDavePanel.tsx`): page registers, interrupts, wait states, sound channels.
- **SAM ASIC** (`SamAsicPanel.tsx`): paging, mode, page, border, 16 palette entries, line interrupt, status, beam and contention. **SAA 1099** (`SamSaaPanel.tsx`): channels, noise, envelopes.
- **C64 panels**: all read without side effects (no collision-latch clearing).
  - **VIC-II** (`C64VicPanel.tsx`): beam, badline, BA/AEC, VC/VCBASE/RC/VMLI, border flip-flops, modes, memory pointers, colours, sprites.
  - **CIA** (`C64CiaPanel.tsx`, CIA1/2 selector): ports, timers, TOD clock, interrupts.
  - **SID** (`C64SidPanel.tsx`): voices, filter, volume.
  - **1541 Drive** (`C64DrivePanel.tsx`): disk, head, motor, zone, SYNC, both VIAs.
- **ZX Spectrum Next panels**:
  - **Next Memory Mapping** (`MemMappingPanel.tsx`): all-RAM mode, ROM, bank, ports 7FFD/1FFD/DFFD/EFF7/L2/Timex, DivMMC, Page 0-7 (8K bank, 16K bank, read/write offsets, NEX bank tooltip).
  - **Next Palettes** (`PalettePanel.tsx`): 4 devices × 2 banks, live-bank mark, pin the other bank, grid, written and breakpoint dots; pops out to the Palette document.
  - **Copper**, **Interrupts**, **DMA**: see section 9.
- **History banners**: with reverse debugging off, panels say "shows the present" (`src/renderer/appIde/debugger/history/HistoryBanner.tsx`, `HistoryPresentBanner.tsx`).

### 5. Memory and disassembly views
Plan: `dev/plans/MEMORY_DISASSEMBLY_VIEWS_PLAN.md` is **implemented** (2026-11-18). **[partial]** Open items:
- copy or export of a *selected range* from the Disassembly view;
- flow-arrow lanes break across synopsis rows.

**Shared frame** (`src/renderer/features/memoryMap/*`):
- Toolbar Go to: address, register, label, or `partition:offset`.
- Memory map bar: paging cells, ROM hatching, PC/SP ticks, heat strip.
- Partition row with chips, Paged-in and Recent partitions, and a **Bank map** (Ctrl+B).
  - Cell kind: ROM, RAM, card, flash, EPROM, DivMMC, mirror, empty.
  - Slot badge; Next role bar (ULA screen, shadow, Layer 2, tilemap); changed dot; filter.
- Register strip (incl. an F chip with flag letters).
- Partition naming and info: `src/common/annotations/partitionInfo.ts`, `src/renderer/features/memoryMap/partitionText.ts`.

**Memory view** (`src/renderer/features/memory/MemoryPanel.tsx`, `MemoryDumpSection.tsx`, `MemoryInspector.tsx`; command `show-memory`/`shmem`, `hide-memory`).
- Toolbar: 8/16/32 bytes per row, Hex/Dec, Chars (machine charset incl. PETSCII and HT-1080Z characters), Labels gutter with register tags, Heat selector, Follow register, Inspector.
- Byte marks: changed-since-last-stop dots, breakpoint underline, DMA transfer tint.
- Type-over editing of RAM bytes.
- Find: bytes with `??` wildcards, quoted text, or a label; across the View or All partitions (cap 1000).
- Inspector:
  - location; values (signed, binary, char, word in both byte orders, dword);
  - Edit 1/2/4 bytes; selection sum/XOR, Copy hex, Copy as `.defb`, Show as graphics;
  - instructions at the cursor; heat counts;
  - Breakpoint here, Break on write (bank-relative for RAM banks), Watch as word.

**Disassembly view** (`src/renderer/appIde/DocumentPanels/DisassemblyPanel.tsx`, `DisassemblyRow.tsx`, `DisassemblyInspector.tsx`, `flowGutter.ts`, `branchVerdict.ts`, `printedReferences.ts`, `disassemblyRowMenu.ts`, `listingRows.ts`; commands `show-disass`/`shdis`, `hide-disassembly`).
- Follow PC (about 1024 bytes) or full 64K or one partition at an Origin. RAM and Screen toggles. Hex/Dec. Sys vars and ROM labels toggles.
- **Flow arrows**: up to 8 lanes, dashed for conditional jumps, stubs for long or off-listing jumps.
- **Branch verdicts** (Z80/Z80N only): up, down, hook, left, dashed and straight marks. Certain at PC, speculative elsewhere. The PC readout gives target, deciding condition, flag and T-states. Indeterminate cases: `JP (C)`, `RET cc` away from PC.
- Label reference counts (`◂ 3`) with a Referred-to-by list. Find with F3 / Shift+F3.
- Inspector: instruction, bytes, length, T-states taken/not taken; verdict; operands incl. indirect operands resolved from registers and NEXTREG links; references; annotation editing; breakpoint actions; Show in Memory (Ctrl+M).
- Coverage bar column and a "detected from coverage" rail.
- Empty Z88 card slot shown as a single row.
- CPU selector on the C64 (C64 vs drive 8).
- Live annotated disassembly: `src/renderer/appIde/annotations/liveAnnotatedDisassembly.ts`, `annotatedDisassembly.ts`.

**`dis <start> <end> [-d] [-c] [-lc]`**: disassembly to a document (`src/renderer/appIde/commands/DisassemblyCommand.ts`). **[partial]** Current 64K only, no banks.

**Static memory dumps** for file viewers (NEX banks, snapshots, tape blocks): `src/renderer/appIde/DocumentPanels/StaticMemoryView.tsx`, `src/renderer/features/memory/StaticMemoryDump.tsx`, plus a Graphics view mode.

**Disassemblers** (`src/renderer/appIde/disassemblers/`; `createDisassembler.ts` picks by CPU kind):
- `z80-disassembler/z80-disassembler.ts`: full Z80 with undocumented opcodes, Z80N extended set gated by option, T-states, branch metadata (`z80-branch-info.ts`).
- Custom per-machine/ROM decoders (`custom-disassembly.ts`, `rom-gated-disassembler.ts` gates on ROM identity):
  - 48K ROM: `RST 08` report code, `RST 28` calculator literals (`zx-spectrum-48-disassembler.ts`).
  - 128K editor ROM: `RST 28` → `.defw`, `CALL $05AC` + error byte (`zx-spectrum-128-editor-disassembler.ts`).
  - NextZXOS ROM-to-ROM stubs and inlines (`nextzxos-disassembler.ts`, `zx-spectrum-next-disassembler.ts`).
  - ZX80 `RST 08` (`zx80-disassembler.ts`); ZX81 `RST 08`/`RST 28` (`zx81-disassembler.ts`).
  - Z88 OZ calls after `RST 20h` (`z88-custom.disassembler.ts`).
  - HT-1080Z `RST 08` syntax byte and ROM tables as data (`ht1080z-disassembler.ts`).
  - TVC `RST 30h` OS function (`tvc-disassembler.ts`).
  - Enterprise `RST 30h` EXOS function names and IS-BASIC `RST 10h` lists (`ep-disassembler.ts`).
  - SAM `RST 8` error code / DOS hook (`sam-disassembler.ts`).
- `m6502-disassembler/m6502-disassembler.ts`: full NMOS 6502 with undocumented opcodes under an option, cycle counts incl. page-cross and taken-branch costs, KERNAL jump-table names.

### 6. Execution history, step back and reverse debugging (time travel)
Docs: `guides/debugging/execution-history.mdx`, `guides/debugging/reverse-debugging.mdx`. Commands: `src/renderer/appIde/commands/HistoryCommands.ts`, `ClearHistoryCommand.ts`, `reverseDebugFork.ts`.

**Execution History recording**:
- Debug sessions only. Ring buffer: 131,072 records on the Next, 65,536 elsewhere.
- Core side: `z80-history.*`; 6502 side `m6502-history.c` (C64 CPU only, not drive 8).
- Readers: `src/emu/machines/history/{HistoryCursor,WasmHistoryReader,WasmHistorySource}.ts`; record decoding `src/common/history/{historyRecord,historyRow,historyTypes,flowKind,registerDiff}.ts`.
- Per-machine memory context decoders: `src/common/history/contexts/*.ts` for sp48, sp128, Scorpion, spp3e, Timex, Z88, ZX80/81, HT-1080Z, TVC, EP, SAM, Next (incl. the DMA-hold event), C64.

**Execution History document** (`src/renderer/appIde/DocumentPanels/ExecutionHistoryPanel.tsx`, `src/renderer/features/history/*`).
- Columns: Step, Time (frame tact; 28 MHz ticks on the Next, cycles on the 6502), Address with partition at the time, executed Bytes (catches self-modifying code), Instruction with labels, Source, Changes (`HL=8001 Z↑ C↓`).
- Pseudo-rows: IM2 interrupt, NMI, `HALT ×n`, ZX80/81 `Display NOPs ×32`, Next `DMA held the bus …`.
- Detail pane: registers before and after, plus the memory map at the time (DivMMC and CPU speed on the Next, Timex chunk source, Z88 segments).
- **Fold interrupts** (`src/common/history/serviceSpans.ts`; on by default for ZX80/81).
- Filter: address, range, label, or instruction text.
- Context menu: Show in disassembly/memory, Copy row(s), Set breakpoint here.
- Commands: `show-history` (`shhist`), `hide-history` (`hhist`), `history [n]`, `history-clear` (`hclr`).

**Trace export** `history-export` (`hexp`) to text or CSV (`src/common/history/{historyExport,csv}.ts`, `src/renderer/features/history/historyTrace.ts`).
- Range `-from/-to -n|#seq`, `-count`.
- Columns `default|viewer|all|list` (`seq step frame tact addr bytes instr source changes regs flags ctx`).
- `-absolute`, `-repeats`, `-nointerrupts`, `-nomarkers`, `-filter`, `-noheader`, `-bom`, `-f`.
- Diff-friendly defaults (relative time, `HALT ×*`). Also Debug › Export Execution History… and a row-menu export.

**Lite step back** (reverse debugging off): registers only, memory stays at the present. `src/common/history/{reverseStep,historyNavigation,historyCondition}.ts`.
- Reverse Continue searches recorded execution breakpoints; conditions that read only registers and flags are evaluated against the recorded registers, other conditions count as hit.
- Status bar `⟲ History −42`; dashed outline on disassembly rows whose bytes changed since.

**Full reverse debugging** (default on in debug sessions; `emuOptions.reverseDebugging`):
- Keyframes plus an input journal, replayed deterministically to the exact instruction: `src/emu/machines/reverse/{Timeline,KeyframeStore,InputJournal,ReplayEngine,ReplayStateProvider,IReplayHostSync,JournalingExports,SdUndoLog,coreMemoryWrites,exportContract,timelinePosition,timelineRecording}.ts`; `src/common/history/reverseDebugText.ts`.
- Memory budget: Automatic (512 MB or 1/16 of RAM) or fixed. Range is minutes of machine time.
- Commands and keys:
  - Step Back (`step-back`/`stb`, Alt/Option+F11/F12), Step Forward (`step-forward`/`stf`).
  - Reverse Step Over (`step-back-over`/`stbo`), Reverse Step Out (`step-back-out`/`stbu`).
  - Reverse Continue (`reverse-continue`/`rcont`): every breakpoint kind, incl. memory-write "reverse watchpoints" (last write to an address) and Next NextReg/Copper stops; searched keyframe interval by interval; cancel with `reverse-continue-cancel`/`rcancel`.
  - Return to Present (`history-present`/`hpres`), `history-goto -n|#seq`.
  - Take over here (`history-take-over [-y]`/`htake`): discards the future. Undoes Next SD card writes (SdUndoLog), restores disks, lists tape files that remain.
- Step/Continue/Run to Cursor from the past *replay* with breakpoints active and recorded input; live keys are ignored while in the past.
- Source stepping works backwards by statements; interrupts are skipped as units.
- Status bar states: `⟲ −1.24 s · step −n`, "before the history window", "Replaying", "Searching back…", "Reverse debugging stopped".
- Limits:
  - A replay mismatch stops reverse debugging for the session.
  - Snapshot or state load, reset, or code inject ends the timeline.
  - C64: a stop inside drive-8 owed cycles ends the timeline (D-7.8, `dev/plans/commodore/IDE_INTEGRATION.md`).

**Debug recordings `.klr`** (`src/common/debugRecording/{debugRecordingFile,debugRecordingTypes}.ts`, `src/renderer/appEmu/machines/debugRecordingFile.ts`, `src/renderer/appIde/commands/DebugRecordingCommands.ts`, `debugRecordingSources.ts`; viewer `src/renderer/appIde/DocumentPanels/DebugRecording/DebugRecordingViewerPanel.tsx`; `src/renderer/features/documents/DebugRecordingLaunchMenu`). Docs: `guides/debugging/debug-recordings.mdx`.
- Contents: keyframes, inputs (keys, joystick, mouse, tape blocks, every Next SD sector read), breakpoints and watches (loaded as session breakpoints), source file fingerprints (or the sources with `-sources`), media names.
- `debug-recording-save`/`drsave` `[-from] [-sparse] [-sources] [-f] [-note]`.
- `debug-recording-load`/`drload` `[-start] [-verify] [-nobreakpoints] [-y]`.
- Same emulator-core build only; otherwise offers the end state. Opens via menu, File › Open, drag-drop or the Explorer viewer.

**Machine state files `.kls`** (`state-save`/`ssave`, `state-load`/`sload`; `src/renderer/appIde/commands/MachineStateCommands.ts`; viewer `src/renderer/appIde/DocumentPanels/MachineState/MachineStateViewerPanel.tsx`): complete-state checkpoints, loaded in debug mode.

**RZX** (Spectrum 48/128/+3E). Commands in `src/renderer/appIde/commands/RzxCommands.ts`; viewer `src/renderer/appIde/DocumentPanels/Spectrum/RzxViewerPanel.tsx`.
- `zx-rzx` (`rzx`, `-d` debug, `-s` segment); desync pauses at the instruction.
- `zx-rzx-record`, `zx-rzx-stop`, `zx-rzx-rollback [n]`, `zx-rzx-point`.
- `zx-rzx-video [-t]` (FFmpeg).

### 7. Code coverage, heat map and profiler
Docs: `guides/analysis/code-coverage.mdx`, `guides/analysis/profiler.mdx`.

**Coverage** (`coverage on [-nocounts]|off|reset|status|export|load|smc`, `cov`; `coverage-reset`/`covr`; `memory-heat off|exec|read|write|all`; `src/renderer/appIde/commands/CoverageCommands.ts`; `src/common/profile/{coverageModel,coverageExport,smcReport,z80InstructionLength,m6502InstructionLength}.ts`; `src/renderer/features/coverage/{heatModel,useCoverageDecorations}.ts`).
- Per-byte flags: executed, code, read, written, self-modified.
- Counts and time per 8K page; Next and Z88 keep counts for the first 64 pages only.
- Per-bank line coverage. Editor strip (full/half/hollow bar) plus optional tint.
- Disassembly coverage column; memory heat map with 5 log-scale steps; SMC outline and report.
- Exports: LCOV, CSV (`ECRWSX` flags), `.kcov`; merge with `coverage load`.
- Reset on start and after injection (settings). Replays never count.
- Time split includes HALT, interrupt acknowledge, DMA (Next), snooze (Z88).

**Profiler** (`profile start [-calls] [-at] [-until]|stop|reset|status|top [n] [-by self|inclusive|calls] [-waiting]|export`, `prof`; `profile-start`/`pst`, `profile-stop`/`psp`, `show-profiler`/`shprof`, `hide-profiler`/`hprof`; `src/renderer/appIde/commands/ProfileCommands.ts`).
- Model and export: `src/common/profile/{profileTypes,profileRollup,routineMap,profileExport}.ts`, `src/emu/machines/profile/{WasmProfileReader,WasmProfileSource,profileViews}.ts`.
- Exact per-instruction timing (no sampling); built on coverage counters.
- **Profiler document** (`src/renderer/appIde/DocumentPanels/ProfilerPanel.tsx`, `src/renderer/features/profiler/{profilerModel,profilerInlays}.ts`):
  - Routines tab: Self, Self %, Calls, Instr, Per call, Per frame, Source; italic pseudo-rows for interrupt acknowledge, DMA hold, Snooze, HALT; "Hide waiting".
  - Addresses tab (Fuse-style).
  - Call tree tab: inclusive/exclusive time, roots "(entered before profiling)" and one per interrupt handler, recursion marked ↺.
  - Callers tab.
- Routine sources in priority order: source-level callables → `.proc` blocks → global labels (sjasmplus page-aware) → call targets → 256-byte blocks.
- Shadow stack handles RET unwinding, PUSH/RET jumps, tail calls, stack switches (counted), depth over 256, and table-full "(other)".
- Editor inlays at each routine's first line.
- Exports: speedscope JSON, callgrind, CSV (routines or `-addresses`), Fuse `.prof`.

### 8. Analysis and reverse-engineering tools
Docs: `guides/analysis/*.mdx`. Patterns: `dev/patterns/reverse-engineering-tools.md`, `dev/patterns/annotations.md`.

**Annotations (`.dis` sidecars, "active annotation set")**.
- Bank spaces for all 14 machine families (`src/common/annotations/bankSpace.ts`; the docs list fewer).
- Code: `src/renderer/appIde/annotations/*`, incl. `activeAnnotationSet.ts`, `annotationSidecar*.ts`, `annotationEdits.ts`, `liveAnnotationEditing.ts`, `goToDefinition.ts`, `labelReferences.ts`, `symbolResolver.ts`, `useAddressSymbols.ts`, `machineLabels.ts`, `importedLabels.ts`, `programAnnotations.ts`.
- The active set is chosen automatically by `nex-run`, `zx-snapshot`, `tape-load` (ZX80/81) and project open (`annotations.dis`).
- Commands (`src/renderer/appIde/commands/AnnotationSetCommands.ts`): `ann-new [-m machine]`, `ann-open`, `ann-close`, `ann-info`.
- Row menu and keys (L, C, Shift+C, O, M/R, B, Shift+F12):
  - Label; Synopsis comment; End-of-line comment; Operand label.
  - Mark As Code / Bytes (4/2/1 hex or 1 binary per row) / Words / Text / Skip / Fill (`.fillb`) / Bit-7 Text (`.defc`, not ZX80/81) / Copper / DMA (Next).
  - Go to Definition / References; Manage Labels / Regions dialogs.
- Bank-local labels follow their bank; labels show at ZX80/81 mirrors.
- Name precedence: build > annotation > ROM. Names appear in the history, call stack, profiler and `dis`.
- **`label` / `lbl` / `nex-label` / `nl`** (`src/renderer/appIde/commands/LabelCommand.ts`): adds a label at the PC or a given address. RAM labels are bank-local; ROM labels go into the user's ROM working copy. Max 16 characters.

**ROM annotations**. Matched by ROM bytes, not slot; inheritance across ROMs whose bytes match. Code: `src/renderer/appIde/annotations/rom*.ts`, `RomAnnotationsHost.tsx`, `useInheritedRomAnnotations.ts`.
- Shipped sidecars in `src/public/roms/`, all described as level 2 (complete) except where noted:
  - Spectrum: sp48, sp128-0/1, +3 v4.0, v4.1 and Spanish (pages 0-3 each), +3E 0-2.
  - Sinclair: zx80, zx81.
  - Z88 OZ 4.7 (`Z88_OZ47_ROM_ANNOTATIONS_PLAN.md`, done 2026-11-15).
  - HT-1080Z s1, s2, s64 incl. ext and chargen; TVC 1.2 D3, D4, D7; SAM ROM 3.0/3.1; Enterprise EXOS 2.0/2.1, BASIC 2.1, EXDOS 1.3.
  - Next: NextZXOS 2.08, 2.10, 26.11 (`enNextZX`, `enAltZX`, `enNxtmmc`, `enNextMf`, `enNextLG`, `bootrom_ab`).
  - Commodore: C64 BASIC 901226-01, KERNALs 901227-01/02/03, SX-64 and C64GS KERNALs, 1541 DOS 325302-01/901229-05.
- The analysis guide calls "other ROMs' annotations" sparse. Authoring guides: `dev/ai/rom-annotations/*`.
- **ROM annotation editor** (`src/renderer/appIde/DocumentPanels/Rom/RomAnnotationEditorPanel.tsx`, `RomLevelCard.tsx`; menu Debug › ROM Annotations):
  - read-only shipped vs working copy (`RomAnnotations/` or `<file>.dis`); pages list with CRC and size;
  - "To label" to-do with a next-target link; completeness levels 0-2; Ready check; provenance observed/manual.
- ROM commands (`src/renderer/appIde/commands/RomAnnotationCommands.ts`): `rom-ann-new`, `rom-ann-open [-create]`, `rom-ann-check`, `rom-ann-export` (assembles and verifies byte-for-byte), `rom-ann-import-names`, `rom-ann-provenance`.

**Imported labels**: `vice-labels [file] [-r]` loads VICE and ld65 `-Ln` labels into a C64 project (`src/renderer/appIde/commands/ViceLabelsCommand.ts`, `src/common/commodore/viceLabels.ts`). `expc -f lbl` exports VICE labels.

**Code/data detection** `ann-detect`/`detect` (`src/renderer/appIde/commands/AnnDetectCommand.ts`; `src/common/reverse/{classify,reach,proposal,spectrumRomInline}.ts`; `src/renderer/appIde/dialogs/detect/*`).
- Options: `[<bank>|rom|all] [-mode fill|replace|clear] [-reach] [-text] [-words] [-unknown keep|bytes] [-noscreen] [-apply]`, `-undo`.
- Evidence levels: observed, reached, inferred.
- Detect dialog with per-bank stats, conflicts and warnings.
- Docs list Spectrum family, Next, Pentagon, Scorpion, Timex, ZX80/81.

**Graphics finder** `gfx`/`show-graphics` (`src/renderer/appIde/commands/GraphicsCommand.ts`; `src/renderer/features/graphics/*`; `src/common/reverse/{graphicsDecode,graphicsCandidates}.ts`).
- Width sweep; Linear / Cells / Columns / Screen orders; masks; ink, paper, invert, zoom, across.
- Dim unread (uses coverage); candidate list (fonts, UDGs, read-only data).
- Name Graphic (label + region + shape; the disassembly then draws pixels in comments); Save as PNG; Export as Source.

**Export as source** `export-asm <file> [from to] [-bank n] [-skip data|gap] [-dialect klive] [-open]` (`src/renderer/appIde/commands/ExportAsmCommand.ts`, `src/common/reverse/{sourceExport,sourceExportUi,canonicalEncoding}.ts`, `src/renderer/appIde/annotations/romSourceExport.ts`).
- Always reassembled and verified.
- Non-canonical encodings, Copper/DMA and ROM inline bytes are written as `.defb`; colliding labels renamed; external names as `.equ`.
- `.model`/`.bank` for 128K and Next. Export folder setting `export.sourceFolder`.

**SkoolKit** `skool-import <file> [-ctl] [-mode] [-apply]`, `skool-export <file> [-ctl] [from to] [-bank n|all] [-split]` (`src/renderer/appIde/commands/SkoolCommands.ts`, `src/common/reverse/skool/{skoolParse,ctlParse,skoolToAnnotations,annotationsToSkool,skoolTypes}.ts`, `src/renderer/appIde/reverse/skoolRun.ts`).
- Instructions are verified against memory on import; entry types mapped to region types; `@bank`; round-trip of unmodelled text.

**BASIC Listing view** (`src/renderer/appIde/DocumentPanels/BasicPanel.tsx`, `basicListing.ts`, `zx8081BasicListing.ts`, `ht1080zBasicListing.ts`, `tvcBasicListing.ts`, `epBasicListing.ts`, `c64BasicListing.ts`).
- Machines: Spectrum, ZX80/81, HT-1080Z, TVC, Enterprise (program 0), C64.
- Auto refresh, non-printables, machine font.

**File inspection viewers with analysis hooks**: NEX viewer and bank pop-outs (section 10), Spectrum/Z88 snapshot viewers (`src/renderer/appIde/DocumentPanels/Spectrum/`, `.../Z88/`), tape block viewers (`.../Tape/`, `.../Ht1080zTape/`, `.../TvcTape/`), P-file viewer (`.../PFile/`). All offer memory, disassembly and graphics modes.

### 9. ZX Spectrum Next hardware debugging (`src/common/zxnext/*`, Next guides)
- **Next Registers document** `show-nextregs [$nn]`/`shnr`, `hide-nextregs`/`hnr` (`src/renderer/appIde/DocumentPanels/NextRegs/{NextRegDocumentPanel,NextRegInspector}.tsx`, `src/renderer/features/nextRegs/*`, `src/common/zxnext/{nextRegCategories,nextRegSlices}.ts`).
  - Group by index or category; RW/RO/WO; bits tinted by field; last-written vs current value; Hex/Dec/Bin.
  - Filter; Changed / Written / All fields toggles; `$243B selects` readout.
  - Inspector: bit diagram, field meanings, copyable `nextreg` instruction.
- **Copper**. Panel (`nextCopperPanel` in `src/renderer/registry.ts`) shows 7 instructions around PC and a summary; it keeps the list after a soft reset.
  - **Copper List document** `show-copper [idx]`/`shcop`, `hide-copper`/`hcop` (`src/renderer/appIde/DocumentPanels/CopperListPanel.tsx`; `src/common/zxnext/copper/{copperDecoder,copperBlocks,copperSourceMatch}.ts`; `src/renderer/features/copper/*`).
  - List checks: no HALT, a WAIT that never matches at 50/60 Hz, a backwards WAIT.
  - Raster ruler; source column matched by instruction shape with patched operands marked `*`; row menu with breakpoint and Run to here.
  - **Step Copper** `step-copper`/`stcop` (`src/renderer/appIde/commands/CopperCommands.ts`).
- **Interrupts** (plan implemented, in review). Panel (`InterruptsPanel.tsx`, `src/common/zxnext/interrupts/interruptState.ts`, `src/renderer/features/interrupts/*`).
  - Mode/CPU/INT/vectors/table rows; diagnostics (RETN stuck, no EI, HW IM2 with CPU in IM1, empty vector).
  - Daisy chain of 14 sources (EN, ST, state, vector, handler); Ring and Clear buttons; NMI arbiter state.
  - **Interrupt Timeline document** `show-int-timeline`/`shintl`, `hide-int-timeline`/`hintl` (`src/renderer/appIde/DocumentPanels/InterruptTimeline/InterruptTimelinePanel.tsx`, `src/renderer/features/interrupts/timelineModel.ts`): lanes per source, request/ack/return/lost markers, latency vs a 41 T budget, 1/2/4 frames, zoom, Late only, 65,536-event ring.
  - Interrupt stops (section 2).
- **DMA** (plan complete). Panel (`DmaPanel.tsx`, `src/common/zxnext/dma/{dmaState,dmaDecoder,dmaProgram,dmaBus,dmaLog,dmaTransfers,dmaStops}.ts`, `src/renderer/features/dma/*`).
  - State: idle / starting / waiting / stepped aside / holding / locked / deaf.
  - Transfer, Ports (start vs working address), Pacing (nominal vs exact), status byte computed without side effects, step-aside sources, zxnDDMA (core 3.03); 8 warning kinds.
  - `dma` command prints the same as text.
  - Step byte / to end of block / until the CPU has the bus: `step-dma`, `step-dma-block`, `step-dma-release` (`src/renderer/appIde/commands/DmaCommands.ts`).
  - **DMA Bus Timeline** `show-dma-timeline`/`hide-dma-timeline` (`.../DmaBusTimeline/DmaBusTimelinePanel.tsx`): per-frame bus share, lost-INT dots, to-scale detail, byte period stats.
  - **DMA Transfers** `show-dma-transfers`/`hide-dma-transfers` (`.../DmaTransfers/DmaTransfersPanel.tsx`): per-transfer rows, INT lost / not loaded warnings, Memory panel read/write tint overlay.
  - **DMA Port Log** `show-dma-log`/`hide-dma-log` (`.../DmaPortLog/DmaPortLogPanel.tsx`): every $6B/$0B byte with frame, T and PC, grouped by setup; Problems filter; Copy as `.dma`.
  - **[partial]** Not built: "Last DMA write here" in the Memory panel menu; a "DMA deaf" transfer row (`dev/plans/NEXT_DMA_DEBUGGING_PLAN.md` §14).
- **Palettes**. Palette document `show-palettes [ula|l2|spr|tm]`/`shpal`, `hide-palettes`/`hpal` (`src/renderer/appIde/DocumentPanels/NextPalettes/PaletteDocumentPanel.tsx`, `src/renderer/features/next-palette/*`).
  - Both banks with the live one tagged; written-since-stop frames, previous colour, breakpoint dot, transparency disc; Follow changes.
  - Entry details: RGB333, R/G/B, $41/$44 encodings, priority, last write (CPU, Copper or DMA).
  - **[partial]** Phase 4 write log skipped, so "Last write" is known only for breakpoint stops (`dev/plans/NEXT_PALETTE_DEBUGGING_PLAN.md`).
- **Sprite Inspector** `show-sprites [n]`/`shspr`, `show-patterns [n]`/`shpat`, `export-patterns`/`exppat` (`src/renderer/appIde/DocumentPanels/SpriteInspector/*`; `src/common/zxnext/sprites/{spriteAttributes,spriteGeometry,spritePatterns,spriteUsage,spriteDiagnostics,spriteBreakpoints}.ts`; `src/renderer/features/sprites/*`).
  - Globals strip (enable, clip, order, $4B, last visible, collision / too many read without clearing, upload/mirror indices).
  - 128-slot table with effective values (relative/anchor/unified), raw bytes, "why not showing" notes.
  - Pattern sheet: 8-bit, 4-bit or as-used; usage badges; mixed-use warning; upload cursor.
  - Sprite-space map; copy as `nextreg`/`.db`; Break on / Run until attribute write.
  - Read-only pattern snapshot in the sprite editor (`src/renderer/features/sprites/PatternSnapshotPanel.tsx`).
- **Tilemap Inspector** `show-tilemap [col row]`/`shtm`, `show-tiles [n]`/`shtl` (`src/renderer/appIde/DocumentPanels/TilemapInspector/*`; `src/common/zxnext/tilemap/{tilemapDecode,tilemapGeometry,tilemapUsage,tilemapDiagnostics}.ts`; `src/renderer/features/tilemap/*`).
  - Globals strip plus overlap/wrap diagnostics; map Whole vs As displayed, grid, indices, changed dots.
  - Tiles sheet with usage counts; cell menu (Show entry in memory, Break on write, Copy as `.db`).
  - **Tile Snapshot** document (`src/renderer/appIde/DocumentPanels/TileSnapshot/TileSnapshotPanel.tsx`, `src/renderer/features/tilemap/tileSnapshot.ts`).
- **Layer 2 Inspector** `show-layer2 [displayed|shadow|window]`/`shl2` (`src/renderer/appIde/DocumentPanels/Layer2Inspector/*`; `src/common/zxnext/layer2/{layer2Decode,layer2Geometry,layer2Diagnostics,layer2File}.ts`; `src/renderer/features/layer2/*`).
  - Sources displayed ($12) / shadow ($13) / write window ($123B); whole vs as displayed; bank boundaries (column-major wide modes).
  - Globals and diagnostics (writes to the displayed bank, banks past 2 MB, scroll reads past the layer, all transparent).
  - Pixel inspector: index after offset, priority, transparency by colour, 4 addresses; Show in memory; Break on write (bank-relative plus window address).
- **Video layers**. `layers [ula|tm|l2|spr|all|transparency] [on|off|solo]`, `show-layers`/`shly` (`src/renderer/appIde/commands/LayersCommands.ts`; `src/renderer/appIde/DocumentPanels/LayersDocument/LayersDocumentPanel.tsx`; `src/common/zxnext/layers/{layerMix,layerView}.ts`; `src/common/zxnext/video/clipWindows.ts`; `src/renderer/features/emulator/{LayerDebugOverlay,NextLayersScreenOverlay,useNextLayerView}.ts(x)`).
  - Debug-view only; the machine is not changed.
  - Layers strip: priority order follows $15 live; hide/solo; transparency marking; clip windows; pixel probe naming the winning rule and per-layer values, with a click to open the owning inspector.
  - Exact re-mix while paused (records mid-frame register changes); Layers document with priority stack and per-layer cards.
  - Troubleshooting guide: `guides/next/picture-troubleshooting.mdx`.
- **Next memory roles in the Bank map** (ULA, shadow, Layer 2, tilemap pages).

### 10. NEX debugging (Next)
Record: `dev/ai/nex-debugging.md` (decisions Q1-Q9; 8K-page partition convention).
- **NEX viewer** (`src/renderer/appIde/DocumentPanels/Next/NexFileViewerPanel.tsx`, `nexValidation.ts`, `nexBankSummary.ts`).
  - Header checks: entry bank missing, PC/SP in ROM, core newer than emulated.
  - Loading screens; bank list with PC/SP marks, breakpoint counts, comments, content mix.
- **Bank pop-out** (`NexBankBrowser.tsx`, `nexBankDocument.ts`, `nexLiveBank.ts`, `useNexLiveBank.ts`, `nexBankReveal.ts`, `nexBankGutter.ts`).
  - Memory / Disassembly / Sprites views; live contents with a changed-byte count vs the file.
  - "Bank at $8000 · PC" readout; PC follow; re-alignment of the disassembly at the PC.
  - Bank-relative gutter breakpoints stored in `.nex.dis` (`nexBreakpointSync.ts`, `useNexBankBreakpoints.ts`, `nexLabelBreakpoints.ts`).
  - Full annotation editor: global and local labels, operand labels, bank/synopsis/end-of-line comments, regions, labels and regions dialogs (`Next/annotationEditor/*`, `Nex*Dialog.tsx`).
- Live symbols from the sidecar in the main disassembly (`nexLiveSymbols.ts`). Entry-point break (`nexEntryState.ts`, `nexLoadSession.ts`).
- Source debugging of Boriel- or Klive-built NEX via sidecars (`<name>.nex.kbasic-debug.json`, zxbc `.dbg`/`.map`).
- **[planned]** `dev/plans/NEX_DEBUGGING_FOLLOWUP_PLAN.md` (proposed, nothing started):
  - prove it in the running app (`nex-ide-check.cjs`);
  - Watch panel labels;
  - gutter/StaticMemoryDump tests;
  - launch options in the sidecar (SD target folder, cold vs warm boot);
  - doc screenshots;
  - remove `terminationPartition`.

### 11. Beam / raster and paused-screen features
- **Beam position overlay** while paused, with `beam [on|off]` (`src/renderer/appIde/commands/BeamCommands.ts`; `src/renderer/features/emulator/{BeamPositionOverlay.tsx,beamOverlayModel.ts,useBeamOverlay.ts}`; setting `emuViewOptions.showBeamPosition`).
  - Dashed beam line and pill (line, paper row, hc, HC frame tact); previous-frame part hatched; HBLANK/VBLANK states.
  - Hover readout: tacts until the beam draws a pixel, or "drawn".
  - Separate Copper-hit marker. The picture is brought up to the beam on a copy.
  - Machines: Spectrum family, Next (7 MHz HC units), HT-1080Z. Not Z88 or ZX80/81. Docs: `guides/debugging/paused-screen.mdx`.
- **Instant screen**: redraws the whole screen from current memory while paused (`emuViewOptions.showInstantScreen`).
- Raster values also in the ULA panel (RAS/POS), VIC-II panel, NICK panel, SAM ASIC panel and TVC Video panel.

### 12. Related: unit tests used as a debugging entry point
- `test-run [pattern] [-failed] [-coverage]`, `test-debug <test>` (stops at the test's first instruction and on `TC_END`), `test-list`, `test-init`, `test-junit` (`src/renderer/appIde/commands/UnitTestCommands.ts`, `src/renderer/appIde/SideBarPanels/UnitTestsPanel.tsx`).
- DeZog-compatible macros; Z80 only (the C64 is excluded, D-7.7).

### 13. Planned, partial, deferred and experimental items
- **G6.4 real Next hardware debugging** over UART with an agent on the Next: **[deferred]**, draft, nothing implemented (`dev/plans/NEXT_HARDWARE_DEBUGGING_PLAN.md`).
- **G6.5 Send to Next over Wi-Fi**: **[planned]**, nothing built (`dev/plans/SEND_TO_NEXT_WIFI_PLAN.md`). VS Code DAP and a DeZog remote were dropped (decision D1 in `dev/plans/CLOSING_THE_GAPS_PLAN.md`).
- **G10.3 sjasmplus banked SLD → partitions**: built and unit-tested; an IDE check is still open.
- **NEX follow-up plan**: see section 10.
- **Memory/Disassembly open items**: see section 5. The `dis` command has no bank support.
- **DMA and palette unbuilt bits**: see section 9.
- **C64 / 6502** (the project template is labelled "Commodore 64 (experimental)"; `dev/plans/commodore/IDE_INTEGRATION.md`, `CPU_NEUTRAL_DEBUGGING.md`):
  - history records the C64 CPU only, not drive 8;
  - drive-8 stops end the reverse timeline;
  - no I/O or partition breakpoints;
  - source-level debugging and unit tests are Z80-only;
  - a VICE binary-monitor server is a follow-up.
- **Logpoints and branch verdicts**: docs say Z80/Z80N only.
- **Sparse ROM annotations**: ROMs outside the shipped list in section 8.
- **Doc coverage gaps**: the docs under-state TVC, Enterprise, SAM and C64 for history, reverse debugging, profiling and annotations; the registry enables all of them. SAM and C64 guides do not mention reverse debugging, although `MF_REVERSE_DEBUG` is set for both.
- **Klive BASIC** source debugging exists but is switched off (`dev/ai/klive-basic-switch.md`).


---

## Part 3. Languages, compilers, build, scripting and testing

**Status markers:**
- **[DONE]**: shipped
- **[PARTIAL]**: works with known gaps
- **[EXPERIMENTAL]**: works, but labelled experimental
- **[OFF]**: the code exists but is switched off
- **[PLANNED]**: proposed only
- **[DOC-DRIFT]**: the docs and the code disagree

---

### 0. Compiler architecture (applies to every language)

- **Compiler contract `IKliveCompiler`** (`src/common/abstractions/CompilerInfo.ts`)
  - Members: `id`, `language`, `providesKliveOutput`, `compileFile(file, options, profile: "debug"|"build")`, optional `checkFile` (for background diagnostics), `lineCanHaveBreakpoint(line)`, optional `setAppState`.
  - Output types form a ladder: `SimpleAssemblerOutput` → `InjectableOutput` → `DebuggableOutput`, plus the full `CompilerOutput`.
  - What the output can carry:
    - segments (bank, bank offset, start address)
    - `modelType`, `entryAddress`, `exportEntryAddress`, `injectOptions`
    - `sourceFileList`, `sourceMap` / `addressMap`, `listFileItems`, `symbolReferences`
    - `traceOutput`, `nexConfig`, `sourceLevelDebug`
    - `debugAnnotations` (DeZog-style LOGPOINT / ASSERTION / WPMEM comments)
    - `copperBlocks`, `dmaPrograms`, `procedures`, `basicIntel`
- **Compiler registry** (`src/main/compiler-integration/compiler-registry.ts`). It registers seven compilers:
  - `Z80Compiler`
  - `M6502Compiler`
  - `Ca65Compiler`
  - `ZxBasicDispatcher` (Boriel BASIC / Klive BASIC)
  - `SjasmPCompiler`
  - `Pasta80Compiler`
  - `Z88dkCompiler`
- **Background compilation worker** (`src/main/compiler-integration/compilerWorker.ts`, `runWorker.ts`, `backgroundIntel.ts`, `extractIntelData.ts`)
  - Compiles in a worker thread about 1.2 s after typing stops, and writes nothing to disk.
  - Produces editor intelligence data (`LanguageIntelData`), semantic colours and diagnostics.
  - The Klive Z80 assembler and Boriel BASIC always compile in the background.
  - The external toolchains compile in the background only when **Settings › Editor › Compile in the background** (`editorOptions.allowBackgroundCompile`) is on; it is off by default.
  - Scheduler: `src/renderer/features/editor/monaco/monacoBackgroundCompile.ts`.
  - Docs: `docs/content/en/guides/projects/background-compilation.mdx`.
- **Language-neutral source-level debug model** (`src/common/abstractions/SourceDebugInfo.ts`, model version 2)
  - Describes statements, callables, activations, call sites, value representations, variables (global, frame or constant) and banks.
  - Value representations: i8 … u32, bool, ptr16, fix16.16, float40, str.heap, str.c, str.short.
  - Producers: Klive BASIC, the Boriel `.dbg` adapter, the z88dk CDB adapter.
  - The NEX debug sidecar `<name>.nex.kbasic-debug.json` is written by `src/common/utils/source-debug-sidecar.ts`.
- **Shared compiler shell for Z80 languages:** `src/main/compiler-shell/Z80LanguageCompiler.ts` and `emit-files.ts` (`'@emit-asm/ir/map`, label maps, CODEBANK manifests).
- **Tool download and unpack helpers:** `src/main/tool-install/download.ts` and `archive.ts`. The sjasmplus and z88dk installers use them.

---

### 1. Klive Z80 / Z80N assembler (built in) [DONE]

**Source:** `src/main/z80-compiler/`, with the shared core in `src/main/compiler-common/`.
- Main files: `Z80Compiler.ts` (language id `kz80-asm`), `z80-assembler.ts`, `z80-asm-parser.ts`, `z80-machine-assembler.ts`, `z80-machine-parser.ts`, `z80-macro-functions.ts`, `nex-file-writer.ts`, `SpectrumModelTypes.ts`.

**Docs:**
- `docs/content/en/reference/z80-assembler/` (18 pages)
- `docs/content/en/guides/languages/klive-z80-assembler.mdx`

**Files:** `.kz80.asm`, and `.asm` by default (the mapping can be changed per project).

#### 1.1 Instructions
- The full Z80 set, including the undocumented instructions and registers: `ixh`/`ixl`/`iyh`/`iyl` (also written `xh`/`xl`/`yh`/`yl`) and `sll`.
- The ZX Spectrum Next Z80N extensions, accepted only under the Next model. Each has its alias:
  - `ldix`, `ldirx`, `lddx`, `lddrx`, `ldpirx`
  - `mirror`, `mul`, `nextreg`, `outinb`
  - `pixelad`, `pixeldn`, `setae`, `swapnib`, `test`
  - `push nn`, …
- Alternative `jp` and ALU syntax forms.
- T-state data for hover: `src/renderer/appIde/services/z80-tstates-data.ts`.
- Reference: `z80-instructions.mdx`.

#### 1.2 Lexical features
- Every keyword works in four spellings: `.loop`, `loop`, `.LOOP`, `LOOP`.
- Literals:
  - decimal and float
  - hex as `$12ab`, `#12AB`, `0x12AB` or `12ABh`
  - binary as `%0101`, `0b0101` or `0101b`, with `_` or `'` separators
  - octal with an `o`/`q` suffix
  - characters and strings
  - `$`, `*` or `.` for the current address
- ZX Spectrum string escapes (`\i`, `\P`, …).
- Temporary labels, scoped identifiers, `::` global resolution and `@` module-local names.
- Reference: `language-structure.mdx`.

#### 1.3 Expressions
- C-style operators: conditional, bitwise, relational, shifts, arithmetic, min/max and unary operators.
- Integer, float and string values.
- Instant versus late (fixup) evaluation.
- More than 40 functions:
  - maths: `abs`, `acos`, … `sin`, `sqrt`, `pow`, `log`, `round`, `rnd`
  - strings: `str`, `len`, `left`, `right`, `substr`, `fill`, `lcase`, `ucase`
  - bytes: `high`, `low`, `word`
  - ZX Spectrum: `attr`, `ink`, `paper`, `bright`, `flash`, `scraddr`, `attraddr`
- Parse-time functions: `lreg()`, `hreg()`, `textof()`.
- Reference: `expressions.mdx`.

#### 1.4 Directives (preprocessor)
- `#if`, `#ifdef`, `#ifndef`, `#ifmod`, `#ifnmod`, `#else`, `#endif`
- `#define`, `#undef`, `#include`, `#line`
- Reference: `directives.mdx`.

#### 1.5 Pragmas
- Placement and entry: `.org`, `.xorg`, `.ent`, `.xent`, `.disp`, `.bank` (with an offset, the Next-only `noexport` flag, and restrictions), `.page`.
- Symbols: `.equ`, `.var`, `.extern` (accepted but does nothing).
- Data:
  - `.defb`, `.defw`, `.defm`, `.defn`, `.defc`, `.defh`, `.defs`
  - `.defzx` (ZX80/ZX81 character encoding)
  - `.defg`, `.defgx` (graphics)
  - `.fillb`, `.fillw`, `.skip`, `.align`
- Build control and assets:
  - `.includebin`, `.comparebin`
  - `.injectopt` (`cursorl`, `subroutine`; `cursork` is deprecated)
  - `.trace`, `.tracehex`, `.rndseed`, `.error`, `.onsuccess`
- Target: `.model` takes `Spectrum48`, `Spectrum128`, `SpectrumP3`, `Next`, `ZX80`, `ZX81`, `HT1080Z`, `TVC`, `ENTERPRISE`, and `SAMCOUPE` (shown in `sam-coupe.mdx`).
- Next only:
  - `.savenex` with subcommands `FILE`, `RAM`, `BORDER`, `CORE`, `STACKADDR`, `ENTRYADDR`, `ENTRYBANK`, `FILEHANDLE`, `PRESERVE`, `SCREEN`, `PALETTE`, `COPPER`, `BAR`
  - `.dma` (a DSL for WR0–WR6 plus `CMD` / `READMASK`; supports runtime patching)
  - `.copper` (`WAIT`, `MOVE`, `NOP`, `HALT`, `WORD`; forward references allowed)
- References: `pragmas.mdx`, `zx-next.mdx`, `zx-next-dma.mdx`, `zx-next-copper.mdx`.

#### 1.6 Statements (assembler control flow)
- `.loop`/`.endl` with `$CNT`
- `.proc`/`.endp`
- `.repeat`/`.until`
- `.while`/`.endw`
- `.for`/`.to`/`.step`/`.next`
- `.if`/`.elif`/`.else`/`.endif`
- `.ifused`/`.ifnused`
- `.break`, `.continue`
- Loops have a maximum count, and every block opens its own scope for labels and variables.
- Reference: `statements.mdx`.

#### 1.7 Macros, structs and modules
- **Macros:** `.macro`/`.endm` with parameters (`{{param}}`). An argument can be a whole instruction or several lines, and macros can call other macros. Macro-time functions: `isreg8`, `isreg16`, `isindexedaddr`, `iscport`, `iscondition`, `isexpr`, `isreg<reg>`, … (`macros.mdx`).
- **Structs:** `.struct`/`.ends`, field labels, initialisers, and fluent `->` field assignment (`structs.mdx`).
- **Modules:** `.module`/`.endmodule`, nested modules, scopes, `::` and `@` (`modules.mdx`).

#### 1.8 Target and machine behaviour (`.model`)
- **ZX Spectrum 48K / 128K / +3:** banked code via `.bank`.
- **Next:** automatic conveniences.
  - Unbanked code maps to bank 2; outside `$8000–$BFFF` the assembler warns (Z0370).
  - Programs can span several banks; the output is a NEX file (`nex-file-writer.ts`).
- **ZX80 / ZX81:** the code goes into a `1 REM` line called from `2 RAND USR`. Default origin `$4082` (ZX81) or `$402B` (ZX80). Code at `$8000` or above gets a warning. Reference: `zx80-zx81.mdx`.
- **HT-1080Z:** default `$7000`; run as `SYSTEM` runs it. Exports `.cmd` / `.cas`. Reference: `ht1080z.mdx`.
- **Videoton TVC:** default `$1A30`; run with `LOMEM` + `C=USR`. Exports `.cas`. Reference: `videoton-tvc.mdx`.
- **Enterprise 64/128:** an EXOS program at `$0100`, loaded through `FILE:`. Exports `.com`. Reference: `enterprise.mdx`.
- **SAM Coupé** [EXPERIMENTAL machine]:
  - Default `$8000`; `.bank n` selects a RAM page.
  - Run boots a disk carrying Klive's own boot loader.
  - Exports `.mgt` and `.bin`.
  - Reference: `sam-coupe.mdx`.

#### 1.9 Pipeline
1. Preprocess.
2. Collect macros.
3. Emit code, recording fixups.
4. Resolve the fixups.

The output also carries the source map, the list items, the symbol table, the trace output, and the DeZog comment annotations.

#### 1.10 CPU-neutral core [DONE]
- Plan: `dev/plans/ASSEMBLER_CPU_NEUTRAL_PLAN.md`. All six steps are done; the 3408 Z80 tests pass unchanged.
- Layers:
  - `CommonAsmParser` / `CommonAssembler` (`src/main/compiler-common/`) are CPU-neutral.
  - `Z80MachineAsmParser` / `Z80MachineAssembler` add the machine pragmas.
  - `Z80AsmParser` / `Z80Assembler` add the Z80 encoding.
- Hooks a CPU plugs into: `parseCpuPragma`, `applyCpuPragma`, `getDefaultStartAddress`, `convertStringToBytes`, `evalCpuMacroTimeFunction`, `processBankPragma`, …

---

### 2. Klive 6502 assembler (built in) [DONE; the C64 machine is EXPERIMENTAL]

**Source:** `src/main/m6502-compiler/` (`M6502Compiler.ts`, `m6502-assembler.ts`, `m6502-asm-parser.ts`, `m6502-opcodes.ts`, `m6502-token-stream.ts`, `m6502-tree-nodes.ts`, `CbmModelTypes.ts`).
**Docs:** `docs/content/en/reference/m6502-assembler/` (`index`, `language`, `instructions`, `directives-and-pragmas`, `commodore-64`, `ca65`).
**Language id and files:** `k6502-asm`, `.k6502.asm` only.

- **Instructions**
  - The documented NMOS 6502 set in every addressing mode.
  - Zero-page optimisation, with `z:` and `a:` to force the size.
  - `<` / `>` low and high byte selectors.
  - Undocumented opcodes with their aliases (`slo`, `rla`, `sre`, `rra`, `dcp`, `isc`, `sax`, `lax`, `anc`, `alr`, `arr`, `ane`, `lxa`, `sbx`, `las`, `sha`, `shx`, `shy`, `tas`, `jam`, `nop`). They are gated by `asm6502.undocumentedInstructions` (off by default; a project value overrides the user value).
  - Error codes M1001–M1004, …
- **Shared with the Z80 assembler:** all directives, data pragmas, statements, macros, structs and modules. `.defw` writes little-endian words.
- **Not available on the 6502:** `.bank`, `.page`, `.defzx`, `.savenex`, `.dma`, `.copper`, `lreg`/`hreg`. `.injectopt` is accepted but ignored.
- **`.model`:** `C64` (start `$0801`), `VIC20` (`$1001`), `C264` (`$1001`), `C128` (`$1C01`). Only the C64 can run and export.
- **`.basicstart`:** writes a `10 SYS <entry>` line.
- **Run / Debug on the C64**
  - Boots to READY, writes the segments, fixes BASIC's pointers, then types `RUN` or `SYS`.
  - **Run from Disk** (`klive.rundisk` / `kl.rdisk`, or the project setting `c64.runFromDisk`) loads the program through the emulated 1541 from a generated `.d64`.
- **Export:** `.prg` (the default), `.d64`, `.tap` (KERNAL format), `.crt` (8K, 16K or Ultimax), `.lbl` (VICE labels), Intel HEX. Code is `src/renderer/appIde/utils/c64-code.ts`.
- **Editor:** completion only — mnemonics, pragmas and directives, KERNAL jump-table names that insert their address, and build symbols (`src/renderer/appIde/services/m6502-providers.ts`). There is no hover, go-to-definition or rename for 6502 [PARTIAL].
- **Unit tests:** not supported on the C64. `UNIT_TEST_MACHINES` does not list it.
- **Plans:** `dev/plans/commodore/IDE_INTEGRATION.md` (step 7 done 2026-12-05) and `dev/plans/commodore/COMMODORE_PLAN.md`. VIC-20, C264 and C128 are only proposed (`VIC20.md`, `TED_C16_PLUS4.md`, `C128.md`) [PLANNED].

---

### 3. BASIC compilers

#### 3.1 Boriel BASIC 2.x (`zxbc`): the only active BASIC compiler [DONE, beta]

**Source:** `src/main/boriel-integration/`
- Compiler and installation: `BorielCompiler.ts`, `boriel-install-service.ts`, `boriel-kit.ts`, `boriel-main.ts`, `boriel-resolver.ts`, `boriel-version.ts`, `boriel-config.ts`
- Debug information: `dbg-adapter.ts`, `boriel-map.ts`, `boriel-nex-debug.ts`
- Options and diagnostics: `boriel-options.ts`, `boriel-diagnostics.ts`
- Banked programs: `boriel-banked.ts`
- Dispatcher and compiler choice: `src/main/zxb-integration/ZxBasicDispatcher.ts`, `zxb-config.ts`

**Docs:**
- User guide: `docs/content/en/guides/languages/boriel-basic.mdx`
- Developer notes: `dev/ai/boriel/` (integration, limitations, technical debt, kit, CLI and diagnostics, `.dbg` observations, updating)

**Files:** `.zxbas` and `.bas`. A tokenised HT-1080Z `.bas` is detected by its content and opens in the tape viewer instead.

- **Bundled kit**
  - zxbc 2.0.0 is pinned in `dev/vendor/boriel-basic/kit.json`, staged by `dev/scripts/boriel-kit.cjs` and shipped through `extraResources`.
  - It is redistributed on the author's permission for the beta. A production licence is still open (`technical-debt.md` item 4).
- **Installation offer and setup dialog**
  - Klive offers on first start to install to `~/zxbasic2`.
  - The installer verifies SHA-256, extracts, strips macOS quarantine, probes the binary, renames into place atomically and writes a `.klive-boriel.json` marker.
  - The dialog offers Install, Update, Repair, Reinstall, and "Use an existing installation".
  - Entry points: Settings › Integrations, the status bar item, `display-dialog borielSetup`.
  - Dialog code: `src/renderer/appIde/dialogs/boriel/`.
- **Machines:** 48K and Timex build for `zx48k`; 128K, Scorpion and +3 for `zx128k`; Next for `zxnext`. Any other machine is refused.
- **Header options** are written as `'@name value` lines:
  - `origin`, `optimize`, `optimize-for`, `heap-size`, `heap-address`
  - `array-base`, `string-base`, `case-insensitive`, `sinclair-compatible`
  - `require-declarations`, `require-types`
  - `check-memory`, `check-bounds`, `break-key`
  - `define`, `include-path`, `zxnext`, `headerless`, `split-modules`, `nex-stack`
  - `disable-warning`, `enable-warning`, `expect-warnings`
  - `emit-asm`, `emit-ir`, `emit-map`
  - These are ignored with a warning: `asm-dialect`, `debug-info`, `default-byref`, `codebank-*`, `nex-entry`, `nex-loading-screen`, `nex-core`.
  - A `project.ini` is passed with `-F`.
  - User and project settings: `zxbasic.*` (`optimizationLevel`, `heapSize`, `machineCodeOrigin`, `sinclair`, `strictMode`, …).
- **Build**
  - Runs in `_klive/boriel/`.
  - Every build writes `--debug` `.dbg`, a `-M` map and an `-e` error file.
  - The build is refused if the code checksum does not match the `.dbg` checksum.
  - A debug build uses `-O 1`.
  - The Next is built twice: once for `bin` and once for `nex`.
  - `CODEBANK` gets a friendly error that points to `MODULE` plus `'@split-modules`.
- **Banked modules** (`USE`, `'@split-modules` on the 128K and Next)
  - Far calls are supported through zxbc's shadow stack.
  - A banked 128K build exports zxbc's own tape, so Klive's loader options do not apply.
- **Diagnostics:** errors cover the whole line, because zxbc reports no column. Background check: `zxbc --parse-only`.
- **Source-level debugging** (48K, 128K, Next)
  - Steps statement by statement; there are statement breakpoints inside a line.
  - Step Into, Over, Out and Over Line.
  - Call stack, including FASTCALL and far calls.
  - Variables panel and BASIC watch expressions.
  - Stops on runtime errors; Just My Code.
  - Commands: `em-src`, `em-err`, `em-jmc`.
  - `nex-run -d` loads `.nex.kbasic-debug.json`, or falls back to the `.dbg` written beside a NEX built outside Klive.
- **Limitations:** listed in `dev/ai/boriel/limitations.md` and `technical-debt.md`.
  - The FASTCALL parameter and arrays with non-constant bounds are not shown.
  - The editor has no symbol intelligence.
  - The Windows `-I` path separator has never been run on Windows.

#### 3.2 Klive BASIC (in-house ZX BASIC compiler) [OFF since 2026-11-04, kept in the code]

**Source:**
- Front end, `src/main/kbasic/`:
  - Entry and orchestration: `KBasicCompiler.ts`, `front-end.ts`, `codegen.ts`, `breakpoints.ts`, `diagnostics.ts`
  - `syntax/` (lexer, preprocessor, parser, AST), `semantics/` (binder, types, flow, codes)
  - `ir/` (lowering to MIR, debug descriptors), `options/`
  - `asm/zxbasm.ts` (the zxbasm dialect for `ASM` blocks), `intel/`
  - `runtime/*.kz80.asm` (strings, arrays, data, usr), `stdlib/*.bas` (a re-implementation of the Boriel library: print42, print64, attr, screen, input, keys, megalz, zx0, memorybank, farmem, fmath, …)
- Help data: `src/common/kbasic/` (`help.ts`, `help-data.generated.ts`)

**Docs:**
- `dev/ai/kbasic/` (`compiler.md`, `runtime-abi.md`, `codebank-contract.md`, `klive-integration-map.md`, `stdlib-api.json`)
- `dev/ai/zxbasic-syntax/` (the language spec)
- User docs moved off the site to `docs/authoring/klive-basic/`

**How it is switched off:** `dev/ai/klive-basic-switch.md`; search for the `KLIVE-BASIC-OFF:` markers. The whole switch-off is one commit, `fe2da21b53`. `compilerChoiceOf` in `zxb-config.ts` always returns `"boriel"`.

- **Language:** Boriel-compatible ZX BASIC, plus NextBuild's `CODEBANK` far-banking extension and NextBuild `'!` aliases.
- **Header options:** `'@name` or `REM @name`. Precedence: IDE < project < header < `#pragma` < debug profile.
- **Diagnostic codes** (`semantics/codes.ts`):
  - E0xx–E3xx, E401–E430, E450–E458, E5xx
  - W-codes
  - K010–K013 and K401–K408
- **Output:**
  - ROM-exact float40 constant folding.
  - `'@emit-asm/ir/map` writes `.kbasic.asm`, `.kbasic.ir`, `.kbasic.map`.
  - CODEBANK adds `.banks.json` and `.bankN.bin`.
- **Debugging:** full source-level debugging — statement breakpoints with a column, call stack, variables (including bank-local ones), Just My Code, runtime error stops, NEX sidecar.
- **Editor intelligence when it is on** (BASIC_EDITOR_INTELLIGENCE, G8): hover, definition, references, rename and outline. These do nothing while it is off.
- **Testing:** 192 corpus programs, a zxbc oracle, compatibility suites, 48K and Next harnesses.
- **Open items** (`compiler.md` "Open"):
  - data breakpoints on variables
  - breakpoint conditions in BASIC terms
  - mixed BASIC/disassembly view
  - CSpect label map
  - NEX asset packing
  - optimiser ideas

#### 3.3 Shared Z80 back end [DONE]

**Source:** `src/main/z80-backend/`
- `mir/` (the MIR intermediate representation)
- `opt/` (MIR passes, LIR peephole rules, inlining, liveness, unused-routine removal, verification)
- `select/` (instruction selection), `emit/`
- `link/` (banking, NEX, `compile-module`)
- `debug/` (debug-table builder, source level)
- `numeric/float40.ts`
- `runtime/` (`core` and `zx` packages, runtime linker)

**Plan:** `dev/plans/SHARED_Z80_BACKEND_PLAN.md`, status implemented 2026-10-25. An architecture boundary test keeps it separate: `test/architecture/boundaries.test.ts`.
- Any language can feed it: a new front end produces MIR and nothing else. A Pascal front end is listed as future work (plan §8) [PLANNED].
- Only Klive BASIC uses it today, so it is effectively dormant while Klive BASIC is off.

---

### 4. External toolchains

| Toolchain | Language id / extensions | Source | Setup / install | Debugging |
|---|---|---|---|---|
| **sjasmplus** | `sjasmp`, `.sjasm` (a template maps `.asm`, `.sjasm`) | `src/main/sjasmp-integration/` (`SjasmPCompiler.ts`, `sjasmplus-integration-service.ts`, `sjasmplus-resolver.ts`, `sjasmp-config.ts`); option wrapper `src/script-packages/sjasm/sjasm.ts` | MVC dialog `src/renderer/appIde/dialogs/sjasmplus/`: a local executable (PATH suggestions) or a GitHub release download (Windows binaries only), a test compile, user or project scope; command `sjasmp-reset` / `sjasmpr [-p]` | Full source level from the SLD file |
| **z88dk (C)** | `c`, `.c` (build root), `.h` | `src/main/z88dk-integration/` (`Z88dkCompiler.ts`, `z88dk-integration-service.ts`, `z88dk-resolver.ts`, `z88dk-targets.ts`, `z88dk-map.ts`, `z88dk-debug-adapter.ts`, `z88dk-diagnostics.ts`, `z88dk-version.ts`) | Dialog `dialogs/z88dk/`: found installs (PATH, `Z88DK`, `ZCCCFG`, `~/z88dk`) or a GitHub download with a checksum (Windows and macOS); requires v2.4 or newer; commands `z88dk-setup`, `z88dk-reset`/`z88dkr` | sccz80 only: C-line breakpoints, stepping, call stack, typed variables |
| **ca65 / ld65 (cc65)** | `ca65`, `.s` | `src/main/ca65-integration/` (`Ca65Compiler.ts`, `cc65-debug-info.ts`, `cc65-resolver.ts`, `cc65-messages.ts`) | No installer: uses `ca65.binFolder`, otherwise PATH or the usual folders; Settings row has Browse / Reset; `ca65.linkerConfig` per project | Source level from ld65 `--dbgfile`, VICE labels |
| **PASTA/80 (Turbo Pascal 3)** | `pasta80`, `.pas` | `src/main/pasta80-integration/` (`Pasta80Compiler.ts`, `pasta80-config.ts`, `cli.md`) | Only the command `pasta80-reset`/`p80r [-p]`; needs sjasmplus first; writes `~/.pasta80.cfg` | None. The editor shows no breakpoints [PARTIAL] |
| **Boriel BASIC** | see §3.1 | | | |

#### 4.1 sjasmplus
- **Build**
  - Runs sjasmplus and writes `_output.bin`, `_output.txt` and `_output.sld.txt`.
  - Splits the binary into segments using the listing.
  - The SLD file supplies the source map, the symbols, the banked partitions, and the DeZog `K` lines (LOGPOINT / ASSERTION / WPMEM). Klive warns when `SLDOPT COMMENT` is missing.
- **Machine:** taken from the `DEVICE` line (`zxspectrum48`/`16`/`128`/`next`), otherwise the running machine.
- **Settings:** `sjasmp.root`, `sjasmp.executablePath`, `sjasmp.version`, `sjasmp.keepTempFiles`.
- **Docs:** `docs/content/en/guides/languages/sjasmplus.mdx`.

#### 4.2 z88dk
- **Machine-to-target table:**

  | Machine | Target |
  |---|---|
  | 48K, TC2048 | `+zx` |
  | 128K, Pentagon, Scorpion | `+zx` |
  | +3 | `+zx -subtype=plus3` |
  | TC2068 / TS2068 | `+ts2068` |
  | Next | `+zxn -subtype=nex` |
  | ZX81 | `+zx81` |
  | ZX80 | `+zx80` |
  | Z88 | `+z88 -subtype=app` |

- **Run on the Z88:** puts the card in slot 3, restarts the machine and launches the application.
- **Export:** copies the file z88dk itself wrote — `.tap`, `.dsk`, `.P`, `.O`, `.epr`, `.nex`.
- **Project settings:** `z88dk.compiler` (sccz80 or sdcc), `clib`, `optimise`, `subtype`, `startup`, `libs`, `pragmas`, `extraArgs`, `backgroundCheck`.
- **Known limits** [PARTIAL]:
  - Floats, structs and arrays are not decoded.
  - Banked functions cannot be stepped.
  - SDCC builds can be debugged only in the disassembly.
  - The Next build warns about the `printf` layout bug.
- **Docs:** `guides/languages/z88dk.mdx`; developer notes `dev/ai/z88dk/`.
- A KSX script package also exists: `Z88dk.compile(...)` in `src/script-packages/z88dk/Z88DK.ts` and `Zcc.ts`.

#### 4.3 ca65
- **Build:** `ca65 -t c64 -g`, then `ld65` with `c64.lib` and `c64-asm.cfg`, writing `--dbgfile` and `-Ln`.
- **Diagnostics:** errors appear in the Output pane and in the editor.
- **Run and export:** the same as the Klive 6502 assembler.
- **Template:** `c64/ca65`.
- **Gap:** the `klive build` CLI does not map `.s` files [PARTIAL]; see `src/cli/project.ts` `languageOf`.

#### 4.4 PASTA/80
- The target follows the machine: 128K and +3 use `zx128` with overlays, Next uses `zxnext`, anything else `zx48`.
- Code loads at `$8000`; the 16K Spectrum is refused.
- Settings: `pasta80.opt`, `dep`, `ovr`, `release`, `installFolder`, `keepTempFiles`.
- Docs: `guides/languages/pasta80.mdx`.

#### 4.5 Other languages
- **ZXB assembler (`.zxb.asm`):** syntax colouring only. Its provider (`src/renderer/appIde/project/asmZxbLanguageProvider.ts`) declares `allowBuildRoot: true` and `compiler: "ZxbAsmCompiler"`, but no such compiler is registered [PARTIAL].
- **`.lua`:** registered as a code-editor file that can be a build root (`src/renderer/registry.ts`), but no compiler exists [PARTIAL / probably left over].
- **PASMO assembler integration:** `dev/plans/PASMO_INTEGRATION_PLAN.md`, status "proposed — nothing implemented" [PLANNED].

---

### 5. Build, run, inject and export

- **The `build.ksx` build script** (`src/main/build.ts`, `processBuildFile`; docs `guides/projects/build-system.mdx`)
  - Five functions have fixed roles: `buildCode`, `injectCode`, `runCode`, `debugCode`, `exportCode`.
  - Any other exported function becomes an item in the Build menu. A leading string literal is its label; a `|` prefix puts a separator above it.
  - The file is re-read when it is saved.
  - `run-build-function` / `rbf` runs a function by name.
- **Build bar** (shown over the build root): Compile, Inject (not on the Next), Run, Debug, Show script output. Buttons are disabled while a compile runs.
- **Commands** (`src/renderer/appIde/commands/KliveCompilerCommands.ts`, `CompilerCommand.ts`)
  - `klive.compile`/`kl.co`, `klive.build`/`kl.b`, `klive.inject`/`kl.inj`, `klive.run`/`kl.r`, `klive.debug`/`kl.rd`, `klive.rundisk`/`kl.rdisk` (C64)
  - `compile`/`co`, `inject`/`inj`, `run`/`r`, `debug`/`rd`
  - `nex-run <file> [-d] [-e]`
- **Run sequence:** compile, restart the machine, let the ROM boot (typing keys where needed), pause, inject, set PC, resume.
  - Per-machine injection lives in `src/renderer/appIde/utils/*-code.ts`.
  - On the Next, Run boots NextZXOS and uses `.nexload` from the SD image.
- **Export Code dialog and `expc`** (`dialogs/exportCode/`; docs `guides/projects/exporting-code.mdx`)
  - Usage: `expc filename [-n name] [-f tap|tzx|hex|nex|dsk|trd|mdr|p|o|cmd|cas|mgt|bin|prg|d64|epr] [-as] [-p] [-c] [-b border] [-sb] [-addr] [-scr]`
  - Formats by machine:

    | Machine | Formats |
    |---|---|
    | 48K | TAP, TZX, HEX, MDR |
    | 128K / Pentagon | + TRD, MDR |
    | +3 | + DSK |
    | Scorpion | + TRD |
    | Timex, Next | TAP, TZX, HEX (Next also NEX) |
    | ZX81 | `.p` |
    | ZX80 | `.o` / `.p` |
    | HT-1080Z | `.cmd`, `.cas` |
    | TVC | `.cas` |
    | Enterprise | `.com` |
    | SAM | `.mgt`, `.bin` |
    | C64 | `prg`, `d64`, `tap`, `crt`, `lbl` |
    | z88dk Z88 | `.epr` |

  - **BASIC loader options:** CLEAR, PAUSE 0, single code block, border colour, loading screen (`.tap`/`.tzx`/`.scr`/+3DOS `.scr`), start address. Banked 128K code loads into its banks (`spectrumTapeBlocks.ts`).
  - The dialog remembers its values (`exportDialog` in `klive.project`). The default folder is `~/KliveExports`.
- **`export-asm`** (`src/renderer/appIde/commands/ExportAsmCommand.ts`, `src/common/reverse/sourceExport.ts`)
  - Exports a disassembled range or bank as Klive Z80 source.
  - The result is verified by reassembling it and comparing bytes.
  - Only the `klive` dialect exists. This is a reverse-engineering feature.
- **Headless CLI** (`src/cli/`; docs `reference/command-line.mdx`, `guides/testing/command-line.mdx`)
  - `klive build` (can write Intel HEX or a binary)
  - `klive run` (project, tape, snapshot or NEX; screenshots, memory dumps, registers)
  - `klive test`, `klive disk`
  - `klive ide <verb>`: drives a running IDE over JSON-RPC (automation, `guides/testing/automation.mdx`)
  - Compiler lookup: `src/cli/compile.ts` (`--sjasmplus`, `--z88dk`, environment variables).

---

### 6. Project system

- **Project file `klive.project`** (`src/main/projects.ts`, `KliveProjectStructure`). Fields:
  - `kliveVersion`, `machineType`, `modelId`, `config`, `viewOptions`
  - clock and sound settings, `media`, `machineSpecific`, `keyMappingFile`
  - `ide` (open documents, `excludedProjectItems`)
  - `debugger` (breakpoints with `schemaVersion`, watches, source watches, logpoint groups, source-comment switches)
  - `builder.roots` (the build root)
  - `settings` (project-scoped settings, including `languages.*`), `exportDialog`, `workspaceSettings`
  - `unitTests`, `annotations`
  - The file opens read-only, and saving is skipped when nothing changed.
- **Templates** (`src/public/project-templates/<machine>/<template>/`, each with `build.ksx`, `__$klive.project` merge data and code; copied by `src/main/project-template.ts`):

  | Machine | Templates |
  |---|---|
  | sp48, sp128, timex, scorpion | default, zx-basic, sjasmplus, pasta-80, z88-dk |
  | spp3e | default, sjasmplus, pasta-80, z88-dk |
  | zxnext | default (`.model next`), zx-basic, z88-dk |
  | zx80, zx81, z88 | default, z88-dk (Z88 default is a skeleton, no build root) |
  | ht1080z, ep, sam, tvc | default |
  | c64 | default (6502), ca65 |

  - [DOC-DRIFT] `guides/projects/project-templates.mdx` leaves out c64, ep, sam and tvc.
- **New Project** (`dialogs/newProject/`, command `newp`/`np`): machine, model, template, name, folder. The default folder is `~/KliveProjects`.
- **Open, close and recent folders:** `open`/`op`, `close`, File › Open Recent (10 entries).
- **Plain folder to project** (`dev/plans/PLAIN_FOLDER_TO_PROJECT_PLAN.md`, done 2026-11-16)
  - A plain folder is never written to silently.
  - When one opens, Klive offers the "Make a Klive project" dialog (`dialogs/makeProject/`):
    - choose machine and template
    - tick which existing files the template may overwrite
    - choose the build root
  - "Keep Folder" is remembered in `plainFolders` (`src/main/plain-folders.ts`). File › Make Klive Project… converts later.
- **Build root:** Promote / Demote from Build Root in the Explorer. It is kept when the file is renamed.
- **Excluded items:** hidden from the tree and stored in the project. Managed by `dialogs/excludedItems/` and the commands `project:excluded-items`/`p:lx` and `project:exclude-item`/`p:x`.
- **Per-project language mapping:** `languages.<id>` set to an extension list such as `".asm|.kasm"`; set with `set`/`setl`/`setm`.
- **File-type registry:** `src/renderer/registry.ts` decides which editor or viewer opens each extension. Unknown files are probed to decide between text and binary (`src/renderer/appIde/project/project-node.ts`).
- **Docs:** `docs/content/en/guides/projects/` (`creating-projects`, `project-explorer`, `file-types`, `build-system`, `background-compilation`, `project-templates`, `exporting-code`).

---

### 7. BASIC program handling (in-machine BASIC, not compilers)

- **BASIC Listing view** (`src/renderer/appIde/DocumentPanels/BasicPanel.tsx`, `BasicLine.ts`, `basicViewState.ts`)
  - Reads the program live from machine memory.
  - Refresh, Copy to clipboard, Auto refresh, Show non-printable, ZX Spectrum / Sinclair font.
  - Detokenisers, one per machine:
    - ZX Spectrum: `basicListing.ts`
    - ZX80 / ZX81: `zx8081BasicListing.ts`
    - HT-1080Z Level II: `ht1080zBasicListing.ts`
    - Videoton TVC: `tvcBasicListing.ts`
    - Enterprise IS-BASIC: `epBasicListing.ts`
    - C64 BASIC V2: `c64BasicListing.ts` [DOC-DRIFT: `guides/analysis/basic-listing.mdx` does not mention the C64]
- **ZX81 / ZX80 program viewer** (`.p`, `.81`, `.o`, `.80`): `DocumentPanels/PFile/` (`pFileView.ts`, `oFileView.ts`, `Zx81ScreenView.tsx`). Shows system variables, the BASIC program, the display file and variables.
- **Tape viewers** list BASIC from tape blocks with the same decoder; HT-1080Z and TVC tapes have their own viewers.
- **Spectrum BASIC tokeniser** (`src/common/basic/spectrumBasicTokenizer.ts`)
  - Turns text into ROM-format tokens, including 128K keywords and hidden 5-byte numbers.
  - Used to import a `.bas` text file onto a disk image with an optional auto-run line (`src/common/diskfs/importFiles.ts`).
  - Used to generate disk BASIC loaders (`src/common/diskfs/diskExport.ts`).
- **Export-code BASIC loaders:** see §5. There is no standalone "export the BASIC listing to a file" feature beyond copying it to the clipboard.

---

### 8. Klive scripting (KSX)

- **Language:** a JavaScript subset with Klive identifier rules.
  - Supported: `let`/`const`, destructuring, function declarations, arrow functions, `if`, `while`, `do…while`, `for`, `for-in`, `for-of`, `break`, `continue`, `return`, `switch`, `throw`, `try/catch`, spread, `import`/`export` modules.
  - Not supported: `new`, `void`, `await`, `instanceof`, … (see the syntax docs).
  - Banned globals: `setTimeout` (use `delay`), `setInterval`, `eval`, `queueMicrotask`, …
  - Engine: `src/common/ksx/` (Lexer, Parser, `eval-tree-async`, `process-statement-async`, scopes, `ksx-module.ts`, `banned-functions.ts`, `script-runner.ts`).
- **Runtimes**
  - Main process: `src/main/ksx-runner/MainScriptManager.ts`.
  - Emulator renderer: `src/renderer/appEmu/ksx/EmuScriptRunner.ts`, chosen when the script's first statement is the literal `"emu"`.
- **Globals**
  - `$command(text)` runs any IDE command (`ide-commands.ts`).
  - `$emu`: `start`, `pause`, `stop`, `reset`, `restart`, `debug`, `stepInto`, `stepOver`, `stepOut`, `injectCode`, `runCode`, `debugCode` (`emulator.ts`).
  - `$project`: the project tree (`ProjectStructure.ts`).
  - `$notifications`.
  - `Output.log`, `info`, `warn`, `error`, `success`, `write`, `writeLine`, plus style helpers (`ScriptConsole.ts`).
  - `delay(ms)`.
  - Packages: `Z88dk`, and `fs` / `path` through import.
  - Other `.ksx` modules can be imported.
- **UI**
  - `.ksx` documents get Run, Stop and Show output buttons (`src/renderer/features/documents/ScriptingCommandBar.tsx`). [DOC-DRIFT] `reference/klive-script/index.mdx` still describes a "debug in a new instance" button.
  - Script Output document: `DocumentPanels/ScriptOutputPanel.tsx`.
  - Output pane: `outp scripting`.
  - Scripting History panel (activity bar, last 50 runs, click to rerun): `SideBarPanels/ScriptingHistoryPanel.tsx`.
- **Commands:** `script-run`/`scr`, `script-cancel`/`sc`, `script-output`/`so`, `run-build-function`/`rbf` (`commands/ScriptCommands.ts`).
- **Editor:** colouring only (`project/ksxLanguageProvider.ts`); a `.ksx` file cannot be a build root.
- **Docs:** `docs/content/en/reference/klive-script/` (`index`, `syntax`).

---

### 9. Unit testing of Z80 code (DeZog-compatible) [DONE]

**Source:**
- Runner and worker: `src/main/unit-tests/` (`UnitTestRunner.ts`, `unitTestService.ts`, `unitTestWorker.ts`, `runUnitTestWorker.ts`, `unitTestMachines.ts`, `unitTestProjectSettings.ts`, `wasmArtifacts.ts`)
- Project setup: `addUnitTestSupport.ts`; include generators `includes/kliveInclude.ts` and `sjasmplusInclude.ts`
- Discovery and reporting: `src/common/unit-tests/` (`discovery.ts`, `junit.ts`, `runnableCompilation.ts`, `unitTestGuards.ts`)
- Renderer: `src/renderer/appIde/unit-tests/`, `SideBarPanels/UnitTestsPanel.tsx`, `TestingCommands.tsx`, `UnitTestsBadge.tsx`

**Docs:** `guides/testing/unit-tests.mdx`, `command-line.mdx`.

- **Conventions**
  - A test is a label starting with `UT_`; its suite is its module.
  - The test frame comes from `UNITTEST_INITIALIZE`, and each test ends with `TC_END`.
  - Assertions: `TEST_A`, `TEST_A_UNEQUAL`, `TEST_REG`, `TEST_DREG`, `TEST_MEMORY_BYTE`, `TEST_MEMORY_WORD`, `TEST_STRING`, `TEST_STRING_PTR`, `TEST_MEM_CMP`, `TEST_FLAG_Z`, `TEST_FLAG_NZ`, `TEST_FAIL`, `DEFAULT_REGS`, `TEST_UNCHANGED_*`, `USE_ALL_REGS`.
  - The `ASSERTION`, `WPMEM` and `LOGPOINT` comments are honoured.
  - The Klive assembler writes the macros with parentheses; sjasmplus uses DeZog syntax.
- **Execution**
  - Runs headless and deterministically on a separate machine.
  - Builds the base state once (ROM boot plus every segment), then runs per test: init code, then the wrapper.
  - Interrupts are off; the test stack holds 50 words.
  - Timeouts are measured in emulated time.
  - Each test reports its T-states.
  - Outcomes: passed, failed, or an error (returned, stack, breakpoint, HALT, timeout, setup).
- **Machines** (code): 48K (and 16K), 128K, +3/+3E, Next, HT-1080Z, TVC, Enterprise, SAM Coupé.
  - The C64 is not supported.
  - "Debug a test" works on the 48K, 128K and +3 only.
  - [DOC-DRIFT] the guide lists fewer machines than the code.
- **UI:** Testing activity with a tree, filter and badge.
  - Toolbar: Run all, Run failed, Debug, Stop.
  - Per-row actions: Run, Debug, Copy result, Reveal in Disassembly.
  - Clicking a test or message jumps to the source.
  - Menu items: Run with coverage, Add unit-test support, Export JUnit.
  - Output pane: `tests`.
- **Commands** (`commands/UnitTestCommands.ts`): `test-list`/`tl`, `test-run`/`tr [pattern] [-failed] [-coverage]`, `test-debug`/`td`, `test-init`, `test-junit`.
- **Configuration:** a `unitTests` section in `klive.project` with `timeout`, `boot` (`rom` or `none`), `stopAtStart`, `machine`, `model`, `include`.
- **CI:** `klive test --junit … --coverage …` writes LCOV. There are TAP and text reporters (`src/cli/reporters/`), with GitHub Actions and GitLab examples in the docs.

---

### 10. Code editor (Monaco)

**Main files:**
- Panels: `src/renderer/appIde/DocumentPanels/CodeEditorPanel.tsx`, `TextEditorPanel.tsx`
- Editor and bootstrap: `src/renderer/features/editor/monaco/` (`MonacoEditor.tsx`, `monacoBootstrap.ts`)
- Breakpoints: `statementBreakpoints.ts`, `marginBreakpointMenu.ts`
- Diagnostics: `editorDiagnostics.ts`, `diagnosticQuickFixes.ts`, `ProblemCounter.tsx`
- Supporting modules: `monacoExternalEdits.ts`, `monacoClipboard.ts`, `monacoDebugShortcuts.ts`, `monacoEditorOptions.ts`
- Model cache: `features/editor/editorModelCache.ts`

**Feature backlog:** `src/renderer/appIde/DocumentPanels/editor-features.md`.

#### 10.1 General editing
- Everything Monaco provides: find and replace, multi-cursor, folding, bracket matching, minimap, the F1 palette.
- Undo history is kept per file.
- Pasting large text is safe.
- Rename edits spread across files.
- Problem counter, with Alt+F8 to step through problems; error counts on tabs.
- **Settings › Editor:** font family and size, render whitespace, tab size, insert spaces, detect indentation, autocomplete (off by default), quick suggestion delay, selection and occurrence highlight, background compile.
- **Pop out to window:** up to 4 floating documents, with Dock and Close, remembered per project (`dev/plans/FLOATING_DOCUMENT_WINDOWS_PLAN.md`, implemented).
- Split editor areas with the `doc-split-*` commands.
- Docs: `guides/editing/editor.mdx`.

#### 10.2 Language support

| Language | Features | Provider files |
|---|---|---|
| **Klive Z80 assembly** (most complete) | see below | `src/renderer/appIde/services/z80-providers.ts`, `z80-completion-data.ts`, `dma-editor.ts`, `LanguageIntelService.ts` |
| **ZX BASIC** | keyword hover/help, keyword and library completion (incl. `#include` paths and header options), signature help for built-ins, folding, block highlights, `#include` links; hover-on-symbol, definition, references, rename and outline need Klive BASIC data, so they do nothing under Boriel [PARTIAL/OFF] | `services/basic-providers.ts`, `basic-context.ts`, `basic-structure.ts`, `BasicIntelService.ts`, `src/common/kbasic/help*.ts` |
| **Klive 6502** | completion only [PARTIAL] | `m6502-providers.ts` |
| **sjasmplus, C, ca65** | colouring, gutter breakpoints, compiler diagnostics | |
| **Pascal, ZXB assembly, KSX** | colouring only | |

**Klive Z80 assembly features:**
- Completion: instructions; pragmas after `.`; directives after `#`; symbols.
- Hover:
  - instruction T-states
  - symbol information
  - macro body with `{{param}}` placeholders
  - each line's address and bytes
  - numeric literals converted between hex, dec, bin and oct
  - decoded `.copper` lines
  - decoded `.dma` lines with the program summary
- Go to definition (F12 / Ctrl+click), also on `#include` paths through the link provider.
- Find all references (Shift+F12).
- Rename (F2), across files and aware of module scopes.
- Document outline (Ctrl+Shift+O).
- Folding of every block construct.
- Block keyword pair highlighting.
- Semantic tokens: labels, macros, structs, `.equ`, variables, macro parameters.
- Colour swatches and a colour picker for `attr`/`ink`/`paper`.
- A code lens summarising each `.dma` program.
- Inline diagnostics with "did you mean" quick fixes (`diagnosticQuickFixes.ts`).
- [DOC-DRIFT] `editor-features.md` marks "inlay hints for hex/dec" as done, but the code does it as a hover. The only inlay hints are the profiler's (`src/renderer/features/profiler/profilerInlays.ts`).

**Still open in `editor-features.md`** [PLANNED]:
- signature help for macros and functions
- struct field completion
- snippet templates
- symbol value preview
- module-qualified completion
- further quick fixes (missing `.endm`, case fixes)

#### 10.3 Debugging in the editor
- Gutter breakpoints with conditions and hit counts.
- A margin context menu.
- Statement breakpoints inside a line (BASIC).
- Execution-point highlight.
- Source-comment breakpoints.
- Debug stepping shortcuts.
- Optional profiler inlay hints, off by default (`SETTING_IDE_PROFILER_INLAYS`).

#### 10.4 Navigation
**Source:** `src/renderer/appIde/navigation/` (`NavigationHistory.ts`, `textNavigationAdapter.ts`, `fileDocumentNavigationAdapter.ts`, `addressNavigationAdapters.ts`, `monacoTextModels.ts`), `services/NavigationHistoryService.ts`, `commands/NavigationCommands.ts`.
- Back and Forward history across the whole IDE: source files, Memory and Disassembly views, and popped-out NEX or Z88 banks.
  - A history dropdown with reasons (definition, output link, breakpoint, tab, go to, label, bank).
  - Remembered positions follow edits; closed documents reopen; dead entries are skipped.
- **Shortcuts:** Ctrl+- / Ctrl+Shift+- on macOS, Alt+← / Alt+→ elsewhere; mouse back/forward buttons. Can be changed through `shortcuts.navigateBack` / `navigateForward`.
- **Setting:** `ideBehavior.navRecordTabSwitches`.
- **Commands:** `nav-back`/`nb`, `nav-forward`/`nf`, `nav-history`/`nh`, `nav-clear`, and `nav` (open a file at a line).
- Docs: `guides/editing/navigation.mdx`.

#### 10.5 Command prompt
- `?` / `help`, command history with ↑/↓, `clh`, `cls`, `num`, `outp`, `sh`, `set`.
- Commands also run from KSX and through automation; `display-dialog` is refused there.
- Docs: `guides/editing/command-prompt.mdx`, `reference/commands.mdx`.

---

### 11. Settings related to languages (`src/common/settings/settings-pages.ts`, Integrations page)

- Boriel BASIC (Configure…).
  - [OFF] the "Compiler for BASIC programs" row (`zxbasic.compiler`) is commented out.
- sjasmplus (Configure…).
- cc65 bin folder (`ca65.binFolder`).
- ca65 linker config (per project).
- Undocumented 6502 instructions (`asm6502.undocumentedInstructions`).
- z88dk (Configure…), plus compiler, clib and optimise rows.
- PASTA/80 has no settings row; it is configured by command only.
- Automation enabled and level (Read, Control, Full).

---

### 12. Summary of partial, experimental, off and planned items

- **[OFF]** Klive BASIC compiler and its symbol intelligence in the editor.
- **[PARTIAL]**
  - Boriel BASIC (beta): no editor symbol intelligence, licence pending, Windows path separator unverified.
  - 6502 editor: completion only.
  - PASTA/80: no debugging.
  - `.zxb.asm`: no compiler.
  - `.lua`: build root without a compiler.
  - CLI cannot build ca65 projects.
  - z88dk: floats, structs and banked code are not debuggable; SDCC is disassembly-only.
- **[EXPERIMENTAL]** The C64 machine and its 6502 assembler and ca65 IDE integration; the SAM Coupé.
- **[PLANNED]**
  - PASMO integration (`dev/plans/PASMO_INTEGRATION_PLAN.md`)
  - a Pascal front end on the shared back end (`SHARED_Z80_BACKEND_PLAN.md` §8)
  - VIC-20, C16/Plus4 and C128 targets (`dev/plans/commodore/`)
  - the open items in `editor-features.md`
  - the Klive BASIC open items (`dev/ai/kbasic/compiler.md`)
  - G6.4 and G6.5 in `dev/plans/CLOSING_THE_GAPS_PLAN.md`
- **[DOC-DRIFT]**
  - The project templates page leaves out c64, ep, sam and tvc.
  - The BASIC Listing doc leaves out the C64.
  - The KSX doc describes a debug button that no longer exists.
  - The unit-test guide lists fewer machines than the code.
  - Hex/dec "inlay hints" are actually a hover.


---

## Part 4. User interface: windows, views, commands, settings

Status markers come from `dev/plans/*` headers: **[done]**, **[partial]**, **[planned/draft]**.

---

### 1. Windows and their roles

#### 1.1 Emulator window (`src/renderer/appEmu/EmuApp.tsx`)
- **Role:** the main window. It shows the running machine, and closing it quits Klive. On first start it is the only window open, with a welcome dialog.
- **Layout, top to bottom:**
  - Toolbar: `src/renderer/controls/Toolbar.tsx` with `ide=false`.
  - Emulator area: `src/renderer/features/emulator/EmulatorArea.tsx` and `EmulatorPanel.tsx`. The screen sits in a `SplitPanel` above the virtual keyboard.
  - Machine tool strip.
  - Emulator status bar.
  - `BackDrop`, which dims the window while a dialog is open.
- **Emulator toolbar:** `ExecutionControls.tsx` + `ViewControls.tsx` + `StartModeSelector.tsx`.
  - Start mode split button: **Run Machine (F5)** or **Debug Machine (Ctrl+F5)**, with a "Choose start mode" arrow.
  - Pause (Shift+F5), Stop (F4), Restart (Shift+F4).
  - Step Into / Over / Out, Step Over Line (Shift+F10), Step Into Target.
  - Source-vs-Z80 stepping toggle.
  - Step Back, Step Forward and Return to present (reverse debugging).
  - Machine settings (sliders icon), which opens Settings › Machine.
  - Stay on top (pin), instant screen toggle, beam position toggle.
  - Mouse capture button (ZX Spectrum Next only).
  - Show/Hide keyboard.
  - Mute/Unmute with a "Sound level" arrow. The arrow opens the Sound popover: volume, per-channel mutes, "Open Audio Mixer…" (`features/audioMixer/SoundPopover.tsx`).
  - Fast LOAD (rocket) and Rewind tape.
  - Record split button: start/stop video, plus an arrow for "IDE + Emulator Recording" and "Recording Settings...".
- **Responsive toolbar:** first the display buttons fold into a **View options** menu, then whole groups move to a **More (>>)** overflow (`ToolbarOverflow.tsx`, `ToolbarSplitButton.tsx`).
- **Screen overlays** (`src/renderer/features/emulator/`):
  - `EmulatorScreenOverlay` (the "how to start" hint)
  - `ExecutionStateOverlay` (paused/stopped)
  - `RecordingStateOverlay`
  - `BeamPositionOverlay` (paused raster beam)
  - `MouseCaptureOverlay` / `CapturedPointer`
  - `LayerDebugOverlay` and `NextLayersScreenOverlay` (Next layer debug view)
  - Rendering effects: `scanlineEffect.ts`, `tvNoiseEffect.ts`, `sharpScale.ts`. The screen is fitted to the window and snaps to the chosen zoom step.
- **Machine tool strips** under the screen (`src/renderer/appEmu/tool-registry.tsx`, `appEmu/machines/`):
  - `SpectrumMediaToolArea`: tape, disks, Microdrives, cartridge and drive-8 status. Used by the 48K, 128K, +3E, Timex, Scorpion, HT-1080Z, TVC, SAM Coupé and C64. Toggled by `emuViewOptions.showMediaInfo`.
  - `Z88ToolArea`: the Z88 card slots, always shown.
  - `NextLayersToolArea`: the ZX Spectrum Next Layers strip, off by default (`emuViewOptions.showNextLayers`).
- **Emulator status bar** (`appEmu/StatusBar/EmuStatusBar.tsx`):
  - Performance info: last/average frame time, frame count, `PC:`.
  - RZX badge: **PLAY**, **REC** or **VIDEO**.
  - Machine name: click opens Select Machine.
  - CPU frequency in MHz: click opens the Speed menu (1x–24x).
  - Right-click menu: Show Performance Info, Show Media Information, Show the Layers Strip, Hide Status Bar, Emulator Settings...
- **Virtual keyboard** (`appEmu/Keyboard/KeyboardPanel.tsx`): resizable, with heights saved per machine (`emuOptions.keyboardPanelHeights`). Layouts:
  - `Sp48Keyboard`: 48K and Timex
  - `Sp128Keyboard`: 128K-family default
  - `Z88Keyboard`: with UK/ES/FR/IT/DE/DK/SE layouts
  - `NextKeyboard`
  - `Zx80Keyboard`, `Zx81Keyboard`
  - `Ht1080zKeyboard`: varies by ROM set
  - `TvcKeyboard`, `EpKeyboard` (Enterprise), `SamKeyboard`, `C64Keyboard`
  - Shared helpers: `keyboard-common.tsx`, `KeyPressMapper.ts`
- **Full screen mode** [done] (`dev/plans/EMU_FULL_SCREEN_MODE_PLAN.md`; `appEmu/fullScreen/FullScreenEdgeBar.tsx`, `useFullScreenChrome.ts`, `fullScreenChromeModel.ts`; main side `src/main/emu-full-screen-mode.ts`):
  - Only the picture (and the keyboard, if shown) remains.
  - The toolbar slides in at the top edge and the status bar at the bottom edge.
  - Shortcut `Ctrl+Shift+F9`. On macOS it uses `setSimpleFullScreen`.
  - In the IDE window the same command just fills the screen.
- **Other emulator behaviour:**
  - Drag-and-drop of files onto the window (`useEmuFileDrop.ts`).
  - Stay-on-top, on by default.
  - Window sizing commands: Fit Window to Screen, Fit at 1x (`src/main/emu-window-sizing.ts`, `emu-machine-sizes.ts`).
  - Window positions and state are saved (`src/main/WindowStateManager.ts`).

#### 1.2 IDE window (`src/renderer/appIde/IdeApp.tsx`)
- **Role:** the second window, opened with View › Show IDE. Closing it only hides it, unless the setting "Close the emulator when the IDE is closed" is on.
- **Layout:**
  - Toolbar (`ide=true`): navigation Back/Forward/History (`features/navigation/NavigationControls.tsx`), execution controls (Run/Debug **Project**), "Sync source with breakpoint", "Show Memory Panel", "Show Disassembly Panel".
  - Activity bar (left or right).
  - `SplitPanel`: side bar | (tool area + document area). The tool area can sit on top or at the bottom.
  - IDE status bar.
- **IDE status bar** (`appIde/StatusBar/IdeStatusBar.tsx`):
  - Machine state: Turned off / Running / Pausing / Paused / Stopping / Stopped.
  - Compile status: in progress / not compiled / failed / successful.
  - History indicator "⟲ History {step}", with "Take over here".
  - Cursor `Ln`/`Col`.
  - Automation indicator with client count.
  - BASIC compiler picker (Boriel).

#### 1.3 Floating document windows [done, implemented 2026-11-14] (`src/renderer/appFloat/`; `dev/plans/FLOATING_DOCUMENT_WINDOWS_PLAN.md`)
- Any restorable document tab can "Pop Out to Window" into a frameless BrowserWindow. Main-process side: `src/main/floating-windows.ts`, `floating-windows-host.ts`.
- **Header** (`FloatHeader.tsx`): the document's tab grown into a title bar, with Modified / read-only / locked state, **Dock** ("Put the document back into the IDE window") and **Close** ("Close the document and this window").
- `FloatCommandBar.tsx` carries the document's command bar.
- The window renders a `DocumentAreaPane` with no tab strip.
- Limits: at most 4 windows (the plan lowered it from 8, Q7). The IDE menu and its accelerators work inside the floating window.
- Saved with the workspace (version 3 stores document, source area and bounds).
- The documents header shows "{n} windows open".
- **Open:** dragging a tab out of the IDE (Q6) is not built.

#### 1.4 Dialogs

**Emulator-window dialogs** (`src/renderer/appEmu/dialogs/emuDialogRegistry.tsx`)
- Joystick bindings: `joystick/JoystickBindingsDialog.tsx`
- First start ("Welcome to Klive!"): shared `appIde/dialogs/FirstStartDialog.tsx`
- Create Disk ("Create a new disk file"): `createDisk/*`
- Z88 Remove Card: `z88/removeCard/*`
- Z88 Insert Card: `z88/insertCard/*`
- Z88 Export Card ("Export the Content of Z88 Card in Slot n"): `Z88ExportCardDialog.tsx`
- Z88 Change RAM size: `z88/changeRam/*`
- About: shared
- Machine Select: shared
- Settings: shared
- Boriel BASIC setup: shared `appIde/dialogs/boriel/*`
- ZX Spectrum Next SD Card download: `nextSdDownload/*`. Downloads a model's NextZXOS SD image from kliveide.net with a progress bar.

**IDE-window dialogs** (`src/renderer/appIde/dialogs/ideDialogRegistry.tsx`)
- New Project ("Create a new Klive project"): `newProject/*`
- Export Code: `exportCode/*`
- Excluded Items: `excludedItems/*`
- First Start, About: `AboutDialog.tsx`
- SJASMPLUS Integration: `sjasmplus/*`. Local install or online download panels, status, apply.
- z88dk Integration: `z88dk/*`. Same structure; local or download.
- Machine Select ("Select Machine"): `machineSelect/*`. Filter box, model details, favourites star, double-click to switch.
- Settings: `settings/*`
- Detect Code and Data (and SkoolKit import): `detect/*`
- Boriel BASIC setup: `boriel/*`
- Make a Klive project (convert a plain folder): `makeProject/*` [done, `PLAIN_FOLDER_TO_PROJECT_PLAN.md`]

**Inline/overlay dialogs** (`controls/overlay/DialogProvider.tsx`)
- `appIde/dialogs/BreakpointDialog.tsx`: rich breakpoint editor.
  - Types: Execution, Memory read/write, I/O read/write, NextReg write, Copper instruction, Sprite attribute write, Interrupt event, DMA event, Palette write.
  - Options: condition, hit-count rule, action Stop/Log, "remove after stop", partition, mask, length.
- `DeleteDialog.tsx`, `RenameDialog.tsx`, `NewItemDialog.tsx` (new file/folder).
- `SetMemoryDialog.tsx` ("Set Memory Content": size, big-endian).
- `features/graphics/NameGraphicDialog.tsx`.
- `DocumentPanels/DiskExplorer/CodeStartDialog.tsx`.
- NEX annotation dialogs in `DocumentPanels/Next/`: `NexBankCommentDialog`, `NexEndOfLineCommentDialog`, `NexLabelDialog`, `NexLabelsDialog`, `NexOperandLabelDialog`, `NexReferencesDialog`, `NexRegionDialog`, `NexRegionsDialog`, `NexSynopsisCommentDialog`.
- File Manager: `FmTransferDialog` (copy/move with Auto / Raw bytes / Keep headers modes), `FmConflictDialog`, `FmDeleteDialog`, `FmMaskDialog` (`DocumentPanels/FileManager/FileManagerDialogs.tsx`).
- Native message boxes and file pickers from main (`src/main/save-file-dialog.ts` and others).
- **Architecture note:** most dialogs follow the MVC split Model / ViewModel / Controller / Intents / Ports / View (`dev/ai/ui-mvc-guide.md`).

---

### 2. IDE layout

#### 2.1 Activity bar (`src/renderer/registry.ts` `activityRegistry`; `appIde/ActivityBar/*`)
1. **Explorer** (`file-view`, icon files)
2. **Debug** (`debug-view`, icon debug)
3. **Machine info** (`log-view`, icon cpu)
4. **Scripting** (`scripting-view`, icon scroll-text)
5. **Testing** (`test-view`, icon flask). Its header has commands from `SideBarPanels/TestingCommands.tsx`: add unit-test support, runs.

Bottom of the bar: a **Settings gear**. The bar's context menu has Move Sidebar Left/Right, Hide/Show Sidebar and Appearance Settings.

#### 2.2 Side bar panels (`registry.ts` `sideBarPanelRegistry`; `appIde/SideBar/*`)
Panels are collapsible and resizable. Some have count badges or header actions, and some appear only for certain machines or features.

**Explorer activity**
- **Open Editors** (`features/openEditors/OpenEditorsPanel.tsx`, badge): open documents. Collapsed by default.
- **Klive Project**, the explorer tree (`features/explorer/ExplorerPanel.tsx`).
  - Context menu: Refresh, Make Klive Project..., New file..., New folder..., Expand all, Collapse all, Reveal in Finder/File Explorer, Rename..., Exclude, Delete, Promote/Demote Build Root.
  - Empty state: Open Folder / Create a Klive Project.
  - Files can be dragged (`projectFileDrag.ts`).

**Debug activity**
- **Z80 CPU** (`SideBarPanels/Z80CpuPanel.tsx`): registers and flags. Z80 machines.
- **6502 CPU** (`M6502CpuPanel.tsx`): C64.
- **Call Stack** (`CallStackPanel.tsx`; source-level stack in `debugger/source/SourceCallStack.tsx`; past-time stack in `debugger/history/HistoricalCallStack.tsx`).
- **ULA & I/O** (`UlaPanel.tsx`): Spectrum-family ULA timing and ports.
- **TVC Video** (`TvcVideoPanel.tsx`): CRTC, palette, border, video banks. Videoton TVC only.
- **Enterprise NICK** (`EpNickPanel.tsx`): ports, counters, LPB/LPT.
- **Enterprise DAVE** (`EpDavePanel.tsx`): paging, interrupts, sound.
- **SAM ASIC** (`SamAsicPanel.tsx`): paging, screen, CLUT, interrupts, beam.
- **SAM SAA 1099** (`SamSaaPanel.tsx`): sound channels, noise, envelopes.
- **C64 VIC-II** (`C64VicPanel.tsx`), **C64 CIA 1/2** (`C64CiaPanel.tsx`), **C64 SID** (`C64SidPanel.tsx`), **C64 Drive 8** (`C64DrivePanel.tsx`, the 1541 disk, head, VIA).
- **BLINK** (`BlinkPanel.tsx`): the Z88 BLINK chip.
- **Variables** (`appIde/debugger/source/VariablesPanel.tsx`): source-level variables (BASIC/C).
- **Watch** (`WatchPanel.tsx`, badge): watch expressions.
- **Breakpoints** (`BreakpointsPanel.tsx`, badge): can be grouped by kind.

**Machine info activity**
- **System Variables** (`SysVarsPanel.tsx`).
- **PSG (AY-3-8912)** (`PsgPanel.tsx`).
- **NEC UPD765 log** (`NecUpd765Panel.tsx`): floppy controller log, for disk-capable machines.
- **Next Palettes** (`PalettePanel.tsx`): header action pops it out to the Palette document.
- **Next Memory Mapping** (`MemMappingPanel.tsx`).
- **Copper** (`CopperPanel.tsx`): live Copper state.
- **Interrupts** (`InterruptsPanel.tsx`): Next interrupt system.
- **DMA** (`DmaPanel.tsx`): Next DMA state at a pause.

**Scripting activity**
- **Scripting History** (`ScriptingHistoryPanel.tsx`, badge): script runs, cancel, output.

**Testing activity**
- **Unit Tests** (`UnitTestsPanel.tsx`, badge): DeZog-compatible unit tests; run, debug, results.

#### 2.3 Document area (`src/renderer/features/documents/*`)
- **Split grid** of editor areas (`DocumentAreaGrid.tsx`, `documentAreaLayout.ts`): split right/down, move between areas.
- **Tab strip** (`DocumentTabs.tsx`, `DocumentTab.tsx`):
  - Error count per tab, read-only and locked indicators.
  - Tab context menu: Close, Close Others, Close All, Move Left/Right, Move to Previous/Next Editor Area, Pop Out to Window, Split Editor Right/Down, Reveal in Finder.
  - Scroll arrows and a "Show all open documents" list (`DocumentsHeader.tsx`).
  - Temporary versus permanent tabs (`openPermanent`).
- **Per-document command bars** (`DocumentCommandBar.tsx`), including the build-root bar with Compile / Inject / Run / Debug. Launch menus:
  - `TapeLaunchMenu.tsx`: TAP/TZX, HT tapes, CAS, ZX80/81 programs
  - `NexLaunchContextMenu.tsx`
  - `SpectrumSnapshotLaunchMenu.tsx`
  - `Z88SnapshotLaunchMenu.tsx`
  - `RzxLaunchMenu.tsx`
  - `MachineStateLaunchMenu.tsx`
  - `DebugRecordingLaunchMenu.tsx`
  - `ScriptingCommandBar.tsx` (.ksx)
- **Persistence:** the workspace is saved and restored (`useDocumentWorkspacePersistence.ts`, `appIde/restoreLastOpenDocuments.ts`).
- **Navigation:** Back/Forward history across documents (`appIde/navigation/*`, `features/navigation/*`).

#### 2.4 Document and viewer types (`registry.ts` `documentPanelRegistry`, `fileTypeRegistry`; `src/renderer/appIde/DocumentPanels/`)

**Editors**
- **Code editor**, Monaco (`CodeEditorPanel.tsx`, `features/editor/monaco/*`).
  - Features: diagnostics, quick fixes, background compile, breakpoints in the margin, debug shortcuts, problem counter.
  - Languages (`customLanguagesRegistry`): Klive Z80 asm (`.kz80.asm`, `.asm`), 6502 asm (`.k6502.asm`), ca65 (`.s`), SjASMPlus (`.sjasm`), ZXB asm (`.zxb.asm`), ZX/Boriel BASIC (`.bas`, `.zxbas`), Klive script (`.ksx`, `build.ksx`), Pascal (pasta80, `.pas`), C (`.c`, `.h`). Also `.lua`, and JSON for `klive.project` (read-only) and `.dis` sidecars.
- **Text editor** (`TextEditorPanel.tsx`): `.txt`, `.skool`, `.ctl`.
- **ROM annotation editor** (`Rom/RomAnnotationEditorPanel.tsx`, `RomLevelCard.tsx`): `.rom.dis`, `bootrom_ab.bin.dis`.
- **Palette editor** (`Next/PalFileEditorPanel.tsx`, `PaletteEditor.tsx`): `.pal`, `.npl`.
- **Sprite editor** (`features/sprite-editor/*`, `SprFileEditorPanel.tsx`): `.spr`.
  - Tool rail, grid, rulers, palette header, preview, animation, sheet browser and resizer, status bar, clipboard, selection, shortcuts.
  - 8-bit and 4-bit patterns [done, `SPRITE_EDITOR_4BIT_PLAN.md`].
- **Unknown file** (`UnknownFileViewerPanel.tsx`): fallback for unmatched types.

**Live machine views** (special/volatile documents, `features/documents/specialDocuments.ts`)
- **Machine Memory** (`features/memory/MemoryPanel.tsx`, `MemoryInspector.tsx`, `controls/memory/MemoryDumpViewer.tsx`).
  - Hex dump inside a shared frame: memory map bar, partition row, register strip, inspector column (`features/memoryMap/*`).
  - Heat-map overlays.
  - [done, `MEMORY_DISASSEMBLY_VIEWS_PLAN.md`]
- **Disassembly** (`DisassemblyPanel.tsx`, `DisassemblyRow.tsx`, `DisassemblyInspector.tsx`): banked, annotated, flow gutter, breakpoint indicators.
- **BASIC Listing** (`BasicPanel.tsx`): listings for Spectrum, ZX80/81, C64, Enterprise, HT-1080Z and TVC (`*BasicListing.ts`).
- **Copper List** (`CopperListPanel.tsx`): Next.
- **Interrupt Timeline** (`InterruptTimeline/*`): Next.
- **DMA Port Log**, **DMA Bus Timeline**, **DMA Transfers** (`DmaPortLog/*`, `DmaBusTimeline/*`, `DmaTransfers/*`): Next. The plan reports phases 1–5 shipped; phase 6 (transfers and memory overlay) is mentioned in `NEXT_DMA_DEBUGGING_PLAN.md`, but the registry already has the transfers document.
- **Next Registers** (`NextRegs/NextRegDocumentPanel.tsx`, `NextRegInspector.tsx`).
- **Sprite Inspector** (`SpriteInspector/*`: sprites table, patterns view).
- **Tilemap Inspector** (`TilemapInspector/*`: map and tile views, overlay).
- **Layer 2 Inspector** (`Layer2Inspector/*`).
- **Layers** (`LayersDocument/*`): Next layer priority stack, clip, per-layer pictures.
- **Palettes** (`NextPalettes/PaletteDocumentPanel.tsx`).
- **Audio Mixer** (`AudioMixer/AudioMixerDocumentPanel.tsx`) [done, `AUDIO_MIXER_PLAN.md`].
  - Per source: mute, solo, gain, peak/RMS, strongest frequency.
  - Spectrum / Scope / Spectrogram analysis views. Unmute-all and Reset.
- **Execution History** (`ExecutionHistoryPanel.tsx`): reverse debugging.
- **Profiler** (`ProfilerPanel.tsx`).
- **Graphics finder** (`features/graphics/GraphicsPanel.tsx`, `GraphicsView.tsx`): memory shown as graphics, PNG export.
- **File Manager** (`FileManager/*`): two-pane commander; see §6.

**Derived and pop-out views**
- **Command Result** (`CommandResult.tsx`): long command output.
- **Script Output** (`ScriptOutputPanel.tsx`).
- **Static memory dump** (`features/memory/StaticMemoryDump.tsx`, `StaticMemoryView.tsx`): bytes popped out of a file (NEX bank, Z88 bank, snapshot bank, tape block, P-file region).
- **Tape block viewer** (`Tape/TapeBlockViewerPanel.tsx`).
- **Tile snapshot** (`TileSnapshot/*`) and **Sprite pattern snapshot** (`features/sprites/PatternSnapshotPanel.tsx`): read-only pop-outs.

**File viewers**
- **Tape viewer** (`Tape/TapeViewerPanel.tsx`: block browser, timeline strip, header bytes): `.tap`, `.tzx`.
- **HT-1080Z / TVC tape viewer** (`Ht1080zTape/*`, `TvcTape/TvcCasView.tsx`): `.cas` (HT or TVC, detected from content), `.cmd`, tokenised `.bas`.
- **ZX80/ZX81 program viewer** (`PFile/*`, with ZX81 screen view): `.p`, `.81`, `.o`, `.80`.
- **Disk Explorer** (`DiskExplorer/DiskExplorerPanel.tsx`, `DskSurfaceView.tsx`): `.dsk`, `.trd`, `.scl`, `.d64`, `.mdr`.
- **Hard Disk Explorer** (`DiskExplorer/HardDiskExplorerPanel.tsx`): `.img`, `.hdf`, `.cim`.
- **NEX viewer** (`Next/NexFileViewerPanel.tsx`, `NexBankBrowser.tsx`, `NexBankSpritesView.tsx`, annotation editor `Next/annotationEditor/*`): `.nex`.
- **TBBLUE.TBU viewer**, Next core update file (`Next/TbuFileViewerPanel.tsx`) [done].
- **TBBLUE.FW viewer**, Next firmware file (`Next/FwFileViewerPanel.tsx`) [done].
- **ZX Spectrum snapshot viewer** (`Spectrum/SpectrumSnapshotViewerPanel.tsx`): `.sna`, `.z80`, `.szx`.
- **RZX viewer** (`Spectrum/RzxViewerPanel.tsx`): `.rzx`.
- **Z88 snapshot viewer** (`Z88/Z88SnapshotViewerPanel.tsx`, `Z88SlotBrowser.tsx`): `.z88`.
- **Klive machine state viewer** (`MachineState/*`): `.kls`.
- **Debug recording viewer** (`DebugRecording/*`): `.klr`.
- **Screen file viewers** (`Next/ScreenFileViewerPanels.tsx`, `features/screen-files/*`) [done, `SCREEN_FILE_VIEWERS_PLAN.md`]: `.scr`, `.shc`, `.shr`, `.slr`, `.sl2`, and `.nxi` (Layer 2).
- **VID viewer** (`Next/VidFileViewerPanel.tsx`): `.vid`.
- **Binary viewer** (`BinFileViewerPanel.tsx`): `.bin`, `.rom` (ROM files open here).
- **Image viewer** (`ImageViewerPanel.tsx`: Original size / Fit Width / Fit Page / zoom): `.png`, `.jpg`, `.jpeg`, `.gif`, `.bmp`, `.webp`, `.ico`, `.svg`, `.tiff`, `.tif`.

#### 2.5 Tool area (`appIde/ToolArea/*`; `registry.ts` `toolPanelRegistry`, `outputPaneRegistry`)
- **Commands tab** (`CommandPanel.tsx`): the interactive prompt, with history and Clear / Copy.
- **Output tab** (`OutputPanel.tsx`): a pane selector with **Emulator**, **Build**, **Script output**, **Log** (logpoints), **Tests**, **Automation**. Clear / Copy. Each empty pane shows a hint.
- **Header** (`ToolsHeader.tsx`): show at top or bottom, Maximize/Restore.

---

### 3. Interactive command prompt

Commands are registered in `src/renderer/appIde/IdeCommands.ts` (`registerIdeCommands`). `help` and `exit` are built into `appIde/services/IdeCommandService.ts`. There are **178 command ids**. Descriptions are the English text from `src/common/i18n/locales/en/commands*.json`; aliases are in parentheses.

**General / shell**
- `help` (`?`, `-?`, `-h`): help on commands (accepts a filter).
- `exit`: exits Klive IDE.
- `cls`: clears the command output.
- `clh`: clears the prompt history.
- `num`: converts a number to binary, decimal and hex.
- `sh`: opens a file with its associated program.
- `outp`: selects an output pane and navigates there.
- `display-dialog`: displays a dialog.
- `settings`: opens the Settings dialog on a given page.
- `set`: sets a setting (`-u` user, `-p` project).
- `setl`: lists settings.
- `setm`: moves settings between user and project (`-pull`, `-push`, `-c`).

**Project**
- `open` (`op`): opens a folder.
- `close`: closes the folder.
- `newp` (`np`): creates a Klive project.
- `project:excluded-items` (`project:list-excluded`, `proj:excluded-items`, `proj:list-excluded`, `p:lx`): lists excluded items.
- `project:exclude-item` (`project:exclude`, `proj:exclude-item`, `proj:exclude`, `p:x`): excludes or restores an item.

**Machine control**
- `em-start` (`:s`), `em-pause` (`:p`), `em-stop` (`:h`), `em-restart` (`:r`), `em-debug` (`:d`).
- `em-sti` (`:`): step into. `em-sto` (`.`): step over. `em-out` (`:o`): step out.
- `em-stl` (`:l`): step over the rest of the source line.
- `em-sit`: step into a named routine the statement calls.
- `em-rtf`: run to a call-stack frame.
- `em-err`: runtime-error stops on/off.
- `em-jmc`: Just My Code on/off.
- `em-src`: source vs Z80 stepping (`-i` also stops in interrupt handlers).
- `run-to` (`rtc`): runs to an address.

**Navigation and editor areas**
- `nav`: goes to a document.
- `nav-back` (`nb`), `nav-forward` (`nf`), `nav-history` (`nh`), `nav-clear`.
- `doc-split-right`, `doc-split-down`, `doc-move-next-area`, `doc-move-previous-area`, `doc-close-area`, `doc-close-other-areas`.

**Views (show/hide)**
- `show-memory` (`shmem`) / `hide-memory` (`hmem`).
- `show-disass` (`shdis`) / `hide-disass` (`hdis`).
- `show-copper` (`shcop`) / `hide-copper` (`hcop`) / `step-copper` (`stcop`).
- `show-int-timeline` (`shintl`) / `hide-int-timeline` (`hintl`).
- `show-nextregs` (`shnr`) / `hide-nextregs` (`hnr`).
- `show-history` (`shhist`) / `hide-history` (`hhist`).
- `show-profiler` (`shprof`) / `hide-profiler` (`hprof`).
- `show-file-manager` (`fm`).
- `show-sprites` (`shspr`), `show-patterns` (`shpat`), `export-patterns` (`exppat`): exports Next sprite RAM as `.spr`.
- `show-tilemap` (`shtm`), `show-tiles` (`shtl`).
- `show-layer2` (`shl2`).
- `layers`: hide/show/solo a Next layer on screen. `show-layers` (`shly`): the Layers document.
- `show-palettes` (`shpal`) / `hide-palettes` (`hpal`).
- `show-audio-mixer` (`shmix`).
- `show-tbu`, `show-fw`: open TBBLUE.TBU / TBBLUE.FW from the Next SD card.
- `beam`: shows or hides the paused beam position.
- `gfx` (`show-graphics`): graphics finder.

**Next DMA**
- `dma`: prints DMA state.
- `show-dma-log` / `hide-dma-log`.
- `show-dma-timeline` / `hide-dma-timeline`.
- `show-dma-transfers` / `hide-dma-transfers`.
- `step-dma`, `step-dma-block`, `step-dma-release`.

**Breakpoints and watches**
- `bp-set` (`bp`), `bp-del` (`bd`), `bp-en` (`be`), `bp-list` (`bpl`), `bp-ea` (`eab`), `bp-reset-hits` (`bprh`).
- `lp-en` (`lpe`): logpoint groups on/off. `lp-groups` (`lpg`).
- `as-en` (`ase`): ASSERTION-comment breakpoints. `wp-en` (`wpe`): WPMEM-comment watchpoints.
- `w-add` (`w`), `w-del` (`wd`), `w-list` (`wl`), `w-ea` (`wea`).

**Memory and registers**
- `dis`: disassembles a range (`-d`, `-c`, `-lc`).
- `setmem` (`sm`): sets 1–4 bytes.
- `setz80reg` (`sr`): sets a Z80 register.

**History and reverse debugging**
- `history`: lists records.
- `history-clear` (`hclr`).
- `history-export` (`hexp`): text or CSV trace.
- `step-back` (`stb`), `step-forward` (`stf`), `step-back-over` (`stbo`), `step-back-out` (`stbu`).
- `reverse-continue` (`rcont`), `reverse-continue-cancel` (`rcancel`).
- `history-present` (`hpres`), `history-take-over` (`htake`), `history-goto`.
- `debug-recording-save` (`drsave`), `debug-recording-load` (`drload`): `.klr`.

**Coverage, profiling and tests**
- `coverage` (`cov`), `coverage-reset` (`covr`), `memory-heat`.
- `profile` (`prof`), `profile-start` (`pst`), `profile-stop` (`psp`).
- `test-list` (`tl`), `test-run` (`tr`), `test-debug` (`td`), `test-init`, `test-junit`.

**Build**
- `compile` (`co`), `inject` (`inj`), `run` (`r`), `debug` (`rd`).
- `klive.build` (`kl.b`), `klive.compile` (`kl.co`), `klive.inject` (`kl.inj`), `klive.run` (`kl.r`), `klive.rundisk` (`kl.rdisk`, C64 drive 8), `klive.debug` (`kl.rd`).
- `expc`: export code.
- `run-build-function` (`rbf`).
- `sjasmp-reset` (`sjasmpr`), `z88dk-reset` (`z88dkr`), `z88dk-setup`, `pasta80-reset` (`p80r`).

**Scripts**
- `script-run` (`scr`), `script-cancel` (`sc`), `script-output` (`so`).

**Media, snapshots, state**
- `crd`: creates a disk file.
- `disk`: lists and edits disk or hard-disk images.
- `tape-load` (`tapeload`).
- `zx-snapshot` (`zxsnap`), `zx-snapshot-save` (`zxsave`).
- `z88-snapshot` (`z88snap`).
- `state-save` (`ssave`), `state-load` (`sload`).
- `zx-rzx` (`rzx`), `zx-rzx-record`, `zx-rzx-stop`, `zx-rzx-rollback`, `zx-rzx-point`, `zx-rzx-video`.
- `nex-run` (`nexrun`): copies a NEX to the SD card and runs it.
- `ncp` (`next-copy`): host ↔ Next storage copy.
- `pi-audio`: WAV or tone into the Next Pi I2S input.

**Annotations and reverse engineering**
- `label` (`lbl`, `nex-label`, `nl`).
- `ann-open`, `ann-new`, `ann-close`, `ann-info`.
- `ann-detect` (`detect`).
- `export-asm`.
- `skool-import`, `skool-export`.
- `vice-labels`: C64.
- `rom-ann-new`, `rom-ann-open`, `rom-ann-check`, `rom-ann-provenance`, `rom-ann-import-names`, `rom-ann-export`.

**Cross-check with `docs/content/en/reference/commands.mdx`**
- **In code but undocumented (44):** `display-dialog`, `dma`, all six `doc-*`, `em-err`, `em-jmc`, `em-rtf`, `em-sit`, `em-src`, `em-stl`, `exit`, `help`, `hide-disass`, `hide-dma-log`, `hide-dma-timeline`, `hide-dma-transfers`, `hide-int-timeline`, `hide-nextregs`, `hide-profiler`, all six `klive.*`, `pasta80-reset`, `settings`, `setz80reg`, `sh`, `show-dma-log`, `show-dma-timeline`, `show-dma-transfers`, `show-file-manager`, `show-int-timeline`, `show-nextregs`, `step-dma`, `step-dma-block`, `step-dma-release`, `z88dk-reset`, `z88dk-setup`.
- **In the docs but named differently in code:** the docs say `hide-disassembly` (code: `hide-disass`) and `setz80Reg` (code: `setz80reg`; the lookup uses exact `===`).

---

### 4. Menus (`src/main/app-menu.ts`, `src/main/menus/*`, `src/main/machine-menus/*`)

The menu is one native menu. On macOS it is the global menu bar; elsewhere both windows have it, and floating windows get its accelerators. It is dimmed while a dialog is open.

- **Klive (macOS only, `help-menu.ts`):** About, Install Command Line Tool..., Hide/Hide Others/Show All, Quit.
- **File (`file-menu.ts`):**
  - New Project..., Open Folder..., Open Recent ›, Make Klive Project...
  - Open File... (Cmd+O), File Manager...
  - Save Snapshot..., Save Machine State...
  - Quick Save State / Quick Restore State (Cmd/Ctrl+Alt+S / L).
  - Close Folder.
  - Settings... (Windows/Linux; on macOS it is in the app menu, Cmd+,).
  - Automation › Show Automation Output, Disconnect All.
  - Exit/Quit.
- **Edit (macOS only):** Undo, Redo, Cut, Copy, Paste, Paste and Match Style, Delete, Select All.
- **View (`view-menu.ts`):**
  - Machine Views ›: Memory, Disassembly, Audio Mixer, then the machine's own views.
    - Spectrum-family machines add BASIC Listing.
    - The Next adds Next Registers, Copper List, Sprite Inspector, Tilemap Inspector, Layer 2 Inspector, Layers, Palettes, Interrupt Timeline, DMA Port Log, DMA Bus Timeline, DMA Transfers.
  - Emulator window: Toolbar, Status Bar, Virtual Keyboard.
  - IDE window: Toolbar, Status Bar, Sidebar, Command and Output.
  - Fit Window to Screen, Fit Window to Screen at 1x, Show IDE.
  - Go Back, Go Forward.
  - Zoom › Actual Size / Zoom In / Zoom Out.
  - Toggle Full Screen.
  - Switch to Light/Dark Theme.
  - Toggle Developer Tools (Ctrl+Shift+I, only when allowed).
- **Machine (`machine-menu.ts`):**
  - Configure {machine}..., Machine Type › (favourites, then "Select machine…"; download-needed and experimental tags in `machine-types-menu.ts`).
  - Start (F5), Pause (Shift+F5), Stop (F4), Restart (Shift+F4).
  - Speed › 1, 2, 4, 6, 8, 10, 12, 16, 20, 24x.
  - Sound › Mute / Low / Medium / High / Highest, plus machine sound items.
  - Device submenus: Tape, Program, Disks, Cartridge, SD Card, Interfaces, Input (each ending with Input Settings...).
  - Hardware submenu named after the machine.
  - Record › Start/Stop Video Recording, Pause/Continue, IDE + Emulator Recording, machine record items (RZX), Recording Settings...
- **Debug (`debug-menu.ts`):**
  - Start with Debugging (Ctrl+F5).
  - Step Into, Step Over, Step Out, Step Over Line.
  - Step Back, Step Forward, Reverse Step Over, Reverse Step Out, Reverse Continue, Return to Present.
  - Execution History, Export Execution History...
  - Code Coverage, Reset Coverage, Detect Code and Data...
  - Start/Stop Profiling, Profiler.
  - Export Disassembly as Source...
  - Save Debug Recording..., Open Debug Recording...
  - ROM Annotations › per machine and ROM set (`rom-annotations-menu.ts`).
  - Next debug items (Step Copper and similar).
  - Sync Source with Breakpoint, Debugger Settings...
- **Build** (only for a Klive project with a build file): the build tasks collected from `build.ksx`, each run via `run-build-function`.
- **Help:** About (non-macOS), Klive IDE Home Page, Welcome Screen, {machine} Resources › links. The Z88 has User Guide, Developers' Notes, BBC BASIC, ROM source, third-party apps, and others.

**Machine-specific items** (registry: `machine-menus/machine-menu-registry.ts`)
- **ZX Spectrum 48/128/+3E/Scorpion/Timex** (`zx-specrum-menus.ts`):
  - Tape: Insert/Eject/Rewind/Fast load.
  - Floppy disks: Create Disk File, Boot Disk in Drive A, Change/Insert/Eject/Save as .trd/Write Protect Drive x.
  - ULA: Snow Effect, Late ULA Timing.
  - BASIC Listing view.
- DivMMC (`divmmc-menus.ts`): esxDOS ROM, SD image select/remove, NMI button.
- Interface 1 / Microdrives (`interface1-menus.ts`): Fast Microdrive, Boot, Insert/Change/New Blank/Save As/Eject/Write Protect.
- RZX (`rzx-menus.ts`): Record, Stop and Save, Insert Rollback Point, Roll Back, Render to Video.
- Timex (`timex-menus.ts`): Joysticks/Kempston bindings, Dock cartridge.
- Scorpion (`scorpion-menus.ts`): ROM selection messages.
- **ZX Spectrum Next** (`zx-next-menus.ts`, `zx-next-input-menus.ts`):
  - SD Card: Select Image, Use/Reset Default Image, Downloaded SD Cards (delete), Show TBBLUE.TBU / TBBLUE.FW, SD Card 2 select/eject.
  - Sound Output.
  - Hotkeys F1–F10: Hard Reset, Scandoubler, 50/60 Hz, Soft Reset, Expansion Bus on/off, Scanline weight, CPU speed, Multiface NMI, DivMMC NMI.
  - Joystick (driven by, machine mode, bindings) and Mouse.
  - The Next views and debug items listed under View and Debug.
- Z88 (`z88-menus.ts`): Soft/Hard Reset, Press Both SHIFT Keys, Raise Battery Low. LCD sizes 640×64/256/320/480 appear here, though the size is set in Settings.
- ZX80/ZX81 (`zx8081-menus.ts`): Program › Select, Load and Run, Rewind, Eject, Fast load.
- HT-1080Z (`ht1080z-menus.ts`): tape, RESET key, PAGE key, VIDEO CUT, Video RAM Access Dash.
- Videoton TVC (`tvc-menus.ts`): tape, HBF floppy (VT-DOS).
- Enterprise (`ep-menus.ts`, `ep-tape-menus.ts`): tape, IS-BASIC cartridge, FILE: device host folder, EXDOS floppy, Linear Palette Levels.
- SAM Coupé (`sam-menus.ts`): tape, 0/1/2 disk drives, SAM Mouse, ROM 3.0/3.1.
- C64 (`c64-menus.ts`, `c64-disk-menus.ts`, `c64-tape-menus.ts`, `c64-cart-menus.ts`):
  - Control ports (swap, bindings) and SID Filter / 6581 bias.
  - Drive 8: Insert/Change/Blank/Load and Run/Eject/Write Protect, Drive Sounds, Run from Disk.
  - Datasette, Cartridge.
- Mouse (`mouse-menus.ts`): capture, show pointer, sensitivity.
- Machine state and debug recordings: `state-menus.ts`, `debug-recording-menus.ts`. Source export: `source-export-menu.ts`. SD card backup: `sd-card-backup.ts`.

---

### 5. Settings, theming, i18n, shortcuts, layouts, controls

#### 5.1 Settings dialog (`src/common/settings/settings-pages.ts`, 89 rows; definitions in `setting-definitions.ts`; ids in `setting-const.ts`; UI in `appIde/dialogs/settings/*`)
The dialog has pages, search (which also finds the old menu path through `replaces`), Reset Page to Defaults, and changes apply at once. Row editors are switch, select, accent, file or button.

- **General:**
  - Open last project at startup; Close the emulator with the IDE; Focus the emulator after Run/Debug; Record tab switches in navigation history.
  - Excluded items (button, Klive projects only).
  - Automation: let scripts drive Klive; level Read / Control / Full.
  - File Manager: show hidden files; delete host files permanently.
- **Language:** Display language; Translations (button); Show translation keys (dev builds only).
- **Appearance:** Tone (dark/light); Accent; panel font and size; Sidebar on the right; Command and Output on top; Maximize Command and Output.
- **Editor:** font family and size; render whitespace; tab size; insert spaces; detect indentation; autocomplete; quick-suggestion delay; selection and occurrences highlights; background compile.
- **Emulator:** zoom steps; scanline effect; instant screen; beam position while paused; keep emulator on top; show performance info; show media info; show Layers strip; fast load.
- **Debugging:**
  - Stop in interrupt handlers while stepping; Just My Code; stop at runtime errors; sync source with breakpoint; group breakpoints by kind.
  - Advanced debugging switch.
  - Reverse debugging and its memory size (needs advanced debugging).
  - Coverage: clear on start; clear after injection; count executions/reads/writes; tint covered lines; profile hints in the editor.
- **Machine** (rows depend on the current machine):
  - ROMs: 48K, TR-DOS, esxDOS, Interface 1, Scorpion, Timex.
  - TV noise; snow; late ULA timing.
  - Next: sound output; RTC clock source, keep, kept clock.
  - Z88: keyboard layout, LCD resolution.
  - C64: PAL colour blending.
- **Input:** key mapping file; joystick bindings (Next, Timex); mouse capture, pointer, sensitivity (Next).
- **Recording:** video format, quality, frame rate; IDE + Emulator recording: IDE position, include pointer, show clicks, HiDPI.
- **Integrations:** SjasmPlus (button); cc65 and ca65 linker config; undocumented 6502 instructions; Boriel BASIC; z88dk folder, compiler, C library, optimisation.

**Hidden/persistent settings** (not in the dialog, in `setting-const.ts`): toolbar, status bar, keyboard and sidebar visibility; sidebar width; tool panel height; active tool and output pane; keyboard panel heights; machine favourites; joystick bindings; audio mixer state; HT-1080Z video options. Settings can also be set from the prompt (`set`, `setl`, `setm`), and the file location is in `src/main/settings-path.ts` and `portable.ts`.

#### 5.2 Theming
- **Code:** `src/renderer/theming/` (`ThemeProvider.tsx`, `theme.ts`, tokens `palette.ts`, `semantic.ts`, `dimensions.ts`, `componentAliases.ts`, `syntax.ts`, `rowSizes.ts`, `staticTokens.ts`; icon registry `icon-defs.ts`, `file-icon-defs.ts`, `image-defs.ts`, SVG parser).
- **Token layers:** L1 primitives (12-step Radix-style ramps), L2 semantics, L3 dimensions, L4 component aliases (`dev/ai/ui-design-system.md`).
- **Tones:** Dark and Light.
- **Accents (6)** (`src/common/theming/accents.ts`): Sinclair Blue, Spectrum Magenta, Ember, Ultraviolet, Deep Teal, Phosphor Green. Each has a secondary accent.
- **Syntax colours** can be customised with token JSON files (`docs/content/en/guides/customizing/syntax-colors.mdx`).
- **Rules and lessons:** `dev/ai/ui-theming-intent-and-lessons.md` is a long rule book. Examples: the toolbar folds then overflows; no colour literals; machine colours are not theme colours; check new UI in the `qps` pseudo-locale.

#### 5.3 i18n (`src/common/i18n/*`, `locales/{en,es,pt-BR,pt-PT,de,hu}`)
- Languages: English, Español, Português (Brasil), Português (Portugal), Deutsch, Magyar, plus the dev-only pseudo-locale `qps`.
- Catalogues are split by area: commands, menu, dialogs, panels, settings, statusbar, toolbar, emu, messages, and others. There is a glossary and generated keys and status.
- Guides: `dev/ai/localization.md`, `i18n-guide.md`.

#### 5.4 Keyboard shortcuts (`docs/content/en/guides/customizing/shortcuts.mdx`; `app-menu.ts`; `src/common/settings/reverse-shortcuts.ts`)
- **Changeable with `set -u shortcuts.*`:**
  - stepInto: F11, F12 on macOS.
  - stepOver: F10.
  - stepOut: Shift+F11, Shift+F12 on macOS.
  - stepOverLine: Shift+F10.
  - stepBack, stepForward, stepBackOver, stepBackOut, reverseContinue: Alt/Option combinations; Linux adds Ctrl.
  - navigateBack / navigateForward: Alt+←/→, Ctrl+- on macOS.
  - fullScreen: Ctrl+Shift+F9.
  - recordIdeEmu: Ctrl+Shift+F7.
- **Fixed:**
  - F5 / Ctrl+F5 / Shift+F5 / F4 / Shift+F4 (machine control).
  - Cmd/Ctrl+Shift+M (Select machine).
  - Cmd/Ctrl+Alt+S / L (quick save/restore state).
  - Cmd+, and Cmd+O (macOS).
  - Cmd/Ctrl+M (Next mouse capture).
- **In-view keys:**
  - File Manager, Total Commander style (`fileManagerKeys.ts`): F3 view, F4 edit, F5 copy, F6 move, Shift+F6 rename, F7 new folder, F8/Del delete, Tab, Insert/Space, +/-, Backspace, Alt+F1/F2, Ctrl+R, Ctrl+H, Ctrl+A, Alt+↑/↓.
  - Sprite editor shortcuts (`useSpriteShortcuts.ts`).
  - Monaco debug shortcuts (`monacoDebugShortcuts.ts`).
  - Explorer keys (`explorerKeyboard.ts`).
- **Key mapping:** a custom host-key → machine-key mapping file (`src/main/key-mappings/keymapping-parser.ts`).

#### 5.5 "Profiles/layouts"
- `src/common/profile/layouts/*` (c64, ep, ht1080z, sam, sp48, sp128, spp3e, timex, tvc, z88, zx8081, zxnext) are **not UI layouts**. They are profiler and coverage memory-partition layouts per emulator core.
- UI layout state lives in settings (sidebar side and width, tool panel position and height), the document grid (`documentAreaLayout.ts`), the saved workspace and `WindowStateManager.ts`.

#### 5.6 Controls library (`src/renderer/controls/`): kinds of controls
- **Layout primitives:** `layout/` (Panel, Row, Column, Label, Value, Flag, Separator), `SplitPanel`, `ScrollViewer`, `VirtualizedList`, `SpaceFiller`.
- **Inputs:** `Button`, `IconButton`, `Checkbox`, `RadioGroup`, `Dropdown`, `TextInput`, `LabeledSwitch`, `TabButton`, `new/BankDropdown`, `PartitionPicker`, `StartModeSelector`.
- **Toolbars:** `Toolbar`, `ToolbarSeparator`, `ToolbarSplitButton` / `SplitAction`, `ToolbarOverflow`, `ExecutionControls`, `ViewControls`.
- **Overlays:** `Modal`, `DialogForm` / `Field` / `Row` / `Label`, `overlay/DialogFooter`, `DialogProvider`, `OverlayProvider`, modal stack, `ContextMenu`, `Tooltip`, `HoverCard`, `BackDrop`, `ClickAwayListener`, `AttachedShadow`.
- **Data displays:** `data/` (registers, `DisassemblyText`, `FileFacts`), `DataSection`, `LabeledValue`, `LabeledGroup`, `memory/MemoryDumpViewer`, `bankBrowser/BankBrowser` and `ByteAnatomy`.
- **Machine graphics:** `Next/IndexedImageCanvas`, `Layer2Screen`, `ScreenCanvas`, sprites, `NextPaletteViewer`.
- **Misc:** `Icon`, `Logo`, `ErrorBoundary`, `generic/KeyHandler`.

---

### 6. Recording, screenshots, file manager, tool installs

#### 6.1 Recording
- **Emulator video recording:** renderer side in `appEmu/recording/RecordingManager.ts` and `RecordingContext.tsx`; main side in `src/main/recording/FfmpegRecordingBackend.ts`, `IRecordingBackend.ts`, `StubRecordingBackend.ts`, `ffmpegAvailable.ts`, `outputPath.ts`.
  - States: idle → armed → recording → paused.
  - Formats MP4, WebM or MKV; three quality levels; native or half frame rate.
  - Bundled FFmpeg. The record UI is hidden where FFmpeg is unavailable.
  - Output goes to `~/KliveExports/video/recording_YYYYMMDD_HHMMSS.*`.
- **IDE + Emulator recording:** both windows composed side by side at 30 fps, with the pointer and click rings (`src/main/recording/window-recording/*`: `FrameComposer`, `WindowFrameSource`, `ClickTracker`, `AudioPadder`, `layout.ts`, `windowRecordingMenu.ts`). Window titles show "● REC".
- **RZX:** play, record, rollback, and render an RZX recording to video (`appEmu/machines/rzxPlayback.ts`, `rzxRecording.ts`; status-bar badges).
- **Debug recordings (`.klr`):** save, load and view.

#### 6.2 Screenshots
- There is **no interactive screenshot UI**. Screenshots exist only through automation and the CLI (`klive run --screenshot`, `src/common/headless/screenImage.ts`, `MainToEmuProcessor.ts`) and the automation API's "Read" level.
- PNG export exists in the Graphics finder (`features/graphics/graphicsPng.ts`) and the screen file viewers.

#### 6.3 File Manager [done, closed 2026-11-04] (`dev/ai/file-manager.md`; `docs/content/en/guides/media/file-manager.mdx`)
- A two-pane, Total Commander style **document** (`$fileManager`), opened with File › File Manager... or `fm`.
- **Drives:**
  - Host volumes, home, `~/Klive`, `~/KliveProjects`, the open project.
  - Machine storage, only while the machine is stopped: Next SD, DivMMC, drives A:–D:, Microdrives, tape.
  - Disk images: `.dsk`, `.trd`, `.scl`, `.mdr`, `.mgt`, `.d64`, FAT `.img`/`.hdf`/`.cim` partitions, IDEDOS.
  - Tapes: `.tap` read/write, `.tzx` read-only.
- **Operations:** copy and move with previewed conversion (Auto / Raw bytes / Keep headers), conflicts, delete (to Trash on the host), rename, make folder, select by mask, F3 viewer (BASIC, SCREEN$, text, bytes, Open as memory), a progress bar and cancel, and a button bar showing the F-keys.
- **Code:**
  - Renderer: `appIde/DocumentPanels/FileManager/*`
  - Common: `src/common/fileManager/{fmTypes,fmJobTypes,fmTransfer}.ts`
  - Main: `src/main/file-manager/{fmDrives,fmJobs,fmService}.ts`
  - File systems: `src/common/diskfs/`
- **Not built:** search, folder compare/sync, archives, FTP, in-place editing, and "Start waits for a running job".

#### 6.4 Tool install UI
- Downloader with progress, cancel and sha256 (`src/main/tool-install/download.ts`), plus archive extraction (`archive.ts`).
- Used by:
  - SJASMPLUS Integration dialog (`main/sjasmp-integration/sjasmplus-integration-service.ts`)
  - z88dk Integration dialog (`main/z88dk-integration/z88dk-integration-service.ts`)
  - Boriel BASIC setup dialog (`main/boriel-integration/boriel-install-service.ts`)
- The Next SD card download dialog has its own downloader (`src/main/next-sd/*`).
- The command-line tool install lives in `src/main/cli-install.ts` (menu: Install Command Line Tool...).

---

### 7. Docs cross-check notes
- `get-started/meet-the-ide.mdx` agrees with the code: toolbar, 5 activities plus the Settings gear, side bar, editor, build bar, Commands/Output, prompt (`?`), status bar. It lists the six languages, and two tones with six accents.
- `get-started/meet-the-emulator.mdx` and `guides/emulator/emulator-window.mdx` agree with the toolbar buttons, the status bar context menu, the media strip, Speed (Normal–24x), Sound (Mute–Highest), the View menu items and full screen mode.
- Other guides covered: `guides/emulator/{audio-mixer,choosing-a-machine,custom-roms,keyboard,screen-recording}.mdx`; `guides/customizing/{settings,shortcuts,language,syntax-colors,advanced-debugging,diagnostics}.mdx`; `guides/media/{tapes,disk-explorer,file-manager,machine-state,snapshots,rzx-recordings,microdrives,trdos-disks,z88-snapshots,disks-tutorial}.mdx`.
- **Advanced debugging switch** (`src/common/features/advancedDebugging.ts`): execution history, reverse debugging and profiling/coverage UI appear only while `features.advancedDebugging` is on. It is on by default and read once at startup.
- **Experimental flag:** `MachineInfo.experimental` shows a tag in the Machine menu, Select Machine and New Project, but no machine sets it today. The audio mixer plan still calls the C64 experimental (no SID samples), so the C64 has no mixer.

### 8. Planned, partial or open UI-related items (`dev/plans`)
- **Planned or draft, nothing built:**
  - `NEXT_WIFI_EMULATION_PLAN.md`
  - `SEND_TO_NEXT_WIFI_PLAN.md` (G6.5, open)
  - `NEXT_HARDWARE_DEBUGGING_PLAN.md` (G6.4, deferred)
  - `NEX_DEBUGGING_FOLLOWUP_PLAN.md`
  - `PASMO_INTEGRATION_PLAN.md`
  - `ZX_NEXT_FIDELITY_PROOF_PLAN.md`
  - `ZX_SPECTRUM_NEXT_HARDWARE_TEST_CATALOGUE_PLAN.md`
- **Partial:**
  - `ZX_SPECTRUM_NEXT_JOYSTICK_MOUSE_PLAN.md`: emulation done; its header says host plumbing has not started, though the code already has joystick-binding and mouse-capture settings and menus.
  - `PI_I2S_AUDIO_PLAN.md`: phases 1–3 built; the guide page and an IDE status piece are missing.
  - `ZXNEXT_3_03_PLAN.md`, `ZXNEXT_KS3_FOLLOWUP_PLAN.md`: open.
  - `NEXT_DMA_DEBUGGING_PLAN.md`: phases 1–5 shipped; phase 6 noted.
  - `CLOSING_THE_GAPS_PLAN.md`: G10 partly open.
  - Floating windows: dragging a tab out is not built.
- **Done and in the UI today:** floating windows, emulator full screen, audio mixer, memory and disassembly views, screen file viewers, 4-bit sprite editor, TBU and FW viewers, plain folder → project, Next palette debugging, interrupts debugging (in review), Next SD cards, SAM Coupé, Enterprise.


---

## Part 5. Architecture, infrastructure, build, tests and docs

**Code size** (TS/TSX files / lines): `src/main` 306 / ~80k · `src/common` 380 / ~82k · `src/renderer` 973 / ~194k · `src/emu` 328 / ~67k · `src/cli` 27 / ~3.4k · `src/preload` 2 / ~200 · C sources for the WASM cores: 187 files / ~56k lines.

---

### 0. Current architecture in brief

**Processes and windows (Electron 45)**
- **Main process** (`src/main/index.ts`). It owns:
  - the application menus, settings and file system access;
  - the "main store";
  - all compilers and external tools;
  - the automation server, file watchers, ffmpeg recording and Next SD card downloads.
- **Emulator renderer** (`BrowserWindow` "Emu window", URL `?emu`; app in `src/renderer/appEmu/`). This is where the emulated machine runs.
- **IDE renderer** ("Ide window"; `src/renderer/appIde/`). It is created hidden unless shown (`--noide` / `--showide`). It hosts the Monaco editor, panels, debugger UI and IDE command service.
- **Floating document windows** (`?float=<slot>`; `src/renderer/appFloat/`). Each is an IDE renderer in "satellite" mode holding one document. The code allows at most 4 (`MAX_FLOATING_WINDOWS = 4` in `src/common/messaging/messages-core.ts`); the plan text says 8, but the code and `dev/patterns/satellite-renderers.md` say 4.
- **Renderer window settings:** all of them use `nodeIntegration: true`, `contextIsolation: false`, `webSecurity: false` and `backgroundThrottling: false`.
- **Preload** (`src/preload/index.ts`, 192 lines) does three things: exposes `@electron-toolkit/preload`'s `electronAPI` (ipcRenderer), exposes `api.getPathForFile`, and shows a Klive-logo loading animation.

**Threads**
- **The emulator runs on the emulator renderer's main JS thread.** Every machine is a C core compiled to WASM with clang (`--target=wasm32`, no Emscripten).
  - It is driven by `src/emu/machines/MachineController.ts`: a `setTimeout`/`performance.now()` frame loop with frame-time compensation (around lines 1958-2240).
  - The shared in-core debug loop is `src/emu/machines/wasmDebugLoop.ts` plus `src/emu/z80/wasm/z80-debug-loop.c`.
  - There is no Web Worker and no SharedArrayBuffer.
- **Audio** goes to an `AudioWorkletNode` (`src/renderer/features/emulator/AudioRenderer.ts`, `Sampling.worklet.js`), on the audio thread.
- **Node `worker_threads` in main:**
  - background compile and language intelligence: `src/main/compiler-integration/runWorker.ts` → `compilerWorker.ts`;
  - the Z80 unit-test runner: `src/main/unit-tests/runUnitTestWorker.ts` → `unitTestWorker.ts`, which runs headless WASM machines.
- **Child processes:** external compilers via `execa` (`src/main/cli-integration/CliRunner.ts`) and ffmpeg for recording (`src/main/recording/FfmpegRecordingBackend.ts`).
- **The CLI** is a separate Node process: Klive's own Electron binary with `ELECTRON_RUN_AS_NODE=1` runs `out/main/cli.js`.

**State and messaging**
- **State model** (`src/common/state/`): a home-grown "redux-light" (`redux-light.ts`, `store.ts`, about 13 sub-reducers). **Every process holds a full copy of `AppState`.**
  - A renderer forwards its own actions to main (`ForwardAction`).
  - The main store (`src/main/main-store.ts`) applies them and re-broadcasts to every live renderer except the source (`renderer-routing.ts`).
  - Action sources: `MessageSource` = `"emu" | "ide" | "main" | "float1..4"`.
- **RPC model** (`src/common/messaging/`):
  - Request/response over Electron IPC channels `MainToEmu`, `EmuToMain`, `MainToIde`, `IdeToMain`, `MainToFloat` and `FloatToMain`, each with a `*Response` channel.
  - `MessengerBase` correlates requests by ID, with a 60 s default timeout and opt-out for unbounded methods.
  - `MessageProxy.buildMessagingProxy` turns an API interface into a JS `Proxy` that sends `ApiMethodRequest{method,args,targetId}`.
- **The three APIs:**
  - `MainApi` (about 150 methods, 1,495 lines): file system, dialogs, compile, settings, projects, SD cards, File Manager…
  - `EmuApi` (about 145 methods, 2,104 lines): machine commands, CPU and memory, breakpoints, Next hardware state, screen image…
  - `IdeApi` (about 24 methods): output panes, IDE commands, documents. `ide-api-routing.ts` classifies each IdeApi method as broadcast / document / ide / fanout / float.
- **IDE→Emu calls go through main**, which relays them by `targetId` (`src/main/RendererToMainProcessor.ts` around line 1926). There is no direct renderer-to-renderer channel.
- **Main-side handling:** `src/main/renderer-request-handler.ts` is the single handler behind `EmuToMain`, `IdeToMain` and `FloatToMain`, and it answers `event.sender`. `RendererToMainProcessor.ts` implements `MainApi`.
- **Renderer-side handling:** `src/renderer/main.tsx` picks the messenger by URL, creates the renderer store with a forwarder, and registers IPC listeners at module load (before React) so early broadcasts are not lost. Processors are `appEmu/MainToEmuProcessor.ts`, `appIde/MainToIdeProcessor.ts` and `appFloat/satelliteController.ts`.
- **Data flow, example:** an IDE "Run" goes IDE → (`MainApi`) main compiles in a worker or external tool → main → (`EmuApi` relay) emulator renderer injects the code and runs it in WASM → the emulator dispatches state actions → main → broadcast to IDE and floating windows.

---

### 1. Main process (`src/main`)

**Core files**
- `index.ts` (1,020 lines): window creation, single-instance lock, the store subscription that rebuilds menus, quit and save orchestration, floating window creation.
- `main-store.ts`: the main store.
- `RendererToMainProcessor.ts`: the `MainApi` implementation.
- `renderer-request-handler.ts`, `renderer-routing.ts`: request handling and action fan-out.
- `WindowStateManager.ts`: saves and restores window bounds.
- `emu-window-sizing.ts`, `emu-machine-sizes.ts`: emulator window size per machine.
- `emu-full-screen-mode.ts`: full-screen mode (plan done).

**Menus**
- `app-menu.ts`, `menus/` (file, view, machine, debug, help, rom-annotations).
- `machine-menus/`: about 22 per-machine menu modules plus `machine-menu-registry.ts`.
- `machine-types-menu.ts`, `debug-recording-menus.ts`, `source-export-menu.ts`.

**Settings and paths**
- `settings.ts`, `settings-path.ts`: the settings file is `~/Klive/<settings file>`; `KLIVE_SETTINGS_FILE` overrides it for isolated tests.
- `settings-utils.ts`, `settings-page-memory.ts`, `emulator-preferences.ts`, `ui-language.ts`.
- `portable.ts`: Windows zip portable mode, with data in `<exe>/KliveData/{Klive,KliveProjects,KliveExports,AppData}`.

**Startup switches**
- `launch-switches.ts`: `--machine <id>[:<model>]`, `--start`.
- `index.ts` also reads `--noide`, `--showide`, `--automation`.

**Projects and files**
- `projects.ts`, `project-template.ts` (templates in `src/public/project-templates/`), `plain-folders.ts` (convert a plain folder to a project; plan done).
- `open-file.ts`, `save-file-dialog.ts`, `sniff-content-kind.ts`, `directory-content.ts`.
- `file-watcher.ts`, `annotation-file-watcher.ts`.

**Compilers and toolchains**

The compilers themselves are probably another reviewer's area; they are listed here as infrastructure:
- Built-in: `z80-compiler/` (Klive Z80 assembler), `m6502-compiler/`, `compiler-common/` (CPU-neutral assembler core), `z80-backend/` (shared MIR back end), `kbasic/` (Klive BASIC, switched off), `compiler-shell/`.
- External: `sjasmp-integration/`, `z88dk-integration/`, `boriel-integration/` (zxbc, bundled kit), `zxb-integration/`, `ca65-integration/` (cc65), `pasta80-integration/`.
- `compiler-integration/` (registry and workers).
- `cli-integration/` (`CliManager`, `CliRunner`: execa wrapper with ANSI stripping).
- `tool-install/` (`download.ts`, `archive.ts`): downloads sjasmplus and z88dk releases from the GitHub API, with sha256.

**Scripting**
- `ksx-runner/`: `MainScriptManager`, `ScriptConsole`, `ide-commands`, `emulator`. KSX scripts run in main.
- The interpreter is in `src/common/ksx/` (lexer, parser, async evaluator); script packages are in `src/script-packages/{sjasm,z88dk}`.

**Unit tests**
- `unit-tests/`: `unitTestService` (main side), worker, `wasmArtifacts`, machine selection.

**Recording**
- `recording/`: ffmpeg H.264/MP4 backend (`@ffmpeg-installer/ffmpeg`), a stub backend, and `window-recording/` (whole-window recording with a click tracker and audio padder).

**Disk, storage and media**
- `hard-disk-images.ts`, `hard-disk-edit.ts`, `disk-image-edit.ts`, `disk-folders.ts`, `cbm-disk-save.ts`.
- `sd-card-access.ts` (serialises `.cim` access), `next-sd-card-file.ts`, `zx-next-storage-copy.ts`.
- `fat32/`, `next-sd/`, `file-manager/` (see §4).

**Other**
- `zxnext-rtc.ts`, `zxnext-rtc-store.ts`: the Next RTC, stored in `zxnext-rtc.json` in the Klive home.
- `key-mappings/keymapping-parser.ts`: key mappings from `src/public/keymappings`.
- `history-export.ts`: execution trace export.
- `cli-install.ts`: macOS "Install Command Line Tool…" symlinks `/usr/local/bin/klive` to `Resources/cli/klive` via an AppleScript admin prompt.
- `app-version.ts`: the version from `package.json`.
- `standInMachine.ts`, `registeredMachines.ts`, `ui-actions.ts`, `electron-utils.ts`.

---

### 2. Renderer infrastructure (non-UI parts)

**Bootstrap**
- `src/renderer/main.tsx`: chooses emu / ide / float from the URL.
- `CachedServices.ts`, `IpcRegistration.ts`, `registry.ts`, `reportError.ts`, `machineRebuildRejections.ts`.

**Core services** (`src/renderer/core/`)
- API proxies: `MainApi.ts`, `EmuApi.ts`, `IdeApi.ts` (hooks such as `useEmuApi` build proxies over the messenger).
- `RendererProvider.tsx` (React context: store, messenger, services).
- `FileProvider.ts` / `IFileProvider.ts`, `UiServices.ts`, `ValidationService.ts`, `uiLanguageSync.ts`, `useMachineController.ts`, `useInitializeAsync.ts`, `useResizeObserver.ts`, `tree-node.ts`.

**IDE services** (`src/renderer/appIde/services/`)
- `AppServicesProvider.tsx`, `DocumentHubService.ts`, `DocumentServiceProvider.tsx`, `IdeCommandService.ts`.
- `ProjectService.ts`, `ScriptService.ts`, `NavigationHistoryService.ts` (with its factory), `OuputPaneService.ts`.
- `LanguageIntelService.ts`, `BasicIntelService.ts`, and the language providers `z80-providers.ts`, `m6502-providers.ts`, `basic-*` (Monaco).
- `command-parser.ts`, `ide-commands.ts`, `dma-editor.ts`, `z80-completion-data.ts`, `z80-tstates-data.ts`.
- Service interfaces are in `src/renderer/abstractions/` (`AppServices`, `IMachineService`, `IProjectService`, `IIdeCommandService`, `IDocumentHubService`, …).

**Emulator-side services**
- `src/renderer/appEmu/MachineService.ts`, `MainToEmuProcessor.ts`, `useEmuStartup.ts`.

**MVC pattern**
- Guides: `dev/ai/ui-mvc-guide.md` and `dev/patterns/dialog-mvc-pattern.md`.
- Shared code in `src/renderer/mvc/`:
  - `core/`: `UiStore`, `UiController`, `LatestRun`, `errors`, `types`;
  - `react/`: `useController`, `useViewModel`;
  - `dialogs/`: `DialogPorts` (FilePicker, Confirm, DialogClose), `useDialogPorts`, `ConfirmDialog`.
- Pattern: Model (pure `reduce`) → ViewModel (`selectViewModel`) → Controller (intents, ports, LatestRun guards) → dumb View plus container. Ports are injected so the logic is tested without React.
- Reference implementation: `src/renderer/appIde/dialogs/sjasmplus/` plus `test/dialogs/sjasmplus/`. Test helpers are in `test/mvc/`.

**Feature switch registry**
- `src/common/features/` contains only `advancedDebugging.ts`.
- The single setting `features.advancedDebugging` (on by default; read once at startup and published to the store) gates:
  - execution history, reverse debugging and `.klr` recordings (G4);
  - coverage, profiler, unit tests and the CLI (G5).
- It works through the machine feature flags `MF_EXEC_HISTORY`, `MF_PROFILE` and `MF_REVERSE_DEBUG`.

**Feature modules** (`src/renderer/features/`, a feature-folder layout and not a registry)
- `audioMixer` (mixer UI and hooks), `copper` (Next Copper view model and breakpoints), `coverage` (heat map decorations), `cpus` (CPU choices).
- `dma` (zxnDMA view model and overlay), `documents` (document area, tabs, launch menus for tape / snapshot / NEX / RZX / state, floating transfer, workspace persistence).
- `editor` (Monaco model cache), `emulator` (EmulatorPanel, audio renderer and worklet, overlays, keyboard / mouse / joystick hooks, scanline and TV noise effects).
- `explorer` (project tree), `graphics` (graphics viewer, PNG), `history` (trace / disassembly view models), `interrupts` (Next interrupts timeline).
- `layer2`, `layers`, `memory`, `memoryMap`, `navigation` (back/forward history).
- `next-palette`, `nextRegs`, `openEditors`, `profiler`.
- `screen-files` (SCR, LoRes and Timex viewers), `sprite-editor`, `sprites`, `tilemap`.

---

### 3. CLI, automation, headless mode, integration

**The `klive` CLI** (`src/cli/`; plans `UNIT_TESTS_CLI_PLAN` and `COMMAND_LINE_AUTOMATION_PLAN`, both closed and now only in git history)
- Entry: `src/cli/index.ts` → `run-cli.ts`. It is bundled as `out/main/cli.js`.
- Launchers: `build/cli/klive` (sh) and `build/cli/klive.cmd`, shipped in `Resources/cli`.
- Supporting files: `args.ts`, `io.ts`, `format.ts`, `project.ts`, `compile.ts`, `coverage.ts`, `headless.ts`, `exit-codes.ts`.
- **Top-level verbs:**
  - `test [<dir>]`: build and run Z80 unit tests headless. Options: `--filter`, `--list`, `--junit`, `--no-timestamp`, `--coverage` (lcov or kcov), `--reporter pretty|plain|tap`, `--timeout`, `--bail`, `--machine sp48|sp128|spp3e|zxnext`, `--rom`, `--sjasmplus`, `--use-ide-settings`.
  - `build [<dir>]`: compile the build root. Options: `--out` (.hex or binary), `--machine`, `--sjasmplus`, `--z88dk`, `--use-ide-settings`.
  - `run [<dir|file>]`: run a project or a file (`.tap .tzx .sna .z80 .szx .kls .nex .p .81 .o .80`) headless.
    - Stop conditions: `--frames`, `--tstates`, `--until-pc`, `--until-halt`, `--bp`, `--timeout`.
    - Input: `--keys`, `--wait-frames`.
    - Outputs: `--dump-mem`, `--dump-regs`, `--screenshot`, `--save-state`, `--json`.
    - Machines: sp48, sp128, spp3e, zxnext, zx80, zx81, ht1080z, tvc, ep, sam, c64.
  - `disk <action>`:
    - On `.dsk` (+3DOS), `.trd`/`.scl` (TR-DOS) and `.mdr`: `ls`, `info`, `add`, `get`, `rm`, `mv`, `compact`, `new`.
    - On `.img`/`.hdf`/`.cim` (FAT16/32): `new`, `ls`, `info`, `add`, `get`, `rm`, `mv`, `mkdir`, `--partition`.
  - `ide <verb>`: drive a running Klive (verbs below).
  - `help`, `--version`.
- **`klive ide` verbs** (`src/cli/verbs/ide/`): `status`, `start`, `pause`, `stop`, `reset`, `restart`, `step`, `wait`, `build`, `run`, `debug`, `inject`, `export`, `regs`, `mem`, `poke`, `bp`, `screenshot`, `cmd`, `events`, `rpc`.
  - Global options: `--json`, `--timeout`, `--launch` (starts Klive with `--automation --noide`), `--connection`.
- **Exit codes:** 0 ok, 1 failed, 2 build errors, 3 usage / config / no Klive / level too low, 4 internal error, 5 timeout.
- **Supporting folders:**
  - `rpc/`: `client.ts` (JSON-RPC client) and `launch.ts` (starts Klive);
  - `run/`: `breakpoints.ts` and `inputs.ts` (key typing);
  - `reporters/`: `reporter`, `tap`, `text`.
- **Docs:** `docs/content/en/reference/command-line.mdx` covers the command table, the app's startup switches (`--machine`, `--start`, `--noide`, `--showide`, and `open -a "Klive IDE" --args …` on macOS), exit codes and examples. Further guides are `/en/guides/testing/command-line/` and `/en/guides/testing/automation/`.

**Automation API**
- **Protocol** (`src/common/automation/protocol.ts`, version 1):
  - JSON-RPC 2.0, one JSON message per line, over a Unix domain socket (POSIX) or a named pipe (Windows).
  - A connection file at `<klive-home>/run/automation.json` holds the socket and a token.
  - Settings `automation.enabled` and `automation.level` (`read` < `control` < `full`, default `control`) are read only from user settings. `--automation` turns it on for one run.
  - Maximum line 4 MB; maximum memory transfer 64 KB; default timeout 60 s.
- **Methods:**
  - `session.hello`, `session.info`, `session.capabilities`;
  - `machine.state`, `start`, `pause`, `stop`, `reset`, `restart`, `debug`, `step`, `wait`;
  - `cpu.get`, `cpu.set`;
  - `memory.read`, `memory.write`;
  - `breakpoints.list`, `set`, `remove`, `clear`;
  - `project.info`, `build`, `run`, `debug`, `inject`, `export`, `open`;
  - `screen.capture`, `ide.command`;
  - `events.subscribe`, `events.unsubscribe`.
- **Events:** `machine.stateChanged`, `machine.breakpointHit`, `project.built`, `ide.output`.
- **Error kinds:** `unauthorized`, `not-ready`, `level-too-low`, `no-project`, `no-machine`, `timeout`, `feature-disabled`, `command-denied`, `command-failed`, `invalid-params`.
- **Server** (`src/main/automation/`):
  - `AutomationServer.ts`; `automation-controller.ts` (start/stop when the setting changes, logs to the Automation output pane, status to the store);
  - `host.ts` (abstraction over the main store, EmuApi and IdeApi so tests can use fakes);
  - `connection-file.ts`, `socket-path.ts` (handles the `sun_path` 104/108-byte limit, falls back to `$XDG_RUNTIME_DIR` or tmp; Windows pipe `\\.\pipe\klive-<hash>-<random>`);
  - `methods.ts`, `method-types.ts`, `encode.ts`, `errors.ts`, `log.ts`;
  - `handlers/`: `breakpoints`, `commands`, `cpu`, `ide`, `machine`, `memory`, `project`, `session`.

**Headless mode** (`src/common/headless/`)
- `HeadlessMachineFactory.ts`: creates the production `*WasmV2Machine` classes without Electron. WASM bytes and ROMs are injected, so it works in a worker, in vitest and in the CLI.
- `headlessMachines.ts`.
- `frameRunner.ts`: whole frames, run-to-address and IDE injection flows in emulated time (20 ms per frame), so runs are deterministic.
- `runToStop.ts`, `keyboard.ts`, `nexLoad.ts` (direct NEX loader), `screenImage.ts`, `tapeBlocks.ts`.

**Integration constants**
- `src/common/integration/constants.ts`: output pane IDs `emu`, `build`, `scripting`, `log`, `tests`, `automation`.
- Per-tool messaging contracts: `src/common/messaging/{SjasmplusIntegration,Z88dkIntegration,BorielIntegration}.ts`.

---

### 4. Storage and file-system helpers

**`src/common/diskfs/`** (pure, process-agnostic; plan `DISK_IMAGES_AND_FILE_SYSTEMS_PLAN`, closed and in git history; guide `dev/ai/file-manager.md`, `dev/ai/diskfs/README.md`)
- `types.ts`: the `DiskFileSystem` interface.
- `open.ts`: picks the file system by extension or content.
- `blockDevice.ts`: 512-byte LBA devices over `.img`, `.hdf`, `.cim` or memory; partitions.
- `fat.ts`: FAT16/FAT32 from Microsoft's spec, 834 lines.
- `plus3dos.ts` (+3DOS `.dsk`), `trdos.ts` (TR-DOS `.trd`/`.scl`), `mdrfs.ts` (Microdrive), `mgtfs.ts` (MGT +D/DISCiPLE/SAM `.mgt`), `cbmdos.ts` (1541 `.d64`), `idedos.ts` (+3e IDEDOS partitions), `tapefs.ts` (`.tap` read/write, `.tzx` read).
- `hardDisk.ts`, `hardDiskFs.ts`.
- `importFiles.ts`: host file → disk file (`.tap`, `.scr`, `.bas` tokenised, CODE).
- `edit.ts`: pure edit operations.
- `diskExport.ts`: build output → bootable `.dsk`/`.trd`.

**FAT32 for the Next SD card** (`src/main/fat32/`)
- An older, separate implementation: `Fat32Volume`, `FatBootSector`, `FatDirEntry`, `FatLongFileName`, `FatMasterBootRecord`, `FatPartitionEntry`, `FatFile`, `FatFsInfo`.
- `CimFileManager.ts`: Klive's `.cim` sparse SD image, 64 MB–16 GB.
- `CimHandlers.ts`, `FileManager.ts`. There is also a stray `debug.txt`.

**File Manager** (`src/main/file-manager/`)
- `fmDrives.ts`: host volumes, project, floppy and MDR images, hard-disk images read sector by sector.
- `fmJobs.ts`: copy/move with progress and cancel, delete, rename.
- `fmService.ts`: the `MainApi` surface.
- Shared types in `src/common/fileManager/`.

**Hard disks in main**
- `src/main/hard-disk-images.ts`: GB-size images never travel to the renderer.
- `sd-card-access.ts`: serialises machine sector I/O against explorer I/O.

**Next SD cards** (`src/main/next-sd/`; plan `dev/plans/NEXT_SD_CARDS_PLAN.md`, **closed 2026-11-17**)
- `nextSdCards.ts`: base card per ROM set, plus a working copy per model.
- `downloadNextSdCard.ts`: from `https://kliveide.net/next-sd/<setId>.cim.gz`, checked against the manifest's gz size and sha256, via Electron `net`.
- `checkNextSdCard.ts`: a cheap boot-ability check.
- `nextModelGate.ts`: the download dialog gate.
- `nextSdDownloadService.ts`, `nextSdDownloads.ts`, `sdCardSlots.ts`.
- Packaging and hosting:
  - The installer carries only `next-sd/nextzxos-26.11.cim.gz` (24 MB).
  - Cards are published to `gh-pages:next-sd/`, with at most five hosted.
  - Dev scripts: `next-sd:fetch`, `next-sd:build`, `next-sd:pack`, `next-sd:publish`, `next-sd:check-site`, `next-sd:stage`.

**Next Wi-Fi: not implemented**
- `dev/plans/SEND_TO_NEXT_WIFI_PLAN.md` (G6.5, send a `.nex` to a real Next over Wi-Fi): **draft, open questions (2026-10-08), nothing implemented.** It includes a spike on real hardware and a user guide for Wi-Fi setup.
- `dev/plans/NEXT_WIFI_EMULATION_PLAN.md` (an emulated ESP-01 on UART 0 bridged to the host network, at the AT-command level rather than emulating the Xtensa chip): **draft, nothing implemented (2026-11-08).** Background is in `docs/content/en/under-the-hood/emulator-internals/next-wifi.mdx`.

**Imaging and screen files**
- `src/common/imaging/png.ts`: a minimal PNG encoder for screenshots (CLI and automation).
- `src/common/screenFiles/`: `zxScreen.ts` (6144+768 layout), `timexScreen.ts` (hi-colour / hi-res), `loresScreen.ts` (Next LoRes), `screenFile.ts` (fixed-size files, optional 128-byte PLUS3DOS header). Plan `SCREEN_FILE_VIEWERS_PLAN` is implemented.

**Structs** (`src/common/structs/`)
- `TapeDataBlock.ts`, `tape-const.ts` (pilot pulse constants).
- `project-const.ts` (project file keys for MDR and SD card paths).
- `project-conversion.ts` (plain folder → project types).

---

### 5. Build and packaging

**Toolchain**
- `electron-vite` 6 with `build/electron.vite.config.ts`.
- Main entries: `index`, `compilerWorker`, `unitTestWorker`, `cli`. Preload and renderer are built separately.
- Path aliases: `@common`, `@messaging`, `@state`, `@renderer`, `@emu`, `@main`, `@mvc`, …
- TypeScript 6 with `build/tsconfig.{node,web}.json`; `build/type-errors-baseline.json` is used by `dev/scripts/check-types.cjs`, which fails only on new errors.
- ESLint config: `build/eslint.config.cjs`.
- `build/style-mandate-baseline.json`: style mandate baseline, now empty.

**Key runtime dependencies**
- `@electron-toolkit/*`, `@ffmpeg-installer/ffmpeg`, `intl-messageformat` with `@formatjs/icu-messageformat-parser`.
- `fflate` (gzip), `@radix-ui/react-select`, `overlayscrollbars-react`, `react-popper`, `react-switch`, `virtua`, `usehooks-ts`, `classnames`.
- `electron-updater` is a dependency, but **no in-app update check exists**: grep finds no `autoUpdater` use. The release guide lists auto-update feeds as "not done".

**Key dev dependencies**
- Electron ^45.5, electron-builder ^26.18, React 18.3, Monaco 0.55 with `@monaco-editor/react`.
- Vite 6, Vitest 5, jsdom, Playwright 1.65, sass, sharp, eslint 10, prettier, ts-node, execa.
- Fontsource fonts: Fira Code, Inconsolata, Inter, JetBrains Mono, Noto Sans Mono, Iosevka.
- Node engine: `^22.22.2 || ^24.15.0 || >=26`.

**npm script groups** (`package.json`)
- `dev`, `build`, `build:app`.
- `build:check` runs: changes check, runtime index check, ROM annotations check, i18n check, type check.
- `build:<machine>-wasm` and `check:<machine>-wasm-size` for 12 cores, plus `build:all-wasm`.
- `benchmark:*`.
- `build:{win,mac,mac:arm64,linux,linux:arm64}`, with `prepackage:*` staging the Boriel kit per platform.
- `test*`, `change*`, `release:*`, `doc:*`, `i18n:*`.
- `rom:annotations*`, `next-fpga:*`, `next-roms:*`, `cbm-*`, fixtures scripts, `runtime:bundle`, `kbasic:help`.

**electron-builder config** (in `package.json` `build`)
- `appId: dotneteer.kliveide`; output folder `artifacts/`.
- Targets:
  - macOS `.pkg` for x64 and arm64;
  - Windows NSIS installer x64 plus a zip portable x64 (`asar: false`, `build/installer.nsh`);
  - Linux AppImage for x64 and arm64.
- `files`: `out/**/*`, `LICENSE`, `THIRD_PARTY_NOTICES.md` (an allowlist).
- `extraResources`: Boriel kit (`boriel/`), `roms/`, `next-sd/` (one gz card), `keymappings/`, `project-templates/`, `images/`, the WASM `.wasm` files per machine (`wasm/zxSpectrum48`, `timex`, `zxSpectrum128`, `zxSpectrumP3e`, `zxNext`, `z88`, `zx8081`, `ht1080z`, `tvc`, `enterprise`, `samcoupe`, `commodore/c64`), and `cli/`.
- No code signing or notarization ("not done" in the release guide).

**Sizes**
- `NEXT_SD_CARDS_PLAN.md` records "the v0.68.1 installers are 151-196 MB" before the SD card change. It does not record a size after the change.
- WASM artifacts are roughly 0.19–0.6 MB each, e.g. `zx-spectrum48.wasm` 239 KB, `zx-spectrum128.wasm` 596 KB, the Next profiles 419–452 KB each, `c64.wasm` 205 KB.

**WASM build**
- `dev/scripts/build-*-wasm.cjs` compile C directly with `clang --target=wasm32` (overridable, e.g. `SP48_WASM_CC`), with speed / size / lto profiles (`-O3`, `-Oz`, `-flto`).
- Explicit export lists come from `*-exports.cjs` (CPU, debug loop, conditions, history, profile, RZX, audio channels, DivMMC, IF1); volatile-symbol lists support the state and replay rules.
- Supporting scripts: `wasm-layout.cjs`, `wasm-build-lock.cjs`, `check-wasm-cpu-contract.cjs`.
- Outputs go to `src/emu/machines/<m>/wasm/dist/`.

**GitHub workflows** (`.github/workflows/`)
- `test.yml`: push and PR. Type-check, the sp48 WASM size check, `build:all-wasm`, `next-sd:fetch` (cached), then vitest shards (unit 1/2, unit 2/2, kbasic, cores 1/3–3/3), all on ubuntu.
- `slow-tests.yml`: manual only; the `e2e-slow` tier.
- `changeset-check.yml`: on PRs, requires a changeset unless the `no-changeset` label is set.
- `book-pr-check.yml`: PRs touching `docs/books/**`.
- `deploy-doc.yml`: push to master, or called from release. Builds and deploys kliveide.net to GitHub Pages; receives `GOATCOUNTER_STATS_TOKEN`.
- `deploy-doc-preview.yml`: manual or a specific branch; preview deploy at `/preview/<branch>`.
- `release-artifacts.yml`: the author's private build (manual, artifacts only), also reused by `release.yml`.
  - Jobs: `build-on-windows` (NSIS + portable), `build-on-linux`, `build-on-linux-arm64`, `build-on-mac` (x64), `build-on-mac-arm64`.
  - Each job smoke-tests the packaged `klive --version`, `klive test`, `klive run`, and checks the bundled SD card.
- `release.yml`: on a master push whose commit is "Release v…" and whose version is untagged, or manually with dry_run. Runs verify → build → publish (GitHub release with six kits plus `SHA256SUMS.txt`) → docs redeploy → smoke check of the live landing page.
- `.github/dependabot.yml`: weekly, with separate streams for root and `docs/`; pins React 18, vite major, `@vitejs/plugin-react` major.

**Release process** (`dev/ai/release-guide.md`, decisions D1–D16)
1. `npm run change:status`, then `release:prepare -- --dry-run`.
2. `release:prepare` (run locally) creates the `release/vX.Y.Z` branch, writes the CHANGELOG section, deletes consumed changesets, bumps the version, runs the gates (`build:check`, `lint:renderer`, `test:fast`, `doc:build`, `doc:check`, `release:verify`), then commits, pushes and opens the PR.
3. The author edits the Highlights.
4. Merging triggers `release.yml`.
- No pre-releases. `package.json` holds the last released version between releases.
- "Not done": signing and notarization, auto-update feeds, preparing the PR from CI, translating the CHANGELOG.

**Changesets** (home-grown, not `@changesets/cli`)
- Format: `dev/changes/README.md`; guide: `dev/ai/changesets-guide.md`; scripts: `dev/scripts/changes.cjs`, `changes-lib.cjs`.
- Markdown with front matter: `type` (`feature`→minor, `fix`→patch, `breaking`, `known-issue`, `internal`), `issues`, `bump`, `highlight`, `key`.
- About 18 pending changesets are in `dev/changes/` now.
- `CHANGELOG.md` (175 KB) has no Unreleased section.

---

### 6. Tests

**Frameworks and setup**
- Vitest (`build/vitest.config.ts`) with projects:
  - `node` (`test/**/*.test.ts`) and `jsdom` (`*.test.tsx`) form the **unit tier** (about 40 s);
  - `e2e-cores` (tests that instantiate real WASM cores) and `e2e-kbasic` are the **fast e2e tiers**;
  - `e2e-slow` runs only on request;
  - `perf`.
- Tier membership is in `build/e2e-tests.ts`. A core instantiated in the unit tier fails with a message (`test/vitest.setup.ts`, which also pins English for i18n).
- `dev/scripts/run-tests.cjs` runs the unit tier always and skips a fast e2e tier when its content hash is unchanged (stamps in `node_modules/.cache/klive-tests/`).
- `test:fast` is what CI and release use. `test:timings` enforces the 20 s per-file limit for the fast tier.
- **Playwright** is used for:
  - the doc screenshot harness (`dev/scripts/doc-shots/harness.cjs`, Electron driver);
  - the ZX Next visual test browser tier (installed Chrome).
- There is no Playwright suite for the Electron app. Instead, `dev/scripts/*-ide-check.cjs` scripts drive the built app: automation, boriel, c64, ca65, kbasic, z88dk, zx81, unit-tests, floating-windows, debug-recording, z88 annotations. They are run by hand, e.g. `automation-ide-check.cjs` uses `--automation --noide` with an isolated `KLIVE_SETTINGS_FILE` and drives the built CLI.
- **Visual tests** (`dev/ai/visual-tests-guide.md`, `npm run test:visual`, `visual:serve`):
  - Tier 1: the Next WASM core headless under Vite SSR (`test/harness/zxnext/cli/run.ts`).
  - Tier 2: Chrome via Playwright, booting NextZXOS from a clone of the `.cim` and running `.nexload` frame by frame.
  - Judged by probes, golden hashes and AI review; output to `.local/visual-tests/`.
  - Cases live in `test/visual/{copper,parity}`.
- **Hardware harnesses** (`test/harness/`): `c64`, `commodore`, `enterprise`, `gcr`, `ht1080z`, `m6502`, `samcoupe`, `sp128`, `sp48`, `timex`, `tvc`, `via`, `z88`, `zx81`, `zxnext` (scripted sessions through ports, NextRegs, memory, picture and audio; README; self-tests).
- **Architecture tests:** `test/architecture/{boundaries,assembler-boundaries}.test.ts`.

**Counts**
- 1,683 `*.test.ts(x)` files and about 17,600 `it(`/`test(` cases (a rough grep count).
- Files per folder, largest first:
  - wasm 202, zxnext-hw 146, controls 122, renderer 110, z80-assembler 97, kbasic 69, main 67, dialogs 65, commands 63, c64-hw 40, annotations 37, emu 31;
  - z88 29, ksx 26, common 26, debug 24, zxnext-shared 22, ep-hw 19, tvc-hw 17;
  - zx8081-hw / z80-disassembler / spectrum / spectrum-hw / sam-hw 16 each;
  - sp128-hw / reverse-eng / ht1080z-hw 15 each; machines / m6502-hw / fat32 14 each; zxSpectrum 13; drive-hw 12; harness 11; z88dk / timex-hw / diskfs 10 each;
  - unit-tests / theming / sprite-editor / spectrum-kit / file-manager 9 each;
  - recording / phase8 / navigation / memory / ht1080z / disk / cli 8 each;
  - z80-backend / m6502-assembler / i18n / docs / c64 / audio 7 each;
  - mvc / automation 6 each; zx8081 / tvc / ep / boriel 5 each; zxnext / tape / messaging 4 each;
  - sjasm-int / settings / scripts / debugger / ca65 3 each; script-packages, rom-annotations, m6502-disassembler, disassembly, debugRecording, command-parser, changesets, architecture 2 each;
  - about a dozen folders with 1 each.
- **What the non-emulator folders cover:**
  - `cli` (args, verbs, e2e), `automation` (server, protocol docs, socket path, connection file), `messaging` (transport, floating), `main` (menus, SD cards, portable mode, settings, CLI install, window state, projects);
  - `docs` (book examples, docs i18n, prose, tokens, grammar), `scripts` (next-sd tools, packaged SD cards), `changesets`, `i18n`, `mvc`, `theming` (type-scale and row-size contracts);
  - `architecture`, `ai-notes`, `diskfs`, `fat32`, `file-manager`, `screen-files`.

---

### 7. Documentation

**Website** (`docs/`)
- A separate npm package: Next 16.4.6 (`--webpack` is required), Nextra 4.6.1 plus a patch-package fix, React 19.3, Shiki 4 with the custom `z80klive` grammar, Pagefind search.
- Published at https://kliveide.net via GitHub Pages (`docs/public/CNAME`). Previews at `/preview/<branch>`.
- Rules R1–R7 are in `dev/ai/docs-site.md`; landing page design in `docs/design.md`.
- **Content** (`docs/content/<lang>/`), 845 pages:
  - en 785: `get-started` 12, `guides` 89 (analysis, customizing, debugging, editing, emulator, languages, machines, media, next, projects, testing), `reference` 31 (command-line, commands, machine-types, whats-new, klive-script, z80-assembler, m6502-assembler), `under-the-hood` 47 (emulator-internals 42, contribute 4);
  - `library` 580: the imported Cambridge Z88 User Guide, Developers' Notes and BBC BASIC reference, via `dev/scripts/import-z88-wiki.cjs`, English only;
  - the **book** 30 pages, unlinked by design (D6).
- **The book:** *Unraveling the ZX Spectrum Next, Vol. 1*.
  - Web chapters `book/01-z80n … 22-game` plus appendices A–E.
  - `docs/books/unraveling-next/` (book.json, cover, examples) is synced from the separate `zx-next-book` repo by `dev/scripts/sync-unraveling-book.cjs`.
  - The PDF is at `docs/public/books/`.
- **Docs i18n:** languages en, es, pt-BR, pt-PT, de, hu (`docs/i18n/languages.json` must match the app's enabled languages).
  - Only `get-started/` is translated (12 pages each); landing and site chrome strings are in `docs/i18n/{landing,ui}/en.json`.
  - Workflow: `doc:i18n:todo` / `doc:i18n:merge`, `docs/i18n/TRANSLATING.md`.
- **Other site parts:**
  - `docs/app/(root)/klive-live-stats/`: the GoatCounter dashboard.
  - `docs/landing/`: landing page (`features.ts` with `since` versions, `GoatCounter.tsx`, `StatsDashboard.tsx`), `docs/page-components/`, `docs/redirects.json`, `docs/goldens/` (route and asset goldens), committed `docs/fonts/`, and `docs/authoring/` (off-site notes, including the Klive BASIC docs).
- **Checks** (`doc:check`): routes, links, guide images, highlighting, weight, release links, prose (bans em dashes and buzzwords), i18n.
- **Screenshots are generated:** `dev/scripts/doc-shots/` (Playwright plus recipes); guide in `dev/ai/doc-screenshots-guide.md`.

**Developer docs** (`dev/`; overview `dev/README.md`; none of it ships)
- **`dev/ai/`** (about 37 entries), guides for AI and developers:
  - README, release-guide, changesets-guide, i18n-guide, localization, docs-site, doc-screenshots-guide, hardware-articles-guide;
  - ui-mvc-guide, ui-design-system, ui-theming-intent-and-lessons, visual-tests-guide, interactive-command-notes;
  - wasm-core-debug, wasm-migration-intent-and-lessons, wasm-v2-machine-migration-guide;
  - file-manager, `diskfs/`, nex-debugging, nex-reverse-engineering-guide, klive-basic-switch;
  - commodore, sam-coupe, videoton-tvc, zx8081, zxnext-models, zxnext-rtc, zxnext-ks3-memory-and-28mhz-wait, `zxnext-cores/`;
  - `boriel/`, `kbasic/`, `rom-annotations/`, `z88dk/`, `zxbasic-syntax/`.
- **`dev/patterns/`** (15): annotations, boriel-basic-debug-info-proposal, dialog-mvc-pattern, dialog-pattern, kbasic-lowering, kbasic-string-ownership, nextbuild-studio-features, reverse-engineering-tools, **satellite-renderers** (floating window architecture), source-debugging-model, z80-backend-{debug-builder, frontend-guide, lir-regalloc, mir, optimiser}.
- **`dev/plans/`**: about 34 plans plus subfolders (`audio-mixer`, `commodore`, `dma-debugging`, `memory-disassembly-views`, `next-interrupts`, `palette-debugging`, `screen-file-viewers`). Statuses are in §9.
- **`dev/research/`**: 38 entries, including PDFs (765 FDC, MMC spec, NextZXOS/esxDOS APIs, Spectrum ROM disassembly), ROM `.asm` listings, tapes, and packs for clk-zx8081, commodore, enterprise128, sam-coupe, videoton-tvc, tvc-software, zx80/zx81 tapes, zx81-tosec, next-graphics-assets, isometric-engines, zx_go.
- **`dev/vendor/`**: `boriel-basic` (`kit.json`, archives fetched), `next-fpga` (VHDL fetched; comment patches), `spectrum-tests`.
- **`dev/experiments/testprojects/`**: demo and fixture projects for doc scripts.
- **`dev/scripts/`**: 165 entries (`.cjs`). Groups:
  - WASM builds and size checks, export lists, benchmarks;
  - tests (`run-tests`, `test-timings`);
  - type check, changes and release (`release.cjs`, `release-assets.cjs`);
  - i18n (check, todo, merge, lib), docs (build-doc-*, check-docs-*, `serve-docs`, `docs-i18n`, `doc-shots/`, `import-z88-wiki`, `sync-unraveling-book`);
  - next-sd and next-fpga / next-roms tooling, cbm ROM and test fetch;
  - fixtures for boriel, ca65 and z88dk;
  - ROM annotations, kbasic tools, IDE-check scripts;
  - `cdp/` (`capture.mjs`, `drive.mjs`, `imgdiff.py` for inspecting the running app over the Chrome DevTools Protocol);
  - oracles (skoolkit, c64 cart/tape, sam-parity, sid).

---

### 8. Other infrastructure that is not UI or emulator

**Localization**
- In `src/common/i18n/`: `i18n.ts` (`Translator`, `t()`, never throws), `useT.ts`, `catalogs*.ts`, `labels.ts` (keys at definition), `pseudo.ts` (dev pseudo-locale `qps`), and the generated `keys.generated.ts`, `source.generated.ts`, `translations.generated.ts`.
- Format: ICU MessageFormat via `intl-messageformat`, with ARB-style `@key` context next to the English.
- Catalogs: `locales/<lang>/*.json`, 24 namespaces, about **8,681 English keys**. The translator kit is `README.md`, `TRANSLATING.md` and `glossary.json`.
- **Languages** (`languages.ts`): English, Spanish, pt-BR, pt-PT, German, Hungarian, all fully translated by AI and awaiting native-speaker review. The `qps` pseudo-locale is dev-only.
- Main resolves the language (`src/main/ui-language.ts`, `ideViewOptions.language`, "system" by default) and publishes `uiLanguage` to all renderers. Switching is live.
- Tooling: `i18n:check` (part of `build:check`), `i18n:keys`, `i18n:todo`, `i18n:merge`. Guides: `dev/ai/i18n-guide.md`, `dev/ai/localization.md`.

**Telemetry and statistics**
- **The app has no telemetry.** GoatCounter is website-only (`dev/plans/GOATCOUNTER_STATS_PLAN.md`): implemented 2026-12-05, waiting on the first production deploy's check.
- It counts landing and book page hits and click events (GitHub, book PDF, examples, Amazon), only in production builds with `NEXT_PUBLIC_GOATCOUNTER_CODE` set.
- The unlisted dashboard is `/klive-live-stats/`, using a read-only token.

**Update checking**
- None in the app.
- The only GitHub API calls are for tool releases: sjasmplus (`src/main/sjasmp-integration/sjasmplus-integration-service.ts`) and z88dk (`src/main/z88dk-integration/z88dk-integration-service.ts`).

**About dialog**
- Data: `src/common/messaging/about-dialog.ts` (version, Electron version, OS version), wired from `src/main/menus/help-menu.ts`; UI in `src/renderer/appIde/dialogs/AboutDialog.tsx`.
- The version comes from `package.json` (`src/main/app-version.ts`).

**Licences**
- `LICENSE` (MIT).
- `THIRD_PARTY_NOTICES.md` covers:
  - code: Clock Signal (MIT, ZX80/81 ULA), lkesteloot/trs80 (MIT), SAASound (BSD-3), the P64 reference by BeRo (zlib);
  - ROM permissions: ZX80/81, Interface 1, HT-1080Z, Videoton TVC, Enterprise, SAM Coupé, Commodore, +2A/+3;
  - Z88 OZ 4.7 annotations (GPLv2, used with permission).
- ROM readme files are in `src/public/roms/*-readme.txt`.
- Provenance rules ("no GPL code read for design") apply per machine; see `AGENTS.md`.

**Settings**
- `src/common/settings/`: `setting-definitions.ts`, `settings-pages.ts`, joystick and mouse bindings, fonts, zoom steps, reverse-debugging shortcuts, `ui-action-ids.ts`.
- User settings live in `~/Klive/`; project settings in `klive.project`.

**Other subsystems**
- Debug recording files (`.klr`): `src/common/debugRecording/`.
- Execution history: `src/common/history/`.
- Profile and coverage export (LCOV/kcov): `src/common/profile/`.
- Unit test discovery and JUnit output: `src/common/unit-tests/`.
- Theming tokens: `src/renderer/theming/`, `src/common/theming/accents.ts`.

**Public resources** (`src/public/`)
- `roms/`, `keymappings/`, `project-templates/`, `images/`, `languages/`, `sam/` (the SAM boot loader source).
- Leftover scaffold assets: `electron-vite-react*.gif`, `react.svg`, `vite.svg`, `node.png`, `myTzx3.tzx`.

**Local and ignored folders**
- `.local/` holds tool output.
- `.hallmark/` is git-ignored with unknown purpose (it contains `deps`, `hallmark`, `run`, `shots`).
- `artifacts/` (packaging output), `out/` (build output).
- `.claude/` (`CLAUDE.md`, `launch.json`), `.vscode/` (launch and tasks).

---

### 9. Plan status (`dev/plans/`)

- **Done or implemented:**
  - AUDIO_MIXER, EMU_FULL_SCREEN_MODE, FLOATING_DOCUMENT_WINDOWS, PLAIN_FOLDER_TO_PROJECT, ROOT_DECLUTTER;
  - NEXT_SD_CARDS (closed), SCREEN_FILE_VIEWERS, MEMORY_DISASSEMBLY_VIEWS, SHARED_Z80_BACKEND, SPRITE_EDITOR_4BIT;
  - TBBLUE_FW_VIEWER, TBBLUE_TBU_VIEWER, Z88_OZ47_ROM_ANNOTATIONS, ENTERPRISE, SAM_COUPE, SAM_SIMCOUPE_PARITY;
  - NEXT_PALETTE_DEBUGGING; NEXT_INTERRUPTS_DEBUGGING (implemented, in review); GOATCOUNTER_STATS (implemented, awaiting the production check);
  - commodore/DRIVE_1541 (closed), commodore/ROM_ANNOTATIONS (done), SID_STAGE_B (complete).
- **Partly done:**
  - NEXT_DMA_DEBUGGING (phases 1–5 shipped, phase 6 pending);
  - PI_I2S_AUDIO (phases 1–3, no guide page; phase 4 later);
  - ZXNEXT_3_03 (phase 7 waits for VHDL); ZXNEXT_KS3_FOLLOWUP (open);
  - ZX_SPECTRUM_NEXT_JOYSTICK_MOUSE (emulation done, host plumbing not started);
  - CLOSING_THE_GAPS roadmap (G1–G5, G7–G9 done; G6.4 deferred; G6.5 and part of G10 open).
- **Draft, proposed or not started:**
  - SEND_TO_NEXT_WIFI, NEXT_WIFI_EMULATION;
  - NEXT_HARDWARE_DEBUGGING (deferred), NEX_DEBUGGING_FOLLOWUP, PASMO_INTEGRATION;
  - ZX_NEXT_FIDELITY_PROOF, ZX_SPECTRUM_NEXT_HARDWARE_TEST_CATALOGUE;
  - commodore/COMMODORE_PLAN (decisions pending), C128, VIC20, TED_C16_PLUS4 (planning docs).
- **Feature switched off:** Klive BASIC (since 2026-11-04; Boriel BASIC is used instead; `KLIVE-BASIC-OFF:` markers; `dev/ai/klive-basic-switch.md`).
- **Closed plans that exist only in git history but are cited in the code:** UNIT_TESTS_CLI_PLAN, COMMAND_LINE_AUTOMATION_PLAN, Z80_UNIT_TESTS_PLAN, DISK_IMAGES_AND_FILE_SYSTEMS_PLAN, LOCALIZATION_PLAN, RELEASE_AUTOMATION_PLAN, MICRODRIVE_PLAN, REVERSE_DEBUGGING_PLAN, TRACE_EXPORT_PLAN, LOGPOINTS_PLAN, MENU_REDESIGN_PLAN.

---

### 10. What the rewrite inherits (summary)

- **Today: three or more Electron processes**, each holding a full copy of `AppState` synchronised by forwarded actions, and calling each other through about 320 RPC methods over proxied IPC with correlation IDs. The emulator runs in WASM on one renderer's UI thread, paced by `setTimeout`. Main-process workers handle compile and unit tests; child processes run the external toolchains and ffmpeg.
- **Already UI-free and portable as contracts:** the CLI (5 verbs plus 21 `ide` sub-verbs, fixed exit codes), the automation JSON-RPC v1 protocol (connection file, token, levels, socket/pipe), headless machines, diskfs, FAT, the `.cim` format, the SD card download manifest, the i18n catalogs (ICU), changesets, the release pipeline and the docs site.
- **Tied to the current toolchain:** the clang→wasm32 core build per machine, and electron-builder targets (macOS pkg x64/arm64, Windows NSIS plus portable zip x64, Linux AppImage x64/arm64) with no signing.

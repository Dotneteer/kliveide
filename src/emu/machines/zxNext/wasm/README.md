# ZX Spectrum Next WASM Backend

This is the ZX Spectrum Next emulator. There is no other one: the TypeScript Next machine and its
~25 devices were removed once this core reached parity with them
(`dev/plans/ZX_SPECTRUM_NEXT_TYPESCRIPT_REMOVAL_PLAN.md`; the last commit that still had both is tagged
`pre-zxnext-ts-removal-2026-09-19`). The production artifact is `zx-spectrum-next.wasm`, built from
this folder and loaded by `ZxNextWasmV2Loader.ts`.

## Layout

- `zxnext/`: the freestanding C implementation.
- `dist/`: generated production WASM artifact.
- `ZxNextWasmV2Loader.ts`, `frameTraceLayout.ts`: the loader and the frame-trace ring layout.

## How The Machine Is Put Together

```
Z80Cpu -> Z80MachineBase -> ZxNextWasmHost -> ZxNextWasmV2Machine
```

- `ZxNextWasmHost` is the host-side plumbing that does not depend on how the hardware is emulated:
  frame units for the pacing, the key-stroke queue, code injection, partition names, sysvars.
- Machine facts that are not emulation live in neutral modules next to it - `nextMachineInfo.ts`
  (partition naming, disassembly sections, the NextZXOS code-injection flow, step-over lengths),
  `nextMemoryLayout.ts`, `nextRegDescriptors.ts`, `nextProfiles.ts`, `nextRtc.ts`,
  `nextKeyCodes.ts`, `nextColorTables.ts`, `z80nInstructionLengths.ts`.
- The IDE reads machine state only through `IZxNextIdeMachine`, which `MainToEmuProcessor` talks to;
  host input (joysticks, the Kempston mouse) goes in through `IZxNextHostInputMachine`.

This shape is not incidental. `ZxNextWasmV2Machine` used to *extend* the TypeScript `ZxNextMachine`,
so every WASM machine constructed and reset all of its devices, and several paths - the keyboard,
code injection, frame pacing, four IDE panels - quietly kept running TypeScript emulation while the
core ran beside them. `test/wasm/zxNext/wasm-next-separation.test.ts` fails if an emulated device
class becomes reachable from this machine or its loader again, even through a type import, and if
any of the deleted files reappears. Read
`dev/ai/wasm-migration-intent-and-lessons.md` before starting the next machine's migration.

`ZxNextWasmV2Machine.getWasmV2Diagnostics()` reports the runtime's sizes, frame and tact counters,
and the last stop reason.

## Maintenance Policy

ZX Spectrum Next emulator behaviour is implemented in C, against the FPGA sources of each Next
model's core version — the VHDL of the profile's version is the reference, and a claim in a test is
expected to cite it. The VHDL is fetched, never committed: `npm run next-fpga:fetch` puts each pinned
version (`dev/vendor/next-fpga/sources.json`) in `dev/vendor/next-fpga/<version>/`, with Klive's own comments
applied (`dev/vendor/next-fpga/comments/`). A citation names the version (`zxnext.vhd@3.02.04 ~5186`);
an unversioned one means 3.02.01. One C tree builds one artifact per model's hardware
(`zxnext-profile.h`, `dev/scripts/zxnext-artifacts.cjs`); a behaviour a later core changed is guarded
with `#if ZXNEXT_CORE_VERSION >= 30204`, and the 3.02.01 artifact's boot traces and goldens prove
the guard leaked nowhere (`dev/ai/zxnext-models.md`, "Rules").
TypeScript changes are for behaviour that is host-owned rather than machine-owned: IDE and UI
policy, Electron resource lookup, host file and media persistence, test-harness setup. Those may
call into WASM; they are not a reason to move machine-owned behaviour back out of it.

Tests:

- `test/zxnext-hw/` - the hardware harness: the real core driven only through ports, NextRegs,
  memory, registers, the picture and audio. New device behaviour goes here. Read
  `test/harness/zxnext/README.md` first.
- `test/visual/` - pixel cases judged by probes, goldens and AI review (`npm run test:visual`).
- `test/wasm/zxNext/` - what the harness cannot reach: the loader and memory layout, the machine
  lifecycle, checkpoints, the debug loop, boot traces, IDE-facing state.

When a Next device stays separate from the shared Spectrum WASM devices, keep the reason documented
in `wasm-next-shared-source-contract.test.ts`.

Build with `npm run build:zxnext-wasm`. The compiler defaults to `clang`; set `ZXNEXT_WASM_CC` to
select another C compiler. The build script uses the portable `wasm32` target and `wasm-ld`, so it
does not require Emscripten.

## Performance

NextZXOS runs at 28 MHz, so its frames are what the core's speed is judged by: eight times the
instructions of a 3.5 MHz frame (`npm run benchmark:zxnext-wasm` runs a 3.5 MHz NOP loop and does not
show it). Measured on 2026-12-02 at the NextZXOS menu: about 7.8 ms a frame in the core (5.35 ms after
the work below), under 0.1 ms in TypeScript (the wrapper, the audio fetch, the pixel copy), so
the work is in C.

- **The tick hub runs about 300,000 times a frame.** `zxnextCpuTactPlusNTicks` is called for every
  T-state group the Z80 spends; it is inlined, and whatever it does only now and then is out of line
  (the frame wrap, the full video-interrupt capture). Anything added to it costs per T-state.
- **Cache a derived value by its inputs, not by invalidation.** The video-interrupt capture keeps a
  quiet window (tacts in which neither pulse can be active) keyed on every input of the two pulse
  functions, compared on each use; `zxnextTimingEpoch` stands for everything `zxnextTimingSelect` sets.
  A cache cleared by its writers breaks the day someone adds a writer; one checked against its inputs
  cannot go stale. Such a change must leave the machine byte-identical: compare per-frame fingerprints
  (picture hash, tacts, NextReg `$20`, audio) before and after, besides the tests.
- **Profiling.** Build an artifact with names (`buildZxNextWasm` with `-Wl,--strip-all` removed from
  the arguments, to a scratch path), boot NextZXOS in the harness (`bootNextZxos`) and sample it with
  `node:inspector`'s profiler. A booted state can be copied into another build only if the layout
  fingerprints are equal; code-only experiments usually change it, so boot each experiment instead.
  Per-function shares overstate what can be saved: on 2026-12-02 the video capture showed 16%, and
  caching it saved 11%.
- **The CTC is synced before every instruction**, so `zxnextCtcAdvanceToSysClock` has an inline idle
  case: with no channel running as a timer nothing in the ring can reach a zero count (counters and
  trigger-waiting timers move only on an upstream ZC/TO), and the full advance would only move the
  sync clock. It saved about 5% at the menu.
- **The opcode-fetch hooks skip what cannot fire.** DivMMC entry points are checked only for a fetch
  in their ranges ($0000-$0066, $04C6-$056A, $1FF8-$1FFF, $3Dxx: `zxnextCpuDivMmcEntryCandidate`); the
  NMI state machine returns at once when idle with nothing latched or pending. Test such a fast path
  where the machine really runs: the NextZXOS menu idles in ROM at $113C, so a first guard at $3E00
  ("all entry points are below it") saved 1.6% and the exact ranges 7%.
- **The tape's input sync keeps running before every instruction.** Skipping calls while the input
  is settled is not exact: the next 1.75 MHz step it schedules depends on when it was last called, and
  the tape clock (`zxnextClock28Now`) folds every backward step of the frame counter into its base.
- **The PSG's mix and sums skip what does not change.** The stereo mix is worked out again only when
  one of its inputs changed (the nine outputs, TurboSound, selection, pans, mono, AY stereo:
  `ZxNextPsgMixKey`; the gains have their own flag, `zxnextAudioGainsChanged`, because their setter
  does not ask for a new mix). A silent term is not added to the running sums: they start at +0.0 and
  add only non-negative products, so none is ever -0.0 and adding +0.0 is a no-op. Floating-point work
  can be skipped only on such an argument, never reordered or merged. The chips' counters (tone,
  noise, envelope) still step every 128 ticks: they are state. It saved about 2.4%.
- **The per-instruction paths reuse what is already proven.** The interrupt sample before every
  instruction (`zxnextCpuShouldRaiseInt`) asks the capture's quiet window first
  (`zxnextCpuVideoQuietAt`); the PSG catch-up after every instruction adds only the elapsed time while
  `zxnextPsgSilent` says every term is zero (set by the reset and the mix refresh, the only writers of
  the terms). Forcing `zxnextCpuTactPlusN` inline was tried and dropped: no measurable gain, and the
  artifact grew from 445 KB to 1.6 MB, over the size budget. Together about 5.5%.
- **The copper skips its waits.** A waiting copper rereads and compares the same WAIT word four times
  per HC, about 567,000 ticks a frame, and none of them changes anything. With nothing in flight
  (mode seen, no MOVE output, no write pending) and a WAIT at the list address,
  `zxnextCopperIdleEnd` gives the first position where something can change: the WAIT's `hc_ula` on
  its line, or the next `hc_ula` wrap, the only place `cvc`, the `$64` reload and the loop restart
  move (`zxnextCopperLineAt`). `zxnextCopperAdvanceTo` moves the beam counters over the rest. The
  skip is cleared rather than keyed on its inputs because every writer of copper state is in
  `zxnext-copper.c` (each tick, each copper NextReg write, reset, frame end, resync) plus
  `zxnextTimingSelect`, and each clears it. A new writer must too. A per-line copper list saved
  1.8-2.0 ms a frame.
- **The renderers fetch once per source pixel.** The standard ULA screen fetches the pixel byte, the
  attribute and their two colours once per cell; Layer 2 at 256x192 and 320x256 works out each source
  pixel once for its two buffer pixels; the tilemap reads a map entry once per run of its pixels and
  steps `(x + scroll) mod width` instead of dividing. Nothing a renderer reads changes while it runs.
- **The live mixer has one loop per `$15` order** (`zxnextComposeRange`, `zxnextComposePixelPrio` with
  the order as a constant), so the per-pixel switch folds away: about 0.1 ms a render with a second
  layer on. Inside it, a pixel whose inputs equal the previous pixel's takes its colour: pixels come
  in pairs and backgrounds in runs. A disabled layer's value is masked out of that comparison, because
  `zxnextComposePixel` never reads it (its buffer is stale, not cleared). The debug view's loops keep
  the general form.
- **A span composes only its own pixels.** The layers are rendered for whole rows, but the mixer runs
  only over `[zxnextComposeFirst, zxnextComposeEnd)`, straight into the picture (or the beam preview):
  only the mixer writes `zxnextRenderTarget`, so there is no scratch picture and no copy. With the
  run reuse this took 0.2 ms off a render with a second layer on, and 0.6-0.85 ms off a frame with a
  per-line copper.
- **A raster span is a few rows.** Anything that loops over all of a layer's rows or sprites costs
  that much again at every span, and a copper list that changes a register every line makes 311 spans
  a frame. The sprite pass of a span walks only the rows in the render window.
- **What a layer costs** (2026-12-02, NextZXOS idle at 28 MHz, random content, whole-frame render /
  frame with a copper MOVE every line): ULA 0.19 / 5.81 ms, Layer 2 320x256 0.47 / 6.25 ms, tilemap
  40x32 0.73 / 6.76 ms, 80x32 1.15 / 7.54 ms, 64 sprites 0.39 / 6.32 ms, before the work above
  0.29 / 8.11, 0.95 / 9.30, 1.25 / 9.93, 1.68 / 10.95, 0.81 / 9.49 ms. Random content is the worst case
  for the run reuse; real pictures repeat more. What is left is mostly the layer renderers themselves
  (the 80-column tilemap most) and rendering whole rows of every layer for a span that ends mid-row.
- **Where the rest goes** (same date, after steps 1-3): the tick hub (`zxnextCpuTactPlusN`, now inlined
  into the instruction code) and instruction execution about half; the tape sync about 9%; the PSG's
  128-tick steps of three chips about 13%.

## Known Differences From The Hardware

The "Under the hood" chapters describe the machine, not Klive (`dev/ai/hardware-articles-guide.md`), so a
difference that is not fixed is recorded here. Each is a candidate for a fix.

Memory and I/O (`docs/content/en/under-the-hood/emulator-internals/next-memory-io.mdx`):

- **Banks 5 and 7 are one memory.** The hardware keeps bank 5 and page `$0E` in dual-port block RAM and
  also has SRAM for them: CPU writes through the MMU reach only the block RAM, while Layer 2 is displayed
  from the SRAM and the Layer 2 mapping writes the SRAM (zxnext.vhd ~2994, ~3016, ~3058; layer2.vhd
  ~172). Klive keeps one copy, so Layer 2 in bank 5 shows the CPU's writes and the mapping's writes show
  on the ULA. Bank 7 is also modelled as 16K of display memory where the hardware has 8K of block RAM.
  Core 3.03's DMA in physical mode keeps a store of its own for the SRAM behind bank 5 and page `$0E`
  (`zxnext-dma.c`, `dmaSramBank57`), so a physical write there does not reach the ULA, as on the hardware;
  but Layer 2 still shows the one copy, not that store.
- **I/O cycles are not contended.** `zxnextCpuDelayPortReadHead/Tail` are plain T-states; the hardware
  contends even ports, `$7FFD` (128K/+3 timing) and the ULA+ ports in 48K/128K timing (zxnext.vhd ~4476,
  zxula.vhd ~595).
- **A page of `$E0` or more in slots 2-7** reads ROM bytes; on the hardware the read returns whatever the
  SRAM port last delivered (zxnext.vhd ~1821, ~3016). Writes are dropped in both.
- **Two devices answering one `IN`**: Klive's read decode is a priority chain; the hardware ORs every
  matching device's byte (zxnext.vhd ~2765-2796). Only deliberately overlapping decodes (Kempston 1 and
  the Multiface 1 at `$1F`) can tell.

Sound (the sound series, `docs/content/en/under-the-hood/emulator-internals/next-audio/`; how Klive builds
its one stream is told in its own chapter, `klive-audio.mdx`, "One stream, three outputs"):

- **Samples, not a continuous sum.** The hardware's mixer adds its inputs all the time; Klive adds them only
  when it needs a sample (about every 583 master clocks at 48 kHz). The beeper and the AY chips are averaged
  over the time a sample covers for the jack and the speaker, and taken at the sample's moment for HDMI.
- **The sum keeps the proportions, not the zero.** The DACs and the Pi are added about their rest levels
  (`$80`, 512), EAR and MIC pass a DC filter (a constant falls to about a third in a little over 0.1 s), and
  the AY chips are added as they are, so they keep a steady offset that the real output capacitor would
  remove. Silence is 0 instead of 1,536; the jack's sum is scaled by 12.8 into 16 bits, the speaker's by 6.4
  (the later boards' speaker; the earliest boards bias its word for their transistor), HDMI's by 7.34 and it
  never wraps. The hardware's HDMI words carry a constant 6,144; Klive's are centred on zero. The filter's
  time constant is tuned (the real board's RC values are not part of the design).
- **One output at a time**: jack, speaker or HDMI, chosen by Klive's own setting, which survives a reset.
- **The Raspberry Pi is not emulated.** A sample source (a WAV file or a tone, the IDE's `pi-audio` command)
  feeds the Next's receiving half of the I2S link. Left out: the Pi's software and its serial commands, the
  Next's mix sent back to the Pi, and the half-finished word a real receiver may latch the moment the link
  is switched on.

Screen (the screen series, `docs/content/en/under-the-hood/emulator-internals/next-display/`):

- **Nothing after the pipeline**: the scan doubler, scanlines and the HDMI buffer are not emulated; Klive
  shows the pipeline's own output. At 60 Hz the frame ends after line 263, so the shown window's last 40
  rows stay black.
- **Lazy rendering, one line of difference.** Klive renders what the beam has drawn just before a write
  that can change the picture. Writes to screen memory (bank 5, bank 7, the displayed Layer 2 banks) render
  only up to the start of the beam's row, so that row shows the new bytes from its first dot: at most one
  line of one frame differs from the hardware.
- **Sprites are drawn per frame, not line by line.** Klive resolves the attribute table and works out, per
  line, where the hardware would run out of time, then draws whole sprites; a sprite moved mid-frame can
  land about a line away from the hardware's position (the hardware draws a line ahead from the table). The
  collision and "too many sprites" flags are worked out once a frame, so a port `$303B` read in the middle
  of a frame sees only what earlier frames raised.

Interrupts (`docs/content/en/under-the-hood/emulator-internals/next-interrupts.mdx`):

- **The vector byte outside a device's acknowledge.** The hardware drives `$C0` bits 7-5 & `00000` whenever
  the chain's IEO is low but no device is acknowledging (an IM 0 acknowledge in hardware IM2 mode, an
  external INT during an internal handler; zxnext.vhd ~1826, im2_device.vhd ~155). Klive returns `$FF`, and
  its IM 0 always calls `$0038`.
- **The expansion bus interrupts are not wired in.** Neither the bus /INT (gated by `$C4` bit 7) nor the
  bus NMI (with `$81` bit 5's debounce bypass) reaches the CPU; the registers are only stored.
- **The DMA delay ends with the device**, not after the RETI/RETN tail that im2_control keeps it for
  (im2_control.vhd ~184-189, 238).
- **CTC and UART pulses start at the instruction** in which their event is synchronised, not at the exact
  28 MHz clock; start and end can be late by up to one instruction.
- **An NMI copies IFF1 to IFF2** in the shared Z80; the T80N leaves IFF2 alone (t80n.vhd ~1747). Only a
  nested NMI or other IFF1 != IFF2 cases can tell.

The DMA (`docs/content/en/under-the-hood/emulator-internals/next-dma.mdx`):

- **The bus changes hands between instructions.** The T80N grants BUSRQ at the end of any M-cycle
  (`T_Res`, t80n.vhd ~1718-1727); Klive's CPU loop runs the DMA before an instruction, so a burst-mode byte
  that asks for the bus back waits for the end of the CPU's instruction (up to 23 T) instead of its
  machine cycle. The enable's own case (the next instruction's M1 runs first) is modelled.
- **DMA cycles are not contended.** The DMA runs on the CPU clock, and the ULA's contention looks at the
  bus the DMA drives (zxnext.vhd ~1784-1790, ~4461; zxula.vhd ~595-600), so at 3.5 MHz the hardware
  stretches a DMA byte that touches contended memory or ports in the display area. Klive's DMA bytes take
  their plain clocks.
- **The SD card's port costs a flat 16 clocks.** The SPI master holds the DMA's wait until its byte has
  shifted (spi_master.vhd ~177), so a run of `$EB` accesses comes about 16 CPU clocks apart; Klive adds 16
  clocks to every `$EB` access on top of the read and write cycles.
- **The NMI state machine passes through S_NMI_END at once**; the hardware waits for an I/O write to end.

The CTC (`docs/content/en/under-the-hood/emulator-internals/next-ctc.mdx`):

- **No `$00` at terminal count in 3.02.01.** The hardware holds the count at `$00` for one 28 MHz clock
  before the zero edge reloads it (ctc_chan.vhd@3.02.01 ~142-166); Klive's fast path reloads at once, so a
  read at that clock gives the time constant, as on 3.02.04. Periods and ZC/TO timing are the same.
- **A counter-mode channel is read 2 T early.** A port read samples a running timer 2 T into the I/O cycle
  (`zxnextCtcPeekAhead`), when the CPU latches the data; a counter is read as it is at the start, so an
  upstream zero count in those 2 T is missed by that read.
- **Joystick pin 7 is not an output.** The joystick I/O mode (NextReg `$0B`), and with it channel 3's clock
  on pin 7, is not modelled.

Storage (`docs/content/en/under-the-hood/emulator-internals/next-storage.mdx`):

- **SPI is byte-level, without its clock.** The hardware shifts a byte in 16 CPU clocks and starts a new
  one only from idle or the byte's last clock (spi_master.vhd ~80-95), so a CPU access to `$EB` sooner than
  that is lost; Klive takes every access at once. A read of `$EB` on the hardware returns the byte of the
  previous exchange and starts one with `$FF`; Klive's card hands out its next response byte, which the
  `$FF` bytes before every response make look the same to a program.
- **Only the SD cards answer.** The Raspberry Pi's two SPI selects (`$E7` = `$FB`, `$F7`) and the flash
  (`$7F`) select nothing that answers: reads give `$FF`.

The UARTs (`docs/content/en/under-the-hood/emulator-internals/next-uart.mdx`):

- **The lines carry frames, not levels.** Klive's peer sends and takes whole frames on the 28 MHz clock; the
  receiver's noise filter (pulses under 4 clocks, uart.vhd `NOISE_REJECTION_BITS`), its re-centring on every
  edge (uart_rx.vhd ~150-160) and a baud-rate mismatch between the two ends are not modelled.
- **No ESP and no Pi.** Nothing answers on UART 0 or UART 1 but the harness's peer; the redirect of either
  UART to the joystick ports (NextReg `$0B` modes 10 and 11) is not modelled.

The real-time clock (`docs/content/en/under-the-hood/emulator-internals/next-rtc.mdx`):

- **A Next reset puts the DS1307's bus logic back to idle** (`zxnextI2cReset`). The real chip is not reset
  with the FPGA: one caught sending a 0 keeps holding SDA low until it gets clock pulses, which is why the
  chapter advises clocking SCL and sending a STOP first. In Klive the bus is always free after a reset.
- **No bus timing.** Klive's DS1307 acts on every edge however close together; the chip's 100 kHz limits
  (4.0 µs SCL high, 4.7 µs low and the START/STOP set-up and hold times) are not checked, so code that is
  too fast at 28 MHz works in Klive.
- **The Pi's I2C pins are not modelled.** NextReg `$A0` bit 3 joins GPIO 2 and 3 to the bus on the
  hardware (zxnext.vhd ~2265-2274: the Next pulls them, the ports read the AND of both sides); in Klive the
  ports read only the board's bus.
- **The time base is emulated time; the host makes it the real time between frames.** The core counts
  the DS1307's seconds from the 28 MHz clock (28M clocks a second), so on its own the clock stops while
  the debugger pauses and runs fast or slow with the emulator; a real chip runs on its own crystal. With
  the Settings option "The clock follows: The host's clock" (the default), `NextRtcHost`
  (`zxNext/nextRtcHost.ts`) compares registers 0-6 with the host's time plus an offset before each
  frame, at most once a second, and rewrites them through `zxnextRtcSetTime` when a second or more
  apart. The core decides nothing here and reads no host clock: the write is a journaled input, so a
  reverse-debugging replay applies it where it happened (`dev/ai/zxnext-rtc.md` D3, D4).
  With "Emulated time" it is the core's count alone.

The host's view of the DS1307 (`dev/ai/zxnext-rtc.md`, "How it is built"): `zxnextRtcPeekRegister(i)` reads
register `i` as a read starting now would (the time on a copy of the counter chain, so it is a pure
export); `zxnextRtcGetWriteCount()` / `zxnextRtcGetTimeWriteCount()` count the bus's register writes, all
and to registers 0-6 (host writes are not counted), which the host compares between frames to take a
time the program set and to save a kept clock; `zxnextRtcSetRegister(i, v)` sets one register from the
host (a kept clock's control byte and RAM). The kept clocks live in `~/Klive/zxnext-rtc.json`, written
by the main process (`src/main/zxnext-rtc-store.ts`).

Keyboard, joysticks and mouse (`docs/content/en/under-the-hood/emulator-internals/next-input.mdx`):

- **No membrane scan.** The hardware scans one row every 512 master clocks and copies the matrix after
  each 9-step scan (membrane.vhd; CLK_28_MEMBRANE_EN, zxnext_top_issue4 ~1045); port `$FE` reads that copy.
  Klive's reads see a key the moment the host presses it.
- **No shift lead and hold.** The hardware enters an extra key's CAPS/SYMBOL SHIFT one scan before its other
  key and keeps it two scans after (membrane.vhd matrix_state_ex_0/_1); Klive enters and removes both
  together.
- **No PS/2 path.** The host's keys are matrix and extra keys directly. The PS/2 keymap (NextReg `$28` bit 7
  = 0, `$29`, `$2B`), its shift counting, typematic filter, Pause reset and F-key entries are not modelled;
  keymap writes only step the address.
- **No joystick reader.** Klive sets the 12 button bits of each connector directly; the select-line script
  on pin 7, the shared pins and the 2.34 ms cycle (md6_joystick_connector_x2.vhd) are not modelled.
- **The case's buttons.** The NMI button's function keys (emu_fnkeys.vhd: NMI + 1-0 = F1-F10, the rows
  forced while it is held) are not modelled.

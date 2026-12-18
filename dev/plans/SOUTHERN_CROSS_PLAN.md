# Southern Cross Computer on the WASM Core — Implementation Plan

**Status:** Accepted on 2026-12-18 (branch `plan/southern-cross`): D1–D12 as recommended, plus D13, the
author's amendment that the machine shows a **front panel**, not a bitmap screen. The front panel is the
six digits with the keypad under them, built as a shared approach for future machines with no screen (§4).
**Implemented** through milestone (e) on 2026-12-18 (§13); the add-ons of (f) get their own plans. The
durable record is `dev/ai/southern-cross.md`.
**Input:** the research pack `dev/research/southern-cross/README.md`. Every hardware fact below is cited
there, with its source in Craig Jones's repository at commit `68b5612`. This plan cites the pack by section
(**RP §n**) and adds a source only where it uses one the pack does not.

**Why this machine.** Klive's Z80 machines so far are home computers. The Southern Cross is a Z80 trainer
with nothing between the learner and the CPU: a hex keypad, six multiplexed seven-segment digits, a
speaker bit and an 8K monitor. It backs the examples of *Unraveling the Z80 CPU Programming*: I/O ports,
keypad scanning, multiplexed displays and interrupt timing. So the emulation has three goals: the learner
can step through code, see every port access, and trust the timing.

**Shape of the result:** one new C translation unit that `#include`s the shared Z80 core
`src/emu/z80/wasm/z80.c`, like every other Klive Z80 machine. No second CPU and no TypeScript machine.
**The HT-1080Z is the template** (`src/emu/machines/ht1080z/`, `dev/plans/HT1080Z_PLAN.md`), because it is:
- the simplest Z80 core, and entirely Klive's own code;
- a flat memory array with ROM at 0000h and FFh from unmapped reads;
- ports decoded with a `switch` on the low address byte;
- a beeper made of one port bit, mixed in C;
- a code-injection flow and a full harness with a "skeleton" test that pins the memory map, the ports and NMI.

The Southern Cross is simpler still (no video chip, no tape, no interrupt source). Two things are new:
- **Its display is not a raster.** What it shows depends on *when* the program writes two latches (§3.2).
- **It has no screen at all**, so the emulator shows a front panel (digits, LEDs, keypad) where other
  machines show their screen. That front panel is built once, for every future machine of this kind (§4).

---

## 0. Ground rules

### 0.1 Licence and provenance (decision D1)
- The repository is **MIT, © 2021 Craig RS Jones** (RP §15). That covers the schematics, the monitor source
  and the binaries. Klive may ship the ROM, read the source and port from it, provided the copyright notice
  and the licence text go with whatever is shipped.
- **The emulator is Klive's own code**, written from the research pack's facts (schematics, manual, monitor
  source). No emulator code exists to port from, and none is needed.
- **The ROM image** `SCM18-SC.bin` is shipped unchanged (SHA-1 `4a625d55…804e`, RP §11).
- **ROM annotations:** the shipped-ROM rule D4 (`dev/ai/rom-annotations/README.md`) forbids annotating from a
  published commented listing. Here the "listing" is the author's own MIT source, which is the situation of
  the Z88's OZ exemption. Whether to annotate from it is **decision D10**.

### 0.2 Reuse rules for the CPU
Follow `src/emu/z80/wasm/README.md` ("Adding a core") and `dev/ai/wasm-v2-machine-migration-guide.md`:
- define the `Z80_*` hooks before `#include "z80.c"`;
- include `z80-cpu-exports.c`, the device files and `z80-debug-loop.c` with the literal include lines that
  `dev/scripts/check-wasm-cpu-contract.cjs` checks;
- static allocation only, and no per-instruction call into JavaScript;
- keep instruction overshoot across frames;
- the core decides *whether* to stop, TypeScript decides *what a stop means*.

### 0.3 Documents to read before working on this
`dev/research/southern-cross/README.md`; `src/emu/machines/ht1080z/wasm/README.md`;
`dev/ai/wasm-core-debug.md`; `dev/ai/wasm-migration-intent-and-lessons.md` (the `setTactsInFrame` trap);
`dev/ai/zx8081.md` "The virtual keyboard" (an SVG keyboard's design rules); `dev/ai/ui-theming-intent-and-lessons.md`
(before the keypad and display styling); `dev/ai/i18n-guide.md`.

---

## 1. Goals and non-goals

### Goals (version 1)
1. **The board:** a Southern Cross 3.3 with the 74C923 encoder, at 4.000 MHz, running monitor 1.8
   (`SCM18-SC`). It boots to "2000" on the address digits with two beeps.
2. **Every port behaves as decoded:**
   - mirrors across 80h–BFh at any upper byte;
   - reads of 84h/85h latch the floating bus;
   - writes to 86h do nothing;
   - 80h–83h and 87h are strobes with nothing attached.
3. **A seven-segment display that integrates light over time.** It looks steady under the monitor's scan and
   shows the flicker and ghosting that the learner's own badly timed code would cause on the real board (§3.2).
4. **A front panel in place of the screen** (§4): the six digits, the HALT LED and the 20-key keypad with
   RESET under them, in one view that scales with the emulator area. It is driven by mouse and PC keyboard,
   behind a 74C923 model with DA polled on 86h bit 5. The framework is shared, so the next machine with no
   screen only describes its panel.
5. **The speaker** as a port bit, at exact T-state timing.
6. **Debugging:**
   - step, breakpoints and history through the shared debug loop;
   - port breakpoints that understand the mirrors;
   - a **Southern Cross I/O panel** with named ports and bits;
   - an **I/O log**: T-state, PC, port, value, direction.
7. **Running code:**
   - Run/Debug of assembled code into user RAM, started through the monitor's own GO;
   - `.model` support in the Klive assembler;
   - Intel HEX import, so the repository's `Code/*.HEX` demos load.

### Non-goals for version 1 (milestone f or later)
- The software-scanned keyboard build (`SCM18-SC-SS`) and its mod.
- The SLOW RC clock as a true analog range (RP Q1). Version 1 offers a fixed slow setting (D5).
- The bit-banged serial line to a host terminal (`SCBUG`, Fn 1 Intel HEX over serial).
- The 6850 board, the 8x8 matrix, the relay board, the single stepper, the Dallas SmartWatch, the 56K RAM mod
  and the R2/3.0/3.4 variants.

---

## 2. The machine (summary; facts and citations in the research pack)

```
   4.000 MHz XTAL ─┐                         (RP §3)
   RC "SPEED" ─SW1─┴─► CLK ─► Z80 (IM 1 in the monitor; no INT/NMI source on board, RP §8)
                                │
     A13-A15 ─► 74HC138 ─► ROM 0000-1FFF (8K)   RAM 2000-3FFF (8K)   4000-FFFF: nothing   (RP §4)
     A0-A2, A6=0, A7=1 (and /M1=1 on 3.3) ─► 74HC138 ─► IO0..IO7 = 80h..87h, mirrored in 80h-BFh (RP §5)
        84h ─► 74HC273 ─► segments a..g,dp of all six digits
        85h ─► 74HC273 ─► bits 0-5 digit cathodes (bit 5 = leftmost), bit 6 TX, bit 7 speaker
        86h ◄─ 74HC244 ◄─ 74C923 code (bits 0-4), DA (bit 5), pull-up (bit 6), RX (bit 7)
```

| Memory | Device | Source |
|---|---|---|
| 0000–1FFF | 8K ROM (monitor) | RP §4: R33 p1 IC2/IC6 |
| 2000–3FFF | 8K RAM; monitor variables at 3F00–3F62, initial SP 3C00, user RAM 2000–3800 | RP §4: R33 p1; MON 46–54 |
| 4000–FFFF | unmapped, no mirrors; read value undefined (assumed FFh, Q2) | RP §4 |

| Port (and mirrors) | R/W | Function | Source |
|---|---|---|---|
| 80h–83h (+8n, any A8–A15) | — | Strobes to CN1; nothing on the board | RP §5 |
| 84h | W (R also latches) | Segment latch: bit 0..7 = a, b, c, d, e, f, g, dp. Not cleared by reset. | RP §5: R33 p2 IC1 |
| 85h | W (R also latches) | Digit latch: bit 0 = rightmost … bit 5 = leftmost; bit 6 TX; bit 7 speaker. Cleared by reset. | RP §5: R33 p2 IC4 |
| 86h | R | Bits 0–4 key code, bit 5 DA, bit 6 pull-up (1), bit 7 RX | RP §5: R33 p2 IC8 |
| 87h | — | Single-stepper strobe (add-on) | RP §5 |

| Key | 0–F | Fn | AD | + | − | RESET |
|---|---|---|---|---|---|---|
| Code on 86h | 00–0F | 10 | 11 | 12 | 13 | /RESET line |

---

## 3. The design problems

### 3.1 Time base and frame (decision D4)
The board has no video timing, so Klive's frame is our choice, not a hardware fact.
- **The frame is 20 ms of machine time: 80,000 T at 4 MHz.** That gives the display model a 50 Hz
  integration window and the audio a steady block size. `reset()` calls `setTactsInFrame` (the known trap).
- **The frame is defined in real time, not in T-states**, so the SLOW setting (D5) keeps 20 ms frames with
  fewer T-states in each. The display model integrates in T-states and divides by the frame length, so it is
  correct at any clock.
- Instruction overshoot carries over as in every core. There is no contention and there are no wait states
  (RP §3), so every instruction takes its documented T-states. **This is the property learners need to be
  able to trust.**

### 3.2 The seven-segment display: a light-integration model (decision D6)
A real LED is lit only while both its segment bit (84h) and its digit bit (85h) are 1. The eye integrates
that over time. The model follows the hardware and the eye in three steps. All three run in C and are
deterministic. They live in a **shared module, `indicators.c`** (§4.1), that works on any set of on/off
lights, so the next machine reuses it. The Southern Cross core only tells it which of its 49 lights
(48 segments and the HALT LED) are lit after each latch change.

1. **Exact lit time.** The core keeps the two latch values and the T-state of their last change. On every
   strobe of 84h or 85h (`OUT`, or `IN`, which also latches, RP §5), it first adds the elapsed T-states to an
   accumulator `lit[d][s]` for every currently lit (digit d, segment s) pair, then updates the latch.
   That is at most 48 additions per port write and nothing per instruction. Port events carry the tact of the
   instruction's I/O cycle, so the accuracy is that of the shared core's port timing (pinned by a test, §8).
2. **Perceived brightness per frame.** At frame end, `duty = lit / frameTacts` for each segment, then
   `B = min(1, (duty / dutyRef)^γ)`, with γ < 1. Perceived brightness is roughly a power law of light
   energy, which is what makes a ghost visible: a ghost with a seventh of the main image's duty shows at
   about 0.37 of its brightness with γ = 0.5, while a linear model would hide it. Starting values:
   - `dutyRef` = the monitor's own per-digit duty, ≈ 3.4 % (RP §7, *count*); the monitor's display then reads
     as full brightness;
   - γ = 0.5;
   - a floor below which a segment is off.

   All three are named constants, calibrated against the reference video and photos (Q6). A statically
   latched digit (UM p15 Table 4) also saturates to 1; the visual range has no room for "brighter than full".
3. **Persistence across frames.** `shown = shown + (B − shown) · k`, with `k = 1 − exp(−20 ms / τ)` and
   τ ≈ 20 ms, a named constant. Code that refreshes each digit faster than ~50 Hz looks steady. Code that
   refreshes at 10 Hz lights a digit in one frame of five, so it visibly pulses. Code that stops scanning
   leaves one digit lit at full brightness, exactly as on the board. Refresh rates close to 50 Hz beat
   against the frame. That is real-ish too: an LED multiplexed that slowly flickers to the eye anyway.

**Output.** At frame end the core exports one byte of brightness (0–255) per light: the **indicator
buffer**. The core draws nothing. The front panel (§4) turns the buffer into the six digits, the decimal
points and the HALT LED (R33's LED2), in the board's ADDRESS/DATA grouping (RP §7). Unlit segments keep a
faint tint, so the digit shape is always visible.

**When the debugger pauses** mid-scan, the latches hold one digit's pattern. The core exports a second
buffer on request, the **latch view**: what the latches light *right now*, at full brightness, as on a real
board stopped there. When paused, the front panel can show the persisted image, the latch view, or both
(the latch view outlined over the persisted image). The I/O panel shows the same thing in bits. Without
this, single-stepping a scan loop would show a frozen, half-faded picture and teach the wrong thing.

The model's state (latches, accumulators, `shown`) is part of the machine state, so state files and reverse
debugging replay it exactly. Nothing in it is debug-only, so nothing needs to be in the volatile list.

### 3.3 The 74C923 (decision D7)
- **Key down:** after a debounce delay (assumed; RP Q4), the encoder latches the 5-bit code and sets DA = 1.
- **Key up:** DA = 0 again after the debounce; the code bits keep the last key.
- **Two keys:** the first held key wins until released (the encoder's rollover).
- **What the CPU sees:** bits 0–4 = latched code, bit 5 = DA, bit 6 = 1 (R33's pull-up), bit 7 = RX idle = 1
  (Q7).
- **No interrupt.** NMI and INT stay inactive (RP §6, §8).
- **Timing:** key events from the UI apply at frame boundaries, like every Klive keyboard. The debounce delay
  is a named constant in T-states, so a test can press a key and know when DA rises.
- **RESET** is not a 74C923 key. It pulses /RESET: the CPU restarts at 0000h, the digit latch clears, while
  the segment latch and RAM keep their contents (RP §5).
- **Klive's hard reset is power-on:** RAM zero-filled for determinism, both latches cleared (D8).

### 3.4 Bus and decoding quirks a learner can hit
These are modelled on purpose, because the book's port chapter can use them, and each is pinned by a test:
- **Mirrors.** `OUT (8Ch),A` = `OUT (84h),A`; `OUT (C),A` with B ≠ 0 still decodes on the low byte.
- **Ports outside 80h–BFh do nothing.** Reads return the open-bus value (FFh, Q2).
- **`IN A,(84h)` and `IN A,(85h)` latch the open-bus value** into the latch (FFh: all segments on, or all
  digits on with the speaker bit set). The read itself returns FFh.
- **`OUT (86h),A` stores nothing.**
- **Writes to 0000–1FFF are ignored** (D9; the AT28C64B's write path is Q3). Reads from 4000–FFFF return FFh.
- **No /M1 qualification issue.** The board has no interrupt source, and 3.3 qualifies the decoder with /M1
  anyway (RP §2).

### 3.5 Running the learner's code (decision D11)
The monitor has no auto-run hook, and GO is `JP (HL)` after a beep and a key release (RP §11). Klive's
code-injection flow does what a learner does:
1. `ReachExecPoint` at the monitor's key-poll loop, after boot.
2. `Inject` the segments into RAM and write the entry address to `ADRESS` (3F3Bh).
3. Press **Fn**, then **0**, through the 74C923 model (`WaitKeyQueue`).

The program then starts with exactly the state the monitor's GO gives it: stack, IM 1, interrupts enabled,
and a `RET` that returns to the monitor. It costs about 0.3 s of machine time, including the GO beep that
the real board makes.

Placement rules (`src/common/southernCross/codePlacement.ts`, shared by Run, Inject and export):
- **allowed:** 2000–37FF;
- **warning:** 3800–3BFF, the monitor's stack area below 3C00;
- **error:** 3C00–3FFF (the buffer and the variables) and 0000–1FFF (the ROM);
- **error:** 4000–FFFF on the stock board.

### 3.6 Seeing every port access (decision D12)
Two parts, both new:
- **An I/O log in the core.** A ring buffer of port events: T-state (64-bit frame-relative plus frame
  number), PC, port, value, read or write, and the decoded device. It is filled only while the IDE's capture
  flag is on, so a fast frame does no work. Its statics go in the volatile list (README rule: "a fast frame
  does no debugging work it can avoid").
  - It is written as a **shared, opt-in C module** (`src/emu/z80/wasm/z80-io-log.c`, enabled by
    `#define Z80_IO_LOG`), so other cores can adopt it later. Cores that do not define it compile
    byte-identically, which `check-wasm-cpu-contract` and the size checks confirm.
- **A machine-provided port map** (name, mask, bit names) that the I/O panel, the log, the Breakpoints panel
  and the disassembly's port comments read. For the Southern Cross the mask is `C7h` (A7, A6, A2–A0), so a
  port breakpoint on 84h also catches its mirrors. `DebugSupport` already supports `ioMask`.

---

## 4. Front-panel machines: a shared approach (decision D13)

The Southern Cross has no screen, so Klive shows its **front panel** where other machines show a screen: the
six digits with their ADDRESS/DATA labels, the HALT LED, and the keypad under them. Klive will add more
machines like this later (other trainers with seven-segment digits, LEDs and switches). So the panel is a
**shared framework**: a machine only *describes* its panel and *exports the brightness* of its lights. It
writes no rendering code and no keyboard component.

### 4.1 The parts

| Part | Where | What it does |
|---|---|---|
| **Panel description** | `src/common/frontPanel/frontPanelTypes.ts` (types), `src/emu/machines/southernCross/scFrontPanel.ts` (the Southern Cross's) | Declarative data with no DOM: elements, positions in panel units, labels (message keys), each light's index in the indicator buffer, each key's machine key code |
| **Light model** | `src/emu/machines/common/wasm/indicators.c` (+ `.h`) | §3.2's integration, brightness curve and persistence for up to 256 lights. A machine calls `indSetLit(bitmap, tact)` after every change and `indEndFrame(frameTacts)` at frame end. Its constants (`dutyRef`, γ, floor, τ) are per machine. It also keeps the latch view. |
| **Geometry** | `src/common/frontPanel/frontPanelGeometry.ts` | The one definition of each element's shapes: segment polygons, LED circles, key rectangles. Both renderers draw from it, so they cannot drift apart. |
| **Interactive view** | `src/renderer/features/emulator/frontPanel/FrontPanelView.tsx` (+ element components) | One SVG for the whole panel, scaled to the emulator area, keeping its aspect. It replaces the canvas when the machine has a front panel. |
| **Pixel image** | `src/common/frontPanel/frontPanelRaster.ts` | A DOM-free rasterizer: draws the panel's *display* elements (digits, LEDs; no keypad, no text) into an RGBA `Uint32Array` from the geometry and the indicator buffer |
| **Registry** | `src/common/machines/info-types.ts` (`frontPanel?: string`), `src/common/frontPanel/frontPanelRegistry.ts` | A machine with a `frontPanel` id gets the view instead of a canvas, and no separate keyboard split |

**Element kinds in the first version**, each a small component plus a geometry function:
- `sevenSegmentDigit`: 8 lights (a–g, dp);
- `digitGroup`: digits with a label under them (ADDRESS, DATA);
- `led`: one light, with a colour and a label (HALT);
- `keypad`: a grid of keys with legends and machine key codes;
- `key`: a single key apart from the grid (RESET);
- `label`: panel text.

**Named as extension points, not built now:** `ledBar`, `ledMatrix` (the 8x8 add-on in milestone f is the
first user), `toggleSwitch` and `slideSwitch` (inputs that stay set), and `characterLcd`. A new kind is a
type, a geometry function, a component and a rasterizer case.

### 4.2 How a frame reaches the panel
1. The core's `indicators.c` fills the indicator buffer at frame end (§3.2). Its state is machine state, so
   state files, reverse debugging and the harness see exactly what the panel shows.
2. On `machineFrameCompleted`, the view reads the buffer (`getIndicatorBuffer()`) and **writes each light's
   opacity straight into its SVG element through refs**. React does not re-render 50 times a second; it
   renders the panel once per machine or layout change.
3. When the machine is paused, the view can switch to the latch view (`getIndicatorBuffer("latch")`), or
   draw both (§3.2). The choice is a toggle in the emulator's toolbar and the machine menu.

### 4.3 Input
- The keypad is part of the panel. Clicking or touching a key calls `machine.setKeyStatus(code, down)`, the
  path the SVG keyboards use. A key pressed from the PC keyboard lights up on the panel too
  (`signKeyStatus`).
- PC keys go through the existing `useEmulatorKeyboard` and the machine's `KeyMapping`, unchanged.
- `machineHasKeyboard()` (today in `c64Profiles.ts`) returns false for a front-panel machine. The keyboard
  split and its "show keyboard" toggle then disappear, because the keys are already on the panel. That
  function moves to `src/common/machines/` as part of this work, since it is no longer about the C64.

### 4.4 Everything that expects a screen keeps working
Screenshots (`MainToEmuProcessor`), `klive run --screenshot` (`src/common/headless/screenImage.ts`), state-file
thumbnails (`machineStateFile.ts`), video recording (`RecordingManager.ts`) and the harness read
`getPixelBuffer()` with `screenWidthInPixels`/`screenHeightInPixels`. A front-panel machine's host provides
these from `frontPanelRaster.ts`: the display part of the panel at a fixed size, rasterized from the
indicator buffer. That code is shared and runs in the renderer, in headless runs and in tests.
- Recording and screenshots show the display, not the keypad. A video of the digits is the useful
  artefact; the keypad does not change.
- Scan lines, sharp scaling, TV noise, the beam-position overlay and mouse capture do not apply. The machine
  does not declare `MF_ALLOW_SCAN_LINES`, and the view skips the raster-only overlays. The
  execution-state overlay ("paused", "debug mode") still sits on top.
- Full screen shows the panel filling the window.

### 4.5 Look and theming
- **LED colours come from new tokens**, never literals (`AGENTS.md`, theming). They live at L1/L2 in
  `src/renderer/theming/tokens/`: `--indicator-led-red-on`, `--indicator-led-red-off`, green and amber for
  later machines, and the panel background, key face and key legend.
  - The SVG reads them as CSS variables.
  - The rasterizer reads the same values through `staticTokens.ts`, so a screenshot matches the view.
  - The panel follows the light and dark themes; the LEDs themselves stay LED-coloured in both.
- Brightness maps to the lit colour's opacity over the unlit tint, so `shown = 0` shows the faint segment
  shape and `shown = 1` the full colour.
- The panel looks like the board: digits in the board's order and grouping, the keypad in the board's five
  columns (RP §6), RESET apart. It is a clean drawing, not a photo. The layout gets a mockup for review
  before it is built: `dev/plans/southern-cross/front-panel-mockup.html`, drawn after the assembled board's
  photo (RP §6-§7).
- `dev/ai/ui-theming-intent-and-lessons.md` records the rules this teaches (the standing instruction).
- A new `dev/ai/front-panel-machines.md` explains how to add a front-panel machine: the description, the
  light indices, `indicators.c`, and adding an element kind.

---

## 5. Architecture and file layout

Machine id **`scross`**, one model **`sc33`** ("Southern Cross 3.3", the 74C923, SCM 1.8) (decision D2).
C export prefix `sc`.

### 5.1 C core: `src/emu/machines/southernCross/wasm/sc/`
| File | Role |
|---|---|
| `sc.c` | The translation unit: `Z80_*` hooks, then `z80.c`, exports, devices, debug loop, history, profile (HT-1080Z order). `scExecuteFrame`, `scExecuteInstruction`, `scReset` (the /RESET line), `scHardReset` (power-on), getters. |
| `sc-memory.c` | 64K address space: ROM 0000–1FFF (upload pointer), RAM 2000–3FFF, FFh elsewhere, writes to ROM ignored |
| `sc-ports.c` | Decoder: `(port & 0xC0) == 0x80` → `port & 7`; latches, 86h assembly, strobes on reads; I/O log hook |
| `sc-display.c` | Latches → the 49-light bitmap (48 segments, HALT) → `indicators.c` (§3.2, §4); exports the indicator and latch-view buffers. Draws nothing. |
| `sc-keypad.c` | §3.3: 74C923 model, debounce constant, rollover |
| `sc-audio.c` | Speaker bit → samples with a DC-blocking high-pass (the HT-1080Z's mixer path) |
| `README.md` | The core's hardware model (the convention of every core) |

Shared, both new and opt-in, so no existing core changes:
- `src/emu/z80/wasm/z80-io-log.c` (+ `.h`), §3.6;
- `src/emu/machines/common/wasm/indicators.c` (+ `.h`), §4.1.

### 5.2 Build
- `dev/scripts/build-sc-wasm.cjs` (+ `.d.cts`), `dev/scripts/check-sc-wasm-size.cjs`, an entry in
  `dev/scripts/check-wasm-cpu-contract.cjs`.
- `package.json`: `build:sc-wasm`, `check:sc-wasm-size`, the `build:all-wasm` chain, and the `extraResources`
  entry for `src/emu/machines/southernCross/wasm/dist` → `wasm/sc`.

### 5.3 TypeScript: `src/emu/machines/southernCross/`
`ScWasmHost.ts` (extends `Z80MachineBase`; metadata, partitions, key queue, code-injection flow),
`ScWasmV2Machine.ts` (register mirrors, ROM upload, `executeMachineFrame` fast/debug paths, audio,
`getIndicatorBuffer()`, the pixel buffer from `frontPanelRaster.ts` (§4.4), state save/load, history/profile
sources), `wasm/ScWasmV2Loader.ts`, `ScMachineFactory.ts`, `scMachineInfo.ts` (4,000,000 Hz, 80,000 T frame,
slow-clock value), `ScRoms.ts` (the one place naming the ROM: name, size, CRC32), `ScKeyCode.ts`,
`ScKeyMappings.ts`, `ScPortMap.ts` (§3.6), `scFrontPanel.ts` (the panel description, §4.1).

### 5.4 Registration and shared code
- `src/common/machines/constants.ts` (`MI_SOUTHERN_CROSS = "scross"`, `MC_SC_CLOCK` for D5),
  `machine-registry.ts` (features: `MF_INJECT_SUPPORT`, `MF_EXEC_HISTORY`, `MF_REVERSE_DEBUG`,
  `MF_PROFILE`, `MF_AUDIO_MIXER`; no `MF_ALLOW_SCAN_LINES`; `frontPanel: "scross"`; `experimental: true`
  until milestone e is done), `machine-renderer-registry.ts`, `hardware-specs.ts`.
- The shared front-panel files of §4.1, and `info-types.ts`'s new `frontPanel` field.
- `src/emu/machines/audioChannelTables.ts` (one "Speaker" channel); `src/emu/machines/reverse/exportContract.ts`.
- `src/common/history/contexts/scContext.ts` (latches, DA, display-model summary per record),
  `src/common/profile/layouts/sc.ts`, `src/common/annotations/bankSpace.ts`.
- `src/common/southernCross/codePlacement.ts` (§3.5).
- Headless/CLI: `src/common/headless/headlessMachines.ts`, `HeadlessMachineFactory.ts`,
  `src/main/unit-tests/unitTestMachines.ts`, `src/main/wasmArtifacts.ts`, `src/cli/run/inputs.ts`.
- Main: `src/main/machine-menus/sc-menus.ts` + `machine-menu-registry.ts` (Reset key, clock FAST/SLOW, latch
  view), `state-menus.ts` + `MachineStateCommands.ts`.
- Assembler: `SpectrumModelTypes.ts` (next enum value 11, name `SouthernCross`), `VALID_MODELS` in
  `z80-machine-assembler.ts`, `compile-code.ts`, `z80-completion-data.ts`, `UnitTestRunner.ts` (D3 covers the
  model's name).
- Intel HEX import (new, machine-neutral): a parser in `src/common/utils/intelHex.ts` (stops at the EOF record,
  RP §12), opened through `src/main/open-file.ts` and `src/common/utils/dropped-file-action.ts`. It loads into
  RAM through the same placement rules.

### 5.5 Renderer
- **The front panel** (§4): `FrontPanelView` shows `scFrontPanel.ts` in place of the canvas. The keypad is
  a `keypad` element in the board's five-column layout (RP §6, Q5), with RESET apart, under the digits.
  There is no per-machine keyboard component. `KeyboardPanel.tsx` is never shown for this machine
  (`machineHasKeyboard` is false), but the id still goes into its line-79 exclusion list, so nothing can
  fall back to `Sp128Keyboard`.
- **PC mapping** (`ScKeyMappings.ts`):
  - 0–9, A–F to the hex keys; numpad digits too;
  - Enter or G → Fn (the "GO" role);
  - Tab → AD;
  - `+`/`=` and `-`/`_` → + and −;
  - F12 → RESET.

  The exact keys are listed for review in D7.
- **Side panel `ScIoPanel.tsx`** (`src/renderer/appIde/SideBarPanels/`, registered in `src/renderer/registry.ts`
  with `restrictTo: [MI_SOUTHERN_CROSS]`, built on `@renderer/controls/data`):
  - the segment latch (hex, bits named a–dp, a mini digit);
  - the digit latch (hex, which digits are on, TX, speaker);
  - the keypad buffer (code, DA, RX);
  - per-digit duty from the last frame;
  - the T-state of the last write to each port.

  Its data comes through `EmuApi` (`getScIoState`) and `MainToEmuProcessor.ts`.
- **I/O log document panel** `src/renderer/appIde/DocumentPanels/IoLog/`: filter by port or device, jump to
  the PC in the disassembly, CSV export. Machine-neutral; it lists only the machines that compile the log.
- `NewProjectModel.ts` (`otherZ80` family); project template `src/public/project-templates/scross/default/`
  (D3: with `SCM18_Include.asm` for the system calls).

### 5.6 ROM, licence and how the notice reaches the user
- `src/public/roms/sc-scm18.rom` (the `SCM18-SC.bin` bytes) and `src/public/roms/sc-roms-readme.txt`. The readme
  gives:
  - the source URL and commit, the SHA-1/CRC32 and the build variant;
  - the full MIT text with "Copyright (c) 2021 Craig RS Jones";
  - the TEC-1 MON-1 credit the source carries (RP §15);
  - the test that pins the image.
- A `THIRD_PARTY_NOTICES.md` section with the full licence text (packaged already).
- The docs guide page credits Craig Jones and links the repository.
- **The About box shows no licences today** (`src/renderer/appIde/dialogs/AboutDialog.tsx`). The notice
  ships in the two files above, which meets the MIT condition. A "Licences" link in the About box would help
  every machine; it is proposed as a separate change, not a blocker (D3).

---

## 6. Debugger and UI integration summary
- Breakpoints, step into/over/out, history and reverse debugging come from the shared debug loop with no
  machine code beyond the host's `WasmDebugLoopHost`.
- The disassembler needs no custom part: system calls are `LD C,n` + `RST 30h` (RP §11), not inline bytes.
  (As built, a small custom part names the ports of `IN A,(n)` and `OUT (n),A` from the port map, D12.)
  A memory-map description names ROM, user RAM, stack area, buffer and variables in the memory view.
- The monitor's own breakpoint (an FFh byte → RST 38h → the register display) keeps working. Klive's
  breakpoints do not touch memory, so the two never conflict.
- The HALT LED (§3.2) makes `HALT`, and the monitor's trap for bad system calls, visible.

---

## 7. Open questions (from RP §14) and how each is settled

| # | Question | Until settled | Settle by |
|---|---|---|---|
| Q1 | SLOW RC frequency range | D5: one fixed slow value, labelled as an assumption | Ask Craig Jones (GitHub issue or the Facebook group named in the repository's README); measure a board |
| Q2 | Open-bus read value (memory 4000–FFFF, ports outside 80h–BFh, the value an `IN` latches) | FFh, one constant | Measure on a board |
| Q3 | Can the CPU write the AT28C64B in circuit? | ROM writes ignored (D9) | Re-read R33 p1 at /WE; ask |
| Q4 | 74C923 debounce time and DA timing | A named constant of a few ms | The MM74C923 datasheet formulas with C10/C11 (R33 p2); measure |
| Q5 | Physical key layout | The schematic's matrix order | Photo `SC33Assembled.jpg`; ask |
| Q6 | Brightness and ghosting of a real display | §3.2's starting constants | `SCBUG10/scbugdemo.mp4`; photos or video from a board owner |
| Q7 | RX level with nothing connected | 1 (mark) | Measure |
| Q8 | Relay board circuit | Out of scope until (f) | Silicon Chip Dec 1993; ask |
| Q9 | Does the TEC-1 MON-1 sound code in the monitor (MON 8–10) need its own credit beyond the repository's MIT notice? | The readme keeps the source's credit line | Ask Craig Jones |

The questions for Craig Jones (Q1, Q3, Q4, Q5, Q9) fit in one message. **Ask the project author before sending
anything.**

---

## 8. Test strategy

**Harness:** `test/harness/southernCross/` (`index.ts`, `session.ts`, `README.md`, `self-tests/`), modelled on
`test/harness/ht1080z/`. It provides:
- `createScSession`, `bootToPrompt` (runs until the monitor's key-poll loop), `runFrames`, `runTo`, `step`;
- `press(key)`/`release(key)`, `peek`/`poke`, `ports()`, `ioLog()`, `indicators()` (the brightness buffer),
  `displayText()` (the lit digits decoded through the monitor's font, e.g. `"2000 00"`), `screenPixels()`;
- `attachDebugSupport`.

Hardware tests in `test/sc-hw/` (listed in `build/e2e-tests.ts`; `test/vitest.setup.ts`'s core-export regex
gains `sc`):

| File | What it pins |
|---|---|
| `skeleton.test.ts` | Hand-assembled probes ending in `JR $`: the memory map, ROM writes ignored, FFh from 4000–FFFF; every port and its mirrors (80h–BFh, any A8–A15); nothing at 00h–7Fh/C0h–FFh; `IN` from 84h/85h latching; `OUT (86h)` inert; reset clears 85h, not 84h |
| `boot.test.ts` | Boot reaches the key-poll loop. The `DALLAS` wait passes. The I/O log shows the `SCAND` pattern. The display reads "2000" plus the data byte. Two beeps appear as audio edges at ≈876 Hz and ≈2176 Hz (RP §9). |
| `timing.test.ts` | T-state distances between port writes equal the hand counts in RP §7, §9, §10 (digit period 632 T, lit 138 T, TONE half-period 62·A + 51 T, MSDELAY 3997 T, BITIME 25·HL + 104 T). The port event's tact within `OUT (n),A` and `OUT (C),r` is pinned. `SCMTest.asm`'s counter advances once per ≈1.06M T. |
| `keypad.test.ts` | DA rises after the debounce constant. All 20 codes. Rollover. RESET. The monitor reacts: AD, digits, +/− auto-repeat interval, Fn functions. |
| `syscalls.test.ts` | Injected programs call `VERS` (A = 18h), `DISADD`, `DISBYT`, `SCANKEY`, `VARRAM` (HL = 3F00h), and an invalid call reaches `HALT` (HALT LED on) |
| `display-model.test.ts` | Steady monitor scan → all six digits at ≥ 0.9 brightness, frame to frame stable. A 10 Hz scan → pulsing. Stopped scan → one digit at 1.0, the others decay. Segments written before the digit is switched off → a ghost above the floor. Static latch → saturated. |
| `code-injection.test.ts` | Run into 2000h via Fn 0: the state at entry equals a hand-driven GO. A `RET` returns to the prompt. Placement errors and warnings. |
| `demos.test.ts` | `Code/MULTI.HEX`, `MOVE3.HEX`, `3DIGIT.HEX` (loaded through the Intel HEX importer) produce the expected I/O patterns. Screen hashes are pinned only after a check by eye, as for every core. |
| `rom-sources.test.ts`, `test/machines/sc-rom-images.test.ts` | The shipped ROM's CRC32/SHA-1 |

Unit tests (no core): `intelHex.test.ts` (records, checksum errors, CP/M padding), `codePlacement`, the port map,
`ScKeyMappings`, `sc-menus.test.ts`, `test/z80-assembler/sc-model.test.ts`.

Front-panel framework (shared; no core):
- **`indicators.c`, through a tiny test core or the harness:** integration exactness (lit T in, duty out),
  the brightness curve, persistence across frames, the latch view, and state save/restore.
- **`test/frontPanel/geometry.test.ts`:** every element of every registered panel has geometry, and every
  light index is in range and used once.
- **`test/frontPanel/raster.test.ts`:** the rasterizer is deterministic and lights exactly the pixels of lit
  segments. It runs in node, as headless runs do.
- **`test/controls/FrontPanelView.test.tsx`** (jsdom):
  - it renders the Southern Cross panel;
  - a frame update changes opacities without a React re-render;
  - clicking a key calls `setKeyStatus` with the right code, and a PC key press lights the key;
  - the latch-view toggle works.

The cross-core suites gain the new core, as for the SAM Coupé:
- `test/wasm/wasm-shared-z80-cpu-contract.test.ts`;
- state determinism and `wasm-layout`;
- journal-replay determinism and the export contract;
- history, `debug-recording-cores`, `debug-loop-equivalence`;
- hardware specs, machine select, NewProject, app menu, runner machines, `test/cli/klive-run-e2e.test.ts`.

The fast tier keeps one representative case per area; a full demo sweep goes to `E2E_SLOW_TESTS` if it
exceeds 20 s.

---

## 9. Milestones and exit criteria

Each milestone is testable on its own and ends with focused tests, `npm run build:check`,
`npm run lint:renderer` (from (c)) and `npm run check:wasm-cpu-contract`. Plan steps get no changeset. The
commit that completes the plan (end of e) carries one feature changeset for the whole machine.

| Milestone | Content | Exit criteria | Effort |
|---|---|---|---|
| **0. Decisions** | D1–D13 accepted (§11). Import `SCM18-SC.bin` as `src/public/roms/sc-scm18.rom` with `sc-roms-readme.txt` and the `THIRD_PARTY_NOTICES.md` section. Optionally send Q1, Q3–Q5 and Q9 to Craig Jones (after the author's go-ahead). | Decisions recorded in §11; ROM, readme and CRC test committed | 0.5 day |
| **(a) CPU, memory, ROM, boot** | `sc.c`, `sc-memory.c`, `sc-ports.c` (latches only), build scripts, loader, host, factory, registration (`experimental`), harness. Keypad buffer reads FFh-masked idle (DA = 0). | `skeleton`, `boot` (up to the key-poll loop), `rom-sources` pass; the machine starts in the IDE and the debugger steps the monitor | 2–3 days |
| **(b) Display and front panel** | The shared framework (§4): `indicators.c`, the panel types, geometry, `FrontPanelView`, the rasterizer, the registry, the LED tokens. Then `sc-display.c` and `scFrontPanel.ts` (digits, HALT LED, the keypad drawn but not yet wired). The layout mockup is reviewed by the project author before the view is built. | `display-model`, the framework's tests and boot's `displayText() == "2000 00"` pass; the IDE shows the panel, steady under the monitor; a 10 Hz test program visibly flickers; screenshots and `klive run --screenshot` show the digits | 4–5 days |
| **(c) Keypad** | `sc-keypad.c`; the panel's keys wired to the machine; PC mapping; RESET | `keypad` and the view's input tests pass; the monitor is usable by mouse and keyboard; a person can enter and GO a program | 1–2 days |
| **(d) Speaker and timing** | `sc-audio.c`, mixer channel, SLOW setting (D5), `timing` tests | Boot beeps audible and at the counted pitch; Fn 8/9 tunes play; all `timing` assertions pass | 1–2 days |
| **(e) Debugger and UI integration** | I/O log (shared module) and panel, `ScIoPanel`, port map in breakpoints and the disassembly, code injection (§3.5), `.model`, Intel HEX import, project template, menus, state files, history context, profile layout, CLI/headless, i18n, docs guide page and assembler reference page, doc-shots recipe, `AGENTS.md` section, `dev/ai/southern-cross.md`, `dev/ai/front-panel-machines.md`, competitive-analysis tables; drop `experimental` | All §8 tests and the cross-core suites pass; `npm run doc:build && npm run doc:check` pass; a book example runs from a Klive project with Run and Debug | 4–6 days |
| **(f) Later** | In rough order of value for the book: the software-scanned keyboard build, the bit-banged serial line to a host terminal (SCBUG, Fn 1), the 8x8 matrix (Dodge, Snake, Breakout as goldens), the single stepper on IO7, the 6850 board, the 56K RAM mod, the R2/3.0/3.4 variants | Each: its own small plan section and tests | 1–3 days each |

---

## 10. Changes to shared code (all deliberate, all small)
1. **`src/emu/z80/wasm/z80-io-log.c`**: opt-in, so other cores compile unchanged (§3.6).
2. **An I/O log document panel and an `EmuApi` call to read the log**: machine-neutral.
3. **Intel HEX import**: machine-neutral, `src/common/utils/intelHex.ts`.
4. **`KeyboardPanel.tsx`**: the id in the exclusion list.
5. **The machine-port-map interface**, read by the Breakpoints panel and the disassembly's port comments when
   a machine provides one.
6. **The front-panel framework (§4)**, the largest shared piece:
   - `indicators.c`;
   - `src/common/frontPanel/` (types, geometry, rasterizer, registry);
   - `FrontPanelView` and its elements;
   - the `frontPanel` field in `info-types.ts`;
   - `machineHasKeyboard` moved to `src/common/machines/`;
   - `EmulatorPanel.tsx` choosing the view or the canvas;
   - the LED tokens.

   Raster machines are untouched: a machine without `frontPanel` takes exactly today's path.

---

## 11. Decisions (accepted by the project author on 2026-12-18)

D1–D12 were accepted as recommended. D13 is the author's amendment: no bitmap screen. D6's rendering
follows D13. The questions and recommendations follow for the record.

- **D1 — provenance.** Klive's own emulator code from the research pack. The MIT ROM is shipped unchanged
  with its notice. *Recommendation: yes.*
- **D2 — id and model.** Machine `scross`, model `sc33`, display name "Southern Cross". The monitor calls the
  board "SC-1" (`PCBTYP`, RP §11), so `sc1` is the alternative id. *Recommendation: `scross`/`sc33`.*
- **D3 — licence surfaces and the include file.** The ROM readme and `THIRD_PARTY_NOTICES.md` (required), plus
  the docs credit. Ship `SCM18_Include.asm` (MIT, with its notice) in the project template so book examples
  can use the system-call names. Assembler model name `SouthernCross`. An About-box "Licences" link as a
  separate change. *Recommendation: yes to all; the About link later.*
- **D4 — frame.** 20 ms of machine time (80,000 T at 4 MHz); not a hardware fact (§3.1). *Recommendation: yes.*
- **D5 — SLOW clock.** A machine setting FAST (4 MHz) / SLOW. SLOW is a single documented assumption until Q1
  is answered (proposed 100 kHz: slow enough to see the multiplex, as UM p21 describes). It switches at the
  next frame boundary. Klive's existing clock multiplier stays for faster speeds. *Recommendation: yes.*
- **D6 — display model.** §3.2: exact lit-time integration, a power-law brightness (`dutyRef`, γ, floor) and
  a first-order persistence (τ), all named constants calibrated against Q6, with a latch view when paused.
  *Recommendation: yes.* As amended by D13, the core computes brightness only; the shared front panel draws it.
- **D7 — keypad.** §3.3's 74C923 model and the PC mapping in §5.5. *Recommendation: yes, with the key
  choices open to review.*
- **D8 — power-on state.** RAM zero-filled and both latches cleared on Klive's hard reset; the RESET key is
  /RESET (RAM and 84h kept). *Recommendation: yes.*
- **D9 — open bus and ROM writes.** FFh for undriven reads and for what an `IN` from 84h/85h latches; writes
  to 0000–1FFF ignored; until Q2/Q3 are answered. *Recommendation: yes.*
- **D10 — ROM annotations.** Either (a) annotate the shipped monitor from its MIT source, recorded as an
  exemption to rule D4 like the Z88's OZ, giving the disassembly labels such as `SCAND`, `SKEYIN` and
  `SYSCALL`; or (b) no annotations in version 1, and reword the competitive analysis's "every shipped Z80
  machine's ROM annotated" claim. *Recommendation: (a)*, because the source is the author's own and
  licensed for reuse, and labelled monitor routines are what a learner steps through.
- **D11 — Run/Debug.** Inject, then GO through the keypad model, Fn then 0 (§3.5), so the program starts with
  the state the real monitor gives it. *Recommendation: yes.* The alternative, setting PC and building the
  stack in TypeScript, would duplicate `GOEXEC` and drift when the monitor changes.
- **D12 — I/O visibility.** An opt-in shared I/O-log module, a machine-neutral log panel, a
  Southern-Cross-specific I/O panel, and port maps with masks (§3.6). *Recommendation: yes.*
- **D13 — a front panel, not a screen** (the project author's, 2026-12-18). Klive shows the digits, the LEDs
  and the keypad under them as one front panel in place of a bitmap screen. It is built as a shared framework
  (§4) for later machines with seven-segment displays, LEDs and switches:
  - machines describe their panels and export light brightness;
  - one SVG view handles interaction;
  - one DOM-free rasterizer keeps screenshots, recording, thumbnails and the CLI working.

---

## 12. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| The display model looks wrong (too dim, ghosts invisible or overdone, beating at some refresh rates) | The machine's main teaching value | Named constants; `display-model` tests pin the qualitative behaviour; calibrate against video and photos (Q6); the latch view is always available as ground truth |
| Book examples depend on timings that differ on real boards (SLOW clock, debounce) | Readers' results differ from the book | Only FAST 4.000 MHz is claimed exact; SLOW and the debounce are labelled assumptions in the UI and the docs |
| Port event tact precision inside an instruction | Persistence and I/O log off by a few T | Pinned in `timing.test.ts`; a few T against a 632 T digit period is invisible |
| Shared I/O-log module disturbs other cores | Regressions elsewhere | Opt-in `#define`; other cores' sizes and contract checks unchanged |
| The keypad mapping clashes with IDE shortcuts | Keys lost | Mapping reviewed (D7); the SVG keypad always works |
| Effort creep in (e) (docs, i18n, cross-core suites) | Schedule | The SAM/HT commit file lists as the checklist; (e) can land as two commits with no changeset until the last |
| The SVG view and the rasterizer drift apart | Screenshots differ from what the user sees | Both draw from one geometry module and one set of tokens; `raster.test.ts` and the view test check the same panel |
| Per-frame SVG updates cost too much | Dropped frames | Opacity written through refs, no React render per frame; about 50 attributes per frame; measured in (b) |
| The framework is shaped too narrowly by one machine | The next machine rewrites it | Element kinds are data plus small components; the extension points (`ledBar`, `ledMatrix`, switches, `characterLcd`) are named now, and the 8x8 matrix in (f) is the first test of the shape |
| Code that assumes every machine has a canvas (overlays, mouse, sizing) | Errors or blank areas for the new machine | `EmulatorPanel` branches once on `frontPanel`; window-size hints come from the panel's aspect; a jsdom test mounts the panel |

**Total for (0)–(e): roughly 13–19 working days**, including the shared front-panel framework (2 days more
than a machine-only display). (f) is planned separately per add-on.

---

## 13. As built

### Milestone (a): CPU, memory, ROM, boot (2026-12-18)

- **Core** `src/emu/machines/southernCross/wasm/sc/`: `sc.c`, `sc-memory.c`, `sc-ports.c`, and
  `sc-keypad.c` as the idle buffer (DA = 0, bit 6 pulled up, bit 7 RX idle). 160,524 bytes; the size
  ceiling is 220,000 (`check-sc-wasm-size.cjs`). Two hooks are empty until their milestone:
  `scOnLatchesChanged` (display, b) and `scOnScanLatchWritten` (speaker, d). Each latch strobe records
  its frame and frame tact (`scGetLast{Segment,Scan}Write{Frame,Tact}`), for the I/O panel in (e).
- **History context:** bytes 0-2 are the segment latch, the scan latch and the keypad buffer.
- **TypeScript:** `ScWasmV2Loader`, `ScWasmHost`, `ScWasmV2Machine`, `ScMachineFactory`, `scMachineInfo`,
  `ScKeyCode` (the 74C923 codes 00h-13h, RESET 20h), `ScKeyMappings` (D7, wired in c). The pixel buffer
  is a blank 320 x 120 placeholder until the rasterizer of (b).
- **Registration:** `MI_SOUTHERN_CROSS = "scross"`, `experimental`, `MF_INJECT_SUPPORT: false` (until e),
  history and profile on. The Select Machine dialog's hardware sheet got a third display kind, `led`
  (a row of seven-segment digits; standard "LED"). `KeyboardPanel` excludes the machine. The ROM is
  known by CRC as kind `sc-monitor` and listed in the ROM Annotations menu (its sidecar is D10, in e). The New Project dialog lists it under "other Z80"; the default
  template (`project-templates/scross/default`) builds a program that scans `C0FFEE` itself, with
  Build only until (e) adds Run, Debug, Export and `SCM18_Include.asm`.
- **Tests** (`test/sc-hw/`, harness `test/harness/southernCross/`): `skeleton` (timing, memory map,
  open bus, decoder mirrors, IN strobes, 86h, no interrupts, both resets), `boot` (the RAM check,
  `2000 00` with the data points, both latches written every frame, one digit at a time), `debug`
  (a breakpoint at SCAND read from the system-call table, step into/over/out) and `rom-sources`.
- **Checked in the running IDE** with the front panel, in (b).
- **Observed at boot:** the display buffer is `5B 3F 3F 3F BF BF` (leftmost first), the two data digits
  carrying their decimal points; the idle loop runs around 0420h-043Ah.

### Milestone (b): display and front panel (2026-12-18)

- **Light model** `common/wasm/indicators.c` (§3.2), included by `sc.c` with `IND_LIGHT_COUNT 49`,
  `IND_DUTY_REF 0.032`, `IND_FLOOR 0.04`, persistence K = 1 - e^-1 (τ = one frame). The duty reference
  was measured, not computed: SCM 1.8's scan counts 3.4 % from its source but measured 3.3 % in the core,
  and 3.4 % left the monitor's digits at 252-254. `sc-display.c` numbers the lights (digit d segment s =
  d*8+s, d = 0 the rightmost; HALT = 48) and lights HALT while the CPU is halted. Core: 162,317 bytes.
- **The framework** (§4) as `dev/ai/front-panel-machines.md` describes it: `src/common/frontPanel/`
  (types, geometry, colours, rasterizer, registry), `FrontPanelView`, `MachineInfo.frontPanel`,
  `machineHasKeyboard` in `src/common/machines/`, the `EmulatorPanel` branch.
- **Changed from §4.5:** the panel is theme-invariant like every device surface, not themed, and its
  colours live in `@common/frontPanel/frontPanelColours.ts` (read by `palette.ts`'s `DEVICE.frontPanel`
  and by the rasterizer) rather than in `staticTokens.ts`, which holds only non-colour values. The keypad
  is four rows of five, as the board photo shows (research pack §6 corrected); the key colours are the
  board's, muted (mockup version A, chosen by the project author).
- **The pixel image** is the display part, 600 x 208, drawn by the rasterizer from the persisted buffer.
- **Moved to (e):** the paused machine's latch-view toggle (§4.2) goes with the other menu and toolbar
  items; `getIndicatorBuffer("latch")` and the view's `update()` already support it.
- **Tests:** `test/sc-hw/display-model.test.ts` (brightness, fade, a 10 Hz pulse, HALT, the pixel image),
  `test/frontPanel/{geometry,raster}.test.ts`, `test/controls/FrontPanelView.test.tsx`.
- **Checked in the running IDE** (`dev/scripts/doc-shots/recipes/southern-cross.cjs`): the panel in place
  of the canvas, no keyboard split, 21 keys, and exactly the lights of `2000 00` at full brightness in five
  samples 170 ms apart. The 10 Hz flicker check waits for the keypad (c), which a test program needs to start.

### Milestone (c): keypad (2026-12-18)

- **`sc-keypad.c`**, the 74C923 (§3.3): DA rises `SC_KEY_DEBOUNCE_TACTS` (20,000 T, 5 ms at 4 MHz) after a key
  goes down and falls as long after it goes up; the code bits keep the last key; the first held key owns the
  encoder and a key still held takes over when it is released; a key released inside the debounce is never
  seen. **The debounce is an assumption** (Q4 open), counted in CPU T-states, so it scales with SLOW.
  The encoder ignores /RESET; power-on clears it. The core ticks it only while a DA change is under way.
- **RESET** (D8) is `scResetLine`: a pulse on /RESET while the machine runs (the CPU at 0000h, the scan latch
  cleared, the segment latch, RAM, encoder and frame timing kept). Holding the key does not hold the CPU.
- **The machine:** `setKeyStatus` sends the 20 encoder keys to `scSetKeyStatus` and RESET to `scResetLine`;
  the PC mapping (`ScKeyMappings.ts`, D7) is unchanged from (a). Core: 163,803 bytes.
- **Harness:** `keyDown`, `keyUp`, `press`, `keys("Fn 0")`, `keyBuffer`.
- **Tests** `test/sc-hw/keypad.test.ts`: the idle buffer, DA timing to the debounce, all 20 codes, rollover,
  a key too short to see, RESET, the PC mapping, and the monitor: digits edit the data, AD moves the points
  and the address shifts in, + and − step (a held + repeats), Fn 0 runs the program at the address.
- **Checked in the running IDE** (`recipes/southern-cross.cjs`): a click on the panel's 1 shows the key
  pressed and the data becomes 01; the PC key 2 then makes it 12.

### Milestone (d): speaker and timing (2026-12-18)

- **`sc-audio.c`**: the speaker follows 85h bit 7 from the tact of the write, averaged over each host
  sample, DC-filtered and clamped like the HT-1080Z's beeper; one audio-mixer channel, "Speaker" in the group
  "Port 85h" (`SC_AUDIO_CHANNELS`, `MF_AUDIO_MIXER`). The heard mix and the mixer's statics are volatile.
  RESET's pulse (`scResetLine`) silences the speaker with the scan latch.
- **SLOW (D5)**: `SC_SLOW_CLOCK` (machine property) sets SW1; the core switches at the next frame boundary,
  keeps the 20 ms frame (2000 T at the assumed 100 kHz), and the machine follows `baseClockFrequency` and
  `tactsInFrame`. The menu item and its setting come with the other menus in (e). Core: 164,866 bytes.
- **Measured against the counts** (`test/sc-hw/timing.test.ts`): SCAND's digit period 632 T, lit 138 T, a
  full scan 4089 T; the power-on beeps' half-periods 2283 T and 919 T, exactly 62·A + 51 with A = 36 and 14
  (876 Hz and 2176 Hz); Fn 8 and Fn 9 play; the audio samples carry the beeps. A latch write lands at the end
  of its I/O cycle, T 11 of `OUT (n),A` and T 12 of `OUT (C),r` (pinned).
- **Not tested yet:** MSDELAY (3997 T) and BITIME (25·HL + 104 T) need their entry points named from the
  monitor's listing; they come with the ROM annotations in (e). The `SCMTest.asm` counter comes with the
  template work in (e).

### Milestone (e): debugger and UI integration (2026-12-18)

- **Run, Debug, Inject (D11):** `ScWasmHost.getCodeInjectionFlow` reaches SKEYIN (0478h, system call 9), writes
  the code and ADRESS, queues Fn then 0 eight frames apart and keeps the PC. Placement is
  `src/common/southernCross/codePlacement.ts` (code from 2000h; 3800h-3BFFh a warning; 3C00h up, the ROM and
  4000h up refused), shared by Run, the Intel HEX export, the `.hex` import and the tests. `.model
  SouthernCross` (11), default origin 2000h. `MF_INJECT_SUPPORT` on, `experimental` off.
- **Template:** `SCM18_Include.asm` adapted (`.BLOCK` became `.EQU` at the same addresses; `#include`, not
  `.include`), and a program that writes `C0FFEE` into DISBUF, waits for a key and returns. Build, Run, Debug,
  Inject and Export in `build.ksx`.
- **Menus:** SLOW Clock, Show the Display Latches, I/O Log. No RESET menu item: the IDE's Reset is the hard reset
  and the panel and the PC mapping press RESET.
- **I/O log (D12):** `src/emu/z80/wasm/z80-io-log.c` (opt-in, 16-byte records, 4096 by default, muted during
  history verification), exported through `z80-io-log-exports.cjs`; `src/common/ioLog/ioLog.ts` decodes it; the
  I/O Log document and `show-io-log`/`hide-io-log`. The port map (`portMap.ts`, mask C7h) names devices and
  bits, gives port breakpoints with no mask the board's mask (`DebugSupport.defaultIoMask`), and names ports in
  the disassembly (`port-comment-disassembler.ts`). The Southern Cross Ports side panel shows the latches.
- **Intel HEX import:** `src/common/utils/intelHex.ts` (record types 00-05, stops at EOF), File › Open and
  drag-and-drop `.hex`/`.ihx` on the Southern Cross.
- **ROM annotations (D10a):** `sc-scm18.rom.dis` at level 2, imported from `SCM18-SC.lst` by
  `dev/scripts/import-scm-listing.cjs` after checking all 4,958 listed bytes against the ROM; the last region
  runs to 3FFFh because the IDE decodes an 8K ROM as a 16K bank.
- **Cross-core suites:** debug recording, debug-loop equivalence, state determinism, wasm layout, export
  contract, journal replay, history drivers, profile layouts, hardware specs, `klive run`. Two gaps found and
  fixed there: `MF_REVERSE_DEBUG` was missing, and the packaged core folder (`wasm/sc`) did not follow the
  source folder's name, which `klive run` expects (now `wasm/southernCross`). The latch-view buffer
  (`indLatchView`) became volatile.
- **Measured:** MSDELAY = 3997·B + 22 T as counted; BITIME = 25·HL + 104 T with carry clear, but 25·HL + 79 T
  with carry set, because it runs `SBC HL,DE` without clearing carry. Core: 166,549 bytes.
- **Tests:** `inject`, `project-templates`, `io-log`, `demos` (the board's `MULTI`, `MOVE3`, `3DIGIT` HEX files),
  a masked port breakpoint in `debug`, `test/southernCross/{codePlacement,port-comments}`,
  `test/common/intelHex`, `test/wasm/history/history-sc`.
- **Not done:** the `SCMTest.asm` counter test; the About-box licences link (D3, a separate change).


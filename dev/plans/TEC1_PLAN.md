# TEC-1 on the WASM Core — Implementation Plan

**Status:** Proposed on 2026-12-18 for the project author's review (branch `tec1-plan`). Nothing is implemented.
The decisions in §11 wait for acceptance.
**Input:** the research pack `dev/research/tec-1/README.md`, cited here as **RP §n**. Every hardware number in
this plan comes from it, or is an open question (§7).

**Why this machine.** Klive's Z80 machines are mostly home computers. The TEC-1 (*Talking Electronics* issue 10,
1983, John Hardy with Ken Stone) is the classic Z80 trainer: a hex keypad, six seven-segment digits, a speaker bit
and a 2K monitor, with nothing between the learner and the CPU. It backs the examples of *Unraveling the Z80 CPU
Programming*: I/O ports, keypad handling, multiplexed displays, sound and interrupt timing. It adds what the
Southern Cross lacks for the book: **a keypad that interrupts** (the 74C923's DA drives NMI, RP §6), a monitor with
a well-known NMI bug to step through (RP §8), and a clock a learner can turn down until the multiplexing shows
(RP §3, TE10 p62).

**Shape of the result.** The Southern Cross is the TEC-1's descendant, and Klive already emulates it
(`dev/ai/southern-cross.md`). The two boards differ only in wiring: which address lines select a port, which bit
is which segment, where DA goes, how memory is decoded (RP §13). Craig Jones's SCM 1.8 monitor assembles for both
from one source (RP §10). So this plan does **not** write a second copy of the Southern Cross. It:

1. moves the Southern Cross's board-independent parts (the 74C923 model, the latch-to-light display glue, the
   speaker, the TypeScript machine base, the I/O panel) into a shared **trainer layer**, with the Southern Cross's
   existing tests proving nothing changed (milestone 0);
2. builds a TEC-1 core of its own from that layer: its decoders, its keypad wiring, its memory map, its monitors
   (milestones a-f).

The front-panel framework (`dev/ai/front-panel-machines.md`), the I/O log, the Intel HEX import and the port-map
plumbing are already shared and are reused as they are.

---

## 0. Ground rules

### 0.1 Provenance (decision D1)
- The emulator is **Klive's own code**, written from the research pack: the *Talking Electronics* schematics and
  text, the monitors' own listings, and the Southern Cross code Klive already owns.
- MAME's `tec1.cpp` (BSD-3) and the wicked-tec1 emulator are read for **interface facts only** (port bits, key
  codes), as the Enterprise and SAM plans treat other emulators. No code is ported from them.
- Colin Mitchell has not released the TEC design (RP §15). Klive ships no design file, only behaviour.

### 0.2 ROMs and licences (decision D2)
| ROM | Licence on the record | Plan |
|---|---|---|
| MON-1, MON-1A, MON-1B, MON-2 | GPL-3.0, released by John Hardy (RP §15) | Ship each unchanged as a separate file with the GPL text and a pointer to the source (repository and commit). Klive stays MIT: the ROMs are data the emulator loads, not linked code. |
| SCM 1.8 TEC-1F build | MIT, Craig Jones (RP §15) | Ship, as the Southern Cross's SCM already is |
| JMON, utilities ROM | **Contradictory**: the README says MIT, but both `LICENSE` files are AngularJS's Google MIT notice, and Jim Robertson's own 1989 listing says "All rights reserved ... for private use only" (RP §15) | **Do not ship.** The user loads their own image (the 1989 notice allows private use), through a ROM-file setting like the 48K's `MC_SP48_ROM_FILE`. Ask Jim Robertson (§7, Q11). |

### 0.3 Rules carried over from the Southern Cross
Follow `src/emu/z80/wasm/README.md` ("Adding a core") and `dev/ai/wasm-core-debug.md`: `Z80_*` hooks before
`#include "z80.c"`, the literal include lines `dev/scripts/check-wasm-cpu-contract.cjs` checks, static allocation,
no per-instruction call into JavaScript, the core decides *whether* to stop and TypeScript *what a stop means*, and
everything a debug run writes that a fast frame does not is volatile.

### 0.4 Read before working on this
`dev/research/tec-1/README.md`; `dev/ai/southern-cross.md`; `dev/plans/SOUTHERN_CROSS_PLAN.md` §3-§5;
`dev/ai/front-panel-machines.md`; `src/emu/machines/southernCross/wasm/README.md`; `dev/ai/i18n-guide.md`;
`dev/ai/ui-theming-intent-and-lessons.md` (before the panel); `dev/ai/rom-annotations/README.md` (before D10).

---

## 1. Goals and non-goals

### Goals (version 1)
- The four board families as models of one machine (D3), each a profile of one core: TEC-1/1A, TEC-1B,
  TEC-1D (covering 1B Rev.1 and 1C), TEC-1F in 8K mode.
- MON-1, MON-1A, MON-1B, MON-2 and SCM 1.8 (TEC-1F) bundled; JMON and the utilities ROM from a user file.
- Exact Z80 timing with no wait states, NMI from the keypad, the clock as a setting (D5).
- The front panel: six digits, keypad, RESET, Shift where the board has it.
- Every port access visible (I/O log, port names and bits, port breakpoints with the board's mirror mask).
- Run, Debug, Inject and Intel HEX in and out, through the monitor the way a learner would start a program (D9).

### Non-goals for version 1 (later plans)
The DAT board (LCD at 04h/84h, tape, port 3 inputs, JMON's single stepper on /INT), the 8x8 LED matrix (TE11),
the relay board, the crystal-module-versus-RC *swap while running*, the SN76489 music module (`music tec-1.bin`,
port 7, RP §9), the TEC-1E MIT-Z and the TEC-1G.

---

## 2. The machine (summary; facts and citations in the research pack)

### 2.1 Block diagram (TEC-1/1A; RP §4-§9)

```
                  4049 RC osc (250 kHz-2 MHz, SPEED pot)   or   crystal module 3.5795 MHz ÷ 2
                                         │ CLK
  ┌──────────────────────────────────────▼───────────────────────────────────────┐
  │                                    Z80                                       │
  │  A0-A15   D0-D7   /MREQ   /IORQ   /RD   /WR   /NMI◄──┐   /INT (pull-up only) │
  └───┬──────────┬─────┬───────┬──────────────────────────┼──────────────────────┘
      │          │     │       │                          │
      │   A11-A13│/MREQ│       │A0-A2, /IORQ (no /RD,/WR) │ 4049 inverter
      │     ┌────▼─────▼──┐ ┌──▼────────────────┐         │
      │     │ 74LS138 mem │ │ 74LS138 I/O       │         │
      │     └─┬───┬───┬───┘ └─┬───────┬───────┬─┘         │
      │     Y0│ Y1│ Y2│ Y3-7  │Y0     │Y1     │Y2         │
      │   ┌───▼┐ ┌▼───┐ ▼ pads│       │       │           │
      └──►│2716│ │6116│ exp.  │   ┌───▼────┐ ┌▼─────────┐ │
          │ROM │ │RAM │ 1000h │   │ latch  │ │ latch    │ │
          └────┘ └────┘       │   │ port 1 │ │ port 2   │ │
                     ┌────────▼─┐ │digits+ │ │segments  │ │
     20 keys ───────►│ 74C923   │ │speaker │ └────┬─────┘ │
                     │ /OE=port0├─┼────────┼──────┼───DA──┘
     Shift (1B+)──D5 └──────────┘ └─┬───┬──┘      │
                                    │   └─bit 7─► Q7 ─► speaker
                         BC547 ×6 ◄─┘ bits 0-5    │
                                    └──► 6 × FND500 digits ◄┘
```

### 2.2 Memory map (RP §4)

| Range | TEC-1, 1A, 1B (`tec1`, `tec1b`) | TEC-1D (`tec1d`) | TEC-1F 8K (`tec1f`) |
|---|---|---|---|
| 0000-07FF | ROM 2K (2716, or the selected half of a 2732) | same | ROM 8K, 0000-1FFF |
| 0800-0FFF | RAM 2K (6116) | same | ROM |
| 1000-17FF | expansion socket: empty, or 2K RAM (D6) | same | ROM |
| 1800-37FF | nothing (spare selects) | same | RAM 8K, 2000-3FFF |
| 3800-3FFF | nothing, or the utilities ROM (D6) | same | RAM |
| 4000-FFFF | **mirror of 0000-3FFF** | nothing | 4000-5FFF expansion (nothing fitted) |
| Writes to ROM | ignored (a bus clash on the board) | ignored | ignored |
| Undriven read | FFh (Q1) | FFh (Q1) | FFh (Q1) |

### 2.3 I/O map (RP §5)

Decoder: A0-A2 on the TEC-1 to 1B (**mask 07h**: port *n* answers at every *n* + 8k, any upper byte), A0-A3
from the 1B Rev.1 on (**mask 0Fh**: ports 8-15 select nothing). /RD and /WR are not decoded.

| Port | Read | Write |
|---|---|---|
| 0 | bits 0-4 74C923 code; bit 5 Shift (low = held; 1 without Shift); bit 6 /DA through the JMON resistor (`tec1d`), else undriven; bit 7 undriven | the 74C923 drives the bus against the CPU; nothing is stored (Q5) |
| 1 | undriven; **strobes the latch with the open bus** (Q5) | bits 0-5 digits (bit 0 rightmost, bit 5 leftmost), bit 7 speaker |
| 2 | undriven; strobes the latch with the open bus (Q5) | segments: a0 f1 g2 b3 dp4 c5 e6 d7 |
| 3-7 | undriven | nothing (MON-1A's sequencer writes 3 and 4; nothing is fitted) |

On `tec1f` the same three ports apply (SCM's TEC-1F equates, RP §5); its decoder width is Q3-adjacent and is read
from the 1F schematic in milestone 0.

### 2.4 Keypad, display, sound, interrupts (RP §6-§9)
- 74C923, 20 keys, codes 0-F = 00h-0Fh, + 10h, − 11h, GO 12h, AD 13h. Layout `AD 3 7 B F` / `GO 2 6 A E` /
  `− 1 5 9 D` / `+ 0 4 8 C`. **DA → inverter → /NMI** on every board. Shift: D5 low during a port 0 read.
- Six common-cathode digits, multiplexed by software. MON-1's scan lights each digit about 11 % of the time
  (238 T per digit, about 1,536 T per pass, counted from the listing).
- Speaker: port 1 bit 7. MON-1's beep selects all six digits with blank segments while it sounds.
- NMI: the key. INT: nothing on the bare board. MON-1 ends its NMI handler with `RET`; MON-2 with `RETN`; JMON
  ignores NMI and polls; SCM 1.8 TEC-1F ignores NMI (`RETI`) and polls bit 6.

---

## 3. The design problems

### 3.1 The clock and the frame (decisions D4, D5)
- The board has two clock sources (RP §3): the **RC oscillator**, adjustable from 250 kHz to 2 MHz with no
  calibrated position, and the **crystal module**, 3.5795 MHz ÷ 2 = **1,789,772.5 Hz**. Only the crystal gives a
  number a learner can trust, so it is the default wherever the board had it (D5).
- The RC clock is a setting, **Machine › Clock**: crystal (1.79 MHz), or RC at 250 kHz, 500 kHz, 1 MHz (MAME's
  choice, labelled an assumption) or 2 MHz. The low end is a teaching feature: TE10 p62 tells the builder to turn
  the speed down and watch the strobing. The TEC-1F adds 4.000 MHz (Q3).
- Klive's clock is an integer: the crystal value is 1,789,773 Hz (0.5 Hz high, 0.3 ppm), stated in
  `tec1MachineInfo.ts`.
- **The frame is about 20 ms, rounded to a whole number of T-states** (35,795 T at 1.79 MHz; 20,000 T at 1 MHz),
  as the Southern Cross's D4. A clock change applies at the next frame boundary, through the Southern Cross's
  mechanism (`MC_SC_CLOCK`'s path, generalized in milestone 0).
- No contention and no wait states (RP §2, schematic): every instruction takes its documented T-states, and the
  NMI is accepted after the current instruction in 11 T, as the shared Z80 does. Tests pin both (§8).

### 3.2 The display (decision D7)
The Southern Cross's light-integration model (`indicators.c`, `SOUTHERN_CROSS_PLAN.md` §3.2) applies unchanged: lit
time per segment from the two latches, brightness `sqrt(duty / IND_DUTY_REF)`, persistence across frames, and a
latch view for a paused machine. Three TEC-1 specifics:
- **The bit orders are a table.** The shared glue maps the segment latch through an 8-entry table
  (a0 f1 g2 b3 dp4 c5 e6 d7 here, a0...dp7 on the Southern Cross) and the digit latch through a 6-entry one. That
  table is the whole difference between the boards' displays.
- **`IND_DUTY_REF` is measured, not computed** (`front-panel-machines.md`, "Decisions and traps"). The monitors
  differ: MON-1 about 11 %, JMON and MON-2 longer per digit (RP §7, Q4). Set it a little under the **lowest**
  monitor's measured duty so every bundled monitor shows full brightness, and record the measured duties in the
  core's README. A learner's slower scan then shows dimmer, as on the board.
- The beep's "all digits on, segments blank" (RP §9) and a stopped scan (one digit lit at full duty) need no special
  case: the model integrates whatever the latches do.
- Because duty is a ratio of T-states, the picture does not depend on the clock until the scan rate falls below
  the persistence window: at 250 kHz MON-1 scans about 163 times a second, steady; a learner's slow loop flickers.

### 3.3 The keypad and NMI (decision D8)
- The shared 74C923 model (extracted from `sc-keypad.c`): debounce, rollover, latched code, DA. The debounce
  constant is per board: the TEC-1's KBM capacitor is **1 µF** against the Southern Cross's 3.3 µF (RP §6). Until Q6
  is settled the constant is derived from the datasheet formula, the same way for both boards, and labelled an
  assumption.
- **DA → NMI.** The board glue raises the Z80's NMI on DA's rising edge (the inverter makes it /NMI's falling edge,
  RP §6). One NMI per accepted key; key-up raises none; Shift raises none. The shared Z80 core's NMI input is used
  as every core uses it; the NMI's tact is recorded in the I/O log and the history (§3.6).
- **Port 0 is assembled by the board**: code | Shift bit | the D6 term | the undriven bit 7. The D6 term is /DA
  when the JMON resistor is fitted (`tec1d`, `tec1f`), else the open-bus value (Q1). The resistor's weak drive also
  shows on **every undriven read**, any port (RP §6), so the open-bus function takes it into account: that is what
  lets JMON's port 3 reads see a key on a board without the DAT board.
- DA pulsing "in time with the encoder's scanning" (JPDF, RP §6) is not modelled in version 1 (Q6): MON-1, MON-2 and
  SCM read the latched state, and JMON reads repeatedly, so a steady DA serves all of them.
- RESET is the board's push button on /RESET: CPU restart, latches cleared as the board's chips clear them
  (read from TE10 p66 in milestone 0), RAM kept. Klive's hard reset is power-on: RAM zeroed, as the Southern
  Cross's D8.

### 3.4 Bus quirks a learner can hit (each modelled on purpose and pinned by a test)
- Port mirrors: `OUT (9),A` = `OUT (1),A` on `tec1`/`tec1b`; not on `tec1d` (16-port decode). `OUT (C),A` decodes
  the low byte only.
- `IN A,(1)` and `IN A,(2)` strobe the latch with the open bus (all segments or all digits on, speaker bit set).
  The Southern Cross already models this for 84h/85h.
- The 16K memory mirror on `tec1`/`tec1b`: a program that writes to C800h writes the RAM at 0800h.
- MON-1's NMI handler destroys A and returns with `RET`: a learner's program that is interrupted by a key loses A,
  and IFF1 is not restored (it is irrelevant under MON-1, which never enables interrupts, and visible in the
  register panel when a learner's code does). No emulator workaround.

### 3.5 Monitors and ROM sockets (decisions D6, D10)
- A model has a ROM socket: 2716 (2K), 2732 (4K, two monitors, **MON SELECT** switch on A11: upper half MON-1B,
  lower half MON-2, TE14 p9), or the 1F's 8K. **Machine › Monitor** picks the image; on the 2732 it is the switch,
  which takes effect at the next reset, as the board says to switch with RESET held (TE14 p9).
- The monitor list is one module, `src/emu/machines/tec1/Tec1Roms.ts` (name, size, CRC32, licence, socket), the
  pattern of `ScRoms.ts` and `SamRoms.ts`.
- JMON and the utilities ROM are user files (D2): **Machine › Load JMON ROM...** and **Load Utilities ROM...**, kept
  in the machine config, checked for size (and, where known, CRC so the user sees "recognised: JMON").
- Expansion (D6): the socket at 1000h holds nothing or a 2K RAM; the 3800h select holds nothing or the utilities
  ROM. Nothing else in version 1.

### 3.6 Running the learner's code (decision D9)
No monitor has an auto-run hook (RP §11). As for the Southern Cross (its D11), Run does what a learner does, so the
program starts in exactly the state the monitor gives it:
1. Run to the monitor's key loop after boot (`ReachExecPoint`).
2. Inject the code and write the monitor's current-address variable.
3. Press the monitor's start key through the 74C923 model.

Each monitor's recipe is data in `src/common/tec1/monitors.ts`:

| Monitor | Address variable | Keys | Source |
|---|---|---|---|
| MON-1, 1A, 1B | ADDRESS, 0FF7h | GO (MON-1 boots in data mode, so one GO jumps) | RP §11; JHL `mon1.asm` 00C2, 05A4 |
| MON-2 | ADDRESS, four nibbles at 08D8h-08DBh, most significant first (the display buffer); key loop GETKEY 0360h | GO (GOADDR 030Ch) | JHL `MON2_JH.asm`; milestone (e) |
| JMON | current editing location 082Eh (JPDF glossary); key poll 06ADh | GO (through 0050h) | JHL `jmon.lst`; milestone (e) |
| SCM 1.8 TEC-1F | ADRESS 3F3Bh; key poll SCANKEY 045Dh | GO, 0: KEYCVT makes the TEC's GO SCM's Fn, so this is Fn 0, as on the Southern Cross (the plan's "GO alone" was wrong) | SCM18-TEC-1F.lst; milestone (e) |

Where a recipe cannot be read from the listing, the fallback is the keypad sequence every manual gives, **AD,
four digits, GO** (and GO again for MON-1 after reset), which works through the same key model and only costs
time. A test proves each recipe reaches the program with the state a hand-driven start gives.

**Placement** (`src/common/tec1/codePlacement.ts`, keyed by monitor, shared by Run, export and HEX import):

| Monitor | Allowed | Warning | Error |
|---|---|---|---|
| MON-1, 1A, 1B | 0800-0FBF | 0FC0-0FCF (below the key loop's stack at 0FD0) | 0FD0-0FFF (stack, display buffer, variables); ROM; unmapped |
| MON-2 | 0900-0FFF | | 0800-08FF (variables, stack at 08C0) |
| JMON | 0900-0FFF | | 0800-08FF |
| SCM 1.8 TEC-1F | as the Southern Cross's module (2000h up) | | |
| With the expansion RAM | add 1000-17FF | | |

The warning band for MON-1 is Klive's choice (the stack's depth is not documented) and is stated as such.

### 3.7 Seeing every port access (decision D11)
The TEC-1 core includes the shared I/O log (`src/emu/z80/wasm/z80-io-log.c`, opt-in) and publishes an `IoPortMap`
**per model** (mask 07h or 0Fh; names KEYS, DIGITS, SEGMENTS; the bit names of §2.3). It also logs the **NMI** as an
event row (frame, T-state, PC at acceptance), because "the key interrupted my code here" is the lesson the TEC-1
adds. That needs one new event kind in the shared log (§10).

---

## 4. The shared trainer layer

### 4.1 What is shared today, and what moves

| Part | Today | After milestone 0 |
|---|---|---|
| Light model | `src/emu/machines/common/wasm/indicators.c` | unchanged |
| Front-panel types, geometry, rasterizer, view | `src/common/frontPanel/`, `FrontPanelView.tsx` | unchanged; TEC-1 adds a panel description |
| I/O log | `src/emu/z80/wasm/z80-io-log.c`, `src/common/ioLog/ioLog.ts`, the I/O Log document | + an NMI event kind |
| Port comments in the disassembly | `PortCommentDisassembler(SC_PORT_MAP)` in the registry | takes the machine's port map for the current model |
| Intel HEX | `src/common/utils/intelHex.ts` | unchanged |
| 74C923 | `southernCross/wasm/sc/sc-keypad.c` | **`src/emu/machines/common/wasm/trainer/mm74c923.c`**, prefix macros like `indicators.c`; the board reads code and DA and wires them |
| Latches → lights | `sc-display.c` | **`trainer/latch-display.c`**: segment and digit bit tables, extra lights (HALT LED) by callback |
| Speaker | `sc-audio.c` | **`trainer/speaker-audio.c`**: one bit → samples, the DC-blocking filter |
| Frame and clock switch | `sc.c` | **`trainer/trainer-clock.c`**: the frame-boundary clock change of D5 |
| TS machine | `ScWasmV2Machine.ts` (886 lines) | **`src/emu/machines/trainer/TrainerWasmMachine.ts`** (register mirrors, frame loop, indicator buffer, audio, state, I/O log, port map); `ScWasmV2Machine` extends it |
| TS host and key queue | `ScWasmHost.ts` | **`TrainerWasmHost.ts`**: the key-press injection flow driven by a monitor recipe (§3.6) |
| Placement | `src/common/southernCross/codePlacement.ts` | **`src/common/trainer/codePlacement.ts`** (rules as data); the Southern Cross's becomes one table |
| I/O side panel | `ScIoPanel` | **`TrainerIoPanel`**, driven by the port map and one state call; both machines register it |
| Harness | `test/harness/southernCross/` | shared helpers in `test/harness/trainer/` (`press`, `displayText` through a font table, `ioLog`, `indicators`) |
| SCM 1.8 | the SC build, its annotations, `SCM18_Include.asm` | the TEC-1F build reuses the import script and the template; book examples using system calls run on both boards |

### 4.2 Why separate cores on shared modules, not one core with a board switch (decision D12)
- **The house pattern.** `indicators.c` and the shared WD1793 (`wd1793.c`, included by four cores with a variant
  macro) work this way: a shared C file, per-core prefixes, per-core state.
- **The Southern Cross is finished and pinned.** Its state layout, export contract, reverse-debug journal and
  snapshots are tested. A board switch in its core would put its fast paths behind TEC-1 conditions. Separate cores
  keep each machine's state its own.
- **Size and clarity.** Each core stays the size of the Southern Cross's (a few hundred lines of glue).
- The cost is milestone 0's refactor. Its guard is that **every Southern Cross test passes unchanged**, including
  `machine-state-determinism`, `journal-replay-determinism`, `export-contract`, `history-sc` and the core's size
  check. If the state layout must change, the state version bumps and the change is called out.

### 4.3 What stays per board
The decoders, the memory map, port 0's bit assembly and the open-bus function, DA → NMI (TEC-1) versus DA polled
(Southern Cross), the bit tables, the key codes and layout, the panel, the monitors and their recipes, the menus.

---

## 5. Architecture and file layout

Machine id **`tec1`** (D3). Models `tec1`, `tec1b`, `tec1d`, `tec1f`. Display name "TEC-1". C export prefix `tec1`.
Assembler model **`TEC1`** (`SpectrumModelType` 12, after `SouthernCross = 11`).

### 5.1 C core: `src/emu/machines/tec1/wasm/tec1/`
| File | Role |
|---|---|
| `tec1.c` | The translation unit: `Z80_*` hooks, `z80.c`, exports, the trainer modules, the I/O log, the debug loop, history, profile. `tec1ExecuteFrame`, `tec1Reset`, `tec1HardReset`, the profile setter |
| `tec1-board.c` | The profile as data: memory layout, I/O mask, Shift fitted, JMON resistor fitted, ROM socket size; set at machine start, part of the state |
| `tec1-memory.c` | §2.2: ROM upload (2K/4K/8K), the MON SELECT line, RAM, the expansion options, the 16K mirror |
| `tec1-ports.c` | §2.3: decode by mask; port 0 assembly; latch strobes on any access; the open-bus function with the D6 term |
| `README.md` | The core's hardware model and measured constants |

### 5.2 Build
`dev/scripts/build-tec1-wasm.cjs` (+ `.d.cts`), `dev/scripts/check-tec1-wasm-size.cjs`, an entry in
`check-wasm-cpu-contract.cjs`, the I/O log exports through `dev/scripts/z80-io-log-exports.cjs`; `package.json`
scripts and the `extraResources` entry (`wasm/tec1`, the source folder's name, as `klive run` finds it).

### 5.3 TypeScript: `src/emu/machines/tec1/`
`Tec1WasmHost.ts`, `Tec1WasmV2Machine.ts` (both on the trainer bases), `wasm/Tec1WasmV2Loader.ts`,
`Tec1MachineFactory.ts`, `tec1MachineInfo.ts` (models, clocks, frame lengths), `Tec1Roms.ts`, `Tec1KeyCode.ts`,
`Tec1KeyMappings.ts`, `tec1FrontPanel.ts`. `src/common/tec1/`: `portMap.ts` (per model), `monitors.ts` (§3.6),
`codePlacement.ts` (rules for the shared module).

### 5.4 Registration (the Southern Cross's list, `SOUTHERN_CROSS_PLAN.md` §5.4, for the new id)
`constants.ts` (`MI_TEC1`, `MC_TEC1_CLOCK`, `MC_TEC1_MONITOR`, `MC_TEC1_EXP_RAM`, `MC_TEC1_JMON_FILE`,
`MC_TEC1_UTIL_FILE`), `machine-registry.ts` (`experimental` until milestone f), `machine-renderer-registry.ts`,
`hardware-specs.ts`, `frontPanelRegistry.ts`, `audioChannelTables.ts`, `reverse/exportContract.ts`, the history
context, the profile layout, `bankSpace.ts`, headless and CLI (`headlessMachines.ts`, `HeadlessMachineFactory.ts`,
`unitTestMachines.ts`, `wasmArtifacts.ts`, `src/cli/run/inputs.ts`), `src/main/machine-menus/tec1-menus.ts`, the
assembler (`SpectrumModelTypes.ts`, `VALID_MODELS`, `compile-code.ts`, `z80-completion-data.ts`, `UnitTestRunner.ts`),
`NewProjectModel.ts` and a project template `src/public/project-templates/tec1/default/`, `ExportCodeModel.ts`,
`open-file.ts` (HEX), i18n keys in `src/common/i18n/locales/en/`.

### 5.5 The front panel (`tec1FrontPanel.ts`)
Six digits; the keypad in the board's 4 × 5 layout (RP §6) with RESET apart, and Shift on `tec1b` and later; no HALT
LED (the board has none; the 1F's extras are read in milestone 0). The panel is per model only where keys differ.
Texts are the board's print, verbatim. The layout is approved as a mockup first, as the Southern Cross's was.

PC mapping (`Tec1KeyMappings.ts`): 0-9, A-F and the numpad to the hex keys; Enter or G → GO; Tab → AD; `+`/`=` and
`-`/`_` → + and −; Shift → Shift; F12 → RESET. Listed for review in D8.

### 5.6 ROM files and notices
- `src/public/roms/tec1-mon1.rom`, `tec1-mon1a.rom`, `tec1-mon1b.rom` (the first 2K of JHL's 64K dump), `tec1-mon2.rom`,
  `tec1-mon1b2.rom` (the 2732: MON-2 low, MON-1B high, as TE14 p9 describes; built from the two images and pinned by
  CRC), `tec1-scm18-1f.rom`.
- `src/public/roms/tec1-roms-readme.txt`: per image the source URL and commit, the hashes, the author, the licence
  and where the source is; the full GPL-3.0 text in `src/public/roms/licences/GPL-3.0.txt`; the MIT text for SCM.
- `THIRD_PARTY_NOTICES.md` sections for both licences. The docs guide page credits John Hardy, Ken Stone, Jim
  Robertson (JMON, user-supplied) and Craig Jones, and links the sources.
- The About box shows no licences (the Southern Cross plan's D3 noted it). The GPL's "appropriate notice" is met by
  the readme and the notices file; an About-box **Licences** link for every bundled ROM is proposed as a small
  shared change in milestone (f) (D2).

---

## 6. Debugger and UI integration
- Breakpoints, stepping, history and reverse debugging come from the shared debug loop.
- Port breakpoints take the model's mask (`getIoPortMap().mask`), so a breakpoint on port 1 catches 9, 11h, ... on
  the TEC-1 and not on the TEC-1D.
- The disassembly names ports (`IN A,(0)` → KEYS) through the port map of the current model.
- The I/O Log document gains NMI rows (§3.7). The trainer I/O panel shows both latches, the lit digit, the speaker,
  port 0's bits, DA, NMI count and last NMI tact, the clock.
- The memory view names ROM, RAM, the monitor's variables and stack (from `monitors.ts`), the mirror, unmapped.
- ROM annotations: D10.

---

## 7. Open questions (RP §14) and how each is settled

| # | Question | Until settled | Settle by |
|---|---|---|---|
| Q1 | Undriven read value | FFh, with the D6 term | Measure a TEC-1D (a two-line program: `IN A,(5)` / display A); ask the TEC-1 group |
| Q2 | RC clock at a pot position | Discrete settings, labelled | Ask John Hardy; measure |
| Q3 | TEC-1F oscillator: switch or jumper, divided or not; its decoder width and extras | 4.000 MHz at the CPU; read the 1F schematic in milestone 0 | Ask Craig Jones |
| Q4 | MON-2 and JMON scan duty | Measured by the core in milestone (b) | Test |
| Q5 | `IN` from ports 1/2, `OUT` to 0 | Modelled from the schematic | Measure |
| Q6 | 74C923 debounce (1 µF), scan (100 nF), DA pulsing | Datasheet formula, steady DA | Datasheet; scope |
| Q10 | Which MON-1B shipped | JHL's (= MAME redump) | Ask John Hardy |
| Q11 | JMON and utilities licence; Ken Stone's consent to the GPL release of MON-2 and the sequencer | Not shipped; user file. MON-2 shipped under JHL's GPL. | Ask Jim Robertson; ask John Hardy to confirm for Ken Stone |
| Q12 | Speaker load and LED | The Southern Cross's filter | A recording from an owner |
| Q13 | The TEC-1D video | Not used | Watch; ask for recordings |

Q2, Q10 and Q11 fit one message to John Hardy; Q3 joins the open message to Craig Jones from
`dev/ai/southern-cross.md`; Q11 needs one to Jim Robertson. **Ask the project author before sending anything.**

---

## 8. Test strategy

**Harness** `test/harness/tec1/` (on the shared `test/harness/trainer/` helpers): `createTec1Session({ model,
monitor, clock })`, `bootToPrompt` (runs to the monitor's key loop), `runFrames`, `runTo`, `step`, `press`/`release`,
`peek`/`poke`, `ioLog()`, `nmiLog()`, `indicators()`, `displayText()` (decoded through the TEC-1 font, e.g.
`"0800 00"` with RAM zeroed), `audioEdges()`. Hardware tests in `test/tec1-hw/`, listed in `build/e2e-tests.ts`; the core-export
regex in `test/vitest.setup.ts` gains `tec1`.

| File | What it pins |
|---|---|
| `skeleton.test.ts` | Hand-assembled probes ending in `JR $`, per model: the memory map and the 16K mirror (`tec1`) or its absence (`tec1d`); ROM writes ignored; FFh from unmapped space; every port and its mirrors (mask 07h vs 0Fh), any upper byte; port 0's bits with and without Shift and the resistor; the D6 term on an undriven port; `IN` from 1/2 strobing the latch |
| `boot.test.ts` | Each bundled monitor reaches its key loop; MON-1 shows `0800` and the data byte; the two boot beeps appear as audio edges at the counted half-periods (13·C + 44 T, C = 0Ah then 20h) |
| `nmi.test.ts` | A key press raises exactly one NMI after the debounce; acceptance 11 T after the instruction boundary; MON-1's handler leaves the code in I and destroys A; `RET` leaves IFF1 as it was; MON-2 stores 08E0 and returns with `RETN`; Shift raises none; key-up raises none |
| `keypad.test.ts` | All 20 codes; rollover; AD, digits, +, −, GO in MON-1 and MON-2; Shift functions in MON-2; RESET |
| `timing.test.ts` | Distances between port writes equal the hand counts: MON-1's 238 T per digit and its lit time, the beep's half-period; the port event's tact inside `OUT (n),A`; the clock settings change T-states per frame, not the counts |
| `display-model.test.ts` | Each monitor's scan is steady at full brightness (the measured `IND_DUTY_REF`); a slow scan pulses; a stopped scan leaves one digit lit; the beep blanks the segments; a ghost from writing segments before clearing digits shows |
| `monitors.test.ts` | MON-1's demos from their key sequences (Invaders AD 0008 GO GO ...): an I/O pattern each, and the two tunes' note sequence as audio edges; MON-1A's sequencer drives ports 3 and 4 from 0800/0B00; JMON (when a user image is given to the test through an environment variable; skipped otherwise, never fetched in CI) reaches its loop and sees keys only with the resistor |
| `inject.test.ts` | Run for each monitor reaches the program with the state of a hand-driven start; placement errors and warnings |
| `magazine.test.ts` | TE11 p29 "Around the display" (the LED walks the top segments and HALTs); TE14 p10 "blank 2716" test; TE10 p71-73's first programs, typed in from the bytes the magazine prints |
| `rom-sources.test.ts`, `test/machines/tec1-rom-images.test.ts` | Every bundled image's CRC32 and SHA-1; the 2732 image is MON-2 + MON-1B |

Unit tests (no core): the port maps and masks, `codePlacement`, `monitors.ts` recipes, `Tec1KeyMappings`,
`tec1-menus`, the assembler model, `test/frontPanel/geometry.test.ts` (automatic for the new panel).

**Milestone 0's guard**: the whole Southern Cross suite (`test/sc-hw/`, `test/southernCross/`, the cross-core state,
journal, export-contract, history and debug-loop suites, the front-panel tests, the core size check) passes with no
golden or expectation changed.

The new core joins the cross-core suites (CPU contract, state determinism, `wasm-layout`, journal replay, export
contract, history, `debug-recording-cores`, `debug-loop-equivalence`, hardware specs, machine select, NewProject,
`klive-run-e2e`). The fast tier keeps one case per area; demo sweeps go to `E2E_SLOW_TESTS` if they exceed 20 s.
Pictures are pinned by hashes only after a check by eye, as for every core. Sound is checked by ear once per
monitor and pinned as edge timings, not as audio files.

---

## 9. Milestones and exit criteria

Each milestone ends with its focused tests, `npm run build:check`, `npm run lint:renderer` (from b) and
`npm run check:wasm-cpu-contract`. Plan steps carry no changeset; the commit that completes milestone (f) carries
one feature changeset for the machine (and milestone 0's refactor carries none: it changes no behaviour).

| Milestone | Content | Exit criteria | Effort |
|---|---|---|---|
| **0. Decisions, ROMs, trainer layer** | D1-D12 accepted. Re-read every magazine citation against the scan; read the TEC-1F and TEC-1D schematics for RESET's effect on the latches, the 1F's decoder and extras. Import the ROMs, the readme, the licence texts, the CRC test. **Extract the trainer layer (§4.1) from the Southern Cross.** | The Southern Cross suite passes unchanged; ROM test committed | 3-4 days |
| **(a) CPU, memory, ROM, MON-1 boots** | `tec1.c`, `tec1-board.c`, `tec1-memory.c`, `tec1-ports.c` (latches only, port 0 idle), build scripts, loader, host, factory, registration (`experimental`, model `tec1` only), harness | `skeleton` (memory and ports parts) and `boot` up to MON-1's key loop pass; the IDE steps MON-1 | 2 days |
| **(b) Display** | The latch tables, `tec1FrontPanel.ts` (mockup approved first), `IND_DUTY_REF` measured | `display-model`; `displayText() == "0800 00"` after boot; the panel is steady under MON-1 and flickers under a slow loop; screenshots and `klive run --screenshot` | 1.5 days |
| **(c) Keypad and NMI** | The shared 74C923 with the TEC-1 debounce, DA → NMI, port 0 assembly, Shift, the PC mapping, RESET; NMI rows in the I/O log | `keypad`, `nmi`; a person can enter and GO a program by mouse and keyboard | 2 days |
| **(d) Speaker and timing** | The speaker channel, the clock settings (§3.1), the frame per clock | `timing`; the boot beeps and both MON-1 tunes audible and at the counted half-periods | 1.5 days |
| **(e) Other monitors and revisions** | Models `tec1b`, `tec1d`, `tec1f`; the 2732 with MON SELECT; MON-1A, 1B, 2; SCM 1.8 TEC-1F; JMON and utilities from user files; expansion RAM; the run recipes and placement per monitor | `monitors`, `inject`, `magazine`, the rest of `skeleton`; each model boots each of its monitors | 3-4 days |
| **(f) Debugger and UI integration** | Port maps per model in breakpoints and the disassembly, the trainer I/O panel, Run/Debug/Inject/Export/HEX import, `.model TEC1`, the project template, menus, state files, history context, profile layout, CLI and headless, i18n, the docs guide page and assembler reference, a doc-shots recipe, the About-box licences link, `AGENTS.md` section, `dev/ai/tec-1.md`, the front-panel guide's lessons; drop `experimental` | All §8 tests and the cross-core suites; `npm run doc:build && npm run doc:check`; a book example runs from a Klive project on both the TEC-1 and the Southern Cross | 3-4 days |
| **(g) Later** | The DAT board (LCD, tape, port 3, JMON's stepper on INT), the 8x8 matrix, the music module, DA pulsing (Q6) | Each its own plan section | 1-3 days each |

Total for 0-f: about **13-17 days**. Milestone 0's refactor is the part that also pays back on any later
74C923 trainer.

---

## 10. Changes to shared code (all deliberate)
1. **The trainer layer** (§4.1): C modules under `src/emu/machines/common/wasm/trainer/`, TS bases under
   `src/emu/machines/trainer/` and `src/common/trainer/`, the trainer I/O panel, the shared harness helpers. The
   Southern Cross moves onto them with no behaviour change.
2. **The I/O log**: an NMI event kind (opt-in cores only; the Southern Cross never emits it).
3. **Port comments**: the registry's custom disassembler takes the port map of the current model instead of a
   constant.
4. **About box**: a Licences link listing every bundled ROM's notice (milestone f; benefits every machine).
5. Nothing changes for machines without a front panel.

---

## 11. Decisions to accept

| # | Decision | Recommendation |
|---|---|---|
| D1 | Provenance | Klive's own code from the research pack; MAME and wicked-tec1 for interface facts only |
| D2 | ROMs | Ship MON-1/1A/1B/2 (GPL, separate files, readme, licence text, source pointer) and SCM 1.8 TEC-1F (MIT); JMON and utilities as user files until Jim Robertson answers; About-box link in (f) |
| D3 | Ids and models | Machine `tec1`, models `tec1` (TEC-1/1A), `tec1b`, `tec1d` (1B Rev.1/1C/1D), `tec1f` (8K mode); `.model TEC1`; the 1F's 2K mode is `tec1d` |
| D4 | Frame | About 20 ms, a whole number of T-states per clock |
| D5 | Clock | Crystal 1,789,773 Hz default on `tec1b`/`tec1d`; RC settings 250 kHz / 500 kHz / 1 MHz / 2 MHz (1 MHz default on `tec1`, labelled an assumption); 4 MHz on `tec1f` (Q3) |
| D6 | Expansion | Socket at 1000h: empty or 2K RAM; 3800h: empty or the utilities ROM file |
| D7 | Display | The Southern Cross model with bit tables; `IND_DUTY_REF` from the lowest measured monitor duty |
| D8 | Keypad | Shared 74C923; DA → NMI on the rising edge; the 1 µF debounce from the datasheet formula; steady DA; the PC mapping of §5.5 |
| D9 | Run | Per-monitor recipe (address variable + key), keypad sequence as the fallback; placement per monitor |
| D10 | ROM annotations | Version 1 ships **none** for the GPL monitors: their only listings are GPL-annotated reconstructions, rule D4 forbids annotating from a published commented disassembly, and an exemption like SCM's would make the sidecar GPL. SCM 1.8 TEC-1F: import from its MIT listing with the Southern Cross's script (its D10(a)). Revisit MON-1 with John Hardy. **Changed 2026-12-19 by the project author:** MON-1 and MON-2 are annotated from scratch under rule D4 (the bytes and runs only, no listing opened; the sidecars stay Klive's own), MON-1A and 1B by `inherits`, all at level 2 (`dev/ai/rom-annotations/tec1-authoring-guide.md`). |
| D11 | I/O visibility | Shared I/O log, a per-model port map, NMI rows |
| D12 | Sharing | Separate TEC-1 core on a shared trainer layer extracted from the Southern Cross (§4.2); the Southern Cross's tests are the refactor's guard |
| D13 | Default model and monitor | **`tec1d` with the 2732 on MON-1B** (what TE shipped from issue 14 on, and what reproductions build today); `tec1` with MON-1 is one menu choice away. Alternative: `tec1` + MON-1 as the default, if the book starts from the 1983 board. |

---

## 12. Risks

| Risk | Effect | Mitigation |
|---|---|---|
| **JMON's licence** is contradictory (RP §15): a Google/AngularJS MIT file added by the repository owner, against Jim Robertson's 1989 "private use only" | Shipping it could infringe | Not shipped (D2); user file; ask Jim Robertson before any change |
| Ken Stone's MON-2 and sequencer were relicensed GPL by John Hardy's repository | A rights question if Ken Stone did not agree | Ask John Hardy to confirm (Q11); the images can be withdrawn by deleting files |
| The GPL obligations for bundled ROM images are misunderstood | Notice or source offer missing | The readme carries the licence text and the source URL and commit; the About-box link; the images are unchanged binaries whose source is public |
| Milestone 0's refactor changes the Southern Cross | A regression in a finished machine | Every Southern Cross test unchanged; state version bumped and called out if the layout moves; the refactor lands alone, before any TEC-1 code |
| Magazine OCR misread | A wrong number in code | Milestone 0 re-reads every citation against the scan; the ROM bytes win where they speak |
| No calibrated RC clock | A learner's timing on "the TEC-1" means nothing at RC speed | Crystal as the default; RC values labelled as settings, not facts |
| The 74C923's debounce and DA pulsing are assumed | Key timing differs from a board | One named constant; Q6; JMON's repeated reads tolerate a steady DA |
| Display constants tuned to one monitor | Another monitor dims | `IND_DUTY_REF` from the lowest measured duty; a test per monitor |
| The TEC-1F details are thin (Q3) | `tec1f` may be wrong in its extras | It is the last model in (e); Craig Jones's schematic and answers first |
| Test fixtures from magazines and community repos have unclear licences | Can't commit them | Commit only the bytes needed for a test, typed from the magazine with a citation, as other cores' fixtures do; community files fetched only when their licence allows |

---

## 13. As built

### Milestone 0 (2026-12-18)
- **C trainer modules** in `src/emu/machines/common/wasm/trainer/`: `mm74c923.c` (prefix `KPD_EXPORT_PREFIX`, debounce
  `KPD_DEBOUNCE_TACTS`, optional `KPD_ON_DA_CHANGED(da)` for the TEC-1's NMI), `latch-display.c` (`LDS_SEGMENT_BITS`,
  `LDS_DIGIT_BITS`, optional `LDS_EXTRA_LIGHTS`), `speaker-audio.c` (`SPK_*` macros). Each keeps its state in
  `kpd*`/`lds*`/`spk*` statics, one set per core. The Southern Cross's `sc-keypad.c`, `sc-display.c`, `sc-audio.c`
  are now thin wrappers that keep its export names. The one state-symbol rename is the volatile
  `scAudioHeardSamples` → `spkHeardSamples` in `build-sc-wasm.cjs`; the Southern Cross is unreleased, so no state
  version bump was needed, and every state, journal and history test passes unchanged.
- **TypeScript**: `src/emu/machines/trainer/trainerWasmLoader.ts` (compile once, instantiate, check exports, views)
  and `TrainerWasmMachine.ts` (registers, frame loop, debug loop, keystroke queue, audio, panel, I/O log, state,
  history, profile). `ScWasmHost.ts` was folded into the base instead of becoming a separate `TrainerWasmHost.ts`:
  the host/adapter split held no state of its own. The base calls the core's functions **without their prefix**
  through `runtime.core`, a view whose every name reads through `runtime.exports` at call time, because reverse
  debugging replaces `runtime.exports` with a journaling wrapper (`reverse/JournalingExports.ts`); a view bound at
  load time broke `journal-replay-determinism` until it did.
- **`trainer-clock.c`**, the shared placement module, the trainer I/O panel and the shared harness helpers are
  deferred to the milestones that first need them for the TEC-1 ((d), (e), (f) and (a)): extracting them before a
  second user exists would guess their shape.
- **ROMs**: `tec1-mon1.rom`, `tec1-mon1a.rom`, `tec1-mon1b.rom`, `tec1-mon2.rom`, `tec1-mon1b2.rom` (MON-2 low,
  MON-1B high, confirmed by TE14 p12: "the upper half of the chip is accessed and thus MON 1 program has been placed
  in the upper half"), `tec1-scm18-1f.rom` (8K, CRC32 b6d7c191), `tec1-roms-readme.txt`, `licences/GPL-3.0.txt`, a
  `THIRD_PARTY_NOTICES.md` section, `Tec1Roms.ts`, `test/machines/tec1-rom-images.test.ts`.
- **RESET and the latches**: TE10 p66 ties the 8212s' CLR to +5V, so RESET leaves both latches as they were (RP §5).
- Guard: the Southern Cross suite, the cross-core state, journal, history, debug-loop and CPU-contract suites pass with
  no expectation changed; `sc.wasm` is 166,561 bytes.

### Milestone (a), the skeleton (2026-12-18)

- **Core**: `src/emu/machines/tec1/wasm/tec1/` (`tec1.c`, `tec1-board.c`, `-memory.c`, `-ports.c`, `-keypad.c`,
  `-display.c`, `-audio.c`), built by `dev/scripts/build-tec1-wasm.cjs` (size gate `check-tec1-wasm-size.cjs`,
  220,000 bytes) to `tec1.wasm`, 191,497 bytes. The keypad, NMI, display and speaker modules are already in the
  core, since including the shared trainer modules costs little; their tests come with (b), (c) and (d) as planned.
  The memory map is **2K page tables** rebuilt on a board or MON SELECT change: the first build, a `switch` on the
  board inlined into every opcode, was 286 KB, over the gate.
- **Board profile** (`tec1SetBoard(model, socket, expRam, utilRom)`, applied at power-on): the 16K mirror on the
  TEC-1/1B, the port mask 07h (TEC-1, 1B) or 0Fh (1D, 1F), Shift, the JMON resistor and the 8K map of the 1F.
- **NMI**: DA's rising edge sets `cpu.sigNmi`; the shared Z80's `Z80_NMI_ACK_WAIT()` hook calls
  `tec1OnNmiAccepted()`, which clears it, counts it and logs an NMI row (`Z80_IO_LOG_EVENT_NMI`, flag bit 1, added to
  `z80-io-log.c`; the IDE's decoding comes with (c)).
- **TypeScript**: `Tec1WasmV2Machine` on `TrainerWasmMachine`, the loader, model info (four models, the TEC-1D
  default), `common/tec1/monitors.ts` (Run's recipe per monitor: MON-1/1A/1B wait at GETKEY 0131h and take the
  address at 0FF7h), the key codes, the port maps, the two panels (without and with Shift), key mappings, factory.
- **Placement**: the shared engine is `src/common/trainer/codePlacement.ts`; the Southern Cross's module now uses
  it unchanged in behaviour (a segment's problems rank ROM > no memory > monitor, as before), and
  `src/common/tec1/codePlacement.ts` holds the TEC-1's rules.
- **Harness**: the trainers' shared session is `test/harness/trainer/trainerSession.ts` (the Southern Cross's
  session now extends it); `test/harness/tec1/` adds the latches, `bootToPrompt` and MON-1's display buffer.
  `test/tec1-hw/skeleton.test.ts` (memory map, mirror, ROM writes, open bus, decode width, IN strobes) and
  `boot.test.ts` (MON-1, 1A, 1B and the 2732 reach GETKEY and show "0800 00") pass; the export contract
  (`exportContract.ts`, `ReadPort` pure) and the CPU contract know `tec1`.
- **Not registered yet**: the machine registry's entry pulls in the hardware specs, a project template and the
  machine-type lists, which (b) adds together with the entry (`experimental: true`). The renderer registry, the
  per-model front panel lookup (`getFrontPanel(id, modelId)`) and packaging (`wasm/tec1`) are in place.

### Milestone (b), the display (2026-12-18)

- **`IND_DUTY_REF` measured**: MON-1, 1A and 1B (and the 2732's MON-1B) light each digit 11.07 % of the time in
  their key loop, the same at 1 MHz and at the crystal; the reference is 0.10, under it, because at 250 kHz a
  frame of 5,000 T holds 3.26 passes and its duty falls to 10.2 % (milestone d). The rendered panel
  shows "0800 0.0." at full brightness: MON-1's data mode lights the two data digits' points.
- `test/tec1-hw/display-model.test.ts`: full brightness under each MON-1 monitor, the segment latch's wiring bit
  by bit, a static digit in both views, several digit bits at once, bits 6-7 off the display, fading, a
  10 Hz scan that flickers, and RESET leaving the latches.
- **Per-model panels**: `getFrontPanel(id, modelId)` with `MODEL_PANELS`; `EmulatorPanel` passes the model.
- **Registered, `experimental: true`**: the machine registry entry, the hardware sheet per model
  (`tec1Sheet`, texts `hardware.*.tec1*`), the TEC-1 in the New Project dialog's "other Z80" family, and the tests
  that listed every machine. The project template (`src/public/project-templates/tec1/default/`) needs
  `.model TEC1`, so that came forward from (f): `SpectrumModelType.TEC1 = 12`, origin 0800h, `VALID_MODELS`,
  the machine type `tec1`, completion. `test/tec1-hw/project-templates.test.ts` runs the template through Run's flow on
  the TEC-1 and the TEC-1D: C0FFEE on the lights, then a key restarts the monitor.
- **Not approved**: the panel's layout was not shown to the project author as a mockup before it was built (§5.5);
  it follows TE10 p66's keypad wiring and is easy to change in `tec1FrontPanel.ts`.

### Milestone (c), the keypad and the NMI (2026-12-18)

- The NMI handlers were read from the images, not only from the listings: MON-1/1A/1B `IN A,(0); AND 1Fh; LD I,A;
  RET`, MON-2 `PUSH AF; IN A,(0); LD (08E0h),A; POP AF; RETN` (it stores the whole port byte, Shift and /DA
  included), SCM 1.8's `RETI` at 0066h (it polls).
- `test/tec1-hw/nmi.test.ts`: one NMI per key one debounce after it goes down (10 ms, still the Q6 assumption),
  none for holding, release or Shift; taken at the next boundary in 11 T with the interrupted address pushed;
  MON-1's handler (I = code, A destroyed, IFF1 left clear); MON-2's (08E0h, A kept, IFF1 restored); a HALTed CPU
  woken by a key; the NMI's I/O log row.
- `test/tec1-hw/keypad.test.ts`: every code, rollover (two debounces after a release before a held key is taken),
  the JMON resistor's bit 6 on the TEC-1D and not the TEC-1, Shift's bit 5 on the 1B and later and nothing on the
  TEC-1, RESET keeping the latches, the PC keys; MON-1's data and address modes, + and -, and AD 0900 GO GO.
- **NMI rows in the I/O log**: `decodeIoLog` sets `event: "nmi"` from flag bit 1; the port map can name the NMI's
  source and what the row's byte is (`IoPortMap.nmi`); the I/O Log document shows the row as `NMI 0066` in
  italics, under every filter (`ui-theming-intent-and-lessons.md`). The TEC-1 is in `IO_LOG_MACHINES`.
- Port 0's bits 5 and 6 are named `/Shift` and `/DA`: both read low when active.

### Milestone (d), the speaker and timing (2026-12-18)

- The core confirms every hand count of the research pack: MON-1 lights a digit 170 T of a 238 T period, a pass is
  1,536 T; the boot beeps' half-periods are 13 * C + 44 T, 174 T for 160 halves and 460 T for 96; PLAYTONE selects
  every digit with blank segments. `test/tec1-hw/timing.test.ts` pins them, the frame per clock (5,000 T at
  250 kHz to 80,000 T at 4 MHz), the write's tact inside `OUT (n),A` (11), both MON-1 tunes and the audio samples.
- **The clock (D5)** is the configuration's `MC_TEC1_CLOCK`, set live from **Machine › Clock** (`tec1-menus.ts`): the
  speed control's 250 kHz, 500 kHz, 1 MHz and 2 MHz, the crystal, and 4 MHz on the TEC-1F. The menu saves it in the
  configuration and sends the machine `clock:<Hz>` (`executeCustomCommand`, new on `TrainerWasmMachine` with a
  default that does nothing); the core switches at the next frame boundary, so the frame stays 20 ms.
- **`IND_DUTY_REF` is 0.10**, not (b)'s 0.105: at 250 kHz a frame holds 3.26 scan passes, so one frame's duty falls
  to 10.2 %, and the display must stay steady at the slowest clock too.
- **Machine › Show the Display Latches** (`SETTING_EMU_TEC1_LATCH_VIEW`) and **I/O Log**, as on the Southern Cross.

### Milestone (e), the other monitors and revisions (2026-12-18)

- **Run recipes** for every monitor, read from the listings and proved against the keys a learner types
  (`test/tec1-hw/inject.test.ts`): MON-1 `AD addr GO GO` starts a program with SP 0FF0h, MON-1A and 1B 0FD0h (not
  0FF0h: they call it from deeper), MON-2 `AD addr GO` 08C0h, SCM 1.8 `AD addr GO 0` 3BFCh, JMON `AD addr AD GO`
  081Eh; Run reaches the program with the same SP. MON-2 keeps the address as four nibbles, so the recipe has an
  `addressFormat`.
- **MON SELECT** is the configuration's `MC_TEC1_MON_SELECT` and **Machine › MON SELECT: MON-1B**, shown when the
  2732 is fitted; the menu sends `monSelect:0|1` and, as on the board, the core takes it at the next RESET. Run
  follows the half the core is running (`GetMonSelect`), not the switch.
- **Machine › Monitor** lists the monitors the model's socket takes; **Load JMON ROM...** and **Load Utilities
  ROM...** take a 2K or 4K file (a 2732's lower half), saved in the configuration; **2K RAM in the Expansion
  Socket**. Each restarts the machine. The 2K socket's items are greyed out on the TEC-1F. No CRC check of JMON:
  there is no published image to check it against.
- **MON-1 drops about one key in 35**, on the real board too: GETKEY reads I (0138h) and, finding FFh, writes FFh
  again (0131h), so an NMI between the two loses its code. Found while typing TE10's programs; a test that types
  many keys presses again when MON-1 did not beep. Recorded in the harness README.
- Tests: `monitors.test.ts` (every model's monitors boot with their display; MON-1's built-in programs; MON-1A's
  sequencer on ports 3 and 4; MON-2's Shift insert and delete; MON SELECT at RESET; the utilities ROM at 3800h;
  JMON with and without the resistor, run when `TEC1_JMON` names an image), `inject.test.ts`, `magazine.test.ts`
  (TE11 p29 "Around the display", TE14 p10's blank-2716 test under MON-1 and MON-2, TE10 p71's WELCOME, TE10 p72's
  experiment 4), and the D6 term in `skeleton.test.ts`.
- The 1F's open questions (Q3) are unchanged: `tec1f` runs SCM 1.8 with 8K ROM and 8K RAM and nothing else.

### Milestone (f), the debugger and the IDE (2026-12-18)

- **Run, Debug, Inject** check the placement first (`tec1PlacementOptionsOf`: the monitor, the 2732's half when
  MON SELECT is off, the expansion RAM) and show the stack-area warning in yellow. **Export** writes Intel HEX
  (`tec1-code.ts`, the only format); **File › Open File...** and a drop run a `.hex` under the same rules.
- **Headless and CLI**: `klive run` builds and runs a TEC-1 project (`test/cli/fixtures/runtec1/`).
- **Debugger**: the history context (`tec1Context.ts`: the two latches and port 0), the profile layout
  (`layouts/tec1.ts`: 0000h-3FFFh by address, the first 2K ROM for every model), the state menus, the **TEC-1
  Ports** side panel, the per-model port map in the disassembly (the custom disassembler's context now carries
  `modelId`; breakpoints already used `getIoPortMap`). The cross-core suites run the TEC-1: debug-loop equivalence,
  debug recording, state determinism (a key mid-debounce with its NMI pending), journal replay.
- **ROMs**: every monitor is known by its CRC (`tec1-monitor`); the 2732's halves are the MON-2 and MON-1B images.
  SCM 1.8's TEC-1F build ships a sidecar imported from its MIT listing, at level 1 (D10); the GPL monitors none.
- **Docs**: the guide page "Using the TEC-1", the assembler reference "TEC-1 Development", `.model TEC1` in the
  pragmas, the machine-types table, the core's README, `dev/ai/tec-1.md`, the `AGENTS.md` section.
- `experimental` dropped.
- **Deferred:** the About-box licences link (the About box links no notices for any machine; the TEC-1's are in
  `THIRD_PARTY_NOTICES.md` and `tec1-roms-readme.txt`), a doc-shots recipe (the Southern Cross guide has no
  screenshots either), the panel layout's approval by the project author, the 13 synopses for SCM's TEC-1F level 2.

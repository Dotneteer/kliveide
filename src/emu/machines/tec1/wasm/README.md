# TEC-1 WASM Core

One C core runs the Talking Electronics TEC-1 and its revisions (`dev/plans/TEC1_PLAN.md`, decision D3: machine
`tec1`, models `tec1` (TEC-1 and 1A), `tec1b`, `tec1d` (1B Rev.1, 1C, 1D) and `tec1f` (the 1F in 8K mode)). It
builds to `dist/tec1.wasm` (`dev/scripts/build-tec1-wasm.cjs`, size gate `check-tec1-wasm-size.cjs`) and is
loaded by `Tec1WasmV2Loader.ts`; the TypeScript side is `../Tec1WasmV2Machine.ts`, on the trainers' shared base
`../../trainer/TrainerWasmMachine.ts`. The core includes the shared Z80 (`src/emu/z80/wasm/z80.c`) through its
`Z80_*` hooks. Every C name is prefixed `tec1`.

The hardware facts come from the research pack `dev/research/tec-1/README.md` (RP §n), which cites the magazine
scans, the schematics and the monitors' listings for each. The code is Klive's own (plan D1); MAME's driver was
read for interface facts only.

## Layout

- `tec1/tec1.c`: the translation unit: state, the `Z80_*` hook wiring, the NMI acknowledge, the frame loop, the
  exports, the shared debug loop, condition evaluator, history recorder, access profile and I/O log.
- `tec1/tec1-board.c`: the board profile as data (memory map, port mask, Shift, the JMON resistor, ROM socket,
  expansion RAM, utilities ROM, MON SELECT), set by `tec1SetBoard` and applied at power-on.
- `tec1/tec1-memory.c`: the memory map as 2K page tables, rebuilt when the board or MON SELECT changes (a
  `switch` on the board in every access made the core 286 KB, over the gate).
- `tec1/tec1-ports.c`: the decoder, port 0, the two latches, the open bus and its D6 term.
- `tec1/tec1-keypad.c`: the shared 74C923 (`../../common/wasm/trainer/mm74c923.c`) with the board's debounce and
  DA raising NMI.
- `tec1/tec1-display.c`: the latches' bit tables for the shared `../../common/wasm/trainer/latch-display.c` and the
  light model (`../../common/wasm/indicators.c`). Digit d (d = 0 the rightmost) segment s (a..g, dp) is light
  d * 8 + s, 0-47; there is no other light.
- `tec1/tec1-audio.c`: the speaker on port 1 bit 7, over the shared `../../common/wasm/trainer/speaker-audio.c`
  (one audio-mixer channel).

The trainer modules keep their state in statics named `kpd*`, `spk*` and `lds*`, one set per core; the Southern
Cross's core includes the same files.

## The hardware model

| Part | Model | Source |
|---|---|---|
| Clock | Crystal module 1,789,773 Hz (3.5795 MHz divided by two) on `tec1b`/`tec1d`; the RC speed control at 250 kHz, 500 kHz, 1 MHz (the `tec1` default, MAME's fixed value, an assumption) or 2 MHz; 4 MHz on `tec1f` (Q3). No wait states | RP §3; D5 |
| Frame | About 20 ms of machine time, a whole number of T-states: (clock + 25) / 50, from 5,000 T at 250 kHz to 80,000 T at 4 MHz (D4). A clock change (`tec1SetClockFrequency`) takes effect at the next frame boundary | D4, D5 |
| Memory, TEC-1 to 1D | ROM 0000-07FF (a 2716, or the half of a 2732 MON SELECT picks), RAM 0800-0FFF, the expansion socket 1000-17FF (nothing, or 2K of RAM, D6), the utilities ROM 3800-3FFF when the user loads one; nothing else | RP §4 |
| The 16K mirror | On `tec1` and `tec1b` A14 and A15 are not decoded: 4000-FFFF mirrors 0000-3FFF. From the 1B Rev.1 on nothing answers there | RP §4 |
| Memory, TEC-1F | ROM 0000-1FFF (8K), RAM 2000-3FFF (8K), nothing above | RP §4 |
| ROM writes | Ignored (the ROM's /OE is grounded: a bus clash with no lasting effect) | RP §4 |
| Open bus | FFh (Q1), except D6 where the JMON resistor drives it | RP §4, §6 |
| Decoder | A0-A2 with /IORQ, mask 07h (`tec1`, `tec1b`); A0-A3, mask 0Fh, from the 1B Rev.1 on (`tec1d`, `tec1f`, the latter an assumption, Q3). A8-A15 are not decoded; /RD and /WR are not decoder inputs, so an `IN` from 1 or 2 clocks the open bus into that latch (Q5) | RP §5 |
| Port 0 | IN: bits 0-4 the 74C923's code (the last key's, kept after release); bit 5 low while Shift is held (`tec1b` on; otherwise the 47k pull-up); bit 6 the open bus; bit 7 the open bus. Idle reads E0h | RP §5, §6 |
| D6 term | Where the JMON 4k7 resistor is fitted (`tec1d`, `tec1f`), D6 reads low while DA is high on **every** read of an undriven bit 6, any port (`tec1OpenBus`); JMON reads /DA at port 3 | RP §6 (TN-KBD note 3) |
| Port 1 | OUT: the digit latch: bits 0-5 the digits, bit 0 the rightmost; bit 6 nothing; bit 7 the speaker | RP §5, §9 |
| Port 2 | OUT: the segment latch: bit 0 a, 1 f, 2 g, 3 b, 4 dp, 5 c, 6 e, 7 d | RP §5 |
| Ports 3-7 | Nothing on the bare board: reads see the open bus, writes are lost (the I/O log still shows them) | RP §5 |
| RESET and the latches | RESET clears neither latch: the 8212s' CLR is tied to +5V | RP §5 (TE10 p66) |
| Keypad | 74C923; DA through an inverter to /NMI, so every accepted key raises one NMI; release raises none. Debounce 10 ms of the current clock, an **assumption** (Q6: 1 uF KBM, the datasheet read as about 10 ms); DA steady while held | RP §6, §8 |
| Speaker | Port 1 bit 7, one bit, the Southern Cross's DC-blocking filter (Q12) | RP §9 |
| Interrupts | NMI from the keypad only; INT is pulled up and nothing drives it | RP §8 |

## The NMI

The Z80's /NMI is edge-triggered: DA's rising edge sets `cpu.sigNmi`, and the CPU takes it at the end of the
current instruction as its own step, 11 T, pushing the interrupted address. The shared Z80's `Z80_NMI_ACK_WAIT()`
hook calls `tec1OnNmiAccepted`, which clears the edge, counts the NMI for the I/O panel (`tec1GetNmiCount`, the
last one's frame, T-state and PC) and writes an event row to the I/O log (`Z80_IO_LOG_EVENT_NMI`, port 0066h, the
byte the key's code). The row's PC is the interrupted address.

## The display

The light model integrates each segment's lit time per frame. `IND_DUTY_REF` is **0.10**: MON-1, 1A and 1B keep
each digit lit 11.07 % of the time in their key loop at any clock (170 T of a 238 T period per digit, 1,536 T a
pass, measured on the core and matching RP §7's hand count), but at 250 kHz a 5,000 T frame holds only 3.26
passes, so one frame's duty is 10.2 % to 13.6 %. The reference sits under the lowest, so MON-1's display is steady
at every clock (`test/tec1-hw/display-model.test.ts`, `timing.test.ts`).

## Resets

- `tec1HardReset` (power on): the board profile applied, every register reset, the RAM area zero-filled (the
  real contents are random), both latches cleared. The ROM area stays: the host uploads it.
- `tec1ResetLine` (the RESET key, /RESET while running): the CPU restarts at 0000h; the latches, the RAM, the
  encoder and the frame's timing go on. **MON SELECT takes effect here**, as the board says to flip the switch
  with RESET held (TE14 p9); `tec1SetMonSelect` only sets the target.
- `tec1Reset` (the IDE's soft reset): /RESET with the frame's timing restarted.

## ROM uploads

The store holds the ROM area at 0000-1FFF (the 2716 at 0000, the 2732 at 0000-0FFF with MON-2 low and MON-1B
high, the 1F's 8K) and the RAM area at 2000-3FFF. The user's utilities ROM is uploaded to store offset 1800h and
answers at 3800h (JMON calls 3800h when its first byte is C3h, RP §4). JMON itself is uploaded into the 2716's
place. Neither is shipped (plan D2).

## Debugger support

The shared access log and last-port record, the in-core debug loop, breakpoint conditions, the execution history
(context bytes: 0 the digit latch, 1 the segment latch, 2 port 0 as the CPU would read it) and the access profile
(a byte's offset is its CPU address with the 16K mirror folded).

The shared I/O log (`src/emu/z80/wasm/z80-io-log.c`, plan D11) is included with `Z80_IO_LOG`: every CPU port
access is recorded with the decoded port as the device, and every NMI as an event row. It is off until the host
switches it on, and everything it writes, the recorded PC (`tec1IoLogPc`) included, is volatile.

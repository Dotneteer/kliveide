# Southern Cross WASM Core

One C core runs the Southern Cross Computer, board 3.3 with the 74C923 keyboard encoder
(`dev/plans/SOUTHERN_CROSS_PLAN.md`, decision D2: machine `scross`, model `sc33`). It builds to
`dist/sc.wasm` (`dev/scripts/build-sc-wasm.cjs`) and is loaded by `ScWasmV2Loader.ts`; the TypeScript
side is `../ScWasmV2Machine.ts`, on the trainers' shared base `../../trainer/TrainerWasmMachine.ts`
(`dev/plans/TEC1_PLAN.md` §4). The core includes the
shared Z80 (`src/emu/z80/wasm/z80.c`) through its `Z80_*` hooks. Every C name is prefixed `sc`.

The hardware facts come from the research pack `dev/research/southern-cross/README.md` (RP §n), which
cites the schematics and the monitor source for each. The code is Klive's own (plan D1).

## Layout

- `sc/sc.c`: the translation unit: state, the `Z80_*` hook wiring, the frame loop, the exports, the
  shared debug loop, condition evaluator, history recorder and access profile.
- `sc/sc-memory.c`: the memory map.
- `sc/sc-ports.c`: the I/O decoder and the two latches.
- `sc/sc-keypad.c`: 86h as the CPU reads it, over the shared 74C923 model
  (`../../common/wasm/trainer/mm74c923.c`: debounce, rollover, DA) with the board's debounce constant.
- `sc/sc-display.c`: the latch bit tables (identity on this board) and the HALT light for the shared
  `../../common/wasm/trainer/latch-display.c`, which numbers the lights (digit d segment s = d*8+s, d = 0 the
  rightmost; HALT = 48) and tells the light model (`../../common/wasm/indicators.c`) what is lit.
- `sc/sc-audio.c`: the speaker on 85h bit 7, over the shared `../../common/wasm/trainer/speaker-audio.c` (one
  audio-mixer channel).

The trainer modules keep their state in statics named `kpd*`, `spk*` and `lds*`, one set per core, as
`indicators.c` does; the TEC-1's core includes the same files.

## The hardware model

| Part | Model | Source |
|---|---|---|
| Clock | 4.000 MHz, no wait states; the frame is 20 ms of machine time, 80,000 T (D4) | RP §3 |
| Memory | ROM 0000-1FFF, RAM 2000-3FFF, nothing at 4000-FFFF (no mirrors); open bus reads FFh (D9, Q2); writes to the ROM are ignored | RP §4 |
| Decoder | A7 = 1, A6 = 0: ports 80h-87h, mirrored across 80h-BFh at any upper byte; /RD and /WR are not decoded | RP §5 |
| 84h | the segment latch (a..g, dp = bits 0..7); an IN strobes it too and latches the open bus; /RESET does not clear it | RP §5 |
| 85h | the scan latch (bits 0-5 the digits, bit 0 the rightmost; bit 6 TX; bit 7 the speaker); an IN strobes it; /RESET clears it | RP §5 |
| 86h | the keypad buffer: bits 0-4 the key code, bit 5 DA, bit 6 pulled up, bit 7 RX (idle 1, Q7); a write stores nothing | RP §5-§6 |
| Interrupts | none: nothing on the board drives INT or NMI | RP §8 |

## Resets (D8)

- `scHardReset` (power on): every register reset, RAM 2000h-FFFFh zero-filled (the real contents are
  random), both latches cleared.
- `scReset` (the RESET key, /RESET): the CPU restarts at 0000h, the scan latch clears; the segment
  latch and the RAM keep their contents.

## Debugger support

The shared access log and last-port record (`cpuExports(..., { accessLog, lastPort })`), the in-core
debug loop, breakpoint conditions, the execution history (context bytes: 0 the segment latch, 1 the
scan latch, 2 the keypad buffer) and the access profile (the ROM and RAM backed, the empty space not).

The shared I/O log (`src/emu/z80/wasm/z80-io-log.c`, plan D12) is included with `Z80_IO_LOG`: `scCpuReadPort`
and `scCpuWritePort` record every access with the decoded device (`scDecodePort`, FFh for none). It is off
until the host switches it on, and everything it writes, the recorded PC (`scIoLogPc`) included, is volatile.


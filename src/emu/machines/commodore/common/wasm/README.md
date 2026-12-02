# The Commodore chips shared by the machines' cores

One C file per chip, included by each machine's translation unit (as `c64.c` includes them): a change here rebuilds
every Commodore core that includes the file, and none of the others.

| File | Chip | Used by | Notes |
|---|---|---|---|
| `cia6526.c` | MOS 6526 CIA | C64 (C128 later) | the C64 core's README, "The hardware model" |
| `sid.c` | MOS 6581/8580 SID, the digital part | C64 | the C64 core's README |
| `sid-analog.c` | the SID's analog part (stages A and B) | C64 | `dev/plans/commodore/SID_STAGE_A.md`, `SID_STAGE_B.md` |
| `sid-decimator.c` | the band-limiting to the host's rate | C64 | `SID_STAGE_A.md` A6 |
| `via6522.c` | MOS 6522 VIA | the 1541 (Phase 6), the VIC-20 later | below |

## The VIA 6522 (`via6522.c`; `dev/plans/commodore/DRIVE_1541.md` §3, step 6b)

Klive's own code from the data sheet's description as `dev/research/commodore/DRIVE_1541.md` §2 records it.

- **The cycle:** the CPU's access, then `via6522Tick`. A timer counts from the cycle after its high byte is
  written and flags on the step from 0 to $FFFF: a one-shot's flag reads set N + 2 cycles after the write (the data
  sheet's N + 1.5); a free-running T1 reloads from its latch in the cycle after the underflow, so its period is
  N + 2. T1 reloads in one-shot mode too but flags once per write of T1C-H; T2 never reloads and counts PB6's
  negative edges in pulse-counting mode. PB7 under T1 (ACR bit 7): low through a one-shot, toggling free-running.
- **Interrupts:** IFR bit 7 shows an enabled, set flag; the IRQ output follows `VIA_IRQ_DELAY` (1) cycle later.
  Flags clear by writing 1s to IFR and by the data sheet's side effects (T1C-L/T2C-L reads, T1C-H/T2C-H writes,
  port A through register 1 but not F, the SR), CA2/CB2 not in their independent modes.
- **Pins:** the machine gives the external levels (1 = high); a pin reads low when either side pulls it low. Port
  A reads its pins, port B its register on outputs and its pins on inputs; ACR bits 0-1 latch them at the active
  CA1/CB1 edge. CA2/CB2 handshake (low on the access, high at the CA1/CB1 edge), pulse (low for a cycle) and manual
  modes; CB2's act on a write of port B.
- **Shift register:** the eight modes; internal clocks drive CB1 (phi2: an edge a cycle; T2's rate: an edge at
  each time-out of T2's low byte), out modes put the MSB on CB2 at the falling edge, in modes take CB2 at the rising
  one; eight bits raise the flag except free-running mode 4.
- **The constants to settle** (DRIVE_1541.md R6) with the VICE `drive/viavarious`, `drive/interrupts` and later the
  VIC-20 `via_*` testprogs (step 6g): the IRQ delay, the shift rate under phi2, T2's pulse-mode flag point.
- **Tests:** `test/drive-hw/via6522.test.ts` on the bare test core `test/harness/via/via-bare.c`
  (`dev/scripts/build-via-bare-wasm.cjs`, test-only).

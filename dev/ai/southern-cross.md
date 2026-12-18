# Southern Cross - decisions, rules, as-built notes and open questions

The plan is `dev/plans/SOUTHERN_CROSS_PLAN.md` (milestones 0 and a-e implemented 2026-12-18; the add-ons of
milestone f get their own plans). The research pack is `dev/research/southern-cross/README.md`: every hardware
number Klive uses is cited there, from Craig R. S. Jones's repository at commit `68b5612`. The core's model is
`src/emu/machines/southernCross/wasm/README.md`; the shared display and keypad framework is
`dev/ai/front-panel-machines.md`. Read those before changing the machine.

## The machine

A Z80 trainer at 4 MHz: an 8K monitor (SCM 1.8, MIT) at 0000h-1FFFh, 8K of RAM at 2000h-3FFFh, FFh above.
Three ports decoded with mask C7h (each answers at eight addresses in 80h-BFh): 84h the segment latch, 85h
the digit, TX and speaker latch, 86h the 74C923 keypad buffer (bits 0-4 code, 5 DA, 6 pulled up, 7 RX).
No interrupt source. Six multiplexed seven-segment digits, a HALT LED, 20 keys and RESET. It backs the
examples of *Unraveling the Z80 CPU Programming*.

Machine id `scross`, model `sc33`, assembler model `SouthernCross` (`SpectrumModelTypes` 11).

## Decisions (D1-D12 as the plan recommended, D13 the author's)

- **D1 provenance.** Klive's own emulator code from the research pack. The MIT monitor ships unchanged with
  its notice (`src/public/roms/sc-roms-readme.txt`, `THIRD_PARTY_NOTICES.md`).
- **D2** `scross` / `sc33`, display name "Southern Cross".
- **D3** the project template ships `SCM18_Include.asm` (MIT text in its header), adapted: Klive has no
  `.BLOCK`, so the monitor's variables are `.EQU`s at the same addresses and `.ORG VARBLS` is commented out.
- **D4** the frame is 20 ms of machine time (80,000 T), not a hardware fact.
- **D5** SLOW is one assumed 100 kHz value (Q1), switched at the next frame boundary; the menu item is
  **Machine › SLOW Clock**.
- **D6** the display is lit-time integration with persistence (`indicators.c`); **Machine › Show the
  Display Latches** shows the latches as they are instead (`getIndicatorBuffer` defaults to the setting).
- **D7** the 74C923 model and the PC key mapping (`ScKeyMappings.ts`).
- **D8** hard reset zeroes RAM and both latches; RESET pulses /RESET (RAM and 84h kept). The IDE's Reset is
  the hard reset; there is no separate menu item for the RESET key (the panel and the PC mapping have it).
- **D9** FFh for undriven reads and for what an `IN` from 84h/85h latches; ROM writes ignored.
- **D10(a)** the monitor's annotations are imported from its own MIT listing, an exemption to rule D4 like
  the Z88's OZ (`dev/ai/rom-annotations/sc-authoring-guide.md`, `dev/scripts/import-scm-listing.cjs`).
- **D11** Run injects the code, writes ADRESS (3F3Bh) and presses Fn then 0 (GO) on the keypad model, from
  the monitor's key read SKEYIN (0478h, system call 9). The program starts with the state the real monitor
  gives it, and a `RET` returns to the monitor.
- **D12** the shared opt-in I/O log, the I/O Log document, the Southern Cross Ports panel, and the port map
  (`src/common/southernCross/portMap.ts`) for breakpoints and the disassembly.
- **D13** a front panel, not a screen (`dev/ai/front-panel-machines.md`).

## Rules for later work

- **Placement is one module**, `src/common/southernCross/codePlacement.ts`, shared by Run, Export (Intel
  HEX), the `.hex` import and the tests: code from 2000h; 3800h-3BFFh (the stack) is a warning; 3C00h up
  (the monitor's stack, buffer and variables), the ROM and 4000h up are refused.
- **Monitor landmarks come from the system-call table** (0100h), read by the harness's `systemCall(n)`,
  not from remembered addresses. SKEYIN is `systemCall(9)`; SCAND 5; SCANKEY 31.
- **The I/O log is opt-in per core**: `#define Z80_IO_LOG 1` and the three macros before including
  `src/emu/z80/wasm/z80-io-log.c`, its exports and volatile symbols from `dev/scripts/z80-io-log-exports.cjs`.
  Everything it writes is volatile (not machine state). The PC it records is a separate volatile
  (`scIoLogPc`), so recording cannot change what a replay sees.
- **A port breakpoint takes the machine's decoder mask** when it names none (`DebugSupport.defaultIoMask`,
  from `getIoPortMap().mask`): a breakpoint on 84h stops at BCh too, as the board answers there.
- **The packaged core folder is the source folder's name** (`wasm/southernCross`), as `klive run` finds it.
- **Timing claims are pinned by counting**, never estimated: `test/sc-hw/timing.test.ts` (SCAND, the beeps,
  MSDELAY 3997·B + 22 T, BITIME 25·HL + 104 T with carry clear, 25·HL + 79 T with carry set).

## As built (milestone e)

- Run, Debug, Inject and Export (Intel HEX); `.model SouthernCross`; the template builds, runs and shows
  `C0FFEE`; the headless runner and `klive run` know the machine.
- The I/O Log document (**Machine › I/O Log**, `show-io-log`): frame, T-state, PC, access, device, byte and
  the names of the set bits, with filters, record and clear. Machine-neutral; `IO_LOG_MACHINES` lists the
  cores that have the log.
- The Southern Cross Ports side panel (debug activity): both latches and when each was written, the lit
  digit, TX, speaker, the keypad buffer, the clock and SLOW.
- File › Open and drag-and-drop load `.hex`/`.ihx` on the Southern Cross through the placement rules and
  start them as Run does (`src/common/utils/intelHex.ts`, machine-neutral, stops at the EOF record). The
  board's `MULTI`, `MOVE3` and `3DIGIT` demos are test fixtures.
- Reverse debugging (`MF_REVERSE_DEBUG`), the history context (84h, 85h, 86h), the profile layout, state
  files and every cross-core suite include the machine.
- The monitor's annotations at level 2: 289 labels, every entry `source` except 13 `observed` synopses.

**Not done in (e):** the `SCMTest.asm` counter from the repository; an About-box licences link (D3 says a
separate change).

## Open questions (from the plan, §7)

| # | Question | Now |
|---|---|---|
| Q1 | SLOW's frequency | 100 kHz assumed, labelled in the docs |
| Q2 | Open-bus value | FFh |
| Q3 | Can the CPU write the AT28C64B in circuit? | Writes ignored |
| Q4 | 74C923 debounce | 5 ms (20,000 T) assumed |
| Q5 | Physical key layout | Four rows of five, from the board photo |
| Q6 | Real brightness and ghosting | The constants measured against the monitor's own scan |
| Q7 | RX with nothing connected | 1 (mark) |
| Q8 | Relay board circuit | Out of scope until (f) |
| Q9 | Credit for the TEC-1 MON-1 sound code | The readme keeps the source's credit line |

Q1, Q3, Q4, Q5 and Q9 are for Craig Jones, in one message. **Ask the project author before sending it.**

# TEC-1 - decisions, rules, as-built notes and open questions

The plan is `dev/plans/TEC1_PLAN.md` (milestones 0 and a-f implemented 2026-12-18; its §13 records each milestone
as built). The research pack is `dev/research/tec-1/README.md`: every hardware number Klive uses is cited there,
from the *Talking Electronics* scans (TE10-TE15), the schematics, the monitors' listings and the community notes.
The core's model is `src/emu/machines/tec1/wasm/README.md`; the shared display and keypad framework is
`dev/ai/front-panel-machines.md`; the machine shares its trainer layer with the Southern Cross
(`dev/ai/southern-cross.md`). Read those before changing the machine.

## The machine

The Talking Electronics Computer (1983) and its revisions to the TEC-1F: a Z80 on an RC speed control or a crystal
module, a 2K monitor ROM (or a 2732 holding two, or the 1F's 8K), 2K of RAM (8K on the 1F), two output latches
that multiplex six seven-segment digits (port 1 the digits and the speaker, port 2 the segments), and a 74C923
keypad encoder whose DA raises **NMI**: unlike the Southern Cross, a key interrupts the program. Ports decode A0-A2
(mask 07h) or, from the 1B Rev.1 on, A0-A3 (0Fh), at any upper byte.

Machine id `tec1`, assembler model `TEC1` (`SpectrumModelTypes` 12, default origin 0800h).

| Model | Board | Memory | Ports | Shift | JMON resistor | Default monitor, clock |
|---|---|---|---|---|---|---|
| `tec1` | TEC-1, 1A | 2K map, 16K mirror | 07h | no | no | MON-1, 1 MHz (assumed) |
| `tec1b` | TEC-1B | 2K map, 16K mirror | 07h | yes | no | MON-1B, crystal |
| `tec1d` | 1B Rev.1, 1C, 1D (the default model) | 2K map, no mirror | 0Fh | yes | yes | the 2732 on MON-1B, crystal |
| `tec1f` | TEC-1F in 8K mode | 8K ROM, 8K RAM | 0Fh (Q3) | yes | yes | SCM 1.8, 4 MHz |

## Monitors

| Id | Image | Socket | Models | Run: key loop, address, keys |
|---|---|---|---|---|
| `mon1`, `mon1a`, `mon1b` | `tec1-mon1*.rom` (GPL, John Hardy; 1A adds Ken Stone's sequencer at 05B0h) | 2716 | 1, 1B, 1D | GETKEY 0131h, 0FF7h, GO |
| `mon2` | `tec1-mon2.rom` (GPL; Ken Stone) | 2716 | 1, 1B, 1D | GETKEY 0360h, four nibbles at 08D8h, GO |
| `mon1b2` | `tec1-mon1b2.rom`: MON-2 low, MON-1B high (TE14 p12) | 2732 | 1, 1B, 1D | the half MON SELECT picked at the last RESET |
| `scm18` | `tec1-scm18-1f.rom` (MIT, Craig Jones) | 8K | 1F | SCANKEY 045Dh, ADRESS 3F3Bh, GO 0 (KEYCVT makes GO SCM's Fn) |
| `jmon` | the user's file (`MC_TEC1_JMON_FILE`) | 2716 | 1, 1B, 1D | key poll 06ADh, 082Eh, GO (keys only with the resistor) |

The recipes are data in `src/common/tec1/monitors.ts`, each read from its listing and proved against the keys a
learner types (`test/tec1-hw/inject.test.ts`). A started program has the SP its monitor leaves: 0FF0h under MON-1,
0FD0h under MON-1A and 1B, 08C0h under MON-2, 3BFCh under SCM, 081Eh under JMON.

## Decisions (D1-D13, as the plan recommended)

- **D1 provenance.** Klive's own code from the research pack. MAME's `tec1.cpp` (BSD-3) and wicked-tec1 are read
  for interface facts only. Colin Mitchell has not released the TEC design: Klive ships behaviour, no design file.
- **D2 ROMs.** MON-1, 1A, 1B and 2 ship unchanged as separate files under the GPL-3.0 John Hardy released them under
  (`src/public/roms/tec1-roms-readme.txt`, `licences/GPL-3.0.txt`, `THIRD_PARTY_NOTICES.md`); SCM 1.8's TEC-1F build
  under MIT. **JMON and the utilities ROM are never shipped, fetched or committed**: their licence record
  contradicts itself and Jim Robertson's 1989 notice allows private use only, so the user loads their own image
  (**Machine › Load JMON ROM...**, **Load Utilities ROM...**, 2K or 4K files).
- **D3** machine `tec1`, models `tec1`, `tec1b`, `tec1d`, `tec1f`; the 1F's 2K mode is `tec1d`.
- **D4** the frame is about 20 ms of machine time, a whole number of T-states per clock.
- **D5** the clock is a setting, **Machine › Clock**: the crystal (1,789,773 Hz), the speed control's 250 kHz,
  500 kHz, 1 MHz, 2 MHz, and 4 MHz on the 1F. Saved in `MC_TEC1_CLOCK`, sent as `clock:<Hz>`, switched at the next
  frame boundary.
- **D6** expansion: the socket at 1000h holds nothing or 2K of RAM (**Machine › 2K RAM in the Expansion Socket**);
  3800h holds nothing or the user's utilities ROM.
- **D7** the display is the Southern Cross's light model with the TEC-1's bit tables; `IND_DUTY_REF` 0.10, under
  the lowest frame duty of MON-1's scan at 250 kHz. **Machine › Show the Display Latches** shows the latches as
  they are.
- **D8** the shared 74C923; DA → NMI on the rising edge; a 10 ms debounce (Q6); DA steady; the PC mapping in
  `Tec1KeyMappings.ts`.
- **D9** Run injects the code, writes the monitor's address variable and presses its keys on the keypad model, from
  its key loop. Placement is per monitor.
- **D10** (changed 2026-12-19) every monitor Klive ships is annotated to level 2
  (`dev/ai/rom-annotations/tec1-authoring-guide.md`): MON-1 and MON-2 **from scratch under rule D4**, never from the
  GPL listings (their only listings are commented reconstructions), MON-1A and 1B by `inherits` from MON-1; SCM 1.8's
  TEC-1F build imported from its own MIT listing (`import-scm-listing.cjs --tec1f`), with Klive's synopses for the
  13 labels it leaves bare. Annotation work opens none of the files that quote the listings (this one included). Every monitor is in the annotation catalog and known by its CRC
  (`romIdentity.ts`, kind `tec1-monitor`); the 2732's halves are the MON-2 and MON-1B images.
- **D11** the shared I/O log with NMI event rows, a per-model port map (`src/common/tec1/portMap.ts`) for
  breakpoints (`getIoPortMap`) and the disassembly (the custom disassembler's context carries `modelId`). The
  **TEC-1 Ports** side panel (`Tec1IoPanel.tsx`, `getTec1IoState`) shows the latches, port 0, the NMIs, the mask,
  MON SELECT and the clock.
- **D12** a separate TEC-1 core on the trainer layer extracted from the Southern Cross
  (`src/emu/machines/common/wasm/trainer/`, `src/emu/machines/trainer/TrainerWasmMachine.ts`,
  `src/common/trainer/codePlacement.ts`); the Southern Cross's tests guard the extraction.
- **D13** the default is `tec1d` with the 2732 on MON-1B, what TE shipped from issue 14 on.

## Rules for later work

- **Placement is one module**, `src/common/tec1/codePlacement.ts`, keyed by monitor, shared by Run, Export, the
  `.hex` import and the tests. MON-1/1A/1B: 0800h-0FBFh, 0FC0h-0FCFh a warning, 0FD0h up refused. MON-2 and JMON:
  from 0900h. SCM: from 2000h, 3800h-3BFFh a warning, 3C00h up refused. The expansion RAM adds 1000h-17FFh.
- **MON SELECT** (`MC_TEC1_MON_SELECT`, `monSelect:0|1`) takes effect at the next RESET, as on the board; Run
  follows the half the core is running (`GetMonSelect`), not the switch.
- **A new monitor fact comes from its listing and is proved on the core**, not remembered: run the ROM in the
  harness, then cite the listing's line.
- **MON-1 drops about one key in 35**, on the real board too: GETKEY reads I at 0138h and, finding FFh, writes FFh
  again at 0131h-0133h, so an NMI between the two loses its code. A test that types many keys presses again when
  MON-1 did not beep (`test/tec1-hw/magazine.test.ts`).
- **Timing claims are pinned by counting** (`test/tec1-hw/timing.test.ts`): MON-1's scan (238 T per digit, 170 T
  lit, 1,536 T a pass), the beeps (13 * C + 44 T per half-period), the tunes, the frame per clock.
- **The packaged core folder is the source folder's name** (`wasm/tec1`), as `klive run` finds it.
- **Outside contact**: do not write to John Hardy, Jim Robertson or Craig Jones without the project author's OK.

## Testing

- The harness is `test/harness/tec1/` (read its README): `createTec1Session({ model, monitor, clock, expansionRam,
  monSelect, config })` on the real core and ROMs, `bootToPrompt`, `keysIn("AD 0 9 0 0 GO")`, `litText()` for what
  the panel shows under any monitor, the latches, port 0, `halted`. It extends the trainers' shared session.
- Hardware tests are `test/tec1-hw/` (the `e2e-cores` tier): skeleton, boot, display model, keypad, NMI, timing,
  monitors, inject, magazine (TE10, TE11, TE14 programs typed in from the scans), project templates.
- **JMON tests run only when `TEC1_JMON` names an image** (`TEC1_JMON=/path/jmon.bin npm test -- test/tec1-hw`) and
  are skipped otherwise; a utilities ROM is made up by the test.

## Open questions (plan §7, RP §14)

| # | Question | Now |
|---|---|---|
| Q1 | Undriven read value | FFh, with the D6 term where the resistor is fitted |
| Q2 | RC clock at a pot position; the `tec1` default | Discrete settings; **1 MHz is MAME's fixed value, an assumption** |
| Q3 | TEC-1F: oscillator divided or not, switch or jumper; its decoder width and extras | 4.000 MHz at the CPU, mask 0Fh, nothing else modelled |
| Q5 | `IN` from ports 1/2, `OUT` to 0 | Modelled from the schematic (the latch takes the open bus) |
| Q6 | 74C923 debounce with 1 uF; DA pulsing with the scan | **10 ms assumed**, DA steady |
| Q10 | Which MON-1B shipped | JHL's (= MAME's redump) |
| Q11 | JMON's licence; Ken Stone's consent to MON-2's GPL release | JMON not shipped; MON-2 shipped under JHL's GPL |
| Q12 | Speaker load and LED | The Southern Cross's filter |

**Not approved yet:** the front panel's layout (`tec1FrontPanel.ts`) was built from TE10 p66's keypad wiring
without a mockup shown to the project author first (plan §5.5).

Q2, Q10 and Q11 fit one message to John Hardy; Q3 joins the open message to Craig Jones in
`dev/ai/southern-cross.md`; Q11 needs one to Jim Robertson. **Ask the project author before sending anything.**

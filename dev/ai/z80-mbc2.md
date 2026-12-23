# Z80-MBC2 - decisions, rules, as-built notes and open questions

The plan is `dev/plans/Z80_MBC2_PLAN.md` (its §9 records each milestone as built). The research pack is
`dev/research/z80-mbc2/README.md` (RP): every hardware and firmware number Klive uses is cited there, from one commit
of the designer's repository. The core's model is `src/emu/machines/mbc2/wasm/README.md`. Read those before changing the
machine. **Do not add a hardware fact without a citation in RP.**

## The machine

Fabio Defabis's board A040618 (2018) with the firmware **IOS** S220718-R290823: a Z80 at 4 or 8 MHz, 128K of RAM in
four 32K banks, no ROM, and an ATmega32A that loads the program, starts the Z80 and serves everything outside the RAM
behind **two ports** (only A0 is decoded): `OUT (1)` stores an operation's number, port 0 carries its data, `IN (1)`
takes a received character. Its screen and keyboard are a serial terminal.

Machine id `mbc2`, one model, assembler model `Z80MBC2` (`SpectrumModelTypes` 14, default origin 0000h). It extends
`Z80BoardWasmMachine` (`src/emu/machines/z80board/`), the layer under the trainers' `TrainerWasmMachine`; it has no front
panel.

## Decisions (D1-D13, accepted 2026-12-22)

- **D1 provenance.** Klive's own code from RP. IOS (GPL) is read for interface facts only: no code, comment or message
  text of it is in Klive. No other Z80-MBC2 emulator is read for design; they may be run as oracles.
- **D2: nothing of the board's software ships**, is committed, or is fetched in CI: the SD image mixes GPL, Microsoft,
  Borland and non-commercial works. The user picks a folder. `npm run mbc2-sd:fetch` puts the image into
  `.local/z80-mbc2/` for local tests. Klive's own Intel HEX loader stands in for iLoad.
- **D3** ids. **D4** IOS is modelled as a device; no AVR is emulated.
- **D5** what the board keeps in its EEPROM (boot mode, clock, Disk Set, Autoexec, speed) is machine configuration,
  changed by the terminal's boot menu and by the Machine menu alike; it takes effect at the next RESET.
- **D6** the terminal is a VT100 **in the core** (`common/wasm/vt-terminal.c`), 80 x 24 or the uTerm's 80 x 30, so it is
  in state files, history and step back. **D7** the keyboard sends characters (`keyboardMode: "characters"`).
- **D8** service times are one table of assumed constants (Q2); only the wait for the transmit buffer is modelled.
- **D9** the line waits for a full receive buffer by default; the board's loss is a setting.
- **D10, D11 Run**: IOS boots the program itself (a Klive-only boot source), anywhere in the 64K, `JP` at 0000h for an
  entry elsewhere. **Machine › Run Programs** can run it under CP/M 2.2 instead (below).
- **D12** the lights and keys are a strip under the screen. **D13** the card is a folder, written in place.

## Run under CP/M 2.2

`MC_MBC2_RUN = "cpm"`. The program is `KLIVE.COM` on **a disk P: that exists only in the emulator process**
(`mbc2ProgramDisk`, `withProgramDisk` in `Mbc2Card.ts`: file number 2015, disk 15 of Set 0, answered before the card is
asked). The core's `mbc2CpmProgram` makes IOS boot Disk Set 0 whatever is kept and hides Autoexec from SYSFLAGS; a bare
Run or a choice in the boot menu clears it. The flow waits for `A>` at the cursor's line **and** IOS waiting for a key
(`WaitFor` step, `CodeInjectionFlow.ts`), types `P:KLIVE`, and stops at 0100h. The rules (0100h-D1FFh, entry 0100h) are
`mbc2ComImage` in `src/common/mbc2/codePlacement.ts`, shared with the `.com` export. **No file of the user's card is
written**, and `test/mbc2-hw/run-cpm.test.ts` checks it. `klive run` has no card and refuses this setting.

## The debugger

- **Operations, not ports.** `src/common/mbc2/iosOperations.ts` is the one table; the I/O log, the disassembly and the
  panel read it, and `ios.test.ts` checks it against the core. An `IoPortMap` with `operations` names a log row by its
  **device** number instead of its port. A machine with one port and many functions uses the same.
- **A sector is one row** (`Z80_IO_LOG_EVENT_BLOCK`) unless **Each byte** is on; eight sectors of bytes would push
  everything else out of the 4096-row ring.
- **"Stop at SELDISK"** is a port breakpoint on 01h with the condition `VAL == 9`; no new breakpoint kind.
- Partitions `0`, `1`, `2` (0000h-7FFFh) and `C`. A breakpoint may belong to one.
- While IOS holds the Z80, `getCpuState()` carries `inReset`, and the CPU panel shows unknown values, not stale ones.
- Error 19 with no disk used is right: it is IOS's value after RESET (RP §6.3).

## Rules and traps

- **A card request is raised at an `OUT` and answered before the next instruction** (RP §6.4): `mbc2HostWaiting` stops
  the frame, the answer goes through the journal, and a replay never asks the card. An `IN` that finds no sector is a bug.
- **The emulator sends the main process a number, never a path**; main finds the name in the folder without regard to case
  and refuses anything outside. A file is never created, extended or renamed.
- **Changing the card closes the open file.** A program started by Run on the bare board finds no card mounted and does
  SDMOUNT itself.
- **A disk on the card is edited only while the machine is stopped** (File Manager, Disk Explorer, `disk`): CP/M keeps the
  directory in memory.
- **A character sent on an idle line starts at some moment of the next 20 ms**, from a sequence in the machine's state;
  always at a frame's edge, it met Systick in Fuzix's critical window and crashed it.
- **The clock module follows the host's clock at RESET** and machine time after that, so replays agree.
- **Anything only the I/O log uses is volatile** (`mbc2IoLogEachByte`): a debug run and a fast frame must leave the same
  state.
- **Time without an instruction still needs a history record.** The steps in reset had none, so every key of the boot menu
  shared one position and a replay pressed them all at once. A new wait in the core records its steps or runs none.
- **What is printed leaves the core through three calls** (`GetPrinterPending`, `GetPrinterByte`, both without effect, and
  `SetPrinterTaken`, journaled), so an idle printer puts nothing in the journal. The controller appends it to
  `mbc2-printer.txt` after a frame, and never while a replay runs. After a step back, running on prints again from there.
- **The printer listens to the pins, not to WRSPP**: a falling STROBE prints, so a program that drives the expander itself
  prints too. It is always ready (C9h). With no adapter GETSPP gives F9h, and CP/M's `LST:` waits for ever, as on the board.
- **The expander's panel** (`Mbc2GpioPanel.tsx`) lives in the board strip's tool area: the registry finds one tool per
  machine. Its switches are the core's state (`GetGpioDriven`), so state files and Step Back carry them.
- An operation that a handler interrupts is lost, as on the board: programs wrap each in `DI`/`EI`.
- The `.dsk` extension is +3DOS's too; `cpmfs.ts` is recognised by size and directory (`dev/ai/file-manager.md`).

## Testing

- The harness `test/harness/mbc2/` (`createMbc2Session`, `boot`, `bootSource`, `text`, `waitForText`, `type`,
  `Mbc2MemoryCard`, `patternDisk`); hardware tests in `test/mbc2-hw/`. In CI everything runs on Klive's own programs and
  in-memory cards. `software`, `cpm-files` and the CP/M part of `run-cpm` **skip without `.local/z80-mbc2/sd`: run them
  locally** before a change to IOS, the disks or the line is done.
- `dev/scripts/mbc2-ide-check.cjs` checks the running IDE. The application menu belongs to the focused window, so do not
  use the computer while it runs.
- The guide's pictures come from `dev/scripts/doc-shots/recipes/guides-mbc2.cjs`; none shows third-party software.

## Open questions

Q1 (a receive buffer of 64 or 128 bytes), Q2 (IOS's service times), Q3 (the transmit buffer's size), Q5 (IM 2's
vector) need a board: the Intel HEX test program in `dev/research/z80-mbc2/board-test/` (its README says how to run it and
what to do with the results), for an owner found through the author in the Z80-MBC2 user group. No results yet. Q4 (24 or 30 lines) is settled as 24 with a setting. Q6 (the terms of the UCSD, Collapse OS
and Fuzix images) matters only if Klive should ever ship them. **Ask the project author before sending anything.**

# Z80-MBC2 on the WASM Core — Implementation Plan

**Status:** In progress on branch `z80-mbc2`: milestones (a) to (g) are built; (h) waits for its own decisions. The project author accepted every recommendation of §11 (D1-D13) on
2026-12-22; the questions of §7 that need a board go to the Z80-MBC2 user group through the author.
**Input:** the research pack `dev/research/z80-mbc2/README.md`, cited here as **RP §n**. Every hardware number in this
plan comes from it, or is an open question (§7).

**Why this machine.** The Southern Cross, the TEC-1 and the TEC-1G teach the Z80 through a keypad and digits. The
Z80-MBC2 (Fabio Defabis, "Just4Fun", 2018) is the next step for the same reader of *Unraveling the Z80 CPU
Programming*: still a board one can build from four chips (RP §2), but one that runs CP/M. It shows what the trainers
cannot: a machine that is all RAM, bank switching, interrupts with two sources, disks, and an operating system. Banks,
interrupts and disks are all driven through two ports, so a learner can follow them in the I/O log.

**What is different from the trainers.** The plan has the trainers' shape: provenance, research pack, a shared layer,
milestones with exit criteria. The machine does not:

| | TEC-1, TEC-1G, Southern Cross | Z80-MBC2 |
|---|---|---|
| Display | digits, LEDs, an LCD on a front panel | **none**: a serial terminal |
| Keys | a keypad on the panel | **none**: the terminal's keyboard; two buttons |
| Program start | a monitor ROM | **no ROM**: a microcontroller loads RAM and releases the Z80 |
| I/O | TTL on several ports | two ports in front of a microcontroller's firmware |
| Storage | none, or a card at SPI level | disk **files** on an SD card, served a sector at a time |

So the front-panel framework does not fit, the 74C923, the latches and the speaker are not used, and two parts are
new: a **terminal** that is the machine's screen, and a model of the **firmware** (IOS) as a device.

---

## 0. Ground rules

### 0.1 Provenance (decision D1)
- The emulator is **Klive's own code**, written from the research pack. IOS (GPL-3.0) is read for interface facts
  only: opcode numbers, bit positions, limits, the order of effects. No code, comment or message text is copied or
  translated into Klive. Klive's boot menu has the board's choices and keys, in Klive's own words.
- The firmware is **modelled, not run**: no AVR emulation (D4).
- No other Z80-MBC2 emulator (`ivanizag/z80-mbc2-emu`, `GmEsoft/Z80-MBC2_VGA32`, both GPL-3.0) is read for design.
  They may be run as oracles, recording observed results.
- The terminal is written from the VT100's published behaviour; the uTerm's GPL firmware is read for the list of
  sequences only (RP §11).

### 0.2 What Klive ships (decision D2)
**Nothing of the project's software, and no third-party software at all.** RP §14 has the record: the SD image mixes
GPL code with Microsoft, Borland and non-commercial works, and iLoad's own source names two origins without a licence.

| Need | Plan |
|---|---|
| The SD image (Basic, Forth, CP/M, ...) | **The user's folder.** The docs link the designer's download; the user unzips it and picks the folder in **Machine › SD Card** |
| iLoad (boot mode 5; works without a card) | **Klive's own Intel HEX loader**, Z80 source in the repository, same address range and rules (RP §8), its image pinned by a test, as the SAM Coupé's boot loader (`src/public/sam/sam-klive-boot.asm`) and the Enterprise's `FILE:` ROM are |
| The terminal's font | **Klive's own** 8x16 font, drawn as text in `src/emu/machines/common/wasm/vt-font.txt`, line drawing included (built in (b); the plan's candidate had been Spleen) |
| A machine that does something out of the box | Run (§3.6) needs no card: a project's program starts by itself. A Klive-made CP/M card is milestone (h) |

### 0.3 Rules carried over
`src/emu/z80/wasm/README.md` and `dev/ai/wasm-core-debug.md`: the `Z80_*` hooks before `#include "z80.c"`, static
allocation, no per-instruction call into JavaScript, the core decides *whether* to stop and TypeScript *what a stop
means*, anything a debug run writes and a fast frame does not is volatile. Texts through `t()`. **Do not add a
hardware fact without a citation. Ask the project author before writing to Fabio Defabis or posting to the user
group.**

### 0.4 Read before working on this
The research pack; `dev/ai/tec-1g.md` (the SD card's host requests, the serial schedule, the traps);
`src/emu/machines/tec1g/wasm/README.md`; `dev/ai/i18n-guide.md`; `dev/ai/ui-theming-intent-and-lessons.md` (before the
terminal and the board strip); `dev/ai/file-manager.md` (milestone e).

---

## 1. Goals and non-goals

### Goals (version 1)
- The board A040618 with IOS S220718-R290823, as machine `mbc2`: 4 and 8 MHz, 128K in the board's banks, every
  operation of RP §5, both interrupts, the boot menu and the settings the board keeps.
- A terminal as the machine's screen: VT100 behaviour, the PC keyboard by **character**, paste, text file sending.
- Disks: a folder with the designer's SD files boots Basic, Forth, CP/M 2.2, QP/M, CP/M 3, UCSD Pascal, Collapse OS
  and Fuzix; writes go to the disk files.
- Klive code: **Run**, **Debug** and **Inject** on the bare board without a card, then as a CP/M program; exports a
  real board takes (Intel HEX for iLoad, `AUTOBOOT.BIN`).
- The debugger throughout: banks named, IOS operations named in the I/O log, breakpoints on them, history, reverse
  debugging over disk writes.

### Non-goals for version 1
IOS-LITE, the 20 MHz overclock, ATmega1284 builds, firmware forks, exact IOS service times (Q2), an emulated FAT card
image (milestone h), a source debugger for the CP/M tools' own output, sound (the board has none).

---

## 2. The machine

### 2.1 Block diagram (RP §3-§7)

```
                16 MHz                                    serial 600-115200 baud, no handshake
                  │                                     ┌───────────────────────────────► TERMINAL (screen + keyboard)
          ┌───────▼────────┐  CLK 4/8 MHz, /RESET       │
  RESET ─►│   ATmega32A    ├────────────────► Z80       │ TX, RX
  USER  ─►│   firmware IOS │  /INT (Rx, Systick)        │
          │                ◄────────────────  /NMI = +5V (never)
          │  EEPROM:       │  D0-D7, A0, /RD, /WR       ├── SD: FAT, files DSxNyy.DSK, *.BIN
          │  boot mode,    │                            ├── I2C: DS3231 RTC, MCP23017 GPIO (→ printer)
          │  clock, set... ├────────────────────────────┴── USER LED
          └───┬────────▲───┘
     BANK0/1  │        │ /WAIT flip-flop: every IN, OUT and interrupt acknowledge stops the Z80 here
              ▼        │
        128K RAM     /IORQ
  8000-FFFF  common (physical bank 1)
  0000-7FFF  OS bank 0, 1 or 2 (physical 0, 2, 3)
```

### 2.2 The two ports (RP §5.1)

| Port (A0 only) | OUT | IN |
|---|---|---|
| even, "0" | give a byte to the stored operation | take a byte from the stored operation |
| odd, "1" | store the operation's number | a received character, FFh if none |

RP §5.2-5.3 define 18 write and 11 read operations; FFh is "no operation" in both directions.

---

## 3. The design problems

### 3.1 The screen is a terminal (decision D6)
A new shared C module, **`src/emu/machines/common/wasm/vt-terminal.c`** (prefix macros like `hd44780.c`), **in the
core**: the cell grid, the attributes, the cursor, the scrolling region, the escape-sequence parser and the picture.

- *Why in the core:* the terminal's state is then in state files, in history and in reverse debugging; a step back
  takes characters off the screen. The picture is an ordinary pixel buffer, so the canvas, `klive run --screenshot`,
  recording and the harness work with no new code. A terminal drawn by React would need all of that again.
- 8x16 cells: **80 x 24** (640 x 384, a VT100; the default) or **80 x 30** (640 x 480, the uTerm). CP/M programs are
  mostly set up for 24 lines (Q4).
- The uTerm profile leaves device-status requests unanswered; the VT100 profile answers them (RP §11).
- Sequences: cursor movement and addressing, erase, insert and delete, scroll region, index and reverse index, save
  and restore, SGR (bold, underline, blink, inverse), the line-drawing set, autowrap with the VT100's delayed wrap,
  tab stops, origin mode. Unknown sequences are swallowed and counted.
- The picture is redrawn from dirty cells at frame end; the pixel buffer is volatile. Colours: green, amber or white
  on black, a device surface that does not follow the theme.
- RESET on the board clears the terminal, as it resets the uTerm (RP §8).

The IDE's **Serial Terminal** document stays available for the machine (`SERIAL_MACHINES`): it is a second reader of
the same bytes, with its own scrollback and file sending. Neither takes characters away from the other.

### 3.2 The keyboard sends characters, not keys (decision D7)
Every Klive machine so far maps `KeyboardEvent.code`, a key position, to a key matrix (`useEmulatorKeyboard.ts`). A
terminal needs what the user **typed**, on any host layout. A machine may now declare `keyboardMode: "characters"`;
the hook then passes `KeyboardEvent.key` to the machine:
- a printable ASCII character → its code; Ctrl+letter → 01h-1Ah; Enter → 0Dh; Backspace → 08h (7Fh as a setting);
  arrows and function keys → the VT100's sequences; host auto-repeat is accepted, as a terminal repeats.
- A character outside ASCII is dropped. Meta combinations stay the host's. A key bound to a joystick is not consulted.
- Characters enter the **line** (§3.4), the one path for typing, paste, file sending, Run's typing and the harness,
  and a journaled one, so replays are exact.

There is no keyboard split: `machineHasKeyboard` returns false.

### 3.3 IOS as a device, and why a sector never blocks an instruction (decisions D4, D8)
**`mbc2-ios.c`** holds the stored opcode, the byte counter and each operation's state, exactly as RP §5-§7 describe,
quirks included: the opcode falling back to FFh, SELTRACK and SELSECT overwriting a SELDISK error, WRITESECT's opcode
staying after an error, a SERIAL RX read withdrawing a Systick interrupt. Each quirk is one named branch with a test.

The hard part is the card. It is on the host, behind asynchronous messages, and a WASM core cannot pause in the middle
of an instruction. The TEC-1G's card does not have this problem, since an SPI card may answer "busy". Here READSECT's
first `IN` **must return data at once**. RP §6.4 solves it: **every card request is known at an `OUT`.**

| Request | Raised by | Needed by |
|---|---|---|
| read a sector | `OUT (1),86h` | the first `IN A,(0)`, a later instruction |
| mount | `OUT (1),87h` | the following `IN` |
| open a disk | SELDISK's data byte | ERRDISK or READSECT, later |
| write a sector | WRITESECT's 512th byte | whatever comes next |

So the core finishes the `OUT`, stops its frame (`mbc2HostWaiting()`, also `Z80_DEBUG_LOOP_STOP`), and the machine's
frame command is answered before the next instruction, as the TEC-1G's (`cards/tec1gSdCard.ts`) and the Enterprise's
`FILE:` (`epHostFsState`) are. Emulated time does not move while the host works.
- A repeating block instruction (`OTIR`) stops between two of its repeats, which the shared loop allows.
- A program that stores 86h and never reads costs one needless host read and shows nothing. A failed early read keeps
  its error until the first `IN`, when the board would find it.
- To keep IPC cheap the emulator process reads a **track** (16K) at a time and keeps it until a write or a remount.

**Service time (D8).** The Z80 is stopped for every I/O, on the board for a time nobody has published (Q2). Klive
charges a **named constant per kind of operation**, in microseconds converted at the current clock, in one table
marked as an assumption. It is applied in `Z80_READ_PORT`, `Z80_WRITE_PORT` and `Z80_INT_ACK`. One effect is modelled
exactly: SERIAL TX waits until the transmit buffer has room at the line's speed. The longest such wait, one character
at 600 baud (16.7 ms), is shorter than a frame (20 ms), so a frame overruns by less than one frame; `timing.test.ts`
pins this case.

### 3.4 The serial line (decision D9)
**`mbc2-serial.c`**, at byte level: IOS has a real UART, so the bit-banged module (`bitbang-serial.c`) is not used. A
byte takes 10 bit times (8-N-1) each way, on the core's free-running T-state clock.
- Transmit: IOS's buffer (63 free bytes when idle, Q3) → the line → the terminal and the IDE's reader.
- Receive: the host's queue → the line → IOS's buffer (128 bytes by default, 64 as a setting, Q1).
- **Flow control is a Klive setting.** *Paced*, the default: the line waits while the buffer is full, so a paste or an
  Intel HEX file never loses a character. *None, as the board*: characters are lost and counted in the IOS panel, so a
  learner can see why the manual asks for a delay after each line.
- Received characters do nothing until the CPU or a frame reaches their time; nothing the IDE reads may move the
  schedule (the TEC-1G's rule).

### 3.5 The boot (decision D5)
While IOS loads, the Z80 is in reset but the terminal, the lights and the keys are alive. **`mbc2-boot.c`** is a small
state machine that runs instead of the CPU inside the frame: banner, menu, load, release. The Z80 executes nothing, so
a debugger step in this state runs a frame and stays paused.
- The boot file is asked for as one host request, with the board's error messages and retry on a key.
- The kept settings (boot mode, Autoexec, clock, Disk Set, speed) are **machine configuration**, so the menu on the
  terminal and Klive's **Machine** menu change the same values. A change made on the terminal is reported to the host,
  which saves it. A new machine has no boot mode, so its menu appears, as on a new board (RP §8).
- **RESET** (Klive's Reset, and the button) boots again and **keeps RAM**; a hard reset is a power cycle and fills RAM
  with a fixed pattern, so runs are repeatable.
- Klive skips the board's fixed delays and loads at once.

### 3.6 Running the learner's code (decisions D10, D11)
- **`.model Z80MBC2`**, `SpectrumModelType` 14, default origin **0000h**.
- **On the bare board** (the default): IOS boots the program itself, as a sixth, Klive-only boot source: `JP start` at
  0000h when the entry is not 0000h, then the segments, then the release. No key presses, no monitor, no prompt to
  wait for, no card. The next RESET boots the program again, until the user picks another boot mode. Debug stops at
  the entry. This is simpler than the trainers' recipes because the board boots into RAM.
- **Placement** (`src/common/mbc2/codePlacement.ts`, on the trainers' engine `src/common/trainer/codePlacement.ts`):
  0000h-FFFFh. Code that covers 0000h-0002h with its entry elsewhere is refused (the `JP` lives there). The Intel HEX
  export refuses FCF0h and above (iLoad's own rule, RP §8) and puts the entry's segment first, since iLoad starts at
  the first address. The `AUTOBOOT.BIN` export needs entry 0000h, or writes the `JP` and pads.
- **Under CP/M 2.2** (milestone f), with the user's card: a build with origin 0100h can run as `KLIVE.COM`. Klive
  answers drive P: (disk 15 of the Disk Set) from memory with a CP/M volume holding just that file, boots CP/M with
  Autoexec held off, waits for the prompt and types `P:KLIVE`. **The user's disks are not touched.** The program
  returns to CP/M with `RET`.
- **Inject** writes code into the bank now visible, without starting it.
- The start-up template (`project-templates/mbc2/default`) prints a line with SERIAL TX, blinks the USER LED and
  echoes keys; a second one uses the Systick interrupt in IM 1 with the interrupt disabled around operations (RP §7).

### 3.7 Banks in the debugger
Four 32K partitions named as programs name them: **0**, **1**, **2** (the OS banks) and **C** (common). A breakpoint
in bank 1 does not fire in bank 0. The shared code's 8K pages are eighths of these; the visible bank is the machine's
"selected RAM bank". CP/M 3's banked system (RP §12) is the test.

### 3.8 The board strip (decision D12)
Under the screen, in the machine tool area that carries the Z88's slot cards
(`src/renderer/appEmu/tool-registry.tsx`): the lights HALT, DMA, IO_OP, IOS, USER, SD, the keys **RESET** and
**USER**, and the mounted Disk Set's name. The lights come from the shared `indicators.c`, so a light that flickers
with I/O glows by its duty. Holding USER while pressing RESET opens the boot menu, as on the board; since a mouse
cannot do both, **Machine › Boot Menu** does it in one step.

---

## 4. What is shared, and what changes

### 4.1 Reused as it is

| Part | Where | For |
|---|---|---|
| Z80, debug loop, history, profile, conditions, I/O log | `src/emu/z80/wasm/` | everything the debugger does |
| Lights | `src/emu/machines/common/wasm/indicators.c` | the board strip |
| Placement engine | `src/common/trainer/codePlacement.ts` | §3.6 |
| Intel HEX | `src/common/utils/intelHex.ts` | export, `.hex` import |
| SD undo log | `src/emu/machines/reverse/SdUndoLog.ts` | disk writes in reverse debugging: the "sector" is `(set * 100 + disk) * 16384 + sector` |
| Serial Terminal document and its API | `src/renderer/appIde/DocumentPanels/SerialTerminal/`, `serialSend`, `serialReceive` | the second reader (§3.1) |
| Printer output | the machine writes to a text file (milestone g) | the SPP adapter |

### 4.2 Changed for this machine, each with its guard

| Change | What | Guard |
|---|---|---|
| **G1** | `TrainerWasmMachine` (1013 lines) is two things: a Z80 board on a WASM core (runtime, debug loop, registers, history, profile, state, I/O log, reverse debugging) and a *trainer* (front panel, encoder keys, speaker, monitor ROM partition). Split it: **`Z80BoardWasmMachine`** below, `TrainerWasmMachine extends` it. `mbc2` extends the lower class | The three trainers' suites and the cross-core suites, no expectation changed; no C change, so the trainers' `.wasm` files stay byte-identical |
| **G2** | The I/O log names a row by its **port** (`portInfoOf(map, r.port)` in `IoLogPanel.tsx`). Here a port says nothing: `OUT (0)` may be a character or a disk byte. `IoPortMap` gains optional **operations**, and a row whose device is an operation is named by its **device** number | `test/ioLog/ioLog.test.ts`; machines without operations keep their rows |
| **G3** | `keyboardMode: "characters"` in `useEmulatorKeyboard.ts` (§3.2) | the hook's tests; the default is unchanged |
| **G4** | `SERIAL_BAUD_RATES` becomes the TEC-1G's list; a machine gives its own | the TEC-1G's serial tests |
| **G5** | A machine command that writes configuration from the core's side (the boot menu's settings) | a controller test |
| **G6** | `test/vitest.setup.ts`'s core-export pattern learns `mbc2` | the setup's own check |

New shared modules: `vt-terminal.c` (a future serial-terminal machine, such as an RC2014, takes it as it is) and
`cpmfs.ts` (§5.5).

### 4.3 Why not a TEC-1G model or a TEC-1G card
Nothing on the boards is common beyond the CPU: no shared port, memory map, ROM or display. The shared part is the
software layer under them, which is what G1 separates.

### 4.4 The other machines do not change
`test/sc-hw/`, `test/tec1-hw/`, `test/tec1g-hw/`, `test/frontPanel/`, `test/ioLog/` and the cross-core suites pass
**with no golden or expectation changed** at every milestone. If one must change, the milestone stops and the reason
goes to the project author.

---

## 5. Architecture and file layout

Machine id **`mbc2`** (D3), one model `mbc2`, display name "Z80-MBC2", C export prefix `mbc2`.

### 5.1 C core: `src/emu/machines/mbc2/wasm/mbc2/`

| File | Role |
|---|---|
| `mbc2.c` | the translation unit: hooks, `z80.c`, the modules, frame loop, resets, exports |
| `mbc2-memory.c` | the 128K store, SETBANK, the read and write tables |
| `mbc2-ios.c` | the two ports, the operations, the interrupts, the service times |
| `mbc2-disk.c` | the sector buffer, the error state, the host requests (§3.3) |
| `mbc2-serial.c` | the line and its buffers (§3.4) |
| `mbc2-boot.c` | the boot state machine (§3.5) |
| `mbc2-options.c` | the RTC, the GPIO expander, the printer port |
| `mbc2-lights.c` | `indicators.c` with five lights |
| `README.md` | the model, each fact with its RP section, the assumed service times |

### 5.2 Build
`dev/scripts/build-mbc2-wasm.cjs` (+ `.d.cts`), `check-mbc2-wasm-size.cjs` (ceiling: the first build plus 20 %), an
entry in `check-wasm-cpu-contract.cjs`, the `package.json` scripts and the `extraResources` entry.
`dev/scripts/mbc2-sd-fetch.cjs` (`npm run mbc2-sd:fetch`) fetches the SD image into `.local/z80-mbc2/` for local tests, checked against RP §1's
SHA-1.

### 5.3 TypeScript
`src/emu/machines/mbc2/`: `Mbc2WasmV2Machine.ts`, `Mbc2MachineFactory.ts`, `mbc2MachineInfo.ts`, `mbc2Partitions.ts`,
`Mbc2Card.ts` (the frame commands), `mbc2Typing.ts` (characters → bytes), `wasm/Mbc2WasmV2Loader.ts`.
`src/common/mbc2/`: `iosOperations.ts` (**the one table** of operation numbers, names and byte counts, read by the I/O
log, the disassembly and completion; a test checks the core's against it), `portMap.ts`, `codePlacement.ts`,
`bootModes.ts`. `src/public/mbc2/mbc2-klive-iload.asm` and its image.

### 5.4 The card in the main process
`src/main/mbc2-card.ts`: mount, open, read a track, write a sector, read a boot file, read a Disk Set's name. The
emulator sends a **number** (set, disk, sector, boot file), never a path. Main builds the name from RP §6.1's fixed
list, finds it in the folder without regard to case, and refuses anything that resolves outside the folder. It never
creates, extends or renames a file, as IOS cannot. A read-only file or folder gives DISK_ERR on a write.

### 5.5 A CP/M file system: `src/common/diskfs/cpmfs.ts` (milestone e)
A `DiskFileSystem` for the board's 8 MB disks, with RP §6.2's three layouts. Then the Disk Explorer, `klive disk` and
the File Manager read and write them, and a user copies a file to CP/M without other tools. `.dsk` is +3DOS's
extension today (`open.ts`), so these are recognised by size, and the layout by the directory (§9, "As built, (e)"). CP/M 3's and QP/M's date entries are kept, not interpreted. UCSD, Collapse OS and Fuzix
disks are refused with a message that says what they are.

### 5.6 Registration
The TEC-1G's list for a new id (`dev/plans/TEC1G_PLAN.md` §5.4), without the front panel, the keyboard panel and the
audio table: `constants.ts` (`MI_MBC2`; `MC_MBC2_CLOCK`, `_BOOT`, `_DISK_SET`, `_AUTOEXEC`, `_BAUD`, `_CARD_FOLDER`,
`_TERMINAL`, `_RTC`, `_GPIO`, `_FLOW`, `_RX_BUFFER`, `_BACKSPACE`), the machine and renderer registries
(`experimental` until milestone f), hardware sheet, export contract, history context (stored opcode, bank, disk,
track, sector, error, IRQ bits), profile layout (128K), headless and CLI, state menus, `mbc2-menus.ts`,
`IO_LOG_MACHINES`, `SERIAL_MACHINES`, the assembler (`SpectrumModelTypes.ts`, `compile-code.ts`, completion, unit
tests), New Project and its templates, export, `open-file.ts`, i18n.

---

## 6. Debugger and UI

- **The I/O log** (G2) reads as the firmware does: `STORE SELDISK`, `SELDISK 00`, `STORE READSECT`, `READSECT byte 0 =
  E5`, `SERIAL RX 'A'`. A sector is 512 rows of a 4096-row ring, so eight sectors would push out everything else:
  READSECT and WRITESECT data rows are **off by default** (one row per sector, "READSECT 512 bytes, track 1 sector
  3"), with a switch that logs each byte.
- **Breakpoints on operations**: "stop at SELDISK" is a port breakpoint on 01h with a value. If today's port
  breakpoints cannot say that in one step, the plan adds the choice to the breakpoint dialog, not a new breakpoint
  kind.
- **The IOS panel** (`Mbc2IoPanel.tsx`, on `getMbc2IosState`): the stored operation and bytes done; disk, track,
  sector, last error in words; the bank; interrupts enabled, pending, and what raised them; Systick's period; the
  serial buffers, characters lost; RTC; GPIO pins; clock. It says "waiting for an operation" when the opcode is FFh,
  the state a learner forgets.
- **The disassembly** comments `OUT (01h),A` with the operation when the instruction before loads a constant into A.
- **While IOS boots**, the CPU panel shows the Z80 "in reset" instead of stale registers.
- **Menus** (`mbc2-menus.ts`): SD Card (choose folder, eject, open folder); Disk Set; Boot Mode; Boot Menu; Clock;
  CP/M Autoexec; Serial (speed, flow control, receive buffer); Terminal (24 or 30 lines, colour, Backspace, reset);
  Options (RTC, GPIO, printer to file); I/O Log. Those the board keeps in its EEPROM take effect at the next RESET,
  and say so.

---

## 7. Open questions and how each is settled

| # | Question (RP §15) | Until settled | Settle by |
|---|---|---|---|
| Q1 | Receive buffer of 64 or 128 | 128, 64 as a setting | a board owner reads the boot banner |
| Q2 | IOS's service times | one table, marked as assumed | a test program on a board (a loop of one operation, timed by Systick); Klive can supply it |
| Q3 | The transmit buffer's size | 63 free when idle | the same program prints ATXBUFF |
| Q4 | 24 or 30 lines by default | 24 | **the project author** (D6) |
| Q5 | IM 2's vector | FFh | a two-line program on a board |
| Q6 | Terms of the UCSD, Collapse OS and Fuzix images | nothing is shipped, so nothing waits | only if (h) grows |
| Q7 | Spleen's coverage of the line-drawing set | **closed**: the font is Klive's own | milestone (b) |

Q1, Q2, Q3 and Q5 are one Intel HEX file for one owner of a board. **Ask the project author before sending anything.**

---

## 8. Test strategy

**Harness** `test/harness/mbc2/` on `test/harness/trainer/`'s base after G1: `createMbc2Session({ clock, card,
bootMode, rtc, ... })`, `boot(bytes, origin)` (the Klive boot source, no card), `screenText()`, `type(text)`,
`runUntilText(text)`, `memoryCard(files)` (a card in memory), `ios`, `ioLog`, `lights`. Hardware tests in
`test/mbc2-hw/`, listed in `build/e2e-tests.ts`.

**What runs where.** Everything in CI uses Klive's own Z80 programs and in-memory cards. Tests that need the
designer's image skip without `.local/z80-mbc2/`, and **CI does not fetch it**, because it holds software Klive may
not redistribute. They must be run locally before each milestone closes.

| File | What it pins |
|---|---|
| `skeleton` | the memory map per bank, SETBANK's 0-2 and its ignored values, writes in every bank; A0-only decoding; RAM kept over RESET and not over power-on |
| `ios` | every operation of RP §5: bytes, results, the opcode's return to FFh, unknown codes, a read with a write opcode; the operation table against the core |
| `irq` | Rx and Systick in IM 1; one Rx interrupt per read; SYSIRQ's clearing; the withdrawn Systick; SETTICK 0; an operation broken by a handler (RP §7) |
| `serial` | speeds, FFh when empty, SYSFLAGS bits 2-3, a full transmit buffer holding the Z80, paced and unpaced receive |
| `disk` | the offset rule, each error code, errors overwritten, READSECT and WRITESECT after an error, a short file, a remount, `INIR` and `OTIR`, **a sector requested at the STORE and delivered at the first `IN`**, stepping over each |
| `boot` | every menu choice and setting, a missing card and a missing file with retry, `JP` before the file, Klive's iLoad: a good file, a bad checksum, FCF0h refused |
| `timing` | frames at both clocks, the 600-baud wait, Systick's period at both clocks |
| `terminal` | the sequences one by one, delayed wrap, regions, both sizes; the picture by hash after a check by eye |
| `inject` | Run, Debug, Inject, placement refusals; the HEX export loaded back by Klive's iLoad; the `AUTOBOOT.BIN` export booted from a card |
| `banks` | partitions, a breakpoint in one bank only, history and profile naming |
| `software` (local, fetched image) | Basic: cold start, a program, RESET, warm start; Forth; CP/M 2.2: `DIR`, a file written and read after a reboot; CP/M 3 banked: `SHOW`, the date from the RTC; the others to their first prompt; ViDiT (`autoboot.bin`), the project's own disk test |

Unit tests without a core: `mbc2Typing`, `codePlacement`, `cpmfs` (round trips, and the fetched disks' directories),
the main process's card (names, case, a folder escape refused), menus, the port map.

The core joins the cross-core suites: CPU contract, state determinism, `wasm-layout`, journal replay, export contract,
history, debug-loop equivalence (with a disk read inside the run), hardware sheet, machine select, New Project.
`software` goes to the slow tier if it does not fit the fast one. `dev/scripts/mbc2-ide-check.cjs` checks the running
IDE.

---

## 9. Milestones and exit criteria

Each ends with its tests, §4.4's guard, `npm run build:check`, `npm run lint:renderer` and `npm run
check:wasm-cpu-contract`. Milestones before (f) carry no changeset; (f) carries one feature changeset for the machine;
(g) and (h) carry their own. Size is relative to the TEC-1G's milestones.

| Milestone | Content | Exit criteria | Size |
|---|---|---|---|
| **0. Decisions** | D1-D13 accepted; the author sees a mockup of the screen with the board strip; the fetch script; questions sent if the author agrees | the decisions recorded here | S |
| **(a) A board that runs code** | G1, G6; the core with memory, the ports, SERIAL TX/RX, USER LED and key, SETBANK, SYSFLAGS; the Klive boot source; build, loader, factory, registration (`experimental`), harness | `skeleton`, the serial part of `ios`, `timing`; **every trainer test unchanged**; a program echoes characters in the harness | M |
| **(b) The terminal** | `vt-terminal.c`, the font, G3, the machine's picture in the emulator window, the board strip, G4 and the Serial Terminal document | `terminal`, `serial`; a person types in the running IDE on a non-US layout | L |
| **(c) IOS complete** | interrupts, Systick, RTC, the boot menu and G5, Klive's iLoad, `.model Z80MBC2`, Run, Debug, Inject, exports, templates | `ios`, `irq`, `boot`, `inject`; a new project runs with F5 and without a card | M |
| **(d) Disks** | `mbc2-disk.c`, the card in the main process, the undo log, Disk Sets | `disk`, `software` (all eight systems reach their prompt), reverse debugging over a disk write restores the file | L |
| **(e) CP/M disks in the IDE** | `cpmfs.ts`, the Disk Explorer, the File Manager, `klive disk` | a file copied in with the File Manager runs in CP/M 2.2 and CP/M 3; one saved by CP/M is copied out | M |
| **(f) The IDE and the close** | G2, the IOS panel, banks, disassembly comments, Run under CP/M, state files, CLI and headless, i18n, docs (machine guide, assembler page), doc shots, `dev/ai/z80-mbc2.md`, an `AGENTS.md` section; drop `experimental` | all of §8; `mbc2-ide-check`; `npm run doc:build && npm run doc:check`; `npm run test:slow` | M |
| **(g) Options** | GPIO with a panel of switches and LEDs, the printer port to a file | GPIO programs from the CP/M disk; `LPT:` output in a file | S |
| **(h) Later, each on its own decision** | a FAT card image as well as a folder (`src/common/diskfs/fat.ts` exists); **a CP/M card made by Klive**: CP/M 2.2 with Klive's own BIOS, so CP/M boots with no download | per item | M each |

**As built, (a)** (2026-12-22). `Z80BoardWasmMachine` and `z80BoardWasmLoader.ts` (`src/emu/machines/z80board/`) carry
what a Z80 board shares; the trainers' classes keep the panel, the keypad, the speaker and the ROM chip. The harness is
split the same way (`test/harness/z80board/`). No trainer hardware test changed. The core is 173 KB. Added to the
plan: a default project template, since a test asks every registered machine for one; it has a Build script only, as
Run, Debug and Inject (`MF_INJECT_SUPPORT` is false) and `.model` wait for (c). The picture is black until (b). Two
points to settle: a breakpoint at 0000h while IOS holds the Z80 (c), and the
service times, which are assumed until a board is measured (Q2).

**As built, (b)** (2026-12-22). The terminal, its font, typing by character with paste, the strip, the **Clock**,
**Terminal** and **Serial** menus, and the Serial Terminal document. The core is 188 KB. Where it differs from the plan:
- The picture is not redrawn from dirty cells at frame end but **drawn whole when the host asks** (`TerminalRender`),
  from the grid into volatile memory. So a restored state and a step back show at once, and a run without a display
  pays nothing.
- Size and answers are set at power-on, so another terminal restarts the machine; the colour, Backspace and flow
  control change live; the clock and the speed wait for RESET.
- The eighth bit of a character is dropped (assumed, no source). There are no 132 columns, double-size lines or VT52.
- The Serial Terminal document is a plain text view: it does not interpret escape sequences.
- The strip has HALT, IO_OP, IOS and USER; DMA, SD and the Disk Set's name come with (d).
- `dev/scripts/mbc2-ide-check.cjs` types in the running IDE. Its non-US keys are the events Chromium sends for them,
  not a real keyboard: **a person has not tried one yet**. It loads its program from a state file until (c) brings Run.

**As built, (c)** (2026-12-22). Everything in the row above, plus the port expander's registers, off by default (**Machine
› Modules**); its panel stays in (g). Where it differs from the plan:
- **The clock module follows the computer's clock** at every RESET and runs on machine time in between, so a replay reads
  the same times. The menu therefore has no "set the clock" (9), and the module is fitted by default. Its temperature is
  a fixed 25 °C.
- **The menu's words are Klive's**; the keys and what they do are the board's. "Baud recovery" is left out: the speed is
  in the Machine menu too.
- **A program that starts at 0000h**: the Z80 stands there in reset as well, so breakpoints do not count while IOS holds
  it, and the first step after a RESET releases it. This settles (a)'s open point.
- **Settings changed on the terminal (G5)**: `takeConfigChanges()`, asked by the controller after each frame, never in a
  replay.
- **Inject has its own machine method** (`injectCode`), since preparing a Run restarts the board.
- iLoad's source is beside the core (`mbc2-iload.kz80.asm`), not in `src/public/mbc2/`: the core holds its image.
- With one mouse nobody can hold USER and press RESET: **Shift+click on RESET** does both, and **Boot Mode › Restart to
  the Boot Menu**.
- An overdue Systick comes at once when a program turns it on, as in IOS (its time runs while it is off).

**As built, (d)** (2026-12-22). Every system on the board's own card starts and runs a command: Basic, Forth, CP/M 2.2,
QP/M, CP/M 3, UCSD Pascal, Collapse OS, Fuzix, and the card's `AUTOBOOT.BIN`. Where it differs from the plan:
- **A request is made at an `OUT` and answered before the next instruction.** The core stops its frame, the answer goes
  through the journal, and a replay never asks the card. The emulator process reads a track (16K) at a time.
- **The Disk Sets' names are a fixed list**; `DSxNAM.DAT` is not read, and the strip does not show the Disk Set.
- **The strip got an SD light and no DMA light**: on this board DMA only frees the bus at the end of every operation, so
  it would copy IO_OP. The SD light glows while a sector
  moves; that is assumed, as RP §10 only says where the LED (D11) is connected.
- **Changing or ejecting the card closes the open file**, so a running system cannot write into the new card's disks. The
  program sees an error until it mounts again or the board is RESET.
- **A program started by Run finds no card mounted**, as nothing was read from it: it does SDMOUNT itself.
- A sector that is not wholly inside its file is not written: a file never grows.
- **The time the card takes is not modelled**: a transfer costs IOS's service times only.
- **A character sent on an idle line starts at some moment of the next 20 ms**, from a sequence kept in the machine's
  state. Always at a frame's edge, it kept meeting a Systick that had started on one, in the window where Fuzix's own
  interrupt handler cannot be interrupted, and Fuzix crashed at nearly every start (RP §12).

**As built, (e)** (2026-12-22). A file copied in with the File Manager runs in CP/M 2.2 and CP/M 3, and one they write is
copied out: `test/mbc2-hw/cpm-files.test.ts` on the core (QP/M too), `dev/scripts/mbc2-ide-check.cjs` in the running IDE.
Where it differs from the plan:
- **There is no layout picker.** The directory itself shows whether a reserved track is before it, so a disk opens under
  any name. The name decides only for a wholly blank disk; without a telling name such a disk is refused with a message
  that says how to name it.
- **A file outside user area 0 carries its area in its name**, `3:GAME.COM`; a copy to this computer drops it.
- **The disks on the card are edited only while the machine is stopped**, by every way in (File Manager, Disk Explorer,
  `disk`): CP/M keeps what it read of a directory in memory, so pausing is not enough. `klive disk`, which knows of no
  running Klive, does not check. The card's folder is the machine's SD card drive in the File Manager.
- **The Layout view shows 4K blocks**, 32 to a row, not the 16,384 sectors.
- A new file gets no date: its CP/M 3 stamp is cleared, and `DIR [FULL]` shows none. QP/M's date file is not updated.
- CP/M 3's passwords are not known to Klive: deleting a file leaves its password entry.
- Klive makes no blank disk; the card's own empty ones serve.

**As built, (f)** (2026-12-22). Everything in the row above. The rules it left are in `dev/ai/z80-mbc2.md`. Where it differs
from the plan:
- **Breakpoints on operations need no dialog change**: a port breakpoint on 01h with the condition `VAL == 9` says it.
- **Run under CP/M is a setting** (**Machine › Run Programs**), not a second Run command, and the export has a third
  format, `.com`. The program's drive P: is there for the session, also after RESET, until a bare Run or a boot mode.
- **The I/O log's last column is "Meaning"** for a machine with operations: it holds names, characters and errors.
- The panel's file is `Mbc2IosPanel.tsx`. **Port Expander** and the printer have no page or panel yet: (g).
- The docs' pictures need no card, so none shows third-party software.

**As built, (g)** (2026-12-22). The row above. Where it differs from the plan or adds to it:
- **One fixed file**, `KliveExports/mbc2-printer.txt`, always added to; there is no choice of file. **Machine › Modules** has
  the adapter and opens the file.
- The adapter and the panel exclude each other: both want the same pins.
- `test/mbc2-hw/software.test.ts` prints with `PIP LST:=` and blinks `GPELED` from the CP/M disk.
- **The slow tier found a fault of (c)**: time in reset had no place in the history, so a replay met the boot menu's keys at
  the wrong moment, and the test's script could wait in the menu for ever. Held steps are history records now.

(a) comes first because it proves G1 before anything is built on it. (d) comes after the terminal, since a CP/M nobody
can type into proves little.

---

## 10. Risks

| Risk | Effect | Mitigation |
|---|---|---|
| G1's split regresses a finished trainer | three machines break | TypeScript only, no C change; done first and alone, with all three suites, before any `mbc2` code |
| The card's request is not always known at an `OUT` | an `IN` with no data | RP §6.4 is derived from the firmware's control flow, and `disk.test.ts` drives each path; the core fails loudly (an assertion the harness reads) if an `IN` finds no sector |
| Disk writes damage the user's files | lost work | only whole 512-byte sectors inside existing files; undone when reverse debugging takes over at an earlier point; the docs advise a copy of the folder; a **write-protect** switch in the SD menu |
| A folder edited by the host or the File Manager while CP/M runs | a broken directory | the File Manager's rule already: machine storage is offered only while the machine is stopped |
| The assumed service times mislead a learner who measures a loop with I/O in it | wrong conclusions | the IOS panel and the docs say it is assumed; code without I/O is exact; Q2 |
| Terminal compatibility: programs set up for another terminal | garbled screens | VT100 only in version 1; the docs say how to install Turbo Pascal and others for it |
| Users expect CP/M out of the box | disappointment | the menu opens the download page and explains the folder; (h) can remove the step |
| Detecting CP/M's prompt for Run (§3.6) is a guess about text on the screen | Run under CP/M types too early | wait for the prompt **and** for CP/M polling for a key; on a timeout stop and say so; the bare-board Run does not depend on it |

---

## 11. Decisions (accepted 2026-12-22)

| # | Decision | Accepted |
|---|---|---|
| D1 | Provenance | Klive's own code from the research pack; IOS read for facts only; other emulators only run as oracles |
| D2 | Software | **Ship none of it.** The user supplies the SD folder; Klive's own Intel HEX loader stands in for iLoad |
| D3 | Ids | machine `mbc2`, one model; `.model Z80MBC2` = 14 |
| D4 | IOS | modelled as a device in the core. *Alternative:* run the real firmware on an AVR emulator. It would be exact, timing included, but needs a second CPU core, the Arduino libraries' peripherals and a GPL binary, all to teach nothing about the Z80 |
| D5 | Settings | the board's kept settings are machine configuration, shared by the terminal's menu and Klive's; a new machine starts in the menu at 4 MHz, as a blank board does. *Alternative:* start at 8 MHz, the speed on the manual's title page |
| D6 | Screen | a VT100 terminal in the core, **80 x 24** by default, 80 x 30 as the uTerm. *Alternative:* 80 x 30 by default, the project's own terminal |
| D7 | Keyboard | by character, not key position; no on-screen keyboard |
| D8 | Service times | an assumed constant per kind of operation; the transmit buffer's wait is modelled |
| D9 | Flow control | paced by default (nothing is lost); the board's behaviour as a setting |
| D10 | Run | on the bare board by default, booted by IOS itself; under CP/M from milestone (f) |
| D11 | Origin and placement | 0000h; the whole 64K; `JP` at 0000h for another entry |
| D12 | The lights and keys | a strip under the screen, not a front panel |
| D13 | The card | a **folder** in version 1, written in place; a FAT image later. *Alternative:* the image first, closer to the board, but a 400 MB file to prepare before anything boots |

So: nothing third-party ships (D2), the terminal has 24 lines by default (D6), and a CP/M card made by Klive stays in
milestone (h), outside version 1.

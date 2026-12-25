# RC2014 on the WASM Core — Implementation Plan

**Status:** Accepted by the project author on 2026-12-24 (decisions D1-D14 as recommended), on branch `rc2014`. 
**Version 1 is done: milestones 0 and (a) to (f)** (2026-12-24), but for the author's look at the board strip. What was built
and why is `dev/ai/rc2014.md`. **(g) and (h) are done too** (2026-12-25): the plan is complete.
**Input:** the research pack `dev/research/rc2014/README.md`, cited here as **RP §n**. Every hardware number in this plan
comes from it, or is an open question (§7). Milestone 0 completed the pack.

**Why this machine.** The RC2014 (Spencer Owen, 2014) is the Z80 kit most people build today. The Z80-MBC2 hides its
hardware behind a microcontroller; the RC2014 is the opposite: real chips on a bus, each with its own port and jumpers.
For the reader of *Unraveling the Z80 CPU Programming* it adds a real UART programmed by its registers, interrupts from
that UART, a ROM that pages itself out, and a disk at register level.

**It is a family, not one board.** "The RC2014 kit" may mean any of these (RP §2):

| | Classic II | Mini II | Pro | Zed Pro |
|---|---|---|---|---|
| Memory | 8K ROM, 32K RAM | 8/16K ROM, 32K RAM | ROM paged out for 64K RAM | 512K ROM + 512K RAM, 16K pages |
| Serial | 68B50 | 68B50 | SIO/2 | SIO/2 |
| Disk | none | with the CP/M kit | Compact Flash | Compact Flash |
| Runs | monitor, BASIC | the same, Forth, CP/M | the same, CP/M 2.2 | RomWBW |

All are the same few modules in different sets. So this plan builds **the modules once, in one core**, and a kit is a
**profile** that names its modules, as the C64's and the Next's models are.

**What the Z80-MBC2 already paid for.** Its plan foresaw this machine (`Z80_MBC2_PLAN.md` §4.2). The terminal, typing by
character, the board layer, the serial document, CP/M disks in the File Manager and the board strip exist. New are three
chips, two paging circuits and a Compact Flash card.

---

## 0. Ground rules

### 0.1 Provenance (decision D1)
- The emulator is **Klive's own code**, written from the schematics, the designer's pages and the chips' datasheets.
- SCM, the BASICs, the CP/M BIOS and RomWBW are read for interface facts only (ports, commands, layouts, entry points).
  No code, comment or message text is copied.
- No RC2014 emulator is read for design. One may be run as an oracle, recording observed results.

### 0.2 What Klive ships (decision D2)

| Software | Terms on the record (RP §11) | Plan |
|---|---|---|
| **Small Computer Monitor 1.0** (8K) | free, non-commercial, with its notice and credit | **Ship unchanged** as a separate file with its notice: the author's own 8K build R1. Notice and bytes are confirmed (RP §11). The 16K build R4 holds Microsoft BASIC and does not ship |
| Microsoft BASIC, all variants | Microsoft; Searle non-commercial | Not shipped: a user file |
| CP/M monitor, BIOS, card images | Searle: no publishing without permission | Not shipped: user files |
| RomWBW | AGPL-3.0, with third-party programs in its images | Not shipped: a user file |

`npm run rc2014-roms:fetch` puts the monitor, the factory images and two CP/M cards into the git-ignored `.local/rc2014/` for
local tests, checked by hash; `-- --romwbw` adds RomWBW 3.6.0 (223 MB to download). **CI never fetches them.** The docs link the designer's and RomWBW's own downloads.

Klive stays MIT; SCM is data the emulator loads. The notice goes into `src/public/roms/rc2014-roms-readme.txt` and
`THIRD_PARTY_NOTICES.md`. Its non-commercial term must be stated there, since whoever sells a copy of Klive has to remove
that file.

### 0.3 Rules carried over
`src/emu/z80/wasm/README.md` ("Adding a core"), `dev/ai/wasm-core-debug.md`: static allocation, no per-instruction call
into JavaScript, the core decides *whether* to stop and TypeScript *what a stop means*, what a debug run writes and a fast
frame does not is volatile. Texts through `t()`. **Do not add a hardware fact without a citation.** Ask the project author
before writing to Spencer Owen, Stephen Cousins or the RC2014 group; the designer asks not to be sent AI-written questions
(RP §12), so such a message is the author's own.

### 0.4 Read before working on this
The research pack; `dev/ai/z80-mbc2.md` (the terminal, the line, card requests, the traps);
`src/emu/machines/mbc2/wasm/README.md`; `dev/ai/i18n-guide.md`; `dev/ai/ui-theming-intent-and-lessons.md` (before the board
strip); `dev/ai/file-manager.md` (milestone e).

---

## 1. Goals and non-goals

### Goals (version 1)
- Machine `rc2014` with the models **Classic II**, **Pro**, **Zed Pro** and **Mini II**, the last with or without its CP/M
  kit, at 7.3728 MHz.
- The 68B50, the SIO/2 with IM 2, the Pro's and the Zed's paging, Compact Flash on a card image, the Digital I/O module.
- SCM out of the box on Classic II, Mini II and Pro. With the user's files: BASIC, CP/M 2.2 and RomWBW.
- **Run**, **Debug**, **Inject** and exports a real kit takes (Intel HEX, an EPROM image).
- The debugger throughout: pages named, chips' registers decoded in a panel and in the I/O log, reverse debugging over
  disk writes.

### Non-goals for version 1
A free choice of modules on a backplane, third-party modules, the 8085, the IDE, SD, USB, RTC, sound, VGA and Wi-Fi modules,
the 3 Hz and single-step clocks (Klive's debugger steps), the bus at signal level.

**The Zed II**, which the shop now sells in place of the Zed, has a 16C550 UART (RP §2). It is milestone (h): the rest of it
is the Zed.

---

## 2. The machine

### 2.1 Memory (RP §4-§6)

| Address | Classic II | Mini II | Pro, PAGE = 0 | Pro, PAGE = 1 | Zed Pro |
|---|---|---|---|---|---|
| 0000-1FFF | ROM | ROM | ROM page | RAM | window 0 |
| 2000-3FFF | nothing | ROM | ROM page, or nothing | RAM | window 0 |
| 4000-7FFF | nothing | nothing | ROM page, or nothing | RAM | window 1 |
| 8000-FFFF | RAM | RAM | RAM | RAM | windows 2, 3 |

On the Pro, a write below 8000h while PAGE = 0 is lost (RP §5). After RESET the Zed shows ROM page 0 in all four windows.

### 2.2 Ports

| Port | Answers at | Module | Models |
|---|---|---|---|
| 00h | 00h only | Digital I/O (optional) | all |
| 10h-17h | + 90h-97h (not on the Mini II's kit) | Compact Flash | Pro, Zed Pro, Mini II CP/M |
| 30h | 30h-37h, + B0h-B7h on the Pro | ROM in | Pro, Mini II CP/M |
| 38h | 38h-3Fh, + B8h-BFh on the Pro | flip ROM / RAM | Pro, Mini II CP/M |
| 78h-7Bh, 7Ch | 70h-7Fh | page numbers, paging on | Zed Pro |
| 80h, 81h | 80h-BFh | 68B50 | Classic II, Mini II |
| 80h-83h | 80h-87h | SIO/2 | Pro, Zed Pro |

**DERIVED:** in none of these kits do two modules answer the same port, so the core needs no model of two chips driving the
bus at once. `ports.test.ts` walks all 256 ports of every model and proves it.

---

## 3. The design problems

### 3.1 One core, modules, profiles (decisions D3, D4)
One WASM core with every module compiled in. A model is a record in `rc2014Profiles.ts`: memory module, serial chip, disk,
clock choices, default ROM and jumpers. At power-on the host gives the core one configuration; the core builds its page
tables and a 256-entry port table from it. So a port access is one table lookup whatever the model.
- *Why not a core per kit:* the kits differ in tables, not in time or structure. Four cores would be four builds, loaders
  and test suites for the same chips.
- *Why no free module picker:* any mix is possible on the real bus, and most mixes run no software. A profile is a kit one
  can buy, so its docs, tests and Run recipe can be right. The core's configuration is already per module, so a picker can
  come later.

### 3.2 Paging (decision D5)
The shared code's 8K pages fit every model: the smallest unit is 8K on Classic II and 16K on the Zed. **Page sizes of the
Pageable ROM below 8K are not offered**; no factory ROM uses them.
- Pro: PAGE is one bit, stepped at the **end** of an I/O cycle, by reads as well as writes. The designer's page says
  "write"; the schematic does not (RP §1). This gets a test and a line in the docs, since `IN A,(38h)` surprises.
- Zed: the page registers' power-on contents are undefined on the board; Klive uses a fixed pattern so runs repeat.
- Debugger partitions: Classic II `ROM`, `RAM`; Pro `ROM`, `L` (lower RAM), `H`; Zed `R0`-`R31` for ROM and `M0`-`M31` for
  RAM pages of 16K. A breakpoint may belong to one.
- The 39SF040's erase and write commands are left out of version 1: writes to ROM are ignored. RomWBW keeps its settings in
  its clock chip's RAM, not in the flash, and runs without that chip (RP §9).

### 3.3 The UARTs (decisions D6, D7)
Two new shared chips, written with prefix macros and no machine in them, as `hd44780.c` and `vt-terminal.c` are:
- **`common/wasm/mc6850.c`**: the four registers, dividers 1/16/64, the word formats, RTS, transmit and receive interrupts,
  overrun, master reset. While in master reset TDRE is 0: RomWBW knows the chip by it (RP §7.1). **RESET does not reset it**: the chip has no reset pin (RP §3).
- **`common/wasm/z80-sio.c`**: two asynchronous channels: write registers 0-5, read registers 0-2, the three-byte receive
  buffer, the interrupt causes and their priority, IM 2 vectors with "status affects vector", `RETI`. The synchronous modes
  are left out; choosing one is counted and shown in the panel.

They connect to the shared Z80 through hooks that exist: `Z80_INT_ACK` runs before the vector is read, so the SIO sets
`cpu.interruptVector` there; `Z80_AFTER_RETN` with `cpu.opCode` tells `RETI` apart. No change to `z80.c` is expected.

**Time.** The serial clock is the CPU's clock, so a character lasts a whole number of T-states: 640 at 8-N-1, 704 at
8-N-2 (RP §3, §7.1). The chips count T-states, and nothing the IDE reads moves the schedule (the TEC-1G's rule).

**The line's far end.** `mbc2-serial.c` holds two things: IOS's buffers, which are the MBC2's, and the host's queues with
the random gap before a character on an idle line, which every terminal machine needs. The second part moves to
**`common/wasm/serial-host.c`** (G1). A few differences remain:
- **Undriven ports read FFh** (assumed, Q4). With 00h the monitor would find a second ACIA that is not there (RP §11).
- **Speed**: Klive's terminal follows the speed the program sets, so a clock change never shows garbage. A wrong *format*
  (a program that picks 7 bits) does what it does on the wire.
- **Flow control**: the board's RTS is real, so the terminal obeys it. SCM and CP/M use none, and a paste could overrun
  them. As on the MBC2, *paced* is the default: the line also waits while the chip's receiver is full. *As the board* is a
  setting, and it loses characters and sets the overrun bit.

### 3.4 Terminal and keyboard (decision D8)
As on the MBC2, with no new code: `vt-terminal.c` in the core, 80 x 24 or 80 x 30, `keyboardMode: "characters"`, the Serial
Terminal document as a second reader. The SIO's **port B** has no screen: the Serial Terminal document gets a port picker
for a machine with two ports.

### 3.5 Compact Flash (decision D9)
**`common/wasm/cf-ide.c`**: true-IDE registers, 8-bit transfers, LBA, READ and WRITE SECTORS with counts, IDENTIFY, SET
FEATURES, the error bits; any other command gives ABRT. That covers every command the kits' software uses (RP §8). 16-bit
mode, the card's state after RESET, gives the low byte of each word. The second drive is absent.
- The card is **a raw image file** (`.img`), as written to a real card. It uses the sector slots and API the Next's and
  TEC-1G's SD cards have (`SD_CARD_TEC1G` in `project-const.ts`): a new slot `SD_CARD_RC2014`, serialised by
  `withSdCardAccess`, undone by `SdUndoLog`.
- The core stops its frame at the command and the host answers before the next instruction, through the journal, as on the
  MBC2. Then BSY stays for an **assumed** constant (Q5), so a program's polling loop runs as on a board.
- **Machine › Compact Flash**: choose, eject, write-protect. Klive creates no formatted card in version 1.

### 3.6 ROM chips and jumpers (decision D10)
**Machine › ROM** chooses the chip: *Small Computer Monitor* (shipped), or a **file** (`.bin`, `.rom`, or `.hex` through
`src/common/utils/intelHex.ts`) of 8K to 512K. **ROM Bank** is the jumpers: it lists the chip's banks, and for a factory
image names them from its eight-character label (RP §11). The Mini II's chip has no such label: it is known by its SHA-1, and
its banks and jumpers are RP §4's table, 8K or 16K. A changed jumper takes effect at the next RESET; on the board one
moves it with the power off.

Without a user file the **Zed Pro has nothing to run**: RomWBW is its only software. The machine then shows a message on
the terminal area that says where to get it. That is why the Zed comes after the others (§9).

### 3.7 Running the learner's code (decisions D11, D12)
- **`.model RC2014`**, `SpectrumModelType` 15, default origin **8000h**, the address SCM's own manual uses.
- **Through SCM** (default; Classic II, Mini II, Pro): the flow waits for the `*` prompt *and* for SCM polling the serial
  chip, writes the code into RAM, and types `G` and the entry address. The program starts with the state the real monitor
  gives it, and a `RET` returns to the prompt.
- **As the ROM**: code whose origin is 0000h is what one burns into an EPROM. Klive puts it into the ROM socket for this
  session and resets the machine; the next choice in **ROM** or a normal Run takes it out. It needs no monitor and no user
  file, so it works on every model, the Zed included.
- **Placement** (`src/common/rc2014/codePlacement.ts`, on `src/common/trainer/codePlacement.ts`): through SCM 8000h-FBFFh;
  FC00h up is the monitor's (RP §1). As ROM: 0000h to the size of the model's ROM window. Mixing both is refused.
- **Exports**: Intel HEX (paste it at SCM's prompt), and a `.bin` for an EPROM, padded with FFh to the chip's size, in the
  bank the user picks.
- With BASIC or CP/M in the machine, Run says it needs SCM and offers to switch. Run under CP/M is milestone (g).
- **RST 28h is SCM's breakpoint** (RP §11). Klive's own breakpoints change no memory, so the two do not meet; the docs say
  so.
- Templates: `rc2014/default` prints a line and echoes keys through SCM's API; `rc2014/rom` starts at 0000h, sets up the
  68B50 itself and receives by interrupt in IM 1; `rc2014/rom-sio` is the same for the SIO of the Pro and the Zed Pro.

### 3.8 The board strip (decision D13)
Under the terminal, on the MBC2's pattern (`Mbc2BoardStrip.tsx`): **RESET**, lights for HALT and the card, which ROM bank
runs, and PAGE on the Pro. With the Digital I/O module fitted, its eight LEDs and eight buttons: SCM's self-test sweeps
them at every RESET, so a learner sees them work at once. The module is **fitted by default**, though the kits sell it
apart; it is the only output besides the terminal. RomWBW reads its boot switches from the same port (RP §9), so a held button
changes its start. The layout is `dev/plans/mockups/rc2014-board-strip.html`: HALT, CF and RAM lights, the ROM bank's name, RESET;
below them the module, bit 7 on the left. Shift+click keeps a button down.

---

## 4. What is shared, and what changes

### 4.1 Reused as it is

| Part | Where |
|---|---|
| Z80, debug loop, history, profile, conditions, I/O log | `src/emu/z80/wasm/` |
| Board layer and its loader | `src/emu/machines/z80board/` |
| Terminal and font | `src/emu/machines/common/wasm/vt-terminal.c`, `vt-font.txt` |
| Lights | `src/emu/machines/common/wasm/indicators.c` |
| Typing by character | `src/common/input/typedKey.ts`, `useEmulatorKeyboard.ts` |
| Placement engine, Intel HEX | `src/common/trainer/codePlacement.ts`, `src/common/utils/intelHex.ts` |
| Undo of disk writes | `src/emu/machines/reverse/SdUndoLog.ts` |
| Test base | `test/harness/z80board/boardSession.ts` |

### 4.2 Changed, each with its guard

| Change | What | Guard |
|---|---|---|
| **G1** | The host's half of `mbc2-serial.c` moves to `common/wasm/serial-host.c` | `test/mbc2-hw/` with no expectation changed; `mbc2.wasm` may change, its state layout may not |
| **G2** | What is general in `mbc2Typing.ts` and `Mbc2BoardStrip.tsx` moves to shared files | `test/emu/mbc2-typing.test.ts`; `dev/scripts/mbc2-ide-check.cjs` |
| **G3** | `cpmfs.ts` learns a **drive in a card image**: 8 MB at an offset, and a shorter last drive. Its own 8 MB files stay as they are | `test/diskfs/cpmfs.test.ts` unchanged, plus new cases |
| **G4** | The Serial Terminal document: a port picker for two-port machines | the TEC-1G's and MBC2's serial tests |
| **G5** | `test/vitest.setup.ts`'s core-export pattern learns `rc2014` | the setup's own check |

### 4.3 The other machines do not change
`test/sc-hw/`, `test/tec1-hw/`, `test/tec1g-hw/`, `test/mbc2-hw/` and the cross-core suites pass **with no golden or
expectation changed** at every milestone. If one must change, the milestone stops and the reason goes to the author.

---

## 5. Architecture and file layout

Machine id **`rc2014`**; models `classic2`, `mini2`, `mini2cpm`, `pro`, `zedpro`; C export prefix `rc2014`.

### 5.1 C core: `src/emu/machines/rc2014/wasm/rc2014/`

| File | Role |
|---|---|
| `rc2014.c` | the translation unit: hooks, `z80.c`, the modules, the 20 ms frame (147,456 T), resets, exports |
| `rc2014-config.c` | the configuration, the port table |
| `rc2014-memory.c` | the 512K + 512K store, the three memory schemes, the page tables |
| `rc2014-serial.c` | `mc6850.c`, `z80-sio.c`, `serial-host.c`, the /INT line |
| `rc2014-cf.c` | `cf-ide.c` and its host requests |
| `rc2014-lights.c` | the lights, the Digital I/O module |
| `README.md` | the model, each fact with its RP section, the assumed constants |

### 5.2 Build
`dev/scripts/build-rc2014-wasm.cjs` (+ `.d.cts`), `check-rc2014-wasm-size.cjs` (ceiling: the first build plus 20 %), an
entry in `check-wasm-cpu-contract.cjs`, `package.json` scripts and `extraResources`, `dev/scripts/rc2014-roms-fetch.cjs`.

### 5.3 TypeScript
`src/emu/machines/rc2014/`: `Rc2014WasmV2Machine.ts` (extends `Z80BoardWasmMachine`), `Rc2014MachineFactory.ts`,
`rc2014Profiles.ts`, `rc2014Partitions.ts`, `Rc2014Roms.ts` (the one place that names ROM files), `Rc2014Cf.ts`,
`wasm/Rc2014WasmV2Loader.ts`. `src/common/rc2014/`: `portMap.ts` (per model), `codePlacement.ts`, `romLabels.ts`,
`uartRegisters.ts` (**one table** of register and bit names for the log, the panel and the disassembly).

### 5.4 Registration
The Z80-MBC2's list (`Z80_MBC2_PLAN.md` §5.6; commit `951c1f1a85` shows every file it touched): `constants.ts` (`MI_RC2014`;
`MC_RC2014_ROM`, `_ROM_FILE`, `_ROM_BANK`, `_CLOCK`, `_CF`, `_DIGITAL_IO`, `_TERMINAL`, `_FLOW`, `_BACKSPACE`), the registries
(`experimental` until milestone f), hardware sheet, export contract, history context, profile layout, headless and CLI, state
menus, `rc2014-menus.ts`, `IO_LOG_MACHINES`, `SERIAL_MACHINES`, the assembler, New Project and templates, export,
`open-file.ts`, i18n.

---

## 6. Debugger and UI

- **The I/O log** decodes the chips: `ACIA control 95: /64, 8N1, RX interrupt`, `ACIA status: RDRF TDRE`, `CF command 20 READ
  SECTORS, LBA 16416, 1`. The SIO's control port needs its pointer to be read right, so the core logs the register number
  as the row's device, as the MBC2 logs its operation. A sector is one row unless **Each byte** is on.
- **Panels** (debug activity): **RC2014 Serial** (each register in words, the buffers, RTS, interrupts pending, characters
  lost) and **RC2014 Memory** (PAGE, or the four windows and what each shows).
- **The disassembly** names ports from the model's port map.
- **Menus**: ROM; ROM Bank; Clock (Pro, Zed); Compact Flash; Digital I/O Module; Terminal; Serial; Run; I/O Log.
- **ROM annotations** for SCM: **none in version 1**. Its notice allows derived works only free of charge and credited
  (RP §11), and rule D4 asks for work from scratch. A later, separate decision.

---

## 7. Open questions

RP §12 has the list. Milestone 0 settled Q1, Q2, Q7, Q8 and Q10. Those still open that touch the plan:

| # | Question | Until settled | Blocks |
|---|---|---|---|
| Q3 | The Pro's factory ROM and jumpers | the user picks a bank | (c) defaults |
| Q4 | Undriven reads; an IM 2 acknowledge with the 68B50 | FFh, marked assumed | nothing |
| Q5 | The card's busy time | one constant, marked assumed | nothing |
| Q9 | The 16C550 modules: settled (RP §7.3) | | (h) |
| Q11 | An absent second CF drive; the SIO's RR3-RR7 | 00h, marked assumed | nothing |

Q4 and Q5 need an owner of a kit, as the MBC2's questions do; one Intel HEX program can answer both.

---

## 8. Test strategy

**Harness** `test/harness/rc2014/` on `boardSession.ts`: `createRc2014Session({ model, rom, bank, card, digitalIo })`,
`bootRom(bytes)`, `screenText()`, `type`, `waitForText`, `memoryCard`, `uart`, `lights`. Hardware tests in
`test/rc2014-hw/`, listed in `build/e2e-tests.ts`. A test of a shared module runs **every model that has it**.

CI uses Klive's own Z80 programs, in-memory cards and SCM (D2). Tests that need BASIC, CP/M or RomWBW skip
without `.local/rc2014/` and are run locally before a milestone closes.

| File | What it pins |
|---|---|
| `ports` | all 256 ports of every model: which module answers, mirrors included; no two at once |
| `memory` | each model's map; holes; RAM kept over RESET; the jumpers |
| `paging-pro` | 38h flips on read and write, at the cycle's end; 30h; RESET; lost writes under the ROM; the B0h-BFh mirrors on the Pro and not on the Mini II; the copy-and-flip start of RP §5 |
| `paging-zed` | 78h-7Fh and mirrors, page numbers above 3Fh, page 0 everywhere after RESET, registers kept over RESET |
| `acia` | each control field and status bit, interrupts, overrun, RTS; **RESET leaves the chip alone** |
| `sio` | register pointer, both channels, receive buffer, IM 1, IM 2 vectors, priority, `RETI` |
| `timing` | 147,456 T a frame; 640 and 704 T a character; every clock choice |
| `cf` | registers, commands, errors, write protection, a card taken out, stepping over a command, undo |
| `digital-io`, `terminal` | latch and buttons; the picture by hash after a check by eye |
| `scm` | the prompt on each model; Intel HEX sent at full speed; `G`, `RET`; its own breakpoint; the self-test's lights |
| `inject` | both ways to Run, Debug, placement refusals; the exported HEX loaded back by SCM; the exported `.bin` booted |
| `software` (local) | BASIC with ACIA and SIO; CP/M 2.2 on Pro and Mini II: `DIR`, a file written and read after RESET; RomWBW to its loader, CP/M and Z-System |

Without a core: `codePlacement`, `romLabels`, `cpmfs` on a card, menus, port maps. The core joins the cross-core suites (CPU
contract, determinism, journal replay, export contract, history, debug-loop equivalence with a card read inside the run,
hardware sheet). `dev/scripts/rc2014-ide-check.cjs` checks the running IDE.

---

## 9. Milestones and exit criteria

Each ends with its tests, §4.3's guard, `npm run build:check`, `npm run lint:renderer` and
`npm run check:wasm-cpu-contract`. Milestones before (f) carry no changeset; (f) carries one feature changeset for the
machine; (g) and (h) their own. Size is relative to the Z80-MBC2's milestones.

| Milestone | Content | Exit criteria | Size |
|---|---|---|---|
| **0. Decisions and facts (done)** | §11 accepted; Q1, Q2, Q7, Q8, Q10 answered in the pack; the fetch script; a mockup of the board strip | no assumption left in (a)-(c) but those marked | S |
| **(a) Classic II runs code (done)** | G1, G2, G5; the core with configuration, memory, `mc6850.c`, terminal; build, loader, factory, registration, harness | `ports`, `memory`, `acia`, `timing`, `terminal`; **the MBC2's tests unchanged**; a ROM program echoes typed characters in the IDE | M |
| **(b) SCM and Run (done)** | SCM shipped, ROM menu and banks, `.model RC2014`, both ways to Run, exports, templates, Digital I/O and the strip | `scm`, `inject`, `digital-io`; a new project runs with F5 | M |
| **(c) The Pro's memory and SIO; Mini II (done)** | `paging-pro`, `z80-sio.c`, clocks, G4, the profiles `pro` and `mini2` | `paging-pro`, `sio`; BASIC (local) on both chips | M |
| **(d) Compact Flash and CP/M (done)** | `cf-ide.c`, the card slot, undo, `mini2cpm` | `cf`; CP/M 2.2 from the designer's card image (local) on Pro and Mini II; a step back over a disk write restores the file | M |
| **(e) Card images in the IDE (done)** | G3: the card's drives A: to P: as volumes in the Disk Explorer, the File Manager and `klive disk` | a file copied in runs in CP/M; one saved by CP/M is copied out | S |
| **(f) Zed Pro, the IDE and the close (done)** | `paging-zed`, RomWBW from a user file; panels, log decoding, partitions, state files, CLI, i18n, the machine guide, the assembler page, doc shots, `dev/ai/rc2014.md`, `AGENTS.md`; drop `experimental` | all of §8; the IDE check; `npm run doc:build && npm run doc:check`; `npm run test:slow` | L |
| **(g) Run under CP/M (done)** | as the MBC2's: `KLIVE.COM` on a drive that exists only in memory | the user's card is not written | S |
| **(h) Later (done, all five)** | Zed II's 16C550; RomWBW's slices in the File Manager; flash writes; DS1302 clock; the YM2149 sound module (Klive has the chip) | per item | S-M each |

(a) comes first because it proves G1 on a finished machine before anything stands on it. After (b) the Classic II is
complete and useful alone: **if the work must stop early, it can stop there**, with the docs and the close of (f) for one
model.

---

## 10. Risks

| Risk | Effect | Mitigation |
|---|---|---|
| G1 regresses the Z80-MBC2 | a finished machine breaks | done first and alone, with its whole suite and its IDE check |
| The SIO is the largest new chip | (c) slips | asynchronous mode only; its register use in SCM, BASIC, CP/M and RomWBW is listed first and tested first |
| Software depends on a card or UART detail not in the pack | CP/M or RomWBW hangs | the `software` tests; unknown commands and modes are counted and shown, never silent |
| The Zed without RomWBW is an empty terminal | disappointment | the message of §3.6; the docs' first section is the download |
| "Which RC2014?" confuses users | wrong model chosen | the model's name is the kit's name; the guide opens with RP §2's table |
| Two monitors called SCM | wrong docs, wrong files | always "Small Computer Monitor" in full |
| Users expect their own mix of modules | requests | §3.1 leaves the way open |

---

## 11. Decisions (accepted 2026-12-24)

| # | Decision | Accepted | Alternative, not taken |
|---|---|---|---|
| **D1** | Provenance | Klive's own code from schematics and datasheets; the kits' software read for facts | |
| **D2** | Software | **Ship only Small Computer Monitor 1.0**, unchanged, with its non-commercial notice; everything else is the user's file | ship nothing, as for the Z80-MBC2: Run then works only as the ROM until the user adds a file |
| **D3** | Which kits | **Classic II, Mini II, Pro and Zed Pro**, in that order of work but for the Mini II, which comes with the Pro | only Classic II and Pro: saves the Zed's paging and RomWBW |
| **D4** | Structure | one core, one machine `rc2014`, kits as model profiles | a machine per kit |
| **D5** | Paging | 8K units; Pageable ROM sizes below 8K left out; ROM is not writable | |
| **D6** | UARTs | shared chips `mc6850.c` and `z80-sio.c`, asynchronous modes only | |
| **D7** | Flow control | paced by default, RTS always obeyed; the board's behaviour as a setting | the board's behaviour by default |
| **D8** | Terminal | the MBC2's: VT100, 80 x 24, typing by character | |
| **D9** | The card | a raw image file, as written to a real card | a folder of drive files, as on the MBC2 |
| **D10** | ROM | shipped monitor or a file; the jumpers as a menu | |
| **D11** | Run | through SCM at 8000h; code at 0000h runs as the ROM | |
| **D12** | Assembler | `.model RC2014` = 15, default origin 8000h | |
| **D13** | Digital I/O | fitted by default, shown on the strip | off by default, as the kits are sold |
| **D14** | Zed II (16C550) | milestone (h) | in version 1 in place of the Zed Pro, since the shop now points to it |

So: the Small Computer Monitor ships, its notice and bytes confirmed (D2), version 1 has four kits (D3), and the Zed II
waits for milestone (h) (D14).

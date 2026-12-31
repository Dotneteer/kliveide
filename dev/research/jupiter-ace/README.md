# Jupiter Ace research pack

Facts and options for adding the Jupiter Ace to Klive. This file covers the machine: models, hardware, files,
rights, other emulators, and how it maps onto Klive. `FORTH_TOOLS.md` covers its Forth and the tools Klive could
offer for it. This is research, not a plan: nothing here is decided or built. §11 lists the decisions for the author.

Compiled 2026-12-30. **UNCONFIRMED** marks what no source read settles (collected in §12). **DERIVED** marks what was
worked out here from a cited source.

## 1. Summary

- **The machine is small and suits Klive.** A Z80 at 3.25 MHz, 8K of ROM, 3K of RAM, a 32 x 24 character
  screen with a redefinable font, a one-bit speaker, a Spectrum-like keyboard matrix and tape. The shared Z80 already has
  every hook it needs (§9).
- **"Models" are mostly one design.** Issues 00, 1 and 2 differ in board repairs and layout. What a program can see is the
  RAM size and, on the American Ace 4000, a 60 Hz picture (§3).
- **Three details separate a good emulation from a rough one:** WAIT states at one address of each video RAM
  and not at the other, an interrupt held for 8 lines, and a data-bus value during the interrupt that comes from
  video RAM. The game *Valkyr* needs the last one, and MAME gets it wrong (§5).
- **The Forth is where Klive can add most.** Source text can be compiled by the Ace's own ROM and debugged
  by source line. One other tool, Retrocore, merged this on 2026-12-29 (§8).
- **The ROM is the user's file until its owner says yes** (decided 2026-12-30). Its rights went to Andrews UK Limited
  in 2015, by that company's account. No public licence was found, only an informal e-mail of 1998 (§7). Annotating it
  needs no decision (§7.1).

## 2. Sources

| Short | What | Notes |
|---|---|---|
| **MAN** | Steven Vickers, *Jupiter Ace Forth Programming*, archive.org text of `vickers_steven_jupiter_ace_4000_forth_programming` | By chapter. The primary source; the text is OCR |
| **ARC** *page* | The Jupiter Ace Archive, `https://jupiter-ace.co.uk/<page>.html` | All rights reserved: facts only |
| **NOC** | Martin Korth (nocash), *Sinclair ZX Specs*, "Jupiter ACE" sections, copy at k1.spdns.de | Read off the schematic |
| **MAME** | `src/mame/cantab/jupace.cpp`, `src/lib/formats/ace_tap.cpp` at `97f2dd1179d94bc5dad4c0608c97bf2d50ef8869` | BSD-3-Clause |
| **SE** | Retrocomputing Stack Exchange question 20350, answers 20393, 24468 and 30578 | The interrupt bus value |
| **MT** | mametesters.org issue 8916 | The same, as a MAME bug |
| **AW** | `pgas/ace-web`, `docs/cycle-accuracy.md` at `e3cbebc5dfc8475c350742d018a9e51adebb650e` | **GPL-2.0**: only this document was read, for facts; no source |
| **RC** | `JeremyKuhne/Retrocore`, `docs/JupiterAce.md` at `d0f9345ceb909c151e2a13f2e532c1a9b445e219`, and pull requests 1564, 1568, 1577 | MIT |
| **M4** | *Minstrel 4th Build Instructions* v4.26b, and blog.tynemouthsoftware.co.uk (2022-08, 2025-05) | The modern clone |
| **TPL** | `McKlaud76/JACE-TAP-templates` at `7c63b36e964d35e140d7ece99ae6a1c0acaf318c`, `TAP/*.tap` | BSD-2-Clause; its bytes were decoded here |
| **FAQ** | Paul Robson, *The Jupiter ACE FAQ*, 1997, copy at k1.spdns.de | Early, and wrong in places |
| **AUK** | `https://jupiterace.uk/`, the site of Andrews UK Limited | The rights holder's own account |

**What was not read, on purpose.** Klive writes ROM annotations from scratch (rule D4,
`dev/ai/rom-annotations/README.md`). These describe the Ace's ROM and are **off limits** to whoever annotates it:
Geoff Wearmouth's listing (ARC `romlisting`), `pgimeno/JupiterROMDisassembly`, `monsonite/Jupiter-ACE`, the listings in
`ivanizag/aceforth`, Retrocore's `Roms/*.asm` and its `docs/conversions/JupiterAce.md`. None was opened here. **FAQ §8 was
read**, and it lists about 25 ROM addresses with descriptions. Only its IY value is used below, marked as unproved. An
annotation author should start from the bytes, not from this session.

## 3. Models

| Model | RAM | Picture | What differs | Source |
|---|---|---|---|---|
| **Jupiter Ace**, issues 00, 1, 2 (1982) | 3K; 1K of it for programs | 50 Hz | Issue 00 has track faults fixed with wires; issue 1 corrects them; issue 2 has cut-outs to fit the Ace 4000's case. No difference a program can see | ARC `hardware_Issue_00`, `_01`, `_02` |
| **Jupiter Ace 4000** (1983) | 3K | 60 Hz in the USA (ARC; RC cites the 4000's own manual) | "Issue 3" board, monitor socket, ROM-deselect line on the edge connector, sturdier case, **the same ROM**. About 800 made. Some European ones exist, details unknown | ARC `ace4000` |
| **Jupiter Ace 16+** (1983) | 19K | 50 Hz | A standard board with the 16K pack. Announced, never released | ARC `jupiterace16` |
| **Ace 4000 + TKS** | + 8K EPROM or battery RAM | | A turnkey board that boots an application through ROM-deselect. No proof that any was sold | ARC `jupiterace-tks` |
| **Minstrel 4th** (2020), **4D** (2022) | 49K | 50 or 60 Hz | Modern compatibles: 3.25 or 6.5 MHz, up to 13K (4th) or 15K (4D) of ROM in banks, dual-port video RAM, **no WAIT states**, RC2014 bus | M4 |

RAM packs matter more than board issues. They add 16K, 32K or 48K from 4000h, which gives 19K, 35K or 51K (ARC
`doc_memorymap`). 19K was the most common configuration (FAQ §7); one tape in the TOSEC
collection needs 35K (RC).

**Recommendation.** Machine `ace` with two models, `ace` (50 Hz) and `ace4000` (60 Hz), and the RAM pack as a
machine setting, as the VIC-20 has it (`MC_VIC20_RAM`), with 16K by default. Board issues, the 16+ and the TKS get
a sentence in the user guide. The Minstrel 4th is a good later model: it reuses the core without WAIT, and its RC2014 bus
meets chips Klive already has (MC6850, YM2149). Offer the Ace 4000 only once its line count is settled (§12 Q1).

## 4. Memory and ports

| Address | Content | Source |
|---|---|---|
| 0000-1FFF | ROM, 8K (two 4K chips) | MAME; ARC `acechips_rom` |
| 2000-23FF | Screen RAM, **CPU first**: no wait, and the picture shows white dots | MAN ch. 14 ex. 1; NOC |
| 2400-27FF | The same 1K, **picture first**: the CPU waits. 2400-26FF is the screen, 2700 holds 0, 2701-27FF is the PAD | MAN ch. 14; ARC `doc_memorymap` |
| 2800-2BFF | Font RAM, CPU first, **write only** | MAN ch. 14; NOC |
| 2C00-2FFF | The same 1K, picture first, write only: 128 characters of 8 bytes | MAN ch. 12, 14 |
| 3000-3FFF | 1K of RAM, four times. Used from 3C00: 64 bytes of system variables, then the dictionary | ARC `doc_memorymap` |
| 4000-FFFF | RAM pack, or open bus | NOC |

A font read is not a clean FFh: D7 reads true, and D0-D6 mix with the address lines (SE 30578, on a clone).

**Port FEh** is every even address (A0 = 0) (NOC, MAME):

| | |
|---|---|
| Read, bits 0-4 | Keyboard rows, selected by a 0 on A8-A15 |
| Read, bit 5 | Tape in |
| Read, any | Pulls the speaker **in** |
| Write, bit 3 | Tape out |
| Write, any | Pushes the speaker **out** |

So the speaker follows the *kind* of access, not a data bit. The Spectrum's beeper code cannot be reused unchanged.

**Keyboard.** The matrix is the Spectrum's except for the bottom row (MAME, FAQ §7):

| Row | Bit 0 | 1 | 2 | 3 | 4 |
|---|---|---|---|---|---|
| A8, FEFEh | SHIFT | SYMBOL SHIFT | Z | X | C |
| A15, 7FFEh | SPACE | M | N | B | V |

**Add-ons** seen in software: the Boldfield joystick at port 01h, bits 0-3 up, down, right, left and bit 5 fire, active
high (ARC `hardware_joystick-AC5`), and an AY-3-8910 with register select at DDh and data at DFh (ARC
`hardware_lex-van-ay-3-8910`). MAME puts its AY at FDh and FFh, so there was more than one board.

## 5. Timing

| | Dots | T-states |
|---|---|---|
| Picture | 0-255 | 128 |
| Right border | 256-319 | 32 |
| Sync | 320-351 | 16 |
| Left border | 352-415 | 32 |
| **Line** | **416** | **208** |

A frame has 312 lines: the picture is 0-191 and the vertical sync 248-255 (NOC). **DERIVED:** 64,896 T-states, 50.08 Hz.

**WAIT.** A memory access to 2400-27FF or 2C00-2FFF waits while the beam is in the picture (dot below 256, line below
192), so for up to 128 T-states (AW and RC, both from the schematic). MAME does not model it. The 2000 and 2800 addresses
never wait and disturb the picture instead. Gate delays, and so the exact dots of that disturbance, are unmeasured.

**Interrupt.** /INT is the vertical sync itself: low for 8 lines, 1664 T-states. A handler that enables
interrupts sooner is entered again (NOC).

**The byte on the bus at an interrupt** decides where IM 2 code goes. Sources disagree, and the best evidence is:
- *Ace User* 4 (1983) says always 20h, and tests on several original machines saw 20h, not FFh (SE 24468, 20393).
- The reason, found on a close clone: during those lines the video circuit reads screen addresses 23E0-23FF (= 27E0-27FF), and
  the CPU sees the character code **OR** that character's font row. These bytes are normally spaces, so 20h (SE 30578).
- *Valkyr* depends on it and fails in MAME, which returns FFh (MT).

Klive should compute the value and not fix it at 20h. The rule comes from a clone and assumes a typical input threshold.

**Picture.** White on black, black border, bit 7 of a code inverts the character (NOC).

## 6. Files

### 6.1 Tape: `.tap`

Pairs of blocks, each with a 2-byte length. The first is a 25-byte header, and each block ends with an XOR checksum (ARC
`faq_ace_tap_format`, `doc_AceTapeFormat`):

| Offset | Size | Field |
|---|---|---|
| 0 | 1 | 0 = dictionary, otherwise bytes (20h) |
| 1 | 10 | Name, space padded |
| 11 | 2 | Length |
| 13 | 2 | Address; 3C51h for a dictionary |
| 15 | 2 | Address of the newest word's name-length byte |
| 17 | 8 | CURRENT, CONTEXT, VOCLNK, STKBOT. Spaces in a bytes file, from 15 on |

**An Ace `.tap` is not a Spectrum `.tap`.** It has no flag byte (00/FF), and the checksum leaves it out. Checked here on
TPL's three files: header blocks are 26 bytes (first bytes `1A 00`), and all eight checksums agree. NOC's
"0019h" for that length is wrong. A Spectrum file starts with `13 00`, so **the first word tells them apart**.

Loading a dictionary relocates it, so programs can be loaded on top of each other. There is no autostart for `LOAD`; games
use tricks with `BLOAD` into the input buffer or EXWRCH (NOC).

Pulses, measured by AW on the original ROM, against the Spectrum's (**DERIVED** conversion):

| | Ace, T at 3.25 MHz | Ace, µs | Spectrum, µs |
|---|---|---|---|
| Pilot | 2011 (8192 header, 1024 data) | 618.8 | 619.4 |
| Sync | 601, 791 | 184.9, 243.4 | 190.6, 210.0 |
| Bit 0 / 1 | 802 / 1592 | 246.8 / 489.8 | 244.3 / 488.6 |

### 6.2 `.tzx`, `.wav`, `.ace`

- `.tzx`: Klive's reader already names the Ace (`TzxComputerType.JupiterAce`). Its pulse blocks work at 3.5 MHz units.
- `.ace`: a snapshot of 2000h to the end of RAM. `ED n b` repeats b n times, and `ED 00` ends the file. ACE32
  keeps its settings and the Z80's registers in the unused mirror from 2080h and 2100h, 32 bits each (ARC
  `faq_ace_snapshot_format`; MAME's loader agrees). Some files hold junk there: MAME checks 2080h first.

RC ran the TOSEC collection: all 195 `.ace` files resumed, and 175 of 179 `.tap` files loaded with their first command.
The other four have bad checksums.

## 7. Rights

| What | State |
|---|---|
| **The ROM** (MAME: `rom-a.z1` CRC `dc8438a5`, `rom-b.z2` CRC `4009f636`) | Jupiter Cantab → Boldfield Computing (1984: the machine, the stock and the "FORTH rights") → Boldfield's former directors (kept out of the sale of its IT business; AUK dates this 2006 on one page and 2005 on another) → **Andrews UK Limited** (2015) (AUK `provenance-trail`, `archive`). The company says it holds documents for each step. **No licence for the ROM was found**, and no page names the ROM's copyright |
| **The 1998 e-mail** | Paul Downham of Boldfield, then the holder by AUK's account, to Edward Patel, xAce's author. He recalls giving the ROM listing away and expects no objection to the emulator. It is informal, answers one person, and names neither redistribution nor other projects (full text: ARC `roms`, and `boldcomp.email.txt` in `lawrencewoodman/xAce` at `52d89b20`) |
| Projects that ship the ROM | xAce, CanAce and `BlairLeduc/pico-jupiter-ace` (`a90c1756`) rely on that e-mail; the last says so openly, keeps the ROM outside its licence and offers removal. `esp32-systems/jupiter-ace` (`9205565d`) states a permission given **personally** to Paul Robson about twenty years ago, which does not extend to Klive. ACE32 (1997) had only its author's opinion (FAQ §6) |
| A project that does not | ZXMetalCircle 1.16 (2026-12-23) leaves the ROM out, says it has asked Andrews UK, and sends users to the Archive's download (`https://jupiter-ace.co.uk/roms.html`) |
| Retrocore's ROM source (MIT) | It assembles **byte for byte** into the original (RC PR 1568). A new source text does not make the resulting image free |
| Software | The Archive's permissions cover that site only (ARC `index_permissions`). It lists some titles as public domain, among them Jupiter Cantab's demo tape. Test programs for Klive should be Klive's own |

Three ways to handle the ROM:

| | For | Against |
|---|---|---|
| **A. Ask Andrews UK** | Clean, and a chance of goodwill | An answer may not come |
| **B. The user's file**, as TEC-1's JMON | No rights question | No machine out of the box; ROM tests skip in CI |
| **C. Ship by the author's decision**, as the Commodore ROMs | Works out of the box; the 1998 e-mail and long practice speak for it | No licence, and here there is an active, reachable owner |

**Decided by the author (2026-12-30):** A, with the machine built on B's file handling meanwhile, so that nothing waits
for the answer. Until a written yes arrives, the ROM is never shipped, committed or fetched in CI. Contacts: the
company's `info@andrewsuk.com` (`https://andrewsuk.com/contact`) or the form at `https://jupiterace.uk/contact-us/`. Ask for: the unmodified 8K ROM, inside Klive's installers and in its public
repository, free of charge, with the copyright line they want; and whether annotations of it may be published. Record
the answer here, with its date and exact terms.

This is a reading of published statements, not legal advice.

### 7.1 Annotating the ROM

**Annotations and the ROM are separate files.** A ROM sidecar (`.rom.dis`) holds labels, comments, regions and the CRC-32
of each page; it holds no ROM bytes. The author's own words can therefore be published without the ROM.
How far a detailed annotation is free of the ROM's copyright is a legal question this pack does not answer.

**It can start now, before Klive has an Ace** (read from the code, not tried with an Ace ROM):

1. Put the 8192-byte ROM (low chip first) in a folder outside the repository, for example `ace.rom`.
2. In the IDE run `rom-ann-new <absolute path>/ace.rom`. `romTargetOf` accepts any file; an unknown ROM gets an empty
   sidecar, `ace.rom.dis`, beside it, and the editor finds the bytes there (`romSidecarMatch.ts`, place 1).
3. An unknown page is decoded as plain Z80. Mark the threaded definitions as `words` and names and tables as `bytes`.

What is missing until there is an Ace machine: execution history, breakpoints and the coverage run, which D4 names as
the way to prove what is code. The listing also does not name the word a threaded cell points to; that would be a
decoder for a new ROM kind (`FORTH_TOOLS.md` §2 has the header layout).

**Shipping the sidecar without the ROM:**

| Part | State |
|---|---|
| The IDE | `workingCopyOf` finds a shipped sidecar by the page's CRC, whichever file the bytes came from, so a user's own ROM gets the shipped annotations |
| `rom:annotations` | `buildRomIndex` reads every sidecar's ROM from `src/public/roms`, so it fails without the file. It must take the CRC from the sidecar's `pages` for a ROM that is not shipped |
| `shippedRomSidecars.test.ts` | Checks CRC, label positions and level against the bytes. Those checks must skip when the local ROM is absent, as the JMON tests do |
| ROM Annotations menu | `romAnnotationCatalog.test.ts` wants every listed file to exist; an unshipped ROM needs its own kind of entry |

Rule D4 applies in full: the listings named in §2 stay closed to the annotation's author.

## 8. Other emulators

| | Licence | Worth knowing |
|---|---|---|
| **Retrocore** | MIT | The benchmark. Board with WAIT and snow, `.tap`/`.tzx`/`.wav`/`.ace`, and Forth source files compiled by the ROM with breakpoints, steps and call stacks by line, in VS Code (RC) |
| **MAME `jupace`** | BSD-3 | No WAIT, FFh at interrupts. Good as an oracle for the CPU and the picture |
| **ace-web** | GPL-2 | The most detailed timing notes, by its own account "not cycle perfect". Do not read its source for design |
| **Others** | mostly GPL | xAce, CanAce, SpudACE, ACE32 (DOS, the origin of `.ace`), FPGA cores without a licence. Named by ARC, FAQ and GitHub; not examined |

Test programs to run as oracles: `pgimeno/jupace-testrom` (IM 2 value; its licence was not checked).

## 9. How it maps onto Klive

| Need | What Klive has | Work |
|---|---|---|
| CPU, debugger, history, coverage | `src/emu/z80/wasm/` | None; include it as every core does |
| WAIT at 2400 and 2C00 | `Z80_DELAY_MEMORY_READ`/`_WRITE` | Small: one range test and a beam test |
| The IM 2 byte | `Z80_INT_ACK` runs before `processInt` reads `cpu.interruptVector` | Small: the hook sets it. No change to the shared Z80 |
| Interrupt for 1664 T | The frame loop of a core | Small |
| Picture | The ZX81 core's raster, simpler here: no CPU involvement | Medium, with the snow |
| Keyboard | `zx-spectrum-keyboard.c`, as the ZX81 reuses it | Small, plus a new key map and virtual keyboard |
| Tape | `TapReader`, the TZX blocks, fast load by ROM trap | Medium: the flag byte, other pulses |
| Machine code | The assembler: a new `.model` | Small. See `FORTH_TOOLS.md` §5 |
| Registration | 23 files name the ZX81; `git grep MI_ZX81 -- src` lists them | Medium, routine |

Traps to plan for:
1. **`.tap` now has another meaning.** A file must be recognised by content (§6.1), and a Spectrum tape in an Ace refused with
   a message, as `src/common/commodore/tapProblems.ts` does for the Commodore's.
2. **The speaker** follows reads and writes (§4).
3. **RAM size changes RAMTOP**, and the stack sits just under it. Snapshots and saved states must carry the setting.
4. **Typing** must wait until Forth takes keys. It ignores the keyboard while a line runs (RC).

## 10. Suggested order

Sizes are relative to each other: S, M, L.

| Step | Result | Size |
|---|---|---|
| 0 | Decisions of §11; ROM landmarks found by running the ROM; the open questions a test can settle | S |
| 1 | Core: memory, picture, WAIT, interrupt, keyboard, speaker; harness that boots, types and reads the screen | M |
| 2 | Tape, snapshots, models, menus, virtual keyboard, state files. **The Ace is usable** | M |
| 3 | `.model JupiterAce`, Run, Debug and export of machine code; user guide | M |
| 4 | Forth source files: editor, build through the ROM, Run, export | M |
| 5 | Forth panels: dictionary, stacks, decompiler, save back to source | M |
| 6 | Source-level Forth debugging | L |
| 7 | Optional: Minstrel 4th, AY, joystick, ROM annotations | M each |

Steps 1-3 stand on their own. Steps 4-6 are what makes the Ace interesting in an IDE. The ROM annotations help step 6
but are not required for it.

## 11. Decisions for the author

| # | Question | Recommendation |
|---|---|---|
| D1 | The ROM: ask, user's file, or ship? | **Decided 2026-12-30:** ask Andrews UK, and build on the user's file meanwhile (§7). Annotations can start either way (§7.1) |
| D2 | Models | `ace` now, `ace4000` once Q1 is settled, Minstrel later (§3) |
| D3 | Default RAM | 19K |
| D4 | How Forth source is compiled | By the Ace's ROM (`FORTH_TOOLS.md` §3) |
| D5 | Does the first release include Forth debugging? | No: ship steps 1-4, then 5 and 6 |
| D6 | May Retrocore's MIT **code** be read or reused? | Decide first. Its ROM source stays off limits under D4 of the annotations either way |

## 12. Open questions

| # | Question | What is known | How to settle it |
|---|---|---|---|
| Q1 | Lines per frame at 60 Hz | 264, with sync at 224 (NOC); 262, with sync at 223, for a modification that was never tried (ARC `hardware_60hz_ace`). **DERIVED:** 59.19 or 59.64 Hz | An Ace 4000's schematic or owner |
| Q2 | The crystal | 6.5 MHz in the schematics; a photographed part says 6.5536 (ARC `acechips_misc_parts`) | Use 6.5 |
| Q3 | Exact dots of snow, and WAIT at the picture's edges | Ideal logic only (AW) | A real machine; keep it one constant |
| Q4 | The interrupt byte on originals | 20h seen; the OR rule comes from a clone | *Valkyr*, and the test ROM |
| Q5 | Open-bus reads above the RAM | Not documented | One constant |
| Q6 | Colour board, disk interfaces | Named by MAME and ARC; not studied here | Leave out |
| Q7 | Is the ROM's copyright with Andrews UK? | Its site claims the "FORTH rights" passed in 1984 and the project in 2015; the copyright is not named (§7) | Ask them |

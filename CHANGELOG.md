# Klive IDE Changelog

## 0.74.0 (2027-01-02)

### Highlights

- **ZX Spectrum Next:** its system software is no longer part of Klive. The first time you select a
  Next, also after updating from an earlier version, Klive offers to download it from SpecNext's
  official repository.
- **Klive in your language:** the whole app is translated again into Spanish, Portuguese (Brazil and
  Portugal), German and Hungarian.
- **`.nex` files:** each successful build saves one in your project folder, and `.savenex append` adds
  your own data to it.

### Features

- **The `.nex` file in your project folder:** each successful build of a ZX Spectrum Next program,
  Run and Debug included, now saves its `.nex` file in the project's `build` folder. Settings ›
  General turns this off or names another folder, relative to the project folder; the build creates
  the folder when it does not exist.
- **`.nxp` palette files:** the ZX Spectrum Next palettes that Gfx2Next and similar tools write
  beside a `.nxi` picture now open in the palette editor. They open read-only; for a 512-byte file,
  **Allow editing** turns on the same editing as a `.pal` file has, and saves every change to the
  file. The 256-byte (RGB332) and 32-byte (16 colors) variants are always read-only.
- **Extra data in `.nex` files:** `.savenex append "data/day.bin"` puts a file's bytes after the
  last bank of the `.nex` file, for levels, music or packed pictures. With
  `.savenex filehandle "open"`, the program reads them from the handle it gets in C; the assembler
  warns (Z0353) when the handle is closed. The export summary names the size of the data. The NEX
  viewer shows the offset and size of the extra data in any `.nex` file, and opens it as a memory
  dump.
- **The ZX Spectrum Next's system software is now a download from SpecNext:** System/Next with
  NextZXOS belongs to SpecNext Ltd, so Klive no longer includes its ROMs or an SD card. The first
  time you select a Next model, a dialog offers to download the release that model needs (54 to 77
  MB) from SpecNext's official GitLab repository, with the progress and a folder you can change;
  **Use a Copy...** takes a release you downloaded yourself. You need to be online for this step
  only, and every Next user has to do it once, also after updating from an earlier version; your SD
  cards stay as they are. If you decline, Klive keeps the machine you were using, or starts a ZX
  Spectrum 48K and says so. **Machine › SD Card › System/Next Downloads** lists and deletes the
  downloaded releases, `klive run` and `klive test` use them too (`--next-distro <folder>` names
  another folder), and the About dialog names the owners and the license. The annotations of the
  FPGA's anti-brick boot ROM are gone with that ROM.
- **The whole app is translated again:** every menu, dialog, panel, command message and compiler
  message is now available in Spanish, Portuguese (Brazil), Portuguese (Portugal), German and
  Hungarian. About 3,700 texts added since the languages arrived, such as the DMA, interrupt and
  palette tools, the File Manager, the Audio Mixer and the newer machines, were still in English.
  The translations were made by AI and have not been reviewed by native speakers; **Help translate**
  on **Settings › Language** says how to correct one.

### Fixes

- NEX viewer: a program that starts at `$8000` with the default entry bank, as a plain `.model next`
  program does, was reported as broken because the file did not contain bank 0. The viewer now
  reports a missing entry bank only when the program starts in it.
- Palette editor: a vertical scrollbar was always there, even when the whole palette fitted, and the
  color scales were centered beside the palette. The scrollbar now appears only when it is needed,
  and the scales start at the top.
- Palette editor: Undo and Redo changed the colors on the screen but did not write them to the
  `.pal` or `.npl` file, so the file kept the undone change until the next edit. They now save the
  file as every other change does. Redo could also bring back a change that was undone before a
  newer one was made; a new change now drops the undone ones.
- Palette editor: the keys `8` and `9` did nothing, although the editor's help lists them. `8` now
  limits the Blue scale to the four levels an 8-bit color can have, as NextReg `$41` stores them,
  and `9` returns to all eight.
- Some `.savenex` settings made `.nex` files that NextZXOS loaded wrongly: the picture was garbled
  and the program damaged. A "hires-color" loading screen now loads correctly. A palette goes into
  the file only with a "layer2" or "lores" screen, the only ones the loader reads a palette for, and
  `.savenex copper` is left out, as the loader does not read Copper code; the assembler now warns
  about both (Z0355, Z0354).
- ZX Spectrum Next: in some programs the NMI menu opened only once; after it was closed, the
  Multiface NMI button (`F9`) did nothing. The Multiface ROM's own code passes addresses that are
  DivMMC entry points in the 48K ROM, and Klive paged in the DivMMC there, which then refused every
  later NMI. As on the hardware, code running from the Multiface no longer triggers the DivMMC.
- The `show-palettes` command, given an unknown device, answered with the literal text `{device}`
  instead of what was typed.

## 0.73.0 (2026-12-30)

### Highlights

- **The VIC-20 and the VIC-1001**, with drive 8, tapes, cartridges and up to 35K of extra memory, and
  projects you Run, Debug and export.
- **The RC2014:** seven of Spencer Owen's Z80 kits, from the Classic II to the Zed Pro II, with their
  serial terminal, Compact Flash cards, CP/M and RomWBW.
- **The Z80-MBC2:** Fabio Defabis's single-board Z80 computer, which starts CP/M, Basic, Forth and more
  from your folder of SD card files.
- **LZ80N for the ZX Spectrum Next:** build, run and export `.lz80n` programs, and debug them statement
  by statement.
- **Commodore 64 cartridges:** run your code as a cartridge, and keep what a game writes to an
  EasyFlash.
- **`SAVE` to tape writes complete tape files** on the ZX Spectrum 48K, 128K, +2A/+3 and Next, where
  some of them held only the header.

### Features

- **EasyFlash cartridges can be written on the Commodore 64:** a game that keeps its high scores or
  saved games in the cartridge now does so in Klive. What the program writes is saved into the
  `.crt` file by itself, as disks are.
- **PETSCII text in the Klive 6502 assembler:** `petscii("...")` and `scrcode("...")` turn a string
  or a character into the Commodore 64's PETSCII or screen codes, wherever an expression does:
  `.defn petscii("hello\r")`, `cmp #petscii('q')`, `.defm scrcode("score")`. Letters convert as in
  ca65, and plain strings stay ASCII.
- **Run your Commodore 64 code as a cartridge:** Machine › Cartridge › Run as Cartridge makes Run
  and Debug write the build as a `.crt`, put it into the expansion port and power the machine on,
  with breakpoints working from the first instruction. The `klive.runcart` command does it once. It
  also runs your code on the C64 Games System, which has no BASIC to start it from.
- **The Z80-MBC2.** Klive emulates Fabio Defabis's single-board Z80 computer of 2018, which has no
  ROM: its firmware loads a program and serves the disks, the serial line and the interrupts. The
  emulator window is its terminal, with the board's lights and buttons under it, and you type on any
  keyboard layout. Choose the folder with the board's SD card files in Machine › SD Card, and it
  starts Basic, Forth, CP/M 2.2, CP/M 3, UCSD Pascal, Collapse OS or Fuzix. The File Manager, the
  Disk Explorer and the `disk` command read and write its CP/M disks. Create a Z80-MBC2 project and
  Run or Debug it without a card, or run it under CP/M 2.2 with Machine › Run Programs; export it as
  Intel HEX, `AUTOBOOT.BIN` or a CP/M `.com` file. The I/O Log and the disassembly name the
  firmware's operations, the Z80-MBC2 IOS panel shows what the firmware is doing, and breakpoints
  can belong to one memory bank.
- **The Z80-MBC2's port expander and printer.** Fit the port expander in Machine › Modules, and a
  panel under the board's lights shows its 16 pins with a light for each; click an input to connect
  it to ground. The printer adapter writes everything the machine prints to the text file
  `mbc2-printer.txt` in the KliveExports folder, and Machine › Modules › Open the Printed Text opens
  it. In CP/M 2.2, type `MBASIC SPP` to turn the printer on.
- **The RC2014.** Klive emulates Spencer Owen's Z80 computer kits: the Classic II, the Mini II,
  alone or with its CP/M board, the Pro and the Zed Pro. The emulator window is the kit's serial
  terminal, with its lights, its RESET button and the Digital I/O module under it. The first four
  start in the Small Computer Monitor, which comes with Klive; choose your own ROM file for BASIC,
  CP/M or, on the Zed Pro, RomWBW, and a Compact Flash card image in Machine › RC2014. The File
  Manager, the Disk Explorer and the `disk` command read and write the CP/M drives of a card. Create
  an RC2014 project and Run or Debug it through the monitor, or assemble it at $0000 and it runs as
  the ROM chip itself; export it as Intel HEX or as a binary for an EPROM. The I/O Log and the
  disassembly name the registers of the 68B50, the SIO/2 and the card, two panels show the serial
  chip and the memory pages, and breakpoints can belong to one memory bank.
- **RC2014 Zed II and Zed Pro II, a clock and a sound module.** Two new models have the 16C550
  serial chip, with its buffers and its own RTS, and run RomWBW. In Machine › RC2014 you can fit the
  DS1302 Clock Module, which keeps RomWBW's settings, and the YM2149 Sound Module, with its channels
  in the Audio Mixer. Programs can erase and write the Zeds' flash ROM; Klive never changes your
  file, and Save the ROM Chip... writes a new one. The File Manager, the Disk Explorer and the
  `disk` command (`-slice`) read and write the slices of a RomWBW card.
- **Run programs under CP/M on the RC2014.** On the Mini II CP/M and the Pro, Machine › RC2014 › Run
  Programs › Under CP/M 2.2 makes Run and Debug start CP/M from your ROM and card, and run your
  program there as KLIVE.COM. The program is on a drive that exists only in Klive, so your card is
  not changed. The Export dialog and `expc` write the program as a .COM file too.
- **LZ80N for the ZX Spectrum Next.** Klive builds, runs and exports `.lz80n` programs with Zsolt
  Tarczali's LZ80N compiler (version 2.1.0 or later). The `lz80n-setup` command downloads a release
  for Windows, macOS or Linux, or uses a compiler you already have. There is a project template,
  syntax highlighting, compiler errors that take you to the source line, and `klive build` and
  `klive run` support on the command line.
- **The VIC-20.** Klive runs Commodore's VIC-20 (PAL and NTSC) and the Japanese VIC-1001, with the
  VIC's picture timed as on the real chips, its three voices and noise, the on-screen keyboard,
  drive 8, `.tap` tapes and cartridges. Settings › Machine › RAM expansion fits 3K to 35K of memory,
  and opening a `.prg` fits what the program needs. Plug a joystick, paddles or a light pen into the
  control port. Create a VIC-20 project, write it for the Klive 6502 assembler or your own ca65,
  then Run or Debug it, also from a disk or as a cartridge, and export it as a `.prg`, `.d64`,
  `.tap` or `.crt` file. The debugger works as on the C64, drive 8's own 6502 and step back
  included, with new VIC and VIA panels.
- **Source-level debugging for LZ80N.** With LZ80N 2.2.0 or later, you can set breakpoints in
  `.lz80n` files and step through your program statement by statement, in included files, `asm`
  blocks, banked functions and interrupt handlers too. The Call Stack and Variables panels show
  functions, records, arrays (`far` ones included) and the values of every call of a recursive
  function, and watches take LZ80N expressions such as `balls[i].pos.x`. Errors in `asm` blocks now
  lead to your source line.

### Fixes

- Assembler: a `.defm`, `.defn` or `.defc` whose expression could not be evaluated (an undefined
  symbol, an unknown function) stopped the whole compilation with "Unexpected expression value"
  instead of reporting the error on its line.
- ZX Spectrum 128K and +2A/+3/+2E/+3E: saving a program to tape did not work. A `SAVE` from the
  128K, or from 48 BASIC on the others, made a tape file with the header only, and one from +3 BASIC
  made no file. All of them now make a tape file that has the header and the data.
- ZX Spectrum 48K and Timex machines: a `SAVE` to tape at a clock speed above normal made a tape
  file with the header only. The file now has the data too.
- ZX Spectrum Next: `SAVE` to tape now makes a complete tape file at every CPU speed. At 3.5 MHz the
  file had the header only, and at 7, 14 and 28 MHz there was no file at all.
- SJASMPLUS and z88dk integration dialogs: downloading an SJASMPLUS release that was already in the
  folder failed, showed only "Not tested", and disabled Test again. Klive now tests and offers the
  copy you have, and a failed download says so. SJASMPLUS downloads go to `~/sjasmplus` unless you
  pick another folder, a passed SJASMPLUS test is shown in green, and the Release rows of both
  dialogs are no longer crowded.
- The Commodore key of the Commodore 64's on-screen keyboard showed a misshapen Commodore logo. It
  now has the shape printed on the real keys.
- The Execution History drew an instruction's address over its first bytes on the Commodore 64,
  whose `KERNAL` label is longer than other machines' bank labels. The address column now fits the
  machine's longest label.

## 0.72.0 (2026-12-21)

### Highlights

- **Three Z80 trainer boards:** the Southern Cross, the TEC-1 in four models and the TEC-1G, each
  with a working front panel, Run, Debug and Intel HEX export.
- **Sinclair BASIC listings:** write Spectrum BASIC as a text file that the ROM itself checks, run it,
  and export it to tape or disk.
- **Files changed by other programs reload by themselves** in every tab and floating window.
- **Faster Commodore 64 emulation:** a frame takes about 40% less time.
- **Boriel BASIC 2.0.2** replaces 2.0.0.

### Features

- **The Southern Cross**: Craig R. S. Jones's Z80 single-board computer with its SCM 1.8 monitor. It
  has no screen, so the emulator shows its front panel: six seven-segment digits that look as a
  multiplexed display looks to the eye, the HALT light, and the hex keypad, which you click or type
  on the PC keyboard. The speaker plays through the Audio Mixer, and Machine › SLOW Clock runs the
  board's slow clock. Create a Southern Cross project, write it with `.model SouthernCross` and the
  monitor's system-call names, then Run, Debug, or export it as Intel HEX; File › Open runs `.hex`
  programs. The new I/O Log document lists every port access with the board's names for its ports
  and bits, the Southern Cross Ports panel shows the display latches and the keypad, and the monitor
  ROM is annotated from its own source.
- **The TEC-1.** Klive emulates Talking Electronics' Z80 trainer kit of 1983 and its revisions to
  the TEC-1F as one machine with four models. The front panel shows the six digits as the eye sees
  them, with the keypad under them; a key raises the Z80's NMI, as on the board. MON-1, 1A, 1B and 2
  and the TEC-1F's SCM 1.8 are included, and you can load your own JMON and utilities ROMs. Machine
  › Clock sets the speed control or the crystal, and MON SELECT picks a half of the 2732. Run and
  Debug type the monitor's own keys to start your code; Export writes Intel HEX, which File › Open
  File… runs. The debugger has a TEC-1 Ports panel, and the I/O Log shows every key's interrupt.
  Every monitor Klive ships comes with ROM annotations at level 2, so the disassembly names its
  routines and explains them.
- **The TEC-1G.** Klive emulates the TEC-1 group's descendant of the TEC-1: a Z80 at 4 MHz with a
  20x4 LCD, the TEC-1's hex keypad and six digits, a matrix keyboard, a joystick port, the STATUS
  LED bar and a serial port. Load your own copy of Brian Chiha's MON3 with Machine › Load MON3 ROM…;
  Craig Hart's DIAGs is included and runs on its own, and the TEC-1's monitors run too. The Machine
  menu sets the ROM chip and its switches, a 32K RAM in the second socket, the clock, the NMI jumper
  and the CONFIG switches. The Serial Terminal talks to the board's serial port and sends your
  program to MON3's Intel HEX load. Run and Debug press MON3's keys to start your code; Export
  writes Intel HEX. The debugger has a TEC-1G Ports panel, the I/O Log shows the serial bytes, and
  DIAGs comes with ROM annotations.
- **The TEC-1G's GPIO RTC card.** Machine › Cards fits the real-time clock card, a DS1302 on port
  FCh. It starts at your computer's time and counts the TEC-1G's own seconds; MON3 finds it at
  start-up and keeps its settings in the card's 31 bytes of RAM, which Klive keeps while the app
  runs. DIAGs' GPIO RTC Test shows it too.
- **The TEC-1G's GPIO SD card.** Machine › Cards fits the micro-SD card on port FDh and selects the
  image file it reads (.img, .hdf or .cim). MON3 finds it at start-up, and Drive Access › Catalog
  lists the files of the card's FAT32 volume and loads them; what MON3 writes goes to the image.
- **Z88 reset confirmation:** Soft Reset (F8), Hard Reset (F9) and a new LCD resolution now ask
  before they reset the Cambridge Z88, and say what is lost; No is the default, so a key pressed by
  mistake no longer closes OZ's applications or clears RAM (#1765).
- **Sinclair BASIC listings**: write ZX Spectrum BASIC as a numbered text file (`.sbas`, the
  zmakebas format plus `#!` directives) and the Spectrum ROM itself checks every line as you type:
  the 48K's, the 128K's, or on the +2A/+3 its own ROM set, so the +3's disk commands build there. A
  48 BASIC line that uses `PLAY` or `SPECTRUM` gets an error naming the word as 128 BASIC. Run puts
  the program into the 48K, 128K/+2 or +2A/+3 and types RUN; Inject leaves it at the editor; Export
  writes a tape (`.tap`, `.tzx`) or a disk that boots it (`.dsk`, `.trd`, `.mdr`), named after the
  listing's `#!name`. The BASIC Listing view's new **Save as Sinclair BASIC listing** button (and
  the `expbas` command) saves the program in the machine's memory as a listing that builds back into
  the same bytes. New `sinclair-basic` project templates, `klive build` / `klive run` on the command
  line, and a guide to Sinclair BASIC on the 48K, 128K and +3 (#1769).
- **Boriel BASIC 2.0.2:** Klive now comes with Boriel's `zxbc` 2.0.2 instead of 2.0.0, and offers to
  update an older version you have installed. Some programs compile to slightly smaller code.
- **Faster Commodore 64 emulation:** a frame takes about 40% less time, sound and drive 8 included,
  with exactly the same picture and sound. Klive uses less of the processor while a C64 runs.
- **Files changed by other programs reload by themselves:** when another editor or tool changes a
  file of the open folder, Klive shows the new contents in every tab and floating window, and
  reopening a closed file no longer brings back its old text. Breakpoints below the change move with
  their lines, and Undo returns to the previous text. **Refresh** on the Explorer's root folder does
  the same on demand (#1805).

### Fixes

- Pressing Tab, Enter or Space while the emulator was running also moved the keyboard focus or
  pressed a focused toolbar button: on the TEC-1 and the Southern Cross, Tab (AD) moved focus to the
  Stop button, which the next Enter (GO) could then press. The emulator now keeps the keys it takes.
- A command that failed by throwing an error (Run, when the emulator refused the program, was one)
  showed the error only in the developer console and left the Commands panel at "Executing command".
  The error is now printed in the command output like any other failure.
- The Klive assembler gave the unary operators the lowest precedence instead of the highest, so
  `-X-1` assembled as `-(X-1)` and `~Mask&$FF` as `~(Mask&$FF)`; unary `+`, `-`, `~` and `!` now
  bind tighter than every binary operator, as the Expressions reference says. The 6502 byte
  selectors `<` and `>` still take the whole expression that follows.
- IDE: Klive could reopen the same project at every start, whatever was open at the end of the last
  session. When the saved settings named a machine without its model (seen with the Commodore 64),
  the machine failed to start and the rest of the startup was skipped, so the session was never
  saved again. The machine now starts on its own default model, a machine that cannot start falls
  back to the ZX Spectrum 48K, and a closed folder is forgotten as soon as it closes, even if Klive
  does not quit normally.
- New Project dialog: a project name that was already taken was reported only after Create, in an
  error box that looked like a system error. The dialog now says so under the Project name field as
  you type, and Create stays disabled until the name or folder is changed (#1768).
- The editor's error markers did not change when you promoted another file to build root or switched
  the emulated machine: they kept the last check's result until you edited the file. The editor now
  checks the program again after either change.
- Linux: on Ubuntu 23.10 and later (and distributions built on them, such as Linux Mint 22) the
  AppImage stopped at once with "The SUID sandbox helper binary was found, but is not configured
  correctly" unless it was started with `--no-sandbox`. Klive now starts without the sandbox on
  those systems by itself (#1146).
- Exporting with `expc` and no `-f` option always wrote a tape, so `expc invaders.mdr` saved a tape
  under a `.mdr` name that the Microdrive slot refused; the file name's extension now picks the
  format (`.mdr`, `.dsk` and `.trd` for compiled code, and also `.tzx` for a Sinclair BASIC listing)
  (#1769).
- Z80 machines: a `$DD` or `$FD` prefix before an `$ED` instruction ran the `$ED` as a `nop` and the
  byte after it as an instruction of its own, so `$DD $ED $44` ran `ld b,h` instead of `neg`. The
  prefix is now ignored, as on a real Z80: the `$ED` instruction runs with HL, and the prefix only
  costs 4 T-states. The disassembler follows: it listed `$DD $ED $44` as an empty line and `ld b,h`,
  and `$DD $FD $23` as an empty line and `inc hl`; they now read `neg`, and `nop` and `inc iy`.
- Debugger: Step Over on a call, an `rst`, a `halt` or a block instruction behind an ignored `$DD`
  or `$FD` prefix, such as `$DD $CD nn nn` (`call nn`) or `$DD $ED $B0` (`ldir`), went into the call
  or stopped inside the instruction. It now runs all of it, as it does without the prefix.
- Debugger: on the ZX Spectrum 48K, 128K, +2A/+3 and the Timex machines, Step Into and Step Over
  stopped after each prefix byte (`$CB`, `$DD`, `$ED`, `$FD`), so an instruction such as
  `ld (ix+5),a` took two presses and showed a half-read instruction in between. A step now runs the
  whole instruction. A memory or port breakpoint also names the instruction's first byte.
- Debugger: inserting or deleting lines above breakpoints on neighbouring lines could remove some of
  those breakpoints. They all move with their lines now.
- Exporting to a Microdrive cartridge (`expc game.mdr` or `-f mdr`) also worked on machines that
  cannot have an Interface 1, such as the +2A/+3, which wrote a cartridge the machine could not use;
  Klive now refuses it there and names the machine, `klive build --out` does the same for a Sinclair
  BASIC listing, and the Export dialog no longer offers the format on the Pentagon (#1769).

## 0.71.0 (2026-12-18)

### Highlights

- **The Commodore 64**: nine models on a cycle-accurate core, with projects, Run, Debug and a 6502
  assembler.
- **SAM Coupé ROM annotations:** ROM 3.0 and 3.1, both 16K pages, named and explained to level 2.
- **Commodore ROM annotations:** the C64's BASIC, all five KERNALs and the 1541's DOS, named and
  explained to level 2.
- **Faster ZX Spectrum Next emulation:** a frame at 28 MHz takes about a third less time, and much
  less with the copper, Layer 2, the tilemap or sprites busy.

### Breaking changes

- **The Commodore 64 replaces the old one.** Klive runs the C64 on a new cycle-accurate core: the
  6510, the VIC-II, both CIAs, the SID with its analog filter, and drive 8, a 1541 that runs its own
  DOS on D64 and G64 disks. Nine models: the PAL and NTSC C64, the 1982 PAL and NTSC machines, the
  C64C PAL and NTSC, the SX-64, the C64 Games System and the Drean. Insert disks, `.tap` tapes and
  `.crt` cartridges, open `.prg`, `.p00` and `.t64` programs, and plug joysticks, paddles or the
  1351 mouse into the control ports. Create a Commodore 64 project, write it for the new Klive 6502
  assembler (`.k6502.asm`) or ca65, then Run, Debug, or export it as a `.prg`, `.d64`, `.tap` or
  `.crt` file. The debugger steps the C64 and drive 8's own 6502, and the VIC-II, CIA, SID and 1541
  Drive panels show the chips. Klive ships the ROMs. The old C64's 6510 and VIC panels, the
  `.6510.asm` file type and its assembler are gone, and a project made for the old machine no longer
  opens on a machine.

### Features

- **SAM Coupé ROM annotations:** ROM 3.0 and 3.1 are annotated to level 2. Every routine of ROM0 and
  ROM1 is named and has a synopsis with its entry and exit conditions; data such as the keyword
  list, the error messages and the font is marked as data; and both pages export as source that
  reassembles to the ROM. Open them from Debug › ROM Annotations › SAM Coupé. The SAM's disassembly
  also lists the data that follows a restart or a call as data: the calculator's operation bytes
  after `RST 28h` and the ROM1 address after ROM0's `RST 30h`.
- **Faster ZX Spectrum Next emulation:** a Next frame takes about a third less time at 28 MHz (the
  NextZXOS menu went from 7.8 ms to 5.2 ms), and much less when a program runs the copper on every
  line or uses Layer 2, the tilemap or sprites. The picture, the sound and the timing are unchanged.
  On every machine, the scanline effect no longer rebuilds its overlay on every frame, which cost up
  to 11 ms a frame in a large window.
- **Commodore ROM annotations:** the C64's BASIC (901226-01), all five KERNALs (901227-01, -02, -03,
  the SX-64's and the C64GS's) and the 1541 drive's DOS (325302-01/901229-05) are annotated to level
  2. Every routine is named and has a synopsis with its entry and exit conditions, the KERNAL's jump
  table says what each call takes and returns, the listing names the zero-page and page 2-3
  variables after the Programmer's Reference Guide, and every ROM exports as 6502 source that
  reassembles to the ROM. The Disassembly view shows the DOS annotations when its CPU selector is on
  drive 8, and a ROM page opened from the ROM annotation editor is listed at the address it runs at
  ($A000, $E000, $C000).
- **Hide the editor minimap:** the new **View › Minimap** checkbox, and the matching "Show the
  minimap" switch on the Settings dialog's Editor page, show or hide the minimap beside the code
  editor. It is on by default and applies to every project (#1742).
- **Cambridge Z88: a 640x200 LCD:** Settings › Machine › LCD resolution and the Machine menu offer
  640 x 200 (25 text rows, SCW 80, SCH 25), and a snapshot saved with that LCD loads with it. OZ
  sizes its screen from the Blink; the bundled OZ ROMs still use only the top 8 rows, as on the
  other large LCDs (#1743).
- **Cambridge Z88: a newer OZ V5.0B ROM:** the Cambridge Z88 (OZ v5.0B Int.) model now runs a later
  build of the V5.0B beta, which adds FAT32 support and installs OZ updates from .upz files.
  Existing projects that use this model load the new ROM.

### Fixes

- SAM Coupé: the colour bars on ROM 3.0's copyright screen stepped into the right border, because
  the light-pen input (bit 5 of port 254) read high with no pen fitted; it now reads low, and the
  ROM times each colour change into the blanking as on a real machine.
- SAM Coupé: the SAA 1099 sound chip played enveloped channels too loud and applied buffered octave
  and offset writes in the wrong order; it is now ported from SAASound, the model SimCoupé uses,
  with Klive's own exact timing.
- SAM Coupé: timing, video, interrupts, the disk controller and sound now match SimCoupé 1.2.17 in
  many details, each found by a test program run in both emulators. The ASIC's memory and I/O
  contention phases were wrong, so some instruction sequences ran up to 8 T-states slow in the
  border and loops on screen lines up to 2% off. A palette, border or mode write showed one
  character cell late. ATTR and the unused ports returned the next cell's bytes. A mode change
  inside a cell did not draw the ASIC's artefact cell. Writing the same line number again ended a
  line interrupt. MIDI OUT's interrupt and transmit flag came at the wrong time. The light-pen
  registers did not freeze when the screen was switched off and read wrong on line 0. The disk
  controller set its spin-up status bit without a spin-up. The beeper was a third too loud against
  the SAA 1099.
- Tape: TZX files that use pure-tone, pulse-sequence, pure-data or direct-recording blocks (12h-15h)
  played incompletely: the ZX Spectrum models played a pure tone as silence, and the other three
  block types were dropped on every machine, so tapes with custom loaders failed to load. They now
  play on the ZX Spectrum 48K, 128K, +2/+3 and Next and on the SAM Coupé.
- Disassembly: one very long row, such as a message string in a ROM listing, widened the instruction
  column for the whole listing and pushed every end-of-line comment off the screen. The column now
  stops at 40 characters; a longer row ends with an ellipsis and shows its whole text in a tooltip.
- SAM Coupé: the System Variables panel described ERR_NR as the error number minus one, BORDCR as
  the border colour and COMSV as the MIDI input vector, and named two variables differently from the
  Technical Manual. They now follow the manual and the ROM: ERRNR (was ERR_NR) holds the error
  number itself, BORDCR the lower screen's attributes, COMSV the comms interrupt vector, and `$5C08`
  is RBHEAD (was LAST_K). BORDCOL, the value sent to the border, is listed too.
- Screen recording: while a recording ran, the emulator paused after every frame until the recorder
  had taken it, so the live sound kept running dry and played choppy (most audibly with a 128K
  game's AY music). The emulator now keeps its pace while the frames are written.
- Assembler: a forward-referenced negative index offset (`ld a,(ix-Fwd)`) was assembled with a
  positive sign, and an index offset outside -128..127 (`(ix+200)`) wrapped silently; it is now an
  error.
- Assembler: `adc` and `sbc` with `hl,a`, `de,a`, `bc,a` or a 16-bit register and a value assembled
  as the ZX Spectrum Next's `add` instructions instead of being refused.
- Assembler: `.if`/`.elif` assembled the last true branch instead of the first, and a label on
  `.endif` was undefined when no branch was taken.
- Assembler: after a `.while` or a `.repeat` that stopped on errors, the following labels were no
  longer global, so `.ent` and other global-scope pragmas failed.
- Assembler: a structure field set inside a `.proc` from a later label was overwritten with the
  structure's default bytes.
- Assembler: a forward `jr` after a negative `.disp` was reported as out of range.
- Assembler: a string used where a number is expected (`.org "a"`, `jr "a"`) stopped the build with
  an internal error instead of reporting it on the line.
- Assembler: an empty string (`.defm ""`, `.defb 1,"",2`) emitted a zero byte.
- Assembler: absolute file names in `#include`, `.includebin` and `.comparebin` were looked up under
  the source file's folder, and `.includebin` refused a file that exactly fills a bank.
- Assembler: `.bank N noexport` banks were still written into the `.nex` file.
- Assembler: `$$` in a macro argument was turned into `$`.
- Assembler: `.tracehex` printed values from $10000 up with four digits only.
- The assembler's error for an unknown `.model` name (Z0303) listed only some of the Z80 models, and
  the 6502 assembler showed the Z80's list instead of its own. It now names the model that was
  written and lists every model the assembler accepts.
- Creating a project with `newp` (or the New Project dialog) for a machine or template that has no
  project template failed with a raw "ENOENT ... lstat" error and left an empty project folder
  behind; it now says which machines or templates exist and writes nothing (#1744).
- Changing the Cambridge Z88's LCD resolution reset the machine to its model's configuration: the
  ROM went back to the model's, the cards came out of their slots, and what OZ had written into a
  flash card was lost. The machine now keeps its ROM and its cards, with their contents, and is
  hard-reset with the new LCD size.

## 0.70.0 (2026-11-22)

### Highlights

- **The SAM Coupé 512K and 256K (experimental)**, with ROM 3.0 or 3.1, the SAA 1099's stereo
  sound, disk drives, Run and Debug from a bootable disk, and the full debugger.
- **ZX Spectrum Next DMA debugging:** a DMA panel, a port log, a bus timeline, a transfer list, DMA
  breakpoints and byte-by-byte stepping, and assembler warnings for `.dma` setups that will not work.
- **ZX Spectrum Next interrupt and palette debugging:** an Interrupts panel and timeline, stops on
  interrupts and on palette writes, and a Palettes document.
- **Memory and Disassembly views, redesigned**, with a memory map, a bank map, Go to, Find, flow
  arrows and an inspector; and a **Next Registers document** that decodes every register field by
  field.
- **Quieter, more useful errors in the code editor**, with a Quick Fix for mistyped labels.
- **Unraveling the ZX Spectrum Next**, István Novák's 341-page book on the Next's hardware, is free
  on kliveide.net with its 27 example demos.

### Features

- **Next Registers document:** a pop-out button on the Debug sidebar's Next Registers panel (also
  View › Machine Views › Next Registers and `show-nextregs`) opens the ZX Spectrum Next's registers
  as a document. Group them by index or by the book's categories, show values in hex, decimal or
  binary, filter by number or text, keep only the registers that changed since the previous stop or
  that the program wrote, and see each register's bits tinted field by field. An inspector column
  decodes the selected register: both values, a bit diagram, every field with its named values, its
  categories and the `nextreg` instruction that writes it.
- **Memory and Disassembly views, redesigned:** both views share a memory map of the current paging,
  a partition row with a **Bank map** of every partition (the Z88's card slots and their mirrors,
  the Next's pages with the screens, Layer 2 and the tilemap marked live), a register strip and an
  inspector column. **Go to** takes an address, a register, a label or `PART:offset`, as do
  `show-memory` and `show-disass`. The Memory view shows 8, 16 or 32 bytes a row, tags the registers
  pointing into each row, marks the bytes changed since the previous stop, and lets you type over a
  byte, select a range, and find byte patterns or text in the view or across every partition. The
  Disassembly view draws flow arrows between jumps and their targets, counts each label's
  references, finds text in the listing, folds an empty Z88 card slot into one row, and inspects the
  selected instruction: its verdict, what its operands point at, its annotation and its breakpoint.
  The binary file viewer and popped-out banks share the same toolbar, Find and inspector. The
  viewers of state files, debug recordings, snapshots and RZX recordings show their facts in
  aligned, collapsible sections, with the screen framed beside the summary. The Graphics Finder, a
  NEX bank's sprites and a tape block's List at take the same Go to box, which marks text it cannot
  read; the Graphics Finder scrolls with the app's overlay scrollbar, and the µPD765 log colours its
  port and byte as the other state panels do. The NEX, `TBBLUE.FW` and `TBBLUE.TBU` viewers and the
  palette editor's help use the same sections as the other file viewers, and the byte previews of
  the Disk Explorer, the Hard Disk Explorer and the File Manager draw their rows, cursor and
  selection as the other hex dumps do.
- **Z88 card images choose their card.** In the Insert Z88 Card dialog, select the card image first
  and Klive selects a card type that fits its size: a 32K, 128K or 256K UV EPROM up to that size,
  then a 512K or 1M AMD Flash. You can still pick another type. An image smaller than its card, such
  as a 16K application, now goes at the top of a larger card instead of being refused (#1655).
- **Interrupt debugging for the ZX Spectrum Next**: an Interrupts panel in the Machine info activity
  shows the daisy chain at a pause (which source is requesting, in service or held, each one's
  vector and handler) with diagnostics for the usual traps, such as a handler that ended with RETN
  or returned without EI; the Interrupt Timeline document draws the interrupt events of the last
  frames as swimlanes with each interrupt's latency; and interrupt stops (`bp-set int:ack:line`, or
  the Interrupt event type in the breakpoint dialog) pause the machine when an interrupt is taken,
  lost or kept waiting, when a handler's return releases nothing, or when an NMI is taken.
- **A tidier Debug activity**: the ZX Spectrum Next's Next Registers side-bar panel is gone (the
  Next Registers document, View › Machine Views › Next Registers, shows the same registers with more
  detail), Next Memory Mapping and Copper moved to the Machine info activity beside the Next's other
  panels, and the Watch panel starts collapsed, its badge still counting the expressions.
- **Breakpoint dialog in pages:** the Add/Edit breakpoint dialog is laid out like the Settings
  dialog, with Trigger, Condition and Action pages and one fixed height that no longer grows past a
  small window. A summary under each page name shows what is set there, a page with a mistake is
  marked with a red dot, and Add opens it.
- **ZX Spectrum Next DMA panel.** A new **DMA** panel in the Machine info activity shows the Next's
  DMA when the machine is paused: whether it is idle, waiting for its prescaler, holding the bus,
  deaf or locked; its dialect and mode; both ports' start and working addresses side by side; how
  many bytes the block has moved; the prescaler's exact byte period at the current CPU speed; the
  status byte and what the next read of the port returns; and, on core 3.03 models, the zxnDDMA
  settings. Warnings name the usual setup mistakes with their evidence, such as an enable without
  `$CF`, a register group still waiting for bytes, or auto restart that never gives the bus back.
  The `dma` command prints the same as text.
- **`.dma` program warnings and summaries.** The Klive assembler now reads each `.dma` program the
  way the ZX Spectrum Next's DMA reads it and warns, without failing the build, about setups that
  compile but do not do what they say: a `wr0` or `wr4` whose omitted value has no `.dw` after it
  (Z0388), an enable without `.dma load` after new start addresses (Z0389), auto restart that never
  gives the bus back (Z0390), a prescaler in continuous mode (Z0391), and settings the Next ignores
  (Z0392). In the editor, a line above each program summarises where its bytes go, how many, the
  mode and the prescaler's rate, and hovering a `.dma` line decodes its register group.
- **ZX Spectrum Next DMA Port Log.** A new **DMA Port Log** document (Debug › DMA Port Log, the DMA
  panel's **Open the port log** link, or `show-dma-log`) records every write to and read from the
  DMA's ports `$6B` and `$0B` while it is open: the frame, the T-state, the PC of the instruction,
  and what the DMA did with each byte. Writes are grouped into setups that end with the enable, each
  byte is shown as the DMA took it (so a byte swallowed as a follow byte shows as one), clicking a
  PC opens the disassembly, and **Copy as .dma** turns a setup into `.dma` lines. A **Problems**
  filter shows the bytes the DMA ignored, the write that left it deaf, an enable without a load, and
  zxnDDMA commands sent to `$0B`.
- **ZX Spectrum Next DMA stops and stepping.** Breakpoints can now stop on what the DMA does rather
  than at an address: `bp-set dma:enable`, `dma:load`, `dma:end` (a block's end), `dma:count:<n>`
  (after n bytes), `dma:write:<address>[-<address>]` (the DMA writes memory there), `dma:held:<T>`
  (it holds the bus longer than T T-states) and `dma:problem` (a setup mistake), or the **DMA
  event** type in the breakpoint dialog. Events inside a transfer stop there, before the CPU's next
  instruction, and continuing carries on with the next byte. While paused, the DMA panel's **Step
  byte**, **To end of block** and **Until the CPU has the bus** buttons (`step-dma`,
  `step-dma-block`, `step-dma-release`) run the DMA one step at a time.
- **ZX Spectrum Next DMA Bus Timeline.** A new **DMA Bus Timeline** document (Debug › DMA Bus
  Timeline, the DMA panel's **Open the bus timeline** link, or `show-dma-timeline`) records when the
  DMA holds the bus while it is open: an overview of the DMA's share of each frame, with a mark on
  frames whose pulse-mode interrupt was lost while the DMA held the bus; the selected frame to scale
  in T-states, the DMA's holds against the CPU's time, with zoom; and its figures, including the
  measured byte period of a paced transfer.
- **ZX Spectrum Next DMA Transfers.** A new **DMA Transfers** document (Debug › DMA Transfers, the
  DMA panel's **Open the transfers** link, or `show-dma-transfers`) lists every DMA transfer while
  it is open, from its enable to its end: the instruction that enabled it, its mode, what it read
  and wrote, the bytes moved, how long it held the bus and how it ended, with warnings for a lost
  frame interrupt and for an enable without a load. Selecting a transfer tints its bytes in the
  Memory panel: those it read, those it wrote and, while it runs, the next byte.
- **Quieter, more useful errors in the code editor:** background compilation no longer marks a line
  with a solid red pill. A line with an error or warning is tinted, its line number takes the error
  colour, and the message follows the code with its error code. The hover lists every message on the
  line, a mistyped label in Klive Z80 assembly gets a **Quick Fix...** with the label you probably
  meant, a counter in the editor's top-right corner shows the file's errors and warnings and steps
  through them, and the file's tab shows its error count.
- **Screen file viewer:** `.scr`, `.sl2` and `.nxi` pictures open in one new viewer, and so do LoRes
  (`.slr`), Timex hi-colour (`.shc`) and Timex hi-res (`.shr`) files, which only said "not
  implemented" before. It fits the picture to the window, lists the file's facts and its PLUS3DOS
  header, describes the pixel under the mouse with its bytes and addresses, highlights the pixels of
  a colour or the cells that FLASH, blinks FLASH cells as the machine does, and saves the picture as
  PNG or copies it.
- **ZX Spectrum Next palette debugging.** Breakpoints can now stop when the program writes a palette
  entry or flips a device's live palette bank: `bp-set pal:spr1:$03`, `pal:l2:$00-$0f`, `pal:any` or
  `pal:tm:live`, by the CPU, the DMA or (with `-c`) the Copper, through NextReg `$41`, `$44` or the
  ULA+ port; `-changed` skips writes of the colour already there, and conditions can read `palNew`,
  `palOld`, `palSlot` and `palIndex`. The breakpoint dialog has a **Palette write** type, and the
  stop names the entry, its old and new colour and the writing instruction. A new **Palettes**
  document (View › Machine Views › Palettes, `show-palettes`, or the pop-out button of the Next
  Palettes panel) shows a device's two banks side by side, marks the entries written since the last
  stop with the colour each replaced, decodes the selected entry (RGB333, the `$41` byte and `$44`
  pair, priority, transparency) and sets breakpoints on it; **Follow changes** jumps to the written
  entry at every stop. The Next Palettes panel now refreshes as soon as a palette changes and marks
  devices that were written or that a palette breakpoint watches.
- **SAM Coupé (experimental).** Klive emulates the SAM Coupé 512K and 256K on a new WASM core, with
  ROM 3.0 or 3.1 (bundled by permission of their author, Andy Wright): the ASIC's four screen modes,
  palette, line interrupts and memory contention (matching Simon Owen's real-hardware timings), the
  SAA 1099's stereo sound and the beeper, the keyboard (with an on-screen keyboard drawn from a photo
  of the machine), mouse and joysticks, two disk drives (.mgt, .dsk, .sad, .sbt images; F9 boots
  them), and tapes. Run and Debug boot your program from a disk through Klive's own boot loader, so
  no DOS is needed, and Export writes the same disk as a bootable .mgt. The debugger has ASIC and
  SAA 1099 panels, execution history, step back and code coverage; the File Manager reads and writes
  SAM files on MGT disks. The SAM Coupé support is experimental: expect rough edges, and please
  report what does not work.
- **Unraveling the ZX Spectrum Next, free on kliveide.net:** István Novák's 341-page book on the
  Next's hardware, as a programmer sees it, can be downloaded as a PDF together with its examples, a
  Klive IDE project of 27 demos built into one `.nex` program. Every landing page promotes it in its
  first screen, and the book's own page, kliveide.net/unraveling-book, available in every language
  of the website, lists its parts, chapters and demos and shows how to run the examples in Klive or
  on a real Next.

### Fixes

- Document toolbars broke apart in a narrow pane: the Execution History's, the Profiler's, the
  Copper List's, the BASIC and tape block listings', the script output's and the command result's
  controls spilled above the panel and over its content. They now wrap into clean lines. In a narrow
  pane the Execution History also moves its detail pane under the list, so the pane no longer
  squeezes the instruction column.
- Emulator: stepping back while debugging could crash the emulator window with an "IndexSizeError"
  when the redraw came before the screen size was known; the redraw now waits for the screen.
- Panels and dialogs: several scroll areas used the system's scrollbar instead of the IDE's own
  overlay scrollbars - the Execution History's detail pane, the Variables panel, the Profiler's
  callers list, the File Manager's viewer, drive menu and copy and delete dialogs, the graphics
  candidates list, the Sprite Editor's tool rail and inspector, the Sprite Inspector's narrow
  details, the lists and previews of the `.nex` label, region and reference dialogs, the bank
  comment popover and strip, the navigation history and sound popovers, and the lists in the Detect,
  Make Project, sjasmplus and z88dk dialogs.
- Clicking a document tab that was partly scrolled out of the tab strip did not scroll it into view
  when it was already the active tab; any clicked tab is now shown in full.
- ZX Spectrum Next: the Layer 2 picture viewer (`.sl2`, `.nxi`) and the `.scr` viewer refused files
  that start with a 128-byte +3DOS header, the form +3 BASIC and NextBASIC save; they now skip the
  header and show the picture.
- IDE: files with an upper-case extension, such as `SCREEN.SCR`, `TITLE.NXI` or `GAME.NEX`, opened
  as raw bytes instead of in their viewer. Screen, palette, sprite, NEX, Z88 snapshot, ROM, binary
  and image files now match their extension in any case.

## 0.69.0 (2026-11-17)

### Highlights

- **ZX Spectrum Next SD cards on demand:** the older Next models' cards are downloaded when you
  first pick one, checked before use, and a card NextZXOS cannot boot is explained and can be reset.
- **Any folder can become a Klive project:** open a folder made with another IDE and Klive offers
  to convert it, with the machine, a template and the build root of your choice.
- **4-bit sprites in the sprite editor**, with every tool and a palette offset for the 16 colours.

### Key fixes

- ZX Spectrum Next: the installer did not include the Next's SD card, so on a new installation every
  Next model stopped at boot with "Drive C: not found". Klive now installs the card of the ZX
  Spectrum Next (KS3, core 3.03.03), which is the default Next model for new projects, and a card
  image that was moved or deleted is replaced by the model's own card.

### Features

- **4-bit sprites in the sprite editor.** A `.spr` sheet can now be read as 4-bit patterns (128
  bytes, two pixels per byte) with the new 8-bit/4-bit switch in the sheet toolbar, and every tool,
  undo, copy and paste works on them; the sheet's toolbar and strip then call them patterns. A
  palette-offset choice picks which 16 colours a 4-bit sheet is drawn with, and the palette shows
  only that row. Switching never changes the file; the editor remembers the choice for each file.
- **Advanced debugging in the Settings dialog:** Settings › Debugging has an *Advanced debugging*
  switch that turns the execution history, reverse debugging, debug recordings, code coverage and
  the profiler on or off, as `set -u features.advancedDebugging` does; the change takes effect when
  Klive restarts. *Tint covered source lines* and *Profile hints in the editor* are now on by
  default.
- **Make a folder a Klive project:** opening a folder that has no `klive.project` file (one made
  with another IDE, for example) now offers to make it a Klive project: choose the machine and
  model, a template (it brings the `build.ksx` that Compile, Run and Debug need) and the build root,
  and tick which of your files the template may replace. Or keep the folder as it is, and Klive does
  not ask again; **File › Make Klive Project...** and the Explorer's root folder menu convert it
  later. Klive no longer writes a `klive.project` file into a plain folder on its own, which made
  such a folder become a project only the second time it was opened, so **Promote to Build Root**
  stayed disabled the first time (#1641).
- **ZX Spectrum Next SD cards on demand:** the older Next models' SD cards (NextZXOS 2.08 and 2.10)
  are downloaded from kliveide.net the first time you select such a model, with a progress bar and
  Cancel; **Import a downloaded file...** takes a card downloaded in a browser instead. Klive checks
  every card against its own records before using it. The machine menus, the Select Machine dialog
  and New Project mark a model whose card must be downloaded, with the size. Before a Next boots,
  Klive checks its card and, when NextZXOS could not boot it, says why and offers to reset it
  (keeping the old card under another name), pick another image or go on. Machine › SD Card ›
  Downloaded SD Cards deletes downloaded cards. The DivMMC now has an SD card slot of its own, empty
  until you insert an image (its menu item is now Remove the SD Card), and the installer carries the
  default model's card compressed.

### Fixes

- Machine states: a state file saved on a ZX Spectrum Next model other than the KS2 core 3.02.01
  could not be loaded, even on the same model; it failed with "The state belongs to the
  zxnext/<model> core, not the zxnext core".
- On macOS, a key pressed together with Command (for example Cmd+P) stayed down on the emulated
  keyboard, and the machine kept repeating it until reset. Keys pressed with Command now never reach
  the machine, and every held key and joystick direction is released when Command is let go, the
  window loses focus, a dialog opens or the machine stops.

## 0.68.1 (2026-11-15)

### Fixes

- The website's landing page showed a thin white strip above its header in every language but
  English, its header and column did not match the documentation's, and the screenshot carousel
  started below the first screen, so it could not be seen whole without scrolling. The landing page
  and the documentation now share one header and width, the first screen shows the headline beside
  the whole carousel, "At a glance" shows its facts as two short groups under it, and the sections
  are set apart by alternating bands instead of thick black rules.
- `klive.project` opened as an editable file without JSON highlighting, and `build.ksx` showed the
  generic script icon instead of its own: files known by their exact name stopped matching their
  file type once the IDE looked file types up by full path. `klive.project` is read-only JSON again.

## 0.68.0 (2026-11-15)

### Highlights

- **ZX Spectrum Next core 3.03.03 models:** KS2 and KS3 boot NextZXOS 2.10a, with the zxnDDMA, and
  the KS3 has the issue 5 board's 4 MB of SRAM and second SD card reader.
- **The audio mixer:** mute, solo and set the level of every sound source of every machine, with
  live meters, spectra, a scope and a spectrogram.
- **Floating document windows:** pop a document out of the IDE into a window of its own, onto a
  second screen or next to the emulator.
- **Full screen emulator:** the machine's picture alone fills the screen, with the toolbar and the
  status bar sliding in at the edges.
- **Cambridge Z88 ROM annotations:** OZ 4.7's code named and explained, from OZ's own source.
- **Boriel BASIC 2.0.0**, its first release, now comes with Klive.

### Features

- **ZX Spectrum Next core 3.03.03 models:** two new Next models, KS2 and KS3 with core 3.03.03, boot
  NextZXOS 2.10a from the System/Next 26.11a distribution, each from its own SD card. Both emulate
  the zxnDDMA, the DMA's new commands on port `$6B`: physical addresses across the whole SRAM,
  rectangles, a transparent colour, fill and Layer 2 X,Y positions. At 28 MHz a memory read no
  longer waits a clock, for the CPU and the DMA alike. The KS3 model has the issue 5 board's 4 MB of
  SRAM, reached through the zxnDDMA or NextReg `$04` in config mode; the memory view and the bank
  choosers show its upper 2 MB as Upper RAM pages `U00`-`UFF`. The KS3 model also has the board's
  second SD card reader: Machine › SD Card puts an image into it.
- **Focus the emulator after Run or Debug**: once Run or Debug has started your program, the
  emulator window gets the keyboard focus, so the keys you press reach the machine instead of the
  IDE. The new **Settings › General › Focus the emulator after Run or Debug** switch (on by default)
  turns it off.
- **TBBLUE.TBU viewer**: open the ZX Spectrum Next's core update file to see which cores it carries,
  for which boards and slots, and where each image sits. The viewer checks every image's checksum as
  the updater does before it erases a slot, names the FPGA each bitstream is built for, and lists
  the bitstream's configuration packets. It also reads the older single-core update files. **Machine
  › SD Card › Show TBBLUE.TBU** (or `show-tbu`) opens the update file on the SD card the Next uses,
  even while the machine runs.
- **TBBLUE.FW viewer**: open the ZX Spectrum Next's firmware file to see its modules, the keys that
  start each one (Space for the settings menu, U for the updater, C for the extra cores, ...), the
  firmware version, each module's code as a Z80 disassembly at the address it runs at, and the video
  test card picture it carries. **Machine › SD Card › Show TBBLUE.FW** (or `show-fw`) opens the
  firmware on the SD card the Next uses.
- **One ROM Annotations item per ROM file:** Debug › ROM Annotations lists each ROM file once
  instead of once per 16K page. The ROM annotation editor lists all the file's pages, including
  those not annotated yet, and opening such a page adds it to your working copy.
- **Full screen emulator:** **View › Toggle Full Screen** (`Ctrl+Shift+F9`) now fills the screen
  with the machine alone: its picture and, when it is shown, the virtual keyboard. The toolbar
  slides in when the mouse reaches the top edge of the screen and the status bar when it reaches the
  bottom, whether they are switched on or off; they cover the picture without resizing it. The same
  shortcut puts the window back as it was. In the IDE window the command still only fills the
  screen.
- **Floating document windows:** right-click a document's tab and choose **Pop Out to Window** to
  move it into a window of its own, which you can move and resize freely (onto a second screen, next
  to the emulator). Its title bar keeps the document's buttons (a build root's Compile and Run, a
  tape's or a NEX file's launch buttons) and adds **Dock**, which puts the document back into the
  editor area it came from, and **Close**. Breakpoints, the execution point, the editor's keys and
  the menu's shortcuts work there as in the IDE; Go Back and Go Forward share one history with the
  IDE, and opening the document again brings its window to the front. Up to 4 documents can float,
  and the project reopens them in their windows.
- **Audio mixer:** every machine with sound now lists its sound sources (the beeper, each AY
  channel, the Next's TurboSound channels, DACs and Pi I2S input, the Z88's speaker, the TVC's sound
  generator and the Enterprise's DAVE channels) with a live level meter and spectrum, and lets you
  mute, solo or change the level of each one. Open it with **View › Machine Views › Audio Mixer**
  (or `show-audio-mixer`) for an analyser with spectrum, scope and spectrogram, or from the arrow
  beside the emulator's sound button for quick mutes. The settings are kept for each machine type
  and never change the emulated machine: saved states and stepping back are unaffected.
- **Cambridge Z88 ROM annotations:** the Disassembly view now names and explains OZ 4.7's code, with
  labels, a description of every routine and table, and comments, across the kernel, GN, DC, the
  floating-point package, LOWRAM and the built-in applications (PipeDream, the Diary, the Filer,
  FlashStore, EazyLink and the rest; BBC BASIC is not covered). They come from the OZ project's own
  source, used with the permission of its author, Gunther Strube. The Z88 can now be annotated like
  the other machines: its ROM banks, RAM and cards, with bank breakpoints. A ROM page listing also
  names a call into another bank, or into code that runs at another address (the Filer, LOWRAM), by
  its label.
- **Boriel BASIC 2.0.0:** Klive now comes with Boriel's `zxbc` 2.0.0, its first release, instead of
  2.0.0-beta29, and offers to update an older version you have installed.

### Fixes

- ZX Spectrum Next: Run and `nex-run` copied the `.nex` file onto the model's default SD card image,
  not the card the machine had mounted, so NextZXOS loaded a stale copy from a project's own card.
  The file now goes to the mounted card, and a card that is not a `.cim` image gives an error.
- Cambridge Z88: the Disassembly view read the EXTCALL instruction (RST 28h, OZ 4.5 and later) as
  four bytes instead of five, so it listed the instruction after every EXTCALL wrongly; and Export
  Disassembly as Source failed to reassemble when an OS_Pout string held a quote or a backslash.

## 0.67.0 (2026-11-06)

### Highlights

- **The Enterprise 64 and 128**, the British home computer, with EXOS, IS-BASIC, EXDOS floppy disks
  and the full debugger.
- **The File Manager:** two panes in the style of Total Commander, copying files between your disks,
  the project, disk and SD card images, tapes and the machine's own storage.
- **ZX Spectrum Next models:** KS2 with core 3.02.01 (NextZXOS 2.08) or core 3.02.04 (NextZXOS
  2.10), each with its own emulated hardware, ROMs and SD card.
- **Boriel BASIC (beta) now builds every BASIC program.** Klive BASIC is switched off, so read the
  breaking change below if your programs use `CODEBANK`.

### Breaking changes

- **BASIC programs build with Boriel BASIC (beta).** Klive BASIC is switched off: every `.zxbas` and
  `.bas` program now builds with Boriel BASIC 2, which comes with Klive and installs from the
  first-start offer or **Settings › Integrations**. The choice between the two compilers is gone.
  Programs that use Klive BASIC's `CODEBANK` or its own header options (`asm-dialect`, `codebank-*`)
  no longer build as before: move banked code into modules with `'@split-modules`. The editor no
  longer knows a BASIC program's own names (hover, go to definition, rename). The ZX Spectrum Next
  BASIC template is a plain program now; it, and the ZX Spectrum 128K and Scorpion templates, end in
  an endless loop so their output stays on the screen (a `.nex` program cannot return to NextZXOS,
  and 128 BASIC's editor would redraw over it), and the documentation describes Boriel BASIC only.

### Features

- **BBC BASIC (Z80) Reference Guide in the Library:** the Cambridge Z88's BBC BASIC manual is now on
  the documentation site, next to the User Guide and the Developers' Notes. Every keyword has a page
  of its own, alongside the chapters on the in-line assembler, the screen driver, the operating
  system
  interface, printing and files, and the annexes. The Z88 machine guide links to it.
- **The Enterprise 64 and 128:** Klive emulates the British home computer as the Enterprise 128
  (EXOS
  2.1, IS-BASIC 2.1) and the Enterprise 64 (EXOS 2.0, IS-BASIC 2.0), with the NICK video chip
  drawing
  its picture slot by slot from the line parameter table, the clock stretch on video memory, DAVE's
  stereo sound, interrupts and memory paging, and the keyboard and joysticks. The on-screen keyboard
  is drawn from the machine, with the word processor's label strip and the built-in joystick.
  Klive's
  `FILE:` device lets BASIC `LOAD` and `SAVE` files in a folder on your computer (Machine › Open
  FILE:
  Folder). Programs load from `.tap` and `.wav` tapes, fast or in real time, and `SAVE` writes
  `.tap`
  files; the EXDOS floppy interface (Machine › EXDOS Floppy Interface) reads and writes `.img`
  disks.
  The assembler takes `.model ENTERPRISE`: Run and Debug load the program at `$0100` through EXOS's
  own loader, Export writes a `.com` file, and a new project template prints a welcome. Debugging
  (with EXOS's `RST 30h` calls named and stepped over), the NICK and DAVE panels, the EXOS
  variables,
  the IS-BASIC listing, the memory panel's 256 segments, execution history, reverse debugging, code
  coverage, state files, the Z80 unit-test runner and `klive run` work as on the other machines.
- **Choose the machine and start it from the command line:** start Klive with
  `--machine <id>[:<model>]` (for example `--machine zxnext` or `--machine sp48:ntsc`) to open it on
  that machine instead of the last one used, and with `--start` to start the machine as soon as the
  emulator has loaded. With either switch, Klive leaves the last project closed, because opening it
  would switch to the project's own machine.
- **Show IDE toggle:** View › Show IDE is now a checkbox that stays in the menu. It is checked while
  the IDE window is shown, and clicking it hides or shows the IDE window.
- **Machine settings at hand and a toolbar that fits:** Machine › Configure *machine*... (the menu's
  first item) and a new emulator toolbar button open Settings on the Machine page, which now holds
  every option that applies to the running machine only: its ROMs, the ZX80/ZX81 TV noise, the
  Spectrum's snow effect and late ULA timing, and the ZX Spectrum Next's sound output (they used to
  be
  on the Emulator page). When the emulator window is too narrow for every toolbar button, the
  stay-on-top, instant screen, beam position and keyboard buttons fold into one View options button,
  and if that is not enough, whole groups move into a More menu at the right end; widening the
  window
  brings them back. In these menus each command shows its toolbar icon, and a switch that is on
  shows
  the toolbar's blue frame.
- **ZX Spectrum Next models:** the Next comes as two models, KS2 with core 3.02.01 and KS2 with core
  3.02.04, each with its own emulated hardware, NextZXOS release (2.08 and 2.10), ROMs, default SD
  card
  and Next Registers descriptions. Pick one in Select Machine or New Project; new projects start on
  core 3.02.04, and projects saved earlier open on core 3.02.01. A state file or debug recording
  saved
  on one model is refused by the other, with a message that names both. Debug › ROM Annotations
  has NextZXOS 2.10's ROMs at level 2 (every call and jump target labelled, every label described),
  like
  2.08's.
- **The File Manager:** a two-pane file manager (File › File Manager... or `fm`), in the style of
  Total Commander. Each pane shows a drive: a disk of this computer, the open project, a disk image
  (`.dsk`, `.trd`, `.scl`, `.mdr`, and the MGT +D/DISCiPLE's `.mgt`), an SD card or hard disk image
  (`.img`, `.hdf`, `.cim`, each FAT partition and each +3e IDEDOS +3DOS partition a drive of its
  own), a tape (`.tap`, `.tzx`), or, while the machine is stopped, its own SD card, disks,
  Microdrives and tape. Copy and move files between any two (F5, F6, or drag and drop), converting
  each to what the other side keeps: a `.tap` splits into its programs and code on a disk, a `.bas`
  is tokenised, a program comes back as a one-file `.tap`. Rename, delete, make folders, view a file
  as a BASIC listing, a screen or bytes (F3), mark files by mask, and reorder a tape. A disk image
  is written once at the end of a copy, so a cancelled copy leaves it unchanged.
- **Enterprise 128 ROM annotations:** Klive now ships the first part of EXOS 2.1 annotated, its
  segment 00h, with a label on every call and jump target, a synopsis for each of its 1,132 labels,
  and its data regions: the start-up (ROM checksum, RAM test, ROM scan), the EXOS calls and their
  dispatch, channels and memory allocation, module loading, and the built-in VIDEO, SOUND, KEYBOARD
  and EDITOR devices with their control codes, escape sequences, tables and character set. The
  segment reads by name in the Disassembly view whenever EXOS pages it in, and in the ROM annotation
  editor. Every Enterprise ROM (EXOS 2.0 and 2.1, IS-BASIC, EXDOS) is now listed under Debug › ROM
  Annotations, where the others can be annotated too.
- **Enterprise 128 ROM annotations, EXOS 2.1 segment 01h:** the second half of EXOS 2.1 is annotated
  too, with a label on every call and jump target and a synopsis for each of its 923 labels:
  IS-BASIC 2.1's added functions and statements (maths, strings, SET, LIST, RENUMBER, AUTO, PRINT
  USING, the packed error messages), the clock, the PRINTER, TAPE, SERIAL and NET devices, and the
  Enterprise Word Processor. The Disassembly view now lists IS-BASIC's call lists (the routine bytes
  after RST 10h) as data on that segment, each byte named, instead of reading them as instructions.
- **Enterprise 64 ROM annotations, EXOS 2.0:** both segments of the Enterprise 64's EXOS 2.0 are
  annotated, with a label on every call and jump target and a synopsis for each of their 2,041
  labels: the kernel, VIDEO, SOUND, KEYBOARD, EDITOR and PRINTER in segment 00h, and IS-BASIC 2.0's
  routines, the clock, TAPE, SERIAL, NET and the word processor in segment 01h. They were carried
  over from EXOS 2.1's annotations where the code is the same and written for 2.0 where it differs.
  On the 64, the IS-BASIC call lists in segment 01h are listed as data too.
- **Enterprise IS-BASIC 2.1 ROM annotations:** the IS-BASIC 2.1 cartridge is annotated too, with a
  label on every call and jump target and a synopsis for each of its 1,021 labels: the start-up and
  the gate that lets IS-BASIC call EXOS segment 1, the tokeniser and the lister, the statements and
  their keyword table, the expression evaluator, the decimal arithmetic, arrays, user-defined
  functions, the error handling and the graphics and sound statements. Its call lists after RST 10h
  are listed as data, each routine byte named.
- **Enterprise EXDOS 1.3 ROM annotations:** the EXDOS disk ROM (segments 20h and 21h) is annotated,
  with a label on every call and jump target and a synopsis for each of its 1,055 labels: the
  extension's start-up and actions, the 31 EXDOS functions and the DISK and drive-letter devices,
  the FAT12 file system and its sector buffers, the floppy controller and RAM disk drivers, the
  format code, the Abort/Retry/Ignore prompt and the EXDOS commands and their interpreter. Segment
  21h's English and German message tables are listed as text, and the byte that follows each call to
  segment 20h's workspace-word helper as data.
- **ZX Spectrum Next real-time clock options:** the Next's clock now follows the host's clock, so it
  shows the real time even after the debugger paused the machine, and it keeps a time set with
  `.time`
  or `.date`, and the clock's 56 bytes of RAM, from one session to the next, as the battery on a
  real
  board does. Each Next model keeps its own clock. **Settings › Machine** has a **Real-time clock**
  group: choose emulated time instead, switch keeping off, and set the clock to the host's time or
  forget a kept one.
- **Annotations for the ZX Spectrum Next's anti-brick boot ROM:** Debug › ROM Annotations lists the
  boot ROM of the anti-brick core under both NextZXOS releases (core 3.02.01's under 2.08, core
  3.02.04's under 2.10), annotated to level 2: every call and jump target labelled and every routine
  described, from its SD card and FAT driver to the text screen and the steps that restart the core
  or
  load the update module. A `bootrom_ab.bin.dis` file opens in the ROM annotation editor from the
  Explorer, like a `.rom.dis` file.
- **Source-level debugging for a `.nex` built outside Klive:** `nex-run -d` now reads the
  `<name>.dbg` that Boriel BASIC's `zxbc` wrote beside the `.nex` (build with `--debug=<name>.dbg`,
  and `-M <name>.map` for symbols), checks that it belongs to that exact build, and stops at your
  source breakpoints. The Windows install of Boriel BASIC is also about 34 MB smaller, because the
  installer no longer unpacks debug-symbol files that nothing loads.

### Fixes

- Reverse debugging: the emulator window kept showing the present while the machine was in the past.
  After Step Back, Reverse Continue or a selected history row, its screen, its pause label and its
  status bar's PC stayed as they were at the present; they now show the moment the machine is at,
  and the present again on Return to Present.
- Cambridge Z88: the Help menu's User Guide, Developers' Notes and BBC BASIC Reference links opened
  the original Confluence wiki and Google Doc. They now open the same manuals in the Library on
  kliveide.net.
- Tapes: a `.cas` file was always read as an HT-1080Z tape. Opening a Videoton TVC tape in the IDE
  showed "No HT-1080Z file follows the sync byte", and a TVC tape restored at startup was refused
  with
  a message box even when the TVC was the current machine. The tape viewer now reads which machine's
  tape a `.cas` is from its contents and shows TVC tapes with their headers, BASIC listing and code;
  Run, Insert and Debug are enabled on that machine only; and a tape set before its machine is ready
  goes into the deck when the machine starts. TVC tapes whose header record counts are wrong now
  load
  too.
- New Project: creating a project while another one was open could open the previous project's
  files.
  A new Videoton TVC project showed the open ZX Spectrum 48K project's `code/code.kz80.asm` until
  the
  project was reopened or Klive restarted. The New Project dialog and `newp -o` now wait for the new
  project to load before opening its build root.
- Tapes: when the last session ended with a Videoton TVC or HT-1080Z `.cas` tape in the deck while
  another machine was running, Klive showed "... is a Videoton TVC tape" in a message box at every
  start. The restored tape now waits for its own machine without a message.
- Menus: pressing the button that opened a dropdown menu (sound level, recordings, the MHz chip, the
  open documents list and others) closed the menu and opened it again at once; it now closes it. A
  menu opened with the mouse no longer shows a keyboard focus ring on its first item.
- Settings: in a narrow window, where the pages show as a row of tabs, the selected page was marked
  by
  a bar on its left edge; the bar is now under the tab.
- ZX Spectrum Next: NextReg `$0E` read sub-version `.00`, so the machine claimed core 3.02.00 while
  it
  emulates 3.02.01, and the NEX viewer called a file that asks for core 3.02.01 unsupported.
- ZX Spectrum Next: switching memory contention off or on with NextReg `$08` bit 6 took effect at
  once.
  The Next takes the bit over only from dot 256 of the current line, and reading NextReg `$08` back
  returns the old bit until then; Klive now does the same.
- ZX Spectrum Next: the DivMMC's "ROM 3 only" entry points, the 48K ROM's tape traps among them,
  mapped
  only when the slot held exactly `$FF` and the +3's ROM 3 was paged in. They now follow the Next's
  rule: the current machine type's 48K BASIC (ROM 1 on a 128K type, the only ROM on a 48K type), any
  page from `$E0` up, never in config mode, and the 48K alternate ROM when the alternate ROM is on.
- ZX Spectrum Next: four interrupt behaviours differed from the hardware. Writing NextReg `$22` with
  bit 7
  set held the maskable interrupt line low, although that bit is read-only; a `RETI` released the
  hardware IM2 daisy chain even when the CPU was not in IM 2; after a stackless NMI, a `RETI`
  returned
  through NextRegs `$C2`/`$C3`, which only `RETN` uses; and the DRIVE key raised a DivMMC NMI while
  the
  DivMMC port was switched off. All four now behave as on the Next.
- ZX Spectrum Next: three port decodes differed from the hardware. A write to an address such as
  `$FFE9`, with address bit 2 clear, reached the AY chips, which answer only with bit 2 set; with
  the
  `$1FFD` port switched off (NextReg `$82` bit 3), a `$1FFD` write did not page memory as `$7FFD` in
  48K
  and 128K timing; and with the +3 disk I/O trap on, a `$3FFD` write raised the trap but did not
  page
  memory as `$7FFD` in 48K and 128K timing. All three now behave as on the Next.
- ROM annotations: a ROM page opened read-only from Klive's own annotations (with no working copy)
  had
  no context menu in its disassembly, so Go to Definition and Go to References (and their Ctrl+F12
  and
  Shift+F12 keys) could not be used. They now work there; the editing entries stay disabled until a
  working copy is made.
- A banked ZX Spectrum 128 program exported as a tape with an auto-start loader (`expc -as`) but
  without `-c` reset the machine into 48 BASIC: the loader left the stack in the $C000 window it
  pages the banks into. The loader now always moves the stack below the program's code.
- A Boriel BASIC program with a `DO` … `LOOP` (or another block statement) warned that its debug
  information failed a check ("statements overlap"), and source stepping could stop on the block's
  line instead of its first statement: zxbc records the block over the first inner statement's code.
  Klive now gives that code to the inner statement.
- The packaged app carried about 10,800 files it never used inside its archive: the repository's AI
  notes, implementation plans and build scripts, and, when built on a developer machine, local
  scratch folders. It now ships only the built app, its dependencies and the licence files.

## 0.66.0 (2026-10-30)

### Highlights

- **The Videoton TV Computer**, the Hungarian home computer: the TVC 64K and 64K+, with VT-DOS
  disks.

### Features

- **Raspberry Pi audio on the ZX Spectrum Next:** the Next's I2S input from the Raspberry Pi is now
  emulated, with a sound file or a tone standing in for the Pi. `pi-audio <wav-file>` plays a WAV
  file into it, `pi-audio -tone <hz>` plays a sine tone, and `pi-audio -off` stops it. Programs hear
  it as on the hardware: NextReg `$A2` enables and routes it, NextRegs `$2C`–`$2E` read its samples,
  it joins the sound mix, and it can drive the EAR bit of port `$FE`. It stays in step with the
  debugger and reverse debugging.
- **The Videoton TV Computer:** Klive emulates the Hungarian home computer as the TVC 64K (BASIC
  1.2) and the TVC 64K+ (BASIC 2.2, four video banks), with their ROMs, the 2-, 4- and 16-colour
  modes, palette and border changes in the middle of a line, the clock stretch on video memory,
  sound, and the Hungarian accented letters on the keyboard. The on-screen keyboard is the TVC's
  own, drawn from the machine with its built-in joystick: click a key, right-click it for SHIFT, and
  use the joystick's arrows and FIRE button. Programs load from `.cas` tapes (Load and Run,
  `tape-load`, the Explorer, `klive run --machine tvc`), fast or in real time, and `SAVE` writes
  `.cas` files. The HBF floppy interface with VT-DOS (Machine › Disks) reads and writes raw `.dsk`
  disks. The assembler takes `.model TVC`: Run and Debug boot BASIC, move it above the code with
  `LOMEM` and call the code with `USR`, so a `RET` goes back to BASIC; Export writes a `.cas` that
  `LOAD` runs, and a new project template prints a welcome. Debugging (with Step Over across the
  operating system's `RST 30h` calls), the TVC Video panel, the BASIC Listing, execution history,
  reverse debugging, code coverage, state files and the Z80 unit-test runner work as on the other
  machines.
- **The Cambridge Z88 User Guide on the documentation site:** the complete user guide of the Z88 and
  its OZ operating system (edition 4.7: PipeDream, the Diary, the Filer, the Terminal, BBC BASIC,
  FlashStore and the appendices) is now part of kliveide.net, with its own **Z88 User Guide** tab in
  the navbar, its own sidebar, and its pages in the site search. The Cambridge Z88 machine guide
  links to it.
- **The Library, a new documentation area for the machines' own manuals:** the last navbar tab of
  kliveide.net holds the manuals of the machines Klive emulates, one folder per machine. It starts
  with the Cambridge Z88: the **Z88 User Guide** (moved here; its old addresses redirect) and the
  newly imported **Z88 Developers' Notes** - writing applications for OZ, all of its system calls,
  memory management, the BLINK chip, the hardware and the Z80 instruction set. Both are in the site
  search, links between them stay on the site, and the landing page's header and the Cambridge Z88
  machine guide link to the Library.
- **Videoton TVC ROM annotations:** Klive now ships the TVC 64K's three BASIC 1.2 ROMs annotated —
  the system ROM's two chips and the extension ROM — with a label on every call and jump target, a
  synopsis for each of their 1,365 labels, and their data regions: the operating system's calls and
  devices (graphics screen, keyboard, screen editor, sound, printer, cassette, expansion cards), the
  statements, the built-in functions and the calculator's inline operations, the error messages, the
  character sets and PRINT USING. The ROMs read by name in the Disassembly view and in the ROM
  annotation editor, each chip at the address BASIC runs it.
- **Open ROM annotations from the menu:** Debug › ROM Annotations lists every machine type whose
  ROMs Klive ships, each with its ROMs; picking one opens that ROM's annotations in the ROM
  annotation editor, starting an empty working copy for a ROM that has none. `rom-ann-open` takes
  the same `-create` option.
- **Tapes on the ZX Spectrum Next.** Insert a .tap or .tzx with Machine › Tape › Insert, and it
  loads whenever a program uses the 48K ROM's tape routines, as LOAD "" in the Next's 48K BASIC
  does: with fast load at any CPU speed, or in real time at 3.5 MHz, through the Next's own EAR
  input (it drops pulses shorter than about 1.14 µs and lets a level held at 1 fall to 0 after about
  1.15 ms), and heard as on the real machine. A SAVE is captured and offered as a .tzx.
- **ZX Spectrum Next sound outputs.** The Next sends its sound to an audio jack, an internal speaker
  and HDMI, each built differently; Klive now plays the one you choose under Machine › Sound ›
  Output (or Settings › Emulator): the audio jack by default, where a very loud mix wraps around as
  on the real jack, the internal speaker with its mono mix, its on/off switch and its beeper-only
  mode, or HDMI with the whole sum, sampled as HDMI does and silenced by its own switch.

### Fixes

- The emulator's sound started after one frame instead of the intended three, so it ran with a
  cushion of only 12-31 ms and could run dry, and fade out with a click, when frames arrived a few
  milliseconds late. A frame now counts as a lone frame (as when the debugger steps) only after two
  frames' worth of time without a new one.
- On the ZX Spectrum Next, loud TurboSound music was cut off: Klive's mixer ran out of range at
  about two AY chips at full volume, while the Next plays all three cleanly. The mix now has the
  same room above silence as the Next's audio jack, so everything the jack plays cleanly plays
  cleanly in Klive; the Next's sound is somewhat quieter than before as a result.
- ZX Spectrum Next: port `$FE` bit 6 kept reading 1 for up to 2,800 T-states after a program cleared
  the EAR bit, a delay copied from the 48K's analogue EAR pin that the Next does not have; it now
  drops with the write, as on the real machine.
- On the ZX Spectrum Next, sound played about half a second late: the audio buffer took the Next's
  frame, counted in 28 MHz clocks, for eight times its real length, so playback waited for about 24
  frames instead of three. The buffer is now sized from the frame's real length.
- Select Machine: the small drawing of the screen was twice as wide as the real picture on the
  HT-1080Z and the ZX Spectrum Next, whose pixels are not square, and the Next's screen area was
  drawn too small inside it.

## 0.65.0 (2026-10-27)

### Highlights

- **The HT-1080Z**, the Hungarian school computer: Series I, Series II and the /64.
- **The ZX Interface 1 with two Microdrives** on the ZX Spectrum 48K and 128K.

### Features

- **One colour set for every disassembly:** the Disassembly view, every file viewer and ROM page
  (read-only ones included), the execution history, the Breakpoints panel, the annotation dialogs,
  the
  Copper list and the `dis` and `history` commands now show an instruction the same way: the address
  and opcodes in the accent colours, the instruction in bold, every label (generated or named) in
  the
  label colour, a name in an operand in the operand colour, data in the directive colour and
  comments
  green and italic.
- **ZX80 ROM annotations:** Klive now ships the whole ZX80 ROM annotated, as it does the ZX81's: a
  label on every call and jump target, a synopsis for each of its 314 labels, its data regions, and
  its tables (keys and keywords, the syntax table and operand classes, the editing keys, operator
  priorities, the functions and the character set), so the ZX80's ROM reads by name in the
  Disassembly view and in the ROM annotation editor.
- **Export ROM annotations as source:** the ROM annotation editor's **Export as source…** button
  (and
  the new `rom-ann-export` command) writes a whole ROM — every page its annotations name, with their
  labels and comments — as one Klive Z80 assembly file, then assembles it and says whether it gives
  back the ROM byte for byte, naming the first bytes that differ when it does not.
- **Export as source from a button and the Debug menu, always verified:** the Disassembly view and a
  bank document have an **Export as source** button in their header, and **Debug › Export
  Disassembly as Source...** does the same from the menu. Every export — these, the tools menu, a
  named graphic's and the ROM annotation editor's — is assembled afterwards and the verdict is shown
  in a message box: an error that names the first failing line or differing bytes when the file does
  not give back the same bytes. The save dialog opens in an export folder — `SourceExports` in a
  Klive project, `KliveExports/source` in your home folder otherwise — and remembers the folder you
  choose in the project's settings, or in your user settings without a project
  (`export.sourceFolder`). `export-asm` and `rom-ann-export` no longer take `-noverify`, and fail
  when the check fails.
- **A redesigned ROM annotation editor:** the file's details — where it is, whether it is ready to
  ship, how new entries are recorded, and the source export — sit in a column beside the list of its
  pages, and each pane scrolls on its own with the app's scrollbars. Each page row shows the ROM's
  name
  and CRC, its size, its labels, how many call and jump targets still need a label (**To label**,
  with
  a **next $xxxx** link that steps through them and keeps its place when you come back) and its
  completeness level. A shipped, read-only file offers **Make working copy**. In a narrow document
  the
  details stack above the pages.
- **The 128K editor ROM's calls into ROM 1 decoded:** in the ZX Spectrum 128K's editor ROM (ROM 0),
  `RST $28` calls a routine in the 48K BASIC ROM whose address follows the instruction. The
  Disassembly view, ROM annotation pages and Export as source now list that address as a `.defw`
  after the `RST $28` instead of decoding it as instructions, so the code after each call lines up.
  Likewise the report code after each `CALL $05AC`, the editor ROM's way of stopping with an error,
  is listed as a `.defb` with its error code. The 48K BASIC ROM keeps its own decoding of `RST $28`
  as the calculator.
- **The 128K's editor ROM fully annotated:** the ZX Spectrum 128K's editor ROM (ROM 0) now has
  annotations of its own, at the same completeness as the 48K ROM's: every routine is labelled and
  described and its lines are commented, from start-up and the main menu to the full-screen editor
  and its menus, Renumber, the Tape Tester, the RAM disk, PLAY and MIDI, the RS232 and printer
  commands, and the tape commands. Export as source reassembles it byte for byte.
- **The 128K's ROM 1 fully annotated:** the ZX Spectrum 128K's ROM 1 now has annotations of its own,
  at the same completeness as the 48K ROM's. It takes the 48K ROM's labels and comments wherever its
  bytes are the same, and describes what the 128K changed: the six routines it patched, and the new
  code where the 48K ROM is empty, such as the keypad routines, the hooks that pass control to the
  128K's other ROM, and the SPECTRUM and PLAY keywords. ROM annotations that build on another ROM's
  now work everywhere: the Disassembly view, the pages the ROM annotation editor opens (which list
  the inherited names under the page's own), the editor's label count, readiness check and
  completeness level, and Export as source, which reassembles ROM 1 byte for byte.
- **The +2A/+3's 48K BASIC ROMs fully annotated:** ROM 3 of the ZX Spectrum +2A and +3, in the v4.0,
  v4.1 and Spanish versions (the +3E's ROM 3 is v4.0's), now has annotations of its own at the same
  completeness as the 48K ROM's. Each takes the 48K and 128K ROMs' labels and comments wherever its
  bytes are the same, and describes what Amstrad changed: the disk motor's time-out in the frame
  interrupt, the NMI, the routines that switch to another ROM, the hooks into the editor ROM (which
  v4.1 turns off), and the messages, including the Spanish texts and characters. Export as source
  reassembles each one byte for byte.
- **The 48K ROM fully annotated:** the ZX Spectrum 48K BASIC ROM's annotations, written for Klive
  from the ROM's own bytes, now cover the whole ROM: every call and jump target has a label (1,043
  labels in all), every labelled routine has a synopsis saying what it does, takes and returns, and
  the lines whose purpose is not obvious carry a comment (4,886). Tables, messages and calculator
  literals are marked as data, and the character set is listed one binary pixel row per line with
  each character named, as in the ZX80 and ZX81 ROMs, so the Disassembly view reads the ROM as code
  and data throughout, and Export as source turns it into a commented listing that reassembles byte
  for byte. The labels also apply to the 128K's copy of the 48K BASIC ROM, wherever its bytes match.
- **Bit-7 text and fill regions in annotations:** mark a table of strings whose last character has
  bit 7 set — such as the ZX Spectrum ROM's keyword and message tables — with **Mark As Bit-7 Text
  (.defc)**, and the Disassembly view lists one `.defc "TEXT"` row per string; mark padding or
  unused space with **Mark As Fill (.fillb)**, and each run of one repeated byte is a single
  `.fillb 1170,$FF` row. Every region kind a machine supports — Text, Bit-7 Text, Fill, and Copper
  and DMA on the Next — is now in both annotation menus, the Disassembly view's row menu and the
  NEX/ROM annotation editor's, and in the region dialogs, whose type choices now sit in two rows.
  Export as source writes `.defc` and `.fillb` and still reassembles byte for byte; the SkoolKit
  export writes them as `DEFM "AB","C"+128` and `DEFS 1170,$FF`, and the SkoolKit import now reads
  both forms. Bit-7 text is offered on every machine but the ZX80 and ZX81.
- **Completeness level hover card in the ROM annotation editor:** rest the pointer on the readiness
  chip, the "records level" text, the Completeness column head or a page's level meter, and a card
  explains the three levels, marks which ones are reached and which comes next, and counts what is
  still missing: the call and jump targets without a label and the labels without a synopsis. The
  card opens after a short pause, stays open while you move onto it, and closes on Escape; it also
  opens when the keyboard focuses one of those places.
- **The +2A/+3 and +2E/+3E ROMs fully annotated:** the editor ROM (ROM 0), the syntax ROM (ROM 1)
  and the +3DOS ROM (ROM 2) of the ZX Spectrum +2A/+3, in the v4.0, v4.1 and Spanish versions, and
  of the +2E/+3E now have annotations at the same completeness as the 48K ROM's: every routine is
  labelled and described and its lines are commented, from start-up, the menus and the editor to +3
  BASIC's commands, the disk operating system's calls, the floppy and hard disk drivers, and the
  +3E's streams, partitions and drive letters. Calls from one of these ROMs into another are listed
  with the address they pass as a `.defw`, so the code after them lines up, and Export as source
  reassembles each ROM byte for byte.
- **The ZX Spectrum Next's ROMs fully annotated:** the four pages of NextZXOS, the alternate ROM,
  the DivMMC ROM and the Multiface ROM now have annotations at the same completeness as the 48K
  ROM's: every routine is labelled and described and its lines are commented, from start-up, the
  menus and the Browser to NextBASIC's commands and editor, sprites, tiles, layers and PLAY, the DOS
  calls and the SD card driver, the FAT file system and the NMI menu. The Disassembly view lists the
  address or byte that follows a call into another ROM or into the DivMMC's memory as data, so the
  code after it lines up, and Export as source reassembles each ROM byte for byte. The enNextLG.rom
  variant shares them.
- **C with z88dk.** Klive builds, runs, debugs and exports C programs with z88dk: a z88dk
  Integration dialog (Settings › Integrations or `z88dk-setup`) finds an installation or downloads a
  release from GitHub, `.c` build roots compile for the running machine (every ZX Spectrum family
  machine, from the 48K, 128K, Pentagon 128 and +2A/+3/+2E/+3E to the Timex models, the Scorpion and
  the Next, and the ZX80/ZX81 and Cambridge Z88 application cards), errors reach the Problems view,
  breakpoints stop on C lines, Step Into/Over/Out step C statements, the Call Stack and Variables
  panels show functions, parameters, locals and globals, Export copies the native file z88dk wrote,
  new `z88-dk` project templates cover every supported machine, and a build warns when z88dk's ZX
  Spectrum Next startup code would run into `printf`'s format table, which can stop the program from
  starting.
- **The HT-1080Z:** Klive emulates the Hungarian school computer in five models - Series I,
  Series II and the HT-1080Z/64, and Series I and II with 48K - with their ROMs, Level II BASIC and
  character sets, the accented letters and the /64's Hungarian and mathematical characters, the
  /64's AY sound chip, and a virtual keyboard in the original's colours. Programs load from `.cas`,
  `.cmd` and `.bas` tapes (Load and Run, `tape-load`, the Explorer, drag and drop, `klive run`),
  fast or in real time, and `CSAVE` writes `.cas` files. The screen is drawn against the CPU clock,
  with the black dashes a video-memory access leaves, VIDEO CUT and PAGE. Debugging, the BASIC
  Listing, the disassembly of the ROM's tables, execution history, reverse debugging, code coverage,
  the beam position overlay and state files work as on the other machines.
- **Machine code for the HT-1080Z:** the assembler takes `.model HT1080Z`, and Run and Debug
  start the code in the emulated machine as its `SYSTEM` command would: Klive answers the power-on
  question so BASIC keeps below the code, writes it into RAM and starts it, and a `RET` goes back to
  BASIC. Inject leaves the code for `X=USR(0)`. Export writes a `.cmd` load module or a `.cas` tape
  that loads with `SYSTEM`. A new project template prints a welcome on the screen; `klive run` and
  the Z80 unit-test runner take HT-1080Z projects too.
- **HT-1080Z tape file viewer:** clicking a `.cas`, `.cmd` or tokenised `.bas` file shows what it
  holds instead of its hex bytes - a summary (name, program or code, start address, play time,
  whether it fits a 16K model), a timeline of the tape, a memory map of where it loads, and its
  parts
  with their bytes explained field by field. BASIC programs are listed with their keywords picked
  out, in the Series I, Series II or /64 characters, and every part pops out as a BASIC listing, a
  disassembly or memory. A machine-code tape can be debugged from its start address - a button on
  its tab, an Explorer entry, or the new `tape-load -e` - and clicking the summary's start address
  selects the record that holds it. A `.bas` file is now an HT-1080Z program only when its content
  is a
  tokenised one: BASIC source text with the same extension opens in the code editor, as in the other
  machines' projects, and the HT-1080Z's deck refuses it with a clear message.
- **HT-1080Z ROM annotations:** Klive now ships every HT-1080Z ROM annotated: the Level II BASIC of
  Series I and II and of the HT-1080Z/64, the extension ROM of each model and the three character
  generators. Every call and jump target has a label and every label a synopsis, the tables,
  messages
  and number constants are marked as data, and each character is described, so the ROMs read by name
  in the Disassembly view of a running HT-1080Z (the extension at `$3000` included) and in the ROM
  annotation editor.
- **Late ULA timing:** the ZX Spectrum 16K, 48K and 128K can run with the "late" (alternate) ULA
  timing of many real machines, everything the ULA does one T-state later against the interrupt.
  Switch it on with **Machine › ZX Spectrum 48K / 128K › Late ULA Timing** or in Settings ›
  Emulator; an `.szx` snapshot sets the timing its machine ran, and saving one records it.
- **Snow effect:** the ZX Spectrum 16K, 48K and 128K show the "snow" of the real machine when a
  program points the I register at contended memory: the CPU's memory refresh disturbs the ULA's
  screen reads. It is on by default; **Machine › ZX Spectrum 48K / 128K › Snow Effect** or Settings
  › Emulator turns it off.
- **ZX Spectrum accuracy, published:** a new documentation page, "ZX Spectrum: how Klive's accuracy
  is tested", lists the community's timing test programs Klive's 48K, 128K and +2A/+3 pass - ZX
  Spectrum Timing Tests 48K and 128K, HALT2INT, Float48K, FloatSpy, Border Time, Screen Time, Timing
  Test, the ULA 48/128/128E +3 picture tests and IR Contention - with what each one checks and
  Klive's own screen running it. HALT2INT's results stand beside its author's photos of a real early
  and a real late 48K, the picture tests are checked against real machines' photos, and the page
  says what is not proven yet. The landing page links to it under "Tested against real hardware".
- **Disk Explorer:** .dsk (+3DOS), .trd and .scl (TR-DOS) disk images open as their files. List
  them,
  preview BASIC listings, screens and code (as memory or disassembly), add files by dragging them
  from
  the project explorer or the desktop (a .tap's files with their headers, a .scr as a screen, a .bas
  text file tokenised, anything else as code), save them to the host, rename and delete them, set
  +3DOS attributes, and compact a TR-DOS disk. The Layout view shows every track and sector coloured
  by what it holds. A disk in the running machine's drive can be edited too: the machine pauses, the
  disk is written and put back, and the machine runs on. The new `disk` command (`ls`, `info`,
  `add`,
  `get`, `rm`, `mv`, `compact`, `new`) does the same from the command prompt and automation, and
  `klive disk` does it headless on image files; `-start` gives a BASIC program its auto-run line, so
  the +3's Loader runs it. Export Code (`expc -f dsk` or `-f trd`) writes a disk that boots the
  program: the +3's Loader runs its DISK loader, and TR-DOS its boot loader. The Create Disk File
  dialog and `crd` put a new disk into the open project's `disks` folder, or into `Klive/Disks` when
  no project is open, unless you name another folder. A new tutorial, *Working with disks*, walks
  through making, booting and inspecting a disk and an SD card.
- **Hard-disk images and the DivMMC:** the Disk Explorer opens .img, .hdf and .cim hard-disk images
  and SD cards with FAT16 or FAT32 file systems: browse their folders and long file names, pick a
  partition, add files and whole folders as they are, save, rename and delete them, and see the
  volume's areas and a cluster map with the selected file's clusters outlined. The Next's SD card
  opens there too. The `disk` command and `klive disk` make (`new card.img fat16 64`), list and fill
  these images (`mkdir`, adding a folder). The ZX Spectrum 48K, 128K and +2A/+3 can have a DivMMC
  interface (Machine › SD Card › DivMMC Interface), which boots esxDOS from your own ROM (Settings ›
  Machine › esxDOS ROM) and reads an .img, .hdf or .cim SD card; its NMI button is in the same menu,
  the debugger shows its ROM and RAM banks as memory partitions, and reverse debugging undoes the
  card writes it discards.
- **Hardened +3 disks:** Klive now reads and writes standard and extended `.dsk` images byte for
  byte,
  including weak sectors, CRC-error and deleted-data sectors, mixed sector sizes and 80-track
  double-sided disks, and the +3's disk controller keeps every sector's own ID, size and status, so
  protected disks behave as on the real drive and +3 BASIC's `FORMAT` works. Create Disk adds a 720K
  double-sided, 80-track type, and its blank disks are what the +3's own `FORMAT` lays down. This
  also
  fixes several faults: a double-sided disk from Create Disk came out single-sided; a +3 save could
  land on the wrong sector of a CPC data-format disk, a disk with repeated sector IDs or one with
  mixed sector sizes; disks with more than 42 tracks could not be opened; the disk viewer always
  reported weak sectors; and every TR-DOS disk save on the Pentagon and Scorpion also reported
  "Updating attached disk media failed".
- **BASIC listings from the Disk Explorer:** a BASIC program on a `.dsk`, `.trd`, `.scl` or `.mdr`
  opens in its own BASIC listing tab, as a tape's BASIC block does, with the Spectrum font and its
  autostart line.
- **ZX Interface 1 and Microdrives:** the ZX Spectrum 16K, 48K, 128K and +2 can have an Interface 1
  with two Microdrives (Machine › Interfaces), running the shipped second-edition ROM or your own.
  `.mdr` cartridges are inserted, created blank (into the project's `cartridges` folder when a
  project
  is open), write-protected and saved as; what the Spectrum writes goes back into the file sector by
  sector. FORMAT, CAT, SAVE *, LOAD *, VERIFY *, ERASE, MOVE and the OPEN # streams work as on the
  real drive, at its speed or with Fast Microdrive. Boot Cartridge in Microdrive 1 runs a
  cartridge's
  `run` program. The Disk Explorer and `disk` open `.mdr` files, `crd mdr` and `crd mdrblank` make
  cartridges (in the same folder), and Export Code (`expc -f mdr`) writes one that boots your
  program.
  `.z80` and `.szx` snapshots keep the interface and its paging (`.szx` also links the cartridges),
  and RZX recordings and reverse debugging work with it. RS232 and the network are not connected.
  The
  Interface 1 and the DivMMC are connected one at a time.
- **Boriel BASIC 2.0.0-beta29:** Klive now comes with Boriel's `zxbc` 2.0.0-beta29 instead of
  beta25, and offers to update an older version you have installed.
- **One code generator for every language Klive compiles, and a source-level debugger for any
  language:** Klive BASIC's optimiser, Z80 code generator, runtime and debug-information builder are
  now a shared back end that Klive's future compilers (Pascal first) build on as they are, and the
  source-level debugger no longer assumes BASIC — it reads every compiler's debug information in one
  language-neutral form. As a first result, z88dk C programs get watch expressions in the Variables
  panel, with C's operators and meanings: `total / 2` divides whole numbers, `a == 3 && b != 0`
  gives 1 or 0, `&count` is an address. Klive BASIC programs compile to the same code as before; its
  `'@emit-ir` listing now names instructions in the back end's terms (`routine`, `localcall`,
  `exit`), and a program that uses `READ` is one byte shorter.

### Fixes

- Disassembly: on the ZX80, the byte after each `RST $08` in the 4K ROM was listed as an
  instruction,
  which threw the following code out of step, and the 4K ROM was decoded with the ZX81 ROM's
  calculator rules. The byte now shows as the error code with its report number; a ZX80 with the 8K
  ROM keeps the ZX81 decoding.
- Annotations: with no project open, `ann-new`, `ann-open` and the `rom-ann-*` commands took a
  relative
  file name as relative to Klive's own folder, so `ann-new zx80.rom.dis` wrote an annotation set
  among
  Klive's application files. A relative path now needs an open project, and the command says so;
  `ann-new` with a `.rom.dis` name also points to `rom-ann-new` for a ROM's own annotations.
- Source export: `export-asm` could write a file that did not assemble, or assembled to the wrong
  bytes. A floating-point literal after `RST $28` in 48K or ZX81 ROM code was counted as one byte,
  an
  end-of-line comment of more than one line had its second line written as code, and a relative jump
  near `$FFFF` that wraps round to low memory was rejected by the assembler; it is now written as
  its
  bytes.
- Project templates: the ZX Spectrum Next's `default` template was a copy of the ZX Spectrum 48K's
  (`.model Spectrum48`, calls into the 48K ROM), so it did not work on the Next. It is now a Next
  program: it runs at 28 MHz, prints with the Next's pixel instructions and ends in a loop, as a
  `.nex` program must.
- Tape viewer: a `.tap` or `.tzx` file scrolled as a whole page besides its block list and details,
  and the mouse wheel did nothing over a details pane too short to scroll. The block browser now
  fills
  the space below the timeline, so the list and the details are the only scrollers, and a block's
  title and Pop out button stay at the top of its details while they scroll.
- Klive BASIC on the ZX Spectrum +3: a program could crash into the editor when an interrupt arrived
  while the runtime was switching to the 48K BASIC ROM (for Float arithmetic, SCREEN$ or print42).
  On models with a disk drive, the interrupt routine paged the wrong ROM in from the half-updated
  BANKM and BANK678 system variables. The switch now runs with interrupts disabled.
- Z80: a halted CPU fetched the HALT instruction's own address over and over instead of the byte
  after it, so on the ZX Spectrum a HALT at `$7FFF` was contended on every halted cycle. HALT2INT
  now matches its author's photos of real 48Ks.
- Z80: the operand and data accesses of CB-, ED-, DD- and FD-prefixed instructions (`LD (nn),BC`,
  `LD A,(IX+d)`, `BIT b,(HL)`...) happened one T-state early, so the ZX Spectrum contended them at
  the wrong T-state and code using them in contended memory ran at the wrong speed; a repeated DD/FD
  prefix also took 3 T-states instead of 4. ZX Spectrum Timing Tests 48K now passes every test.
- ZX Spectrum 128K: the contention table was wrong on every display line but the first (a delay
  missing before the line's first cell, a stray one after its last), and the frame interrupt lasted
  32 T-states instead of 35. With late timing (its authors' machine), ZX Spectrum Timing Tests 128K
  now passes every test.
- ZX Spectrum +2A/+3: the gate array's timing followed the older machines' ULA. Port $FE and the
  instructions' internal cycles were contended, which the gate array never does, and a border colour
  change appeared 4 T-states (8 pixels) late. Timed border effects such as ULA 128E +3 Test now draw
  what a real +3 shows.
- ZX Spectrum 48K and 128K: a border colour change could start in the middle of a character's width
  and landed up to 14 pixels to the right of where a real machine puts it. The border now changes
  once per 8 pixels, exactly where the hardware does.
- ZX Spectrum 48K and 128K: when the I register pointed into contended memory, the CPU was held
  during the refresh at the end of every instruction fetch, which the ULA cannot do. Code running
  that way, such as IM 2 interrupt tables in the lower RAM, ran too slowly while the screen was
  drawn; IR Contention and ULA 128 Timing Test now draw the pictures real machines do.
- ZX Spectrum 48K and 128K: a write to the screen memory reached the picture a few T-states too late
  against the ULA's reads, so beam-racing code that writes a cell just before the ULA reads it
  showed the old byte.
- Dialogs: a field's label, its input box and its error message were packed too tightly - in the
  Rename and New File dialogs the prompt and the error touched the box. Every dialog now spaces them
  8px (label to field) and 6px (field to error), with 16px between fields.
- Disk Explorer: a disk image or cartridge changed with the `disk` command (`disk add`, `disk rm`,
  ...) kept showing its old files in an already open Disk Explorer until it was opened again. Every
  open view of the image now reloads after any edit.
- Memory dumps (the Disk Explorer's sector view and file previews, and other static dumps): when the
  bytes did not fill the last row's section of eight, its characters were drawn too far left, out of
  line with the rows above.
- Debugger: a BASIC watch expression using `MOD` with a negative operand showed a different result
  from the program's: `-100 MOD 3` was shown as -1, while the compiled program computes 1 (the
  remainder of the magnitudes). Watches now compute `MOD` as the program does.
- Profiler: the routine table said its routines came from Klive BASIC for every program with
  source-level debug information, z88dk C and Boriel BASIC programs included. It now names the
  compiler that built the program.
- An automation request waiting for the IDE to start sometimes failed with a `timeout` error instead
  of `not-ready` when its timeout ran out; it now always reports `not-ready`.
- ZX Spectrum Next: the CPU set some flags the way a Zilog Z80 does, not the way the Next's own FPGA
  CPU (the T80N) does. `BIT n,(HL)`, `BIT n,(IX+d)`, `IN r,(C)`, `LD A,I`, `LD A,R`,
  `CPI`/`CPD`/`CPIR`/`CPDR`, the block I/O instructions and the Z80N block copies (`LDIX`, `LDDX`,
  `LDIRX`, `LDDRX`, `LDPIRX`) now set the same flags as the hardware, and `IN r,(C)` sets parity.
  `PIXELDN` now wraps at the bottom pixel row as the hardware does, and the undocumented `ED B6`
  runs
  as `LDIRX` instead of doing nothing. All 115,854 cases of a new CPU comparison against the
  simulated
  FPGA source now match.
- ZX Spectrum Next: several timings differed from the Next's FPGA core. `NEXTREG reg,A` took
  14 T-states instead of 17; an NMI requested through NextReg $02 was taken one instruction late;
  `IN` and `OUT` acted at the end of the I/O cycle instead of in its middle, so a program read the
  line counter, the interrupt flag, the CTC counter and the floating bus too early; the CPU took the
  frame and line interrupts 1 T-state too early, and their pulses were half a T-state too long; a
  switch to Pentagon timing raised an extra interrupt; the line counter jumped to the new timing's
  values in the first frame after a timing change; a CPU speed change took effect at the wrong
  moment; +3 memory contention was decided 1 T-state late; and the DMA handed the bus over and back
  at the wrong moments, timed prescaled and burst transfers short, missed interrupt flags during a
  long transfer and let an NMI that broke into a transfer run one instruction late. Each now matches
  the simulated FPGA source to the T-state, checked by probe programs run on both, and 877 of the
  893
  replayed Next hardware test programs now end in the same state on both, against 728 before.
- ZX Spectrum Next: the floating bus (a read of port `$FF` during the display) showed the bytes of
  the unscrolled standard screen at `$4000`, whatever the ULA's hardware scroll (NextRegs
  `$26`/`$27`) or Timex screen mode (port `$FF`); it now shows the bytes the ULA actually reads, as
  the hardware does.
- ZX Spectrum Next: with port `$123B` mapping Layer 2 into memory, a 16K part and a bank offset that
  added up to 8 or more wrapped round to the picture's first banks (part 2 with offset 7 reached
  bank +1 instead of +9); they now add up as on the hardware.
- On the ZX Spectrum Next, LoRes in Radastan mode with ULA+ on used the whole palette offset as the
  high nibble of each dot's colour index; it now takes the ULA+ palette's group as the hardware does
  (`11` and offset bits 1–0), so Radastan pictures under ULA+ show the right colours.
- ZX Spectrum Next: the sprite engine ran out of time on a crowded line at the wrong sprite. Klive
  counted 18 clocks for a 1× sprite instead of 17, refused a sprite by the previous sprite's scale
  instead of its own, let sprites parked off the right cost nothing, and never cut a sprite part-way
  at the end of a line, so a line with every sprite on it showed 71 sprites instead of 75; the line
  budget now matches the hardware, checked clock by clock against its simulated sprite engine.

## 0.64.0 (2026-10-18)

### Highlights

- **Reverse debugging on every Z80 machine:** step back, reverse-continue to the last breakpoint
  hit, take over in the past, and save the session as a `.klr` debug recording (#1445).
- **Code coverage, a memory heat map and an exact profiler** on every Z80 machine (#1446).
- **Z80 unit tests** in DeZog's conventions, with a Unit Tests panel and the new `klive` command
  line for CI (`klive test` with JUnit and LCOV, `klive build`, `klive run`) (#1446).
- **ZX Spectrum Next inspectors:** Copper debugging, and live Sprite, Tilemap and Layer 2
  inspectors, with layer hiding and a pixel probe on the emulator screen (#1434).
- **New machines:** the Pentagon 128 with TR-DOS disks, the ZX Spectrum +2A/+3 with Amstrad's
  original ROMs, and experimental Timex TC2048/TC2068/TS2068 and Scorpion ZS-256 machines (#1431).
- **RZX input recordings:** play, debug, record, roll back and render `.rzx` files to video (#1431).
- **Reverse-engineering tools:** annotations on every machine, annotated ROMs, code and data
  detection from coverage, a graphics finder, SkoolKit import/export and export as re-assemblable
  source (#1448).
- **Boriel BASIC 2 comes with Klive,** with source-level debugging on the ZX Spectrum and the Next
  (#1463).
- **Klive speaks your language:** the IDE in Spanish, Portuguese (Brazil and Portugal), German and
  Hungarian (#1464, #1465).
- **A reorganised menu bar and a new Settings dialog,** with a Debug menu and one **File › Open
  File...** for every kind of file (#1443).

### Key fixes

- Cambridge Z88: no more noise below a small Screen Base File on the larger LCDs, the known issue of
  0.63.0 (#1433).
- Assembler: `DEFB` accepts strings (#1437).

### Breaking changes

- ZX Spectrum 48K, 128K and +2E/+3E machine states saved by 0.63.0 no longer load exactly, because
  the emulator cores' memory layout changed. Such a `.kls` file loads from the `.szx` snapshot it
  carries: nearly the same state, without the tape's exact position, the disk controller's state and
  a few CPU details. Klive says when this happens (#1431, #1432).
- Boriel ZX BASIC 1.x (`zxbc` 1.19) is no longer supported as the external compiler, and the
  `zxb-reset` command is gone. An existing `zxbasic.compiler zxbc` setting now means Boriel BASIC 2
  (#1463).
- Many menu items moved in the menu redesign, and the per-type load items, the IDE menu and the View
  and Machine check items are gone (the options are in Settings). Keyboard shortcuts are unchanged.
  The Settings page of the documentation has a **Where Did It Go?** table with the new place of
  every moved item (#1443).

### Features

- **Execution History on every Z80 machine:** **Debug › Execution History** (or `show-history`)
  lists the last instructions the CPU ran in a debug session: 131,072 on the Next and 65,536 on the
  other machines. Each row shows the bank and address, the bytes that actually ran, the disassembly,
  the source line, and the registers and flags the instruction changed. A HALT wait, a ZX80/ZX81
  display line and a Next DMA bus hold are each one row with a count, and **Fold interrupts** turns
  each interrupt service into one expandable row. Click a row for the full registers before and
  after it and the memory map at that time; double-click it to go to its source. A plain **Start**
  records nothing (#1445).
- **Reverse debugging on every Z80 machine:** while a debug session is paused, **Step Back**, **Step
  Forward**, **Reverse Step Over**, **Reverse Step Out** and **Reverse Continue** (Alt+F5) put the
  whole machine back at any recorded instruction, memory, devices and screen included, and every
  panel shows that moment. Stepping or continuing from the past replays the recorded run with your
  breakpoints active, and **Take over here** makes the current point the present and goes on live
  (on the Next this undoes the SD card writes of the discarded future). Reverse Continue checks
  every breakpoint kind, so a memory-write breakpoint finds where a byte last changed; a long search
  shows its progress and can be cancelled (`reverse-continue-cancel`). The status bar shows how far
  back you are, and a click returns to the present. **Settings › Debugging** sets how much memory
  the timeline may use (#1445).
- **Trace export:** **Debug › Export Execution History...**, the Execution History's **Export**
  button or `history-export` (`hexp`) saves a range of the history as a text or CSV trace. The
  defaults suit diffing two runs: times are relative to the first row, the header has no export
  time, and `-nointerrupts` leaves interrupt services out. The columns can be chosen, and CSV has
  one column per register (#1445).
- **Debug recordings:** **Debug › Save Debug Recording...** (`drsave`) saves a reverse-debugging
  session to a `.klr` file. **Debug › Open Debug Recording...** (`drload`), **File › Open File...**
  or dropping the file on the Emulator window opens it on the same machine and configuration, paused
  where it was saved, with its whole past to step back through; its breakpoints and watches come
  with it as session breakpoints. A minute of a ZX Spectrum game takes about 1-2 MB, and `.klr`
  files have a viewer in the Explorer. A recording replays only in the Klive build that made it; for
  a file from another build, Klive offers to open its end state instead (#1445).
- **The advanced debugging features can be turned off:** the execution history, reverse debugging,
  debug recordings, code coverage and the profiler are on by default.
  `set -u features.advancedDebugging 0` and a restart turn them all off; a debug session then
  records nothing extra, and the related commands say how to turn the features back on (#1445,
  #1446).
- **Code coverage and the memory heat map on every Z80 machine:** **Debug › Code Coverage** (or
  `coverage on`) records which bytes of every bank ran, were read or were written, and how often, at
  full speed as well as while stepping. The editor marks source lines as covered, partly covered or
  not covered, and the Disassembly view marks the instructions that ran. The Memory view's **Heat**
  selector draws execution, read or write counts as a heat map and outlines self-modified bytes;
  `coverage smc` lists self-modifying code. `coverage export` writes LCOV, CSV or `.kcov` files,
  `coverage load` merges a `.kcov` file, and **Debug › Reset Coverage** starts over (#1446).
- **Profiler on every Z80 machine:** **Debug › Start Profiling** and **Stop Profiling** measure
  every instruction in a window of the run, with no sampling, and open the **Profiler** document.
  **Routines** shows the time per routine (from Klive BASIC SUBs and FUNCTIONs, `.proc` blocks or
  labels), **Addresses** the time per address, **Call tree** inclusive and exclusive time, and
  **Callers** what called a routine. Interrupts count as roots of their own, and time waiting in
  HALT is kept apart. `profile start -at <label> -until <label>` measures exactly one pass of a
  loop. Profiles export to speedscope, callgrind (KCachegrind), CSV and Fuse's format, and
  **Settings › Debugging › Profile hints in the editor** shows each routine's share in the source.
  The assembler's `.proc` blocks also appear in the editor's Outline (#1446).
- **Z80 unit tests,** with the Klive assembler and with sjasmplus, in DeZog's conventions, so DeZog
  unit-test projects run unchanged: a routine labelled `UT_...` is a test, and `TEST_...` macros
  check values. **Add unit-test support** in the **Testing** activity's menu (or `test-init`) adds
  the include file to a project. The **Unit Tests** panel runs each test on a fresh machine in the
  background, without touching the emulator, and shows passed, failed or error, the values that made
  a test fail and the T-states each test took; a click goes to the source. A failing test can be
  debugged in the emulator, and **Run all tests with coverage** feeds code coverage. Commands:
  `test-list`, `test-run`, `test-debug` and `test-junit`. Tests run on the ZX Spectrum 48K/16K,
  128K, +2A/+3/+3E and Next (#1446).
- **The `klive` command line,** for scripts and CI, needs nothing else installed and never opens a
  window. `klive test` builds a project and runs its unit tests, with exit codes, pretty, plain or
  TAP output, JUnit XML, and LCOV or `.kcov` coverage, giving the same results on every run.
  `klive build` compiles a project to a flat binary or Intel HEX. `klive run` runs a project, a
  tape, a snapshot, a state file, a NEX file or a ZX80/ZX81 program until a frame count, an exact
  T-state count, an address, a HALT, a breakpoint or a timeout, then writes memory dumps, registers,
  a PNG screenshot or a state file. On macOS, **Klive IDE › Install Command Line Tool...** puts
  `klive` on the PATH; the Windows installer adds it there (#1446).
- **Automation:** with **Settings › General › Automation** on (it is off by default), scripts drive
  the running Klive with `klive ide`: build, run and debug the project, wait for a stop, read and
  write registers and memory, set breakpoints, take screenshots and, at the **Full** level, run any
  IDE command. Any language can do the same through a local, token-authenticated JSON-RPC 2.0
  protocol. Three permission levels (Read, Control, Full) limit what scripts may do, and an
  **Automation** status bar item and output pane show the connected scripts and their calls (#1446).
- **Faster debugging:** debug sessions and project starts now run close to the speed of a plain Run
  on most machines, also with memory, I/O or conditional breakpoints set; before, they could take
  two to three times longer. A source-level Step Over of a long call is almost four times faster
  (#1446).
- **ZX Spectrum Next Copper debugging:** a **Copper** panel in the Debug activity shows the Copper's
  mode, state, PC, write pointer, line offset and beam, with the instructions around its PC. The
  **Copper List** document (**View › Machine Views › Copper List**, or `show-copper [index]`)
  decodes all 1024 instructions with their meaning and a colour swatch for palette writes, marks the
  Copper's PC and last hit, flags a list without `HALT` and `WAIT`s that never match at the current
  timing, and draws a raster ruler of where in the frame each `WAIT` acts. `bp-set cu:<index>` stops
  the machine when the Copper completes an instruction, with hit counts, conditions, logpoints and
  one-shots; set one from the list's gutter, its row menu (**Run to here**, `run-to cu:`) or the
  margin of a `.copper` source line. **Step Copper** (**Debug › Step Copper**, `step-copper`) runs
  to the Copper's next instruction (#1434).
- **The `.copper` pragma** writes Copper instructions in the Klive Z80 Assembler: `.copper wait`,
  `move`, `nop`, `halt` and `word`, with highlighting, completion and hover. The Copper List matches
  the live Copper memory back to these source lines, even when the list is uploaded at an offset or
  patched at run time, and **Go to source** opens the line (#1434).
- **Sprite Inspector for the ZX Spectrum Next:** **View › Machine Views › Sprite Inspector**,
  `show-sprites [n]` or `show-patterns [n]` opens one document with two linked views. **Sprites**
  decodes all 128 attribute slots (pattern, position, palette offset, transforms, anchors,
  visibility) with diagnostics chips, change markers since the last stop and **copy as
  nextreg/.db**; **Patterns** shows the 16K of pattern RAM in the live or a pinned sprite palette,
  with usage badges. An inspector shows the selection and a map of sprite space. `export-patterns`
  (or **Export pattern RAM as .spr**) saves the pattern RAM. The inspector only reads: it does not
  clear the sprite status port `$303B` (#1434).
- **Tilemap Inspector for the ZX Spectrum Next:** **View › Machine Views › Tilemap Inspector**,
  `show-tilemap [x y]` or `show-tiles [n]` opens one document with two linked views: **Map**, the
  40x32 or 80x32 map (whole, or as displayed) with each cell's tile, attributes and address, and
  **Tiles**, the 256 or 512 definitions with usage counts and unused tiles dimmed. Select a tile and
  every cell that uses it is outlined. Diagnostics check the map, the tile definitions and the ULA
  screen for setup mistakes such as overlaps. The inspector only reads, so opening it never changes
  the machine (#1435).
- **Pattern and tile snapshots:** **Open in sprite editor** in the Sprite Inspector pops a sprite
  pattern, as its sprite shows it, into a read-only sprite editor, and **Open tile snapshot** in the
  Tilemap Inspector pops a tile into a read-only 8x8 viewer, with the cell's transform and the
  palette frozen at the stop (#1435).
- **Layer 2 Inspector for the ZX Spectrum Next:** **View › Machine Views › Layer 2 Inspector** or
  `show-layer2 [shadow|window]` shows the displayed (`$12`), shadow (`$13`) or `$123B` write-window
  banks as an image at their resolution, either whole with the 16K bank boundaries outlined, or as
  displayed with the scroll and clip window applied. A Banks strip names each bank's role, and the
  pixel inspector gives a pixel's byte, palette index and addresses: **Show in memory** opens the
  byte (in its 8K page when it is not mapped), and **Break on write** sets a bank-relative write
  breakpoint (#1436).
- **A viewer for `.sl2` and `.nxi` Layer 2 pictures,** at 256x192, 320x256 or 640x256 (the toolbar
  switches between the last two, which have the same size), with the palette the file carries or the
  Next's default Layer 2 palette (#1436).
- **Hide, solo and probe the ZX Spectrum Next's video layers:** the Layers strip under the emulator
  screen (**Settings › Emulator › Show the Layers strip**, the status bar's context menu, or the
  `layers` command, such as `layers spr off` or `layers l2 solo`) lists the layers in their `$15`
  priority order, hides or solos each one, marks where no layer is opaque, and draws the four clip
  windows. A paused picture is redrawn exactly at once, even after mid-frame Copper changes. The
  pixel probe names the layer that produced a pixel and the rule that made it win, and a click opens
  the inspector that owns it. **View › Machine Views › Layers** (`show-layers`) shows the priority
  stack and a card per layer. This changes only what the emulator shows, never what the machine
  does, and a pill on the screen says when a layer is hidden (#1442).
- **The beam position on the paused screen,** on the ZX Spectrum Next and on the 48K, 128K, +2A/+3,
  +2E/+3E, Pentagon, Scorpion and Timex models: when the machine pauses, a line marks the beam's
  row, a pill gives its raster line, paper row, position in the line and frame tact, and the part of
  the picture left from the previous frame is hatched. The paused picture is first brought up to the
  beam, without changing the machine. Blanking is named, pointing at a pixel tells how many tacts
  until the beam draws it, and on the Next a Copper breakpoint's hit is shown as a second marker.
  Switch it with the emulator toolbar's beam button, **Settings › Emulator › Beam position** or
  `beam [on|off]` (#1442).
- **Sprite attribute breakpoints on the ZX Spectrum Next:** `bp-set sp:<sprite>` stops after an
  instruction writes an attribute byte of that sprite, whether the CPU, the DMA or the Copper wrote
  it, through port `$57` or the NextReg mirrors. The stop reports the byte, its old and new value,
  and the writer, and `-attr` limits the breakpoint to some of the five bytes. You can also set one
  from the breakpoint dialog or the Sprite Inspector's row menu (#1445).
- **Copper and DMA regions in `.NEX` annotations:** mark a range of a popped-out bank as a Copper
  list or a zxnDMA program, and the listing shows it as `.copper` / `.dma` pragmas, with each
  instruction's meaning in the comment column. Every row reassembles to the bytes it shows, and the
  annotation file stays readable by older Klive versions (#1444).
- **New model: the Pentagon 128,** the Russian 128K clone much of the demoscene writes for. It is a
  model of the ZX Spectrum 128K with the same ROMs, paging and AY and the Pentagon's own timing: 3.5
  MHz, a 71,680 T-state frame (224 T-states by 320 lines), no memory or I/O contention and no
  floating bus. Running, debugging, injecting code, the tape loader, snapshots and state files work
  as on the 128K. `.szx` and `.z80` snapshots of a Pentagon open on it and are saved as a Pentagon,
  and a 128K snapshot keeps a Pentagon project on the Pentagon (#1431).
- **TR-DOS disks on the Pentagon 128:** the Pentagon has the Beta 128 disk interface, with two
  drives that take `.trd` and `.scl` images, and TR-DOS. Klive cannot ship the TR-DOS ROM, so name
  your own 16K copy under **Settings › Machine › TR-DOS ROM**; without it the Pentagon runs without
  its drives. **Machine › Disks** inserts, ejects and write-protects disks; TR-DOS writes go back
  into `.trd` files, while an `.scl` is never changed (**Save Disk in Drive A as .trd...** keeps the
  changes). **Create Disk File...** and `crd` (for example `crd trd80ds games`) make blank TR-DOS
  disks, and **Boot Disk in Drive A** selects 48 BASIC, enters TR-DOS and runs the disk's `boot`
  program. The debugger shows the TR-DOS ROM as partition `R2`, so `R2:$3D2F` stops only in TR-DOS.
  `.szx` snapshots and state files keep the disk interface's state (#1432).
- **ZX Spectrum +2A/+3 with the original Amstrad ROMs:** the +2A/+3/+2E/+3E machine gains eight
  models that boot Amstrad's unmodified ROMs: the +2A (v4.1 and Spanish v4.1) and the +3 (v4.1, the
  1987 v4.0 and Spanish v4.1, each with one or two drives). Pick one when a program must behave
  exactly as on the original machine; running, debugging, injecting code, tapes, `.dsk` disks,
  snapshots and state files work as on the +2E/+3E. A `.z80` or `.szx` snapshot of a +2A or +3 stays
  on a +2A/+3 model when the project already uses one, and is saved back as a +2A or +3 (#1431).
- **New experimental machines: the Timex TC2048, TC2068 and TS2068.** They run 48K software and add
  the Timex SCLD's screen modes (a second screen, 8x1 extended colour and 512x192 two-colour), port
  `$FF` and the 3.528 MHz clock; the TS2068 has a 60 Hz frame and the TC2048 a built-in Kempston
  port. The 2068s add 8K bank switching from the HOME bank, the cartridge DOCK and the Extension ROM
  (partitions `H0`-`H7`, `D0`-`D7` and `X0`-`X7` in the views and breakpoints), an AY chip with the
  PSG panel, two joysticks, and cartridges: **Machine › Cartridge › Insert Cartridge...** takes a
  `.dck` file. Klive cannot ship Timex's ROMs, so name yours under **Settings › Machine** (TC2048
  ROM, TC2068 ROM or TS2068 ROM); until then the machine boots the Sinclair 48K ROM. With a 2068 ROM
  other than the known TS2068 one, the IDE cannot start a program or a tape. `.szx` and `.z80`
  snapshots load and save; a `.sna` saves as a 48K, and Klive names what it loses (#1432).
- **New experimental machine: the Scorpion ZS-256,** a Russian 128K-compatible machine with 256K of
  RAM in sixteen banks (`B0`-`B15`), port `$1FFD`, four ROMs (`R0`-`R3`: the 128K editor, 48K BASIC,
  the service monitor and TR-DOS) and a built-in Beta 128 disk interface with two drives, as on the
  Pentagon. Klive cannot ship its 64K ROM, so name yours under **Settings › Machine › Scorpion
  ROM**. Until then it boots the 128K ROMs and takes TR-DOS from the TR-DOS ROM setting, and
  running, debugging, the tape loader and booting a disk work as on the 128K. With the Scorpion's
  own ROM the IDE cannot start a program, tape or disk in its editor, so load them by hand. `.szx`
  and `.z80` snapshots keep all sixteen banks; a `.sna` is refused while `$1FFD` is in use (#1432).
- **RZX input recordings:** Klive plays and records RZX files (version 0.13) on the ZX Spectrum 48K
  (16K and NTSC too), the 128K and the +2E/+3E, and a recording made on a +2A or +3 plays on the new
  Amstrad models. Open an `.rzx` file with **File › Open File...**, drop it on the Emulator window,
  use **Play recording** in the Explorer or the recording's tab, or `zx-rzx <file>`. **Debug
  recording** (`zx-rzx <file> -d`) stops at the first instruction, breakpoints and stepping work
  while it plays, and a desync pauses the machine and names the frame. The `.rzx` viewer shows the
  file's details, its segments (each can be played from, `zx-rzx <file> -s <n>`) and its first
  snapshot. **Machine › Record › RZX: Record** (`zx-rzx-record`) records from the current state with
  a rollback point every five seconds, with **RZX: Roll Back** (`zx-rzx-rollback`), **RZX: Insert
  Rollback Point** (`zx-rzx-point`) and **RZX: Stop and Save...** (`zx-rzx-stop <file>`). **RZX:
  Render a Recording to Video...** (`zx-rzx-video <file>`) plays a recording into a video file. A
  PLAY/REC badge in the status bar shows the frame counter (#1431).
- **Machine code for the ZX81 and ZX80:** the assembler takes `.model ZX81` and `.model ZX80` (and
  `#ifmod`), the `.defzx` pragma writes text in the machines' character sets, and code above `$7FFF`
  gets a warning; a source with no `.model` is assembled for the running machine. **Run** and
  **Debug** put the code into a `1 REM` line followed by `2 RAND USR <entry>` and type `RUN`, so the
  code is debugged at source level as on the other machines, and **Inject** only writes the program.
  Code that starts at the program's base is taken as a complete program. **Export** (or
  `expc <file> -f p|o`) writes a `.p` or `.o` file, and on a `.p` file `-as` makes it run itself
  once loaded. New **ZX81** and **ZX80** project templates print a welcome message, and `klive run`
  works on these projects (#1461).
- **BASIC Listing for the ZX81 and ZX80:** **View › Machine Views › BASIC Listing** lists the
  program in a ZX81 or ZX80 the way the machine's own `LIST` prints it, with the ROM's keyword
  spacing, and line numbers above 9999 shown as the ROM shows them (14393 as E393). A ZX80 with the
  8K ROM is listed as a ZX81 (#1460).
- **ZX81 SAVE writes a `.p` file:** `SAVE "NAME"` on the ZX81 writes the program to `NAME.p` in the
  saved-files folder, as a Spectrum SAVE writes a `.tzx`. With *Fast Load* on, the save is instant;
  press BREAK while it saves, and no file is written (#1460).
- **A viewer for ZX81 `.p` and ZX80 `.o` files:** a summary strip (size, RAM needed, lines, auto-run
  line, FAST/SLOW) and the file's parts at their own addresses: system variables, BASIC program,
  display file and variables. Each part pops out as Memory, Disassembly, a BASIC listing, or the
  screen drawn with the machine's own characters. ZX80 files (`.o`/`.80`) open in the same viewer
  with the ZX80's keywords and variables (#1460, #1462).
- **A ZX80 virtual keyboard** in the original 4K machine's colours, with blue keys and white and
  amber legends taken from the ZX80 ROM; each legend is the key or SHIFT plus the key. A ZX80 with
  the 8K ROM shows the ZX81 keyboard (#1460).
- **TV noise without sync on the ZX80 and ZX81:** a ZX81 in FAST mode, or a ZX80 while it computes,
  sends no usable picture, which a real television showed as noise and Klive as black. Turn on
  **Settings › Emulator › Show TV noise without sync** (off by default) to see animated grey noise
  instead. SAVE and LOAD stripes still show, and screenshots and recordings keep the real picture
  (#1460).
- **ZX80 and ZX81 system variables:** the System Variables panel lists them, and the disassembly
  names operands such as `D_FILE` and `E_LINE`. Labels follow memory mirrors: a label shows at every
  address where its byte appears, and a mirror row says which address it mirrors (#1448).
- **Annotations on every machine:** the Disassembly view is now an editable, annotated listing on
  the ZX Spectrum 48K, 128K, +2A/+3 and Next, the Pentagon, the Scorpion, the Timex machines, the
  ZX80 and the ZX81. Right-click a row to add a label, a synopsis or an end-of-line comment, or to
  mark data; the `label` command adds a label from the command prompt. Annotations are kept in a
  `.dis` file beside the program: `nex-run`, `zx-snapshot`, `tape-load` of a ZX80/ZX81 program and
  the open project (`annotations.dis`) choose it for you, or pick one with `ann-new` or `ann-open`.
  Snapshot banks can be annotated too. The same names appear in the Execution History, the Call
  Stack, the Profiler and `dis`, and on every machine with banks, `bp-set` accepts
  `<bank>:+<offset>` and `<bank>:<label>` (#1448).
- **ROM annotations:** Klive recognises a ROM by its bytes, also when it is loaded from your own
  file, and shows the labels and comments it ships for it, so calls into the ROM read by name. This
  release ships the main entry points of the ZX Spectrum 48K ROM and the whole ZX81 ROM: a label on
  every call and jump target, a synopsis for each of its 604 labels, its data regions, and its
  tables (keys and keywords, edit keys, the calculator, syntax, operator priorities and the
  character set). ROM labels are set in italics, and the Disassembly view's **ROM labels** switch
  hides them. `bp-set ROM:<name>` breaks at a ROM label, and `ROM:<name>` also works in breakpoint
  conditions (#1448, #1460, #1466).
- **Editing ROM annotations:** a ROM's labels, comments and regions are edited in a working copy
  that replaces the shipped annotations for that ROM: in Klive's home folder (`RomAnnotations/`) for
  a ROM Klive ships, where it survives updates, or beside your own ROM file as `<file>.dis`. Make
  one with `rom-ann-new` or **Start Editing ROM Annotations...** on a ROM row's context menu, and
  open it with **Open ROM Annotations**, `rom-ann-open` or by opening the `.rom.dis` file: the ROM
  annotation editor finds the ROM by its bytes and opens its pages with the same annotation menu and
  shortcuts as a NEX bank, with no machine running. Once a working copy exists, ROM rows in the live
  Disassembly view can be edited too. A **Ready** chip (or `rom-ann-check`) says whether the file
  passes the checks of a shipped annotation file, **Next unlabelled** steps through the calls and
  jumps that still have no label, and `rom-ann-provenance` marks an entry as `observed` or `manual`
  (#1460).
- **Code and data detection:** after a run with code coverage on, **Debug › Detect Code and
  Data...** (also `ann-detect` or the Disassembly view's tools button) proposes annotation regions
  from what the program actually did: code, and `.defb`, `.defw` or `.defm` data, bank by bank. It
  warns about self-modifying code, overlapping instructions and code bytes that are also read, and
  its changes can be undone (#1448).
- **Graphics finder:** the `gfx` command, the Memory view's **Show as graphics** button, a
  Disassembly row's **Show as Graphics** or the **Graphics** mode of any memory dump draws memory as
  bitmaps. Change the width with the arrow keys until a sprite or a font snaps into focus; frames
  can be read in four byte orders, with masks, and graphics can be named and saved as PNG.
  `show-memory <address>` moves the Memory view to an address (#1448).
- **SkoolKit import and export:** `skool-import` and `skool-export`, or the Disassembly view's tools
  button, exchange annotations with SkoolKit skool and control (`.ctl`) files. Klive checks each
  imported instruction against the bytes already in the machine and lists the entries that do not
  match. SkoolKit itself is not needed (#1448).
- **Export as source:** **Export as Source...** on the Disassembly view's or a bank document's tools
  button, or `export-asm`, writes an annotated range or a whole bank as Klive Z80 assembly, then
  reassembles the file and reports whether the result is byte-identical. Encodings that would not
  assemble back to the same bytes are written so that they do (#1448).
- **Go to References in the Disassembly view:** a row's menu has one entry for each label the row
  offers, its own and its operands', and Shift+F12 opens the first. The list shows the rows of that
  bank or ROM page that name the label, with the routine each one is in, and **Go To** scrolls
  there. This works in the live Disassembly view and in the bank and ROM annotation editor, and the
  **Refs** column of the Labels list counts the same rows (#1466).
- **Label names in `.defw` rows:** a `.defw` word that is a labelled address shows the label in the
  operand colour, so jump tables and word tables read by name, and Go to Definition works on it.
  `.defb` rows inside code (after `RST $08` and `RST $28`) take the data colour (#1466).
- **Boriel BASIC 2 comes with Klive:** Klive includes Boriel's `zxbc` 2.0.0-beta25 and offers to
  install it the first time it starts (in `~/zxbasic2` by default); skip it and install it later
  from **Settings › Integrations › Boriel BASIC**, which also accepts, repairs or updates an
  existing installation. Klive BASIC stays the default. To switch, choose **Boriel BASIC** in
  **Settings › Integrations › Compiler for BASIC programs**, tick **Use Boriel BASIC to build BASIC
  programs** in the Boriel BASIC dialog, or type `set zxbasic.compiler boriel`. The status bar names
  the compiler of the focused BASIC file, and a click opens the dialog. The build options in the
  source header become `zxbc` options, and the few that only Klive BASIC knows give a warning.
  Boriel BASIC builds for the 48K, 128K, +3, Timex, Scorpion and Next; the result can be run,
  injected and exported, and `zxbc`'s errors keep their codes (#1463).
- **Source-level debugging of Boriel BASIC programs:** programs built with Boriel BASIC 2 get the
  same debugger as Klive BASIC programs, on the ZX Spectrum and on the Next: source breakpoints, the
  execution point, Step Into/Over/Out, the Call Stack (`FASTCALL` routines included), the Variables
  panel, watches and runtime-error stops. The Next's NEX export writes its debug file, so
  `nex-run -d` debugs it (#1463).
- **Boriel BASIC modules and banked programs:** a program can `USE` modules from its own folder or
  the `include-path` option, and on the 128K and the Next the `'@split-modules` header option puts
  each module in a RAM bank of its own. Klive runs and debugs such a program at source level, with
  the call stack and stepping working across bank switches, and a banked 128K program exports as
  `zxbc`'s own tape. A Boriel BASIC build that fails on `CODEBANK`, which is Klive BASIC syntax,
  says so at that line (#1463).
- **Display languages:** Klive's menus, dialogs, panels, command messages and compiler messages
  (assembler, Klive BASIC and KSX) are now available in Spanish, Portuguese (Brazil), Portuguese
  (Portugal), German and Hungarian, besides English. Pick one in **Settings › Language › Display
  language**, or open the page with `settings language`; **System default** follows the operating
  system and falls back to English, and a change applies at once in both windows. Machine, register
  and hardware names, Z80 instructions, BASIC keywords, command names and options, and message codes
  stay in English. The translations were made by AI and have not yet been reviewed by native
  speakers; the Language page shows how much of the current language is translated, and its **Help
  translate** button opens the contributor guide (#1464, #1465).
- **A reorganised menu bar:** the menus now hold commands, and preferences have moved to the new
  Settings dialog. **File › Open File...** opens snapshots, `.kls` states, `.rzx` recordings and
  tapes, as dropping the file on the Emulator window does, and replaces the separate load items of
  the File and Machine menus. **Quick Save State** and **Quick Restore State** moved to **File**. A
  new **Debug** menu holds Start with Debugging, the stepping commands, Step Copper and Sync Source
  with Breakpoint. The **Machine** menu has one submenu for each device the machine has (Tape,
  Program, Disks, Cartridge, SD Card, Input), a submenu named after the machine for its hardware
  actions, and Speed, Sound and Record. **View › Machine Views** opens the Memory, Disassembly,
  BASIC Listing and Next inspector views. The IDE menu is gone, and every keyboard shortcut still
  works (#1443).
- **Settings dialog:** **Klive › Settings...** (Cmd+,) on macOS, **File › Settings...** on Windows
  and Linux, the gear at the foot of the activity bar, or the `settings` command. Its nine pages
  (General, Appearance, Editor, Emulator, Debugging, Machine, Input, Recording and Integrations)
  hold what used to be menu check items and scattered options: the ROM files, the Z88's keyboard
  layout and LCD resolution, key mapping, recording formats, editor and panel options, the theme and
  the layout. Changes apply at once, the search box looks through every page, and **Reset Page to
  Defaults** restores the current page. Settings returns to the page you last used in the session,
  and **Machine › Input › Input Settings...**, **Machine › Record › Recording Settings...** and
  **Debug › Debugger Settings...** open it on their page (#1443, #1460).
- **Controls in the Emulator window:** the emulator toolbar's sound and recording buttons are split
  buttons with their options a click away. In the emulator status bar, the machine name opens
  **Select machine...** and the MHz label the list of speeds; right-clicking the status bar toggles
  the performance info, the media information and the Layers strip, and right-clicking the activity
  bar controls the sidebar (#1443, #1460).
- **New activity bar and toolbar icons:** the activity bar and the toolbar use new line-style icons,
  and the buttons are about 20% smaller, so more of them fit (#1460).
- **New Project dialog: machine type and model:** the long machine list is replaced by a **Machine
  type** drop-down, grouped by family, and a **Model** drop-down. The dialog opens on the running
  machine, and machine types that have no project templates are not offered (#1461).
- **A new documentation website** at kliveide.net, with a new landing page and four areas: Get
  Started, Guides, Reference and Under the Hood. Get Started is a ten-page tutorial from installing
  Klive to exporting a program, with tested example programs and annotated screenshots, and it and
  the landing page are available in all six display languages. New pages include a Klive BASIC
  language reference, project templates, the display language, the `klive` command line, articles on
  emulator internals (the ZX81 display and tape), and a What's new page generated from this
  changelog. Code blocks have a copy button and BASIC syntax highlighting, and old page addresses
  redirect to the new ones (#1465, #1467).

### Fixes

- Cambridge Z88: on the 640x256, 640x320 and 640x480 LCDs, a small Screen Base File (such as OZ
  V5.0B's 2K one) painted unrelated memory as noise below its last row. The Screen Base File now
  runs from its page offset to the end of its bank, as in OZvm, the rows below it stay unlit, and
  the Blink panel's tooltip sizes it the same way (#1433).
- Assembler: `DEFB` rejected string arguments unless the flexible-pragmas option was on, so
  `defb 22,9,5,"TEXT"` failed with Z0601. A string argument now emits one byte per character, with
  the same escapes as `DEFM` (#1437).
- ZX Spectrum Next: Layer 2 resolution `%11` in NextReg `$70` did not render as 640x256, and the
  Next Memory Mapping panel showed port `$123B` as 0 instead of its real value (#1436).
- ULA & I/O panel: the RAS and POS values were wrong on every machine other than the ZX Spectrum
  Next (#1442).
- Opening a project whose machine failed to start left an empty Explorer and a blank document area
  with no explanation. The folder still opens, and the error is now shown in a dialog (#1442).
- Breakpoints: stepping counted a single visit to a hit-count breakpoint twice, once when the step
  arrived at it and again when the next step left it. Each visit now counts once, in Reverse
  Continue as well (#1445).
- ZX Spectrum Next: while DivMMC or Multiface memory was paged in, Klive named the ROM underneath
  it, so source lines, bank breakpoints and `page()` in conditions pointed at the wrong memory. They
  now follow the memory the CPU actually reads (#1445).
- ZX Spectrum 128K, Pentagon, Scorpion and +2A/+3/+3E: after a project with `.bank` segments was
  started, the Memory, Disassembly, Watch and System Variables views showed the old bytes of a
  paged-in bank until the next paging change or reset. The program itself ran correctly (#1446).
- Annotations: changes another program made to an open annotation file (a text editor or a script)
  did not show until Klive restarted, and the next edit in the IDE overwrote them. The IDE now
  reloads the file when it changes on disk (#1460).
- ZX80/ZX81: the emulator window drew a white surround around the picture, which has its own border
  (#1460).
- ZX81: the description of the `FRAMES` system variable had bit 15 backwards; it is set in normal
  running and clear while `PAUSE` counts (#1460).
- ZX80 with the 8K ROM: *Load and Run* of a tape did not work reliably. Klive now waits until the
  editor is ready before it types (#1461).
- ZX80: *Load and Run* of a program file, and running code from the IDE, often stopped at the K
  cursor, because the 4K ROM ignored a key that came too soon after the reset. Klive now waits
  before it types `LOAD` or `RUN` (#1462).
- Settings: a nested setting in the project's settings hid the user's settings of the same group (a
  project's `zxbasic.compiler` hid the user's `zxbasic.root`, for example). Project settings now
  override user settings one key at a time (#1463).
- Settings: after a nested setting (such as `zxbasic.compiler`) changed, the IDE kept showing the
  old value until something else redrew it (#1463).
- Debugger: a debug run of a build without source-level debug information crashed (#1463).
- UI text: the ZX Spectrum Next's SD card picker was titled "Select Tape File", two browse tooltips
  named the wrong folder, the default dialog button read "Ok", and several plurals and wordings were
  wrong, including the Z88 RAM warning. Assembler error Z0322 now reports the file name and the
  error (#1464).
- Settings: a save during start-up (a window-state save, or the emulator window fitting itself to
  the machine) could erase every global setting. Klive no longer saves the settings before it has
  loaded them (#1465).
- Assembler: a bare `.dma wr3` followed by another line failed with "An expression expected".
- ZX Spectrum Next: running or debugging a program without `.savenex file` copied it to the SD card
  as
  `_klive/undefined`. The NEX is now named after the project folder (`NextSprites/` gives
  `NextSprites.nex`), and an exported NEX keeps the name it was exported under.

### Known issues

- Boriel BASIC programs have less debug information than Klive BASIC programs: stepping through
  loops and conditions stops wherever `zxbc` put a statement boundary; constants, `FASTCALL`
  parameters and the elements of dynamic arrays are not shown in the Variables panel; and inline
  `ASM` blocks are stepped in the disassembly only (#1463).

## 0.63.0

### Highlights

- **New machines: the Sinclair ZX81 and ZX80**, on a cycle-accurate WebAssembly core, with `.p`/`.o`
  program loading, a virtual keyboard and the full debugger.
- **Klive BASIC: a built-in ZX BASIC compiler** with source-level debugging &mdash; compatible with
  Boriel ZX BASIC 1.19, needing no installation, and now the default (#1400).
- **BASIC editor intelligence:** hover, Go to Definition, references, completion, signature help,
  rename, outline and folding, across included files (#1415).
- **More powerful breakpoints:** conditions and hit counts, logpoints, one-shot breakpoints, memory
  range watchpoints, and DeZog `LOGPOINT` / `ASSERTION` / `WPMEM` comments (#1413, #1414).
- **Snapshots and machine states:** open, view, run, debug and save ZX Spectrum `.sna`, `.z80` and
  `.szx` snapshots; save and load `.kls` machine state files on every machine, with a quick
  save/restore slot; open and debug Cambridge Z88 `.z88` snapshots (#1409, #1418).
- **A new tape viewer** for `.tap`/`.tzx` files, and loading tapes straight from the IDE (#1410).
- **IDE + Emulator screen recording** of both windows into one video (#1409).
- **Cambridge Z88 brought closer to OZvm:** no more screen noise on the larger LCDs under OZ 5, card
  contents that survive card changes and resets, and SBF / 24-bit screen pointers in the Blink panel
  (#1417).
- **A no-installer Windows build** (#1382), and a searchable **Select machine…** dialog with
  favourites (#1418).

### Key fixes

- Cambridge Z88: the screen showed garbage below row 8 on the 640x256/320/480 LCDs under OZ 5, and
  inserting or removing a card (or a hard reset) erased what OZ had written to flash and EPROM cards.
- Tape files: several TZX block types, header names and turbo-block playback are fixed.
- `run-to` no longer deletes a user breakpoint at the same address.
- Clicking a toolbar button no longer takes keyboard focus away from the emulator.
- No more "Machine controller not available" errors while a machine is being rebuilt.

### Features

- **New machines: the Sinclair ZX81 and ZX80.** One WebAssembly core runs both: the ZX81 with 1K, 16K
  or 64K, in PAL or NTSC (Timex Sinclair 1000), and the ZX80 with 1K or 16K, or with the 8K ROM
  upgrade. The ULA is emulated cycle by cycle: SLOW and FAST modes, a jitter-free picture, and the
  hi-res (WRX) graphics programs build on it. Open a `.p`/`.81` (ZX81) or `.o`/`.80` (ZX80) program
  from *Machine → Select Program File...* or the Explorer, and *Load and Run* types `LOAD ""`, loads
  it (instantly with fast load, or in real time from its tape signal) and types `RUN`. The ZX81 has a
  virtual keyboard that follows the original's layout. The debugger works as on the other machines,
  and the disassembler decodes the ZX81 ROM's error codes and calculator literals. The ZX80 and ZX81
  ROMs ship with Klive; they are free for non-commercial use (see `zx8081-roms-readme.txt`).

- **Klive BASIC, a built-in ZX BASIC compiler** (#1400). It needs no installation and is now the
  default compiler. It is compatible with Boriel ZX BASIC 1.19: the same options and `#pragma`s, the
  standard libraries, the `zxbasm` inline-assembly dialect, and NextBuild's `CODEBANK` for the Next.
  Build options go in `'@name value` header lines. `.zxbas` files are recognised, and a new
  **zx-basic** project template is available for the 48K, 128K and Next. `set zxbasic.compiler zxbc`
  switches back to Boriel's `zxbc`.

- **Source-level BASIC debugging** (#1400). Step Into (with a **Step Into Target** drop-down), Step
  Over, Step Out and Step Over Line step BASIC statements, and a **Source / Z80** toolbar toggle
  switches the stepping mode. Breakpoints can be set on individual statements of a line. The Call
  Stack panel shows SUB/FUNCTION/GOSUB frames, with **Run to this frame**, and the Variables panel
  shows parameters, locals, globals and BASIC watch expressions. A run stops on a BASIC error. New
  commands: `em-src`, `em-err` and `em-jmc` (Just My Code). A NEX export writes
  `<name>.nex.kbasic-debug.json`, so `nex-run -d` debugs it at source level.

- **New assembler features** (#1400): `#LINE` remaps reported source locations, and the
  `.page <page>[, addr[, count]]` pragma places code in an 8K Next page.

- **BASIC editor intelligence** (#1415). Background checking drives hover (types, scope, signatures,
  keyword help), Go to Definition (F12, which also opens `#include` files), Find All References
  (Shift+F12), context-aware completion (choosing a library routine adds its `#include`), signature
  help, Rename (F2), the Outline (Cmd/Ctrl+Shift+O), folding and block highlights &mdash; all across
  included files. With `zxbc` selected, only the keyword-level features work.

- **Conditional breakpoints and hit counts** (#1413), on every breakpoint kind.
  `bp-set ... -hit <spec>` takes `10`, `>10`, `>=10`, `<10`, `<=10` or `*10`; `-if <condition>` (it
  must come last) takes an expression over registers, flags, `VAL`/`ADDR`, memory reads (`w[HL]`,
  `b[05:$C010]`), `page()`, `nr()` and build labels. The new `bp-reset-hits` command resets the
  counts, and `bp-list` prints lines you can paste back into `bp-set`. Conditions can also be edited
  in the breakpoint dialog and the editor margin's menu.

- **Logpoints** (#1414). `bp-set ... -log "x={A} at {PC:hex16}"` writes to a new **Log** output pane
  and keeps running; formats include `hex8`, `hex16`, `int8`, `uint16`, `bits` and `string`. A
  `[GROUP]` prefix puts a logpoint into a group; switch groups with `lp-en` and list them with
  `lp-groups`. The breakpoint dialog has an **Action** row, the margin menu has **Add Logpoint…**,
  and logpoints are drawn as diamonds. DeZog `; LOGPOINT` comments are read from the Klive assembler
  and from sjasmplus (which needs `SLDOPT COMMENT WPMEM, LOGPOINT, ASSERTION`).

- **DeZog `ASSERTION` and `WPMEM` comments** (#1414). A failing assertion stops the machine and
  reports the values it read; `WPMEM` becomes a memory watchpoint over a range. Both are on by
  default; switch them off per project with `as-en -d` and `wp-en -d`.

- **One-shot breakpoints** (#1414): Shift+click the margin or the disassembly gutter, choose **Stop
  Here Once**, or use `bp-set -once`. They are never saved with the project.

- **Memory range breakpoints and watchpoints** (#1414). `bp-set <addr> -r|-w -len <bytes>` watches a
  range. Watch view rows gain **Break on write/read/access**, which follows the symbol across
  rebuilds (shown as `WS:<symbol>`). `show-disass <address>` moves the Disassembly view to an address.

- **ZX Spectrum snapshots** (#1418). A new viewer for `.sna`, `.z80` (v1–3) and `.szx` files shows the
  screen, registers, ULA, paging, AY and RAM banks, and banks can be popped out. Run or debug a
  snapshot from its tab, the Explorer, **File → Load ZX Spectrum Snapshot...**, by dropping it on the
  Emulator window, or with `zx-snapshot <file> [-r|-d]`. Klive switches to the 48K, 128K or +2E/+3E
  the snapshot needs, and inserts the disks and tapes an `.szx` file links.

- **Saving ZX Spectrum snapshots** (#1418): **File → Save ZX Spectrum Snapshot...**, the Emulator's
  **Machine → Save Snapshot...**, or `zx-snapshot-save <file> [-f]`. The extension picks the format.
  Klive reports what `.z80`/`.sna` cannot store, and refuses a state those formats would load back
  differently.

- **Machine state files** (#1418). `.kls` files capture the whole machine on every machine &mdash; 48K,
  128K, +2E/+3E, Next, Z88, ZX80 and ZX81. Use **File → Save/Load Machine State...**, `state-save`, or
  `state-load [-r|-d] [-y]`; **Quick Save/Restore State** is Ctrl/Cmd+Alt+S and Ctrl/Cmd+Alt+L.
  `.kls` files have a viewer and can be dropped on the Emulator window. A ZX Spectrum state saved by
  another Klive version falls back to the `.szx` it embeds.

- **Select machine…** (Cmd/Ctrl+Shift+M, #1418): a searchable list of every model with its hardware
  details. A star marks a favourite, and favourites can be reordered.

- **Cambridge Z88 snapshots** (#1397, #1409). The `.z88` viewer shows the registers, the Blink, the
  address space at PC, and a **Slots** browser that pops banks out as Z88 disassembly. Run or debug a
  snapshot with `z88-snapshot <file> [-r|-d|-a]`, from the Explorer, or with the Emulator's **Open Z88
  Snapshot...** (which follows the file's Autorun flag). The machine is rebuilt to match the
  snapshot's RAM and LCD size, and the real-time clock catches up with the time the file spent on
  disk. Hybrid RAM+Flash cards are not supported.

- **IDE + Emulator recording** (#1409): **Machine → Recording → Start IDE + Emulator recording**, or
  Ctrl+Shift+F7 (`shortcuts.recordIdeEmu` changes it), records both windows into one video at 30 fps,
  also while the machine is paused. Options: the IDE's position (left, right, top or bottom), pointer
  and click rings, and HiDPI.

- **Tape viewer** (#1410). For `.tap`/`.tzx` files (any case of extension) it shows a summary, a
  timeline strip, and the blocks grouped by file, with filters. It explains header bytes and pops
  blocks out as memory, disassembly, a BASIC listing or a screen. `tape-load <file> [-r|-d]` and the
  matching tab and Explorer buttons insert a tape, or load and run or debug it on the 48K, 128K and
  +2/+3.

- **Cambridge Z88: the Blink panel and the snapshot viewer show the 24-bit address** each screen
  pointer register (SBF, PB0–PB3) points at, in OZvm's form &mdash; `$0127 (243800h)` &mdash; so a
  memory view can be opened right there (#1417).

- **Cambridge Z88: the serial port's output** (bytes written to TXD) appears in the Emulator output
  as `[Z88 serial]` lines, as OZvm shows them (#1417).

- **New Cambridge Z88 LCD resolution: 640x256** (#1385), as in OZvm. It matches the ZX Spectrum Next
  in tile mode. The Z88 now offers 640x64 (the default), 640x256, 640x320 and 640x480.

- **The Z88 disassembler knows the OZ v5.0 API**: the new FP\_, OS\_ and GN\_ calls of the
  September 2026 V5.0B ROM (#1386). The OZ 4.7 model is now named "Cambridge Z88 (OZ v4.7 Int.)"
  (#1399).

- **No-installer Windows build** (#1382). Each release now also ships
  `KliveIde-Portable-{version}-x64.zip`, which you unpack and run without setup or admin rights.
  It is fully portable: settings, the SD card image, default project and export folders and the
  browser cache all live in a `KliveData` folder beside `Klive IDE.exe`, never in
  `%USERPROFILE%\Klive` or `%APPDATA%\Klive IDE`. Unblock the zip (*Properties → Unblock*) before
  extracting it.

### Fixes

- **Cambridge Z88: no more screen noise on the larger LCDs under OZ 5** (#1417). The Blink now reads
  the Screen Base File and the fonts as a bank and an offset that wraps inside the bank, through the
  bank map, as OZvm does. OZ 5 places a large Screen Base File from the top of a bank downwards; Klive
  read on into the next bank and painted it from row 8 down. Until OZ has set the screen up, the LCD
  stays blank instead of showing whatever its registers pointed at.

- **Cambridge Z88: card contents survive card changes and hard resets** (#1417). Changing one slot,
  or a hard reset, re-inserted every card, which erased what OZ had programmed into flash and EPROM
  cards. A new card no longer shows the bytes of the card that was in the slot before.

- **Cambridge Z88 parity fixes** (#1417): COM.RESTIM keeps the latched TSTA events; releasing a key
  while another is held raises no key interrupt; battery low wakes a snoozing CPU; a flash sector
  erase and the Intel chip-ID read work through a mirrored bank; a blank ROM card reads $FF; looking
  at memory in the IDE no longer changes what the CPU reads next.

- **Cambridge Z88 disassembly** (#1409): pausing the Z88 no longer shows an empty Disassembly view,
  and code in mirrored card banks no longer shows as NOPs.

- **Custom disassembler items** (OZ calls, Spectrum RST data) honour the listing's address offset and
  no longer add their bytes to the previous instruction (#1409).

- **Tape fixes** (#1410): TZX $19 blocks open, and $13/$18 block lengths are read correctly; header
  names are no longer read one byte off; turbo ($11) block playback works; BASIC `TAB` listings are
  right; SCR images keep bright ink.

- **The first visible row's left border is drawn on every ZX Spectrum** (#1410); a grey segment
  showed at the top left on the +2A/+3.

- **`run-to` no longer deletes a user breakpoint at the same address** (#1414).

- **Explorer** (#1409): double-clicking a file no longer fails with "Duplicated document", and
  context menus close after a file-type action.

- **Clicking a toolbar button no longer takes keyboard focus**, so Space and Enter keep reaching the
  emulator &mdash; for example after starting a recording (#1383, #1384).

- **No more "Machine controller not available" errors** while a machine is being rebuilt (a machine
  or model change, or a Z88 LCD size, RAM size or keyboard layout change).

- **The Z80's R register counts both opcode fetches of a prefixed instruction** (`CB`, `ED`, `DD`,
  `FD`), as the real CPU does: `LD A,R` after such an instruction reads one more than before. This
  affects every machine. Timing is unchanged.

- Dependency updates, including Electron 44.4.5.

### Breaking changes

- **ZX BASIC builds use Klive BASIC by default** (#1400). Use `set zxbasic.compiler zxbc` to keep
  Boriel's `zxbc`. The generated code's addresses and sizes differ from `zxbc`'s.

- **The Machine → Machine type menu lists only favourite models** (#1418). Every model is in **Select
  machine…**; the default favourites are the 48K, 128K, +3E, Next, Z88 (OZ 5.0) and ZX81 16K.

- **Cambridge Z88: the reset button resets only the CPU** (#1417). The Blink &mdash; COM, the segment
  registers, the interrupt registers, the clock and the screen pointers &mdash; keeps its state, as in
  OZvm, so OZ's time of day survives a soft reset. Only a hard reset (power-on) resets the Blink, and
  it now clears RAM cards too, while ROM, EPROM and flash cards keep their contents.

- **Cambridge Z88: a 512K slot-0 ROM image is an AMD 29F040B flash chip**, as OZvm loads it, so OZ can
  update it; a slot-0 image larger than 512K is refused (#1417).

- **Cambridge Z88: the SCW register reads 80 on the 640x256, 640x320 and 640x480 LCDs** (640x64 still
  reads $FF), as OZvm reports it (#1417).

- **Cambridge Z88: the Blink register `SBR` is now `SBF`** (Screen Base File) in the Blink panel and
  the snapshot viewer (#1417). `.z88` snapshot files still store it under `SBR`, as OZvm writes it.

- **The 800x320 and 800x480 Cambridge Z88 LCD sizes are gone** (#1385). The OZ screen driver is
  designed for 640-pixel-wide screens, so an LCD driver for them is not practical. A project that
  still names one of them opens with the default 640x64 LCD.

- **Documentation site:** "/" is now a landing page, and the Introduction moved to `/introduction`
  (#1411). Every other address is unchanged.

### Known issues

- **Cambridge Z88:** the bundled OZ V5.0B ROM keeps a 2K Screen Base File on every LCD size, so on
  640x256, 640x320 and 640x480 it uses only the top 8 text rows, and the rest of the screen shows
  unrelated memory (OZvm shows the same). A newer OZ 5 build that allocates a larger Screen Base File
  uses the whole screen.

## 0.61.0

### Highlights

- **All emulated machines run on a WebAssembly core** &mdash; the ZX Spectrum 48K, 128K, +2/+3, the
  ZX Spectrum Next and the Cambridge Z88. The older TypeScript emulators are gone; projects saved with
  the "ZX Spectrum Next Compatibility" or "Cambridge Z88 (TypeScript)" models open on the matching
  standard model (see *Breaking changes*).
- **A modernized IDE.** A new look and fonts; restyled context menus, dialogs and sidebar panels; a
  reworked sprite and palette editor; and clearer memory, disassembly and register panels. Documents
  can be split into multiple hubs through *Split Right* / *Split Down* on a document tab.
- **Debug `.nex` files directly.** Run or debug any NEX file without a project, break at its entry
  point, and pop out banks with their own breakpoint gutter and live, PC-aligned disassembly. Also
  new: bank-relative breakpoints and watchpoints (`05:+$0100`), `nex-label` for naming code while
  debugging, NEX labels in the live disassembly, *Go to Definition*, a sprite view, and header checks
  before a file runs.
- **More debugging tools:** *Run to a line* (`run-to`, or Ctrl/Cmd-click the margin), Next register
  write breakpoints, conditional branch prediction in the disassembly, and *Go Back* / *Go Forward*
  navigation history across editors, views and breakpoints.
- **ZX Spectrum Next:** initial mouse and joystick emulation, and many hardware accuracy fixes
  checked against the FPGA source (DMA, CTC, DivMMC, sprites, tilemap, scroll register), backed by a
  new hardware test harness.
- **Cambridge Z88:** a new OZ v5.0 beta ROM, working cursor keys, smooth sound, a reliable keyboard
  under OZ 4.7, a working auto power-off, and corrected Help menu links.
- **Better sound:** improved beeper and PSG (AY) generation, no audio echo or silence while debugging
  the Next, and no lost audio in half-fps recordings.
- **Emulator window:** a finer zoom menu, *Fit Window to Screen* commands, a window size remembered
  per machine, and an option to hide the performance info in the status bar.
- **SjasmPlus integration dialog**, and an updated +2/+3 SjasmPlus project template.
- **Editor:** pasting a large source file is now instant (one edit instead of one per character), and
  Monaco refactoring is improved.

### Key fixes

- Long-running sessions no longer freeze: the ZX Spectrum froze after about 20 minutes, and queued
  keys could stick after about 10 minutes.
- Breakpoints are reliable again: no more breakpoints firing in the wrong bank, phantom breakpoints
  after a rebuild, breakpoints on the same address disarming each other, or *Step Out* running away
  after tail calls.
- Screen recording produces a file in the installed app.
- Reopening a project restores every document, not just source files.
- Stability fixes on Windows.

### Changes

- **New Cambridge Z88 OZ v5.0 beta ROM** (#1376). The `OZ50` model now runs the V5.0B international
  ROM built in September 2026, replacing the 2023 build, and the Machine menu lists it as
  "Cambridge Z88 (OZ v5.0B Int.)". Existing projects that use this model load the new ROM.

### Changes

- **New Cambridge Z88 OZ v5.0 beta ROM** (#1376). The `OZ50` model now runs the V5.0B international
  ROM built in September 2026, replacing the 2023 build, and the Machine menu lists it as
  "Cambridge Z88 (OZ v5.0B Int.)". Existing projects that use this model load the new ROM.

### Fixes

- **Host cursor keys did nothing on the Cambridge Z88** (#1374). The joystick key bindings took the
  arrow keys, right Shift, right Ctrl, `\` and NumpadEnter on every machine, not just the ZX Spectrum
  Next. They now belong to the emulated keyboard on any machine without joystick connectors, which
  also restores the ZX Spectrum's arrow keys and the Z88's two-Shift sleep/wake from the keyboard.
- **Choppy Cambridge Z88 sound** (#1374). The Z88 delivers its sound in 40 ms bursts of eight short
  frames, and the audio buffer, sized for a single frame, dropped over half of every burst. The
  beeper and the 3200 Hz tone now play smoothly again. The Z88 also no longer goes silent after
  about 22 minutes of running.
- **Queued keys could stick after about 10 minutes of running** (#1374), on the Cambridge Z88, the
  ZX Spectrum 48/128/+3E and the ZX Spectrum Next. These are the keys the on-screen keyboard and
  code injection type. A key queued as the machine's cycle counter passed 2^31 stayed pressed for
  good, or never started and blocked every key after it. That point comes after about 10 minutes
  at 3.5 MHz (11 on the Z88), and after 80 seconds on a Next running at 28 MHz.
- **The ZX Spectrum 48, 128 and +3E froze after about 20 minutes of running** (#1374). When the
  machine's 32-bit cycle counter wrapped, the frame loop stopped running instructions and the
  machine hung for good. The cores now keep their internal counter well away from the wrap, and
  the counter the IDE shows carries on as before.
- **The Cambridge Z88 keyboard could go dead under OZ 4.7** (#1374). With Keyclick on, a key press in
  the Index moved the highlight once, then no key worked while the machine kept running. The
  emulated Z80 had an NMOS chip quirk the Z88's CMOS Z80 does not have, and OZ 4.7 read it as
  "interrupts off". The Z88 now emulates the CMOS behaviour; the ZX Spectrum machines are unchanged.
- **The Cambridge Z88 screen lost its corner pixels** to the emulator display's rounded corners
  (#1374). The LCD now sits in a narrow surround in its own colour: unlit green, or grey while the
  LCD is off. The display's 1px frame also no longer hides one pixel on each edge of every machine's
  picture. Z88 screen recordings carry the same surround (4 pixels), so a player that rounds its
  window's corners no longer clips the LCD either.
- **The Cambridge Z88 never switched itself off** after the Panel's idle timeout (#1374). Two faults
  in the emulated real-time clock hid the passing minutes from OZ 4.7 and OZ 5.0. Both now go into
  coma on time, as OZ 4.0 already did.
- **Screen recording never produced a file in the installed app** (#1374), on any machine. The app
  looked for its bundled FFmpeg inside the app archive, where it cannot run, and only an empty
  `KliveExports/video` folder was left. A recording that fails now says why, instead of ending as
  if it had worked.
- **Cambridge Z88 recordings had the wrong sound** (#1374): a beep recorded as a dull thump. The
  recorder took each frame's sound only after the next frames had already overwritten it, so
  every 40 ms of recorded audio repeated the same 5 ms slice. Recordings now carry exactly what
  the speaker plays.
- **Half-fps recordings lost half their sound**, on every machine. The audio of each skipped video
  frame was thrown away, so 2 seconds of video carried about 1 second of squeezed-together audio.
  All of the audio is now kept.
- **ZX Spectrum Next panels showed stale data.** On the standard (WASM) Next the Palettes panel and
  the sprite editor's palette showed power-on colours whatever a program had written, the ULA & I/O
  panel read values the emulator never updated, and the Memory Mapping panel showed logical instead of
  physical page offsets and zero for the paging and DivMMC ports. (On the now-removed Next
  Compatibility model the ULA & I/O panel failed outright, and the memory editor treated the ROM
  pages as RAM.)
- **No sound while debugging the ZX Spectrum Next.** With the debugger attached, the standard model
  played nothing after its first frame; it now sounds as it does without the debugger.
- The ZX Spectrum Next's **F2 (scandoubler), F3 (50/60 Hz) and F7 (scanline weight)** menu items had no
  effect on the standard model.
- On the standard ZX Next the status bar always showed 3.5 MHz, however fast the CPU ran, and a memory
  or I/O breakpoint hit was reported against address `$0000` in the Breakpoints panel.
- ZX Spectrum Next: a mid-line write to NextReg `$68` bit 2 (half-pixel ULA scroll) now takes effect at
  the next 8-pixel cell, as on the hardware; and the frame interrupt is raised in the first frame after
  a reset.
- **ZX Spectrum Next sprites could vanish.** On the standard model, sprites numbered above the one a
  program made visible last were not drawn at all. Both models also forgot a sprite's fifth attribute
  byte after a four-byte write, instead of keeping it for when the sprite becomes five-byte again.
- ZX Spectrum Next hardware fixes found by the new cross-checks (each against the FPGA source): CTC and
  UART interrupts, and an NMI with NextReg `$CC` bit 7, now break into a DMA transfer; a CTC control word
  that counts the channel down to zero raises its zero count; a Layer 2 read mapping (any segment)
  disables the DivMMC's ROM 3 entry points; a RETN at `$0066` is recognised from the code the DivMMC
  pages in; a tilemap in bank 7 wraps at 8K; and a soft reset now resets the sprite upload positions and
  keeps NextReg `$02` bit 7.
- **A popped-out NEX bank could be open twice.** Opening a bank from the NEX viewer and then
  stopping in it while debugging (or following a label into it) gave two documents for the one
  bank, and the debugger scrolled the one you were not looking at. The two also carried different
  tab titles.
- *Go to Definition* landed at the start of the line instead of on the symbol.
- Opening a file whose viewer is not a code editor through the `nav` command (the NEX viewer, for
  example) took about five seconds.
- In a disassembly listing, a label on the target of a `jr` or `djnz` appeared in the label column but
  never in the jump itself, which kept the generated `L…` name.
- **Only source files came back when you reopened a project.** Every other document backed by a
  project file &mdash; the NEX, DSK and Z80 viewers, plain text files &mdash; was saved into the
  workspace correctly and then discarded while restoring it, because restoring matched on the code
  editor alone. Losing such a document also lost the selected tab, since the active one fell back to
  the first document that happened to survive.
- A breakpoint in partition 0 (bank `B0` on the 128K, bank `00` on the ZX Next) could never fire.
- **A source-code breakpoint fired in the wrong memory bank.** For a line inside a `.bank` section,
  the breakpoint was placed by address alone &mdash; and `.bank` sections share addresses, so it also
  stopped the machine in every *other* bank's code at the same address. It now carries the bank its
  line was assembled into.
- **A rebuild left phantom breakpoints behind.** When recompiling moved a line's code, the machine
  kept stopping at the address the line used to be at, as well as at its new one, with nothing in the
  Breakpoints panel to explain it.
- Several breakpoints could disturb each other when they landed on the same address &mdash; and a
  bank-relative breakpoint occupies eight addresses, so this was easier to hit than it sounds. Adding
  or removing one breakpoint could silently disarm another, permanently; a disabled breakpoint could
  mask an enabled one.
- A breakpoint created *as* disabled was armed anyway, if it was scoped to a partition or a bank.
- Replacing a set of breakpoints (opening a project, saving one, refreshing after a build) did not
  remove the ones it was replacing &mdash; it added to them. Invisible in the Breakpoints panel,
  because the replacements took the same names, but the old ones stayed armed where they were.
- The breakpoint dialog never showed a breakpoint's hit count: the emulator was not reporting it.
- **Step Out could run away instead of stopping**, on every Z80 machine. The debugger's shadow stack
  of return addresses was only ever pushed to, never popped, so once a routine had returned its entry
  stayed on top &mdash; and Step Out aimed at an address the program would not reach again, running on
  to the next breakpoint instead. It went wrong whenever the routine you were in did not own the
  newest entry: after a tail call (`jp SomeRoutine`, which pushes nothing, so the routine returns past
  its caller), and after stepping into and back out of a nested call before stepping out of the
  routine containing it. The stack is now balanced on every RET actually taken, so a conditional RET
  that falls through still costs nothing.
- A `.nex.dis` file whose only debug state was a label-anchored breakpoint lost it on the next save.
- The buttons a document adds to the tab bar (Run, Debug, and the script and NEX actions) sat hard
  against the right-hand end of the header, with no space after the last one.
- The NEX viewer's **Header attributes** rows were taller than they needed to be, spreading the
  header over more vertical space than its content asks for.
- Opening a project no longer discards breakpoints the project does not own.
- Removing a partition-scoped breakpoint through the editor gutter silently did nothing.
- The Disassembly view's breakpoint gutter no longer shows a breakpoint from one bank while you are
  looking at another.
- The Memory Mapping panel's **All RAM** row always read `Off`. Two separate causes: the field was
  read under a different name than it was written, and the ZX Spectrum Next reported nothing for it
  at all.
- The Memory Mapping panel's page rows showed the same number twice on the ZX Spectrum Next, one of
  them labelled "16K bank" in the tooltip. It now shows the real 16K bank beside the 8K one.
- A memory-read, memory-write or I/O breakpoint shown in the disassembly margin could not be removed
  or disabled by clicking it. The margin did not know the breakpoint's type, so it asked to remove an
  *execution* breakpoint at that address &mdash; which is a different breakpoint, and matched
  nothing. On the ZX Spectrum Next a bank watchpoint failed a second way: the address it named
  carried a type suffix the commands do not accept as part of an address.
- A disassembly line carrying more than one breakpoint showed whichever the emulator happened to
  list last, which also decided what right-clicking it would remove. It now shows the execution
  breakpoint, preferring an enabled one.

### Breaking changes

- **The "ZX Spectrum Next Compatibility" machine model is gone.** It ran a second, TypeScript
  implementation of the Next, which existed to check the current emulator against while that one was
  being written. The two now agree everywhere they were measured &mdash; the whole hardware test
  suite, every pixel test, and a 1500-frame instruction-by-instruction comparison of the NextZXOS
  boot &mdash; so the old one has been removed, and with it the last places where the Next quietly
  ran two emulators at once. A project or a session saved with the Compatibility model opens on
  **ZX Spectrum Next**; nothing else about it changes.

- **The "Cambridge Z88 (TypeScript)" machine models are gone.** The Cambridge Z88 runs on its
  WebAssembly emulator, and the older TypeScript one stayed in the Machine menu, in its own submenu,
  only to compare the two. They agreed on every OZ version booting and typing, every LCD size, the
  beeper, every card type being programmed, the IDE's panels and the debugger, so the TypeScript Z88
  has been removed and the submenu with it. A project or a session saved with one of those models
  (or with an earlier "WASM preview" model) opens on the same Z88 model in the main list.

- **On the ZX Spectrum Next, a positive memory partition index now means an 8K page rather than a
  16K bank.** Everything else already described these as 8K pages &mdash; the 224-entry partition
  list, the Memory view's bank chooser and the documentation &mdash; but the breakpoint and
  disassembly layer halved the number, so `bp-set 0A:$C000` and the Memory view's bank `0A` named
  different memory.

  Two visible consequences: the Disassembly view's bank column shows different numbers on the Next
  (an address in 16K bank 5's low half now reads `0A`, not `05`), and a partition in `bp-set`, in a
  saved script, or in an existing `.kliveproject` now names an 8K page. Saved Next partition
  breakpoints are **not** migrated &mdash; a stored index is genuinely ambiguous, since a user
  following the documented behaviour already meant the new reading. 16K bank *B* is the partition
  pair `2B`/`2B+1`.

### Features

- Multiple document hubs are available through the *Split Right* and *Split Down* document tab
  context menus.
- Context menus and modal dialogs are restyled.
- **Fixed-size data rows in NEX annotations.** A `bytes` region in a `.nex.dis` file can set
  `rowBytes` (1&ndash;4), so a table of records lists one record per `.defb` line &mdash; each two-byte
  copper instruction on its own line, for example &mdash; with its own comment.
- **Go Back and Go Forward.** Klive remembers the places you jump to &mdash; *Go to Definition*, an
  output-pane link, a breakpoint, a document tab, *Go To* in the Memory and Disassembly views, a NEX
  bank or label &mdash; and takes you back through them with `Ctrl+-` / `Ctrl+Shift+-` on
  macOS and `Alt+Left` / `Alt+Right` elsewhere, the mouse's back and forward buttons, the new toolbar
  buttons, or **IDE &rsaquo; Go**. The arrow between the toolbar buttons lists the whole history.
  Debugger stops are not remembered, so after debugging, *Go Back* returns to where you were before.
  A remembered line follows its code as you edit, and a place in a closed document &mdash; including
  a popped-out NEX bank &mdash; opens it again. New commands: `nav-back`, `nav-forward`,
  `nav-history` and `nav-clear`; `nav` gained `-r` to record its jump.
- `bp-set`, `bp-del` and `bp-en` accept a bank-relative address on the ZX Spectrum Next:
  `bp-set 05:+$0100` breaks at offset `$0100` inside 16K bank 5, wherever that bank is paged in.
- Any `.nex` file can be run or debugged on its own, without a project: from the Project Explorer's
  context menu, from the buttons in a NEX file's document tab, or with the new `nex-run` command.
- A popped-out NEX bank has a breakpoint gutter: click it to break at that offset in that bank,
  wherever the bank is paged in. Those breakpoints are remembered in the `.nex.dis` sidecar, so they
  survive a restart even when no project is open.
- **Debug a NEX file from its first instruction.** `nex-run <file> -e`, or the new *Debug NEX file
  (break at entry point)* item in the Explorer menu and the NEX document's tab bar, stops the machine
  the moment NextZXOS hands control to the program &mdash; with the entry bank paged in. Klive reads
  the entry point from the NEX header, so you do not have to know where the program's code lives.
- **Bank watchpoints on the ZX Spectrum Next.** The **Memory read** and **Memory write** breakpoint
  types now work with a bank-relative address (`bp-set 05:+$0100 -w`), so you can break when a byte
  of a particular 16K bank is read or written, wherever that bank is paged. The breakpoint dialog's
  **Address** field accepts the bank-relative form too, which means you can click a popped-out NEX
  bank's margin to set an execution breakpoint and then double-click it to change its type.
- **The NEX viewer checks the file before you run it.** A banner reports problems decidable from the
  header: an entry bank the file does not contain, an entry point or stack pointer in ROM, a bank the
  entry point needs but the file lacks, a core version newer than the emulator's, and a bank count
  that disagrees with the file's own flags. Each of these otherwise fails silently &mdash; NextZXOS
  reports a successful load and the program runs into memory it never loaded.
- Breakpoints anchored to a NEX label are remembered in the `.nex.dis` file, so they come back with
  the file &mdash; still anchored to the label, not to wherever it happened to be last time.
- **Name what you just worked out, without leaving the debugger.** Paused inside a NEX's code, the
  new `nex-label <name>` command (alias `nl`) adds a label to that file's annotations at the offset
  you are stopped at &mdash; and the live disassembly starts using it. It writes a bank-local label,
  because the address is only meaningful as an offset in its bank. With the NEX's viewer open the
  label joins your unsaved annotation edits and is kept when you save them; with the viewer closed
  it is written straight to the `.nex.dis` file.
- **Your NEX labels appear in the live disassembly.** With a NEX launched, the Disassembly view names
  operands from the labels you wrote in the NEX viewer &mdash; `call DrawSprite` rather than
  `call $C100`. A bank's own labels apply only while that bank is paged in, so the names follow the
  program as it pages; labels you made global apply everywhere.
- **A bank listed at `$4000` no longer disassembles the screen.** That range is the ULA screen
  &mdash; bitmap and attributes, `$4000`&ndash;`$5AFF` &mdash; and it used to fill the listing with
  thousands of rows of decoded pixels ahead of the code. It now collapses to a single line, and a
  **Screen** switch in the toolbar brings the disassembly back when you want it. The switch appears
  only for a NEX bank listed at `$4000`, and it changes the listing only: regions and annotations you
  made inside the range are kept.
- **Follow a label to where it is defined.** A NEX bank's disassembly context menu opens with **Go to
  Definition** whenever the line names a label &mdash; `ld hl,InitPalettes` &mdash; and it takes you
  there. A definition inside the bank on screen is a scroll, and works with no machine running. One
  outside it needs a machine, because which bank holds an address depends on how the program has
  paged memory: with one running, that bank is brought forward and scrolled to the label; without
  one, the command is greyed rather than guessing. `Ctrl+F12` reaches it from the listing &mdash;
  plain `F12` is the macOS Step Into accelerator, so it was not free to take.
- **A popped-out NEX bank shows the machine, not the file &mdash; without being asked.** Whenever a
  machine is running, both the bank's memory *and* its disassembly are built from the bank's current
  contents, with every byte that differs from the file marked and counted in the toolbar. This is how
  self-modifying code, a decompressed payload, or a bank corrupted by a stray write become visible
  &mdash; none of it can be told from a clean load otherwise. It works for every bank of the file,
  including ones the program has paged out, and falls back to the file's bytes when no machine is
  running. There is no switch to find: a `Live` marker in the toolbar says which of the two you are
  looking at.
- **A paused NEX bank's disassembly is aligned to the program counter.** Decoding a bank from its
  first byte is a guess about where instructions start, and self-modifying code or a jump table can
  make it wrong for everything below. While the machine is paused with the PC inside the bank, the
  listing is cut and re-decoded at the PC &mdash; the one offset where the alignment is known rather
  than guessed &mdash; so the rows from there on are the instructions that will actually run. A
  listing that was already aligned is left exactly as it was.
- **The Memory Mapping panel says which slots hold banks of the NEX you launched.** Hovering a page
  row names the file when that bank is one the NEX declares &mdash; so you can tell at a glance which
  bank to pop out. It names the file rather than claiming what the slot currently holds: the program
  is free to have overwritten the bank, and popping the bank out is what answers that &mdash; its
  view is the machine's bytes, with the differences from the file marked.
- **A popped-out bank highlights the line the program counter is on.** While the machine is paused
  and the PC is inside that bank, its disassembly marks the current instruction the way the
  Disassembly view does, and the toolbar adds a `PC` marker so you can tell without hunting for it.
- **A popped-out ZX Spectrum Next bank says where it is paged in.** Its toolbar shows `Bank at
  $8000`, or `Bank not paged in`, updated as the machine runs — with the 8K slot numbers in the
  tooltip, and a note that a paged-out bank's breakpoints stay armed and will fire once it comes
  back. A bank whose two 8K halves are not paged in as one block is reported as exactly that.
- **The NEX viewer counts the breakpoints in each bank.** A bank's heading shows how many it carries,
  with the breakdown by type in the tooltip, so a collapsed bank still tells you it is armed.
- **Run to a line.** The new `run-to` command (alias `rtc`) runs the machine until it reaches an
  address and then stops, leaving no breakpoint behind. It accepts everything `bp-set` does,
  including the Next's bank-relative `05:+$0100` form, so you can run to an offset inside a bank that
  is not paged in yet. Hold <kbd>Ctrl</kbd> (<kbd>Cmd</kbd> on macOS) and click the breakpoint margin
  in the Disassembly view or a popped-out NEX bank to do the same thing without typing a command.

## 0.57.1

### Fix

- Klive Z80 Assembler handles the first operand of BIT, SET, and RES properly

## 0.57.0

### Features

- Experimental integration with PASTA/80

## 0.56.0

### Features

- Extending the Z80 Assembly editor:
  - Semantic syntax highlighting
  - Macro expansion preview
  - Code folding for assembler blocks
  - Block pair highlighting
  - Rename symbol
  - Address and byte count on hover
  - Go to included file
  - Color decorators for attribute 
- Extending the table of ZX Spectrum Next system variables

## 0.55.0

### Features

- Add new view options to the memory panel, highlight the selected character too
- Add experimental screen recording feature to the emulator

### Fixes

- Fix the "Select ROM File" issue on Windows
- Fix the Edit Memory Content function

## 0.54.0

### Features

- You can change the ZX Spectrum 48 ROM
- New text editor for text file types
- New binary editor for viewing binary file content
- New image viewer to display bitmap images

## 0.53.2

### Fixes

- Introduce "cursorl" with the same functionality as "cursork" (deprecated)

## 0.53.1

### Fixes

- Fix .tzx and .tap export functionality (issue #1151)

## 0.53.0

### Fixes

- Use token colors with more contrast in the light theme
- Experimenting with turning off the AppImage sandbox

### Features

- Allow token color customization

## 0.52.0

### Features

### Fixes

- Fix the ZX Spectrum 128 banked code injection issue

## 0.51.1

### Fixes

- Remove screen flickering

## 0.51.0

### Features

- Add scanline effect to machines supporting it
- Preload screen changed

### Fixes

- Monaco editor loading issue fixed
- Flash rate fixed

## 0.50.4

### Features

- Removed .MSI installer for Windows
- Added compression: "store" to NSIS config (disables compression for faster antimalware scanning)
- Removed ASAR unpacking of compilerWorker files (reduces loose files that trigger scanning)

## 0.50.3

### Features

- Add .MSI installer for Windows

## 0.50.2

### Fixes

- Resolve the Windows 11 "installer hang" issue by updating to the newest electron-builder version

## 0.50.1

### Fixes

- The SjasmPlus compiler DISPLAY output is now shown

## 0.50.0

### Features

- Watch panel prototype

## 0.49.4

### Fixes

- Fix the freeze of paused (restarted) emulator

## 0.49.3

### Fixes

- Fix ZXBASIC compilation issue (TypeError)

## 0.49.2

### Fixes

- Fix annoying startup issues after a fresh install

## 0.49.1

### Features

- SjasmPlus Z80 Assembler integration
- New IDE options
- New Editor options

### Fixes

- Dozens of helpful fixes

## 0.34.0 - 0.49.0: Private builds

## 0.33.0

### Features

- Shadow Screen feature (https://dotneteer.github.io/kliveide/howto/shadow-screen)
- ZX Spectrum Next implementation now handles startup from SD Card

## 0.32.3

### Fixes

- The Create new Klive Project dialog correctly handles the project folder path on Windows.

## 0.32.2

Updated to Electron Shell v33.0.2

## 0.32.1

### Features

- ZX Spectrum Next implementation started

### Fixes

- The faulty install kit with the empty emulator and IDE windows is fixed.
- Creating a new Klive IDE now also sets the build root file on Windows.

## 0.32.0

### Features

- Klive now has a scripting system that uses JavaScript-like language.
- The IDE has a new customizable build system (rudimentary) that uses scripts in the `build.ksx` file. *Note*, if you use an old project format, you may need to update it. See instructions [here](https://dotneteer.github.io/kliveide/getting-started/creating-project#updating-old-projects).
- You can [change the default file extensions](https://dotneteer.github.io/kliveide/howto/file-extensions) and associate them with compilers.

## 0.31.1

### Fixes

- Fix the segment loading issue in the ZX Spectrum 128 exported file loader

## 0.31.0

### Features

This build represents a preview of new features being built into the IDE. The release also adds new machine types:
- ZX Spectrum 16K
- ZX Spectrum 48K (NTSC)
- Greatly improved (still in progress) Cambridge Z88

Though the ZX Spectrum Next emulator is in a very initial state, some rudimentary tooling started regarding the ZX Spectrum Next app development:
- `.z80` file viewer
- `.scr` file viewer
- `.nex` file viewer
- `.spr` sprite editor
- `.pal` and `.npl` palette editors

This release contains numerous minor updates to improve user experience.

## 0.30.5

### Fixes

- `.includebin` pragma length issue fixed

## 0.30.4

### Fixes

- The IDE saves the zoom factor at exit and reloads it with a new start
- A few IDE startup bugs fixed
- Toolbar, status bar, primary and tool panel states are saved
- Status bar PC refresh fixed

### Features

- New install kits for ARM64 (MacOS and Linux)

## 0.30.3

### Fixes

- Remove log message preventing Klive from starting

## 0.30.2

### Fixes

- ZX Basic integration (now Python path can be set)
- The Create New Klive project now works in the packaged product.
- Installer fixes
- Fixing IDE closing issues

### Documentation

- Many new articles have been added to help get started with Klive

## 0.30.1

Failed on internal tests, not released publicly.

## 0.30.0

This version of Klive is a significant update with an entirely new architecture. It is not just about new features and bug fixes but a rethought, brand-new Klive IDE. These are the essential changes:

- It is entirely written in TypeScript, with no WebAssembly anymore.
- The build is based on Vite.
- The documentation engine has been changed from Jekyll to Nextra.

## 0.12.4

### IDE

#### Fixes

- Uppercase conditions in Z80 instructions (like `call Z,nnnn`) now work correctly

## 0.12.3

### IDE

#### Fixes

- Find/Replace dialog now shows icons on MacOS
- (ZXBASIC) path resolution works correctly on Linux

## 0.12.2

### IDE

#### Fixes

- Copy/paste is available on Mac
- You can add new builder roots (https://dotneteer.github.io/kliveide/getting-started/building-and-running-code#specify-additional-build-root-file-extensions)
- Source code debugging now navigates to the current execution point/breakpoint

## 0.12.1

### IDE

#### Fixes

- ZXBC command line execution now works on Mac

## 0.12.0

### Emulator

#### Features

- ZX Spectrum now passes these tests: FloatSpy, MemPtr, 48K_Timings, ZexAll
- ZX Spectrum +2E/+3E implementation in progress

#### Fixes

- Refactor the Z80/ZX Spectrum core
- Fix asynchronous React components

### IDE

#### Features

- Diagnostics mode can be turned on and off (https://dotneteer.github.io/kliveide/documents/detecting-klive-issues)
- The project file now opens in read-only mode
- File types have new icons
- Code injection support for ZX Spectrum 128K
- ZXBASM integration (https://dotneteer.github.io/kliveide/getting-started/try-run-zxbasm-code)

#### Fixes

- Several code parsing bugs fixed in the Klive Z80 compiler
- Eliminate worker thread when running the Klive Z80 compiler
- Update build roots and breakpoints in the project file when renaming or deleting project files
- First time start issue with the New Klive project
- Various small issues fixed in the Project Explorer

### Known Issues

- ZXBC command line execution does not work properly on Mac
- Create New Klive Project may raise permission issues on Mac and Linux

## 0.11.0

The brand newA new approach of Klive with its IDE -- no Visual Studio Code integration needed.

## 0.9.0-alpha.9

### Klive Emulator

#### Features

- Cambridge Z88 Emulation handles
    - Hard & soft reset
    - Extra screen resolutions
    - Selecting custom ROM
    - Keyboard layouts for UK, DK/NO, SE/FI, DE, FR, and ES
    - Sound emulation
    - New Real-Time Clock implementation
- Statusbar can be turned on and off
- Frame information on statusbar can be turned on and off
- Developer Tools is displayed only when connected to the IDE
- Machine-specific Help menu items
- Saving emulator settings (machine-specific) to a file when exiting the emulator

#### Refactorings

- Emulator updated to Electron 11.1; uses context isolation

#### Fixes

- ZX Spectrum 48/128 interrupt signal is no longer (256 microsecond), as in the real hardware.

### Klive IDE

#### Fixes

- Report an error when ZXBC utility cannot be found

#### Known Issues

- Disassembly View does not refresh automatically when the selected ROM or Bank changes.

## 0.8.0-alpha.8

### Klive Emulator

#### Known Issues

- ZX Spectrum 128 memory view and disassembly view has some discrepancies

#### Features

- Cambridge Z88 Emulation is now handles interrupts, keyboard, and screen rendering (the implementations is still in progress)

#### Fixes
- Timing issues with LDIR/LDDR operating on ROM fixed.
- ZX Spectrum 48/128 interrupt signal is no longer (256 microsecond), as in the real hardware.

### Klive IDE

#### Features

- Z80 & Other Registers view contains machine-specific diagnostics information for each machine type
- The IDE contains Execute Klive command that you can use to set up absolute breakpoints, among the others

#### Known Issues

- Disassembly View does not refresh automatically when the selected ROM or Bank changes.

## 0.7.0-alpha.7

### Klive Emulator

#### Known Issues

- ZX Spectrum 128 memory view and disassembly view has some discrepancies

#### Features

- Cambridge Z88 Emulation is supported (the emulator is still in progress)
- You can select sound level in the Emulator (from the Machine menu)

#### Fixes
- You can set the ZX BASIC optimization level between 0 and 4 (instead of 0 and 3)
- Emulator screen refresh fixed
- Sound lag fixed
- Stuck key issue (when using Windows/Command key) fixed

#### Others

- The Emulator's internal architecture has been significantly refactored. Now, it's much easier to add new virtual machine types with their pecuiliarities. 
    - The standard Z80 and the Z80 Next CPUs are separated
    - Each virtual machine has its separate WebAssembly files
    - Now, virtual machines are based on a generic Z80 machine model
- The development of the ZX Spectrum Next model started

### Klive IDE

#### Known Issues

- Disassembly View does not refresh automatically when the selected ROM or Bank changes.

## 0.6.0-alpha.6

### Klive Emulator

#### Known Issues

- There still might be sound lag issues on Mac. It's likely some strange issue (or bug) in Electron.

#### Features

- Now, ZX Spectrum 48/128 floating port is implemented.
- You can inject machine code from the IDE and run it within the Emulator.

### Klive IDE

#### Known Issues

- Disassembly View does not refresh automatically when the selected ROM or Bank changes.

#### Features

- `.z80asm` files with syntax highlighting and immediate syntax check
- `.bor`, `.zxbas`, `.zxb` files with Boriel's Basic syntax highlighting (with embedded Z80 Assembly)
- The IDE has its integrated Z80 Assembler
- The IDE runs Boriel's Basic compiler, provided you install and configure this feature
- New command available form Z80 assembly and Boriel's Basic files: **Compile**, **Inject Code**, **Run Program in the Emulator**

#### Fixes

- A few annoying issues have been fixed in the disassembly view; disassembly generation is now about five times faster.

#### Others

- You can find new Getting Started articles here: [https://dotneteer.github.io/kliveide/getting-started/install-kliveide.html](https://dotneteer.github.io/kliveide/getting-started/install-kliveide.html)


## 0.5.0-alpha.5

### Klive Emulator

#### Known Issues

- The ZX Spectrum 48 and 128 models do not implement the floating port feature yet.

#### Features

- You can toggle Fast Load mode while the ZX Spectrum machine runs
- The toolbar contains a Rewind button to reset the tape to its initial position

#### Fixes

- Sound generation now uses `AudioWorkletProcessor` to fix sound issues on Mac.
- Windows restore works normally on Mac.
- The Emulator displays an error message when loading a tape file fails.
- Keys do not struck when left-Alt or Command key is used.

### Klive IDE

#### Known Issues

- Disassembly View does not refresh automatically when the selected ROM or Bank changes.

#### Features

- The IDE looks for the Emulator within the user's home folder, too.
- The IDE can send tape files to Emulator without restarting the virtual machine.
- You can select the machine type with the Update Klive Project command.
- The Memory view supports Spectrum 128 ROM and Bank pages.

#### Fixes

- The IDE does not display the "Cannot communicate with the executable" message when successfully strating the Emulator.
- The Update Klive Project now adds a code file (`code.z80asm`) to the project.
- The extension supports in initial model of Z80 Assembly language service (work in progress) that uses Z80 Assembly syntax highlighting.

#### Others

- Z80 Assembler building is in progress.

## 0.4.0-alpha.4

### Klive Emulator

#### Known Issues

- The ZX Spectrum 48 and 128 models do not implement the floating port feature yet.

#### Features

- The Emulator supports the ZX Spectrum 128 machine type, including PSG sound emulation.
- You can select a machine type in the Emulator.
- You can specify the type of machine used for startup.
- The SAVE command saves the ZX Spectrum code into a `.tzx` file to the folder configured in Klive IDE.
- You can configure the port the Emulator uses to listen to IDE commands.
- You can select a tape file to load directly from the Emulator.
- The Emulator displays when the IDE is connected, it disables a few features (such as machine type change and tape selection)

#### Fixes

- The flag setting bug with the `DEC (IX+d)` Z80 instruction is fixed.

### Klive IDE

#### Known Issues

- Disassembly View does not refresh automatically when the selected ROM or Bank changes.

#### Features

- The IDE looks for the Emulator within the user's home folder, too.
- The IDE can send tape files to Emulator without restarting the virtual machine.
- You can select the machine type with the Update Klive Project command.
- The Memory view supports Spectrum 128 ROM and Bank pages.

#### Fixes

- Step-over debug mode works properly with both ZX Spectrum machine types

#### Refactorings

- The virtual list used in the Memory and Disassembly views has been refactored to a more stable and faster one.
- The Memory view now uses the `innerHTML` technique instead of component-rendering to enhance performance.

## 0.3.0-alpha.3

### Klive Emulator

#### Features

- Now, it supports the step-over and step-out debug functions.
- The Emulator acceps tape files sent from the Klive IDE.
- The virtual machine screen displays an overlay with the execution state.
- The virtual machine allows CPU clock frequency multiplication. It support 3.5MHz, 7MHz, 10.5HMz, 14MHz, 17.5MHz, 21MHz, 24.5MHz, and 28MHz modes, too.
- The statusbar displays the number of screen frames since starting the virtual machine.
- The emulator supports displaying the screen rendering beam position

#### Fixes

- The virtual keyboard keys provide a larger surface to click symbol keys.
- Sound works properly with CPU clock frequency multiplication.

### Klive IDE

#### Features

- The project now has Github Pages documentation: https://dotneteer.github.io/kliveide/
- The disassembly view now displays ROM annotations.
- The disassembly view displays the breakpoints with different colors when not in debug mode.
- Now you can use the memory view.
- Both the disassembly and the memory view support the **Go To Address** and **Refresh** commands.
- You can send tape files to the Emulator.

#### Fixes

- The `chokidar` package has been removed from the build, as it was unreliable on Mac and Linux
- The **Create Klive Project** command signs when no project folder is open in VS Code

## 0.2.0-alpha.2

### Klive Emulator

#### Features

- Tape sound is enabled when loading program from tape
- Toolbar button to mute/unmute sound
- Displays engine and rendering frame time information in the status bar
- Displays Klive version information in the status bar
- Emulator pauses at breakpoins set in the Klive IDE
- Emulator supports the **step-into** debugger command

#### Fixes

- Mac and Linux build supported

### Klive IDE

#### Features:

- Z80 register view enhanced with flags and 8-bit registers
- Displays Klive status (disconnected/connected/running/paused/stopped) in VS Code status bar
- You can click to the disconnected Klive status in the VS Code statusbar to re-start Klive Emulator
- **Create Klive Project** command to generate a boilerplate ZX Spectrum project
- **Z80 Disassembly view** when selecting the `view.disassembly` file
- You can add and remove breakpoints in the Z80 Disassembly view
- The disassembly view displays the current execution point as you run the emulator
- The disassembly view navigates to the current execution point when the emulator is paused


## 0.1.0-alpha.1

Initial release:
- Klive Emulator, VS Code, and Klive VS Code Extension integration
- Z80 Registers view within the Debug activity tab

# Klive.Emulation

The emulated machines, in plain C# with no Avalonia, and AOT-compatible (ZX Spectrum 48K plan,
N6). Its tests are in `tests/Klive.Emulation.Tests`.

The code is a port of the current Klive IDE's C cores (the wasm folders under its src/emu), not a
redesign (N2). Each C file becomes one C# file with the same functions in the same order, under
the C# naming rules, and each starts with a comment naming its C source and the commit it was
ported from. A fix made in one IDE's core is carried to the other by hand, and a difference in
behavior points to one function.

The current Klive IDE's changes are reviewed up to `master`'s 9189b86a72 (2026-12-22). The next
review starts there: `git log 9189b86a72..master -- src/emu`. Update this commit after it.

## The Z80

`Z80/` holds the CPU, ported from the current Klive IDE's src/emu/z80/wasm/z80.c.

- `Z80Core` holds the state: the registers (`RegisterPair` keeps a pair and its two halves in one
  place, as the C union does), the signals, the interrupt state, the tact counter and the debug
  data (the step-out stack, the data-access log, the last port and Next register access).
  `Reset` is power-on; `SoftReset` is the reset button, which keeps BC, DE, HL, their alternates,
  IX and IY.
- `Z80Cpu<TBus>` runs it. `ExecuteCpuCycle` runs one cycle: an interrupt, a prefix or an
  instruction, as the C function does. The instructions are split over partial files by table:
  `Standard`, `Extended` (ED, with the ZX Spectrum Next's Z80N instructions when `Z80NMode` is
  on), `Indexed` (DD and FD) and `Bit` (CB, DDCB and FDCB). The C core's jump tables became
  `switch` statements, and its macro families (the shifts, BIT, RES and SET over every register)
  became one method each that decodes the opcode's register and bit fields.
- `IZ80Bus` is what a machine connects: memory, ports, timing and the points where the machine
  takes part in an instruction. Each member stands for one of the C core's hook macros. The bus
  is a struct type argument, so the JIT makes a copy of the CPU for each machine and inlines the
  hooks, as the C macros were (N3). Measured on the plan's workload, this is 1.4 times as fast as
  calling the hooks through the interface; `build/z80-bus-benchmark.cs` repeats the measurement.
  `build/zx-spectrum-48-benchmark.cs` measures the 48K's time per frame at each clock multiplier
  (ZX Spectrum 48K plan, N8) and, with `tc2048`, `tc2068` or `ts2068`, the Timex's, `build/zx-spectrum-128-benchmark.cs` the 128K's (ZX Spectrum 128K
  plan, F2), `build/zx-spectrum-p3-benchmark.cs` the +2A/+3's (ZX Spectrum +2A/+3 plan, F2), and
  `build/zx8081-benchmark.cs` the ZX80's and the ZX81's.

A bus implements every member, with an empty method for a hook it does not need; a default
interface method would box the struct. The timing hooks add the tacts themselves: a plain machine
adds 3 for a memory cycle and 4 for an I/O cycle.

Not ported yet: the history, profile, condition and debug-loop parts, which come with the
debugging plans (the code keeps a `History:` or `Profile:` comment where the C calls them), the
CMOS and T80N variants, and the hooks only one other machine defines (the Videoton TVC's
opcode-fetch delay, the split I/O cycles, the Next's suppressed
write).

When the debug loop comes, port it from `master` at 69de3bc36f or later. `ExecuteCpuCycle` returns
after a prefix byte, so the loop must neither stop nor count an instruction while `Prefix` is not
`None`. Step Over must skip the DD and FD prefixes the CPU ignores before it measures the instruction
(a3e5950bff, src/emu/machines/ignoredIndexPrefix.ts).

## The ZX Spectrum

`Spectrum/` holds what the Spectrum models share, ported from the current Klive IDE's
src/emu/machines/zxSpectrum/wasm/common files and the statics of sp48.c. The C cores include those
files into each machine's file, where they use the machine's statics by name; here the statics are
the fields of the abstract class `ZxSpectrumCore`, and its partial files keep the C files' split:
the ULA (timing tables, contention, the picture, snow, the floating bus), the keyboard, port $FE,
the beeper, the AY-3-8912 (`Psg`, which only a machine with an AY wires to its ports), the audio
mixer's gains and taps, and the frame loop (`ExecuteFrame`).
Where the C files take a machine's value or code through a macro, the core has a field the
machine sets (the interrupt's length, the audio scale) or a virtual method it overrides (the
beeper's `SP48_AUDIO_*` hooks for the AY, the ports beside $FE). Those hooks run once a sample or
once a port access, never per tact (`.ai/performance.md`).
`SpectrumKey` names the 40 keys of the matrix by the numbers `SetKeyStatus` takes.

`Machines/ZxSpectrum48/` holds the 48K, ported from sp48.c and sp48-memory.c:
`ZxSpectrum48Machine` with its three models (`Pal48`, `Ntsc48`, `Pal16`) and `ZxSpectrum48Bus`.
The ROM is embedded (`Klive.Emulation.Roms.sp48.rom`); a constructor also takes another ROM.
It implements `IMachine`, what the IDE needs of a machine to run it: frames, the picture and the
keys.

`Machines/Timex/` holds the Timex Computer 2048 and 2068 and the Timex Sinclair 2068, ported from timex.c, zx-spectrum-scld.c and the
`SP48_SCLD` build of sp48.c: `TimexMachine` and `TimexBus`. A `TimexModel` picks one at a hard reset. It is a 48K with Timex's SCLD in place of
the ULA, but a class of its own: a check for it in the 48K's paths would slow the 48K.

- Port $FF sets the screen mode: the display file at $4000 or $6000, an attribute for each pixel line, or
  512 pixels a line. It reads back what was written, and its bit 6 holds off the frame interrupt.
- The picture is 704 pixels wide in every mode, two for each Spectrum pixel, so a mode change in the
  middle of a frame needs no new size. Its `PixelAspectRatio` of 0.5 tells the host to show it at half the width. The timing tables stay in Spectrum pixels.
- The core has one more seam for it: `RenderTacts` draws a run of tacts, and a machine with its own
  renderer overrides it. It is virtual once a run, not once a tact.
- As in the C core, and unlike the 48K, a refresh is delayed too when I is in $40-$7F. There is no snow, and a
  border change does not draw again the pixels that are already out.
- The TC2048's Kempston port answers $1F, and reads 0 until something sets `KempstonState`.
- The 2068s have an AY on ports $F5 and $F6, whose register 14 reads the joysticks of `SetJoystick`, and
  decode all eight low lines of port $FE.
- A 2068 sees its memory in chunks of 8K. A bit of port $F4 takes a chunk from the cartridge, or from the
  EXROM while port $FF's bit 7 is set; what is not there reads $FF. The display is always HOME's, and
  only HOME's display RAM stops the CPU.
- `DckFile` in `Media/` reads the `.dck` cartridges. `InsertCartridge` takes the file's DOCK bank; as in the
  current Klive IDE, its other banks are not used. A hard reset gives a cartridge's RAM its first contents again.
- Klive does not ship their ROMs. Without one they boot the 48K's, which `UploadSinclairRom` puts back. A 2068's is one file of 24K, HOME then EXROM.
- The tape traps follow the ROM in `UploadRom`: the 48K's routines, found by their bytes, or the TS2068's, which are
  in the EXROM and are known by the ROM's CRC-32. Any other ROM has no traps, so it cannot use a tape.
- `TimexRomTests` runs real ROMs where `KLIVE_TC2048_ROM` and `KLIVE_TS2068_ROM` name them, else skips.

`Machines/ZxSpectrum128/` holds the Sinclair 128K, ported from sp128.c: `ZxSpectrum128Machine` and
`ZxSpectrum128Bus`. Its ROMs and RAM banks are one array, and each 16K slot is an offset
into it, which $7FFD's paging moves. Its floating bus and its contention by slot are its own, as
in the C core. Its AY answers $FFFD and $BFFD, and its sample joins the beeper's through the
beeper's hooks. The ROMs are embedded (`Klive.Emulation.Roms.sp128-0.rom` and `sp128-1.rom`).

The Pentagon 128 is a `ZxSpectrum128Model` of the same machine, as in the C core: a hard reset makes
the machine one or the other. It boots the 128K's ROMs and differs in timing: its own frame and
interrupt, no contention, so no snow, no late timing, and $FF where the 128K reads the floating bus.
Its frame starts with the interrupt, 62 T before its tables' first line, so the tables are rotated.

The Scorpion ZS-256 is a third model of the class, and to the host a machine of its own. It has the
48K's raster at the Pentagon's clock, no contention, and the 128K's floating bus.

- It has sixteen RAM banks. $1FFD's bit 4 adds 8 to the bank at $C000, bit 0 puts RAM bank 0 at $0000,
  where it takes writes, and bit 1 puts the service ROM there. $7FFD's lock does not hold $1FFD.
- $0000 shows the first of these that is on: RAM bank 0, the service ROM, TR-DOS, the ROM $7FFD selects.
- Its two paging ports decode more address lines than the 128K's $7FFD, so $7FF9 pages nothing and
  $3FFD is $1FFD.
- Its own 64K ROM, which Klive does not ship, comes with `SetScorpionRom` and boots from the next hard
  reset. Without it the Scorpion boots the 128K's ROMs, and the service ROM reads $FF.
- The tape traps work on its own ROM only when the ROM has 48 BASIC's tape routines byte for byte.

The Beta 128 disk interface of the Pentagon and the Scorpion is `Beta128` in `Spectrum/`, ported from zx-spectrum-beta128.c,
over the `Wd1793` controller in `Machines/Common/`, which is no machine's own.

- Klive ships no TR-DOS ROM: `SetTrdosRom` takes one, and the next hard reset of a Pentagon or a Scorpion
  connects the interface. Without a ROM they have none, but the Scorpion's own ROM has TR-DOS in it.
- An opcode fetch from $3D00-$3DFF with 48 BASIC in pages TR-DOS in, before the fetch reads its byte, and
  one from RAM pages it out. The interface's ports answer only while it is in.
- The controller is lazy: a port access first plays what fell due since the last one. So whoever reads
  its state calls `SetTime` and `Advance` first. Unlike the +3's controller, it takes the disk's time:
  steps, turns and bytes, in real milliseconds at any clock multiplier.
- The system register's side bit is inverted: side 0 has it set.
- The tape traps do not start while TR-DOS is in: its code at their addresses is not the tape's. The C
  core does not check that.
- The machine is an `IDiskDrives`, with no drives when there is no interface. A reset keeps the disks,
  and what was written on them.
- Write Track keeps only what a TR-DOS disk has: sectors 1 to 16 of 256 bytes. Other formats of a
  track are lost, as in the C core.
- `wd1793.c`'s port differs where a running write meets another disk or a protected one: the list is
  in the header of `Wd1793`'s file.

`Machines/ZxSpectrumP3/` holds Amstrad's +2A and +3, and the +2E and +3E, ported from spp3e.c:
`ZxSpectrumP3Machine`, `ZxSpectrumP3Bus`, and its floppy controller, `Upd765` with its `DiskDrive`s. A `ZxSpectrumP3Model` is one of four embedded ROM sets
and 0, 1 or 2 drives; a hard reset makes the machine another model.

- Four ROMs and eight RAM banks are one array. $7FFD and $1FFD page it by slot, and $1FFD's all-RAM
  layouts put RAM in slot 0 too.
- The gate array has its own contention table, written over the shared one. It delays memory reads
  and writes only: the bus leaves ports, internal cycles and refreshes alone. There is no snow and
  no late timing.
- Its floating bus keeps two latches: the last byte through contended memory and the last byte the
  gate array read. `ReadMemory`, the IDE's read, must not touch them.
- Its port $FE reads bit 6 as 0 with no tape playing (`_portFeSensesEar`).
- The clock multiplier is an addition: the C core never sets its own, so that IDE runs this machine
  at 1x only.
- The controller works at a port access, and its motors at the end of a frame: a seek and a sector
  take no time. `InsertDisk` copies a `DiskImage` into the drive's tables. A reset takes the disks
  out, as in the C core, so the host puts them in again.
- What the machine writes stays in the drive's tables. The machine is an `IDiskDrives`:
  `TakeDiskChanges` gives what was written since the last call. Take it after each frame, since an
  eject, a new disk and a reset lose what was not taken. It is one flag's check when nothing was.
- A sector written over a damaged or deleted one, like a format, changes the disk's layout: the
  DSK file keeps the status bytes in the track's header.
- A disk that goes out under a running write ends the command as not ready. The C core writes the
  rest on the new disk.
- The +3 does not wire the controller's TC input, so every read and write ends with an abnormal termination
  and End of Cylinder. +3DOS expects it.
- The motor keeps the CPU's time: a frame at a higher clock is as many motor steps as its multiplier.
  +3DOS waits for the disk with a loop, so a motor on the frames' time is not ready when it gives up.
- +3 BASIC enters ROM 3's SA-BYTES at $04C6, not at 48 BASIC's $04C2, and the pulse that ends its
  blocks has no fixed length. The machine watches both entries, and ends a block at $053F with every
  byte sent. The C core captures no SAVE from +3 BASIC.
- The notices of the ROMs, the readmes in their `Roms` folder, must be distributed with them: the build
  puts them in the app's `Licenses/Roms`, and the kit command fails without them. A new ROM's
  notice goes beside the ROM, as a text file.

`Spectrum/ZxSpectrumCore.Tape.cs` is the tape device, ported from zx-spectrum-tape.c: the ROM's fast-load
trap, real-time playback through the EAR bit, and SAVE, whose pulses on the MIC bit it turns back
into blocks. `ZxSpectrumCore` is the machine's `ITapeDeck`. On the 128K the trap works only while
ROM 1, the 48 BASIC, is paged in, and on the +2A/+3 while ROM 3 is. A SAVE ends once the MIC bit is still for 75 frames, not the C
core's 3,500,000 T-states, which the ROM's 50-frame wait between the header and the data passes
on the 128K and at 2x.

Not ported yet: the history, RZX, DivMMC and Interface 1, each marked with a comment where it
hooks in.

## The ZX80 and the ZX81

`Machines/Zx8081/` holds the Sinclair ZX80 and ZX81, ported from the current Klive IDE's `zx8081` C core (ZX80 and
ZX81 plan): `Zx8081Machine`, whose partial files keep the C files' split, `Zx8081Bus`, and `Zx8081Model`, which picks the
ULA, the ROM, the RAM and the TV standard at a hard reset. It shares only the Z80 and the key numbers with the Spectrums.

- The CPU draws the picture: it runs the display file above 32K, where the ULA gives it NOPs and shifts out the
  characters. So the picture depends on the program, and FAST mode has none while it computes. A machine frame is a
  fixed time of the clock, and `PixelBuffer` is the last whole frame the TV got, which `LastFrameLines` measures.
- The ZX81's NMI generator counts the border's lines in SLOW mode, and its WAIT holds the CPU until the line's end. That is
  what the bus's `DelayNmiAck` is for. The ZX80 has none, not even with the ZX81's ROM.
- There is no sound: the samples are silent.
- `Machines/Zx8081/Zx8081Machine.Tape.cs` plays the tape in real time or by traps in the ROM's LOAD, and turns the ZX81's SAVE into the name's bytes
  and the program's (`TapeSavedBlocks`), not Spectrum blocks. `ArmAutoRun` and `TakeAutoRunHit` tell when a load is over.
- The ULA's logic comes from Clock Signal (MIT). Its notice, in `Licenses/` beside the code, must ship with the app, as
  the ROMs' must.

## The tape files

`Media/` holds what a tape is, apart from any machine: `TapeFile` reads a TAP or TZX file into
`TapeDataBlock`s (the TZX blocks the current Klive IDE reads; anything else is a
`TapeFormatException`), and `SavedTape` writes a SAVE's blocks as a TZX file named after its
header. `ITapeDeck` is what the IDE needs of a machine's tape deck, and its `TapeSystem` tells whose tapes it plays.
`ZxProgramFile` reads the ZX81's `.p` and `.81` and the ZX80's `.o` and `.80` files, each a tape of one block.

A TZX pure data block (14h) has no terminating pulse; the player drops to low for a single
instruction after its last bit, as the C core's does, and the ROM can miss that edge.

## The disk images

`Media/` holds disks too, apart from any machine and without file access. `DskFile` reads a standard
or extended DSK file into a `DiskImage` of tracks and sectors, and writes one; a file it cannot read
is a `DiskFormatException` with the reason. `BlankDisk` makes the five blank +3DOS disks.

`TrdFile` does the same for TR-DOS's TRD files and makes their blank disks, and `SclFile` makes a TRD of
an SCL's files. A TRD has no header. Its information sector alone says how many sides it has, and a
machine's FORMAT writes that sector, so:

- `Beta128` compares the disk's shape with its file's whenever it gives the changes, and gives a new
  layout when they differ.
- To apply changes, pass `ApplyTo` the disk the file was read as, or the last new layout. Reading the
  file again can give another shape.
- Nothing tells a TRD from any other file: whoever opens one must know that it is meant to be one.

`DiskChanges` is what a machine wrote on a disk: sectors, which are patched in the file at their
place, or, after a format, the whole disk. A format can lay a track the DSK file has no room for
(over 65,280 bytes): then `ApplyTo` is a `DiskFormatException`. A sector is named by its place on its track, never by
its ID: protected disks repeat IDs, or use another track's.

The tests' disks are made in code (`DskCorpus`). `tests/Klive.Emulation.Tests/Media/Reference/dsk.json`
holds the checksums of the files the current Klive IDE writes for them. To record them again, with
that IDE's `node_modules` installed:

    node build/dsk-reference.mjs [path to the current Klive IDE's checkout]

## The accuracy kit

`tests/Klive.Emulation.Tests/SpectrumTests/` holds the 48K and 128K programs of the current Klive
IDE's accuracy kit, with its licence table. `SpectrumKit/` runs them (marked Slow): it loads each
from its tape (on the 128K, through the start-up menu's Tape Loader) or, for the Butler Timing
Tests 128K, from its `.szx` through the test project's `SzxReader`, asserts what a
program reports, and compares a picture with the real machine's.

## Checked against the C core

`tests/Klive.Emulation.Tests/ZxSpectrum48/Reference/`, `ZxSpectrum128/Reference/`,
`ZxSpectrumP3/Reference/`, `Timex/Reference/` and `Zx8081/Reference/` hold runs of
the current Klive IDE's C cores: the state after every frame of a few scenarios, and after each
of the boot's first 100,000 instructions. `ReferenceTests` runs the same scenarios on the port
and names the first frame or instruction that differs. After a change carried over from the C
core, rebuild that IDE's core and write the files again:

```bash
node build/sp48-reference.mjs ../kliveide
node build/sp128-reference.mjs ../kliveide
node build/spp3-reference.mjs ../kliveide
node build/timex-reference.mjs ../kliveide
node build/zx8081-reference.mjs ../kliveide
```

`tests/Klive.Emulation.Tests/ZxSpectrumP3/Reference/controller-commands.json` holds random commands
sent to the C core's floppy controller, on random disks, with what it answered, and
`tests/Klive.Emulation.Tests/ZxSpectrumP3/Reference/controller-writes.json` more of them, which write
and format, with the disk's checksum. `Upd765ReferenceTests` sends the same to the port.

A scenario that runs its own code under the +2A/+3's ROM 3 must clear bit 4 of FLAGS (IY+1) first,
as 48 BASIC does. While it is set, that ROM's interrupt handler times the disk motor and pages by the
system variables, not by what the code wrote to the ports.

`build/sp128-reference.mjs` records the Pentagon and the Scorpion too, in the files that start with
`pentagon-` and `scorpion-`, and
random accesses to the Beta 128's ports in
`tests/Klive.Emulation.Tests/ZxSpectrum128/Reference/beta128-commands.json` and, with writes,
`tests/Klive.Emulation.Tests/ZxSpectrum128/Reference/beta128-writes.json`, which
`Wd1793ReferenceTests` repeats. Names after the checkout's path write only those files.

A test that changes something at a frame tact must first begin the frame (run an instruction after
the last one ended): a frame's start draws the picture again from its first tact.

## Rules

- No Avalonia, no I/O, no threads: a machine is an object the caller drives (N4). Several can run
  in one process.
- Nothing allocates while a machine runs (N8).
- The tact counter is a `long`, so it never wraps (N5).
- Port faithfully first; clean-ups wait until the machine's tests pass (N2).
- A shared C file takes each machine's variables by macro, and their types differ: the 128K's
  clock is a `double`, the 48K's an integer, so the same expression divides differently. Where
  the shared core's arithmetic touches such a variable, port it with the type each machine's C
  core has; a virtual method (`TapePauseTacts`) takes the difference.
- The hot path keeps the JIT's inlining (performance plan, step 6). A check that runs at every
  tact step or instruction (`SetNextAudioSample`, `UpdateTapeMode`) is a small method that calls
  the rest only when there is work. Inlining stops at a method with a `stackalloc` or a large
  body, and the call alone cost a third of the 48K's frame. These splits are the one place where
  a C function became two methods.
- `build/zx-spectrum-48-benchmark.cs`, `build/zx-spectrum-128-benchmark.cs` and
  `build/zx-spectrum-p3-benchmark.cs` give a change to the core's speed its numbers: run them in Release before and after.

# ZX Spectrum 48K plan

**Status: ready.** The design is agreed with the project author; the core is ported to C# (N1). Steps 1 to 10 are built.

## Goal

The first real emulator of the new Klive IDE: the current Klive IDE's ZX Spectrum 48K, with its
16K and NTSC models, replaces the fake machine and the fake emulator of the UI shell plan
(`UI_SHELL_PLAN.md`, Phase 5). The user starts the machine from the toolbar, sees its picture in
the emulator document, hears it, types on it with the host keyboard or the virtual keyboard, and
loads and saves programs on tape. It runs as accurately as it does in the current Klive IDE.

The plan also lays the ground the other machines reuse: a Z80 in C#, the Spectrum family's
shared parts, how a machine runs beside the UI, and how its picture, sound and keys travel. The
128K, the Next and the rest come in their own plans on top of it.

## What the current Klive IDE has

The inventory (`.ai/current-klive-features.md`, Part 1 §1, §15 and §16) lists the 48K. In short,
with paths relative to `/Users/dotneteer/source/kliveide`, at commit `f0f84414ca`:

- **The core is C**, compiled to WebAssembly: one translation unit,
  `src/emu/machines/zxSpectrum48/wasm/sp48/sp48.c`, which includes `sp48-memory.c`, the Spectrum
  family's shared files in `src/emu/machines/zxSpectrum/wasm/common/` (ULA, beeper, keyboard,
  ports, frame, tape, audio channels, and the IF1, DivMMC, PSG and RZX parts it can switch on) and
  the shared Z80 in `src/emu/z80/wasm/` (the CPU, 3,800 lines, with its debugging support:
  history, profile, conditions and the in-core debug loop). About 12,800 lines in all. The core
  keeps its state in globals and exports flat functions with an `sp48` prefix.
- **The Z80's hooks are C macros**: a core defines `Z80_DELAY_MEMORY_READ`, `Z80_DELAY_PORT_READ`,
  `Z80_DELAY_ADDRESS_BUS_ACCESS` and the rest before it includes `z80.c`
  (`src/emu/z80/wasm/README.md`, "Contention hooks"), so every memory and port access compiles
  into the machine's own code.
- **The accuracy** is proven by the community's timing test programs, vendored with their
  licences in `dev/vendor/spectrum-tests/` and run by `test/spectrum-kit/` (Butler, HALT2INT,
  floating bus, IR contention, border and screen time, the ULA pictures), and guarded by
  1,470 Z80 test cases in `test/wasm/z80/` and the core tests in `test/wasm/zxSpectrum/`.
- **The TypeScript host** (`ZxSpectrum48WasmV2Machine.ts`, about 1,450 lines, over
  `WasmMachineBase.ts` and `MachineController.ts`) loads the ROM, runs frames, moves the picture,
  the samples and the keys, reads TAP and TZX files (`src/emu/machines/tape/*`) and uploads their
  blocks, and adds snapshots, RZX, IF1, DivMMC, debugging and machine-state files.
- **The keyboard mapping** is `src/emu/machines/zxSpectrum/SpectrumKeyMappings.ts` and the
  remappable `src/public/keymappings/default.mapping.json`; the virtual keyboard is in
  `src/renderer/appEmu/Keyboard/`. The ROM is `src/public/roms/sp48.rom`.

## How to read this plan

- Every statement is the agreed design. Items marked *To check* are facts to confirm in their step.
- Items are numbered by section: N (the core in C#), R (running the machine), P (picture),
  A (audio), K (keyboard), T (tape), U (user interface), Q (testing).

## 1. The core in C#

- **N1. The core is ported from C to C#.** Agreed with the project author.
  - Why: one language and one toolchain; `dotnet build` builds everything on every platform with
    no C compiler; the debugger, the profiler and the analyzers see the whole emulator; and the
    machine's state is plain objects the IDE can read.
  - The cost: about 6,000 lines of C for the 48K's own parts and its Z80 now, more with every
    machine, and the risk of losing accuracy the C core has proven. Section 8 is there to catch
    that: every test the C core passes, the port passes too.
  - The two IDEs' cores drift apart from here: a fix made in one is carried to the other by hand
    (N2).
- **N2. The port is faithful, not a redesign.** Each C file becomes one C# file with the same
  functions in the same order, under the C# naming rules (`sp48CpuReadPort` becomes
  `ReadPort` of `ZxSpectrum48Core`), and each starts with a comment naming its C source and the
  commit it was ported from. A fix in the C can be found and carried over, and a diff of behaviour
  points to one function. Clean-ups wait until the tests of section 8 pass.
- **N3. The Z80's hooks become a generic bus.** `Z80Cpu<TBus> where TBus : struct,
  IZ80Bus`: the machine's bus is a struct, so the compiler makes a copy of the CPU for each machine
  and inlines its memory, port and contention calls, as the C macros do. A hook a machine does not
  need is an empty method that compiles to nothing. The simpler choice, an interface or virtual
  methods, costs a call on every memory access; step 1 measures both on the instruction tests and
  keeps the generic bus only if it is clearly faster.
  - *Measured in step 1* (`dotnet run -c Release build/z80-bus-benchmark.cs`, Apple M4 Pro,
    .NET 10.0.15, JIT): 350 million tacts of a mixed program (block copies, indexed loads and
    stores, ALU, CALL/RET, PUSH/POP, a CB read-modify-write, port I/O) take 0.165 s with the
    struct bus and 0.230 s through the interface: the struct bus is 1.4 times as fast (about
    600 times a 48K's speed against 430). The generic bus stays. The 48K's hooks do more
    (contention), so inlining them should matter more there.
- **N4. A machine is an object, not globals.** Several machines can live in one process: the tests
  run in parallel, and later the headless machines of the automation API and the C64's drive.
- **N5. The tact counter is 64 bits.** The C core's 32-bit counter needed an epoch and a rebase
  (`zxSpectrum48/wasm/README.md`, issue #1374); a `long` never wraps in practice, so the port
  leaves the rebase out. The places that compare absolute tacts become `long` too.
- **N6. `Klive.Emulation` holds the emulation**, plain C# with no Avalonia, AOT-compatible
  (`IsAotCompatible`), with `Klive.Emulation.Tests`. Its folders follow the C: `Z80/`,
  `Spectrum/` (the parts the family shares: ULA, beeper, keyboard, ports, frame, tape, audio
  channels), `Machines/ZxSpectrum48/`, and `Media/` for the tape files. What the 128K will share
  goes into `Spectrum/` from the start.
- **N7. What is ported now:** `z80.c`; `sp48.c` and `sp48-memory.c`; the ULA (contention, the
  floating bus, the rendering, late timing and the snow effect), the beeper, the keyboard, the
  ports, the frame and the audio channels of the beeper, MIC and tape; the tape device in its own
  step (T1).
  - **Not now:** the Z80's history, profile, condition and debug-loop parts, which come with the
    debugging plans, and the IF1, DivMMC, PSG and RZX parts. The port keeps a comment where the C
    calls a history or profile hook, so those plans know where they go.
- **N8. Speed is measured, not hoped for.** The port avoids allocations inside a frame and uses
  arrays and spans for memory. Step 11 measures the time per frame in the AOT build; the target is
  the current Klive IDE's highest clock multiplier, 24×, in real time on the author's Mac, with
  room to spare.
  - *Measured in step 11* (`dotnet run -c Release build/zx-spectrum-48-benchmark.cs`, Apple M4
    Pro, .NET 10.0.15, JIT): the 48K's editor waiting for a key, with the screen rendered and the
    beeper sampled at 48 kHz, takes 0.40 ms a frame at 1×, 1.54 ms at 8× and 4.11 ms at 24×
    (the worst frame 4.4 ms), against the PAL frame's 19.97 ms: 24× uses 21% of the frame time,
    and each step of the multiplier adds about 0.16 ms. All of Machine › Speed keeps real time.
    The time is the machine's alone; the picture's copy and the drawing are on other threads.
    The benchmark's Native AOT build does not link on this Mac's Command Line Tools, as the kits
    do not (step 8), so the AOT build is not measured here; the JIT's code after its warm-up is
    what the numbers show.
  - *After the performance plan* (`ZX_SPECTRUM_48_PERFORMANCE_PLAN.md`): 0.29 ms a frame at 1×
    and 2.37 ms at 24×, 12% of the frame time, in Release and Debug alike. In the app a frame
    takes about 1 ms, as the processor clocks down between frames; the benchmark's last line
    measures that.

## 2. Running the machine

- **R1. The machine runs on a thread of its own**, not on the UI thread. It runs one frame at a
  time (69,888 T-states on the PAL 48K, 59,136 on NTSC), then waits until the frame's time has
  come: 1/50.08 of a second on PAL, 1/59.65 on NTSC (59,136 tacts at 3.5275 MHz). A clock
  multiplier makes a frame hold more tacts in the same time, as the C core's frame length does.
  - The UI thread never touches the machine. It sends commands (start, pause, a key, a tape) into
    a queue that the machine thread takes between frames, and gets back the finished frame and the
    state (R3).
- **R2. `IMachine` and `MachineController` replace `FakeMachine`.** The
  controller keeps the states and controls the toolbar already shows (stopped, running, paused;
  Run, Debug, Pause, Continue, Stop, Restart), with the same rules for what can run when.
  - Start after Stop does a hard reset, as in the current Klive IDE; Restart is Stop and Start.
    *To check against* `MachineController.ts`.
  - Debug Machine runs as Run does until the debugging plan brings breakpoints. Step Into, Over and
    Out stay on the toolbar, disabled, until that plan.
- **R3. A finished frame is handed over, not shared.** The machine thread copies the pixel buffer
  into one of two buffers and swaps them; the UI draws the newer one at its next render. A slow UI
  frame drops a picture and never slows the machine. The samples go to the audio queue (A2).
- **R4. The machine keeps running behind another tab** (EM10): only the drawing stops.

## 3. The picture

- **P1. The emulator document shows the machine's pixel buffer** through an Avalonia
  `WriteableBitmap` the size of the buffer (352 × 288 on the 48K, with the border), scaled up
  with nearest-neighbour sampling, so pixels stay sharp. The picture keeps its aspect ratio and is
  centred within a margin (`Klive.Inset.Stage`), on the document's own ground: no bezel around
  it. Before the first picture, the picture's place is a dark rectangle (`Klive.Device.Screen`);
  after a stop, the last picture stays, as in the current Klive IDE.
- **P2. Pop-out, full screen and the picture-only mode** keep working as the fake emulator's do:
  only the content changes, not the windows.
- *Added after step 10, at the project author's request:* the zoom steps, as View › Emulator
  Screen: Fit to Space (the default, by the author's choice; the current Klive IDE's is Half
  Steps), Half Steps (0.5x, 1x, 1.5x) and Whole Steps (1x, 2x, 3x). The fit snaps down to the step and never goes under 0.5x, where the picture
  is cut instead. The current IDE's Quarter Steps and its 1x least scale are not kept.
- *Later:* the scanline effect, the beam position and the instant screen while paused (inventory
  Part 1 §16), with the debugging and display plans.

## 4. Sound

- **A1. Sound plays through a .NET package that ships its native libraries** for all five
  runtimes of the kits, so nothing is compiled here and the user installs no system package.
  *Chosen in step 8:* SDL3, through `ppy.SDL3-CS` (the osu! team's bindings, MIT; SDL3 is
  zlib). One package carries the bindings and the native library for all six kit runtimes (win,
  osx and linux, x64 and arm64), 3 to 4.5 MB each. Its functions are `DllImport`s with blittable
  types and its callbacks unmanaged function pointers, which Native AOT and trimming take; SDL's
  audio stream asks for samples from its own thread, with a 512-frame device buffer (about
  11 ms). Not chosen: OpenAL Soft through Silk.NET, whose native library is LGPL (the kits would
  have to let the user swap it), dates from April 2024, and streams by polling and requeueing
  buffers.
- **A2. The machine produces the samples** at the host's rate (44,100 or 48,000 Hz), as the C
  core does for the AudioWorklet today. The machine thread pushes them into a ring buffer that the
  audio callback reads. A buffer running low or high nudges the frame timing a little, so sound
  and picture stay together without clicks.
- **A3. The volume levels** are the current Klive IDE's: Mute, Low (0.2), Medium (0.4), High
  (0.8) and Highest (1.0), a user setting. The audio mixer comes with its own plan.

## 5. The keyboard

- **K1. The host keyboard maps to the 40-key matrix by position**, from `SpectrumKeyMappings.ts`
  and `default.mapping.json`, using Avalonia's `PhysicalKey`, so a German or French keyboard types
  the key in the same place. The combinations the current Klive IDE maps (Backspace as Caps
  Shift + 0, the arrows, and so on) come too.
- **K2. The focus rules stay** (EM8, EM9): the machine gets keys only while the emulator has the
  keyboard focus, and the IDE's shortcuts still win.
- **K3. The virtual keyboard of the 48K** replaces the fake one: the keys, their colours and their
  keywords as the current Klive IDE draws them (`src/renderer/appEmu/Keyboard/`), drawn with the
  device tokens and the bundled fonts, no bitmaps. Clicking a key presses it; Caps Shift and
  Symbol Shift latch for the next key. *Checked:* in the current one each legend is a place to
  click (the extended-mode and graphics legends type their keys from a keystroke queue), the
  right button adds Caps Shift, a long press holds the key, and the shifts do not latch: the
  latch is new.
- *Later:* remapping with `.keymap` files and the text typers for the IDE's flows.

## 6. Tape

- **T1. The tape device is ported** from `zx-spectrum-tape.c` (N2), with the ROM traps of fast
  loading and saving, **and the TAP and TZX readers** from `src/emu/machines/tape/` (TypeScript),
  into `Media/`: the blocks a Spectrum tape uses, with the TZX blocks the current reader covers.
  The C core's upload format is not needed: the readers hand the device their blocks as objects.
- **T2. Loading is fast by default** (the ROM trap) and real time as a setting, as today.
- **T3. SAVE is captured as a `.tzx`** in `~/Klive/SavedFiles`, as the current Klive IDE does
  without a project.
- **T4. Machine › Select Tape File...** chooses a `.tap` or `.tzx`; **Rewind Tape** starts it
  again. The media strip shows the tape's name and position.
- *Done in step 9:* `Klive.Emulation/Media/` reads TAP and TZX into `TapeDataBlock`s and writes a
  SAVE as TZX (`SavedTape`); `ZxSpectrumCore.Tape.cs` is the device, as `ITapeDeck`. The tape
  stays in the deck over a hard reset, rewound. **Eject Tape** joins Rewind, as in the current
  Klive IDE. The Fast Load setting and its menu item come with step 10 (U1); until then loading
  is fast.
- *Traps:* a TZX pure data block (14h) has no terminating pulse, and the player (the C core's,
  so the port's) drops to low for a single instruction after its last bit, which the ROM can
  miss: a tape that ends a ROM block with 14h may report "R Tape loading error" in both. And a
  key typed twice in a row needs a gap between the two, or the ROM sees one held key.

## 7. The user interface

- **U1. A Machine menu** joins the menus (B6 lists it): the model (ZX Spectrum 48K, 48K NTSC,
  16K), the clock multiplier (the current Klive IDE's steps, 1× to 24×), Late ULA Timing, Snow
  Effect, Fast Load, the sound level, and the tape commands (T4). Choosing a model restarts the
  machine.
- **U2. The choices are user settings** until projects come, each with its default and a check
  of its values (the settings rules in `src/Klive.Shell/README.md`).
- **U3. The status information** (EM11) shows the real frame count, frame time and clock speed;
  the status bar's machine state follows the controller. *(Later: no state; the main window's status bar
  has the status information too, UI shell plan, B2 and EM11.)*
- *Done in step 10:* the Machine menu follows the current Klive IDE's: Machine Type ›; Run
  Machine, Pause, Stop, Restart; Speed › (Normal, 2x to 24x); Sound ›; Tape › (Select Tape
  File..., Rewind Tape, Eject Tape, Fast Load); and ZX Spectrum 48K › (Snow Effect, Late ULA
  Timing), the submenu the current IDE names after the machine. The defaults are the current
  IDE's: the 48K, Normal, High, Fast Load and Snow on, Late ULA Timing off. Speed, sound, fast
  load, snow and late timing take effect while the machine runs, as there; another model is
  another machine, as there: a running one stops, its picture goes, and it waits for Run. The
  current IDE's execution state overlay comes too: over the picture's top left, "Not yet
  started...", "Paused (PC: $xxxx)", "Stopped (PC: $xxxx)" or "Debug mode"; a click hides it, a
  click on the picture brings it back. The status information shows the model, the frame count, the
  machine's time for the last frame and on average (as the current IDE's), the clock with the
  multiplier, and the state. The sound ring stays sized for the PAL frame; an NTSC frame is
  shorter, so its queue's target is a little more than three frames.

## 8. Testing

The port is right when it passes what the C core passes. Four layers, from the CPU up:

- **Q1. The Z80 tests are ported**: the 1,470 cases of `test/wasm/z80/` (standard, extended,
  bit, IX and IY operations, interrupts, the R register), as xUnit tests over a C#
  `Z80TestMachine` with the same API (`InitCode`, `Run`, `ShouldKeepRegisters`,
  `ShouldKeepMemory`). The TypeScript files are mechanical, so a script may translate them; the
  result is reviewed and committed as C#.
  - *Done in step 1:* 1,476 tests in `tests/Klive.Emulation.Tests/Z80/` (the DAA samples and
    the R-counting cases became theories, so the count differs). The Z80N cases run too: the
    port kept the Z80N instructions, behind `Z80NMode`, because leaving them out would have
    broken the ED table's order. `memoryOp.test.ts` stays out, as it does in the current Klive
    IDE (`test/wasm/z80/unsupported-tests.md`): it counts opcode fetches as memory reads, and the
    core logs data accesses only; `AccessLogTests` checks the log instead.
- **Q2. The 48K's core tests are ported** from `test/wasm/zxSpectrum/`, those that apply to the
  48K: contention, the beeper's samples, keystrokes, the ULA's first border row, the audio
  channels. The tact-rebase test goes, with the rebase (N5).
- **Q3. The accuracy kit runs on the port**: the 48K programs of `dev/vendor/spectrum-tests/`
  are copied into `tests/Klive.Emulation.Tests/SpectrumTests/` with the kit's README and its
  licence table, and `test/spectrum-kit/`'s 48K tests are ported, marked Slow. A program that
  reports PASS or FAIL is asserted; a picture is compared with the real-machine picture, never
  with a golden recorded from Klive itself, as the current kit's rule says.
  - *Licences, checked in step 9:* the GPL and MIT programs are copied with their source and
    licence; the programs whose licence is not stated were already in the same repository on
    `master`, and are test data that no kit ships. The kit's `README.md` holds the table.
  - *Done in step 9:* 16 programs; `SpectrumKit/ResultTests` asserts the 8 that report a result
    (Timing Tests 48K in real time), `SpectrumKit/PictureTests` compares 20 pictures. A failing
    picture is written to `.local/spectrum-kit/`.
- **Q4. The port is compared with the C core.** A small Node script in `build/`
  runs the current Klive IDE's `zx-spectrum48.wasm` from its checkout, for a few scenarios (the
  ROM's boot, typing a BASIC line, a fast tape load), and writes the registers, the tact count
  and a checksum of the memory and the pixel buffer after every frame, and the CPU's state after
  each of the first 100,000 instructions. The files are committed as test data; a test runs the
  same scenarios on the port and points to the first frame or instruction that differs. This is a
  check of the port, not of accuracy, so it does not break Q3's rule.
  - *Done in step 3:* `build/sp48-reference.mjs` writes
    `tests/Klive.Emulation.Tests/ZxSpectrum48/Reference/`: the boot on the three models and with
    late timing, and typing `PRINT 1+1` (200-250 frames each), and the boot's first 100,000
    instructions; `ReferenceTests` replays them. Every frame record holds the CPU's registers,
    the tacts, and FNV-1a checksums of the memory, the pixel buffer and the frame's audio. Step 9
    added `tape-fast` and `tape-real`: Border Time loaded by the trap and in real time.
- Headless UI tests for the document, the keyboard focus and the Machine menu, as the UI shell
  plan's tests do for the fakes.

## Not in this plan

- Debugging: breakpoints, stepping, the registers and memory views, history, profile, reverse
  debugging. The debugging plans port the C core's support for them (N7) and bring their UI.
- Snapshots (SNA, Z80, SZX), `.kls` machine states, RZX, Interface 1 and Microdrives, DivMMC, a
  project's own ROM, code injection: the media and project plans.
- The audio mixer, video recording, the display effects, remappable keymaps.
- The ZX Spectrum font made from the ROM (UI shell plan, V12): this plan brings the ROM, so it can
  follow as a small step of its own.

## Steps

Each step is one reviewable commit, with its tests and the documentation it changes
(`docs/architecture.md`, the projects' READMEs, `.ai/` notes), and keeps the smoke test passing.

1. [x] **The Z80.** Add `Klive.Emulation` and its tests (N6), port `z80.c` (N2, N3, N7) and the
   Z80 test cases (Q1). Measure the generic bus against an interface (N3) and record the numbers
   here. *Done:* the numbers are under N3, the tests under Q1. The C core's jump tables became
   `switch` statements, and its macro families (shifts, BIT, RES, SET) one method each that
   decodes the opcode's fields.
2. [x] **The 48K core.** Port `sp48.c`, `sp48-memory.c` and the shared parts but tape (N7), with
   the ROM as an embedded resource and the three models. *Tests:* the ported core tests (Q2); the
   ROM boots to its copyright screen. *Done:* the shared C files are the partial class
   `ZxSpectrumCore`, the 48K is `ZxSpectrum48Machine`. Ported: the contention, first-row border,
   beeper and audio-channel tests (the 48K's cases). Not ported, by design: the keystroke-queue
   and tact-rebase tests (the counters are 64-bit, N5), and the audio-channel cases about the
   host's mixer (channel ids, groups) and the state image, which come with sound (A1-A3). The tape
   hooks are stubs until step 9.
3. [x] **Checked against the C core** (Q4). Fix what differs in the port, function by function,
   until it passes. *Done:* nothing differed. The accuracy kit (Q3) moved to step 9: every 48K
   program in it loads from a tape.
4. [x] **The machine thread and controller** (R1-R4). `MachineController` replaces `FakeMachine`
   behind the toolbar and the status bar; the fake screen shows the real frame count.
   *Tests:* the state rules, frame pacing with a fake clock, commands between frames.
   *Done:* `IMachine` is in `Klive.Emulation`; `MachineController`, its clock and the frame
   handover (`MachineFrames`) are in `Klive.Shell/Machines/`. A machine more than five frames late
   keeps the pace from now instead of catching up in a burst. The Step commands are disabled. To
   check on Windows: a sleep there can end up to 15.6 ms late, so the frames keep their average
   rate but not an even pace; the clock sleeps to 2 ms before the frame time and yields the rest.
   The sound step (A2) may pace frames by the audio device instead.
5. [x] **The picture** (P1, P2). The emulator document draws the machine; the fake screen goes.
   *Tests:* headless: a rendered frame shows the boot screen; drawing stops behind another tab.
   *Done:* `MachineScreen` in `Klive.Shell/Machines/` draws the picture. Nearest-neighbour
   sampling is kept for scaling up; a picture that has to shrink (a window smaller than 352 × 288
   for the picture) is smoothed, as nearest-neighbour drops whole lines and breaks the text. The
   emulator document keeps its name, `FakeEmulator`, while its keyboard and media strips are
   fakes; step 11 renames it. The last-key text on the screen went with the fake screen; the
   keyboard steps show what the machine gets.
6. [x] **The keyboard** (K1, K2). *Tests:* the mapping table; headless: keys reach the matrix only
   with the focus.
   *Done:* `SpectrumKey` (Klive.Emulation) numbers the matrix; `SpectrumKeyMapping` and
   `MachineKeys` (Klive.Shell/Machines) map and pass the keys, with the current IDE's rules from
   `useEmulatorKeyboard.ts`: keys only while running, none with Command, all released when
   Command goes up, on focus loss, window deactivation and pause or stop. Two changes: a key with
   Ctrl is left to the IDE too (Ctrl is the shortcut key on Windows and Linux, and no Spectrum key
   uses it), and a Spectrum key two host keys hold (Shift and Backspace both press Caps Shift)
   goes up only with the last of them. A key the machine takes is marked handled, so arrows and
   Space do not move the focus; no IDE shortcut is a bare mapped key.
7. [x] **The virtual keyboard** (K3). *Tests:* headless: clicks press keys, the shifts latch.
   *Done:* `ZxSpectrum48Keyboard` (Klive.Shell/Machines) draws the current IDE's `Sp48Keyboard`
   in its own units, scaled to fit, with new device tokens for the key, the legends and the inks.
   Its places to click are the current IDE's: the key and its letter, the Symbol Shift legend,
   the white legend above a number key (with Caps Shift), the extended-mode legends above and
   below, the graphics blocks; the right button adds Caps Shift. `MachineController.Type` is the
   current IDE's `queueKeystroke`: keystrokes with a delay and a hold in frames, typed by the
   machine thread around its frames, with a condition read on that thread (the graphics blocks
   skip when the ROM's MODE is graphics already). `MachineKeys` holds a click's keys with the
   host's, and latches a shift clicked alone until the next key's click ends or the shift is
   clicked again; typing and a pause or stop let the latch go. `IMachine` gained `ReadMemory`.
   The keyboard strip is 260 pixels high at first, so the smallest legends stay readable, with
   a margin around the keys; a splitter (the layout's `LayoutSplitter`) between the screen and the
   keyboard sets its height, from 80 pixels to what leaves the screen 120; the old
   arrows on 5-8 and the underscore on 0 are characters Inter does not have, so they are ← ↓ ↑ →
   and `_`.
8. [x] **Sound** (A1-A3). Choose the audio package, play the beeper. *Tests:* the ring buffer's
   timing nudge with a fake device; by hand on all three platforms.
   *Done:* `Klive.Shell/Audio/`: `SdlAudioOutput` opens the default output at its own rate (SDL's
   audio only, so Avalonia's windows are left alone) and runs without sound where it cannot open.
   `AudioRing` is the current IDE's `Sampling.worklet.js` (three frames held back, the oldest
   dropped beyond five, a fade out when dry and in when playing again), plus the nudge: the queue,
   smoothed, lengthens or shortens the next frame by up to 1%. A device 0.5% off the machine's
   clock plays ten minutes with no gap or skip in the test; without the nudge it fails within the
   minute. `MachineController` sets the machine's rate to the device's, writes each frame's
   samples at the sound level, and plays or pauses the device with the machine; `IMachine` gained
   `AudioSamples` and `SetAudioSampleRate`. `SoundLevels` holds A3's levels (High, 0.8, by
   default); the menu that sets them comes with step 10. The tests use SDL's `dummy` driver. To
   check by hand on Windows and Linux; the Native AOT kits are checked by CI (the kit build does not
   link on this Mac's Command Line Tools).
9. [x] **Tape** (T1-T4), then **the accuracy kit** (Q3). *Tests:* the readers on sample files; a
   fast and a real-time load, a SAVE; Q4's tape scenario; the media strip follows; the kit passes.
   *Done:* nothing in the port differed from the C core on either tape scenario, and the kit
   passes. A SAVE writes `<name>.tzx` into `~/Klive/SavedFiles` after each block it completes.
   Eject Tape was added (T4); Fast Load waits for step 10.
10. [x] **The Machine menu and settings** (U1-U3). *Tests:* the settings round trip, the menu's
    items, a model change restarts the machine. *Done:* see U3's note; Run Machine, Pause, Stop
    and Restart joined the menu too, as the current Klive IDE has them there. At the author's
    request, the toolbar has the current IDE's Show/Hide Keyboard, Fast Load (a rocket) and
    Rewind Tape buttons after the machine's controls, the virtual keyboard's least height is
    200 pixels, and whether the keyboard shows is a user setting, as in the current IDE.
11. [x] **Finishing.** Remove the fakes this plan replaced, check the kits on all five runtimes,
    measure the time per frame and the highest multiplier that keeps real time (N8), and record
    the numbers here.
    *Done:* `FakeEmulator` is `Emulator`, in `Klive.Shell/Machines/`, and its commands lost the
    `fake.` prefix; `FakeMachine` went in step 4. `FakePanes`, `FakeDocuments` and
    `FakeCodeEditor` stay for their own plans. (`FakeStatusItems` went when the status bar took
    the machine's information.)
    The numbers are under N8. The kits are six now (`kits.yml`: Windows, macOS and Linux, each on
    x64 and Arm64); the `kits` label on the pull request builds and smoke-tests them on CI.

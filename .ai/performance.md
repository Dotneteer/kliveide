# Performance

What the ZX Spectrum 48K performance plan (`plans/ZX_SPECTRUM_48_PERFORMANCE_PLAN.md`) learned,
as rules for the next machine and for anything that runs once a frame. The plan has the
measurements; this note has what to do with them.

## Measuring

- Measure before changing, and each change alone; keep only what pays. Run to run the noise is
  2-3 %: take the best of five runs, at 1x and at 24x, and run twice.
- `dotnet run -c Release build/zx-spectrum-48-benchmark.cs` times a frame at each multiplier, the
  bytes it allocates, the picture's copy and 1x paced at the frame rate. A new machine gets a
  benchmark of its own, from this one.
- `KLIVE_FRAME_STATS=1` makes the app write one line a second: the machine's run, the handover,
  the post's wait, the UI's draw, each thread's allocations and the GC. Use the Release app
  (`dotnet run -c Release --project src/Klive.App`).
- With `tc2048`, `tc2068` or `ts2068`, `build/zx-spectrum-48-benchmark.cs` times a Timex machine. Its renderer overrides
  `RenderTacts`, the loop over tacts, not the tact: a virtual call per tact would cost every machine.
- A 1x time can have two values from run to run, as the TC2068's has (0.32 and 0.52 ms), while 2x and up stay
  put: 1x is measured first, before the JIT has settled. Run it again before looking for the cause in the code.
- A scratch probe (a file-based `.cs` in `build/`, deleted after) times one function: the ULA's
  whole-frame render, a hard reset. Name it without `_` (CA1707).
- `build/zx-spectrum-128-benchmark.cs` does the same for the 128K, and
  `build/zx-spectrum-p3-benchmark.cs` for the +2A/+3, `build/zx8081-benchmark.cs` for the ZX80 and ZX81. Divide a frame's time by its
  instructions (the core's `_cpuInstructionsExecuted`) before comparing two machines: the 128
  menu and the 48K's editor run about as many, so a gap per frame is a gap per instruction.
- A profile beats guessing. On macOS: run the probe with `DOTNET_PerfMapEnabled=1`, take
  `sample <pid> 4 -file out.txt`, and look the addresses of its "top of stack" list up in
  `/tmp/perf-<pid>.map` (start, size, name a line); JIT code has no other names there.
  `DOTNET_JitStdOutFile` with `DOTNET_JitDisasm='<method>'` shows a method's code in Release.
- Stubbing a hook out to time it can mislead: the 128 menu writes the AY's ports, and each write
  catches the AY up, so turning off its sample hook only moved its work.
- `Optimize` is not seen by an incremental build: switching it needs `--no-incremental`, and a
  file-based script `--no-cache`. `Klive.Emulation` is optimized in Debug too, unless
  `-p:KliveDebugEmulation=true`.
- A paced frame takes 3-4 times a back-to-back frame on an idle Mac: the processor clocks down
  while the machine thread sleeps. Compare the app with the benchmark's paced line, not its 1x.
  Thread priority, QoS and GC settings do not change it; spinning would, at a whole core.
- CI's shared machines wake threads 10-30 ms late and run instrumented code in the coverage job:
  a test may not assert how fast or how punctual anything is.
- The coverage job records single hits (`build/klive.cs`): with counts, the parallel tests share the
  counters of the hot path, and the emulator's tests take 18 minutes, not 31 seconds.
- `GC.GetAllocatedBytesForCurrentThread` can grow by up to 8 KB on a thread that allocates nothing,
  when a background collection runs beside it. Tests use `Allocations.AssertNone`, which
  measures again.

## The core's hot path

These ran per tact or per instruction; the 48K's frame went from 0.40 to 0.29 ms at 1x and from
4.2 to 2.37 ms at 24x.

- **Inlining is the big one.** The JIT does not inline a method with a `stackalloc` or a large
  body. A check that runs at every tact step is a small method that calls the work only when
  there is some (`SetNextAudioSample`, `UpdateTapeMode`): that alone was a fifth of the 1x frame
  and over a third of the 24x one. A new per-tact device (the 128K's AY chip) is written so from
  the start.
- The bus is a struct type argument of `Z80Cpu<TBus>`, so its hooks inline (N3).
- No multi-dimensional arrays (a check per index): flatten them (`_attrColors`).
- Tables read together per tact are one array of structs, read through a `ref readonly`
  (`UlaTact`).
- A loop over tacts takes its bounds once, into locals (`RenderUlaUntilFrameTact`): 7 %.
- One tact counter: the machine's. The CPU's copy is set once after each cycle.
- Not worth it, measured: moving the frame loop into the sealed machine (dynamic PGO already makes
  the abstract call direct), a 32-bit division in `CurrentFrameTact`, dropping a bounds check,
  caching the flash phase. Abstract calls such as `ReadScreenMemoryOffset` are fine.
- The ULA's render is over half the 1x frame (0.17 ms). It is the place to look first.
- A device stepped on a fixed clock (the AY: every 16 T, 106,000 times a 24x frame) is the 128K's
  hot spot. Per-channel arrays in its step became unrolled fields: 24x 3.26 → 2.75 ms. Keep the
  C's arithmetic and its order (a sum starting at 0.0, channel by channel), so the reference
  tests' sound stays bit for bit. Not worth it, measured: a branch-free select for a channel's
  enable, a bounds-check-free read through the 128K's slots, a smaller write hook.
- Nothing allocates in `ExecuteFrame`; the benchmark's bytes column shows 0.
- A hard reset (0.7 ms) and the timing tables run only on a click: no caches for them.

## The host side

- The machine thread posts one cached delegate per frame, and only when no post is pending; the
  UI takes the newest report. No lambda in the per-frame path: one that captures an `if`'s
  pattern variable allocates its closure every time the block runs (move it into a method).
- It posts to a dispatcher read on the UI thread, never `Dispatcher.UIThread` read on its own
  thread (`avalonia-traps.md`).
- The picture is handed over in `MachineFrames`' two buffers and copied into the bitmap at render
  time, once per render, in one block. The status text updates at most every 250 ms; the overlay
  follows the state.
- Avalonia still allocates about 150 B for the post and 510 B for the draw a frame. A gen0
  collection every 10-20 s pauses about 4 ms, which no frame notices.
- `SystemFrameClock` waits without spinning: a high-resolution waitable timer on Windows, halving
  waits elsewhere, as macOS ends a wait late by about a sixth of its length.

## Tests that hold

- The reference tests run in every `dotnet test` and must stay bit for bit; the Slow kit
  (pictures, results) runs with `dotnet run build/klive.cs -- test-all`.
- An allocation test runs the controller by hand with a stepping clock and checks the machine
  thread's bytes (`MachineControllerTests`).
- In a headless test, a render can come before or after a frame's report: render once more
  (`CaptureRenderedFrame`) before comparing the drawn frame with the reported one. A headless
  `MouseDown` runs the dispatcher and a render, so work the click starts can be over before it
  returns: assert what a sampler thread saw.

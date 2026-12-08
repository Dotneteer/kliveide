# ZX Spectrum 48K performance plan

**Status: done.** Written from a review of the code and the benchmark runs; the project author
started it. Every step is done; step 7 was dropped after measuring it. The results are under
"Where it ended".

## Goal

The ZX Spectrum 48K feels slow in the new Klive IDE. Find where the time goes, then make the
machine, the frame handover and the picture cheaper. Each frame should allocate nothing, on the
machine thread or on the UI thread. Behaviour must not change: the reference tests
(`ZX_SPECTRUM_48_PLAN.md`, section 8) must pass bit for bit after every step.

## What was measured

`build/zx-spectrum-48-benchmark.cs` (committed in step 1), Apple M-series, .NET 10.0.15,
JIT, the ROM's editor idling with the screen rendered and the beeper sampled at 48 kHz:

| Build | 1x avg / worst | 24x avg / worst | Highest multiplier in real time |
|---|---|---|---|
| Release | 0.40 / 0.51 ms | 4.20 / 4.77 ms | 24x (21 % of a frame) |
| Debug | 2.62 / **37.9** ms | 33.5 / 63.7 ms | 12x |

Allocations in `ExecuteFrame`, Release, after the JIT warms up: **0 bytes a frame**. The only
allocation seen (3,984 bytes a frame) came from the first frames after a multiplier change, while
the JIT was still working.

What this tells us:

1. **The core is not the main problem in Release.** At 1x it uses 2 % of the frame's time.
2. **The Debug build is 6.5 times slower, with 40-100 ms spikes.** The README starts the app with
   `dotnet run --project src/Klive.App`, which builds Debug. A Debug core misses frames, and that
   alone looks like "poor performance".
3. **The allocations and most of the work per frame are on the host side**: the machine thread's
   post to the UI and the UI's work for each frame (below). These are not measured yet; step 1
   measures them.

*The author's report:* the status information shows **more than 4 ms** for a frame when the app
runs without the debugger. The app in `src/Klive.App/bin/` was a Debug build, made by
`dotnet run --project src/Klive.App` or an IDE's Run.

To see whether running one frame every 20 ms slows the core (for example, the OS moving a
mostly idle thread to a slower core), a background thread ran the same frames back to back and
then paced at 20 ms:

| Build | Back to back avg / worst | Paced avg / worst |
|---|---|---|
| Release | 0.40 / 0.44 ms | 0.41 / 0.99 ms |
| Debug | 2.43 / 2.54 ms | 2.46 / 5.12 ms |

Pacing does not slow the core. On its own, the Debug core takes about 2.5 ms a frame. *(Step 6a
found otherwise: on an idle Mac, paced frames take 3-4 times as long, as the processor clocks
down between them. Here two cores were busy with another session's tests, which kept it fast.)* The extra
~1.5 ms the app shows must come from the app itself. The likely causes are:

- GC pauses triggered by the UI thread's allocations (H1, U1, U2), which stop the machine thread
  in the middle of a frame;
- competition for the CPU from the UI and render threads.

Step 1 confirms which. These runs were made while another session's tests were using two cores.

## What the review found

### The machine thread (`Klive.Shell/Machines/MachineController.cs`, `MachineFrame.cs`, `IFrameClock.cs`)

- **H1. `RunFrame` allocates every frame.** It creates a closure that captures 7 values, a
  delegate, and a `Dispatcher.UIThread.Post` job. At 50 posts a second, this keeps the GC busy.
- **H2. Posts are not coalesced.** When the UI thread is busy (layout, a drag, a menu), the frame
  posts pile up in the dispatcher's queue. When it catches up, it runs `Draw` for each one, so the
  picture lags further behind the machine.
- **H3. The picture is copied twice, and then uploaded.** `MachineFrames.Publish` copies the
  405 KB pixel buffer on the machine thread. `MachineScreen.Copy` copies it again into the
  `WriteableBitmap`, one `Marshal.Copy` per line (288 calls). Skia then uploads it to the GPU.
- **H4. The frame clock spins.** `SystemFrameClock` calls `Thread.Yield` in a loop for the last
  2 ms of each frame. That uses about 10 % of a core all the time just to wait (step 8 measured
  3-4 %).

### The UI thread (`Emulator.Draw`, `MachineScreen.Show`)

- **U1. `Draw` runs on every frame and does more than draw:**
  - It formats the status line (5 values) into a new string.
  - It sets `TextBlock.Text`, which invalidates measure and runs a layout pass of the document
    50 times a second.
  - It calls `StateOverlay.Update`.
  - It calls `PlaceStateOverlay`, which runs `TryFindResource` (a walk up the tree) each time.
- **U2. `MachineScreen.Show` allocates a closure** (it captures `number` and `this`) for each frame.
- **U3. The picture is pushed, not pulled.** Frames arrive at the machine's 50.08 Hz, on the
  dispatcher's schedule, not on the display's refresh. On a 60 Hz or 120 Hz display this causes
  uneven frame pacing. A frame that arrives just after a render has to wait a full refresh.
- **U4. `PixelFormat.Rgba8888` is not the native format** on macOS (Metal) or Windows. Both use
  BGRA. Skia may convert every pixel during the upload. This needs measuring before we change it.

### The core (`Klive.Emulation`)

These cost little in Release (the 1x frame is 0.4 ms). They matter at high multipliers and in
Debug.

- **C1. Most instructions call through a virtual method or an abstract property.**
  - `ExecuteFrame` (base class) calls the abstract `ExecuteInstruction` once per instruction.
  - `UpdateTapeMode` reads `Cpu.PC` through the abstract `Cpu` property, twice per instruction.
- **C2. `CurrentFrameTact()` runs on every contended access and once per instruction**
  (`ShouldRaiseInterrupt`). It does three branches and, with a multiplier, a 64-bit division.
  This is why the 24x frame costs 10 times the 1x frame instead of about 24 times the cheap part.
  `UlaMachineTact()` has the same cost.
- **C3. The tact counter is kept twice.** `CpuTactPlusN` adds to `_cpu.Tacts` and to `_tacts`, and
  calls `SetNextAudioSample`, which does two comparisons, on every tact step.
- **C4. The ULA renderer does extra work for each pixel pair.**
  - `_attrColors` is a `uint[,,]`. Multi-dimensional arrays are slow in .NET: every access does a
    bounds check per dimension and a multiply.
  - `FlashFlag()` divides `_frames` again for each pair.
  - `PixelBufferWordCount()` recomputes the width and height for each pair.
  - The per-tact data is spread over 4 separate arrays (phase, pixel index, pixel address,
    attribute address).
- **C5. `HardReset` rebuilds the timing tables every time.** Each Start and Restart reruns
  `InitializeTimingTables`: 5 arrays of 69,888 entries plus the reverse tables. The tables depend
  only on the model's `ScreenConfig` and the late-timing setting.

## Decisions

- **D1. Measure first, and keep measuring.** Each step records its before and after numbers in
  this plan. A step that does not pay off is reverted.
- **D2. The reference tests are the safety net.** Core changes must keep every frame's checksums
  and the first 100,000 instructions identical (`ReferenceTests`). This relaxes N2 ("the port is
  faithful, not a redesign") for the hot path only. The functions keep their names and their
  order, so a fix in the C core can still be found and carried over.
- **D3. There is one machine in the app; the tests run several.** The author's rule is that the
  app uses a single ZX Spectrum instance. We use that rule to cache whatever is immutable:
  - the timing tables for each (config, late timing) pair;
  - the attribute color table;
  - the ROM image.

  These caches are static and built once. Mutable state stays on the instance, because N4 still
  holds for the tests, which run machines in parallel. A static cache is safe there too, as long
  as it is never written after it is built.
- **D4. The Debug core is optimized.** `Klive.Emulation` builds with `<Optimize>true</Optimize>` in
  Debug too, so the app runs in real time however it is started. A property
  (`KliveDebugEmulation=true`) switches the optimization off when the core itself needs a
  debugger.
- **D5. Nothing allocates per frame**, on either thread. A test checks this with
  `GC.GetAllocatedBytesForCurrentThread` around a run of frames, after a warm-up.

## Steps

Each step lands as one commit, and the author reviews each one before the next starts.

1. [x] **Measure the whole path.**
   - Extend the benchmark: bytes allocated per frame, and the time for `Frames.Publish`.
   - Add a hidden diagnostic (an environment variable) that logs, once a second:
     - the UI thread's time in `Draw`;
     - frames drawn against frames run;
     - GC counts;
     - the dispatcher's backlog.
   - Record the numbers for the Release and Debug app and the AOT kit, on macOS, and on Windows if
     possible.
   - *Done when:* this plan has a baseline table for each part of a frame.
   - *Done:* the benchmark prints the bytes each frame allocates and the time to copy the picture.
     `KLIVE_FRAME_STATS=1` switches on `FrameStatistics` (`Klive.Shell/Machines/`). It logs one
     line a second to stderr, covering:
     - the machine's run time, the handover's time, and how late each frame started;
     - each post's wait in the UI queue;
     - the UI's `Draw` and the picture's copy into the bitmap;
     - the bytes each thread allocated;
     - the GC's counts and pause time.

     The kit (AOT) and Windows are not measured yet. The baseline below is from macOS, with the app
     started from `bin/` and left idle at the © 1982 screen, while the author moved around the IDE
     during the Release run. Times are in ms, written as average/worst.

     | Part of a frame | Benchmark, Release | App, Release (~45 s) | App, Debug (~5 s) |
     |---|---|---|---|
     | The machine runs the frame | 0.38/0.42 | **0.7-1.75/2.3-3.9** (one 8.4) | **3.0-3.4/4.4-5.6** |
     | Picture handover (`Publish`) | 0.007 copy | 0.02-0.04/0.1 | 0.01/0.04 |
     | Frame started late | | 0.00-0.17/up to 8.3 | 0.00/0.02 |
     | Post's wait in the UI queue | | 0.02-0.3/up to 13.6; 214/692 and 35/272 while the UI thread was blocked | 0.02/0.35 |
     | UI `Draw` / picture copy | | 0.06-0.11 / 0.03-0.04 | 0.04 / 0.02 |
     | Allocated: machine thread, UI thread | 0 B/frame | 216 B/frame, ~870 B/draw | same |
     | Allocated: whole process | | 0.6 MB/s idle; 3-14 MB/s while the IDE was used | 0.6 MB/s |
     | GC | none | idle: none; in use: 1-3 a second, **pauses of 5-18 ms** | none |

     What it shows:
     - **The 4 ms the author saw is the Debug app.** Its core takes 3.0-3.4 ms in the app, against
       2.4 ms in the Debug benchmark. Step 2 stays the first fix.
     - **In the app, the Release core takes 2-4 times as long as in the benchmark** (1.1 ms against
       0.38 ms). In the one second the UI thread was blocked (a post waited 692 ms, so nothing was
       drawn), the core took 0.39 ms, its benchmark time. So something the UI and render threads
       do slows the machine thread down:
       - the scheduler (the thread's QoS, or a slower core);
       - or cache contention with the render thread.

       This is new, and a new step tests it (step 6a).
     - **GC pauses stop the machine thread.** While the IDE was in use, the process allocated 3-14
       MB a second. The gen0 collections it caused paused every thread for 5-18 ms, and frames then
       started up to 8 ms late. The machine's own allocations (216 B a frame) and the UI's (~870 B
       a draw) are a small part of that; most comes from Avalonia while the IDE is used. Steps 3
       and 4 remove our part. Step 6a also tries a larger gen0 budget.
     - **Posts pile up (H2 confirmed).** After the UI thread was blocked, it drew 57-58 frames in
       one second, catching up on the backlog. Step 3's coalescing fixes this.
     - **The UI's frame is cheap** (0.1 ms), and so are the picture's copy and handover. U1 and H3
       matter more for allocations and smoothness than for time. Step 5's priority drops: what is
       left to measure there is the upload on the render thread (U4) and the pacing (U3).
2. [x] **An optimized core in Debug** (D4).
   - Set `Optimize` on `Klive.Emulation`.
   - Add a README note that `-c Release` gives the app's real speed.
   - *Expected:* the Debug numbers come close to Release.
   - *Done:* `Klive.Emulation.csproj` sets `Optimize` unless `KliveDebugEmulation` is `true`. The
     README has a Release start command and a note about the opt-out. The Debug benchmark now
     matches Release: 0.38 ms at 1x and 3.9 ms at 24x, where it was 2.4 ms and 33 ms. 24x keeps
     real time in Debug, which only managed 12x before. The emulation tests run in 5 s instead of
     14 s. The other projects stay unoptimized in Debug.
   - *A trap:* an incremental build does not notice a changed `Optimize`. Switching
     `KliveDebugEmulation` needs `--no-incremental`, or the old code stays; the README and the
     project file say so. A file-based script such as the benchmark also reuses its cached build,
     so it needs `--no-cache` as well. Coverage of `Klive.Emulation` is now measured on optimized
     code; `coverage` has no thresholds, so nothing breaks.
   - *The Debug app* (diagnostic on, about 35 s, idle at the © 1982 screen): the machine takes
     0.5-1.5 ms a frame, worst 1.2-2.9 ms (one 7.9 ms while the JIT warmed up). Before, it took
     3.0-3.4 ms, worst 4.4-5.6 ms. That is the Release app's range, so the 4 ms is gone. The UI's
     frame is still about 0.1 ms. As in the Release app, the core takes 2-4 times its benchmark
     time, except in the one second the UI thread was blocked (a post waited 655 ms), when it took
     0.48 ms. That is step 6a's question.
3. [x] **No allocations and no backlog on the machine thread** (H1, H2).
   - `RunFrame` writes its report into a snapshot (frame count, times, tape block) under a lock or
     with `Volatile`.
   - It posts one cached delegate, and only when no earlier post is still pending (an
     `Interlocked` flag).
   - `TapeSaved` stays a separate post, which is rare.
   - *Tests:* the existing controller tests, plus D5's allocation test on `RunIteration`.
   - *Done:* `RunFrame` writes a `FrameReport` (a struct) under a lock. It posts one cached
     delegate, and only when no post is pending; the UI takes the newest report. The average frame
     time moved to the machine thread, so frames the UI never saw still count. `FrameCompleted`
     now means one or more frames. Two tests cover it: frames run while a post waits arrive as
     one report with the right averages, and 100 frames of the 48K allocate 0 bytes on the
     machine thread.
   - *A trap, found by that test:* a lambda in `RunFrame` captured the `saved` pattern variable of
     an `if`. C# makes the closure's object where the variable's scope starts, which for a pattern
     variable is the enclosing block, so it was allocated on every frame (40 B), not only when a
     SAVE finished. The post moved into a method of its own (`PostSavedTape`).
   - *In the Release app* (about 45 s, with the UI thread blocked by a menu or a drag a few times):
     when a post waited 654 ms, the UI drew 19 frames that second and 51 the next. Before this
     step, it drew 57-83 to catch up. The machine thread allocates 152 B a frame, 56-113 B when
     posts coalesce: that is Avalonia's `DispatcherOperation` for the one post (the tests' post
     allocates nothing). Step 5's pull from the display's schedule removes the post altogether.
     The UI still allocates ~870 B a draw (step 4).
4. [x] **A lighter UI frame** (U1, U2).
   - The status line updates at most 4 times a second, and only when its text changed. A
     cached formatter keeps it from allocating when nothing changed.
   - `PlaceStateOverlay` runs only when the bounds, the scaling or the picture size change. The
     `Space2` value is cached and read again on a theme change.
   - `StateOverlay.Update` runs on state changes only.
   - `MachineScreen.Show` becomes a `TryRead` that does not allocate.
   - *Tests:* the emulator tests for the status text and the overlay, with a fake clock for the
     throttle.
   - *Done:* a frame's report draws the picture and nothing else:
     - the status information updates at most every `Emulator.StatusInterval` (250 ms), and only
       when one of its values changed;
     - a state, clock or machine change still updates it at once, and so does a frame that
       arrives while the machine is not running, so a pause shows the last frame's count;
     - the overlay's text follows the state only;
     - the overlay is placed again only when the picture's size, the bounds, the scaling or the
       theme change;
     - `MachineScreen.Show` reads the frame through one cached delegate.

     `EmulatorStatusTests` checks the interval while 40 frames run, and that a pause shows the
     final count.
   - *In the Release app* (about 35 s): the UI allocates ~540 B a draw instead of ~870 B, and the
     idle process 0.4 MB/s instead of 0.6. A draw takes 0.03-0.07 ms, which is now all the picture's
     copy. The ~540 B left come from Avalonia: `WriteableBitmap.Lock` and `InvalidateVisual` on
     every frame. Step 5 looks at them.
5. [x] **The picture on the display's schedule** (U3, H3, U4).
   - The emulator asks for `TopLevel.RequestAnimationFrame` while the machine runs and is shown.
     On each callback it pulls the newest frame if its number changed.
   - Copy into the bitmap in one block when `RowBytes == Width * 4`.
   - Measure `Bgra8888` against `Rgba8888`. If BGRA wins, swap the palette's byte order when
     copying, so the core's pixel buffer (and its checksums) stay as they are.
   - Optional, if step 1 shows the machine thread's copy matters: drop it by swapping the core's
     pixel buffer at the end of a frame (triple buffer). First, verify that each frame writes
     every visible pixel.
   - *Tests:* the headless picture tests; drawing stops behind another tab (R4).
   - *Done, differently in one place:* the picture copies the newest frame inside
     `MachineScreen.Render`, not in a `RequestAnimationFrame` callback. It has the same effect
     with less machinery:
     - a frame's report only calls `InvalidateVisual`;
     - the next render, on the display's schedule, copies the newest frame once, however many
       arrived since the last render;
     - a hidden picture is not rendered, so it copies nothing (EM10 without an `IsDrawing` check
       at the copy);
     - `MachineFrame.Sequence` (a handover count that never repeats) tells a new picture from one
       already shown, even after a restart makes the frame numbers count again;
     - `FrameShown` counts the frames drawn, and the overlay is placed through a post, because a
       render must not change the layout;
     - the copy is one `Marshal.Copy` when the bitmap's lines have no padding.

     The headless tests needed no change: the headless platform renders while the dispatcher runs.
     A new test checks that frames run while the UI thread is busy cost one or two copies, of the
     newest frame.
   - *BGRA:* not changed, and not measured. Skia uploads an RGBA raster image as an RGBA texture on
     Metal, Direct3D and OpenGL, so no CPU swizzle is expected. The upload runs on the render
     thread, which the diagnostic does not see; measuring it needs a profiler.
   - *The triple buffer:* not done. The handover's copy takes 0.02-0.04 ms.
   - *In the Release app* (about 2 minutes):
     - a frame's report costs the UI thread 0.01-0.03 ms;
     - the copy at render takes 0.03-0.04 ms, 50-51 times a second;
     - the UI still allocates ~510 B a report. That is mostly Avalonia's `InvalidateVisual`: the
       copy is no longer counted in it, and the status text comes only 4 times a second;
     - the machine thread's 152 B a frame (Avalonia's `DispatcherOperation`) stays, because the
       reports are still posted. Pulling the reports too would remove it, but the tests and the
       status bar rely on `FrameCompleted`, and 7.6 KB a second is small beside the process's
       0.4 MB a second at idle. Not worth it now.
6. [x] **The core's hot path** (C1-C4), with no change in behaviour (D2).
   - Move the frame loop into the sealed `ZxSpectrum48Machine` and read `_cpu.PC` directly.
   - Keep the frame tact incrementally, or take a fast path when the multiplier is 1. This removes
     the division from `CurrentFrameTact` and `UlaMachineTact`.
   - Keep one tact counter, and fold `SetNextAudioSample`'s two comparisons into one.
   - In the ULA renderer:
     - flatten `_attrColors` into a 1-D array;
     - compute the flash once per frame;
     - cache the pixel buffer's size;
     - put the per-tact table into one array of structs.
   - *Tests:* `ReferenceTests` and the instruction tests, unchanged. Benchmark at 1x and 24x, in
     Release and Debug.
   - *Done:* each change was measured alone (the best of five runs, at 1x and 24x, and the ULA's
     whole-frame render on its own). Kept:
     - `SetNextAudioSample` and `UpdateTapeMode` are a small check that calls the rest only when
       there is work. `SetNextAudioSample` has a `stackalloc`, so the JIT never inlined it, and
       every tact step paid for a call. This one change took the 1x frame from 0.33 to 0.26 ms
       and 24x from 3.8 to 2.4 ms. The tape's check gave about 2 % more at 24x.
     - The ULA renderer: `_attrColors` is flat, the pixel buffer's size is cached, the four
       per-tact tables are one array of `UlaTact` structs read through a `ref`, and the render
       loop takes its bounds once. A whole-frame render went from 0.20 to 0.17 ms, and the 1x
       frame from 0.38 to 0.33 ms.
     - One tact counter: the CPU's hooks add to the machine's `_tacts` only, and the CPU's copy is
       set once after each cycle. `UpdateTapeMode` takes the PC from the sealed machine. 1-2 %.
     - `CurrentFrameTact` and `UlaMachineTact` divide in 32 bits, and only with a multiplier over
       1. Within the noise, kept because it is no more code.

     Tried and dropped, as within the noise: the frame loop in the sealed machine (dynamic PGO
     already makes the call direct), and leaving out `RenderUlaTact`'s tact check. The flash
     stays computed per pixel pair: it is a shift, and caching it would need care around
     `_frames` changing at the frame's end. `SetNextAudioSample` already compared once on its
     fast path; the split was what it needed.

     The benchmark, Release and Debug alike: 0.29 ms at 1x (was 0.38) and 2.37 ms at 24x (was
     3.9), 0 bytes a frame. All tests pass, the Slow kit's pictures and results included, so the
     behaviour is bit-for-bit the same. `src/Klive.Emulation/README.md` has the inlining rule.
6a. [x] **The machine thread beside the UI** (found in step 1).
   - Try the machine thread at a higher priority, and on macOS at the user-interactive QoS
     (`pthread_set_qos_class_self_np`).
   - Try a larger gen0 budget (`GCgen0size`) and `System.GC.ConserveMemory` off.
   - Keep what brings the in-app run time to the benchmark's and removes the late frames, on
     all three platforms.
   - *Done, with no change to the app* (macOS, Apple silicon). The in-app frame is not slowed by
     the UI or by the scheduler's priority; it is slowed by the sleep between frames:
     - In the Release app (25 s, idle at the © 1982 screen) the machine took 0.7-1.2 ms a frame,
       worst about 2 ms, against 0.29 ms in the benchmark.
     - The same frames run by a console program, paced at 50 a second with the app's wait (sleep,
       then yield for the last 2 ms), took 0.87 ms, with no UI at all. Spinning instead of
       sleeping took 0.25 ms. The processor clocks down while the thread sleeps 19 ms of each 20,
       and each frame starts on a slow core.
     - The user-interactive QoS (`pthread_set_qos_class_self_np`) and `ThreadPriority.Highest`
       changed nothing (0.90 and 0.96 ms). Spinning would fix it but keeps a core busy for a load
       of 5 %: not worth it, since the frame keeps real time with room to spare.
     - The GC: 0.4 MB/s, 5 gen0 collections a minute, about 4 ms each, about 20 ms in all. In the
       seconds they happened no frame started late, as a frame has 19 ms to spare. With a 64 MB
       gen0 budget (`DOTNET_GCgen0size`) there were none, but the frame time (1.12 ms) and the
       worst late start (8.2 ms, against 6.9 ms) did not improve: the late starts are the sleep
       waking late, not the GC. `System.GC.ConserveMemory` is off by default, and nothing sets it.

     The benchmark now ends with a 1x run paced at the frame rate (1.1 ms avg), so the gap shows
     there without the app. Windows and Linux were not measured: their timers and power
     management differ, and step 8, which changes the wait on each, measures them with this
     benchmark. For step 8: the last 2 ms of yields did not keep the core fast, so dropping them
     on macOS costs no frame time.
7. [x] **Caches** (C5, D3). *Dropped.*
   - Static, immutable timing tables for each config and late-timing pair, shared by reference.
   - The attribute color table and the ROM image become static.
   - `HardReset` and a model change stop rebuilding the tables.
   - *Tests:* switching models and late timing gives the same tables as building them fresh.
   - *Measured first, then dropped by the author* (Release, after step 6): a `HardReset` takes 0.7 ms and
     allocates nothing; switching late timing takes 0.26 ms; a second machine's constructor
     1.4 ms. The app calls them only on a user's action (Start, Restart, a model or late-timing
     change in Settings), never per frame, so the caches would save under 1 ms a click. Sharing
     the tables would also make them read-only, while late timing rotates them in place and a
     test helper (`SetContentionValue`) writes to them: copy-on-write for no gain anyone sees. The
     colour table (2 KB, built once per machine) and the ROM (16 KB read once per machine) cost
     less still.
8. [x] **A frame clock that does not spin** (H4).
   - On Windows, use a high-resolution waitable timer (`CREATE_WAITABLE_TIMER_HIGH_RESOLUTION`).
   - On macOS and Linux, a plain wait is accurate to well under 1 ms, so shorten the spin there
     or drop it.
   - Measure CPU use at idle and how even the frame pacing is on all three platforms.
   - *Done:* the plan's premise was wrong for macOS. A wait there ends late by about a sixth of
     its length (timer coalescing, the same for `WaitOne`, `Thread.Sleep` and `nanosleep`, and at
     any QoS): 2-3 ms for a frame's 17 ms, a quarter of a millisecond for 1 ms. A plain wait
     started frames 3 ms late on average. So `SystemFrameClock` now waits:
     - on Windows, on a high-resolution waitable timer (`CreateWaitableTimerExW`), with the wake
       event, through `WaitHandle.WaitAny`; where Windows has none (before 10 version 1803), as
       before;
     - elsewhere, half the time left, again and again, ending with a 1 ms wait. No yields.

     The clock alone, 400 frames on macOS: the old wait started frames 0.4-0.5 ms late on average
     but up to 7 ms, for 3-4 % of a core (not the 10 % H4 guessed); the new one 0.6 ms on average
     and at most 1.3 ms, for 0.5 %. In the Release app, 30 s idle: the process used 5.1 s of CPU
     instead of 7.4 s (17 % of a core instead of 25 %); frames started 0.57 ms late on average
     instead of 0.13, but the worst was 2-5 ms instead of 14 ms, and seconds with a frame over
     2 ms late fell from 6 of 24 to 1-2. The controller disposes a clock it made.
     `SystemFrameClockTests` runs the real clock on each CI system: no frame starts early, a wake
     ends a wait at once, and Windows 10 1803 and later get the timer. They do not check how late
     a frame starts: CI's shared machines started them 10-12 ms late on average, up to 32 ms, on
     Windows and macOS alike, which says nothing of a desktop. Not measured by hand on Windows or
     Linux.
9. [x] **Finishing.**
   - Record the final numbers here and in `ZX_SPECTRUM_48_PLAN.md` (N8, step 11).
   - Update `src/Klive.Shell/README.md` and `.ai/` with the rules this plan sets: nothing
     allocates per frame, and the caches are immutable.
   - Commit the benchmark.
   - *Done:* the numbers are below and under N8. The rules are in `src/Klive.Shell/README.md`
     (Rules) and `src/Klive.Emulation/README.md` (Rules); with no caches (step 7), there is no
     cache rule. The benchmark was committed in step 1 and gained the paced run in step 6a.

## Where it ended

Apple M4 Pro, macOS, .NET 10.0.15, JIT. The benchmark is
`dotnet run -c Release build/zx-spectrum-48-benchmark.cs`; the app's lines come from
`KLIVE_FRAME_STATS=1` with the Release app idle at the © 1982 screen.

| Measure | Before | After |
|---|---|---|
| Benchmark, 1x frame | 0.40 ms | 0.29-0.30 ms |
| Benchmark, 24x frame | 4.2 ms | 2.37 ms |
| Benchmark, Debug build, 1x / 24x | 2.6 / 33.5 ms | as Release |
| Benchmark, bytes a frame | 0 | 0 |
| The app started with `dotnet run` (Debug), machine's frame | over 4 ms | about 1 ms |
| Release app, machine thread's allocations | post per frame, backlog when the UI waits | 152 B a frame (Avalonia's post), no backlog |
| Release app, UI thread's allocations | about 870 B a frame | about 510 B a frame (Avalonia) |
| Release app, a frame's report on the UI thread | status, overlay and picture each frame | the picture's copy at render, 0.03-0.04 ms |
| Release app, process CPU while running | 25 % of a core | 17 % of a core |
| Release app, worst late frame start | 14 ms | 2-5 ms |

Left as they are, with the reasons in their steps:

- The in-app frame takes about 1 ms, 3-4 times the benchmark's, because the processor clocks
  down while the machine thread sleeps (step 6a). The benchmark's paced line shows it.
- Avalonia allocates about 150 B for the post and about 510 B for the draw, each frame. A gen0
  collection comes every 10-20 s and pauses about 4 ms, which no frame notices.
- The picture stays RGBA, and the handover stays a double buffer (step 5).
- Not measured: the Native AOT kit, Windows and Linux. CI runs the clock's tests there.

## Open questions for the author

- *Answered:* the slowness is seen in the app started without the debugger, which was a Debug
  build: more than 4 ms a frame. Step 2 should bring that under 1 ms. Step 1 still has to
  explain the extra ~1.5 ms over the core alone.
- *Moot since step 7 was dropped:* D3 reads "only one ZX Spectrum emulator instance" as permission for static caches of immutable
  data, while the tests keep running machines in parallel. Did you mean more than that, for
  example making the machine's mutable state static too? That would break the parallel tests and
  N4.

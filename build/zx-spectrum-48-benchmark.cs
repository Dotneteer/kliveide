// The frame benchmark of the ZX Spectrum 48K plan (N8): the time the machine takes for one frame at
// each clock multiplier of Machine › Speed, against the PAL frame's 19.97 ms. A multiplier keeps
// real time while its frames take less than that. The plan records the numbers this prints.
//
//   dotnet run -c Release build/zx-spectrum-48-benchmark.cs [tc2048 | tc2068 | ts2068]
//
// With a model's name it measures that Timex machine (ZX Spectrum clones plan, F1), whose picture has twice
// the pixels. The TS2068 makes 60 frames a second, so its real time is shorter than the PAL frame's.
//
// The machine boots the 48K ROM and runs its editor, which scans the keyboard every frame: the work
// of an idle machine, with the screen rendered and the beeper sampled at 48 kHz, as the IDE runs it.
//
// It also prints the bytes the frames allocate (performance plan, D5: none, once the JIT has warmed
// up) and the time to copy the finished picture out of the machine, as the machine thread's frame
// handover (MachineFrames.Publish) does after each frame.
//
// Last, it runs 1x frames paced at the PAL frame rate, sleeping between them as the machine thread
// does (performance plan, step 6a). A frame then takes 3-4 times as long as back to back: the
// processor clocks down while the thread sleeps. That, not the UI, is the app's frame time.
#:property PublishAot=false
#:project ../src/Klive.Emulation/Klive.Emulation.csproj

using System.Diagnostics;
using System.Globalization;
using Klive.Emulation;
using Klive.Emulation.Machines.Timex;
using Klive.Emulation.Machines.ZxSpectrum48;

const int WarmUpFrames = 200;
const int MeasuredFrames = 500;
const double PalFrameMs = 1000.0 / 50.08;

int[] multipliers = [1, 2, 4, 6, 8, 10, 12, 16, 20, 24];

TimexModel? timex = args is [var name] ? Enum.Parse<TimexModel>(name, ignoreCase: true) : null;
IMachine machine = timex is { } model ? new TimexMachine(model) : new ZxSpectrum48Machine();
machine.SetAudioSampleRate(48_000);
machine.HardReset();
// The boot clears and checks the RAM; the editor waits for a key after it.
for (var i = 0; i < 150; i++)
{
    machine.ExecuteFrame();
}

Console.WriteLine(string.Create(CultureInfo.InvariantCulture, $"{(timex is { } shown ? $"Timex {shown}" : "ZX Spectrum 48K")}, {Environment.ProcessorCount} cores, .NET {Environment.Version}"));
Console.WriteLine(string.Create(CultureInfo.InvariantCulture, $"PAL frame: {PalFrameMs:F2} ms"));
Console.WriteLine("multiplier   avg ms   worst ms   load   real time   bytes/frame");
var highest = 0;
foreach (var multiplier in multipliers)
{
    machine.TargetClockMultiplier = multiplier;
    for (var i = 0; i < WarmUpFrames; i++)
    {
        machine.ExecuteFrame();
    }

    var worst = 0.0;
    var allocated = GC.GetAllocatedBytesForCurrentThread();
    var total = Stopwatch.StartNew();
    for (var i = 0; i < MeasuredFrames; i++)
    {
        var start = Stopwatch.GetTimestamp();
        machine.ExecuteFrame();
        worst = Math.Max(worst, Stopwatch.GetElapsedTime(start).TotalMilliseconds);
    }
    var average = total.Elapsed.TotalMilliseconds / MeasuredFrames;
    var bytesPerFrame = (GC.GetAllocatedBytesForCurrentThread() - allocated) / (double)MeasuredFrames;
    var realTime = average < PalFrameMs;
    if (realTime)
    {
        highest = multiplier;
    }
    Console.WriteLine(string.Create(CultureInfo.InvariantCulture,
        $"{multiplier,10}x {average,8:F3} {worst,10:F3} {average / PalFrameMs,6:P0}   {(realTime ? "yes" : "no "),-9} {bytesPerFrame,11:F0}"));
}

// The frame handover's copy: the visible picture out of the machine's pixel buffer.
var picture = new uint[machine.ScreenWidth * machine.ScreenHeight];
for (var i = 0; i < WarmUpFrames; i++)
{
    machine.PixelBuffer.Slice(machine.PixelBufferStartOffset, picture.Length).CopyTo(picture);
}
var copyWorst = 0.0;
var copies = Stopwatch.StartNew();
for (var i = 0; i < MeasuredFrames; i++)
{
    var start = Stopwatch.GetTimestamp();
    machine.PixelBuffer.Slice(machine.PixelBufferStartOffset, picture.Length).CopyTo(picture);
    copyWorst = Math.Max(copyWorst, Stopwatch.GetElapsedTime(start).TotalMilliseconds);
}
Console.WriteLine(string.Create(CultureInfo.InvariantCulture,
    $"Picture copy ({machine.ScreenWidth} x {machine.ScreenHeight}): {copies.Elapsed.TotalMilliseconds / MeasuredFrames:F3} ms avg, {copyWorst:F3} ms worst"));
Console.WriteLine(string.Create(CultureInfo.InvariantCulture, $"Highest multiplier in real time: {highest}x"));

// 1x at the PAL frame rate: a sleep until 2 ms before each frame's time, then yields, as the app's
// SystemFrameClock waits.
const int PacedFrames = 250;
machine.TargetClockMultiplier = 1;
var paced = new double[PacedFrames];
var frameTicks = (long)(Stopwatch.Frequency * PalFrameMs / 1000);
var next = Stopwatch.GetTimestamp();
for (var i = 0; i < PacedFrames; i++)
{
    next += frameTicks;
    var sleep = (next - Stopwatch.GetTimestamp()) * 1000 / Stopwatch.Frequency - 2;
    if (sleep > 0)
    {
        Thread.Sleep((int)sleep);
    }
    while (Stopwatch.GetTimestamp() < next)
    {
        Thread.Yield();
    }
    var start = Stopwatch.GetTimestamp();
    machine.ExecuteFrame();
    paced[i] = Stopwatch.GetElapsedTime(start).TotalMilliseconds;
}
Console.WriteLine(string.Create(CultureInfo.InvariantCulture,
    $"1x paced at the frame rate: {paced.Average():F3} ms avg, {paced.Max():F3} ms worst"));

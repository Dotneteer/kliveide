// The frame benchmark of the ZX Spectrum +2A/+3 plan (F2), from the 128K's: the time the +2A takes
// for one frame at each clock multiplier of Machine › Speed, against its frame's 19.99 ms (70,908 T
// at 3,546,900 Hz). A multiplier keeps real time while its frames take less than that. The plan
// records the numbers this prints; compare them with build/zx-spectrum-128-benchmark.cs.
//
//   dotnet run -c Release build/zx-spectrum-p3-benchmark.cs
//
// The machine has no drive. It boots Amstrad's v4.1 ROMs to the start-up menu, which scans the
// keyboard every frame: the work of an idle machine, with the screen rendered and the beeper and the
// AY sampled at 48 kHz, as the IDE runs it. The AY clocks every 16 T whether it sounds or not, so its cost is in every frame.
//
// It also prints the bytes the frames allocate (none, once the JIT has warmed up), the time to copy
// the finished picture out of the machine, and 1x frames paced at the frame rate, sleeping between
// them as the machine thread does.
#:property PublishAot=false
#:project ../src/Klive.Emulation/Klive.Emulation.csproj

using System.Diagnostics;
using System.Globalization;
using Klive.Emulation.Machines.ZxSpectrumP3;

const int WarmUpFrames = 200;
const int MeasuredFrames = 500;
const double FrameMs = 70908 * 1000.0 / 3546900;

int[] multipliers = [1, 2, 4, 6, 8, 10, 12, 16, 20, 24];

var machine = new ZxSpectrumP3Machine();
machine.SetAudioSampleRate(48_000);
machine.HardReset();
// The boot clears and checks the RAM; the menu waits for a key after it.
for (var i = 0; i < 150; i++)
{
    machine.ExecuteFrame();
}

Console.WriteLine(string.Create(CultureInfo.InvariantCulture, $"ZX Spectrum +2A, {Environment.ProcessorCount} cores, .NET {Environment.Version}"));
Console.WriteLine(string.Create(CultureInfo.InvariantCulture, $"Frame: {FrameMs:F2} ms"));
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
    var realTime = average < FrameMs;
    if (realTime)
    {
        highest = multiplier;
    }
    Console.WriteLine(string.Create(CultureInfo.InvariantCulture,
        $"{multiplier,10}x {average,8:F3} {worst,10:F3} {average / FrameMs,6:P0}   {(realTime ? "yes" : "no "),-9} {bytesPerFrame,11:F0}"));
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

// 1x at the frame rate: a sleep until 2 ms before each frame's time, then yields, as the app's
// SystemFrameClock waits.
const int PacedFrames = 250;
machine.TargetClockMultiplier = 1;
var paced = new double[PacedFrames];
var frameTicks = (long)(Stopwatch.Frequency * FrameMs / 1000);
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

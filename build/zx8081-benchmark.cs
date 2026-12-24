// The frame benchmark of the ZX80 and ZX81 plan (F1): the time the machine takes for one frame at each clock
// multiplier of Machine › Speed, against a 50 Hz frame, as build/zx-spectrum-48-benchmark.cs does for the 48K.
// The plan records the numbers this prints.
//
//   dotnet run -c Release build/zx8081-benchmark.cs [zx80 | fast]
//
// It measures a ZX81 at its K cursor in SLOW mode: the ROM makes the picture with the Z80, and NMIs count the
// border's lines. With `zx80` it measures a ZX80; with `fast` a ZX81 in FAST mode, which has no NMIs.
#:property PublishAot=false
#:project ../src/Klive.Emulation/Klive.Emulation.csproj

using System.Diagnostics;
using System.Globalization;
using Klive.Emulation.Machines.Zx8081;

const int WarmUpFrames = 200;
const int MeasuredFrames = 500;

int[] multipliers = [1, 2, 4, 6, 8, 10, 12, 16, 20, 24];

var isZx80 = args is ["zx80"];
var isFast = args is ["fast"];
var machine = new Zx8081Machine(isZx80 ? Zx8081Model.Zx80() : Zx8081Model.Zx81());
var frameMs = 1000.0 * machine.TactsInFrame / machine.BaseClockFrequency;
machine.SetAudioSampleRate(48_000);
machine.HardReset();
for (var i = 0; i < 200; i++)
{
    machine.ExecuteFrame();
}
if (isFast)
{
    // FAST is SHIFT and F, then NEW LINE.
    Press(0, 8);
    Press(30);
}

var name = isZx80 ? "ZX80" : isFast ? "ZX81, FAST" : "ZX81, SLOW";
Console.WriteLine(string.Create(CultureInfo.InvariantCulture, $"{name}, {Environment.ProcessorCount} cores, .NET {Environment.Version}"));
Console.WriteLine(string.Create(CultureInfo.InvariantCulture, $"Frame: {frameMs:F2} ms"));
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
    var realTime = average < frameMs;
    if (realTime)
    {
        highest = multiplier;
    }
    Console.WriteLine(string.Create(CultureInfo.InvariantCulture,
        $"{multiplier,10}x {average,8:F3} {worst,10:F3} {average / frameMs,6:P0}   {(realTime ? "yes" : "no "),-9} {bytesPerFrame,11:F0}"));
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
var frameTicks = (long)(Stopwatch.Frequency * frameMs / 1000);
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

void Press(params int[] keys)
{
    foreach (var down in new[] { true, false })
    {
        foreach (var key in keys)
        {
            machine.SetKeyStatus(key, down);
        }
        for (var i = 0; i < 10; i++)
        {
            machine.ExecuteFrame();
        }
    }
}

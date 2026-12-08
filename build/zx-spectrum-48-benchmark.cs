// The frame benchmark of the ZX Spectrum 48K plan (N8): the time the machine takes for one frame at
// each clock multiplier of Machine › Speed, against the PAL frame's 19.97 ms. A multiplier keeps
// real time while its frames take less than that. The plan records the numbers this prints.
//
//   dotnet run -c Release build/zx-spectrum-48-benchmark.cs
//
// The machine boots the 48K ROM and runs its editor, which scans the keyboard every frame: the work
// of an idle machine, with the screen rendered and the beeper sampled at 48 kHz, as the IDE runs it.
#:property PublishAot=false
#:project ../src/Klive.Emulation/Klive.Emulation.csproj

using System.Diagnostics;
using System.Globalization;
using Klive.Emulation.Machines.ZxSpectrum48;

const int WarmUpFrames = 200;
const int MeasuredFrames = 500;
const double PalFrameMs = 1000.0 / 50.08;

int[] multipliers = [1, 2, 4, 6, 8, 10, 12, 16, 20, 24];

var machine = new ZxSpectrum48Machine();
machine.SetAudioSampleRate(48_000);
machine.HardReset();
// The boot clears and checks the RAM; the editor waits for a key after it.
for (var i = 0; i < 150; i++)
{
    machine.ExecuteFrame();
}

Console.WriteLine(string.Create(CultureInfo.InvariantCulture, $"ZX Spectrum 48K, {Environment.ProcessorCount} cores, .NET {Environment.Version}"));
Console.WriteLine(string.Create(CultureInfo.InvariantCulture, $"PAL frame: {PalFrameMs:F2} ms"));
Console.WriteLine("multiplier   avg ms   worst ms   load   real time");
var highest = 0;
foreach (var multiplier in multipliers)
{
    machine.TargetClockMultiplier = multiplier;
    for (var i = 0; i < WarmUpFrames; i++)
    {
        machine.ExecuteFrame();
    }

    var worst = 0.0;
    var total = Stopwatch.StartNew();
    for (var i = 0; i < MeasuredFrames; i++)
    {
        var start = Stopwatch.GetTimestamp();
        machine.ExecuteFrame();
        worst = Math.Max(worst, Stopwatch.GetElapsedTime(start).TotalMilliseconds);
    }
    var average = total.Elapsed.TotalMilliseconds / MeasuredFrames;
    var realTime = average < PalFrameMs;
    if (realTime)
    {
        highest = multiplier;
    }
    Console.WriteLine(string.Create(CultureInfo.InvariantCulture,
        $"{multiplier,10}x {average,8:F3} {worst,10:F3} {average / PalFrameMs,6:P0}   {(realTime ? "yes" : "no")}"));
}
Console.WriteLine(string.Create(CultureInfo.InvariantCulture, $"Highest multiplier in real time: {highest}x"));

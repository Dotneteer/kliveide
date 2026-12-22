// The frame benchmark of the ZX Spectrum +2A/+3 plan (F2), from the 128K's: the time the +2A takes
// for one frame at each clock multiplier of Machine › Speed, against its frame's 19.99 ms (70,908 T
// at 3,546,900 Hz). A multiplier keeps real time while its frames take less than that. The plan
// records the numbers this prints; compare them with build/zx-spectrum-128-benchmark.cs.
//
//   dotnet run -c Release build/zx-spectrum-p3-benchmark.cs
//   dotnet run -c Release build/zx-spectrum-p3-benchmark.cs -- disk
//
// With `disk` it is a +3 with two disks instead, and its program reads a sector of drive A: over and
// over, as fast as the controller gives the bytes: the most a disk can cost.
//
// Without `disk` the machine has no drive. It boots Amstrad's v4.1 ROMs to the start-up menu, which scans the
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
using Klive.Emulation.Media;

const int WarmUpFrames = 200;
const int MeasuredFrames = 500;
const double FrameMs = 70908 * 1000.0 / 3546900;

int[] multipliers = [1, 2, 4, 6, 8, 10, 12, 16, 20, 24];

var withDisk = args is ["disk"];
var machine = new ZxSpectrumP3Machine(new ZxSpectrumP3Model(ZxSpectrumP3RomSet.Amstrad41, withDisk ? 2 : 0));
machine.SetAudioSampleRate(48_000);
machine.HardReset();
// The boot clears and checks the RAM; the menu waits for a key after it.
for (var i = 0; i < 150; i++)
{
    machine.ExecuteFrame();
}

if (withDisk)
{
    var disk = DskFile.Read(BlankDisk.Create(BlankDiskType.SingleSided));
    machine.InsertDisk(0, disk, writeProtected: false);
    machine.InsertDisk(1, disk, writeProtected: false);
    byte[] program =
    [
        0xf3, 0x01, 0xfd, 0x1f, 0x3e, 0x0c, 0xed, 0x79, // DI: the motor on, by $1FFD
        0x2a, 0x00, 0xa0, 0x23, 0x22, 0x00, 0xa0, // again: count the command in ($A000)
        0x21, 0x00, 0x90, 0x1e, 0x09, // LD HL,$9000: LD E,9
        0x01, 0xfd, 0x2f, 0xed, 0x78, 0x87, 0x30, 0xfb, // send: until $2FFD's bit 7
        0x06, 0x3f, 0x7e, 0xed, 0x79, 0x23, 0x1d, 0x20, 0xef, // a byte of the command to $3FFD: JR NZ,send
        0x01, 0xfd, 0x2f, 0xed, 0x78, 0xcb, 0x67, 0x28, 0xda, // read: until the command ends (bit 4): JR Z,again
        0x87, 0x30, 0xf4, 0x06, 0x3f, 0xed, 0x78, 0x18, 0xee, // a byte from $3FFD: JR read
    ];
    byte[] readData = [0x46, 0, 0, 0, 1, 2, 1, 0x2a, 0xff];
    for (var i = 0; i < program.Length; i++)
    {
        machine.WriteMemory(0x8000 + i, program[i]);
    }
    for (var i = 0; i < readData.Length; i++)
    {
        machine.WriteMemory(0x9000 + i, readData[i]);
    }
    machine.Cpu.PC = 0x8000;
    // The motor reaches its speed.
    for (var i = 0; i < 60; i++)
    {
        machine.ExecuteFrame();
    }
    var before = Commands();
    for (var i = 0; i < 50; i++)
    {
        machine.ExecuteFrame();
    }
    Console.WriteLine(string.Create(CultureInfo.InvariantCulture, $"Sectors read a second at 1x: {(Commands() - before + 65536) % 65536}"));

    int Commands() => machine.ReadMemory(0xa000) | (machine.ReadMemory(0xa001) << 8);
}

Console.WriteLine(string.Create(CultureInfo.InvariantCulture, $"ZX Spectrum {(withDisk ? "+3, reading a disk" : "+2A")}, {Environment.ProcessorCount} cores, .NET {Environment.Version}"));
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

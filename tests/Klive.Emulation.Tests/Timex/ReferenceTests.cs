// The ZX Spectrum clones plan's Q1: the port runs the scenarios build/timex-reference.mjs recorded on
// the current Klive IDE's Timex core, and must give the same state after every frame and, for the boot,
// after each of the first 100,000 instructions. This checks the port, not the accuracy.

using System.IO.Compression;
using System.Runtime.InteropServices;
using System.Text.Json;
using Klive.Emulation.Machines.Timex;
using Klive.Emulation.Machines.ZxSpectrum48;
using Klive.Emulation.Media;
using Xunit;
using static Klive.Emulation.Tests.Timex.TimexTestHelpers;

namespace Klive.Emulation.Tests.Timex;

public class ReferenceTests
{
    private const int TracedInstructions = 100000;
    private const int InstructionRecord = (14 * 2) + 4 + 1;

    private static readonly string _referenceFolder = Path.Combine(AppContext.BaseDirectory, "Timex", "Reference");

    private static readonly JsonSerializerOptions _jsonOptions = new() { PropertyNameCaseInsensitive = true };

    [Theory]
    [InlineData("tc2048-boot")]
    [InlineData("tc2048-print")]
    [InlineData("tc2048-tape-fast")]
    [InlineData("tc2048-scld")]
    [InlineData("tc2048-scld-late")]
    [InlineData("tc2048-scld-4x")]
    [InlineData("ts2068-boot")]
    [InlineData("ts2068-exercise")]
    [InlineData("tc2068-exercise")]
    [InlineData("tc2068-exercise-late")]
    [InlineData("ts2068-exercise-4x")]
    [InlineData("ts2068-tape-exrom")]
    [InlineData("ts2068-tape-not-exrom")]
    public void Every_frame_matches_the_C_core(string scenarioName)
    {
        var scenario = LoadScenario(scenarioName);
        var machine = CreateMachine(scenario);

        for (var frame = 0; frame < scenario.Frames; frame++)
        {
            foreach (var key in scenario.Keys.Where(k => k.Frame == frame))
            {
                machine.SetKeyStatus(key.Key, key.Down);
            }
            if (scenario.Program is { } program && program.Frame == frame)
            {
                for (var i = 0; i < program.Bytes.Length; i++)
                {
                    machine.WriteMemory(program.Address + i, (byte)program.Bytes[i]);
                }
                machine.Cpu.PC = (ushort)program.Pc;
            }
            foreach (var write in scenario.Ports?.Where(p => p.Frame == frame) ?? [])
            {
                machine.WritePort(write.Port, (byte)write.Value);
            }
            machine.ExecuteFrame();

            var expected = scenario.Records[frame];
            var actual = Record(machine, frame);
            if (actual != expected)
            {
                Assert.Fail($"{scenarioName}: frame {frame} differs from the C core.\n" +
                    $"  C core: {expected}\n  port:   {actual}");
            }
        }
    }

    [Fact]
    public void The_boots_first_instructions_match_the_C_core()
    {
        var scenario = LoadScenario("tc2048-boot");
        var machine = CreateMachine(scenario);
        var expected = LoadInstructionTrace("tc2048-boot");
        var actual = new byte[InstructionRecord];

        for (var i = 0; i < TracedInstructions; i++)
        {
            machine.ExecuteInstruction();
            WriteInstructionRecord(machine, actual);
            for (var b = 0; b < InstructionRecord; b++)
            {
                if (actual[b] != expected[(b * TracedInstructions) + i])
                {
                    var expectedRecord = new byte[InstructionRecord];
                    for (var c = 0; c < InstructionRecord; c++)
                    {
                        expectedRecord[c] = expected[(c * TracedInstructions) + i];
                    }
                    Assert.Fail($"Instruction {i} differs from the C core.\n" +
                        $"  C core: {DescribeInstructionRecord(expectedRecord)}\n" +
                        $"  port:   {DescribeInstructionRecord(actual)}");
                }
            }
        }
    }

    private static TimexMachine CreateMachine(Scenario scenario)
    {
        var rom = ZxSpectrum48Machine.LoadRom();
        var machine = new TimexMachine(scenario.Exrom ? [.. rom, .. rom[..0x2000]] : rom, (TimexModel)scenario.Model)
        {
            LateTiming = scenario.LateTiming,
        };
        if (scenario.Cartridge is { } types)
        {
            machine.InsertCartridge(Dock(types, ChunkImage));
        }
        machine.HardReset();
        if (scenario.TapeInExrom)
        {
            machine.SetTapeRoutines(0x056c, 0x05b6, 0x05e2, 0x04c2, TimexChunkSource.Exrom);
        }
        for (var player = 0; player < scenario.Joysticks?.Length; player++)
        {
            machine.SetJoystick(player, (byte)scenario.Joysticks[player]);
        }
        machine.KempstonState = (byte)scenario.Kempston;
        machine.TargetClockMultiplier = scenario.Multiplier ?? 1;
        if (scenario.Tape is { } tape)
        {
            // The C core gets a TAP file's blocks with the ROM's timing, as the readers make them.
            var file = Path.Combine(SpectrumKit.KitSession.KitFolder, tape);
            machine.InsertTape(TapeFile.Read(File.ReadAllBytes(file)).Blocks);
            machine.FastLoad = scenario.FastLoad;
        }
        return machine;

        // As the script's chunkImage.
        byte[] ChunkImage(int chunk) =>
            chunk == 0 ? rom[..0x2000] : [.. Enumerable.Range(0, 0x2000).Select(i => (byte)((i * 7) + (chunk * 31)))];
    }

    private static FrameRecord Record(TimexMachine machine, int frame)
    {
        var cpu = machine.Cpu;
        return new FrameRecord(
            frame, cpu.PC, cpu.SP, cpu.AF, cpu.BC, cpu.DE, cpu.HL,
            cpu.AFAlt, cpu.BCAlt, cpu.DEAlt, cpu.HLAlt, cpu.IX, cpu.IY, cpu.IR, cpu.WZ,
            cpu.Iff1, cpu.Iff2, cpu.InterruptMode, cpu.Halted,
            (uint)machine.Tacts, (uint)machine.Frames, machine.BorderColor,
            machine.PortFf, machine.InterruptsRaised,
            Fnv1a(machine.Memory),
            Fnv1a(MemoryMarshal.AsBytes(machine.PixelBuffer)),
            machine.AudioSampleCount,
            Fnv1a(MemoryMarshal.AsBytes(machine.AudioSamples)))
        {
            PortF4 = machine.Model == TimexModel.Tc2048 ? null : machine.PortF4,
            AyOutput = machine.Model == TimexModel.Tc2048 ? null : machine.AyCurrentOutput,
            View = machine.Model == TimexModel.Tc2048 ? null : Fnv1a(CpuView(machine)),
        };
    }

    private static byte[] CpuView(TimexMachine machine)
    {
        var view = new byte[0x10000];
        for (var i = 0; i < view.Length; i++)
        {
            view[i] = machine.ReadMemory(i);
        }
        return view;
    }

    private static void WriteInstructionRecord(TimexMachine machine, Span<byte> record)
    {
        var cpu = machine.Cpu;
        ReadOnlySpan<ushort> words =
            [cpu.PC, cpu.SP, cpu.AF, cpu.BC, cpu.DE, cpu.HL, cpu.AFAlt, cpu.BCAlt, cpu.DEAlt, cpu.HLAlt,
             cpu.IX, cpu.IY, cpu.IR, cpu.WZ];
        for (var i = 0; i < words.Length; i++)
        {
            record[i * 2] = (byte)words[i];
            record[(i * 2) + 1] = (byte)(words[i] >> 8);
        }
        BitConverter.TryWriteBytes(record[28..32], (uint)machine.Tacts);
        record[32] = (byte)((cpu.Iff1 ? 1 : 0) | (cpu.Iff2 ? 2 : 0) | (cpu.InterruptMode << 2) | (cpu.Halted ? 16 : 0));
    }

    private static string DescribeInstructionRecord(byte[] r)
    {
        string[] names = ["PC", "SP", "AF", "BC", "DE", "HL", "AF'", "BC'", "DE'", "HL'", "IX", "IY", "IR", "WZ"];
        var parts = names.Select((name, i) => $"{name}={r[i * 2] | (r[(i * 2) + 1] << 8):X4}").ToList();
        parts.Add($"tacts={BitConverter.ToUInt32(r, 28)}");
        parts.Add($"flags={r[32]:X2}");
        return string.Join(' ', parts);
    }

    private static uint Fnv1a(ReadOnlySpan<byte> bytes)
    {
        var hash = 0x811c9dc5u;
        foreach (var b in bytes)
        {
            hash = (hash ^ b) * 0x01000193u;
        }
        return hash;
    }

    private static Scenario LoadScenario(string name) =>
        JsonSerializer.Deserialize<Scenario>(File.ReadAllText(Path.Combine(_referenceFolder, $"{name}.json")), _jsonOptions)
        ?? throw new InvalidDataException(name);

    private static byte[] LoadInstructionTrace(string name)
    {
        using var file = File.OpenRead(Path.Combine(_referenceFolder, $"{name}.instructions.bin.gz"));
        using var gzip = new GZipStream(file, CompressionMode.Decompress);
        using var bytes = new MemoryStream();
        gzip.CopyTo(bytes);
        return bytes.ToArray();
    }

    private sealed record Scenario(
        string Name, int Frames, KeyEvent[] Keys, FrameRecord[] Records, string? Tape, bool FastLoad,
        bool LateTiming, int Kempston, int? Multiplier, ProgramCode? Program,
        int Model, bool Exrom, bool TapeInExrom, int[]? Cartridge, int[]? Joysticks, PortWrite[]? Ports);

    private sealed record PortWrite(int Frame, int Port, int Value);

    private sealed record ProgramCode(int Frame, int Address, int Pc, int[] Bytes);

    private sealed record KeyEvent(int Frame, int Key, bool Down);

    private sealed record FrameRecord(
        int Frame, int Pc, int Sp, int Af, int Bc, int De, int Hl,
        int AfAlt, int BcAlt, int DeAlt, int HlAlt, int Ix, int Iy, int Ir, int Wz,
        bool Iff1, bool Iff2, int Im, bool Halted,
        uint Tacts, uint Frames, int Border, int PortFf, long Interrupts, uint Memory, uint Pixels, int AudioSamples, uint Audio)
    {
        /* The 2068s' */
        public int? PortF4 { get; init; }

        public int? AyOutput { get; init; }

        public uint? View { get; init; }
    }
}

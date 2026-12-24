// The ZX80 and ZX81 plan's Q1: the port runs the scenarios build/zx8081-reference.mjs recorded on the
// current Klive IDE's ZX80/ZX81 core, and must give the same state after every frame and, for the boots,
// after each of the first 100,000 instructions. This checks the port, not the accuracy.

using System.IO.Compression;
using System.Runtime.InteropServices;
using System.Text.Json;
using Klive.Emulation.Machines.Zx8081;
using Xunit;

namespace Klive.Emulation.Tests.Zx8081;

public class ReferenceTests
{
    private const int TracedInstructions = 100000;
    private const int InstructionRecord = (14 * 2) + 4 + 1;

    private static readonly string _referenceFolder = Path.Combine(AppContext.BaseDirectory, "Zx8081", "Reference");

    private static readonly JsonSerializerOptions _jsonOptions = new() { PropertyNameCaseInsensitive = true };

    [Theory]
    [InlineData("zx81-boot")]
    [InlineData("zx81-1k-boot")]
    [InlineData("zx81-64k-boot")]
    [InlineData("zx81-ntsc-boot")]
    [InlineData("zx81-4x-boot")]
    [InlineData("zx81-program")]
    [InlineData("zx81-fast-mode")]
    [InlineData("zx81-tape-fast")]
    [InlineData("zx81-tape-real")]
    [InlineData("zx81-machine-code")]
    [InlineData("zx81-save-fast")]
    [InlineData("zx81-save-real")]
    [InlineData("zx80-boot")]
    [InlineData("zx80-1k-boot")]
    [InlineData("zx80-8krom-boot")]
    [InlineData("zx80-program")]
    [InlineData("zx80-tape-fast")]
    [InlineData("zx80-tape-real")]
    [InlineData("zx80-8krom-tape")]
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

    [Theory]
    [InlineData("zx81-boot")]
    [InlineData("zx80-boot")]
    public void The_boots_first_instructions_match_the_C_core(string scenarioName)
    {
        var machine = CreateMachine(LoadScenario(scenarioName));
        var expected = Unzip($"{scenarioName}.instructions.bin.gz");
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

    private static Zx8081Machine CreateMachine(Scenario scenario)
    {
        var machine = new Zx8081Machine(scenario.Model) { TargetClockMultiplier = scenario.Multiplier ?? 1 };
        machine.HardReset();
        machine.FastLoad = scenario.FastLoad;
        if (scenario.Tape is { } tape)
        {
            machine.InsertTape(Zx8081Session.Program(tape).ToTape());
        }
        return machine;
    }

    private static FrameRecord Record(Zx8081Machine machine, int frame)
    {
        var cpu = machine.Cpu;
        return new FrameRecord(
            frame, cpu.PC, cpu.SP, cpu.AF, cpu.BC, cpu.DE, cpu.HL,
            cpu.AFAlt, cpu.BCAlt, cpu.DEAlt, cpu.HLAlt, cpu.IX, cpu.IY, cpu.IR, cpu.WZ,
            cpu.Iff1, cpu.Iff2, cpu.InterruptMode, cpu.Halted,
            (uint)machine.Tacts, (uint)machine.Frames,
            machine.Hcounter, machine.LineCounter, machine.TvFrames, machine.LastFrameLines,
            Fnv1a(machine.Ram),
            Fnv1a(MemoryMarshal.AsBytes(machine.PixelBuffer)),
            machine.TapeFastPosition, machine.TapePulsePosition,
            machine.TapeSavedRevision,
            machine.TapeSavedRevision == 0 ? 0 : Fnv1a([.. machine.TapeSavedBlocks[0], .. machine.TapeSavedBlocks[1]]));
    }

    private static void WriteInstructionRecord(Zx8081Machine machine, Span<byte> record)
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
        JsonSerializer.Deserialize<Scenario>(Unzip($"{name}.json.gz"), _jsonOptions) ?? throw new InvalidDataException(name);

    private static byte[] Unzip(string name)
    {
        using var file = File.OpenRead(Path.Combine(_referenceFolder, name));
        using var gzip = new GZipStream(file, CompressionMode.Decompress);
        using var bytes = new MemoryStream();
        gzip.CopyTo(bytes);
        return bytes.ToArray();
    }

    private sealed record Scenario(
        string Name, int Frames, Zx8081Model Model, KeyEvent[] Keys, FrameRecord[] Records, string? Tape, bool FastLoad, int? Multiplier);

    private sealed record KeyEvent(int Frame, int Key, bool Down);

    private sealed record FrameRecord(
        int Frame, int Pc, int Sp, int Af, int Bc, int De, int Hl,
        int AfAlt, int BcAlt, int DeAlt, int HlAlt, int Ix, int Iy, int Ir, int Wz,
        bool Iff1, bool Iff2, int Im, bool Halted,
        uint Tacts, uint Frames, int Hcounter, int Line, long TvFrames, int TvLines,
        uint Memory, uint Pixels, int TapeFast, int TapePulse, int Saves, uint Saved);
}

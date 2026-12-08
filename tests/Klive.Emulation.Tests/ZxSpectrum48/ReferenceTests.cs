// The ZX Spectrum 48K plan's Q4: the port runs the scenarios build/sp48-reference.mjs recorded on
// the current Klive IDE's C core, and must give the same state after every frame and, for the boot,
// after each of the first 100,000 instructions. This checks the port, not the accuracy (Q3).

using System.IO.Compression;
using System.Runtime.InteropServices;
using System.Text.Json;
using Klive.Emulation.Machines.ZxSpectrum48;
using Klive.Emulation.Media;
using Xunit;

namespace Klive.Emulation.Tests.ZxSpectrum48;

public class ReferenceTests
{
    private const int TracedInstructions = 100000;
    private const int InstructionRecord = (14 * 2) + 4 + 1;

    private static readonly string _referenceFolder = Path.Combine(AppContext.BaseDirectory, "ZxSpectrum48", "Reference");

    private static readonly JsonSerializerOptions _jsonOptions = new() { PropertyNameCaseInsensitive = true };

    [Theory]
    [InlineData("boot-pal48")]
    [InlineData("boot-ntsc48")]
    [InlineData("boot-pal16")]
    [InlineData("boot-pal48-late")]
    [InlineData("basic-print")]
    [InlineData("tape-fast")]
    [InlineData("tape-real")]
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

    [Fact]
    public void The_boots_first_instructions_match_the_C_core()
    {
        var scenario = LoadScenario("boot-pal48");
        var machine = CreateMachine(scenario);
        var expected = LoadInstructionTrace("boot-pal48");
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

    private static ZxSpectrum48Machine CreateMachine(Scenario scenario)
    {
        var model = Enum.Parse<ZxSpectrum48Model>(scenario.Model);
        var machine = new ZxSpectrum48Machine(model) { LateTiming = scenario.LateTiming };
        machine.HardReset(model);
        if (scenario.Tape is { } tape)
        {
            // The C core gets a TAP file's blocks with the ROM's timing, as the readers make them.
            var file = Path.Combine(SpectrumKit.KitSession.KitFolder, tape);
            machine.InsertTape(TapeFile.Read(File.ReadAllBytes(file)).Blocks);
            machine.FastLoad = scenario.FastLoad;
        }
        return machine;
    }

    private static FrameRecord Record(ZxSpectrum48Machine machine, int frame)
    {
        var cpu = machine.Cpu;
        return new FrameRecord(
            frame, cpu.PC, cpu.SP, cpu.AF, cpu.BC, cpu.DE, cpu.HL,
            cpu.AFAlt, cpu.BCAlt, cpu.DEAlt, cpu.HLAlt, cpu.IX, cpu.IY, cpu.IR, cpu.WZ,
            cpu.Iff1, cpu.Iff2, cpu.InterruptMode, cpu.Halted,
            (uint)machine.Tacts, (uint)machine.Frames, machine.BorderColor,
            Fnv1a(machine.Memory),
            Fnv1a(MemoryMarshal.AsBytes(machine.PixelBuffer)),
            machine.AudioSampleCount,
            Fnv1a(MemoryMarshal.AsBytes(machine.AudioSamples)));
    }

    private static void WriteInstructionRecord(ZxSpectrum48Machine machine, Span<byte> record)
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
        string Name, string Model, bool LateTiming, int Frames, KeyEvent[] Keys, FrameRecord[] Records, string? Tape, bool FastLoad);

    private sealed record KeyEvent(int Frame, int Key, bool Down);

    private sealed record FrameRecord(
        int Frame, int Pc, int Sp, int Af, int Bc, int De, int Hl,
        int AfAlt, int BcAlt, int DeAlt, int HlAlt, int Ix, int Iy, int Ir, int Wz,
        bool Iff1, bool Iff2, int Im, bool Halted,
        uint Tacts, uint Frames, int Border, uint Memory, uint Pixels, int AudioSamples, uint Audio);
}

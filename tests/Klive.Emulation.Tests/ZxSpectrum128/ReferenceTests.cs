// The ZX Spectrum 128K plan's Q2: the port runs the scenarios build/sp128-reference.mjs recorded on
// the current Klive IDE's C core, and must give the same state after every frame and, for the boot,
// after each of the first 100,000 instructions. This checks the port, not the accuracy (Q3). The
// Pentagon's and the Scorpion's scenarios are the ZX Spectrum clones plan's Q1.

using System.IO.Compression;
using System.Runtime.InteropServices;
using System.Text.Json;
using Klive.Emulation.Machines.ZxSpectrum128;
using Klive.Emulation.Media;
using Xunit;

namespace Klive.Emulation.Tests.ZxSpectrum128;

public class ReferenceTests
{
    private const int TracedInstructions = 100000;
    private const int InstructionRecord = (14 * 2) + 4 + 1;
    private const int BankSize = 0x4000;

    private static readonly string _referenceFolder = Path.Combine(AppContext.BaseDirectory, "ZxSpectrum128", "Reference");

    private static readonly JsonSerializerOptions _jsonOptions = new() { PropertyNameCaseInsensitive = true };

    [Theory]
    [InlineData("boot")]
    [InlineData("boot-late")]
    [InlineData("basic128-print")]
    [InlineData("basic48-print")]
    [InlineData("timing-exercise")]
    [InlineData("tape-fast")]
    [InlineData("tape-real")]
    [InlineData("pentagon-boot")]
    [InlineData("pentagon-timing-exercise")]
    [InlineData("pentagon-timing-exercise-late")]
    [InlineData("pentagon-tape-fast")]
    [InlineData("pentagon-tape-real")]
    [InlineData("pentagon-beta128-reads")]
    [InlineData("scorpion-boot")]
    [InlineData("scorpion-timing-exercise")]
    [InlineData("scorpion-paging")]
    [InlineData("scorpion-tape-fast")]
    [InlineData("scorpion-tape-real")]
    [InlineData("scorpion-beta128-reads")]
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
                machine.InitCode([.. program.Bytes.Select(b => (byte)b)], program.Address);
                machine.Cpu.PC = (ushort)program.Pc;
            }
            machine.ExecuteFrame();

            var expected = scenario.Records[frame].ToString();
            var actual = Record(machine, frame).ToString();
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
        var scenario = LoadScenario("boot");
        var machine = CreateMachine(scenario);
        var expected = LoadInstructionTrace("boot");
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

    private static ZxSpectrum128Machine CreateMachine(Scenario scenario)
    {
        var model = scenario.Pentagon ? ZxSpectrum128Model.Pentagon128
            : scenario.Scorpion ? ZxSpectrum128Model.ScorpionZs256
            : ZxSpectrum128Model.Sinclair128;
        var machine = new ZxSpectrum128Machine(model) { LateTiming = scenario.LateTiming };
        if (scenario.Beta128 is { } beta)
        {
            var rom = new byte[BankSize];
            beta.Bytes.Select(b => (byte)b).ToArray().CopyTo(rom, beta.Address);
            machine.SetTrdosRom(rom);
            machine.InsertBetaDisk(0, BetaDisk.Bytes(beta.Cylinders), beta.Cylinders, beta.Sides);
        }
        machine.HardReset();
        if (scenario.Tape is { } tape)
        {
            // The 128K's reset takes the tape out, so it goes in after, as in the script.
            var file = Path.Combine(SpectrumKit.KitSession.KitFolder, tape);
            machine.InsertTape(TapeFile.Read(File.ReadAllBytes(file)).Blocks);
            machine.FastLoad = scenario.FastLoad;
        }
        return machine;
    }

    private static FrameRecord Record(ZxSpectrum128Machine machine, int frame)
    {
        var cpu = machine.Cpu;
        var banks = new uint[machine.RamBanks];
        var bank = new byte[BankSize];
        for (var b = 0; b < banks.Length; b++)
        {
            for (var i = 0; i < BankSize; i++)
            {
                bank[i] = machine.ReadRamBank(b, i);
            }
            banks[b] = Fnv1a(bank);
        }
        var picture = machine.PixelBuffer.Slice(machine.PixelBufferStartOffset, machine.ScreenWidth * machine.ScreenHeight);
        return new FrameRecord(
            frame, cpu.PC, cpu.SP, cpu.AF, cpu.BC, cpu.DE, cpu.HL,
            cpu.AFAlt, cpu.BCAlt, cpu.DEAlt, cpu.HLAlt, cpu.IX, cpu.IY, cpu.IR, cpu.WZ,
            cpu.Iff1, cpu.Iff2, cpu.InterruptMode, cpu.Halted,
            (uint)machine.Tacts, (uint)machine.Frames, machine.BorderColor,
            machine.Port7ffd, machine.Port1ffd, machine.SelectedRom, machine.SelectedBank, machine.PagingEnabled, machine.UseShadowScreen,
            banks,
            Fnv1a(MemoryMarshal.AsBytes(picture)),
            machine.AudioSamples.Length / 2,
            Fnv1a(MemoryMarshal.AsBytes(machine.AudioSamples)));
    }

    private static void WriteInstructionRecord(ZxSpectrum128Machine machine, Span<byte> record)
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
        string Name, bool Pentagon, bool Scorpion, bool LateTiming, int Frames, KeyEvent[] Keys, FrameRecord[] Records, string? Tape, bool FastLoad,
        Program? Program, BetaInterface? Beta128);

    private sealed record KeyEvent(int Frame, int Key, bool Down);

    /* Code the script writes before a frame, and where it sets the PC */
    private sealed record Program(int Frame, int Address, int Pc, int[] Bytes);

    /* A Beta 128: the code in its ROM, and the disk in drive A: */
    private sealed record BetaInterface(int Address, int[] Bytes, int Cylinders, int Sides);

    private sealed record FrameRecord(
        int Frame, int Pc, int Sp, int Af, int Bc, int De, int Hl,
        int AfAlt, int BcAlt, int DeAlt, int HlAlt, int Ix, int Iy, int Ir, int Wz,
        bool Iff1, bool Iff2, int Im, bool Halted,
        uint Tacts, uint Frames, int Border,
        int Port7ffd, int Port1ffd, int SelectedRom, int SelectedBank, bool PagingEnabled, bool ShadowScreen,
        uint[] Banks, uint Pixels, int AudioSamples, uint Audio)
    {
        /* The record with the banks' checksums, which the generated ToString shows only as a type */
        public override string ToString() =>
            $"frame={Frame} PC={Pc:X4} SP={Sp:X4} AF={Af:X4} BC={Bc:X4} DE={De:X4} HL={Hl:X4} " +
            $"AF'={AfAlt:X4} BC'={BcAlt:X4} DE'={DeAlt:X4} HL'={HlAlt:X4} IX={Ix:X4} IY={Iy:X4} IR={Ir:X4} WZ={Wz:X4} " +
            $"iff1={Iff1} iff2={Iff2} im={Im} halted={Halted} tacts={Tacts} frames={Frames} border={Border} " +
            $"7ffd={Port7ffd:X2} 1ffd={Port1ffd:X2} rom={SelectedRom} bank={SelectedBank} paging={PagingEnabled} shadow={ShadowScreen} " +
            $"banks=[{string.Join(',', Banks.Select(b => b.ToString("X8", System.Globalization.CultureInfo.InvariantCulture)))}] pixels={Pixels:X8} " +
            $"audioSamples={AudioSamples} audio={Audio:X8}";
    }
}

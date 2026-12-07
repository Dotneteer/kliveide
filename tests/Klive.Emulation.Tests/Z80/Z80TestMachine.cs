// Ported from the current Klive IDE's test/wasm/z80/test-z80.ts, commit f0f84414ca (ZX Spectrum
// 48K plan, Q1): the machine the Z80 tests run their code on, with the wrapper's per-cycle capture
// of port, Next register and step-out events.

using System.Globalization;
using Klive.Emulation.Z80;
using Xunit;

namespace Klive.Emulation.Tests.Z80;

/// <summary>How long <see cref="Z80TestMachine.Run"/> runs.</summary>
internal enum RunMode
{
    /// <summary>Not a mode to run in: <see cref="Z80TestMachine.Run"/> refuses it.</summary>
    Normal,

    /// <summary>One CPU cycle, which may be only a prefix.</summary>
    OneCycle,

    /// <summary>One whole instruction, its prefixes included.</summary>
    OneInstruction,

    /// <summary>Until a HALT.</summary>
    UntilHalt,

    /// <summary>Until PC passes the injected code.</summary>
    UntilEnd,
}

/// <summary>A port or Next register access.</summary>
internal sealed record IoOp(ushort Address, byte Value, bool IsOutput);

/// <summary>A 64K Z80 machine to inject code into, run and check.</summary>
internal sealed class Z80TestMachine
{
    private RegisterSnapshot _registersBeforeRun;
    private byte[] _memoryBeforeRun = [];

    public Z80TestMachine(RunMode runMode = RunMode.Normal, bool allowExtendedInstructions = false)
    {
        RunMode = runMode;
        AllowExtendedInstructions = allowExtendedInstructions;
        Cpu = new Z80Cpu<TestBus>(new TestBus(Memory));

        // The test build's CPU starts from WebAssembly's zeroed memory and a soft reset, which
        // keeps these registers.
        Cpu.BC = Cpu.DE = Cpu.HL = 0;
        Cpu.BCAlt = Cpu.DEAlt = Cpu.HLAlt = 0;
        Cpu.IX = Cpu.IY = 0;
        ResetCpu();
    }

    public RunMode RunMode { get; }

    public bool AllowExtendedInstructions { get; }

    public Z80Cpu<TestBus> Cpu { get; }

    public byte[] Memory { get; } = new byte[0x10000];

    public int CodeEndsAt { get; private set; }

    public List<IoOp> IoAccessLog { get; } = [];

    public List<IoOp> TbBlueAccessLog { get; } = [];

    public List<byte> IoInputSequence { get; } = [];

    public int IoReadCount { get; private set; }

    /// <summary>The return addresses of the RSTs and the taken CALLs the wrapper saw.</summary>
    public List<ushort> StepOutStack { get; } = [];

    /// <summary>A CPU with no machine, for the register tests.</summary>
    public static Z80Cpu<TestBus> NewCpu() => new(new TestBus(new byte[0x10000]));

    /// <summary>The reset button (<c>reset</c>): the general registers keep their values.</summary>
    public void ResetCpu()
    {
        Cpu.SoftReset();
        ResetWrapperState();
    }

    /// <summary>Power-on (<c>hardReset</c>).</summary>
    public void HardResetCpu()
    {
        Cpu.Reset();
        ResetWrapperState();
    }

    /// <summary>Puts the code at <paramref name="codeAddress"/>, clears the memory after it, resets the CPU and sets PC.</summary>
    public void InitCode(byte[]? programCode = null, int codeAddress = 0, int startAddress = 0)
    {
        if (programCode != null)
        {
            foreach (var op in programCode)
            {
                Memory[codeAddress++ & 0xffff] = op;
            }
            CodeEndsAt = codeAddress;
            while (codeAddress < 0xffff)
            {
                Memory[codeAddress++] = 0;
            }
        }

        ResetCpu();
        Cpu.PC = (ushort)startAddress;
    }

    /// <summary>Runs the code by <see cref="RunMode"/>.</summary>
    public void Run()
    {
        _registersBeforeRun = new RegisterSnapshot(Cpu);
        _memoryBeforeRun = (byte[])Memory.Clone();
        var stopped = false;
        while (!stopped)
        {
            ExecuteCpuCycle();
            stopped = RunMode switch
            {
                RunMode.OneCycle => true,
                RunMode.OneInstruction => Cpu.Prefix == Z80Prefix.None,
                RunMode.UntilHalt => Cpu.Halted,
                RunMode.UntilEnd => Cpu.PC >= CodeEndsAt,
                _ => throw new InvalidOperationException("Invalid RunMode detected."),
            };
        }
    }

    /// <summary>One CPU cycle, with the wrapper's capture of its events.</summary>
    public void ExecuteCpuCycle()
    {
        Cpu.ClearBusEvents();
        var pcBefore = Cpu.PC;
        var opCodeBefore = Memory[pcBefore];
        Cpu.PortReadValue = IoReadCount >= IoInputSequence.Count ? (byte)0 : IoInputSequence[IoReadCount];
        Cpu.ExecuteCpuCycle();
        CaptureStepOutEvent(pcBefore, opCodeBefore);
        CapturePortEvent();
        CaptureTbBlueEvent();
    }

    /// <summary>
    /// Fails if a register other than PC, WZ, R and the ones in <paramref name="except"/> (a comma
    /// list; a pair also names its halves, a half its pair) changed in <see cref="Run"/>.
    /// </summary>
    public void ShouldKeepRegisters(string? except = null)
    {
        var before = _registersBeforeRun;
        var after = new RegisterSnapshot(Cpu);
        var exclude = (except?.Split(',') ?? []).Select(r => r.Trim().ToUpperInvariant()).ToHashSet();
        var differs = new List<string>();

        void Check(string name, int a, int b, params string[] names)
        {
            if (a != b && !names.Any(exclude.Contains))
            {
                differs.Add(name);
            }
        }

        Check("AF'", before.AFAlt, after.AFAlt, "AF'");
        Check("BC'", before.BCAlt, after.BCAlt, "BC'");
        Check("DE'", before.DEAlt, after.DEAlt, "DE'");
        Check("HL'", before.HLAlt, after.HLAlt, "HL'");
        Check("AF", before.AF, after.AF, "AF", "A", "F");
        Check("BC", before.BC, after.BC, "BC", "B", "C");
        Check("DE", before.DE, after.DE, "DE", "D", "E");
        Check("HL", before.HL, after.HL, "HL", "H", "L");
        Check("SP", before.SP, after.SP, "SP");
        Check("IX", before.IX, after.IX, "IX");
        Check("IY", before.IY, after.IY, "IY");
        Check("A", before.AF >> 8, after.AF >> 8, "A", "AF");
        Check("F", before.AF & 0xff, after.AF & 0xff, "F", "AF");
        Check("B", before.BC >> 8, after.BC >> 8, "B", "BC");
        Check("C", before.BC & 0xff, after.BC & 0xff, "C", "BC");
        Check("D", before.DE >> 8, after.DE >> 8, "D", "DE");
        Check("E", before.DE & 0xff, after.DE & 0xff, "E", "DE");
        Check("H", before.HL >> 8, after.HL >> 8, "H", "HL");
        Check("L", before.HL & 0xff, after.HL & 0xff, "L", "HL");
        Assert.True(
            differs.Count == 0,
            "The following registers are expected to remain intact, but their values have been changed: "
                + string.Join(", ", differs));
    }

    /// <summary>
    /// Fails if memory below SP (all of it when SP is 0) changed in <see cref="Run"/>, except the
    /// hexadecimal addresses and ranges in <paramref name="except"/> ("1000,2000-2001").
    /// </summary>
    public void ShouldKeepMemory(string? except = null)
    {
        const int MaxDeviations = 10;
        var ranges = new List<(int Lower, int Upper)>();
        foreach (var range in except?.Split(',') ?? [])
        {
            var blocks = range.Split('-');
            var lower = 0xffff;
            var upper = 0xffff;
            if (int.TryParse(blocks[0].Trim(), NumberStyles.HexNumber, CultureInfo.InvariantCulture, out var start))
            {
                lower = upper = start;
            }
            if (blocks.Length >= 2
                && int.TryParse(blocks[1].Trim(), NumberStyles.HexNumber, CultureInfo.InvariantCulture, out var end))
            {
                upper = end;
            }
            ranges.Add((lower, upper));
        }

        var deviations = new List<int>();
        var upperBound = Cpu.SP == 0 ? 0x10000 : Cpu.SP;
        for (var address = 0; address < upperBound; address++)
        {
            if (Memory[address] == _memoryBeforeRun[address]
                || ranges.Any(r => address >= r.Lower && address <= r.Upper))
            {
                continue;
            }
            deviations.Add(address);
            if (deviations.Count >= MaxDeviations)
            {
                break;
            }
        }
        Assert.True(
            deviations.Count == 0,
            "The following memory locations are expected to remain intact, but their values have been changed: "
                + string.Join(", ", deviations.Select(d => d.ToString("x", CultureInfo.InvariantCulture))));
    }

    public void ShouldKeepSFlag() => ShouldKeepFlag("S", Z80Flags.S);

    public void ShouldKeepZFlag() => ShouldKeepFlag("Z", Z80Flags.Z);

    public void ShouldKeepNFlag() => ShouldKeepFlag("N", Z80Flags.N);

    public void ShouldKeepPVFlag() => ShouldKeepFlag("PV", Z80Flags.PV);

    public void ShouldKeepHFlag() => ShouldKeepFlag("H", Z80Flags.H);

    public void ShouldKeepCFlag() => ShouldKeepFlag("C", Z80Flags.C);

    private void ShouldKeepFlag(string name, int mask)
    {
        var before = (_registersBeforeRun.AF & mask) != 0;
        var after = (Cpu.F & mask) != 0;
        Assert.True(before == after, $"{name} flag expected to keep its value, but it changed from {before} to {after}");
    }

    private void ResetWrapperState()
    {
        Cpu.Z80NMode = AllowExtendedInstructions;
        StepOutStack.Clear();
    }

    private void CaptureStepOutEvent(ushort pcBefore, byte opCodeBefore)
    {
        if ((opCodeBefore & 0xc7) == 0xc7)
        {
            StepOutStack.Add((ushort)(pcBefore + 1));
            return;
        }
        if ((opCodeBefore == 0xcd || (opCodeBefore & 0xc7) == 0xc4) && Cpu.PC != (ushort)(pcBefore + 3))
        {
            StepOutStack.Add((ushort)(pcBefore + 3));
        }
    }

    private void CapturePortEvent()
    {
        var address = Cpu.LastPortAddress;
        var value = Cpu.LastPortValue;
        var isWrite = Cpu.LastPortIsWrite;
        if (address == 0 && value == 0 && !isWrite)
        {
            return;
        }
        if (!isWrite)
        {
            IoReadCount++;
        }
        IoAccessLog.Add(new IoOp(address, value, isWrite));
    }

    private void CaptureTbBlueEvent()
    {
        if (Cpu.LastTbBlueIsWrite)
        {
            TbBlueAccessLog.Add(new IoOp(Cpu.LastTbBlueAddress, Cpu.LastTbBlueValue, true));
        }
    }

    private readonly record struct RegisterSnapshot(
        ushort AF, ushort BC, ushort DE, ushort HL,
        ushort AFAlt, ushort BCAlt, ushort DEAlt, ushort HLAlt,
        ushort IX, ushort IY, ushort SP)
    {
        public RegisterSnapshot(Z80Core cpu)
            : this(cpu.AF, cpu.BC, cpu.DE, cpu.HL, cpu.AFAlt, cpu.BCAlt, cpu.DEAlt, cpu.HLAlt, cpu.IX, cpu.IY, cpu.SP)
        {
        }
    }
}

/// <summary>The test wrapper's flag and snooze queries, on the CPU as the tests call them.</summary>
internal static class Z80TestExtensions
{
    public static bool IsSFlagSet(this Z80Core cpu) => (cpu.F & Z80Flags.S) != 0;

    public static bool IsZFlagSet(this Z80Core cpu) => (cpu.F & Z80Flags.Z) != 0;

    public static bool IsR5FlagSet(this Z80Core cpu) => (cpu.F & Z80Flags.R5) != 0;

    public static bool IsHFlagSet(this Z80Core cpu) => (cpu.F & Z80Flags.H) != 0;

    public static bool IsR3FlagSet(this Z80Core cpu) => (cpu.F & Z80Flags.R3) != 0;

    public static bool IsPvFlagSet(this Z80Core cpu) => (cpu.F & Z80Flags.PV) != 0;

    public static bool IsNFlagSet(this Z80Core cpu) => (cpu.F & Z80Flags.N) != 0;

    public static bool IsCFlagSet(this Z80Core cpu) => (cpu.F & Z80Flags.C) != 0;
}

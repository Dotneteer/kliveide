// Ported from the current Klive IDE's test/wasm/zxSpectrum/wasm-contention.test.ts, commit
// f0f84414ca (ZX Spectrum 48K plan, Q2): the 48K's cases.

using Klive.Emulation.Machines.ZxSpectrum48;
using Xunit;

namespace Klive.Emulation.Tests.ZxSpectrum48;

public class ContentionTests
{
    private const byte Delay = 6;
    private const int StartTact = 100;
    private const int ContentionRange = 200;

    [Fact]
    public void Delays_only_the_contended_4000_7fff_memory_range()
    {
        var machine = Sp48TestHelpers.Create();

        ExpectAddressDelay(machine, 0x4000, Delay);
        ExpectAddressDelay(machine, 0x8000, 0);
    }

    [Fact]
    public void Applies_IO_contention_only_for_contended_odd_ports()
    {
        var machine = Sp48TestHelpers.Create();

        ExpectOutInstructionContention(machine, 0x40, 0xff, 4 + 3 + (4 * Delay) + 4, 4 * Delay);
        ExpectOutInstructionContention(machine, 0x80, 0xff, 4 + 3 + 4, 0);
    }

    [Fact]
    public void HALT_applies_contention_at_4000_but_not_8000()
    {
        var contended = Sp48TestHelpers.Create();
        ExpectInstructionContention(contended, [0x76], 0x4000, 0, 0, Delay + 4, Delay);
        Assert.True(contended.Cpu.Halted);

        PrepCpuContention(contended);
        contended.Cpu.PC = 0x4000;
        var before = contended.Tacts;
        contended.ExecuteInstruction();
        Assert.Equal(Delay + 4, contended.Tacts - before);
        Assert.Equal(Delay, contended.TotalContentionDelaySinceStart);

        var nonContended = Sp48TestHelpers.Create();
        ExpectInstructionContention(nonContended, [0x76], 0x8000, 0, 0, 4, 0);
        Assert.True(nonContended.Cpu.Halted);
    }

    // An opcode fetch is pc:4: the ULA halts the CPU only on an M-cycle's first T-state, so the
    // refresh with IR in contended memory is not delayed.
    [Fact]
    public void The_M1_refresh_is_not_contended_by_the_IR_address()
    {
        ExpectInstructionContention(Sp48TestHelpers.Create(), [0x00], 0x8000, 0, 0x4000, 4, 0);
        ExpectInstructionContention(Sp48TestHelpers.Create(), [0x00], 0x8000, 0, 0, 4, 0);
        ExpectInstructionContention(Sp48TestHelpers.Create(), [0x00], 0x4000, 0, 0x4000, 4 + Delay, Delay);
    }

    [Fact]
    public void Keeps_the_contention_counters_since_the_start_and_since_the_pause()
    {
        var machine = Sp48TestHelpers.Create();

        var afterStart = RunFramesUntilContention(machine);
        Assert.True(afterStart > 0);
        Assert.Equal(afterStart, machine.TotalContentionDelaySinceStart);
        Assert.Equal(afterStart, machine.ContentionDelaySincePause);

        // A new run restarts the "since pause" counter without disturbing the total.
        machine.ResetContentionDelaySincePause();
        Assert.Equal(0, machine.ContentionDelaySincePause);
        Assert.Equal(afterStart, machine.TotalContentionDelaySinceStart);

        var afterResume = RunFramesUntilContention(machine, afterStart);
        Assert.Equal(afterResume, machine.TotalContentionDelaySinceStart);
        Assert.Equal(afterResume - afterStart, machine.ContentionDelaySincePause);
    }

    [Fact]
    public void The_contention_counters_include_only_real_IO_delays()
    {
        var machine = Sp48TestHelpers.Create();

        ExpectOutInstructionContention(machine, 0x80, 0xff, 4 + 3 + 4, 0);
        ExpectOutInstructionContention(machine, 0x40, 0xff, 4 + 3 + (4 * Delay) + 4, 4 * Delay);
    }

    private static long RunFramesUntilContention(ZxSpectrum48Machine machine, long from = 0)
    {
        for (var i = 0; i < 32; i++)
        {
            machine.ExecuteFrame();
            var total = machine.TotalContentionDelaySinceStart;
            if (total > from)
            {
                return total;
            }
        }
        throw new InvalidOperationException("The machine did not accumulate any contention delay.");
    }

    private static void ExpectAddressDelay(ZxSpectrum48Machine machine, int address, int expectedDelay)
    {
        PrepCpuContention(machine);
        machine.DelayAddressBusAccess(address);
        Assert.Equal(expectedDelay, machine.TotalContentionDelaySinceStart);
    }

    private static void ExpectOutInstructionContention(
        ZxSpectrum48Machine machine, int accumulator, byte operand, int expectedTacts, int expectedDelay) =>
        ExpectInstructionContention(machine, [0xd3, operand], 0x8000, accumulator << 8, 0, expectedTacts, expectedDelay);

    private static void ExpectInstructionContention(
        ZxSpectrum48Machine machine, byte[] code, int startAddress, int af, int ir, int expectedTacts, int expectedDelay)
    {
        machine.InitCode(code, startAddress);
        PrepCpuContention(machine);
        machine.Cpu.PC = (ushort)startAddress;
        machine.Cpu.SP = 0xffff;
        machine.Cpu.AF = (ushort)af;
        machine.Cpu.IR = (ushort)ir;
        var before = machine.Tacts;
        machine.ExecuteInstruction();
        Assert.Equal(expectedTacts, machine.Tacts - before);
        Assert.Equal(expectedDelay, machine.TotalContentionDelaySinceStart);
    }

    private static void PrepCpuContention(ZxSpectrum48Machine machine)
    {
        machine.SetContentionRange(StartTact, ContentionRange, Delay);
        machine.SetTacts(StartTact);
        machine.ResetContentionCounters();
    }
}

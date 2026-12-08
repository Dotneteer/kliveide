// Ported from the current Klive IDE's test/wasm/zxSpectrum/wasm-contention.test.ts, commit
// f0f84414ca (ZX Spectrum 128K plan, Q1): the 128K's cases.

using Klive.Emulation.Machines.ZxSpectrum128;
using Xunit;

namespace Klive.Emulation.Tests.ZxSpectrum128;

public class ContentionTests
{
    private const byte Delay = 6;
    private const int StartTact = 100;
    private const int ContentionRange = 200;

    [Fact]
    public void Delays_4000_and_the_top_slot_only_with_an_odd_bank()
    {
        var machine = Sp128TestHelpers.Create();

        ExpectAddressDelay(machine, 0x4000, Delay);
        ExpectAddressDelay(machine, 0x8000, 0);
        ExpectAddressDelay(machine, 0x0000, 0);

        machine.WritePort(0x7ffd, 0x03);
        ExpectAddressDelay(machine, 0xc000, Delay);

        machine.WritePort(0x7ffd, 0x04);
        ExpectAddressDelay(machine, 0xc000, 0);
    }

    [Fact]
    public void Applies_IO_contention_for_4000_ports_and_C000_ports_with_an_odd_bank()
    {
        var machine = Sp128TestHelpers.Create();

        machine.WritePort(0x7ffd, 0x03);
        ExpectOutInstructionContention(machine, 0xc0, 0xff, 4 + 3 + (4 * Delay) + 4, 4 * Delay);

        machine.WritePort(0x7ffd, 0x00);
        ExpectOutInstructionContention(machine, 0xc0, 0xff, 4 + 3 + 4, 0);

        ExpectOutInstructionContention(machine, 0x40, 0xff, 4 + 3 + (4 * Delay) + 4, 4 * Delay);
    }

    // An opcode fetch is pc:4: the ULA halts the CPU only on an M-cycle's first T-state, so the
    // refresh with IR in contended memory is not delayed.
    [Fact]
    public void The_M1_refresh_is_not_contended_by_the_IR_address()
    {
        ExpectInstructionContention(Sp128TestHelpers.Create(), [0x00], 0x8000, 0, 0x4000, 4, 0);
        ExpectInstructionContention(Sp128TestHelpers.Create(), [0x00], 0x4000, 0, 0x4000, 4 + Delay, Delay);
    }

    [Fact]
    public void Keeps_the_contention_counters_since_the_start_and_since_the_pause()
    {
        var machine = Sp128TestHelpers.Create();

        var afterStart = RunFramesUntilContention(machine);
        Assert.True(afterStart > 0);
        Assert.Equal(afterStart, machine.TotalContentionDelaySinceStart);
        Assert.Equal(afterStart, machine.ContentionDelaySincePause);

        machine.ResetContentionDelaySincePause();
        Assert.Equal(0, machine.ContentionDelaySincePause);

        var afterResume = RunFramesUntilContention(machine, afterStart);
        Assert.Equal(afterResume, machine.TotalContentionDelaySinceStart);
        Assert.Equal(afterResume - afterStart, machine.ContentionDelaySincePause);
    }

    [Fact]
    public void The_contention_pattern_runs_from_6_down_to_0()
    {
        var machine = Sp128TestHelpers.Create();
        var first = Enumerable.Range(0, machine.TactsInFrame).First(tact => machine.GetContentionValue(tact) != 0);

        // The 128K's first contended T-state (the 48K's is 14,335)
        Assert.Equal(14361, first);
        Assert.Equal(new byte[] { 6, 5, 4, 3, 2, 1, 0, 0 }, Enumerable.Range(first, 8).Select(t => machine.GetContentionValue(t)));
    }

    private static long RunFramesUntilContention(ZxSpectrum128Machine machine, long from = 0)
    {
        // The real ROMs: their boot writes to the screen, which is contended.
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

    private static void ExpectAddressDelay(ZxSpectrum128Machine machine, int address, int expectedDelay)
    {
        PrepCpuContention(machine);
        machine.DelayAddressBusAccess(address);
        Assert.Equal(expectedDelay, machine.TotalContentionDelaySinceStart);
    }

    private static void ExpectOutInstructionContention(
        ZxSpectrum128Machine machine, int accumulator, byte operand, int expectedTacts, int expectedDelay) =>
        ExpectInstructionContention(machine, [0xd3, operand], 0x8000, accumulator << 8, 0, expectedTacts, expectedDelay);

    private static void ExpectInstructionContention(
        ZxSpectrum128Machine machine, byte[] code, int startAddress, int af, int ir, int expectedTacts, int expectedDelay)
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

    private static void PrepCpuContention(ZxSpectrum128Machine machine)
    {
        machine.SetContentionRange(StartTact, ContentionRange, Delay);
        machine.SetTacts(StartTact);
        machine.ResetContentionCounters();
    }
}

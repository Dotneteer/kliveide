// Ported from the current Klive IDE's test/wasm/zxSpectrum/wasm-contention.test.ts, commit
// 9189b86a72 (ZX Spectrum +2A/+3 plan, Q1): the +3E's cases, and the gate array's own table and the
// all-RAM layouts from spp3e.c.

using Klive.Emulation.Machines.ZxSpectrumP3;
using Xunit;

namespace Klive.Emulation.Tests.ZxSpectrumP3;

public class ContentionTests
{
    private const byte Delay = 6;
    private const int StartTact = 100;
    private const int ContentionRange = 200;

    [Fact]
    public void Delays_reads_of_the_top_slot_with_banks_4_to_7_and_no_internal_cycle()
    {
        var machine = SpP3TestHelpers.Create();
        byte[] loadFromC000 = [0x3a, 0x00, 0xc0];

        for (var bank = 0; bank < 8; bank++)
        {
            machine.WritePort(0x7ffd, (byte)bank);
            var delay = bank >= 4 ? Delay : 0;
            ExpectInstructionContention(machine, loadFromC000, 0x8000, 0, 0, 13 + delay, delay);
        }

        // INC BC: the refresh and two internal cycles, with I in contended memory
        ExpectInstructionContention(machine, [0x03], 0x8000, 0, 0x4000, 6, 0);
    }

    [Fact]
    public void Applies_no_IO_contention()
    {
        var machine = SpP3TestHelpers.Create();

        machine.WritePort(0x7ffd, 0x05);
        ExpectInstructionContention(machine, [0xd3, 0xff], 0x8000, 0xc000, 0, 4 + 3 + 4, 0);
        ExpectInstructionContention(machine, [0xd3, 0xfe], 0x8000, 0x4000, 0, 4 + 3 + 4, 0);
        ExpectInstructionContention(machine, [0xd3, 0xfe], 0x8000, 0x0000, 0, 4 + 3 + 4, 0);
    }

    [Theory]
    [InlineData(0x01, new[] { false, false, false, false })]
    [InlineData(0x03, new[] { true, true, true, true })]
    [InlineData(0x05, new[] { true, true, true, false })]
    [InlineData(0x07, new[] { true, true, true, false })]
    public void The_all_RAM_layouts_have_their_own_contended_slots(byte port1ffd, bool[] contended)
    {
        var machine = SpP3TestHelpers.Create();
        // The normal mode's bank must not count in an all-RAM layout.
        machine.WritePort(0x7ffd, 0x07);
        machine.WritePort(0x1ffd, port1ffd);

        for (var slot = 0; slot < 4; slot++)
        {
            var delay = contended[slot] ? Delay : 0;
            ExpectInstructionContention(machine, [0x00], (slot << 14) + 0x2000, 0, 0, 4 + delay, delay);
        }
    }

    /* Per line 1, 0, then 7 to 0 sixteen times (WoS 128K reference, "+2A/+3") */
    [Fact]
    public void The_contention_table_is_the_gate_array_s()
    {
        var machine = SpP3TestHelpers.Create();
        var line = new List<byte> { 1, 0 };
        for (var group = 0; group < 16; group++)
        {
            line.AddRange([7, 6, 5, 4, 3, 2, 1, 0]);
        }

        var expected = new byte[machine.TactsInFrame];
        for (var displayLine = 0; displayLine < 192; displayLine++)
        {
            // The first 7 is at 14,364, so the line's 1 is at 14,362.
            line.CopyTo(expected, 14362 + (displayLine * 228));
        }

        Assert.Equal(expected, Enumerable.Range(0, machine.TactsInFrame).Select(machine.GetContentionValue));
    }

    [Fact]
    public void Keeps_the_contention_counters_since_the_start_and_since_the_pause()
    {
        // JP $4000, where NOPs are fetched from contended memory
        var machine = SpP3TestHelpers.Create(SpP3TestHelpers.TestRom(0xf3, 0xc3, 0x00, 0x40));

        machine.ExecuteFrame();
        var afterStart = machine.TotalContentionDelaySinceStart;
        Assert.True(afterStart > 0);
        Assert.Equal(afterStart, machine.ContentionDelaySincePause);

        machine.ResetContentionDelaySincePause();
        machine.Cpu.PC = 0x4000;
        machine.ExecuteFrame();
        Assert.True(machine.ContentionDelaySincePause > 0);
        Assert.Equal(machine.TotalContentionDelaySinceStart - afterStart, machine.ContentionDelaySincePause);
    }

    private static void ExpectInstructionContention(
        ZxSpectrumP3Machine machine, byte[] code, int startAddress, int af, int ir, int expectedTacts, int expectedDelay)
    {
        machine.InitCode(code, startAddress);
        for (var i = 0; i < ContentionRange; i++)
        {
            machine.SetContentionValue(StartTact + i, Delay);
        }
        machine.SetTacts(StartTact);
        machine.ResetContentionCounters();
        machine.Cpu.PC = (ushort)startAddress;
        machine.Cpu.SP = 0xffff;
        machine.Cpu.AF = (ushort)af;
        machine.Cpu.IR = (ushort)ir;

        machine.ExecuteInstruction();

        Assert.Equal(expectedTacts, machine.Tacts - StartTact);
        Assert.Equal(expectedDelay, machine.TotalContentionDelaySinceStart);
    }
}

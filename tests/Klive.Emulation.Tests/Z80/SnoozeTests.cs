// Ported from the current Klive IDE's test/wasm/z80/snooze.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Xunit;

namespace Klive.Emulation.Tests.Z80;

/*
 * The CPU snooze state the Cambridge Z88's Blink uses: reading the keyboard with INT.KWAIT set and
 * no key down stops the CPU clock until a key, an RTC event or the flap wakes it.
 *
 * The CPU only carries the flag. The machine's frame loop runs `SnoozeCycle()` (16 tacts, no
 * instruction) instead of `ExecuteCpuCycle()` while `Snoozed` is set, and wakes the CPU by clearing it.
 */
// Z80 snooze
public class SnoozeTests
{
    [Fact]
    public void A_new_CPU_is_not_snoozed()
    {
        var m = new Z80TestMachine(RunMode.OneInstruction);
        Assert.False(m.Cpu.Snoozed);
    }

    [Fact]
    public void SnoozeCpu_and_awakeCpu_set_and_clear_the_snooze()
    {
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.Cpu.Snoozed = true;
        Assert.True(m.Cpu.Snoozed);
        m.Cpu.Snoozed = true;
        Assert.True(m.Cpu.Snoozed);
        m.Cpu.Snoozed = false;
        Assert.False(m.Cpu.Snoozed);
        m.Cpu.Snoozed = false;
        Assert.False(m.Cpu.Snoozed);
    }

    [Fact]
    public void OnSnooze_passes_16_tacts_and_executes_nothing()
    {
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0x3e,
      0x42 // LD A,42H
        ]);
        m.Cpu.Snoozed = true;
        var pc = m.Cpu.PC;
        var af = m.Cpu.AF;
        var tacts = m.Cpu.Tacts;

        m.Cpu.SnoozeCycle();
        m.Cpu.SnoozeCycle();

        Assert.Equal(tacts + 32, m.Cpu.Tacts);
        Assert.Equal(pc, m.Cpu.PC);
        Assert.Equal(af, m.Cpu.AF);
        Assert.True(m.Cpu.Snoozed);
    }

    [Fact]
    public void The_CPU_neither_checks_nor_clears_the_snooze_when_it_executes_an_instruction()
    {
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0x3e,
      0x42 // LD A,42H
        ]);
        m.Cpu.Snoozed = true;

        m.Run();

        Assert.Equal(0x42, m.Cpu.A);
        Assert.Equal(0x0002, m.Cpu.PC);
        Assert.Equal(7, m.Cpu.Tacts);
        Assert.True(m.Cpu.Snoozed);
    }

    [Fact]
    public void Reset_clears_the_snooze()
    {
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.Cpu.Snoozed = true;
        m.ResetCpu();
        Assert.False(m.Cpu.Snoozed);
    }
}

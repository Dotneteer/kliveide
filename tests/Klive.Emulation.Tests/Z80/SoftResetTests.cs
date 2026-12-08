// Ported from the current Klive IDE's test/wasm/z80/soft-reset.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Xunit;

namespace Klive.Emulation.Tests.Z80;

/*
 * The two resets of the CPU. `SoftReset()` is the reset button: like a real Z80, it leaves BC, DE, HL,
 * their alternates, IX and IY alone. `Reset()` is power-on: it sets them too.
 */
// Z80 reset and hard reset
public class SoftResetTests
{
    private static Z80TestMachine Prepared()
    {
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0x3e,
      0x42 // LD A,42H
        ]);
        m.Run();
        m.Cpu.BC = 0x1234;
        m.Cpu.DE = 0x2345;
        m.Cpu.HL = 0x3456;
        m.Cpu.BCAlt = 0x4567;
        m.Cpu.DEAlt = 0x5678;
        m.Cpu.HLAlt = 0x6789;
        m.Cpu.IX = 0x789a;
        m.Cpu.IY = 0x89ab;
        m.Cpu.AFAlt = 0x1111;
        m.Cpu.SP = 0x8000;
        m.Cpu.IR = 0x3f22;
        m.Cpu.WZ = 0x4444;
        m.Cpu.InterruptMode = 1;
        m.Cpu.Iff1 = true;
        m.Cpu.Iff2 = true;
        return m;
    }

    [Fact]
    public void Reset_keeps_BC_DE_HL_their_alternates_IX_and_IY()
    {
        var m = Prepared();
        m.ResetCpu();
        Assert.Equal(0x1234, m.Cpu.BC);
        Assert.Equal(0x2345, m.Cpu.DE);
        Assert.Equal(0x3456, m.Cpu.HL);
        Assert.Equal(0x4567, m.Cpu.BCAlt);
        Assert.Equal(0x5678, m.Cpu.DEAlt);
        Assert.Equal(0x6789, m.Cpu.HLAlt);
        Assert.Equal(0x789a, m.Cpu.IX);
        Assert.Equal(0x89ab, m.Cpu.IY);
    }

    [Fact]
    public void Reset_sets_AF_AF_IR_PC_SP_WZ_the_interrupt_state_and_the_tacts()
    {
        var m = Prepared();
        m.ResetCpu();
        Assert.Equal(0xffff, m.Cpu.AF);
        Assert.Equal(0xffff, m.Cpu.AFAlt);
        Assert.Equal(0x0000, m.Cpu.IR);
        Assert.Equal(0x0000, m.Cpu.PC);
        Assert.Equal(0xffff, m.Cpu.SP);
        Assert.Equal(0x0000, m.Cpu.WZ);
        Assert.Equal(0, m.Cpu.InterruptMode);
        Assert.False(m.Cpu.Iff1);
        Assert.False(m.Cpu.Iff2);
        Assert.Equal(0, m.Cpu.Tacts);
    }

    [Fact]
    public void Hard_reset_sets_the_general_registers_too()
    {
        var m = Prepared();
        m.HardResetCpu();
        Assert.Equal(0xffff, m.Cpu.AF);
        Assert.Equal(0x0000, m.Cpu.BC);
        Assert.Equal(0x0000, m.Cpu.DE);
        Assert.Equal(0x0000, m.Cpu.HL);
        Assert.Equal(0xffff, m.Cpu.AFAlt);
        Assert.Equal(0xffff, m.Cpu.BCAlt);
        Assert.Equal(0xffff, m.Cpu.DEAlt);
        Assert.Equal(0xffff, m.Cpu.HLAlt);
        Assert.Equal(0x0000, m.Cpu.IX);
        Assert.Equal(0x0000, m.Cpu.IY);
        Assert.Equal(0x0000, m.Cpu.PC);
        Assert.Equal(0xffff, m.Cpu.SP);
        Assert.Equal(0, m.Cpu.InterruptMode);
        Assert.False(m.Cpu.Iff1);
    }
}

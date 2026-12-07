// Ported from the current Klive IDE's test/wasm/z80/interrupts.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Klive.Emulation.Z80;
using Xunit;

namespace Klive.Emulation.Tests.Z80;

/*
 * Unit tests for INT/NMI implementation fixes (D2–D5).
 *
 * D2 – LD A,I / LD A,R parity-flag quirk: PV is cleared to 0 when an interrupt
 *      fires on the instruction boundary immediately after LD A,I or LD A,R.
 *
 * D3-D5 tested the TypeScript Z80 interpreter's hooks; it was removed on 2026-11-28 (the WASM core,
 * `src/emu/z80/wasm/z80.c`, is the only Z80).
 */

// ---------------------------------------------------------------------------
// D2 – LD A,I / LD A,R parity quirk  (uses Z80TestMachine to execute real ops)
// ---------------------------------------------------------------------------

// INT/NMI fixes – D2 (LD A,I/R PV quirk)
public class InterruptsTests
{
    [Fact]
    public void D2_INT_after_LD_A_I_IFF2_1_INT_on_the_next_boundary_clears_PV()
    {
        // --- Arrange: run LD A,I so afterLdAIR is set
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([0xed, 0x57], 0, 0); // LD A,I at 0x0000
        m.Cpu.SP = 0x8000;
        m.Cpu.I = 0x20;
        m.Cpu.Iff1 = true;
        m.Cpu.Iff2 = true; // IFF2=1 → LD A,I sets PV=1
        m.Cpu.InterruptMode = 1; // IM1 → RST $38

        // --- Act: execute LD A,I
        m.Run();
        Assert.NotEqual(0, m.Cpu.F & Z80Flags.PV);

        // --- Trigger INT on the very next CPU cycle
        m.Cpu.SigInt = true;
        m.ExecuteCpuCycle();

        // --- Assert: PV cleared by the quirk
        Assert.Equal(0, m.Cpu.F & Z80Flags.PV);
    }

    [Fact]
    public void D2_NMI_after_LD_A_R_IFF2_1_NMI_on_the_next_boundary_clears_PV()
    {
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([0xed, 0x5f], 0, 0); // LD A,R at 0x0000
        m.Cpu.SP = 0x8000;
        m.Cpu.Iff2 = true; // IFF2=1 → LD A,R sets PV=1

        m.Run();
        Assert.NotEqual(0, m.Cpu.F & Z80Flags.PV);

        m.Cpu.SigNmi = true;
        m.ExecuteCpuCycle();

        Assert.Equal(0, m.Cpu.F & Z80Flags.PV);
    }

    [Fact]
    public void D2_INT_after_LD_A_I_IFF2_0_INT_does_not_change_PV()
    {
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([0xed, 0x57], 0, 0);
        m.Cpu.SP = 0x8000;
        m.Cpu.I = 0x20;
        m.Cpu.Iff1 = true;
        m.Cpu.Iff2 = false; // IFF2=0 → LD A,I sets PV=0
        m.Cpu.InterruptMode = 1;

        m.Run();
        // PV should be 0 after LD A,I with IFF2=0
        Assert.Equal(0, m.Cpu.F & Z80Flags.PV);

        m.Cpu.SigInt = true;
        m.ExecuteCpuCycle();

        // Still 0; the quirk clears PV but it was already 0 – verify no crash
        Assert.Equal(0, m.Cpu.F & Z80Flags.PV);
    }

    [Fact]
    public void D2_no_quirk_INT_after_NOP_does_NOT_clear_PV()
    {
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([0x00], 0, 0); // NOP at 0x0000
        m.Cpu.SP = 0x8000;
        m.Cpu.F |= Z80Flags.PV; // manually set PV
        m.Cpu.Iff1 = true;
        m.Cpu.InterruptMode = 1;

        m.Run(); // execute NOP

        m.Cpu.SigInt = true;
        m.ExecuteCpuCycle(); // take INT without the quirk

        Assert.NotEqual(0, m.Cpu.F & Z80Flags.PV);
    }

    [Fact]
    public void D2_no_quirk_NMI_NMI_after_NOP_does_NOT_clear_PV()
    {
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([0x00], 0, 0);
        m.Cpu.SP = 0x8000;
        m.Cpu.F |= Z80Flags.PV;

        m.Run();

        m.Cpu.SigNmi = true;
        m.ExecuteCpuCycle();

        Assert.NotEqual(0, m.Cpu.F & Z80Flags.PV);
    }

    [Fact]
    public void D2_consumed_second_INT_after_LD_A_I_does_NOT_repeat_the_quirk()
    {
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([0xed, 0x57], 0, 0);
        m.Cpu.SP = 0x8000;
        m.Cpu.I = 0x20;
        m.Cpu.Iff1 = true;
        m.Cpu.Iff2 = true;
        m.Cpu.InterruptMode = 1;

        m.Run(); // LD A,I → afterLdAIR = true, PV = 1

        // First INT: quirk fires, PV → 0, afterLdAIR consumed
        m.Cpu.SigInt = true;
        m.ExecuteCpuCycle();
        Assert.Equal(0, m.Cpu.F & Z80Flags.PV);

        // Set PV and re-enable interrupts for a second INT
        m.Cpu.F |= Z80Flags.PV;
        m.Cpu.Iff1 = true;
        m.Cpu.SigInt = true;
        m.ExecuteCpuCycle(); // second INT — afterLdAIR already consumed

        // PV must NOT be cleared this time (quirk was consumed by the first INT)
        Assert.NotEqual(0, m.Cpu.F & Z80Flags.PV);
    }
}

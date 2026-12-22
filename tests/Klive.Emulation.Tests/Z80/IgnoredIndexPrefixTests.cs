// Ported from the current Klive IDE's test/wasm/z80/ignored-index-prefix.test.ts, commit 39eb6d58b4
// (ZX Spectrum 48K plan, Q1).

using Klive.Emulation.Z80;
using Xunit;

namespace Klive.Emulation.Tests.Z80;

/*
 * A DD or FD prefix before an ED instruction has no effect: ED cancels it, and the ED instruction
 * runs with HL, never with IX or IY. The ignored prefix costs its own M1 cycle (4 T-states, R + 1),
 * and no interrupt is accepted before the ED instruction ends.
 *
 * Sources: Sean Young, "The Undocumented Z80 Documented", 3.2 and 3.7; "If either DD or FD precedes
 * ED, the former will be ignored" (Z80undoc.txt).
 */
// Z80: DD/FD before an ED instruction is ignored
public class IgnoredIndexPrefixTests
{
    private static Z80TestMachine Run(
        byte[] code, Action<Z80TestMachine>? setup = null, RunMode mode = RunMode.OneInstruction)
    {
        var m = new Z80TestMachine(mode);
        m.InitCode(code);
        m.Cpu.A = 0x01;
        m.Cpu.R = 0x00;
        m.Cpu.BC = 0x0203;
        m.Cpu.DE = 0x1111;
        m.Cpu.HL = 0x4444;
        m.Cpu.IX = 0x5555;
        m.Cpu.IY = 0x6666;
        setup?.Invoke(m);
        m.Run();
        return m;
    }

    public static TheoryData<byte[], int, int> NegCases => new()
    {
        { [0xdd, 0xed, 0x44], 12, 3 },
        { [0xfd, 0xed, 0x44], 12, 3 },
        { [0xdd, 0xfd, 0xed, 0x44], 16, 4 },
    };

    [Theory]
    [MemberData(nameof(NegCases))]
    public void Prefixed_ED_44_is_NEG(byte[] code, int tacts, int r)
    {
        var cpu = Run(code).Cpu;

        Assert.Equal(0xff, cpu.A);
        Assert.Equal(0x0203, cpu.BC);
        Assert.Equal(0x4444, cpu.HL);
        Assert.NotEqual(0, cpu.F & Z80Flags.C);
        Assert.NotEqual(0, cpu.F & Z80Flags.N);
        Assert.Equal(code.Length, cpu.PC);
        Assert.Equal(tacts, cpu.Tacts);
        Assert.Equal(r, cpu.R);
    }

    [Theory]
    [InlineData(0xdd)]
    [InlineData(0xfd)]
    public void Prefixed_ED_52_is_SBC_HL_DE_and_IX_and_IY_keep_their_values(byte prefix)
    {
        var cpu = Run([prefix, 0xed, 0x52], m => m.Cpu.F &= 0xfe).Cpu;

        Assert.Equal(0x3333, cpu.HL);
        Assert.Equal(0x5555, cpu.IX);
        Assert.Equal(0x6666, cpu.IY);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(19, cpu.Tacts);
    }

    [Fact]
    public void DD_ED_B0_is_LDIR_with_HL_and_DE_and_its_repeated_rounds_restart_at_ED()
    {
        var m = Run(
            [0xdd, 0xed, 0xb0],
            t =>
            {
                t.Cpu.BC = 0x0003;
                t.Cpu.HL = 0x1001;
                t.Cpu.DE = 0x1000;
                t.Memory[0x1001] = 0xa5;
                t.Memory[0x1002] = 0xa6;
                t.Memory[0x1003] = 0xa7;
            },
            RunMode.UntilEnd);

        Assert.Equal([0xa5, 0xa6, 0xa7], m.Memory[0x1000..0x1003]);
        Assert.Equal(0x0000, m.Cpu.BC);
        Assert.Equal(0x1004, m.Cpu.HL);
        Assert.Equal(0x1003, m.Cpu.DE);
        Assert.Equal(0x5555, m.Cpu.IX);
        Assert.Equal(0x0003, m.Cpu.PC);
        // --- 4 for the prefix, once; then LDIR's own 21 + 21 + 16
        Assert.Equal(4 + 21 + 21 + 16, m.Cpu.Tacts);
        Assert.Equal(1 + 3 * 2, m.Cpu.R);
    }

    [Fact]
    public void DD_ED_B0_leaves_PC_at_the_ED_byte_between_rounds()
    {
        var cpu = Run([0xdd, 0xed, 0xb0], t =>
        {
            t.Cpu.BC = 0x0002;
            t.Cpu.HL = 0x1001;
            t.Cpu.DE = 0x1000;
        }).Cpu;

        Assert.Equal(0x0001, cpu.PC);
        Assert.Equal(25, cpu.Tacts);
    }

    [Fact]
    public void DD_ED_00_does_nothing()
    {
        var cpu = Run([0xdd, 0xed, 0x00], m => m.Cpu.F = 0x00).Cpu;

        Assert.Equal(0x0100, cpu.AF);
        Assert.Equal(0x0203, cpu.BC);
        Assert.Equal(0x1111, cpu.DE);
        Assert.Equal(0x4444, cpu.HL);
        Assert.Equal(0x5555, cpu.IX);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(12, cpu.Tacts);
        Assert.Equal(3, cpu.R);
    }

    [Theory]
    [InlineData(false, 0x0038)]
    [InlineData(true, 0x0066)]
    public void Interrupt_raised_after_the_DD_of_DD_ED_44_is_accepted_only_after_NEG(bool nmi, int handler)
    {
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([0xdd, 0xed, 0x44]);
        var cpu = m.Cpu;
        cpu.A = 0x01;
        cpu.BC = 0x0203;
        cpu.SP = 0x8000;
        cpu.Iff1 = cpu.Iff2 = true;
        cpu.InterruptMode = 1;

        cpu.ExecuteCpuCycle(); // --- DD
        if (nmi)
        {
            cpu.SigNmi = true;
        }
        else
        {
            cpu.SigInt = true;
        }
        cpu.ExecuteCpuCycle(); // --- ED
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(0x8000, cpu.SP);
        cpu.ExecuteCpuCycle(); // --- 44
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(0x8000, cpu.SP);
        Assert.Equal(0xff, cpu.A);
        Assert.Equal(0x0203, cpu.BC);

        cpu.ExecuteCpuCycle(); // --- The acknowledge
        Assert.Equal(0x7ffe, cpu.SP);
        Assert.Equal(0x0003, m.Memory[0x7ffe] | (m.Memory[0x7fff] << 8));
        Assert.Equal(handler, cpu.PC);
    }

    // --- The other DD/FD sequences are unchanged

    [Fact]
    public void DD_7E_d_is_LD_A_from_IX_plus_d()
    {
        var cpu = Run([0xdd, 0x7e, 0x05], m => m.Memory[0x555a] = 0x9c).Cpu;

        Assert.Equal(0x9c, cpu.A);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(19, cpu.Tacts);
        Assert.Equal(2, cpu.R);
    }

    [Fact]
    public void DD_CB_d_C6_is_SET_0_of_IX_plus_d()
    {
        var m = Run([0xdd, 0xcb, 0x05, 0xc6], t => t.Memory[0x555a] = 0x80);

        Assert.Equal(0x81, m.Memory[0x555a]);
        Assert.Equal(0x0004, m.Cpu.PC);
        Assert.Equal(23, m.Cpu.Tacts);
        Assert.Equal(2, m.Cpu.R);
    }

    [Fact]
    public void DD_FD_23_is_INC_IY()
    {
        var cpu = Run([0xdd, 0xfd, 0x23]).Cpu;

        Assert.Equal(0x6667, cpu.IY);
        Assert.Equal(0x5555, cpu.IX);
        Assert.Equal(0x4444, cpu.HL);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(14, cpu.Tacts);
        Assert.Equal(3, cpu.R);
    }

    [Fact]
    public void DD_78_is_LD_A_B()
    {
        var cpu = Run([0xdd, 0x78]).Cpu;

        Assert.Equal(0x02, cpu.A);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
        Assert.Equal(2, cpu.R);
    }
}

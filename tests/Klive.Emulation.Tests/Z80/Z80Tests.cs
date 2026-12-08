// Ported from the current Klive IDE's test/wasm/z80/z80.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 register assignment
public class Z80Tests
{
    [Fact]
    public void Reg_A_assignment()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.AF = 0x1c3d;
        cpu.A = 0x2f;

        Assert.Equal(0x2f, cpu.A);
        Assert.Equal(0x3d, cpu.F);
        Assert.Equal(0x2f3d, cpu.AF);
    }

    [Fact]
    public void Reg_A_assignment_is_safe()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.AF = 0x0000;
        cpu.A = unchecked((byte)(0x122f));

        Assert.Equal(0x2f, cpu.A);
    }

    [Fact]
    public void Reg_F_assignment()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.AF = 0x1c3d;
        cpu.F = 0x2f;

        Assert.Equal(0x1c, cpu.A);
        Assert.Equal(0x2f, cpu.F);
        Assert.Equal(0x1c2f, cpu.AF);
    }

    [Fact]
    public void Reg_F_assignment_is_safe()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.AF = 0x0000;
        cpu.F = unchecked((byte)(0x122f));

        Assert.Equal(0x2f, cpu.F);
    }

    [Fact]
    public void Reg_AF_assignment()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.AF = 0x1c3d;

        Assert.Equal(0x1c, cpu.A);
        Assert.Equal(0x3d, cpu.F);
        Assert.Equal(0x1c3d, cpu.AF);
    }

    [Fact]
    public void Reg_AF_assignment_is_safe()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.AF = unchecked((ushort)(0x1223ea));

        Assert.Equal(0x23ea, cpu.AF);
    }

    [Fact]
    public void Reg_B_assignment()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.BC = 0x1c3d;
        cpu.B = 0x2f;

        Assert.Equal(0x2f, cpu.B);
        Assert.Equal(0x3d, cpu.C);
        Assert.Equal(0x2f3d, cpu.BC);
    }

    [Fact]
    public void Reg_B_assignment_is_safe()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.BC = 0x0000;
        cpu.B = unchecked((byte)(0x122f));

        Assert.Equal(0x2f, cpu.B);
    }

    [Fact]
    public void Reg_C_assignment()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.BC = 0x1c3d;
        cpu.C = 0x2f;

        Assert.Equal(0x1c, cpu.B);
        Assert.Equal(0x2f, cpu.C);
        Assert.Equal(0x1c2f, cpu.BC);
    }

    [Fact]
    public void Reg_C_assignment_is_safe()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.BC = 0x0000;
        cpu.C = unchecked((byte)(0x122f));

        Assert.Equal(0x2f, cpu.C);
    }

    [Fact]
    public void Reg_BC_assignment()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.AF = 0x1c3d;

        Assert.Equal(0x1c, cpu.A);
        Assert.Equal(0x3d, cpu.F);
        Assert.Equal(0x1c3d, cpu.AF);
    }

    [Fact]
    public void Reg_BC_assignment_is_safe()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.BC = unchecked((ushort)(0x1223ea));

        Assert.Equal(0x23ea, cpu.BC);
    }

    [Fact]
    public void Reg_D_assignment()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.DE = 0x1c3d;
        cpu.D = 0x2f;

        Assert.Equal(0x2f, cpu.D);
        Assert.Equal(0x3d, cpu.E);
        Assert.Equal(0x2f3d, cpu.DE);
    }

    [Fact]
    public void Reg_D_assignment_is_safe()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.DE = 0x0000;
        cpu.D = unchecked((byte)(0x122f));

        Assert.Equal(0x2f, cpu.D);
    }

    [Fact]
    public void Reg_E_assignment()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.DE = 0x1c3d;
        cpu.E = 0x2f;

        Assert.Equal(0x1c, cpu.D);
        Assert.Equal(0x2f, cpu.E);
        Assert.Equal(0x1c2f, cpu.DE);
    }

    [Fact]
    public void Reg_E_assignment_is_safe()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.DE = 0x0000;
        cpu.E = unchecked((byte)(0x122f));

        Assert.Equal(0x2f, cpu.E);
    }

    [Fact]
    public void Reg_DE_assignment()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.DE = 0x1c3d;

        Assert.Equal(0x1c, cpu.D);
        Assert.Equal(0x3d, cpu.E);
        Assert.Equal(0x1c3d, cpu.DE);
    }

    [Fact]
    public void Reg_DE_assignment_is_safe()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.DE = unchecked((ushort)(0x1223ea));

        Assert.Equal(0x23ea, cpu.DE);
    }

    [Fact]
    public void Reg_H_assignment()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.HL = 0x1c3d;
        cpu.H = 0x2f;

        Assert.Equal(0x2f, cpu.H);
        Assert.Equal(0x3d, cpu.L);
        Assert.Equal(0x2f3d, cpu.HL);
    }

    [Fact]
    public void Reg_H_assignment_is_safe()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.HL = 0x0000;
        cpu.H = unchecked((byte)(0x122f));

        Assert.Equal(0x2f, cpu.H);
    }

    [Fact]
    public void Reg_L_assignment()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.HL = 0x1c3d;
        cpu.L = 0x2f;

        Assert.Equal(0x1c, cpu.H);
        Assert.Equal(0x2f, cpu.L);
        Assert.Equal(0x1c2f, cpu.HL);
    }

    [Fact]
    public void Reg_L_assignment_is_safe()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.HL = 0x0000;
        cpu.L = unchecked((byte)(0x122f));

        Assert.Equal(0x2f, cpu.L);
    }

    [Fact]
    public void Reg_HL_assignment()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.HL = 0x1c3d;

        Assert.Equal(0x1c, cpu.H);
        Assert.Equal(0x3d, cpu.L);
        Assert.Equal(0x1c3d, cpu.HL);
    }

    [Fact]
    public void Reg_HL_assignment_is_safe()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.HL = unchecked((ushort)(0x1223ea));

        Assert.Equal(0x23ea, cpu.HL);
    }

    [Fact]
    public void Reg_AF_assignment_2()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.AFAlt = 0x1c3d;

        Assert.Equal(0x1c3d, cpu.AFAlt);
    }

    [Fact]
    public void Reg_AF_assignment_is_safe_2()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.AFAlt = unchecked((ushort)(0x2b1c3d));

        Assert.Equal(0x1c3d, cpu.AFAlt);
    }

    [Fact]
    public void Reg_BC_assignment_2()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.BCAlt = 0x1c3d;

        Assert.Equal(0x1c3d, cpu.BCAlt);
    }

    [Fact]
    public void Reg_BC_assignment_is_safe_2()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.BCAlt = unchecked((ushort)(0x2b1c3d));

        Assert.Equal(0x1c3d, cpu.BCAlt);
    }

    [Fact]
    public void Reg_DE_assignment_2()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.DEAlt = 0x1c3d;

        Assert.Equal(0x1c3d, cpu.DEAlt);
    }

    [Fact]
    public void Reg_DE_assignment_is_safe_2()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.DEAlt = unchecked((ushort)(0x2b1c3d));

        Assert.Equal(0x1c3d, cpu.DEAlt);
    }

    [Fact]
    public void Reg_HL_assignment_2()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.HLAlt = 0x1c3d;

        Assert.Equal(0x1c3d, cpu.HLAlt);
    }

    [Fact]
    public void Reg_HL_assignment_is_safe_2()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.HLAlt = unchecked((ushort)(0x2b1c3d));

        Assert.Equal(0x1c3d, cpu.HLAlt);
    }

    [Fact]
    public void Reg_XH_assignment()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.IX = 0x1c3d;
        cpu.XH = 0x2f;

        Assert.Equal(0x2f, cpu.XH);
        Assert.Equal(0x3d, cpu.XL);
        Assert.Equal(0x2f3d, cpu.IX);
    }

    [Fact]
    public void Reg_XH_assignment_is_safe()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.IX = 0x0000;
        cpu.XH = unchecked((byte)(0x122f));

        Assert.Equal(0x2f, cpu.XH);
    }

    [Fact]
    public void Reg_XL_assignment()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.IX = 0x1c3d;
        cpu.XL = 0x2f;

        Assert.Equal(0x1c, cpu.XH);
        Assert.Equal(0x2f, cpu.XL);
        Assert.Equal(0x1c2f, cpu.IX);
    }

    [Fact]
    public void Reg_XL_assignment_is_safe()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.IX = 0x0000;
        cpu.XL = unchecked((byte)(0x122f));

        Assert.Equal(0x2f, cpu.XL);
    }

    [Fact]
    public void Reg_IX_assignment()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.IX = 0x1c3d;

        Assert.Equal(0x1c, cpu.XH);
        Assert.Equal(0x3d, cpu.XL);
        Assert.Equal(0x1c3d, cpu.IX);
    }

    [Fact]
    public void Reg_IX_assignment_is_safe()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.IX = unchecked((ushort)(0x1223ea));

        Assert.Equal(0x23ea, cpu.IX);
    }

    [Fact]
    public void Reg_YH_assignment()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.IY = 0x1c3d;
        cpu.YH = 0x2f;

        Assert.Equal(0x2f, cpu.YH);
        Assert.Equal(0x3d, cpu.YL);
        Assert.Equal(0x2f3d, cpu.IY);
    }

    [Fact]
    public void Reg_YH_assignment_is_safe()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.IY = 0x0000;
        cpu.YH = unchecked((byte)(0x122f));

        Assert.Equal(0x2f, cpu.YH);
    }

    [Fact]
    public void Reg_YL_assignment()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.IY = 0x1c3d;
        cpu.YL = 0x2f;

        Assert.Equal(0x1c, cpu.YH);
        Assert.Equal(0x2f, cpu.YL);
        Assert.Equal(0x1c2f, cpu.IY);
    }

    [Fact]
    public void Reg_YL_assignment_is_safe()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.IY = 0x0000;
        cpu.YL = unchecked((byte)(0x122f));

        Assert.Equal(0x2f, cpu.YL);
    }

    [Fact]
    public void Reg_IY_assignment()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.IY = 0x1c3d;

        Assert.Equal(0x1c, cpu.YH);
        Assert.Equal(0x3d, cpu.YL);
        Assert.Equal(0x1c3d, cpu.IY);
    }

    [Fact]
    public void Reg_IY_assignment_is_safe()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.IY = unchecked((ushort)(0x1223ea));

        Assert.Equal(0x23ea, cpu.IY);
    }

    [Fact]
    public void Reg_I_assignment()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.IR = 0x1c3d;
        cpu.I = 0x2f;

        Assert.Equal(0x2f, cpu.I);
        Assert.Equal(0x3d, cpu.R);
        Assert.Equal(0x2f3d, cpu.IR);
    }

    [Fact]
    public void Reg_I_assignment_is_safe()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.IR = 0x0000;
        cpu.I = unchecked((byte)(0x122f));

        Assert.Equal(0x2f, cpu.I);
    }

    [Fact]
    public void Reg_R_assignment()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.IR = 0x1c3d;
        cpu.R = 0x2f;

        Assert.Equal(0x1c, cpu.I);
        Assert.Equal(0x2f, cpu.R);
        Assert.Equal(0x1c2f, cpu.IR);
    }

    [Fact]
    public void Reg_R_assignment_is_safe()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.IR = 0x0000;
        cpu.R = unchecked((byte)(0x122f));

        Assert.Equal(0x2f, cpu.R);
    }

    [Fact]
    public void Reg_IR_assignment()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.IR = 0x1c3d;

        Assert.Equal(0x1c, cpu.I);
        Assert.Equal(0x3d, cpu.R);
        Assert.Equal(0x1c3d, cpu.IR);
    }

    [Fact]
    public void Reg_IR_assignment_is_safe()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.IR = unchecked((ushort)(0x1223ea));

        Assert.Equal(0x23ea, cpu.IR);
    }

    [Fact]
    public void Reg_PC_assignment()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.PC = 0x1c3d;

        Assert.Equal(0x1c3d, cpu.PC);
    }

    [Fact]
    public void Reg_PC_assignment_is_safe()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.PC = unchecked((ushort)(0x1223ea));

        Assert.Equal(0x23ea, cpu.PC);
    }

    [Fact]
    public void Reg_SP_assignment()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.SP = 0x1c3d;

        Assert.Equal(0x1c3d, cpu.SP);
    }

    [Fact]
    public void Reg_SP_assignment_is_safe()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.SP = unchecked((ushort)(0x1223ea));

        Assert.Equal(0x23ea, cpu.SP);
    }

    [Fact]
    public void Reg_WH_assignment()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.WZ = 0x1c3d;
        cpu.WH = 0x2f;

        Assert.Equal(0x2f, cpu.WH);
        Assert.Equal(0x3d, cpu.WL);
        Assert.Equal(0x2f3d, cpu.WZ);
    }

    [Fact]
    public void Reg_WH_assignment_is_safe()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.WZ = 0x0000;
        cpu.WH = unchecked((byte)(0x122f));

        Assert.Equal(0x2f, cpu.WH);
    }

    [Fact]
    public void Reg_WL_assignment()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.WZ = 0x1c3d;
        cpu.WL = 0x2f;

        Assert.Equal(0x1c, cpu.WH);
        Assert.Equal(0x2f, cpu.WL);
        Assert.Equal(0x1c2f, cpu.WZ);
    }

    [Fact]
    public void Reg_WL_assignment_is_safe()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.WZ = 0x0000;
        cpu.WL = unchecked((byte)(0x122f));

        Assert.Equal(0x2f, cpu.WL);
    }

    [Fact]
    public void Reg_WZ_assignment()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.WZ = 0x1c3d;

        Assert.Equal(0x1c, cpu.WH);
        Assert.Equal(0x3d, cpu.WL);
        Assert.Equal(0x1c3d, cpu.WZ);
    }

    [Fact]
    public void Reg_WZ_assignment_is_safe()
    {
        var cpu = Z80TestMachine.NewCpu();
        cpu.WZ = unchecked((ushort)(0x1223ea));

        Assert.Equal(0x23ea, cpu.WZ);
    }
}

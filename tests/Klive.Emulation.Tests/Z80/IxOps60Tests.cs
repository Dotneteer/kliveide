// Ported from the current Klive IDE's test/wasm/z80/ix-ops-60.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 indexed IX ops 60-6f
public class IxOps60Tests
{
    [Fact]
    public void Op_0x60_LD_XH_B()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x06,
      0xb9, // LD B,B9H
      0xdd,
      0x60 // LD XH,B
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("IX, B");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.XH);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x61_LD_XH_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x61 // LD XH,C
        ]);
        m.Cpu.IX = 0xaaaa;
        m.Cpu.C = 0x55;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("IX");
        m.ShouldKeepMemory();

        Assert.Equal(0x55, cpu.XH);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x62_LD_XH_D()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x62 // LD XH,D
        ]);
        m.Cpu.IX = 0xaaaa;
        m.Cpu.D = 0x55;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("IX");
        m.ShouldKeepMemory();

        Assert.Equal(0x55, cpu.XH);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x63_LD_XH_E()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x63 // LD XH,D
        ]);
        m.Cpu.IX = 0xaaaa;
        m.Cpu.E = 0x55;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("IX");
        m.ShouldKeepMemory();

        Assert.Equal(0x55, cpu.XH);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x64_LD_XH_XH()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x64 // LD XH,XH
        ]);
        m.Cpu.IX = 0xaaaa;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("IX");
        m.ShouldKeepMemory();

        Assert.Equal(0xaa, cpu.XH);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x65_LD_XH_XL()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x65 // LD XH,XL
        ]);
        m.Cpu.IX = 0xaa55;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("IX");
        m.ShouldKeepMemory();

        Assert.Equal(0x55, cpu.XH);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x66_LD_H_IX_d()
    {
        // --- Arrange
        const int OFFS = 0x54;
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x66,
      OFFS // LD H,(IX+54H)
        ]);
        m.Cpu.IX = 0x1000;
        m.Memory[m.Cpu.IX + OFFS] = 0x7c;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("H, IX");
        m.ShouldKeepMemory();

        Assert.Equal(0x7c, cpu.H);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(19, cpu.Tacts);
    }

    [Fact]
    public void Op_0x67_LD_XH_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x67 // LD XH,A
        ]);
        m.Cpu.IX = 0xaaaa;
        m.Cpu.A = 0x55;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("IX");
        m.ShouldKeepMemory();

        Assert.Equal(0x55, cpu.XH);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x68_LD_XL_B()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x06,
      0xb9, // LD B,B9H
      0xdd,
      0x68 // LD XL,B
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("IX, B");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.XL);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x69_LD_XL_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x69 // LD XL,C
        ]);
        m.Cpu.IX = 0xaaaa;
        m.Cpu.C = 0x55;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("IX");
        m.ShouldKeepMemory();

        Assert.Equal(0x55, cpu.XL);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x6A_LD_XL_D()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x6a // LD XL,D
        ]);
        m.Cpu.IX = 0xaaaa;
        m.Cpu.D = 0x55;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("IX");
        m.ShouldKeepMemory();

        Assert.Equal(0x55, cpu.XL);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x6B_LD_XL_E()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x6b // LD XL,E
        ]);
        m.Cpu.IX = 0xaaaa;
        m.Cpu.E = 0x55;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("IX");
        m.ShouldKeepMemory();

        Assert.Equal(0x55, cpu.XL);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x6C_LD_XL_XH()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x6c // LD XL,XH
        ]);
        m.Cpu.IX = 0x55aa;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("IX");
        m.ShouldKeepMemory();

        Assert.Equal(0x55, cpu.XL);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x6D_LD_XL_XL()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x6d // LD XL,XL
        ]);
        m.Cpu.IX = 0xaa55;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("IX");
        m.ShouldKeepMemory();

        Assert.Equal(0x55, cpu.XL);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x6E_LD_L_IX_d()
    {
        // --- Arrange
        const int OFFS = 0x54;
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x6e,
      OFFS // LD L,(IX+54H)
        ]);
        m.Cpu.IX = 0x1000;
        m.Memory[m.Cpu.IX + OFFS] = 0x7c;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("L, IX");
        m.ShouldKeepMemory();

        Assert.Equal(0x7c, cpu.L);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(19, cpu.Tacts);
    }

    [Fact]
    public void Op_0x6F_LD_XL_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x6f // LD XL,A
        ]);
        m.Cpu.IX = 0xaaaa;
        m.Cpu.A = 0x55;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("IX");
        m.ShouldKeepMemory();

        Assert.Equal(0x55, cpu.XL);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }
}

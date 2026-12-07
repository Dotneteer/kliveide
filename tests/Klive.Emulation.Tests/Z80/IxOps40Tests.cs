// Ported from the current Klive IDE's test/wasm/z80/ix-ops-40.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 indexed IX ops 40-4f
public class IxOps40Tests
{
    [Fact]
    public void Op_0x40_LD_B_B()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x40 // LD B,B
        ]);
        m.Cpu.B = 0xa3;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters();
        m.ShouldKeepMemory();

        Assert.Equal(0xa3, cpu.B);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x41_LD_B_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x0e,
      0xb9, // LD C,B9H
      0xdd,
      0x41 // LD B,C
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("B, C");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.B);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x42_LD_B_D()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x16,
      0xb9, // LD D,B9H
      0xdd,
      0x42 // LD B,D
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("B, D");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.B);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x43_LD_B_E()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x1e,
      0xb9, // LD E,B9H
      0xdd,
      0x43 // LD E,D
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("B, E");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.B);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x44_LD_B_XH()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x26,
      0xb9, // LD XH,B9H
      0xdd,
      0x44 // LD B,XH
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("B, IX");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.B);
        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(19, cpu.Tacts);
    }

    [Fact]
    public void Op_0x45_LD_B_XL()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x2e,
      0xb9, // LD XL,B9H
      0xdd,
      0x45 // LD B,XL
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("B, IX");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.B);
        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(19, cpu.Tacts);
    }

    [Fact]
    public void Op_0x46_LD_B_IX_d()
    {
        // --- Arrange
        const int OFFS = 0x54;
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x46,
      OFFS // LD B,(IX+54H)
        ]);
        m.Cpu.IX = 0x1000;
        m.Memory[m.Cpu.IX + OFFS] = 0x7c;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("B, IX");
        m.ShouldKeepMemory();

        Assert.Equal(0x7c, cpu.B);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(19, cpu.Tacts);
    }

    [Fact]
    public void Op_0x47_LD_B_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0xb9, // LD A,B9H
      0x47 // LD B,A
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("B, A");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.B);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x48_LD_C_B()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x06,
      0xb9, // LD B,B9H
      0xdd,
      0x48 // LD C,B
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("C, B");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.C);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x49_LD_C_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x0e,
      0xb9, // LD C,B9H
      0xdd,
      0x49 // LD C,C
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("C");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.C);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x4a_LD_C_D()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x16,
      0xb9, // LD D,B9H
      0xdd,
      0x4a // LD C,D
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("C, D");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.C);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x4b_LD_C_E()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x1e,
      0xb9, // LD E,B9H
      0xdd,
      0x4b // LD C,E
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("C, E");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.C);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x4c_LD_C_XH()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x26,
      0xb9, // LD XH,B9H
      0xdd,
      0x4c // LD C,XH
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("C, IX");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.C);
        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(19, cpu.Tacts);
    }

    [Fact]
    public void Op_0x4d_LD_C_XL()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x2e,
      0xb9, // LD XL,B9H
      0xdd,
      0x4d // LD C,XL
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("C, IX");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.C);
        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(19, cpu.Tacts);
    }

    [Fact]
    public void Op_0x4e_LD_C_IX_d()
    {
        // --- Arrange
        const int OFFS = 0x54;
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x4e,
      OFFS // LD C,(IX+54H)
        ]);
        m.Cpu.IX = 0x1000;
        m.Memory[m.Cpu.IX + OFFS] = 0x7c;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("C, IX");
        m.ShouldKeepMemory();

        Assert.Equal(0x7c, cpu.C);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(19, cpu.Tacts);
    }

    [Fact]
    public void Op_0x4f_LD_C_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0xb9, // LD A,B9H
      0xdd,
      0x4f // LD C,A
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("C, A");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.C);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }
}

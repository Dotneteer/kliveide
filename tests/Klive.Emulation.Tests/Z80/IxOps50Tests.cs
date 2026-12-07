// Ported from the current Klive IDE's test/wasm/z80/ix-ops-50.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 indexed IX ops 50-5f
public class IxOps50Tests
{
    [Fact]
    public void Op_0x50_LD_D_B()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x06,
      0xb9, // LD B,B9H
      0xdd,
      0x50 // LD D,B
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("D, B");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.D);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x51_LD_D_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x0e,
      0xb9, // LD C,B9H
      0xdd,
      0x51 // LD D,C
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("D, C");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.D);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x52_LD_D_D()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x16,
      0xb9, // LD D,B9H
      0xdd,
      0x52 // LD D,D
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("D");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.D);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x53_LD_D_E()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x1e,
      0xb9, // LD E,B9H
      0xdd,
      0x53 // LD D,E
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("D, E");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.D);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x54_LD_D_XH()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x26,
      0xb9, // LD XH,B9H
      0xdd,
      0x54 // LD D,XH
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("D, IX");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.D);
        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(19, cpu.Tacts);
    }

    [Fact]
    public void Op_0x55_LD_D_XL()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x2e,
      0xb9, // LD XL,B9H
      0xdd,
      0x55 // LD D,XL
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("D, IX");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.D);
        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(19, cpu.Tacts);
    }

    [Fact]
    public void Op_0x56_LD_D_IX_d()
    {
        // --- Arrange
        const int OFFS = 0x54;
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x56,
      OFFS // LD B,(IX+54H)
        ]);
        m.Cpu.IX = 0x1000;
        m.Memory[m.Cpu.IX + OFFS] = 0x7c;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("D, IX");
        m.ShouldKeepMemory();

        Assert.Equal(0x7c, cpu.D);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(19, cpu.Tacts);
    }

    [Fact]
    public void Op_0x57_LD_D_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0xb9, // LD A,B9H
      0xdd,
      0x57 // LD D,A
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("D, A");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.D);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x58_LD_E_B()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x06,
      0xb9, // LD B,B9H
      0xdd,
      0x58 // LD E,B
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("E, B");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.E);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x59_LD_E_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x0e,
      0xb9, // LD C,B9H
      0xdd,
      0x59 // LD E,C
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("E, C");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.E);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x5A_LD_E_D()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x16,
      0xb9, // LD D,B9H
      0xdd,
      0x5a // LD E,D
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("E, D");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.E);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x5B_LD_E_E()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x1e,
      0xb9, // LD E,B9H
      0xdd,
      0x5b // LD E,E
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("E");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.E);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x5C_LD_E_XH()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x26,
      0xb9, // LD XH,B9H
      0xdd,
      0x5c // LD E,XH
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("E, IX");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.E);
        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(19, cpu.Tacts);
    }

    [Fact]
    public void Op_0x5D_LD_E_XL()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x2e,
      0xb9, // LD XL,B9H
      0xdd,
      0x5d // LD E,XL
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("E, IX");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.E);
        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(19, cpu.Tacts);
    }

    [Fact]
    public void Op_0x5E_LD_E_IX_d()
    {
        // --- Arrange
        const int OFFS = 0x54;
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x5e,
      OFFS // LD E,(IX+54H)
        ]);
        m.Cpu.IX = 0x1000;
        m.Memory[m.Cpu.IX + OFFS] = 0x7c;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("E, IX");
        m.ShouldKeepMemory();

        Assert.Equal(0x7c, cpu.E);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(19, cpu.Tacts);
    }

    [Fact]
    public void Op_0x5F_LD_E_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0xb9, // LD A,B9H
      0xdd,
      0x5f // LD E,A
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("E, A");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.E);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }
}

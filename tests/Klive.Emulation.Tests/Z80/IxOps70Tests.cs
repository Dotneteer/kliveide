// Ported from the current Klive IDE's test/wasm/z80/ix-ops-70.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 indexed IX ops 70-7f
public class IxOps70Tests
{
    [Fact]
    public void Op_0x70_LD_IX_d_B()
    {
        // --- Arrange
        const int OFFS = 0x52;
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x70,
      OFFS // LD (IX+52H),B
        ]);
        m.Cpu.IX = 0x1000;
        m.Cpu.B = 0xa5;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters();
        m.ShouldKeepMemory("1052");

        Assert.Equal(0xa5, m.Memory[m.Cpu.IX + OFFS]);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(19, cpu.Tacts);
    }

    [Fact]
    public void Op_0x71_LD_IX_d_C()
    {
        // --- Arrange
        const int OFFS = 0x52;
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x71,
      OFFS // LD (IX+52H),C
        ]);
        m.Cpu.IX = 0x1000;
        m.Cpu.C = 0xa5;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters();
        m.ShouldKeepMemory("1052");

        Assert.Equal(0xa5, m.Memory[m.Cpu.IX + OFFS]);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(19, cpu.Tacts);
    }

    [Fact]
    public void Op_0x72_LD_IX_d_D()
    {
        // --- Arrange
        const int OFFS = 0x52;
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x72,
      OFFS // LD (IX+52H),D
        ]);
        m.Cpu.IX = 0x1000;
        m.Cpu.D = 0xa5;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters();
        m.ShouldKeepMemory("1052");

        Assert.Equal(0xa5, m.Memory[m.Cpu.IX + OFFS]);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(19, cpu.Tacts);
    }

    [Fact]
    public void Op_0x73_LD_IX_d_E()
    {
        // --- Arrange
        const int OFFS = 0x52;
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x73,
      OFFS // LD (IX+52H),E
        ]);
        m.Cpu.IX = 0x1000;
        m.Cpu.E = 0xa5;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters();
        m.ShouldKeepMemory("1052");

        Assert.Equal(0xa5, m.Memory[m.Cpu.IX + OFFS]);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(19, cpu.Tacts);
    }

    [Fact]
    public void Op_0x74_LD_IX_d_H()
    {
        // --- Arrange
        const int OFFS = 0x52;
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x74,
      OFFS // LD (IX+52H),H
        ]);
        m.Cpu.IX = 0x1000;
        m.Cpu.H = 0xa5;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters();
        m.ShouldKeepMemory("1052");

        Assert.Equal(0xa5, m.Memory[m.Cpu.IX + OFFS]);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(19, cpu.Tacts);
    }

    [Fact]
    public void Op_0x75_LD_IX_d_L()
    {
        // --- Arrange
        const int OFFS = 0x52;
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x75,
      OFFS // LD (IX+52H),L
        ]);
        m.Cpu.IX = 0x1000;
        m.Cpu.L = 0xa5;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters();
        m.ShouldKeepMemory("1052");

        Assert.Equal(0xa5, m.Memory[m.Cpu.IX + OFFS]);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(19, cpu.Tacts);
    }

    [Fact]
    public void Op_0x76_HALT()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0xdd,
      0x76 // HALT
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters();
        m.ShouldKeepMemory();

        Assert.True(cpu.Halted);
        Assert.Equal(0x0001, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x77_LD_IX_d_A()
    {
        // --- Arrange
        const int OFFS = 0x52;
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x77,
      OFFS // LD (IX+52H),A
        ]);
        m.Cpu.IX = 0x1000;
        m.Cpu.A = 0xa5;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters();
        m.ShouldKeepMemory("1052");

        Assert.Equal(0xa5, m.Memory[m.Cpu.IX + OFFS]);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(19, cpu.Tacts);
    }

    [Fact]
    public void Op_0x78_LD_A_B()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x06,
      0xb9, // LD B,B9H
      0xdd,
      0x78 // LD A,B
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("A, B");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.A);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x79_LD_A_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x0e,
      0xb9, // LD C,B9H
      0xdd,
      0x79 // LD A,C
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("A, C");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.A);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x7A_LD_A_D()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x16,
      0xb9, // LD D,B9H
      0xdd,
      0x7a // LD A,D
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("A, D");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.A);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x7B_LD_A_E()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x1e,
      0xb9, // LD E,B9H
      0xdd,
      0x7b // LD A,E
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("A, E");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.A);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x7C_LD_A_XH()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x26,
      0xb9, // LD XH,B9H
      0xdd,
      0x7c // LD A,XH
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("A, IX");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.A);
        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(19, cpu.Tacts);
    }

    [Fact]
    public void Op_0x7D_LD_A_XL()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x2e,
      0xb9, // LD XL,B9H
      0xdd,
      0x7d // LD A,XL
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("A, IX");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.A);
        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(19, cpu.Tacts);
    }

    [Fact]
    public void Op_0x7E_LD_A_IX_d()
    {
        // --- Arrange
        const int OFFS = 0x54;
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x7e,
      OFFS // LD A,(IX+54H)
        ]);
        m.Cpu.IX = 0x1000;
        m.Memory[m.Cpu.IX + OFFS] = 0x7c;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("A, IX");
        m.ShouldKeepMemory();

        Assert.Equal(0x7c, cpu.A);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(19, cpu.Tacts);
    }

    [Fact]
    public void Op_0x7F_LD_A_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0xb9, // LD A,B9H
      0xdd,
      0x7f // LD A,A
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("A");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.A);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }
}

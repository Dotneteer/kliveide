// Ported from the current Klive IDE's test/wasm/z80/standard-ops-70.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 standard ops 70-7f
public class StandardOps70Tests
{
    [Fact]
    public void Op_0x70_LD_HL_B()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x21,
      0x00,
      0x10, // LD HL,1000H
      0x06,
      0xb9, // LD B,B9H
      0x70 // LD (HL),B
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL, B");
        m.ShouldKeepMemory("1000");

        Assert.Equal(0xb9, m.Memory[0x1000]);
        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(24, cpu.Tacts);
    }

    [Fact]
    public void Op_0x71_LD_HL_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x21,
      0x00,
      0x10, // LD HL,1000H
      0x0e,
      0xb9, // LD C,B9H
      0x71 // LD (HL),C
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL, C");
        m.ShouldKeepMemory("1000");

        Assert.Equal(0xb9, m.Memory[0x1000]);
        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(24, cpu.Tacts);
    }

    [Fact]
    public void Op_0x72_LD_HL_D()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x21,
      0x00,
      0x10, // LD HL,1000H
      0x16,
      0xb9, // LD D,B9H
      0x72 // LD (HL),D
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL, D");
        m.ShouldKeepMemory("1000");

        Assert.Equal(0xb9, m.Memory[0x1000]);
        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(24, cpu.Tacts);
    }

    [Fact]
    public void Op_0x73_LD_HL_E()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x21,
      0x00,
      0x10, // LD HL,1000H
      0x1e,
      0xb9, // LD E,B9H
      0x73 // LD (HL),E
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL, E");
        m.ShouldKeepMemory("1000");

        Assert.Equal(0xb9, m.Memory[0x1000]);
        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(24, cpu.Tacts);
    }

    [Fact]
    public void Op_0x74_LD_HL_H()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x21,
      0x10,
      0x22, // LD HL,2210H
      0x74 // LD (HL),H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL, E");
        m.ShouldKeepMemory("2210");

        Assert.Equal(0x22, m.Memory[0x2210]);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(17, cpu.Tacts);
    }

    [Fact]
    public void Op_0x75_LD_HL_L()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x21,
      0x22,
      0x10, // LD HL,1022H
      0x75 // LD (HL),L
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL, E");
        m.ShouldKeepMemory("1022");

        Assert.Equal(0x22, m.Memory[0x1022]);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(17, cpu.Tacts);
    }

    [Fact]
    public void Op_0x76_HALT()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x76 // HALT
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters();
        m.ShouldKeepMemory();

        Assert.True(cpu.Halted);
        Assert.Equal(0x0000, cpu.PC);
        Assert.Equal(4, cpu.Tacts);
    }

    [Fact]
    public void Op_0x77_LD_HL_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x21,
      0x00,
      0x10, // LD HL,1000H
      0x3e,
      0xb9, // LD A,B9H
      0x77 // LD (HL),A
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL, A");
        m.ShouldKeepMemory("1000");

        Assert.Equal(0xb9, m.Memory[0x1000]);
        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(24, cpu.Tacts);
    }

    [Fact]
    public void Op_0x78_LD_A_B()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x06,
      0xb9, // LD B,B9H
      0x78 // LD A,B
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("A, B");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.A);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x79_LD_A_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x0e,
      0xb9, // LD C,B9H
      0x79 // LD A,C
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("A, C");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.A);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x7A_LD_A_D()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x16,
      0xb9, // LD D,B9H
      0x7a // LD A,D
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("A, D");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.A);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x7B_LD_A_E()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x1e,
      0xb9, // LD E,B9H
      0x7b // LD A,E
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("A, E");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.A);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x7C_LD_A_H()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x26,
      0xb9, // LD H,B9H
      0x7c // LD A,H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("A, H");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.A);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x7C_LD_A_L()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x2e,
      0xb9, // LD L,B9H
      0x7d // LD A,L
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("A, L");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.A);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x7E_LD_A_HL()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x21,
      0x00,
      0x10, // LD HL,1000H
      0x7e // LD A,(HL)
        ]);
        m.Memory[0x1000] = 0xb9;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL, A");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.A);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(17, cpu.Tacts);
    }

    [Fact]
    public void Op_0x7F_LD_A_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0xb9, // LD A,B9H
      0x7f // LD A,A
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("A");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.A);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }
}

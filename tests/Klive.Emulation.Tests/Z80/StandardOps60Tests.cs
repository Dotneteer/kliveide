// Ported from the current Klive IDE's test/wasm/z80/standard-ops-60.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 standard ops 60-6f
public class StandardOps60Tests
{
    [Fact]
    public void Op_0x60_LD_H_B()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x06,
      0xb9, // LD B,B9H
      0x60 // LD H,B
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("H, B");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.H);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x61_LD_H_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x0e,
      0xb9, // LD C,B9H
      0x61 // LD H,C
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("H, C");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.H);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x62_LD_H_D()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x16,
      0xb9, // LD D,B9H
      0x62 // LD H,D
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("H, D");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.H);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x63_LD_H_E()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x1e,
      0xb9, // LD E,B9H
      0x63 // LD H,E
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("H, E");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.H);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x64_LD_H_H()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x26,
      0xb9, // LD H,B9H
      0x64 // LD H,H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("H");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.H);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x65_LD_H_L()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x2e,
      0xb9, // LD L,B9H
      0x65 // LD H,L
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("H, L");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.H);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x66_LD_H_HL()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x21,
      0x00,
      0x10, // LD HL,1000H
      0x66 // LD H,(HL)
        ]);
        m.Memory[0x1000] = 0xb9;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.H);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(17, cpu.Tacts);
    }

    [Fact]
    public void Op_0x67_LD_H_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0xb9, // LD A,B9H
      0x67 // LD H,A
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("H, A");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.H);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x68_LD_L_B()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x06,
      0xb9, // LD B,B9H
      0x68 // LD L,B
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("L, B");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.L);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x69_LD_L_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x0e,
      0xb9, // LD C,B9H
      0x69 // LD L,C
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("L, C");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.L);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x6A_LD_L_D()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x16,
      0xb9, // LD D,B9H
      0x6a // LD L,D
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("L, D");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.L);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x6B_LD_L_E()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x1e,
      0xb9, // LD E,B9H
      0x6b // LD L,E
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("L, E");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.L);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x6C_LD_L_H()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x26,
      0xb9, // LD H,B9H
      0x6c // LD L,H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("L, H");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.L);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x6D_LD_L_L()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x2e,
      0xb9, // LD L,B9H
      0x6d // LD L,L
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("L");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.L);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x6E_LD_L_HL()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x21,
      0x00,
      0x10, // LD HL,1000H
      0x6e // LD L,(HL)
        ]);
        m.Memory[0x1000] = 0xb9;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.L);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(17, cpu.Tacts);
    }

    [Fact]
    public void Op_0x6F_LD_L_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0xb9, // LD A,B9H
      0x6f // LD L,A
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("L, A");
        m.ShouldKeepMemory();

        Assert.Equal(0xb9, cpu.L);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }
}

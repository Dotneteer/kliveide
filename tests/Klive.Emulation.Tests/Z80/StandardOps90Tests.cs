// Ported from the current Klive IDE's test/wasm/z80/standard-ops-90.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 standard ops 90-9f
public class StandardOps90Tests
{
    [Fact]
    public void Op_0x90_SUB_A_B_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x36, // LD A,36H
      0x06,
      0x24, // LD B,24H
      0x90 // SUB B
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, B");
        m.ShouldKeepMemory();
        Assert.Equal(0x12, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0x90_SUB_A_B_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x40, // LD A,40H
      0x06,
      0x60, // LD B,60H
      0x90 // SUB B
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, B");
        m.ShouldKeepMemory();
        Assert.Equal(0xe0, cpu.A);
        Assert.True(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.True(cpu.IsCFlagSet());

        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0x90_SUB_A_B_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x40, // LD A,40H
      0x06,
      0x40, // LD B,40H
      0x90 // SUB B
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, B");
        m.ShouldKeepMemory();
        Assert.Equal(0x00, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.True(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0x90_SUB_A_B_4()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x41, // LD A,41H
      0x06,
      0x43, // LD B,43H
      0x90 // SUB B
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, B");
        m.ShouldKeepMemory();
        Assert.Equal(0xfe, cpu.A);
        Assert.True(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.True(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.True(cpu.IsCFlagSet());

        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0x90_SUB_A_B_5()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x61, // LD A,61H
      0x06,
      0xb3, // LD B,B3H
      0x90 // SUB B
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, B");
        m.ShouldKeepMemory();
        Assert.Equal(0xae, cpu.A);
        Assert.True(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.True(cpu.IsHFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.True(cpu.IsCFlagSet());

        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0x91_SUB_A_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x36, // LD A,36H
      0x0e,
      0x24, // LD C,24H
      0x91 // SUB C
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, C");
        m.ShouldKeepMemory();
        Assert.Equal(0x12, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0x92_SUB_A_D()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x36, // LD A,36H
      0x16,
      0x24, // LD D,24H
      0x92 // SUB D
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, D");
        m.ShouldKeepMemory();
        Assert.Equal(0x12, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0x93_SUB_A_E()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x36, // LD A,36H
      0x1e,
      0x24, // LD E,24H
      0x93 // SUB E
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, E");
        m.ShouldKeepMemory();
        Assert.Equal(0x12, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0x94_SUB_A_H()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x36, // LD A,36H
      0x26,
      0x24, // LD H,24H
      0x94 // SUB H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, H");
        m.ShouldKeepMemory();
        Assert.Equal(0x12, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0x95_SUB_A_L()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x36, // LD A,36H
      0x2e,
      0x24, // LD L,24H
      0x95 // SUB L
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, L");
        m.ShouldKeepMemory();
        Assert.Equal(0x12, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0x96_SUB_A_HL()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x36, // LD A,36H
      0x21,
      0x00,
      0x10, // LD HL,1000H
      0x96 // SUB (HL)
        ]);
        m.Memory[0x1000] = 0x24;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, HL");
        m.ShouldKeepMemory();
        Assert.Equal(0x12, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(24, cpu.Tacts);
    }

    [Fact]
    public void Op_0x97_SUB_A_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x36, // LD A,36H
      0x97 // SUB A
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();
        Assert.Equal(0x00, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.True(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x98_SBC_A_B_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x36, // LD A,36H
      0x06,
      0x24, // LD B,24H
      0x37, // SCF
      0x98 // SBC B
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, B");
        m.ShouldKeepMemory();
        Assert.Equal(0x11, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(22, cpu.Tacts);
    }

    [Fact]
    public void Op_0x98_SBC_A_B_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x40, // LD A,40H
      0x06,
      0x60, // LD B,60H
      0x37, // SCF
      0x98 // SBC B
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, B");
        m.ShouldKeepMemory();
        Assert.Equal(0xdf, cpu.A);
        Assert.True(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.True(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.True(cpu.IsCFlagSet());

        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(22, cpu.Tacts);
    }

    [Fact]
    public void Op_0x98_SBC_A_B_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x40, // LD A,40H
      0x06,
      0x3f, // LD B,3FH
      0x37, // SCF
      0x98 // SBC B
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, B");
        m.ShouldKeepMemory();
        Assert.Equal(0x00, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.True(cpu.IsZFlagSet());
        Assert.True(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(22, cpu.Tacts);
    }

    [Fact]
    public void Op_0x98_SBC_A_B_4()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x41, // LD A,41H
      0x06,
      0x43, // LD B,43H
      0x37, // SCF
      0x98 // SBC B
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, B");
        m.ShouldKeepMemory();
        Assert.Equal(0xfd, cpu.A);
        Assert.True(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.True(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.True(cpu.IsCFlagSet());

        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(22, cpu.Tacts);
    }

    [Fact]
    public void Op_0x98_SBC_A_B_5()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x61, // LD A,61H
      0x06,
      0xb3, // LD B,B3H
      0x37, // SCF
      0x98 // SBC B
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, B");
        m.ShouldKeepMemory();
        Assert.Equal(0xad, cpu.A);
        Assert.True(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.True(cpu.IsHFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.True(cpu.IsCFlagSet());

        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(22, cpu.Tacts);
    }

    [Fact]
    public void Op_0x99_SBC_A_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x36, // LD A,36H
      0x0e,
      0x24, // LD C,24H
      0x37, // SCF
      0x99 // SBC C
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, C");
        m.ShouldKeepMemory();
        Assert.Equal(0x11, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(22, cpu.Tacts);
    }

    [Fact]
    public void Op_0x9A_SBC_A_D()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x36, // LD A,36H
      0x16,
      0x24, // LD D,24H
      0x37, // SCF
      0x9a // SBC D
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, D");
        m.ShouldKeepMemory();
        Assert.Equal(0x11, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(22, cpu.Tacts);
    }

    [Fact]
    public void Op_0x9B_SBC_A_E()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x36, // LD A,36H
      0x1e,
      0x24, // LD E,24H
      0x37, // SCF
      0x9b // SBC E
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, E");
        m.ShouldKeepMemory();
        Assert.Equal(0x11, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(22, cpu.Tacts);
    }

    [Fact]
    public void Op_0x9C_SBC_A_H()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x36, // LD A,36H
      0x26,
      0x24, // LD H,24H
      0x37, // SCF
      0x9c // SBC H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, H");
        m.ShouldKeepMemory();
        Assert.Equal(0x11, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(22, cpu.Tacts);
    }

    [Fact]
    public void Op_0x9D_SBC_A_L()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x36, // LD A,36H
      0x2e,
      0x24, // LD L,24H
      0x37, // SCF
      0x9d // SBC L
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, L");
        m.ShouldKeepMemory();
        Assert.Equal(0x11, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(22, cpu.Tacts);
    }

    [Fact]
    public void Op_0x9E_SBC_A_HL()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x36, // LD A,36H
      0x21,
      0x00,
      0x10, // LD HL,1000H
      0x37, // SCF
      0x9e // SBC (HL)
        ]);
        m.Memory[0x1000] = 0x24;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, HL");
        m.ShouldKeepMemory();
        Assert.Equal(0x11, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0007, cpu.PC);
        Assert.Equal(28, cpu.Tacts);
    }

    [Fact]
    public void Op_0x9F_SBC_A_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x36, // LD A,36H
      0x37, // SCF
      0x9f // SBC A
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();
        Assert.Equal(0xff, cpu.A);
        Assert.True(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.True(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.True(cpu.IsCFlagSet());

        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }
}

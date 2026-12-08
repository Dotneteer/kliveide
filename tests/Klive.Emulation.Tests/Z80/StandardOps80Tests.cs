// Ported from the current Klive IDE's test/wasm/z80/standard-ops-80.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 standard ops 80-8f
public class StandardOps80Tests
{
    [Fact]
    public void Op_0x80_ADD_A_B_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0x06,
      0x24, // LD B,24H
      0x80 // ADD A,B
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, B");
        m.ShouldKeepMemory();
        Assert.Equal(0x36, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0x80_ADD_A_B_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0xf0, // LD A,F0H
      0x06,
      0xf0, // LD B,F0H
      0x80 // ADD A,B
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

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0x80_ADD_A_B_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x82, // LD A,82H
      0x06,
      0x7e, // LD B,7EH
      0x80 // ADD A,B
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
        Assert.True(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0x80_ADD_A_B_4()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x44, // LD A,44H
      0x06,
      0x42, // LD B,42H
      0x80 // ADD A,B
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, B");
        m.ShouldKeepMemory();
        Assert.Equal(0x86, cpu.A);
        Assert.True(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0x81_ADD_A_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0x0e,
      0x24, // LD C,24H
      0x81 // ADD A,C
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, C");
        m.ShouldKeepMemory();
        Assert.Equal(0x36, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0x82_ADD_A_D()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0x16,
      0x24, // LD D,24H
      0x82 // ADD A,D
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, D");
        m.ShouldKeepMemory();
        Assert.Equal(0x36, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0x83_ADD_A_E()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0x1e,
      0x24, // LD E,24H
      0x83 // ADD A,E
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, E");
        m.ShouldKeepMemory();
        Assert.Equal(0x36, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0x84_ADD_A_H()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0x26,
      0x24, // LD H,24H
      0x84 // ADD A,H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, H");
        m.ShouldKeepMemory();
        Assert.Equal(0x36, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0x85_ADD_A_L()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0x2e,
      0x24, // LD L,24H
      0x85 // ADD A,L
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, L");
        m.ShouldKeepMemory();
        Assert.Equal(0x36, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0x86_ADD_A_HL()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0x21,
      0x00,
      0x10, // LD HL,1000H
      0x86 // ADD A,(HL)
        ]);
        m.Memory[0x1000] = 0x24;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, HL");
        m.ShouldKeepMemory();
        Assert.Equal(0x36, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(24, cpu.Tacts);
    }

    [Fact]
    public void Op_0x87_ADD_A_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0x87 // ADD A,A
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();
        Assert.Equal(0x24, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x88_ADC_A_B_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0x06,
      0x24, // LD B,24H
      0x88 // ADC A,B
        ]);
        m.Cpu.F &= 0xfe;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, B");
        m.ShouldKeepMemory();
        Assert.Equal(0x36, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0x88_ADC_A_B_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0xf0, // LD A,F0H
      0x06,
      0xf0, // LD B,F0H
      0x88 // ADC A,B
        ]);
        m.Cpu.F &= 0xfe;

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

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0x88_ADC_A_B_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x82, // LD A,82H
      0x06,
      0x7e, // LD B,7EH
      0x88 // ADC A,B
        ]);
        m.Cpu.F &= 0xfe;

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
        Assert.True(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0x88_ADC_A_B_4()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x44, // LD A,44H
      0x06,
      0x42, // LD B,42H
      0x88 // ADC A,B
        ]);
        m.Cpu.F &= 0xfe;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, B");
        m.ShouldKeepMemory();
        Assert.Equal(0x86, cpu.A);
        Assert.True(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0x88_ADC_A_B_5()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0x06,
      0x24, // LD B,24H
      0x37, // SCF
      0x88 // ADC A,B
        ]);
        m.Cpu.F &= 0xfe;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, B");
        m.ShouldKeepMemory();
        Assert.Equal(0x37, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(22, cpu.Tacts);
    }

    [Fact]
    public void Op_0x88_ADC_A_B_6()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0xf0, // LD A,F0H
      0x06,
      0xf0, // LD B,F0H
      0x37, // SCF
      0x88 // ADC A,B
        ]);
        m.Cpu.F &= 0xfe;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, B");
        m.ShouldKeepMemory();
        Assert.Equal(0xe1, cpu.A);
        Assert.True(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.True(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(22, cpu.Tacts);
    }

    [Fact]
    public void Op_0x88_ADC_A_B_7()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x82, // LD A,82H
      0x06,
      0x7d, // LD B,7DH
      0x37, // SCF
      0x88 // ADC A,B
        ]);
        m.Cpu.F &= 0xfe;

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
        Assert.True(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(22, cpu.Tacts);
    }

    [Fact]
    public void Op_0x88_ADC_A_B_8()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x44, // LD A,44H
      0x06,
      0x42, // LD B,42H
      0x37, // SCF
      0x88 // ADC A,B
        ]);
        m.Cpu.F &= 0xfe;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, B");
        m.ShouldKeepMemory();
        Assert.Equal(0x87, cpu.A);
        Assert.True(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(22, cpu.Tacts);
    }

    [Fact]
    public void Op_0x89_ADC_A_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0x0e,
      0x24, // LD C,24H
      0x37, // SCF
      0x89 // ADC A,C
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, C");
        m.ShouldKeepMemory();
        Assert.Equal(0x37, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(22, cpu.Tacts);
    }

    [Fact]
    public void Op_0x8A_ADC_A_D()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0x16,
      0x24, // LD D,24H
      0x37, // SCF
      0x8a // ADC A,D
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, D");
        m.ShouldKeepMemory();
        Assert.Equal(0x37, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(22, cpu.Tacts);
    }

    [Fact]
    public void Op_0x8B_ADC_A_E()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0x1e,
      0x24, // LD E,24H
      0x37, // SCF
      0x8b // ADC A,E
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, E");
        m.ShouldKeepMemory();
        Assert.Equal(0x37, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(22, cpu.Tacts);
    }

    [Fact]
    public void Op_0x8C_ADC_A_H()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0x26,
      0x24, // LD H,24H
      0x37, // SCF
      0x8c // ADC A,H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, H");
        m.ShouldKeepMemory();
        Assert.Equal(0x37, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(22, cpu.Tacts);
    }

    [Fact]
    public void Op_0x8D_ADC_A_L()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0x2e,
      0x24, // LD L,24H
      0x37, // SCF
      0x8d // ADC A,L
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, L");
        m.ShouldKeepMemory();
        Assert.Equal(0x37, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(22, cpu.Tacts);
    }

    [Fact]
    public void Op_0x8E_ADC_A_HL()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0x21,
      0x00,
      0x10, // LD HL,1000H
      0x37, // SCF
      0x8e // ADD A,(HL)
        ]);
        m.Memory[0x1000] = 0x24;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, HL");
        m.ShouldKeepMemory();
        Assert.Equal(0x37, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0007, cpu.PC);
        Assert.Equal(28, cpu.Tacts);
    }

    [Fact]
    public void Op_0x8F_ADC_A_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0x37, // SCF
      0x8f // ADC A,A
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();
        Assert.Equal(0x25, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }
}

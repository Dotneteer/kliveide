// Ported from the current Klive IDE's test/wasm/z80/iy-ops-80.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 indexed IY ops 80-8f
public class IyOps80Tests
{
    [Fact]
    public void Op_0x80_ADD_A_B()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0x06,
      0x24, // LD B,24H
      0xfd,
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

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(22, cpu.Tacts);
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
      0xfd,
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

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(22, cpu.Tacts);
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
      0xfd,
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

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(22, cpu.Tacts);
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
      0xfd,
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

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(22, cpu.Tacts);
    }

    [Fact]
    public void Op_0x84_ADD_A_YH()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0xfd,
      0x21,
      0x24,
      0x3d, // LD IY,3D24H
      0xfd,
      0x84 // ADD A,YH
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, IY");
        m.ShouldKeepMemory();
        Assert.Equal(0x4f, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0008, cpu.PC);
        Assert.Equal(29, cpu.Tacts);
    }

    [Fact]
    public void Op_0x85_ADD_A_YL()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0xfd,
      0x21,
      0x24,
      0x3d, // LD IY,3D24H
      0xfd,
      0x85 // ADD A,YL
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, IY");
        m.ShouldKeepMemory();
        Assert.Equal(0x36, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0008, cpu.PC);
        Assert.Equal(29, cpu.Tacts);
    }

    [Fact]
    public void Op_0x86_ADD_A_IY_d()
    {
        // --- Arrange
        const int OFFS = 0x54;
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0xfd,
      0x86,
      0x54 // ADD A,(IY+54H)
        ]);
        m.Cpu.IY = 0x1000;
        m.Memory[m.Cpu.IY + OFFS] = 0x24;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, IY");
        m.ShouldKeepMemory();
        Assert.Equal(0x36, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(26, cpu.Tacts);
    }

    [Fact]
    public void Op_0x87_ADD_A_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0xfd,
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

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x88_ADC_A_B()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0x06,
      0x24, // LD B,24H
      0xfd,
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
      0xfd,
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

        Assert.Equal(0x0007, cpu.PC);
        Assert.Equal(26, cpu.Tacts);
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
      0xfd,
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

        Assert.Equal(0x0007, cpu.PC);
        Assert.Equal(26, cpu.Tacts);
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
      0xfd,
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

        Assert.Equal(0x0007, cpu.PC);
        Assert.Equal(26, cpu.Tacts);
    }

    [Fact]
    public void Op_0x8C_ADC_A_YH()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0xf0, // LD A,F0H
      0x37, // SCF
      0xfd,
      0x8c // ADC A,YH
        ]);
        m.Cpu.IY = 0xf0aa;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();
        Assert.Equal(0xe1, cpu.A);
        Assert.True(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.True(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(19, cpu.Tacts);
    }

    [Fact]
    public void Op_0x8D_ADC_A_YL()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0xf0, // LD A,F0H
      0x37, // SCF
      0xfd,
      0x8d // ADC A,YL
        ]);
        m.Cpu.IY = 0xaaf0;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();
        Assert.Equal(0xe1, cpu.A);
        Assert.True(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.True(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(19, cpu.Tacts);
    }

    [Fact]
    public void Op_0x8E_ADC_A_IY_d()
    {
        // --- Arrange
        const int OFFS = 0x54;
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0xf0, // LD A,F0H
      0x37, // SCF
      0xfd,
      0x8e,
      0x54 // ADC A,(IY+54H)
        ]);
        m.Cpu.IY = 0x1000;
        m.Memory[m.Cpu.IY + OFFS] = 0xf0;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();
        Assert.Equal(0xe1, cpu.A);
        Assert.True(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.True(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(30, cpu.Tacts);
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
      0xfd,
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

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(19, cpu.Tacts);
    }
}

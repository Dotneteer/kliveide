// Ported from the current Klive IDE's test/wasm/z80/iy-ops-b0.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 indexed IY ops b0-bf
public class IyOpsB0Tests
{
    [Fact]
    public void Op_0xB0_OR_A_B()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x52, // LD A,52H
      0x06,
      0x23, // LD B,23H
      0xfd,
      0xb0 // OR B
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, B");
        m.ShouldKeepMemory();
        Assert.Equal(0x73, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(22, cpu.Tacts);
    }

    [Fact]
    public void Op_0xB1_OR_A_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x52, // LD A,52H
      0x0e,
      0x23, // LD C,23H
      0xfd,
      0xb1 // OR C
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, C");
        m.ShouldKeepMemory();
        Assert.Equal(0x73, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(22, cpu.Tacts);
    }

    [Fact]
    public void Op_0xB2_OR_A_D()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x52, // LD A,52H
      0x16,
      0x23, // LD D,23H
      0xfd,
      0xb2 // OR D
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, D");
        m.ShouldKeepMemory();
        Assert.Equal(0x73, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(22, cpu.Tacts);
    }

    [Fact]
    public void Op_0xB3_OR_A_E()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x52, // LD A,52H
      0x1e,
      0x23, // LD E,23H
      0xfd,
      0xb3 // OR E
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, E");
        m.ShouldKeepMemory();
        Assert.Equal(0x73, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(22, cpu.Tacts);
    }

    [Fact]
    public void Op_0xB4_OR_A_YH()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0xfd,
      0xb4 // OR YH
        ]);
        m.Cpu.IY = 0x23aa;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, IY");
        m.ShouldKeepMemory();
        Assert.Equal(0x33, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0xB5_OR_A_YL()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0xfd,
      0xb5 // OR YL
        ]);
        m.Cpu.IY = 0xaa23;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, IY");
        m.ShouldKeepMemory();
        Assert.Equal(0x33, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0xB6_OR_A_IY_d()
    {
        // --- Arrange
        const int OFFS = 0x54;
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0xfd,
      0xb6,
      0x54 // OR (IY+54H)
        ]);
        m.Cpu.IY = 0x1000;
        m.Memory[m.Cpu.IY + OFFS] = 0x23;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();
        Assert.Equal(0x33, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(26, cpu.Tacts);
    }

    [Fact]
    public void Op_0xB7_OR_A_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x52, // LD A,52H
      0xfd,
      0xb7 // OR A
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();
        Assert.Equal(0x52, cpu.A);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0xB8_CP_B()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x06,
      0x24, // LD B,24H
      0xfd,
      0xb8 // CP B
        ]);
        m.Cpu.A = 0x36;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, B");
        m.ShouldKeepMemory();

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0xB9_CP_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x0e,
      0x24, // LD C,24H
      0xfd,
      0xb9 // CP C
        ]);
        m.Cpu.A = 0x36;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, C");
        m.ShouldKeepMemory();

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0xBA_CP_D()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x16,
      0x24, // LD D,24H
      0xfd,
      0xba // CP D
        ]);
        m.Cpu.A = 0x36;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, D");
        m.ShouldKeepMemory();

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0xBB_CP_E()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x1e,
      0x24, // LD E,24H
      0xfd,
      0xbb // CP E
        ]);
        m.Cpu.A = 0x36;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, E");
        m.ShouldKeepMemory();

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0xBC_CP_YH()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xfd,
      0xbc // CP YH
        ]);
        m.Cpu.A = 0x36;
        m.Cpu.IY = 0x23aa;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, IY");
        m.ShouldKeepMemory();
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0xBD_CP_YL()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xfd,
      0xbd // CP YL
        ]);
        m.Cpu.A = 0x36;
        m.Cpu.IY = 0xaa24;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, IY");
        m.ShouldKeepMemory();
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0xBE_CP_IY_d()
    {
        // --- Arrange
        const int OFFS = 0x54;
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xfd,
      0xbe,
      0x54 // CP (IY+54H)
        ]);
        m.Cpu.A = 0x36;
        m.Cpu.IY = 0x1000;
        m.Memory[m.Cpu.IY + OFFS] = 0x24;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(19, cpu.Tacts);
    }

    [Fact]
    public void Op_0xBF_CP_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xfd,
      0xbf // CP A
        ]);
        m.Cpu.A = 0x36;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();

        Assert.False(cpu.IsSFlagSet());
        Assert.True(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }
}

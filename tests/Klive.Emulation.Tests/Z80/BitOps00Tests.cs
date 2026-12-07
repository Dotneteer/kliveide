// Ported from the current Klive IDE's test/wasm/z80/bit-ops-00.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 bit ops 00-0f
public class BitOps00Tests
{
    [Fact]
    public void Op_0x00_RLC_B_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x00 // RLC B
        ]);
        m.Cpu.B = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("B, F");
        m.ShouldKeepMemory();

        Assert.Equal(0x10, cpu.B);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x00_RLC_B_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x00 // RLC B
        ]);
        m.Cpu.B = 0x84;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("B, F");
        m.ShouldKeepMemory();

        Assert.Equal(0x09, cpu.B);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.True(cpu.IsCFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x00_RLC_B_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x00 // RLC B
        ]);
        m.Cpu.B = 0x00;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("B, F");
        m.ShouldKeepMemory();

        Assert.Equal(0x00, cpu.B);

        Assert.False(cpu.IsSFlagSet());
        Assert.True(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x00_RLC_B_4()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x00 // RLC B
        ]);
        m.Cpu.B = 0xc0;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("B, F");
        m.ShouldKeepMemory();

        Assert.Equal(0x81, cpu.B);

        Assert.True(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.True(cpu.IsCFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x01_RLC_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x01 // RLC C
        ]);
        m.Cpu.C = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("C, F");
        m.ShouldKeepMemory();

        Assert.Equal(0x10, cpu.C);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x02_RLC_D()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x02 // RLC D
        ]);
        m.Cpu.D = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("D, F");
        m.ShouldKeepMemory();

        Assert.Equal(0x10, cpu.D);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x03_RLC_E()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x03 // RLC E
        ]);
        m.Cpu.E = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("E, F");
        m.ShouldKeepMemory();

        Assert.Equal(0x10, cpu.E);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x04_RLC_H()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x04 // RLC H
        ]);
        m.Cpu.H = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("H, F");
        m.ShouldKeepMemory();

        Assert.Equal(0x10, cpu.H);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x05_RLC_L()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x05 // RLC L
        ]);
        m.Cpu.L = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("L, F");
        m.ShouldKeepMemory();

        Assert.Equal(0x10, cpu.L);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x06_RLC_HL()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x06 // RLC (HL)
        ]);
        m.Cpu.HL = 0x1000;
        m.Memory[m.Cpu.HL] = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F");
        m.ShouldKeepMemory("1000");

        Assert.Equal(0x10, m.Memory[cpu.HL]);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x07_RLC_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x07 // RLC A
        ]);
        m.Cpu.A = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();

        Assert.Equal(0x10, cpu.A);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x08_RRC_B_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x08 // RRC B
        ]);
        m.Cpu.B = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("B, F");
        m.ShouldKeepMemory();

        Assert.Equal(0x04, cpu.B);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x08_RRC_B_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x08 // RRC B
        ]);
        m.Cpu.B = 0x85;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("B, F");
        m.ShouldKeepMemory();

        Assert.Equal(0xc2, cpu.B);

        Assert.True(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.True(cpu.IsCFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x08_RRC_B_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x08 // RRC B
        ]);
        m.Cpu.B = 0x00;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("B, F");
        m.ShouldKeepMemory();

        Assert.Equal(0x00, cpu.B);

        Assert.False(cpu.IsSFlagSet());
        Assert.True(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x08_RRC_B_4()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x08 // RRC B
        ]);
        m.Cpu.B = 0x41;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("B, F");
        m.ShouldKeepMemory();

        Assert.Equal(0xa0, cpu.B);

        Assert.True(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.True(cpu.IsCFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x09_RRC_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x09 // RRC C
        ]);
        m.Cpu.C = 0x85;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("C, F");
        m.ShouldKeepMemory();

        Assert.Equal(0xc2, cpu.C);

        Assert.True(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.True(cpu.IsCFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x0A_RRC_D()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x0a // RRC D
        ]);
        m.Cpu.D = 0x85;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("D, F");
        m.ShouldKeepMemory();

        Assert.Equal(0xc2, cpu.D);

        Assert.True(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.True(cpu.IsCFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x0B_RRC_E()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x0b // RRC E
        ]);
        m.Cpu.E = 0x85;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("E, F");
        m.ShouldKeepMemory();

        Assert.Equal(0xc2, cpu.E);

        Assert.True(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.True(cpu.IsCFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x0C_RRC_H()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x0c // RRC H
        ]);
        m.Cpu.H = 0x85;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("H, F");
        m.ShouldKeepMemory();

        Assert.Equal(0xc2, cpu.H);

        Assert.True(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.True(cpu.IsCFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x0D_RRC_L()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x0d // RRC L
        ]);
        m.Cpu.L = 0x85;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("L, F");
        m.ShouldKeepMemory();

        Assert.Equal(0xc2, cpu.L);

        Assert.True(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.True(cpu.IsCFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x0E_RLC_HL()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x0e // RLC (HL)
        ]);
        m.Cpu.HL = 0x1000;
        m.Memory[m.Cpu.HL] = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F");
        m.ShouldKeepMemory("1000");

        Assert.Equal(0x04, m.Memory[cpu.HL]);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x0F_RRC_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x0f // RRC A
        ]);
        m.Cpu.A = 0x85;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();

        Assert.Equal(0xc2, cpu.A);

        Assert.True(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.True(cpu.IsCFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }
}

// Ported from the current Klive IDE's test/wasm/z80/bit-ops-10.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 bit ops 10-1f
public class BitOps10Tests
{
    [Fact]
    public void Op_0x10_RL_B_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x10 // RL B
        ]);
        m.Cpu.F &= 0xfe;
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
    public void Op_0x10_RL_B_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x10 // RL B
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.B = 0x84;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("B, F");
        m.ShouldKeepMemory();

        Assert.Equal(0x08, cpu.B);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.True(cpu.IsCFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x10_RL_B_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x10 // RL B
        ]);
        m.Cpu.F &= 0xfe;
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
    public void Op_0x10_RL_B_4()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x10 // RL B
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.B = 0xc0;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("B, F");
        m.ShouldKeepMemory();

        Assert.Equal(0x80, cpu.B);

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
    public void Op_0x11_RL_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x11 // RL C
        ]);
        m.Cpu.F &= 0xfe;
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
    public void Op_0x12_RL_D()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x12 // RL D
        ]);
        m.Cpu.F &= 0xfe;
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
    public void Op_0x13_RL_E()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x13 // RL E
        ]);
        m.Cpu.F &= 0xfe;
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
    public void Op_0x14_RL_H()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x14 // RL H
        ]);
        m.Cpu.F &= 0xfe;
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
    public void Op_0x15_RL_L()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x15 // RL L
        ]);
        m.Cpu.F &= 0xfe;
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
    public void Op_0x16_RL_HL()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x16 // RL (HL)
        ]);
        m.Cpu.F &= 0xfe;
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
    public void Op_0x17_RL_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x17 // RL A
        ]);
        m.Cpu.F &= 0xfe;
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
    public void Op_0x18_RR_B_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x18 // RR B
        ]);
        m.Cpu.F &= 0xfe;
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
    public void Op_0x18_RR_B_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x18 // RR B
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.B = 0x85;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("B, F");
        m.ShouldKeepMemory();

        Assert.Equal(0x42, cpu.B);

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
    public void Op_0x18_RR_B_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x18 // RR B
        ]);
        m.Cpu.F &= 0xfe;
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
    public void Op_0x18_RR_B_4()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x18 // RR B
        ]);
        m.Cpu.F |= 0x01;
        m.Cpu.B = 0xc0;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("B, F");
        m.ShouldKeepMemory();

        Assert.Equal(0xe0, cpu.B);

        Assert.True(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x19_RR_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x19 // RR C
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.C = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("C, F");
        m.ShouldKeepMemory();

        Assert.Equal(0x04, cpu.C);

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
    public void Op_0x1A_RR_D()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x1a // RR D
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.D = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("D, F");
        m.ShouldKeepMemory();

        Assert.Equal(0x04, cpu.D);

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
    public void Op_0x1B_RR_E()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x1b // RR E
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.E = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("E, F");
        m.ShouldKeepMemory();

        Assert.Equal(0x04, cpu.E);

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
    public void Op_0x1C_RR_H()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x1c // RR H
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.H = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("H, F");
        m.ShouldKeepMemory();

        Assert.Equal(0x04, cpu.H);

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
    public void Op_0x1D_RR_L()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x1d // RR L
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.L = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("L, F");
        m.ShouldKeepMemory();

        Assert.Equal(0x04, cpu.L);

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
    public void Op_0x1E_RR_HL()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x1e // RR (HL)
        ]);
        m.Cpu.F &= 0xfe;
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
    public void Op_0x1F_RR_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcb,
      0x1f // RR A
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.A = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();

        Assert.Equal(0x04, cpu.A);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }
}

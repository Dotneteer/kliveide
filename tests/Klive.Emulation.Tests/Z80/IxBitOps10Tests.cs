// Ported from the current Klive IDE's test/wasm/z80/ix-bit-ops-10.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Klive.Emulation.Z80;
using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 IX bit ops 10-1f
public class IxBitOps10Tests
{
    [Fact]
    public void Op_0x10_RL_IX_d_B()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xdd,
      0xcb,
      OFFS,
      0x10 // RL (IX+32H),B
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IX = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IX + OFFS] = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("B, F");
        m.ShouldKeepMemory("1032");

        Assert.Equal(m.Memory[cpu.IX + OFFS], cpu.B);
        Assert.Equal(0x11, cpu.B);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(23, cpu.Tacts);
    }

    [Fact]
    public void Op_0x11_RL_IX_d_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xdd,
      0xcb,
      OFFS,
      0x11 // RL (IX+32H),C
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IX = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IX + OFFS] = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("C, F");
        m.ShouldKeepMemory("1032");

        Assert.Equal(m.Memory[cpu.IX + OFFS], cpu.C);
        Assert.Equal(0x11, cpu.C);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(23, cpu.Tacts);
    }

    [Fact]
    public void Op_0x12_RL_IX_d_D()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xdd,
      0xcb,
      OFFS,
      0x12 // RL (IX+32H),D
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IX = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IX + OFFS] = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("D, F");
        m.ShouldKeepMemory("1032");

        Assert.Equal(m.Memory[cpu.IX + OFFS], cpu.D);
        Assert.Equal(0x11, cpu.D);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(23, cpu.Tacts);
    }

    [Fact]
    public void Op_0x13_RL_IX_d_E()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xdd,
      0xcb,
      OFFS,
      0x13 // RL (IX+32H),E
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IX = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IX + OFFS] = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("E, F");
        m.ShouldKeepMemory("1032");

        Assert.Equal(m.Memory[cpu.IX + OFFS], cpu.E);
        Assert.Equal(0x11, cpu.E);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(23, cpu.Tacts);
    }

    [Fact]
    public void Op_0x14_RL_IX_d_H()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xdd,
      0xcb,
      OFFS,
      0x14 // RL (IX+32H),H
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IX = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IX + OFFS] = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("H, F");
        m.ShouldKeepMemory("1032");

        Assert.Equal(m.Memory[cpu.IX + OFFS], cpu.H);
        Assert.Equal(0x11, cpu.H);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(23, cpu.Tacts);
    }

    [Fact]
    public void Op_0x15_RL_IX_d_L()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xdd,
      0xcb,
      OFFS,
      0x15 // RL (IX+32H),L
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IX = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IX + OFFS] = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("L, F");
        m.ShouldKeepMemory("1032");

        Assert.Equal(m.Memory[cpu.IX + OFFS], cpu.L);
        Assert.Equal(0x11, cpu.L);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(23, cpu.Tacts);
    }

    [Fact]
    public void Op_0x16_RL_IX_d()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xdd,
      0xcb,
      OFFS,
      0x16 // RL (IX+32H)
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IX = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IX + OFFS] = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F");
        m.ShouldKeepMemory("1032");

        Assert.Equal(0x11, m.Memory[cpu.IX + OFFS]);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(23, cpu.Tacts);
    }

    [Fact]
    public void Op_0x17_RL_IX_d_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xdd,
      0xcb,
      OFFS,
      0x17 // RL (IX+32H),A
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IX = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IX + OFFS] = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory("1032");

        Assert.Equal(m.Memory[cpu.IX + OFFS], cpu.A);
        Assert.Equal(0x11, cpu.A);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(23, cpu.Tacts);
    }

    [Fact]
    public void Op_0x18_RR_IX_d_B()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xdd,
      0xcb,
      OFFS,
      0x18 // RR (IX+32H),B
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IX = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IX + OFFS] = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("B, F");
        m.ShouldKeepMemory("1032");

        Assert.Equal(m.Memory[cpu.IX + OFFS], cpu.B);
        Assert.Equal(0x84, cpu.B);

        Assert.True(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(23, cpu.Tacts);
    }

    [Fact]
    public void Op_0x19_RR_IX_d_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xdd,
      0xcb,
      OFFS,
      0x19 // RR (IX+32H),C
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IX = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IX + OFFS] = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("C, F");
        m.ShouldKeepMemory("1032");

        Assert.Equal(m.Memory[cpu.IX + OFFS], cpu.C);
        Assert.Equal(0x84, cpu.C);

        Assert.True(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(23, cpu.Tacts);
    }

    [Fact]
    public void Op_0x1A_RR_IX_d_D()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xdd,
      0xcb,
      OFFS,
      0x1a // RR (IX+32H),D
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IX = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IX + OFFS] = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("D, F");
        m.ShouldKeepMemory("1032");

        Assert.Equal(m.Memory[cpu.IX + OFFS], cpu.D);
        Assert.Equal(0x84, cpu.D);

        Assert.True(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(23, cpu.Tacts);
    }

    [Fact]
    public void Op_0x1B_RR_IX_d_E()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xdd,
      0xcb,
      OFFS,
      0x1b // RR (IX+32H),E
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IX = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IX + OFFS] = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("E, F");
        m.ShouldKeepMemory("1032");

        Assert.Equal(m.Memory[cpu.IX + OFFS], cpu.E);
        Assert.Equal(0x84, cpu.E);

        Assert.True(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(23, cpu.Tacts);
    }

    [Fact]
    public void Op_0x1C_RR_IX_d_H()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xdd,
      0xcb,
      OFFS,
      0x1c // RR (IX+32H),H
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IX = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IX + OFFS] = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("H, F");
        m.ShouldKeepMemory("1032");

        Assert.Equal(m.Memory[cpu.IX + OFFS], cpu.H);
        Assert.Equal(0x84, cpu.H);

        Assert.True(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(23, cpu.Tacts);
    }

    [Fact]
    public void Op_0x1D_RR_IX_d_L()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xdd,
      0xcb,
      OFFS,
      0x1d // RR (IX+32H),L
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IX = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IX + OFFS] = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("L, F");
        m.ShouldKeepMemory("1032");

        Assert.Equal(m.Memory[cpu.IX + OFFS], cpu.L);
        Assert.Equal(0x84, cpu.L);

        Assert.True(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(23, cpu.Tacts);
    }

    [Fact]
    public void Op_0x1E_RR_IX_d()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xdd,
      0xcb,
      OFFS,
      0x1e // RR (IX+32H)
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IX = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IX + OFFS] = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("E, F");
        m.ShouldKeepMemory("1032");

        Assert.Equal(0x84, m.Memory[cpu.IX + OFFS]);

        Assert.True(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(23, cpu.Tacts);
    }

    [Fact]
    public void Op_0x1F_RR_IX_d_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xdd,
      0xcb,
      OFFS,
      0x1f // RR (IX+32H),A
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IX = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IX + OFFS] = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory("1032");

        Assert.Equal(m.Memory[cpu.IX + OFFS], cpu.A);
        Assert.Equal(0x84, cpu.A);

        Assert.True(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(23, cpu.Tacts);
    }
}

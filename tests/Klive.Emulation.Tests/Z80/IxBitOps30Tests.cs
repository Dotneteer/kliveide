// Ported from the current Klive IDE's test/wasm/z80/ix-bit-ops-30.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Klive.Emulation.Z80;
using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 IX bit ops 30-3f
public class IxBitOps30Tests
{
    [Fact]
    public void Op_0x30_SLL_IX_d_B()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xdd,
      0xcb,
      OFFS,
      0x30 // SLL (IX+32H),B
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
    public void Op_0x31_SLL_IX_d_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xdd,
      0xcb,
      OFFS,
      0x31 // SLL (IX+32H),C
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
    public void Op_0x32_SLL_IX_d_D()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xdd,
      0xcb,
      OFFS,
      0x32 // SLL (IX+32H),D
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
    public void Op_0x33_SLL_IX_d_E()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xdd,
      0xcb,
      OFFS,
      0x33 // SLL (IX+32H),E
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
    public void Op_0x34_SLL_IX_d_H()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xdd,
      0xcb,
      OFFS,
      0x34 // SLL (IX+32H),H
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
    public void Op_0x35_SLL_IX_d_L()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xdd,
      0xcb,
      OFFS,
      0x35 // SLL (IX+32H),L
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
    public void Op_0x36_SLL_IX_d()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xdd,
      0xcb,
      OFFS,
      0x36 // SLL (IX+32H)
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
    public void Op_0x37_SLL_IX_d_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xdd,
      0xcb,
      OFFS,
      0x37 // SLL (IX+32H),A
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
    public void Op_0x38_SRL_IX_d_B()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xdd,
      0xcb,
      OFFS,
      0x38 // SRL (IX+32H),B
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IX = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IX + OFFS] = 0x10;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("B, F");
        m.ShouldKeepMemory("1032");

        Assert.Equal(m.Memory[cpu.IX + OFFS], cpu.B);
        Assert.Equal(0x08, cpu.B);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(23, cpu.Tacts);
    }

    [Fact]
    public void Op_0x39_SRL_IX_d_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xdd,
      0xcb,
      OFFS,
      0x39 // SRL (IX+32H),C
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IX = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IX + OFFS] = 0x10;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("C, F");
        m.ShouldKeepMemory("1032");

        Assert.Equal(m.Memory[cpu.IX + OFFS], cpu.C);
        Assert.Equal(0x08, cpu.C);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(23, cpu.Tacts);
    }

    [Fact]
    public void Op_0x3A_SRL_IX_d_D()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xdd,
      0xcb,
      OFFS,
      0x3a // SRL (IX+32H),D
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IX = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IX + OFFS] = 0x10;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("D, F");
        m.ShouldKeepMemory("1032");

        Assert.Equal(m.Memory[cpu.IX + OFFS], cpu.D);
        Assert.Equal(0x08, cpu.D);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(23, cpu.Tacts);
    }

    [Fact]
    public void Op_0x3B_SRL_IX_d_E()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xdd,
      0xcb,
      OFFS,
      0x3b // SRL (IX+32H),E
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IX = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IX + OFFS] = 0x10;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("E, F");
        m.ShouldKeepMemory("1032");

        Assert.Equal(m.Memory[cpu.IX + OFFS], cpu.E);
        Assert.Equal(0x08, cpu.E);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(23, cpu.Tacts);
    }

    [Fact]
    public void Op_0x3C_SRL_IX_d_H()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xdd,
      0xcb,
      OFFS,
      0x3c // SRL (IX+32H),H
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IX = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IX + OFFS] = 0x10;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("H, F");
        m.ShouldKeepMemory("1032");

        Assert.Equal(m.Memory[cpu.IX + OFFS], cpu.H);
        Assert.Equal(0x08, cpu.H);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(23, cpu.Tacts);
    }

    [Fact]
    public void Op_0x3D_SRL_IX_d_L()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xdd,
      0xcb,
      OFFS,
      0x3d // SRL (IX+32H),L
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IX = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IX + OFFS] = 0x10;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("L, F");
        m.ShouldKeepMemory("1032");

        Assert.Equal(m.Memory[cpu.IX + OFFS], cpu.L);
        Assert.Equal(0x08, cpu.L);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(23, cpu.Tacts);
    }

    [Fact]
    public void Op_0x3E_SRL_IX_d()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xdd,
      0xcb,
      OFFS,
      0x3e // SRL (IX+32H)
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IX = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IX + OFFS] = 0x10;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F");
        m.ShouldKeepMemory("1032");

        Assert.Equal(0x08, m.Memory[cpu.IX + OFFS]);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(23, cpu.Tacts);
    }

    [Fact]
    public void Op_0x3F_SRL_IX_d_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xdd,
      0xcb,
      OFFS,
      0x3f // SRL (IX+32H),A
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IX = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IX + OFFS] = 0x10;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory("1032");

        Assert.Equal(m.Memory[cpu.IX + OFFS], cpu.A);
        Assert.Equal(0x08, cpu.A);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(23, cpu.Tacts);
    }
}

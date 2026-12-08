// Ported from the current Klive IDE's test/wasm/z80/iy-bit-ops-30.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Klive.Emulation.Z80;
using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 IY bit ops 30-3f
public class IyBitOps30Tests
{
    [Fact]
    public void Op_0x30_SLL_IY_d_B()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xfd,
      0xcb,
      OFFS,
      0x30 // SLL (IY+32H),B
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IY = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IY + OFFS] = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("B, F");
        m.ShouldKeepMemory("1032");

        Assert.Equal(m.Memory[cpu.IY + OFFS], cpu.B);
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
    public void Op_0x31_SLL_IY_d_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xfd,
      0xcb,
      OFFS,
      0x31 // SLL (IY+32H),C
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IY = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IY + OFFS] = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("C, F");
        m.ShouldKeepMemory("1032");

        Assert.Equal(m.Memory[cpu.IY + OFFS], cpu.C);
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
    public void Op_0x32_SLL_IY_d_D()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xfd,
      0xcb,
      OFFS,
      0x32 // SLL (IY+32H),D
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IY = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IY + OFFS] = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("D, F");
        m.ShouldKeepMemory("1032");

        Assert.Equal(m.Memory[cpu.IY + OFFS], cpu.D);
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
    public void Op_0x33_SLL_IY_d_E()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xfd,
      0xcb,
      OFFS,
      0x33 // SLL (IY+32H),E
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IY = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IY + OFFS] = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("E, F");
        m.ShouldKeepMemory("1032");

        Assert.Equal(m.Memory[cpu.IY + OFFS], cpu.E);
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
    public void Op_0x34_SLL_IY_d_H()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xfd,
      0xcb,
      OFFS,
      0x34 // SLL (IY+32H),H
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IY = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IY + OFFS] = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("H, F");
        m.ShouldKeepMemory("1032");

        Assert.Equal(m.Memory[cpu.IY + OFFS], cpu.H);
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
    public void Op_0x35_SLL_IY_d_L()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xfd,
      0xcb,
      OFFS,
      0x35 // SLL (IY+32H),L
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IY = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IY + OFFS] = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("L, F");
        m.ShouldKeepMemory("1032");

        Assert.Equal(m.Memory[cpu.IY + OFFS], cpu.L);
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
    public void Op_0x36_SLL_IY_d()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xfd,
      0xcb,
      OFFS,
      0x36 // SLL (IY+32H)
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IY = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IY + OFFS] = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F");
        m.ShouldKeepMemory("1032");

        Assert.Equal(0x11, m.Memory[cpu.IY + OFFS]);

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
    public void Op_0x37_SLL_IY_d_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xfd,
      0xcb,
      OFFS,
      0x37 // SLL (IY+32H),A
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IY = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IY + OFFS] = 0x08;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory("1032");

        Assert.Equal(m.Memory[cpu.IY + OFFS], cpu.A);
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
    public void Op_0x38_SRL_IY_d_B()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xfd,
      0xcb,
      OFFS,
      0x38 // SRL (IY+32H),B
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IY = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IY + OFFS] = 0x10;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("B, F");
        m.ShouldKeepMemory("1032");

        Assert.Equal(m.Memory[cpu.IY + OFFS], cpu.B);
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
    public void Op_0x39_SRL_IY_d_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xfd,
      0xcb,
      OFFS,
      0x39 // SRL (IY+32H),C
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IY = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IY + OFFS] = 0x10;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("C, F");
        m.ShouldKeepMemory("1032");

        Assert.Equal(m.Memory[cpu.IY + OFFS], cpu.C);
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
    public void Op_0x3A_SRL_IY_d_D()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xfd,
      0xcb,
      OFFS,
      0x3a // SRL (IY+32H),D
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IY = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IY + OFFS] = 0x10;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("D, F");
        m.ShouldKeepMemory("1032");

        Assert.Equal(m.Memory[cpu.IY + OFFS], cpu.D);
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
    public void Op_0x3B_SRL_IY_d_E()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xfd,
      0xcb,
      OFFS,
      0x3b // SRL (IY+32H),E
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IY = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IY + OFFS] = 0x10;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("E, F");
        m.ShouldKeepMemory("1032");

        Assert.Equal(m.Memory[cpu.IY + OFFS], cpu.E);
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
    public void Op_0x3C_SRL_IY_d_H()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xfd,
      0xcb,
      OFFS,
      0x3c // SRL (IY+32H),H
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IY = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IY + OFFS] = 0x10;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("H, F");
        m.ShouldKeepMemory("1032");

        Assert.Equal(m.Memory[cpu.IY + OFFS], cpu.H);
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
    public void Op_0x3D_SRL_IY_d_L()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xfd,
      0xcb,
      OFFS,
      0x3d // SRL (IY+32H),L
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IY = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IY + OFFS] = 0x10;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("L, F");
        m.ShouldKeepMemory("1032");

        Assert.Equal(m.Memory[cpu.IY + OFFS], cpu.L);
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
    public void Op_0x3E_SRL_IY_d()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xfd,
      0xcb,
      OFFS,
      0x3e // SRL (IY+32H)
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IY = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IY + OFFS] = 0x10;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F");
        m.ShouldKeepMemory("1032");

        Assert.Equal(0x08, m.Memory[cpu.IY + OFFS]);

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
    public void Op_0x3F_SRL_IY_d_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xfd,
      0xcb,
      OFFS,
      0x3f // SRL (IY+32H),A
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.IY = 0x1000;
        m.Cpu.F |= Z80Flags.C;
        m.Memory[m.Cpu.IY + OFFS] = 0x10;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory("1032");

        Assert.Equal(m.Memory[cpu.IY + OFFS], cpu.A);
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

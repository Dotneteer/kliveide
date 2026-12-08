// Ported from the current Klive IDE's test/wasm/z80/iy-bit-ops-20.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Klive.Emulation.Z80;
using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 IX bit ops 20-2f
public class IyBitOps20Tests
{
    [Fact]
    public void Op_0x20_SLA_IX_d_B()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xfd,
      0xcb,
      OFFS,
      0x20 // SLA (IX+32H),B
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
        Assert.Equal(0x10, cpu.B);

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
    public void Op_0x21_SLA_IX_d_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xfd,
      0xcb,
      OFFS,
      0x21 // SLA (IX+32H),C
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
        Assert.Equal(0x10, cpu.C);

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
    public void Op_0x22_SLA_IX_d_D()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xfd,
      0xcb,
      OFFS,
      0x22 // SLA (IX+32H),D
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
        Assert.Equal(0x10, cpu.D);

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
    public void Op_0x23_SLA_IX_d_E()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xfd,
      0xcb,
      OFFS,
      0x23 // SLA (IX+32H),E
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
        Assert.Equal(0x10, cpu.E);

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
    public void Op_0x24_SLA_IX_d_H()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xfd,
      0xcb,
      OFFS,
      0x24 // SLA (IX+32H),H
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
        Assert.Equal(0x10, cpu.H);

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
    public void Op_0x25_SLA_IX_d_L()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xfd,
      0xcb,
      OFFS,
      0x25 // SLA (IX+32H),L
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
        Assert.Equal(0x10, cpu.L);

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
    public void Op_0x26_SLA_IX_d()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xfd,
      0xcb,
      OFFS,
      0x26 // SLA (IX+32H)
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

        Assert.Equal(0x10, m.Memory[cpu.IY + OFFS]);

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
    public void Op_0x27_SLA_IX_d_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xfd,
      0xcb,
      OFFS,
      0x27 // SLA (IX+32H),A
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
        Assert.Equal(0x10, cpu.A);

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
    public void Op_0x28_SRA_IX_d_B()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xfd,
      0xcb,
      OFFS,
      0x28 // SRA (IX+32H),B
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
    public void Op_0x29_SRA_IX_d_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xfd,
      0xcb,
      OFFS,
      0x29 // SRA (IX+32H),C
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
    public void Op_0x2A_SRA_IX_d_D()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xfd,
      0xcb,
      OFFS,
      0x2a // SRA (IX+32H),D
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
    public void Op_0x2B_SRA_IX_d_E()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xfd,
      0xcb,
      OFFS,
      0x2b // SRA (IX+32H),E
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
    public void Op_0x2C_SRA_IX_d_H()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xfd,
      0xcb,
      OFFS,
      0x2c // SRA (IX+32H),H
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
    public void Op_0x2D_SRA_IX_d_L()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xfd,
      0xcb,
      OFFS,
      0x2d // SRA (IX+32H),L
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
    public void Op_0x2E_SRA_IX_d()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xfd,
      0xcb,
      OFFS,
      0x2e // SRA (IX+32H)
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
    public void Op_0x2F_SRA_IX_d_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        const int OFFS = 0x32;
        m.InitCode([
          0xfd,
      0xcb,
      OFFS,
      0x2f // SRA (IX+32H),A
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

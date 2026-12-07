// Ported from the current Klive IDE's test/wasm/z80/ext-op-b0.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 extended ops b0-bf
public class ExtOpB0Tests
{
    [Fact]
    public void Op_0xB0_LDIR()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xed,
      0xb0 // LDIR
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.BC = 0x0003;
        m.Cpu.HL = 0x1001;
        m.Cpu.DE = 0x1000;
        m.Memory[m.Cpu.HL] = 0xa5;
        m.Memory[m.Cpu.HL + 1] = 0xa6;
        m.Memory[m.Cpu.HL + 2] = 0xa7;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, BC, DE, HL");
        m.ShouldKeepMemory("1000-1002");

        Assert.Equal(0xa5, m.Memory[0x1000]);
        Assert.Equal(0xa6, m.Memory[0x1001]);
        Assert.Equal(0xa7, m.Memory[0x1002]);
        Assert.Equal(0x0000, cpu.BC);
        Assert.Equal(0x1004, cpu.HL);
        Assert.Equal(0x1003, cpu.DE);

        Assert.True(cpu.IsSFlagSet());
        Assert.True(cpu.IsZFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(58, cpu.Tacts);
    }

    [Fact]
    public void Op_0xB1_CPIR_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xed,
      0xb1 // CPIR
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.BC = 0x0003;
        m.Cpu.HL = 0x1000;
        m.Cpu.A &= 0x11;
        m.Memory[m.Cpu.HL] = 0xa5;
        m.Memory[m.Cpu.HL + 1] = 0xa6;
        m.Memory[m.Cpu.HL + 2] = 0xa7;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, BC, HL");
        m.ShouldKeepMemory();

        Assert.Equal(0x0000, cpu.BC);
        Assert.Equal(0x1003, cpu.HL);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.True(cpu.IsHFlagSet());
        Assert.True(cpu.IsNFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(58, cpu.Tacts);
    }

    [Fact]
    public void Op_0xB1_CPIR_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xed,
      0xb1 // CPIR
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.BC = 0x0003;
        m.Cpu.HL = 0x1000;
        m.Cpu.A &= 0xa6;
        m.Memory[m.Cpu.HL] = 0xa5;
        m.Memory[m.Cpu.HL + 1] = 0xa6;
        m.Memory[m.Cpu.HL + 2] = 0xa7;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, BC, HL");
        m.ShouldKeepMemory();

        Assert.Equal(0x0001, cpu.BC);
        Assert.Equal(0x1002, cpu.HL);

        Assert.False(cpu.IsSFlagSet());
        Assert.True(cpu.IsZFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.True(cpu.IsNFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(37, cpu.Tacts);
    }

    [Fact]
    public void Op_0xB2_INIR()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xed,
      0xb2 // INIR
        ]);
        m.Cpu.BC = 0x03cc;
        m.Cpu.HL = 0x1000;
        m.IoInputSequence.Add(0x69);
        m.IoInputSequence.Add(0x6a);
        m.IoInputSequence.Add(0x6b);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, BC, HL");
        m.ShouldKeepMemory("1000-1002");

        Assert.Equal(0x69, m.Memory[0x1000]);
        Assert.Equal(0x6a, m.Memory[0x1001]);
        Assert.Equal(0x6b, m.Memory[0x1002]);
        Assert.Equal(0x00, cpu.B);
        Assert.Equal(0xcc, cpu.C);
        Assert.Equal(0x1003, cpu.HL);

        Assert.True(cpu.IsZFlagSet());
        Assert.False(cpu.IsNFlagSet());
        Assert.True(cpu.IsCFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(58, cpu.Tacts);
    }

    [Fact]
    public void Op_0xB3_OTIR()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xed,
      0xb3 // OTIR
        ]);
        m.Cpu.BC = 0x03cc;
        m.Cpu.HL = 0x1000;
        m.Memory[m.Cpu.HL] = 0x29;
        m.Memory[m.Cpu.HL + 1] = 0x2a;
        m.Memory[m.Cpu.HL + 2] = 0x2b;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, BC, HL");
        m.ShouldKeepMemory();

        Assert.Equal(0x00, cpu.B);
        Assert.Equal(0xcc, cpu.C);
        Assert.Equal(0x1003, cpu.HL);

        Assert.True(cpu.IsZFlagSet());
        Assert.False(cpu.IsNFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.Equal(3, m.IoAccessLog.Count);
        Assert.Equal(0x02cc, m.IoAccessLog[0].Address);
        Assert.Equal(0x29, m.IoAccessLog[0].Value);
        Assert.True(m.IoAccessLog[0].IsOutput);
        Assert.Equal(0x01cc, m.IoAccessLog[1].Address);
        Assert.Equal(0x2a, m.IoAccessLog[1].Value);
        Assert.True(m.IoAccessLog[1].IsOutput);
        Assert.Equal(0x00cc, m.IoAccessLog[2].Address);
        Assert.Equal(0x2b, m.IoAccessLog[2].Value);
        Assert.True(m.IoAccessLog[2].IsOutput);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(58, cpu.Tacts);
    }

    [Fact]
    public void Op_0xB8_LDDR()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xed,
      0xb8 // LDDR
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.BC = 0x0003;
        m.Cpu.HL = 0x1002;
        m.Cpu.DE = 0x1003;
        m.Memory[m.Cpu.HL - 2] = 0xa5;
        m.Memory[m.Cpu.HL - 1] = 0xa6;
        m.Memory[m.Cpu.HL] = 0xa7;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, BC, DE, HL");
        m.ShouldKeepMemory("1001-1003");

        Assert.Equal(0xa5, m.Memory[0x1001]);
        Assert.Equal(0xa6, m.Memory[0x1002]);
        Assert.Equal(0xa7, m.Memory[0x1003]);
        Assert.Equal(0x0000, cpu.BC);
        Assert.Equal(0x0fff, cpu.HL);
        Assert.Equal(0x1000, cpu.DE);

        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(58, cpu.Tacts);
    }

    [Fact]
    public void Op_0xB9_CPDR_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xed,
      0xb9 // CPDR
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.BC = 0x0003;
        m.Cpu.HL = 0x1002;
        m.Cpu.A &= 0x11;
        m.Memory[m.Cpu.HL - 2] = 0xa5;
        m.Memory[m.Cpu.HL - 1] = 0xa6;
        m.Memory[m.Cpu.HL] = 0xa7;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, BC, HL");
        m.ShouldKeepMemory();

        Assert.Equal(0x0000, cpu.BC);
        Assert.Equal(0x0fff, cpu.HL);

        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.True(cpu.IsHFlagSet());
        Assert.True(cpu.IsNFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(58, cpu.Tacts);
    }

    [Fact]
    public void Op_0xB9_CPDR_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xed,
      0xb9 // CPDR
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.BC = 0x0003;
        m.Cpu.HL = 0x1002;
        m.Cpu.A &= 0xa6;
        m.Memory[m.Cpu.HL - 2] = 0xa5;
        m.Memory[m.Cpu.HL - 1] = 0xa6;
        m.Memory[m.Cpu.HL] = 0xa7;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, BC, HL");
        m.ShouldKeepMemory();

        Assert.Equal(0x0001, cpu.BC);
        Assert.Equal(0x1000, cpu.HL);

        Assert.True(cpu.IsZFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.True(cpu.IsNFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(37, cpu.Tacts);
    }

    [Fact]
    public void Op_0xBA_INDR()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xed,
      0xba // INDR
        ]);
        m.Cpu.BC = 0x03cc;
        m.Cpu.HL = 0x1002;
        m.IoInputSequence.Add(0x69);
        m.IoInputSequence.Add(0x6a);
        m.IoInputSequence.Add(0x6b);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, BC, HL");
        m.ShouldKeepMemory("1000-1002");

        Assert.Equal(0x6b, m.Memory[0x1000]);
        Assert.Equal(0x6a, m.Memory[0x1001]);
        Assert.Equal(0x69, m.Memory[0x1002]);
        Assert.Equal(0x00, cpu.B);
        Assert.Equal(0xcc, cpu.C);
        Assert.Equal(0x0fff, cpu.HL);

        Assert.True(cpu.IsZFlagSet());
        Assert.False(cpu.IsNFlagSet());
        Assert.True(cpu.IsCFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(58, cpu.Tacts);
    }

    [Fact]
    public void Op_0xBB_OTDR()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xed,
      0xbb // OTDR
        ]);
        m.Cpu.BC = 0x03cc;
        m.Cpu.HL = 0x1002;
        m.Memory[m.Cpu.HL - 2] = 0x29;
        m.Memory[m.Cpu.HL - 1] = 0x2a;
        m.Memory[m.Cpu.HL] = 0x2b;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, BC, HL");
        m.ShouldKeepMemory();

        Assert.Equal(0x00, cpu.B);
        Assert.Equal(0xcc, cpu.C);
        Assert.Equal(0x0fff, cpu.HL);

        Assert.True(cpu.IsZFlagSet());
        Assert.False(cpu.IsNFlagSet());
        Assert.True(cpu.IsCFlagSet());

        Assert.Equal(3, m.IoAccessLog.Count);
        Assert.Equal(0x02cc, m.IoAccessLog[0].Address);
        Assert.Equal(0x2b, m.IoAccessLog[0].Value);
        Assert.True(m.IoAccessLog[0].IsOutput);
        Assert.Equal(0x01cc, m.IoAccessLog[1].Address);
        Assert.Equal(0x2a, m.IoAccessLog[1].Value);
        Assert.True(m.IoAccessLog[1].IsOutput);
        Assert.Equal(0x00cc, m.IoAccessLog[2].Address);
        Assert.Equal(0x29, m.IoAccessLog[2].Value);
        Assert.True(m.IoAccessLog[2].IsOutput);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(58, cpu.Tacts);
    }
}

// Ported from the current Klive IDE's test/wasm/z80/ext-op-a0.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 extended ops a0-af
public class ExtOpA0Tests
{
    [Fact]
    public void Op_0xA0_LDI_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0xa0 // LDI
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.BC = 0x0010;
        m.Cpu.HL = 0x1000;
        m.Cpu.DE = 0x1001;
        m.Memory[m.Cpu.HL] = 0xa5;
        m.Memory[m.Cpu.DE] = 0x11;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, BC, DE, HL");
        m.ShouldKeepMemory("1001");

        Assert.Equal(0xa5, m.Memory[0x1001]);
        Assert.Equal(0x000f, cpu.BC);
        Assert.Equal(0x1001, cpu.HL);
        Assert.Equal(0x1002, cpu.DE);

        Assert.True(cpu.IsSFlagSet());
        Assert.True(cpu.IsZFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(16, cpu.Tacts);
    }

    [Fact]
    public void Op_0xA0_LDI_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0xa0 // LDI
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.BC = 0x0001;
        m.Cpu.HL = 0x1000;
        m.Cpu.DE = 0x1001;
        m.Memory[m.Cpu.HL] = 0xa5;
        m.Memory[m.Cpu.DE] = 0x11;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, BC, DE, HL");
        m.ShouldKeepMemory("1001");

        Assert.Equal(0xa5, m.Memory[0x1001]);
        Assert.Equal(0x0000, cpu.BC);
        Assert.Equal(0x1001, cpu.HL);
        Assert.Equal(0x1002, cpu.DE);

        Assert.True(cpu.IsSFlagSet());
        Assert.True(cpu.IsZFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(16, cpu.Tacts);
    }

    [Fact]
    public void Op_0xA1_CPI_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0xa1 // CPI
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.BC = 0x0010;
        m.Cpu.HL = 0x1000;
        m.Cpu.A &= 0x11;
        m.Memory[m.Cpu.HL] = 0xa5;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, BC, HL");
        m.ShouldKeepMemory();

        Assert.Equal(0x000f, cpu.BC);
        Assert.Equal(0x1001, cpu.HL);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.True(cpu.IsHFlagSet());
        Assert.True(cpu.IsNFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(16, cpu.Tacts);
    }

    [Fact]
    public void Op_0xA1_CPI_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0xa1 // CPI
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.BC = 0x0001;
        m.Cpu.HL = 0x1000;
        m.Cpu.A = 0x11;
        m.Memory[m.Cpu.HL] = 0xa5;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, BC, HL");
        m.ShouldKeepMemory();

        Assert.Equal(0x0000, cpu.BC);
        Assert.Equal(0x1001, cpu.HL);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.True(cpu.IsHFlagSet());
        Assert.True(cpu.IsNFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(16, cpu.Tacts);
    }

    [Fact]
    public void Op_0xA1_CPI_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0xa1 // CPI
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.BC = 0x0010;
        m.Cpu.HL = 0x1000;
        m.Cpu.A = 0xa5;
        m.Memory[m.Cpu.HL] = 0xa5;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, BC, HL");
        m.ShouldKeepMemory();

        Assert.Equal(0x000f, cpu.BC);
        Assert.Equal(0x1001, cpu.HL);

        Assert.False(cpu.IsSFlagSet());
        Assert.True(cpu.IsZFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.True(cpu.IsNFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(16, cpu.Tacts);
    }

    [Fact]
    public void Op_0xA1_CPI_4()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0xa1 // CPI
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.BC = 0x0001;
        m.Cpu.HL = 0x1000;
        m.Cpu.A = 0xa5;
        m.Memory[m.Cpu.HL] = 0xa5;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, BC, HL");
        m.ShouldKeepMemory();

        Assert.Equal(0x0000, cpu.BC);
        Assert.Equal(0x1001, cpu.HL);

        Assert.False(cpu.IsSFlagSet());
        Assert.True(cpu.IsZFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.True(cpu.IsNFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(16, cpu.Tacts);
    }

    [Fact]
    public void Op_0xA2_INI_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0xa2 // INI
        ]);
        m.Cpu.BC = 0x10cc;
        m.Cpu.HL = 0x1000;
        m.IoInputSequence.Add(0x69);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, BC, HL");
        m.ShouldKeepMemory("1000");

        Assert.Equal(0x69, m.Memory[0x1000]);
        Assert.Equal(0x0f, cpu.B);
        Assert.Equal(0xcc, cpu.C);
        Assert.Equal(0x1001, cpu.HL);

        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsNFlagSet());
        Assert.True(cpu.IsCFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(16, cpu.Tacts);
    }

    [Fact]
    public void Op_0xA2_INI_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0xa2 // INI
        ]);
        m.Cpu.BC = 0x01cc;
        m.Cpu.HL = 0x1000;
        m.IoInputSequence.Add(0x69);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, BC, HL");
        m.ShouldKeepMemory("1000");

        Assert.Equal(0x69, m.Memory[0x1000]);
        Assert.Equal(0x00, cpu.B);
        Assert.Equal(0xcc, cpu.C);
        Assert.Equal(0x1001, cpu.HL);

        Assert.True(cpu.IsZFlagSet());
        Assert.False(cpu.IsNFlagSet());
        Assert.True(cpu.IsCFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(16, cpu.Tacts);
    }

    [Fact]
    public void Op_0xA3_OUTI_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0xa3 // OUTI
        ]);
        m.Cpu.BC = 0x10cc;
        m.Cpu.HL = 0x1000;
        m.Memory[m.Cpu.HL] = 0x29;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, BC, HL");
        m.ShouldKeepMemory("1000");

        Assert.Equal(0x0f, cpu.B);
        Assert.Equal(0xcc, cpu.C);
        Assert.Equal(0x1001, cpu.HL);

        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsNFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.Single(m.IoAccessLog);
        Assert.Equal(0x0fcc, m.IoAccessLog[0].Address);
        Assert.Equal(0x29, m.IoAccessLog[0].Value);
        Assert.True(m.IoAccessLog[0].IsOutput);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(16, cpu.Tacts);
    }

    [Fact]
    public void Op_0xA3_OUTI_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0xa3 // OUTI
        ]);
        m.Cpu.BC = 0x01cc;
        m.Cpu.HL = 0x1000;
        m.Memory[m.Cpu.HL] = 0x29;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, BC, HL");
        m.ShouldKeepMemory("1000");

        Assert.Equal(0x00, cpu.B);
        Assert.Equal(0xcc, cpu.C);
        Assert.Equal(0x1001, cpu.HL);

        Assert.True(cpu.IsZFlagSet());
        Assert.False(cpu.IsNFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.Single(m.IoAccessLog);
        Assert.Equal(0x00cc, m.IoAccessLog[0].Address);
        Assert.Equal(0x29, m.IoAccessLog[0].Value);
        Assert.True(m.IoAccessLog[0].IsOutput);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(16, cpu.Tacts);
    }

    [Fact]
    public void Op_0xA8_LDD_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0xa8 // LDD
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.BC = 0x0010;
        m.Cpu.HL = 0x1000;
        m.Cpu.DE = 0x1001;
        m.Memory[m.Cpu.HL] = 0xa5;
        m.Memory[m.Cpu.DE] = 0x11;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, BC, DE, HL");
        m.ShouldKeepMemory("1001");

        Assert.Equal(0xa5, m.Memory[0x1001]);
        Assert.Equal(0x000f, cpu.BC);
        Assert.Equal(0x0fff, cpu.HL);
        Assert.Equal(0x1000, cpu.DE);

        Assert.True(cpu.IsSFlagSet());
        Assert.True(cpu.IsZFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(16, cpu.Tacts);
    }

    [Fact]
    public void Op_0xA8_LDD_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0xa8 // LDD
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.BC = 0x0001;
        m.Cpu.HL = 0x1000;
        m.Cpu.DE = 0x1001;
        m.Memory[m.Cpu.HL] = 0xa5;
        m.Memory[m.Cpu.DE] = 0x11;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, BC, DE, HL");
        m.ShouldKeepMemory("1001");

        Assert.Equal(0xa5, m.Memory[0x1001]);
        Assert.Equal(0x0000, cpu.BC);
        Assert.Equal(0x0fff, cpu.HL);
        Assert.Equal(0x1000, cpu.DE);

        Assert.True(cpu.IsSFlagSet());
        Assert.True(cpu.IsZFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(16, cpu.Tacts);
    }

    [Fact]
    public void Op_0xA9_CPD_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0xa9 // CPD
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.BC = 0x0010;
        m.Cpu.HL = 0x1000;
        m.Cpu.A &= 0x11;
        m.Memory[m.Cpu.HL] = 0xa5;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, BC, HL");
        m.ShouldKeepMemory();

        Assert.Equal(0x000f, cpu.BC);
        Assert.Equal(0x0fff, cpu.HL);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.True(cpu.IsHFlagSet());
        Assert.True(cpu.IsNFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(16, cpu.Tacts);
    }

    [Fact]
    public void Op_0xA9_CPD_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0xa9 // CPD
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.BC = 0x0001;
        m.Cpu.HL = 0x1000;
        m.Cpu.A &= 0x11;
        m.Memory[m.Cpu.HL] = 0xa5;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, BC, HL");
        m.ShouldKeepMemory();

        Assert.Equal(0x0000, cpu.BC);
        Assert.Equal(0x0fff, cpu.HL);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.True(cpu.IsHFlagSet());
        Assert.True(cpu.IsNFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(16, cpu.Tacts);
    }

    [Fact]
    public void Op_0xA9_CPD_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0xa9 // CPD
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.BC = 0x0010;
        m.Cpu.HL = 0x1000;
        m.Cpu.A &= 0xa5;
        m.Memory[m.Cpu.HL] = 0xa5;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, BC, HL");
        m.ShouldKeepMemory();

        Assert.Equal(0x000f, cpu.BC);
        Assert.Equal(0x0fff, cpu.HL);

        Assert.False(cpu.IsSFlagSet());
        Assert.True(cpu.IsZFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.True(cpu.IsNFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(16, cpu.Tacts);
    }

    [Fact]
    public void Op_0xA9_CPD_4()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0xa9 // CPD
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.BC = 0x0001;
        m.Cpu.HL = 0x1000;
        m.Cpu.A &= 0xa5;
        m.Memory[m.Cpu.HL] = 0xa5;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, BC, HL");
        m.ShouldKeepMemory();

        Assert.Equal(0x0000, cpu.BC);
        Assert.Equal(0x0fff, cpu.HL);

        Assert.False(cpu.IsSFlagSet());
        Assert.True(cpu.IsZFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.True(cpu.IsNFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(16, cpu.Tacts);
    }

    [Fact]
    public void Op_0xAA_IND_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0xaa // IND
        ]);
        m.Cpu.BC = 0x10cc;
        m.Cpu.HL = 0x1000;
        m.IoInputSequence.Add(0x69);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, BC, HL");
        m.ShouldKeepMemory("1000");

        Assert.Equal(0x69, m.Memory[0x1000]);
        Assert.Equal(0x0f, cpu.B);
        Assert.Equal(0xcc, cpu.C);
        Assert.Equal(0x0fff, cpu.HL);

        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsNFlagSet());
        Assert.True(cpu.IsCFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(16, cpu.Tacts);
    }

    [Fact]
    public void Op_0xAA_IND_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0xaa // IND
        ]);
        m.Cpu.BC = 0x01cc;
        m.Cpu.HL = 0x1000;
        m.IoInputSequence.Add(0x69);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, BC, HL");
        m.ShouldKeepMemory("1000");

        Assert.Equal(0x69, m.Memory[0x1000]);
        Assert.Equal(0x00, cpu.B);
        Assert.Equal(0xcc, cpu.C);
        Assert.Equal(0x0fff, cpu.HL);

        Assert.True(cpu.IsZFlagSet());
        Assert.False(cpu.IsNFlagSet());
        Assert.True(cpu.IsCFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(16, cpu.Tacts);
    }

    [Fact]
    public void Op_0xAB_OUTD_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0xab // OUTD
        ]);
        m.Cpu.BC = 0x10cc;
        m.Cpu.HL = 0x1000;
        m.Memory[m.Cpu.HL] = 0x29;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, BC, HL");
        m.ShouldKeepMemory("1000");

        Assert.Equal(0x0f, cpu.B);
        Assert.Equal(0xcc, cpu.C);
        Assert.Equal(0x0fff, cpu.HL);

        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsNFlagSet());
        Assert.True(cpu.IsCFlagSet());

        Assert.Single(m.IoAccessLog);
        Assert.Equal(0x0fcc, m.IoAccessLog[0].Address);
        Assert.Equal(0x29, m.IoAccessLog[0].Value);
        Assert.True(m.IoAccessLog[0].IsOutput);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(16, cpu.Tacts);
    }

    [Fact]
    public void Op_0xAB_OUTD_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0xab // OUTD
        ]);
        m.Cpu.BC = 0x01cc;
        m.Cpu.HL = 0x1000;
        m.Memory[m.Cpu.HL] = 0x29;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, BC, HL");
        m.ShouldKeepMemory("1000");

        Assert.Equal(0x00, cpu.B);
        Assert.Equal(0xcc, cpu.C);
        Assert.Equal(0x0fff, cpu.HL);

        Assert.True(cpu.IsZFlagSet());
        Assert.False(cpu.IsNFlagSet());
        Assert.True(cpu.IsCFlagSet());

        Assert.Single(m.IoAccessLog);
        Assert.Equal(0x00cc, m.IoAccessLog[0].Address);
        Assert.Equal(0x29, m.IoAccessLog[0].Value);
        Assert.True(m.IoAccessLog[0].IsOutput);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(16, cpu.Tacts);
    }
}

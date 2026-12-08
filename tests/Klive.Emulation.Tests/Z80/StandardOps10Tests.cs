// Ported from the current Klive IDE's test/wasm/z80/standard-ops-10.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 standard ops 10-1f
public class StandardOps10Tests
{
    [Fact]
    public void Op_0x10_djnz_no_jump()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x06,
      0x01, // LD B,01H
      0x10,
      0x02 // DJNZ 02H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("B");
        m.ShouldKeepMemory();

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x10_djnz_jump()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x06,
      0x02, // LD B,02H
      0x10,
      0x02 // DJNZ 02H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("B");
        m.ShouldKeepMemory();

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(0x0006, cpu.WZ);
        Assert.Equal(20, cpu.Tacts);
    }

    [Fact]
    public void Op_0x11_ld_de_NN()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0x11,
      0x26,
      0xa9 // LD DE,A926H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("DE");
        m.ShouldKeepMemory();

        Assert.Equal(0xa926, cpu.DE);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(10, cpu.Tacts);
    }

    [Fact]
    public void Op_0x12_ld_de_a()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x11,
      0x26,
      0xa9, // LD DE,A926H
      0x3e,
      0x94, // LD A,94H
      0x12 // LD (DE),A
        ]);

        // --- Act
        var valueBefore = m.Memory[0xa926];
        m.Run();
        var valueAfter = m.Memory[0xa926];

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("DE, A");
        m.ShouldKeepMemory("A926");

        Assert.Equal(0xa926, cpu.DE);
        Assert.Equal(0x94, cpu.A);
        Assert.Equal(0, valueBefore);
        Assert.Equal(0x94, valueAfter);
        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(24, cpu.Tacts);
    }

    [Fact]
    public void Op_0x13_inc_de()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x11,
      0x26,
      0xa9, // LD DE,A926H
      0x13 // INC DE
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("DE");
        m.ShouldKeepMemory();

        Assert.Equal(0xa927, cpu.DE);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(16, cpu.Tacts);
    }

    [Fact]
    public void Op_0x14_inc_d_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x16,
      0x43, // LD D,43H
      0x14 // INC D
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("D, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x44, cpu.D);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x14_inc_d_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x16,
      0xff, // LD D,FFH
      0x14 // INC D
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("D, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.False(cpu.IsNFlagSet());

        Assert.True(cpu.IsZFlagSet());
        Assert.Equal(0x00, cpu.D);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x14_inc_d_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x16,
      0x7f, // LD D,7FH
      0x14 // INC D
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("D, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.False(cpu.IsNFlagSet());

        Assert.True(cpu.IsSFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.Equal(0x80, cpu.D);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x14_inc_d_4()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x16,
      0x2f, // LD D,2FH
      0x14 // INC D
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("D, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.False(cpu.IsNFlagSet());

        Assert.True(cpu.IsHFlagSet());
        Assert.Equal(0x30, cpu.D);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x15_dec_d_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x16,
      0x43, // LD D,43H
      0x15 // DEC D
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("D, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x42, cpu.D);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x15_dec_d_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x16,
      0x01, // LD D,01H
      0x15 // DEC D
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("D, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.True(cpu.IsNFlagSet());

        Assert.True(cpu.IsZFlagSet());
        Assert.Equal(0x00, cpu.D);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x15_dec_d_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x16,
      0x80, // LD D,80H
      0x15 // DEC D
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("D, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.True(cpu.IsNFlagSet());

        Assert.False(cpu.IsSFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.Equal(0x7f, cpu.D);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x15_dec_d_4()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x16,
      0x20, // LD D,20H
      0x15 // DEC D
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("D, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.True(cpu.IsNFlagSet());

        Assert.True(cpu.IsHFlagSet());
        Assert.Equal(0x1f, cpu.D);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x16_ld_d_N()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x16,
      0x26 // LD D,26H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("D");
        m.ShouldKeepMemory();

        Assert.Equal(0x26, cpu.D);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(7, cpu.Tacts);
    }

    [Fact]
    public void Op_0x17_rla_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x81, // LD A,81H
      0x17 // RLA
        ]);

        // --- Act
        m.Cpu.F &= 0xfe;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();
        m.ShouldKeepSFlag();
        m.ShouldKeepZFlag();
        m.ShouldKeepPVFlag();
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.True(cpu.IsCFlagSet());

        Assert.Equal(0x02, cpu.A);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x17_rla_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x20, // LD A,20H
      0x37, // SCF
      0x17 // RLA
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();
        m.ShouldKeepSFlag();
        m.ShouldKeepZFlag();
        m.ShouldKeepPVFlag();
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.False(cpu.IsCFlagSet());

        Assert.Equal(0x41, cpu.A);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x18_jr_e()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x20, // LD A,20H
      0x18,
      0x20 // JR 20H
        ]);

        // --- Act
        var valueBefore = m.Memory[0xa926];
        m.Run();
        var valueAfter = m.Memory[0xa926];

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("A");
        m.ShouldKeepMemory();

        Assert.Equal(0x0024, cpu.PC);
        Assert.Equal(0x0024, cpu.WZ);
        Assert.Equal(19, cpu.Tacts);
    }

    [Fact]
    public void Op_0x19_add_hl_de_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x21,
      0x34,
      0x12, // LD HL,1234H
      0x11,
      0x02,
      0x11, // LD DE,1102H
      0x19 // ADD HL,DE
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, DE, HL");
        m.ShouldKeepMemory();
        m.ShouldKeepSFlag();
        m.ShouldKeepZFlag();
        m.ShouldKeepPVFlag();
        Assert.False(cpu.IsNFlagSet());

        Assert.False(cpu.IsCFlagSet());
        Assert.False(cpu.IsHFlagSet());

        Assert.Equal(0x2336, cpu.HL);
        Assert.Equal(0x0007, cpu.PC);
        Assert.Equal(31, cpu.Tacts);
    }

    [Fact]
    public void Op_0x19_add_hl_de_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x21,
      0x34,
      0xf2, // LD HL,F234H
      0x11,
      0x02,
      0x11, // LD DE,1102H
      0x19 // ADD HL,DE
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, DE, HL");
        m.ShouldKeepMemory();
        m.ShouldKeepSFlag();
        m.ShouldKeepZFlag();
        m.ShouldKeepPVFlag();
        Assert.False(cpu.IsNFlagSet());

        Assert.True(cpu.IsCFlagSet());
        Assert.False(cpu.IsHFlagSet());

        Assert.Equal(0x0336, cpu.HL);
        Assert.Equal(0x0007, cpu.PC);
        Assert.Equal(31, cpu.Tacts);
    }

    [Fact]
    public void Op_0x1a_ld_a_de()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x11,
      0x03,
      0x00, // LD DE,0003H
      0x1a // LD A,(DE)
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("DE, A");
        m.ShouldKeepMemory();

        Assert.Equal(0x1a, cpu.A);
        Assert.Equal(0x0004, cpu.WZ);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(17, cpu.Tacts);
    }

    [Fact]
    public void Op_0x1b_dec_de()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x11,
      0x26,
      0xa9, // LD DE,A926H
      0x1b // DEC DE
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("DE");
        m.ShouldKeepMemory();

        Assert.Equal(0xa925, cpu.DE);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(16, cpu.Tacts);
    }

    [Fact]
    public void Op_0x1c_inc_e_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x1e,
      0x43, // LD E,43H
      0x1c // INC E
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("E, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x44, cpu.E);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x1c_inc_e_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x1e,
      0xff, // LD E,FFH
      0x1c // INC E
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("E, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.False(cpu.IsNFlagSet());

        Assert.True(cpu.IsZFlagSet());
        Assert.Equal(0x00, cpu.E);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x1c_inc_e_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x1e,
      0x7f, // LD E,7FH
      0x1c // INC E
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("E, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.False(cpu.IsNFlagSet());

        Assert.True(cpu.IsSFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.Equal(0x80, cpu.E);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x1c_inc_e_4()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x1e,
      0x2f, // LD E,2FH
      0x1c // INC E
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("E, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.False(cpu.IsNFlagSet());

        Assert.True(cpu.IsHFlagSet());
        Assert.Equal(0x30, cpu.E);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x1d_dec_e_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x1e,
      0x43, // LD E,43H
      0x1d // DEC E
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("E, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x42, cpu.E);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x1d_dec_e_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x1e,
      0x01, // LD E,01H
      0x1d // DEC E
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("E, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.True(cpu.IsNFlagSet());

        Assert.True(cpu.IsZFlagSet());
        Assert.Equal(0x00, cpu.E);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x1d_dec_e_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x1e,
      0x80, // LD E,80H
      0x1d // DEC E
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("E, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.True(cpu.IsNFlagSet());

        Assert.False(cpu.IsSFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.Equal(0x7f, cpu.E);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x1d_dec_e_4()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x1e,
      0x20, // LD E,20H
      0x1d // DEC E
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("E, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.True(cpu.IsNFlagSet());

        Assert.True(cpu.IsHFlagSet());
        Assert.Equal(0x1f, cpu.E);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x1e_ld_e_N()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x1e,
      0x26 // LD E,26H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("E");
        m.ShouldKeepMemory();

        Assert.Equal(0x26, cpu.E);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(7, cpu.Tacts);
    }

    [Fact]
    public void Op_0x1f_rra_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x81, // LD A,81H
      0x1f // RRA
        ]);

        // --- Act
        m.Cpu.F &= 0xfe;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();
        m.ShouldKeepSFlag();
        m.ShouldKeepZFlag();
        m.ShouldKeepPVFlag();
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.True(cpu.IsCFlagSet());

        Assert.Equal(0x40, cpu.A);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x1f_rra_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x20, // LD A,20H
      0x37, // SCF
      0x1f // RRA
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();
        m.ShouldKeepSFlag();
        m.ShouldKeepZFlag();
        m.ShouldKeepPVFlag();
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.False(cpu.IsCFlagSet());

        Assert.Equal(0x90, cpu.A);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }
}

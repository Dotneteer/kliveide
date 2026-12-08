// Ported from the current Klive IDE's test/wasm/z80/ix-ops-30.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 indexed IX ops 30-3f
public class IxOps30Tests
{
    [Fact]
    public void Op_0x30_jrnc()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x37, // SCF
      0x3f, // CCF
      0xdd,
      0x30,
      0x02 // JR NC,02H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();

        Assert.Equal(0x0007, cpu.PC);
        Assert.Equal(24, cpu.Tacts);
    }

    [Fact]
    public void Op_0x31_ld_sp_NN()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xdd,
      0x31,
      0x26,
      0xa9 // LD SP,A926H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("SP");
        m.ShouldKeepMemory();

        Assert.Equal(0xa926, cpu.SP);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(14, cpu.Tacts);
    }

    [Fact]
    public void Op_0x32_ld_NN_a()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0xa9, // LD A,A9H
      0xdd,
      0x32,
      0x00,
      0x10 // LD (1000H),A
        ]);

        // --- Act
        var before = m.Memory[0x1000];
        m.Run();
        var after = m.Memory[0x1000];

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("A");
        m.ShouldKeepMemory("1000");

        Assert.Equal(0x00, before);
        Assert.Equal(0xa9, after);

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(24, cpu.Tacts);
    }

    [Fact]
    public void Op_0x33_inc_sp()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x31,
      0x26,
      0xa9, // LD SP,A926H
      0xdd,
      0x33 // INC SP
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("SP");
        m.ShouldKeepMemory();

        Assert.Equal(0xa927, cpu.SP);
        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(20, cpu.Tacts);
    }

    [Fact]
    public void Op_0x34_inc_ix_d()
    {
        // --- Arrange
        const int OFFS = 0x52;
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x34,
      OFFS // INC (IX+52)
        ]);
        m.Cpu.IX = 0x1000;
        m.Memory[m.Cpu.IX + OFFS] = 0xa5;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("IX, F");
        m.ShouldKeepMemory("1052");

        Assert.Equal(0xa6, m.Memory[m.Cpu.IX + OFFS]);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(23, cpu.Tacts);
    }

    [Fact]
    public void Op_0x35_dec_ix_d()
    {
        // --- Arrange
        const int OFFS = 0x52;
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x35,
      OFFS // DEC (IX+52)
        ]);
        m.Cpu.IX = 0x1000;
        m.Memory[m.Cpu.IX + OFFS] = 0xa5;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("IX, F");
        m.ShouldKeepMemory("1052");

        Assert.Equal(0xa4, m.Memory[m.Cpu.IX + OFFS]);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(23, cpu.Tacts);
    }

    [Fact]
    public void Op_0x36_ld_ix_d_N()
    {
        // --- Arrange
        const int OFFS = 0x52;
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x36,
      OFFS,
      0xd2 // LD (IX+52H),D2H
        ]);
        m.Cpu.IX = 0x1000;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL, F");
        m.ShouldKeepMemory("1052");
        Assert.Equal(0xd2, m.Memory[cpu.IX + OFFS]);

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(19, cpu.Tacts);
    }

    [Fact]
    public void Op_0x37_scf()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x37 // SCF
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F");
        m.ShouldKeepMemory();

        Assert.True(cpu.IsCFlagSet());
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x38_jrnc_no_jump()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x37, // SCF
      0x3f, // CCF
      0xdd,
      0x38,
      0x02 // JR C,02H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F");
        m.ShouldKeepMemory();

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(19, cpu.Tacts);
    }

    [Fact]
    public void Op_0x38_jrc_jump()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x37, // SCF
      0xdd,
      0x38,
      0x02 // JR C,02H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F");
        m.ShouldKeepMemory();

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(20, cpu.Tacts);
    }

    [Fact]
    public void Op_0x39_add_ix_sp_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x21,
      0x34,
      0x12, // LD IX,1234H
      0x31,
      0x02,
      0x11, // LD SP,1102H
      0xdd,
      0x39 // ADD IX,SP
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, SP, IX");
        m.ShouldKeepMemory();
        m.ShouldKeepSFlag();
        m.ShouldKeepZFlag();
        m.ShouldKeepPVFlag();
        Assert.False(cpu.IsNFlagSet());

        Assert.False(cpu.IsCFlagSet());
        Assert.False(cpu.IsHFlagSet());

        Assert.Equal(0x2336, cpu.IX);
        Assert.Equal(0x0009, cpu.PC);
        Assert.Equal(39, cpu.Tacts);
    }

    [Fact]
    public void Op_0x3a_ld_a_NN()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x3a,
      0x00,
      0x10 // LD A,(1000H)
        ]);
        m.Memory[0x1000] = 0x34;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("A");
        m.ShouldKeepMemory();

        Assert.Equal(0x34, cpu.A);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(17, cpu.Tacts);
    }

    [Fact]
    public void Op_0x3b_dec_sp()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x31,
      0x26,
      0xa9, // LD SP,A926H
      0xdd,
      0x3b // DEC SP
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("SP");
        m.ShouldKeepMemory();

        Assert.Equal(0xa925, cpu.SP);
        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(20, cpu.Tacts);
    }

    [Fact]
    public void Op_0x3c_inc_a()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x43, // LD A,43H
      0xdd,
      0x3c // INC A
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x44, cpu.A);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x3d_dec_a()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x43, // LD A,43H
      0xdd,
      0x3d // DEC A
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x42, cpu.A);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x3e_ld_a_N()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x3e,
      0x26 // LD A,26H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("A");
        m.ShouldKeepMemory();

        Assert.Equal(0x26, cpu.A);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x3f_ccf()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x37, // SCF
      0xdd,
      0x3f // CCF
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F");
        m.ShouldKeepMemory();

        Assert.False(cpu.IsCFlagSet());
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(12, cpu.Tacts);
    }
}

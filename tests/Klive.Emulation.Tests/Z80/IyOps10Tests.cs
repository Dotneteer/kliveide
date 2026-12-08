// Ported from the current Klive IDE's test/wasm/z80/iy-ops-10.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 indexed ops 10-1f
public class IyOps10Tests
{
    [Fact]
    public void Op_0x10_djnz_no_jump()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x06,
      0x01, // LD B,01H
      0xfd,
      0x10,
      0x02 // DJNZ 02H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("B");
        m.ShouldKeepMemory();

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(19, cpu.Tacts);
    }

    [Fact]
    public void Op_0x11_ld_de_NN()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xfd,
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
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(14, cpu.Tacts);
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
      0xfd,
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
        Assert.Equal(0x0007, cpu.PC);
        Assert.Equal(28, cpu.Tacts);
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
      0xfd,
      0x13 // INC DE
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("DE");
        m.ShouldKeepMemory();

        Assert.Equal(0xa927, cpu.DE);
        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(20, cpu.Tacts);
    }

    [Fact]
    public void Op_0x14_inc_d()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x16,
      0x43, // LD D,43H
      0xfd,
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
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x15_dec_d()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x16,
      0x43, // LD D,43H
      0xfd,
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
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x16_ld_d_N()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xfd,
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
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x17_rla()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x81, // LD A,81H
      0xfd,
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
      0xfd,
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

        Assert.Equal(0x0025, cpu.PC);
        Assert.Equal(0x0025, cpu.WZ);
        Assert.Equal(23, cpu.Tacts);
    }

    [Fact]
    public void Op_0x19_add_iy_de()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xfd,
      0x21,
      0x34,
      0x12, // LD HL,1234H
      0x11,
      0x02,
      0x11, // LD DE,1102H
      0xfd,
      0x19 // ADD IY,DE
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, DE, IY");
        m.ShouldKeepMemory();
        m.ShouldKeepSFlag();
        m.ShouldKeepZFlag();
        m.ShouldKeepPVFlag();
        Assert.False(cpu.IsNFlagSet());

        Assert.False(cpu.IsCFlagSet());
        Assert.False(cpu.IsHFlagSet());

        Assert.Equal(0x2336, cpu.IY);
        Assert.Equal(0x0009, cpu.PC);
        Assert.Equal(39, cpu.Tacts);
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
      0xfd,
      0x1a // LD A,(DE)
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("DE, A");
        m.ShouldKeepMemory();

        Assert.Equal(0xfd, cpu.A);
        Assert.Equal(0x0004, cpu.WZ);
        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(21, cpu.Tacts);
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
      0xfd,
      0x1b // DEC DE
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("DE");
        m.ShouldKeepMemory();

        Assert.Equal(0xa925, cpu.DE);
        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(20, cpu.Tacts);
    }

    [Fact]
    public void Op_0x1c_inc_e()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x1e,
      0x43, // LD E,43H
      0xfd,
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
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x1d_dec_e()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x1e,
      0x43, // LD E,43H
      0xfd,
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
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x1e_ld_e_N()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xfd,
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
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x1f_rra()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x81, // LD A,81H
      0xfd,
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
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }
}

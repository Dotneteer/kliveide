// Ported from the current Klive IDE's test/wasm/z80/iy-ops-00.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 indexed ops 00-0f
public class IyOps00Tests
{
    [Fact]
    public void Op_0x00_nop()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xfd,
      0x00 // NOP
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters();
        m.ShouldKeepMemory();

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x01_ld_bc_NN()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xfd,
      0x01,
      0x26,
      0xa9 // LD BC,A926H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("BC");
        m.ShouldKeepMemory();

        Assert.Equal(0xa926, cpu.BC);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(14, cpu.Tacts);
    }

    [Fact]
    public void Op_0x02_ld_bc_a()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x01,
      0x26,
      0xa9, // LD BC,A926H
      0x3e,
      0x94, // LD A,94H
      0xfd,
      0x02 // LD (BC),A
        ]);

        // --- Act
        var valueBefore = m.Memory[0xa926];
        m.Run();
        var valueAfter = m.Memory[0xa926];

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("BC, A");
        m.ShouldKeepMemory("A926");

        Assert.Equal(0xa926, cpu.BC);
        Assert.Equal(0x94, cpu.A);
        Assert.Equal(0x94, cpu.WH);
        Assert.Equal(0, valueBefore);
        Assert.Equal(0x94, valueAfter);
        Assert.Equal(0x0007, cpu.PC);
        Assert.Equal(28, cpu.Tacts);
    }

    [Fact]
    public void Op_0x03_inc_bc()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x01,
      0x26,
      0xa9, // LD BC,A926H
      0xfd,
      0x03 // INC BC
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("BC");
        m.ShouldKeepMemory();

        Assert.Equal(0xa927, cpu.BC);
        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(20, cpu.Tacts);
    }

    [Fact]
    public void Op_0x04_inc_b()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x06,
      0x43, // LD B,43H
      0xfd,
      0x04 // INC B
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("B, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x44, cpu.B);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x05_dec_b()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x06,
      0x43, // LD B,43H
      0xfd,
      0x05 // DEC B
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("B, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x42, cpu.B);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x06_ld_b_N()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xfd,
      0x06,
      0x26 // LD B,26H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("B");
        m.ShouldKeepMemory();

        Assert.Equal(0x26, cpu.B);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x07_rlca()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x71, // LD A,71H
      0xfd,
      0x07 // RLCA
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

        Assert.Equal(0xe2, cpu.A);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x08_ex_af_af()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x34, // LD A,34H
      0x08, // EX AF,AF'
      0x3e,
      0x56, // LD A,56H
      0xfd,
      0x08 // EX AF,AF'
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, AF'");
        m.ShouldKeepMemory();

        Assert.Equal(0x34, cpu.A);
        Assert.Equal(0x0007, cpu.PC);
        Assert.Equal(26, cpu.Tacts);
    }

    [Fact]
    public void Op_0x09_add_iy_bc()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xfd,
      0x21,
      0x34,
      0x12, // LD IY,1234H
      0x01,
      0x02,
      0x11, // LD BC,1102H
      0xfd,
      0x09 // ADD IY,BC
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, BC, IY");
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
    public void Op_0x0a_ld_a_bc()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x01,
      0x03,
      0x00, // LD BC,0003H
      0xfd,
      0x0a // LD A,(BC)
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("BC, A");
        m.ShouldKeepMemory();

        Assert.Equal(0xfd, cpu.A);
        Assert.Equal(0x0004, cpu.WZ);
        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(21, cpu.Tacts);
    }

    [Fact]
    public void Op_0x0b_dec_bc()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x01,
      0x26,
      0xa9, // LD BC,A926H
      0xfd,
      0x0b // DEC BC
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("BC");
        m.ShouldKeepMemory();

        Assert.Equal(0xa925, cpu.BC);
        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(20, cpu.Tacts);
    }

    [Fact]
    public void Op_0x0c_inc_c()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x0e,
      0x43, // LD C,43H
      0xfd,
      0x0c // INC C
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("C, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x44, cpu.C);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x0d_dec_c()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x0e,
      0x43, // LD C,43H
      0xfd,
      0x0d // DEC C
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("C, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x42, cpu.C);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x0e_ld_c_N()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xfd,
      0x0e,
      0x26 // LD C,26H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("C");
        m.ShouldKeepMemory();

        Assert.Equal(0x26, cpu.C);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x0f_rrca()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x70, // LD A,70H
      0xfd,
      0x0f // RRCA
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

        Assert.Equal(0x38, cpu.A);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }
}

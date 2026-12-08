// Ported from the current Klive IDE's test/wasm/z80/ix-ops-20.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Klive.Emulation.Z80;
using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 IX indexed ops 20-2f
public class IxOps20Tests
{
    [Fact]
    public void Op_0x20_jrnz()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x01, // LD A,01H
      0x3d, // DEC A
      0xdd,
      0x20,
      0x02 // JR NZ,02H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(22, cpu.Tacts);
    }

    [Fact]
    public void Op_0x21_ld_IX_NN()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xdd,
      0x21,
      0x26,
      0xa9 // LD HL,A926H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("IX");
        m.ShouldKeepMemory();

        Assert.Equal(0xa926, cpu.IX);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(14, cpu.Tacts);
    }

    [Fact]
    public void Op_0x22_ld_NN_ix()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x21,
      0x26,
      0xa9, // LD IX,A926H
      0xdd,
      0x22,
      0x00,
      0x10 // LD (1000H),IX
        ]);

        // --- Act
        var lBefore = m.Memory[0x1000];
        var hBefore = m.Memory[0x1001];
        m.Run();
        var lAfter = m.Memory[0x1000];
        var hAfter = m.Memory[0x1001];

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("IX");
        m.ShouldKeepMemory("1000-1001");

        Assert.Equal(0xa926, cpu.IX);
        Assert.Equal(0x00, lBefore);
        Assert.Equal(0x00, hBefore);
        Assert.Equal(0x26, lAfter);
        Assert.Equal(0xa9, hAfter);
        Assert.Equal(0x0008, cpu.PC);
        Assert.Equal(34, cpu.Tacts);
    }

    [Fact]
    public void Op_0x23_inc_ix()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x21,
      0x26,
      0xa9, // LD IX,A926H
      0xdd,
      0x23 // INC IX
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("IX");
        m.ShouldKeepMemory();

        Assert.Equal(0xa927, cpu.IX);
        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(24, cpu.Tacts);
    }

    [Fact]
    public void Op_0x24_inc_xh()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x26,
      0x43, // LD XH,43H
      0xdd,
      0x24 // INC XH
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("IX, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x44, cpu.XH);
        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(19, cpu.Tacts);
    }

    [Fact]
    public void Op_0x25_dec_xh()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x26,
      0x43, // LD XH,43H
      0xdd,
      0x25 // DEC XH
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("IX, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x42, cpu.XH);
        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(19, cpu.Tacts);
    }

    [Fact]
    public void Op_0x26_ld_xh_N()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x26,
      0x26 // LD XH,26H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("IX");
        m.ShouldKeepMemory();

        Assert.Equal(0x26, cpu.XH);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    public static TheoryData<int, bool, bool, bool, int> DaaSamples => new()
  {
    { 0x99, false, false, false, 0x998c },
    { 0x99, true, false, false, 0x9f8c },
    { 0x7a, false, false, false, 0x8090 },
    { 0x7a, true, false, false, 0x8090 },
    { 0xa9, false, false, false, 0x090d },
    { 0x87, false, false, true, 0xe7a5 },
    { 0x87, true, false, true, 0xedad },
    { 0x1b, false, false, true, 0x8195 },
    { 0x1b, true, false, true, 0x8195 },
    { 0xaa, false, false, false, 0x1011 },
    { 0xaa, true, false, false, 0x1011 },
    { 0xc6, true, false, false, 0x2c29 },
  };

    [Theory]
    [MemberData(nameof(DaaSamples))]
    public void Op_0x27_daa(int a, bool h, bool n, bool c, int af)
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
        0x27 // DAA
        ]);
        m.Cpu.A = unchecked((byte)(a));
        m.Cpu.F = unchecked((byte)((h ? Z80Flags.H : 0) | (n ? Z80Flags.N : 0) | (c ? Z80Flags.C : 0)));

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();

        Assert.Equal(af, cpu.AF);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x28_jrz_jump()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x01, // LD A,01H
      0x3d, // DEC A
      0xdd,
      0x28,
      0x02 // JR Z,02H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();

        Assert.Equal(0x0008, cpu.PC);
        Assert.Equal(27, cpu.Tacts);
    }

    [Fact]
    public void Op_0x29_add_ix_ix_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x21,
      0x34,
      0x12, // LD IX,1234H
      0xdd,
      0x29 // ADD IX,IX
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, IX");
        m.ShouldKeepMemory();
        m.ShouldKeepSFlag();
        m.ShouldKeepZFlag();
        m.ShouldKeepPVFlag();
        Assert.False(cpu.IsNFlagSet());

        Assert.False(cpu.IsCFlagSet());
        Assert.False(cpu.IsHFlagSet());

        Assert.Equal(0x2468, cpu.IX);
        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(29, cpu.Tacts);
    }

    [Fact]
    public void Op_0x2a_ld_ix_NN()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x2a,
      0x00,
      0x10 // LD HL,(1000H)
        ]);
        m.Memory[0x1000] = 0x34;
        m.Memory[0x1001] = 0x12;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("IX");
        m.ShouldKeepMemory();

        Assert.Equal(0x1234, cpu.IX);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(20, cpu.Tacts);
    }

    [Fact]
    public void Op_0x2b_dec_ix()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x21,
      0x26,
      0xa9, // LD IX,A926H
      0xdd,
      0x2b // DEC IX
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("IX");
        m.ShouldKeepMemory();

        Assert.Equal(0xa925, cpu.IX);
        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(24, cpu.Tacts);
    }

    [Fact]
    public void Op_0x2c_inc_xl()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x2e,
      0x43, // LD XL,43H
      0xdd,
      0x2c // INC XL
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("IX, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x44, cpu.XL);
        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(19, cpu.Tacts);
    }

    [Fact]
    public void Op_0x2d_dec_xl()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x2e,
      0x43, // LD XL,43H
      0xdd,
      0x2d // DEC XL
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("IX, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x42, cpu.XL);
        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(19, cpu.Tacts);
    }

    [Fact]
    public void Op_0x2e_ld_xl_N()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xdd,
      0x2e,
      0x26 // LD XL,26H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("IX");
        m.ShouldKeepMemory();

        Assert.Equal(0x26, cpu.XL);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x2f_cpl()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x81, // LD A,81H
      0xdd,
      0x2f // CPL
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
        m.ShouldKeepCFlag();
        Assert.True(cpu.IsHFlagSet());
        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x7e, cpu.A);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }
}

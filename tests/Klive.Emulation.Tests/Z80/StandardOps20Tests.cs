// Ported from the current Klive IDE's test/wasm/z80/standard-ops-20.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Klive.Emulation.Z80;
using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 standard ops 20-2f
public class StandardOps20Tests
{
    [Fact]
    public void Op_0x20_jrnz_no_jump()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x01, // LD A,01H
      0x3d, // DEC A
      0x20,
      0x02 // JR NZ,02H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0x20_jrnz_jump()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x02, // LD A,02H
      0x3d, // DEC A
      0x20,
      0x02 // JR NZ,02H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();

        Assert.Equal(0x0007, cpu.PC);
        Assert.Equal(23, cpu.Tacts);
    }

    [Fact]
    public void Op_0x21_ld_hl_NN()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0x21,
      0x26,
      0xa9 // LD HL,A926H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL");
        m.ShouldKeepMemory();

        Assert.Equal(0xa926, cpu.HL);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(10, cpu.Tacts);
    }

    [Fact]
    public void Op_0x22_ld_NN_hl()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x21,
      0x26,
      0xa9, // LD HL,A926H
      0x22,
      0x00,
      0x10 // LD (1000H),HL
        ]);

        // --- Act
        var lBefore = m.Memory[0x1000];
        var hBefore = m.Memory[0x1001];
        m.Run();
        var lAfter = m.Memory[0x1000];
        var hAfter = m.Memory[0x1001];

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL");
        m.ShouldKeepMemory("1000-1001");

        Assert.Equal(0xa926, cpu.HL);
        Assert.Equal(0x00, lBefore);
        Assert.Equal(0x00, hBefore);
        Assert.Equal(0x26, lAfter);
        Assert.Equal(0xa9, hAfter);
        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(26, cpu.Tacts);
    }

    [Fact]
    public void Op_0x23_inc_hl()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x21,
      0x26,
      0xa9, // LD HL,A926H
      0x23 // INC HL
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL");
        m.ShouldKeepMemory();

        Assert.Equal(0xa927, cpu.HL);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(16, cpu.Tacts);
    }

    [Fact]
    public void Op_0x24_inc_h_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x26,
      0x43, // LD H,43H
      0x24 // INC H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("H, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x44, cpu.H);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x24_inc_h_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x26,
      0xff, // LD H,FFH
      0x24 // INC H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("H, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.False(cpu.IsNFlagSet());

        Assert.True(cpu.IsZFlagSet());
        Assert.Equal(0x00, cpu.H);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x24_inc_h_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x26,
      0x7f, // LD H,7FH
      0x24 // INC H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("H, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.False(cpu.IsNFlagSet());

        Assert.True(cpu.IsSFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.Equal(0x80, cpu.H);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x24_inc_h_4()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x26,
      0x2f, // LD H,2FH
      0x24 // INC H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("H, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.False(cpu.IsNFlagSet());

        Assert.True(cpu.IsHFlagSet());
        Assert.Equal(0x30, cpu.H);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x25_dec_h_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x26,
      0x43, // LD H,43H
      0x25 // DEC H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("H, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x42, cpu.H);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x25_dec_h_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x26,
      0x01, // LD H,01H
      0x25 // DEC H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("H, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.True(cpu.IsNFlagSet());

        Assert.True(cpu.IsZFlagSet());
        Assert.Equal(0x00, cpu.H);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x25_dec_h_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x26,
      0x80, // LD H,80H
      0x25 // DEC H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("H, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.True(cpu.IsNFlagSet());

        Assert.False(cpu.IsSFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.Equal(0x7f, cpu.H);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x25_dec_h_4()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x26,
      0x20, // LD H,20H
      0x25 // DEC H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("H, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.True(cpu.IsNFlagSet());

        Assert.True(cpu.IsHFlagSet());
        Assert.Equal(0x1f, cpu.H);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x26_ld_h_N()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x26,
      0x26 // LD H,26H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("H");
        m.ShouldKeepMemory();

        Assert.Equal(0x26, cpu.H);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(7, cpu.Tacts);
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
        Assert.Equal(0x0001, cpu.PC);
        Assert.Equal(4, cpu.Tacts);
    }

    [Fact]
    public void Op_0x28_jrz_no_jump()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x02, // LD A,02H
      0x3d, // DEC A
      0x28,
      0x02 // JR Z,02H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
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
      0x28,
      0x02 // JR Z,02H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();

        Assert.Equal(0x0007, cpu.PC);
        Assert.Equal(23, cpu.Tacts);
    }

    [Fact]
    public void Op_0x29_add_hl_hl_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x21,
      0x34,
      0x12, // LD HL,1234H
      0x29 // ADD HL,HL
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F, HL");
        m.ShouldKeepMemory();
        m.ShouldKeepSFlag();
        m.ShouldKeepZFlag();
        m.ShouldKeepPVFlag();
        Assert.False(cpu.IsNFlagSet());

        Assert.False(cpu.IsCFlagSet());
        Assert.False(cpu.IsHFlagSet());

        Assert.Equal(0x2468, cpu.HL);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(21, cpu.Tacts);
    }

    [Fact]
    public void Op_0x2a_ld_hl_NN()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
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
        m.ShouldKeepRegisters("HL");
        m.ShouldKeepMemory();

        Assert.Equal(0x1234, cpu.HL);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(16, cpu.Tacts);
    }

    [Fact]
    public void Op_0x2b_dec_hl()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x21,
      0x26,
      0xa9, // LD HL,A926H
      0x2b // DEC HL
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL");
        m.ShouldKeepMemory();

        Assert.Equal(0xa925, cpu.HL);
        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(16, cpu.Tacts);
    }

    [Fact]
    public void Op_0x2c_inc_l_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x2e,
      0x43, // LD L,43H
      0x2c // INC L
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("L, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x44, cpu.L);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x2c_inc_l_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x2e,
      0xff, // LD L,FFH
      0x2c // INC L
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("L, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.False(cpu.IsNFlagSet());

        Assert.True(cpu.IsZFlagSet());
        Assert.Equal(0x00, cpu.L);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x2c_inc_l_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x2e,
      0x7f, // LD L,7FH
      0x2c // INC L
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("L, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.False(cpu.IsNFlagSet());

        Assert.True(cpu.IsSFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.Equal(0x80, cpu.L);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x2c_inc_l_4()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x2e,
      0x2f, // LD L,2FH
      0x2c // INC L
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("L, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.False(cpu.IsNFlagSet());

        Assert.True(cpu.IsHFlagSet());
        Assert.Equal(0x30, cpu.L);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x2d_dec_l_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x2e,
      0x43, // LD L,43H
      0x2d // DEC L
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("L, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x42, cpu.L);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x2d_dec_l_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x2e,
      0x01, // LD L,01H
      0x2d // DEC L
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("L, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.True(cpu.IsNFlagSet());

        Assert.True(cpu.IsZFlagSet());
        Assert.Equal(0x00, cpu.L);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x2d_dec_l_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x2e,
      0x80, // LD L,80H
      0x2d // DEC L
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("L, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.True(cpu.IsNFlagSet());

        Assert.False(cpu.IsSFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.Equal(0x7f, cpu.L);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x2d_dec_l_4()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x2e,
      0x20, // LD L,20H
      0x2d // DEC L
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("L, F");
        m.ShouldKeepMemory();
        m.ShouldKeepCFlag();
        Assert.True(cpu.IsNFlagSet());

        Assert.True(cpu.IsHFlagSet());
        Assert.Equal(0x1f, cpu.L);
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x2e_ld_l_N()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x2e,
      0x26 // LD L,26H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("L");
        m.ShouldKeepMemory();

        Assert.Equal(0x26, cpu.L);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(7, cpu.Tacts);
    }

    [Fact]
    public void Op_0x2f_cpl()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x81, // LD A,81H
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
        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }
}

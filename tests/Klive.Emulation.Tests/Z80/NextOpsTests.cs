// Ported from the current Klive IDE's test/wasm/z80/next-ops.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 next ops
public class NextOpsTests
{
    [Fact]
    public void Op_0x23_SWAPNIB_ext_not_allowed()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x23 // SWAPNIB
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
    public void Op_0x23_SWAPNIB()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x23 // SWAPNIB
        ]);

        // --- Act
        m.Cpu.A = 0x3c;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("A");
        Assert.Equal(0xc3, cpu.A);
        m.ShouldKeepMemory();

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x24_MIRROR_A_ext_not_allowed()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x24 // MIRROR A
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
    public void Op_0x24_MIRROR_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x24 // MIRROR A
        ]);

        // --- Act
        m.Cpu.A = 0xe5;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("A");
        Assert.Equal(0xa7, cpu.A);
        m.ShouldKeepMemory();

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x27_TEST_N_ext_not_allowed()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x27 // TEST N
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
    public void Op_0x27_TEST_N_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x27,
      0x24 // TEST 0x24
        ]);

        // --- Act
        m.Cpu.A = 0x36;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F");
        m.ShouldKeepMemory();

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.True(cpu.IsHFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x27_TEST_N_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x27,
      0x24 // TEST 0x24
        ]);

        // --- Act
        m.Cpu.A = 0x17;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F");
        m.ShouldKeepMemory();

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.True(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(11, cpu.Tacts);
    }

    [Fact]
    public void Op_0x28_BSLA_DE_B_ext_not_allowed()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x28 // BSLA DE,B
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
    public void Op_0x28_BSLA_DE_B_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x28 // BSLA DE,B
        ]);

        // --- Act
        m.Cpu.DE = 0xffff;
        m.Cpu.B = 0x05;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("DE");
        m.ShouldKeepMemory();

        Assert.Equal(0xffe0, cpu.DE);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x28_BSLA_DE_B_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x28 // BSLA DE,B
        ]);

        // --- Act
        m.Cpu.DE = 0xffff;
        m.Cpu.B = 0x65;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("DE");
        m.ShouldKeepMemory();

        Assert.Equal(0xffe0, cpu.DE);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x28_BSLA_DE_B_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x28 // BSLA DE,B
        ]);

        // --- Act
        m.Cpu.DE = 0xffff;
        m.Cpu.B = 0x12;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("DE");
        m.ShouldKeepMemory();

        Assert.Equal(0x0000, cpu.DE);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x28_BSLA_DE_B_4()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x28 // BSLA DE,B
        ]);

        // --- Act
        m.Cpu.DE = 0xffff;
        m.Cpu.B = 0x0c;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("DE");
        m.ShouldKeepMemory();

        Assert.Equal(0xf000, cpu.DE);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x29_BSRA_DE_B_ext_not_allowed()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x29 // BSRA DE,B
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
    public void Op_0x29_BSRA_DE_B_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x29 // BSRA DE,B
        ]);

        // --- Act
        m.Cpu.DE = 0xffff;
        m.Cpu.B = 0x05;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("DE");
        m.ShouldKeepMemory();

        Assert.Equal(0xffff, cpu.DE);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x29_BSRA_DE_B_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x29 // BSRA DE,B
        ]);

        // --- Act
        m.Cpu.DE = 0x13ff;
        m.Cpu.B = 0x65;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("DE");
        m.ShouldKeepMemory();

        Assert.Equal(0x009f, cpu.DE);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x29_BSRA_DE_B_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x29 // BSRA DE,B
        ]);

        // --- Act
        m.Cpu.DE = 0x12ff;
        m.Cpu.B = 0x12;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("DE");
        m.ShouldKeepMemory();

        Assert.Equal(0x0000, cpu.DE);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x29_BSRA_DE_B_4()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x29 // BSRA DE,B
        ]);

        // --- Act
        m.Cpu.DE = 0x1fff;
        m.Cpu.B = 0x0a;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("DE");
        m.ShouldKeepMemory();

        Assert.Equal(0x0007, cpu.DE);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x2A_BSRL_DE_B_ext_not_allowed()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x2a // BSRL DE,B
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
    public void Op_0x2A_BSRL_DE_B_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x2a // BSRL
        ]);

        // --- Act
        m.Cpu.DE = 0xffff;
        m.Cpu.B = 0x05;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("DE");
        m.ShouldKeepMemory();

        Assert.Equal(0x07ff, cpu.DE);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x2A_BSRL_DE_B_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x2a // BSRL DE,B
        ]);

        // --- Act
        m.Cpu.DE = 0x13ff;
        m.Cpu.B = 0x65;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("DE");
        m.ShouldKeepMemory();

        Assert.Equal(0x009f, cpu.DE);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x2A_BSRL_DE_B_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x2a // BSRL DE,B
        ]);

        // --- Act
        m.Cpu.DE = 0x12ff;
        m.Cpu.B = 0x12;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("DE");
        m.ShouldKeepMemory();

        Assert.Equal(0x0000, cpu.DE);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x2A_BSRL_DE_B_4()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x2a // BSRL DE,B
        ]);

        // --- Act
        m.Cpu.DE = 0x1fff;
        m.Cpu.B = 0x0a;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("DE");
        m.ShouldKeepMemory();

        Assert.Equal(0x0007, cpu.DE);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x2B_BSRF_DE_B_ext_not_allowed()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x2b // BSRF DE,B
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
    public void Op_0x2B_BSRF_DE_B_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x2b // BSRF DE,B
        ]);

        // --- Act
        m.Cpu.DE = 0xffff;
        m.Cpu.B = 0x05;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("DE");
        m.ShouldKeepMemory();

        Assert.Equal(0xffff, cpu.DE);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x2B_BSRF_DE_B_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x2b // BSRF DE,B
        ]);

        // --- Act
        m.Cpu.DE = 0x13ff;
        m.Cpu.B = 0x65;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("DE");
        m.ShouldKeepMemory();

        Assert.Equal(0xf89f, cpu.DE);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x2B_BSRF_DE_B_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x2b // BSRF DE,B
        ]);

        // --- Act
        m.Cpu.DE = 0x12ff;
        m.Cpu.B = 0x12;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("DE");
        m.ShouldKeepMemory();

        Assert.Equal(0xffff, cpu.DE);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x2B_BSRF_DE_B_4()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x2b // BSRF DE,B
        ]);

        // --- Act
        m.Cpu.DE = 0x1fff;
        m.Cpu.B = 0x0a;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("DE");
        m.ShouldKeepMemory();

        Assert.Equal(0xffc7, cpu.DE);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x2C_BRLC_DE_B_ext_not_allowed()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x2c // BRLC DE,B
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
    public void Op_0x2C_BRLC_DE_B_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x2c // BRLC DE,B
        ]);

        // --- Act
        m.Cpu.DE = 0xffff;
        m.Cpu.B = 0x05;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("DE");
        m.ShouldKeepMemory();

        Assert.Equal(0xffff, cpu.DE);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x2C_BRLC_DE_B_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x2c // BRCL DE,B
        ]);

        // --- Act
        m.Cpu.DE = 0x13ff;
        m.Cpu.B = 0x65;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("DE");
        m.ShouldKeepMemory();

        Assert.Equal(0x7fe2, cpu.DE);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x2C_BRLC_DE_B_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x2c // BRLC DE,B
        ]);

        // --- Act
        m.Cpu.DE = 0x12ff;
        m.Cpu.B = 0x12;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("DE");
        m.ShouldKeepMemory();

        Assert.Equal(0x4bfc, cpu.DE);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x2C_BRLC_DE_B_4()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x2c // BRLC DE,B
        ]);

        // --- Act
        m.Cpu.DE = 0x1fff;
        m.Cpu.B = 0x0a;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("DE");
        m.ShouldKeepMemory();

        Assert.Equal(0xfc7f, cpu.DE);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x30_MUL_D_E_ext_not_allowed()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x30 // MUL D,E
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
    public void Op_0x30_MUL_D_E_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd, true);
        m.InitCode([
          0x11,
      0x21,
      0x34, // LD DE,0x3421
      0xed,
      0x30 // MUL D,E
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("DE");
        Assert.Equal(0x06b4, cpu.DE);
        m.ShouldKeepMemory();

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0x30_MUL_D_E_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd, true);
        m.InitCode([
          0x11,
      0x34,
      0x21, // LD DE,0x2134
      0xed,
      0x30 // MUL D,E
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("DE");
        Assert.Equal(0x06b4, cpu.DE);
        m.ShouldKeepMemory();

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0x30_MUL_D_E_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd, true);
        m.InitCode([
          0x11,
      0xfe,
      0xbc, // LD DE,0xbcfe
      0xed,
      0x30 // MUL D,E
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("DE");
        Assert.Equal(0xba88, cpu.DE);
        m.ShouldKeepMemory();

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0x31_ADD_HL_A_ext_not_allowed()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x31 // ADD HL,A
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
    public void Op_0x31_ADD_HL_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd, true);
        m.InitCode([
          0x21,
      0x01,
      0x23, // LD HL,0x2301
      0xed,
      0x31 // ADD HL,A
        ]);

        // --- Act
        m.Cpu.A = 0xa2;
        var fBefore = m.Cpu.F;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL, F");
        // --- t80n.vhd ~762-785: carry is cleared (bit 16 of a zeroed variable), the other flags stay
        Assert.Equal(fBefore & 0xfe, cpu.F);
        Assert.Equal(0x23a3, cpu.HL);
        m.ShouldKeepMemory();

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0x32_ADD_DE_A_ext_not_allowed()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x32 // ADD DE,A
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
    public void Op_0x32_ADD_DE_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd, true);
        m.InitCode([
          0x11,
      0x01,
      0x23, // LD DE,0x2301
      0xed,
      0x32 // ADD DE,A
        ]);

        // --- Act
        m.Cpu.A = 0xa2;
        var fBefore = m.Cpu.F;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("DE, F");
        // --- t80n.vhd ~762-785: carry is cleared (bit 16 of a zeroed variable), the other flags stay
        Assert.Equal(fBefore & 0xfe, cpu.F);
        Assert.Equal(0x23a3, cpu.DE);
        m.ShouldKeepMemory();

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0x33_ADD_BC_A_ext_not_allowed()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x33 // ADD BC,A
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
    public void Op_0x33_ADD_BC_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd, true);
        m.InitCode([
          0x01,
      0x01,
      0x23, // LD BC,0x2301
      0xed,
      0x33 // ADD BC,A
        ]);

        // --- Act
        m.Cpu.A = 0xa2;
        var fBefore = m.Cpu.F;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("BC, F");
        // --- t80n.vhd ~762-785: carry is cleared (bit 16 of a zeroed variable), the other flags stay
        Assert.Equal(fBefore & 0xfe, cpu.F);
        Assert.Equal(0x23a3, cpu.BC);
        m.ShouldKeepMemory();

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0x34_ADD_HL_NN_ext_not_allowed()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x34 // ADD HL,NN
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
    public void Op_0x34_ADD_HL_NN()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd, true);
        m.InitCode([
          0x21,
      0x10,
      0x20, // LD HL,0x2010
      0xed,
      0x34,
      0x20,
      0x10 // ADD HL,0x1020
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL");
        Assert.Equal(0x3030, cpu.HL);
        m.ShouldKeepMemory();

        Assert.Equal(0x0007, cpu.PC);
        Assert.Equal(26, cpu.Tacts);
    }

    [Fact]
    public void Op_0x35_ADD_DE_NN_ext_not_allowed()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x35 // ADD DE,NN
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
    public void Op_0x35_ADD_DE_NN()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd, true);
        m.InitCode([
          0x11,
      0x10,
      0x20, // LD DE,0x2010
      0xed,
      0x35,
      0x20,
      0x10 // ADD DE,0x1020
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("DE");
        Assert.Equal(0x3030, cpu.DE);
        m.ShouldKeepMemory();

        Assert.Equal(0x0007, cpu.PC);
        Assert.Equal(26, cpu.Tacts);
    }

    [Fact]
    public void Op_0x36_ADD_BC_NN_ext_not_allowed()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x36 // ADD BC,NN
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
    public void Op_0x36_ADD_BC_NN()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd, true);
        m.InitCode([
          0x01,
      0x10,
      0x20, // LD BC,0x2010
      0xed,
      0x36,
      0x20,
      0x10 // ADD BC,0x1020
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("BC");
        Assert.Equal(0x3030, cpu.BC);
        m.ShouldKeepMemory();

        Assert.Equal(0x0007, cpu.PC);
        Assert.Equal(26, cpu.Tacts);
    }

    [Fact]
    public void Op_0x8A_PUSH_NN_ext_not_allowed()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x8a // PUSH NN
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
    public void Op_0x8A_PUSH_NN()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd, true);
        m.InitCode([
          0xed,
      0x8a,
      0x23,
      0xab, // PUSH 0x23ab
      0xe1 // POP HL
        ]);
        m.Cpu.SP = 0;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL");
        m.ShouldKeepMemory("fffe-ffff");
        Assert.Equal(0x23ab, cpu.HL);

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(33, cpu.Tacts);
    }

    [Fact]
    public void Op_0x90_OUTINB_ext_not_allowed()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x90 // OUTINB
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
    public void Op_0x90_OUTINB_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd, true);
        m.InitCode([
          0xed,
      0x90 // OUTINB
        ]);
        m.Cpu.BC = 0x10cc;
        m.Cpu.HL = 0x1000;
        m.Cpu.F = 0;
        m.Memory[m.Cpu.HL] = 0x29;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL");
        m.ShouldKeepMemory("1000");

        Assert.Equal(0x10, cpu.B);
        Assert.Equal(0xcc, cpu.C);
        Assert.Equal(0x1001, cpu.HL);

        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsNFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.Single(m.IoAccessLog);
        Assert.Equal(0x10cc, m.IoAccessLog[0].Address);
        Assert.Equal(0x29, m.IoAccessLog[0].Value);
        Assert.True(m.IoAccessLog[0].IsOutput);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(16, cpu.Tacts);
    }

    [Fact]
    public void Op_0x90_OUTINB_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd, true);
        m.InitCode([
          0xed,
      0x90 // OUTINB
        ]);
        m.Cpu.BC = 0x01cc;
        m.Cpu.HL = 0x1000;
        m.Cpu.F = 0;
        m.Memory[m.Cpu.HL] = 0x29;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL");
        m.ShouldKeepMemory("1000");

        Assert.Equal(0x01, cpu.B);
        Assert.Equal(0xcc, cpu.C);
        Assert.Equal(0x1001, cpu.HL);

        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsNFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.Single(m.IoAccessLog);
        Assert.Equal(0x01cc, m.IoAccessLog[0].Address);
        Assert.Equal(0x29, m.IoAccessLog[0].Value);
        Assert.True(m.IoAccessLog[0].IsOutput);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(16, cpu.Tacts);
    }

    [Fact]
    public void Op_0x90_OUTINB_preserves_flags()
    {
        // OUTINB must not modify F at all (D2 fix: removed incorrect flag computation)
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd, true);
        m.InitCode([
          0xed,
      0x90 // OUTINB
        ]);
        m.Cpu.BC = 0x10cc;
        m.Cpu.HL = 0x1000;
        // Set F to a non-zero value that includes S, Z, H, PV, N, C
        m.Cpu.F = 0xff;
        m.Memory[m.Cpu.HL] = 0x29;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        // F must be completely unchanged after OUTINB
        Assert.Equal(0xff, cpu.F);
        Assert.Equal(0x1001, cpu.HL);
        Assert.Equal(16, cpu.Tacts);
    }

    [Fact]
    public void Op_0x91_NEXTREG_N_N_ext_not_allowed()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x91 // NEXTREG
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
    public void Op_0x91_NEXTREG_N_N()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x91,
      0x13,
      0xac // NEXTREG 0x13,0xac
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters();
        m.ShouldKeepMemory();

        Assert.Single(m.TbBlueAccessLog);
        Assert.Equal(0x13, m.TbBlueAccessLog[0].Address);
        Assert.Equal(0xac, m.TbBlueAccessLog[0].Value);
        Assert.True(m.TbBlueAccessLog[0].IsOutput);

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(20, cpu.Tacts);
    }

    [Fact]
    public void Op_0x92_NEXTREG_N_A_ext_not_allowed()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x92 // NEXTREG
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
    public void Op_0x92_NEXTREG_N_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x92,
      0x13,
    ]);

        // --- Act
        m.Cpu.A = 0xac;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters();
        m.ShouldKeepMemory();

        Assert.Single(m.TbBlueAccessLog);
        Assert.Equal(0x13, m.TbBlueAccessLog[0].Address);
        Assert.Equal(0xac, m.TbBlueAccessLog[0].Value);
        Assert.True(m.TbBlueAccessLog[0].IsOutput);

        Assert.Equal(0x0003, cpu.PC);
        Assert.Equal(17, cpu.Tacts);
    }

    [Fact]
    public void Op_0x93_PIXELDN_ext_not_allowed()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x93 // PIXELDN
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
    public void Op_0x93_PIXELDN_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x93 // PIXELDN
        ]);

        // --- Act
        m.Cpu.HL = 0x4100;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL");
        m.ShouldKeepMemory();

        Assert.Equal(0x4200, cpu.HL);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x93_PIXELDN_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x93, // PIXELDN
    ]);

        // --- Act
        m.Cpu.HL = 0x4725;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL");
        m.ShouldKeepMemory();

        Assert.Equal(0x4045, cpu.HL);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x93_PIXELDN_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x93, // PIXELDN
    ]);

        // --- Act
        m.Cpu.HL = 0x47e6;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL");
        m.ShouldKeepMemory();

        Assert.Equal(0x4806, cpu.HL);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x94_PIXELAD_ext_not_allowed()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x94 // PIXELAD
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
    public void Op_0x94_PIXELAD_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x94 // PIXELAD
        ]);

        // --- Act
        m.Cpu.DE = 0x0000;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL");
        m.ShouldKeepMemory();

        Assert.Equal(0x4000, cpu.HL);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x94_PIXELAD_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x94 // PIXELAD
        ]);

        // --- Act
        m.Cpu.DE = 0x004a;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL");
        m.ShouldKeepMemory();

        Assert.Equal(0x4009, cpu.HL);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x94_PIXELAD_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x94 // PIXELAD
        ]);

        // --- Act
        m.Cpu.DE = 0x4a00;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL");
        m.ShouldKeepMemory();

        Assert.Equal(0x4a20, cpu.HL);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x94_PIXELAD_4()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x94 // PIXELAD
        ]);

        // --- Act
        m.Cpu.DE = 0x4aa3;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL");
        m.ShouldKeepMemory();

        Assert.Equal(0x4a34, cpu.HL);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x95_SETAE_ext_not_allowed()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x95, // SETAE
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
    public void Op_0x95_SETAE_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x95 // SETAE
        ]);

        // --- Act
        m.Cpu.E = 0x00;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("A");
        m.ShouldKeepMemory();

        Assert.Equal(0x80, cpu.A);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x95_SETAE_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x95 // SETAE
        ]);

        // --- Act
        m.Cpu.E = 0x03;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("A");
        m.ShouldKeepMemory();

        Assert.Equal(0x10, cpu.A);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x95_SETAE_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x95 // SETAE
        ]);

        // --- Act
        m.Cpu.E = 0x23;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("A");
        m.ShouldKeepMemory();

        Assert.Equal(0x10, cpu.A);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x95_SETAE_4()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x95 // SETAE
        ]);

        // --- Act
        m.Cpu.E = 0x4f;
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("A");
        m.ShouldKeepMemory();

        Assert.Equal(0x01, cpu.A);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x98_JP_C_ext_not_allowed()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x98, // JP (C)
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
    public void Op_0x98_JP_C_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x98 // SETAE
        ], 0xa123, 0xa123);

        // --- Act
        m.IoInputSequence.Add(0x41);
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters();
        m.ShouldKeepMemory();

        Assert.Equal(0x9040, cpu.PC);
        Assert.Equal(13, cpu.Tacts);
    }

    [Fact]
    public void Op_0x98_JP_C_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0x98 // SETAE
        ], 0xc123, 0xc123);

        // --- Act
        m.IoInputSequence.Add(0x41);
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters();
        m.ShouldKeepMemory();

        Assert.Equal(0xD040, cpu.PC);
        Assert.Equal(13, cpu.Tacts);
    }

    [Fact]
    public void Op_0xA4_LDIX_ext_not_allowed()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0xA4, // LDIX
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
    public void Op_0xA4_LDIX_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0xa4 // LDIX
        ]);
        m.Cpu.BC = 0x0010;
        m.Cpu.HL = 0x1000;
        m.Cpu.DE = 0x1001;
        m.Memory[m.Cpu.HL] = 0xa5;
        m.Memory[m.Cpu.DE] = 0x11;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("BC, DE, HL");
        m.ShouldKeepMemory("1001");

        Assert.Equal(0xa5, m.Memory[0x1001]);
        Assert.Equal(0x000f, cpu.BC);
        Assert.Equal(0x1001, cpu.HL);
        Assert.Equal(0x1002, cpu.DE);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(16, cpu.Tacts);
    }

    [Fact]
    public void Op_0xA4_LDIX_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0xa4 // LDIX
        ]);
        m.Cpu.A &= 0xa5;
        m.Cpu.BC = 0x0010;
        m.Cpu.HL = 0x1000;
        m.Cpu.DE = 0x1001;
        m.Memory[m.Cpu.HL] = 0xa5;
        m.Memory[m.Cpu.DE] = 0x11;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("BC, DE, HL");
        m.ShouldKeepMemory("1001");

        Assert.Equal(0x11, m.Memory[0x1001]);
        Assert.Equal(0x000f, cpu.BC);
        Assert.Equal(0x1001, cpu.HL);
        Assert.Equal(0x1002, cpu.DE);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(16, cpu.Tacts);
    }

    [Fact]
    public void Op_0xA5_LDWS_ext_not_allowed()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0xA5, // LDWS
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
    public void Op_0xA5_LDWS()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0xa5 // LDIX
        ]);
        m.Cpu.HL = 0x1000;
        m.Cpu.DE = 0x2001;
        m.Memory[m.Cpu.HL] = 0xa5;
        m.Memory[m.Cpu.DE] = 0x11;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("DE, HL, F");
        m.ShouldKeepMemory("2001");

        Assert.Equal(0xa5, m.Memory[0x2001]);
        Assert.Equal(0x1001, cpu.HL);
        Assert.Equal(0x2101, cpu.DE);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(14, cpu.Tacts);
    }

    [Fact]
    public void Op_0xA5_LDWS_sets_S_Z_H_PV_N_0_flags_based_on_INC_D_carry_from_D_1()
    {
        // D1 fix: ldws must set flags using the incFlags table (same as INC D).
        // The test uses D=0x0F so that after increment D=0x10, triggering H flag.
        // t80n_mcode.vhd ~2140: unlike INC r, LDWS does not set PreserveC, so C is the carry out of D + 1.
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0xa5 // LDWS
        ]);
        m.Cpu.HL = 0x1000;
        m.Cpu.DE = 0x0f00; // D=0x0F, E=0x00
        m.Cpu.F = 0x01;    // C flag set initially — cleared: no carry out of $0F + 1
        m.Memory[m.Cpu.HL] = 0x55;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        // D incremented from 0x0F to 0x10 — H flag must be set, N=0
        Assert.True(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.Equal(0x1000, cpu.DE); // D=0x10, E=0x00
        Assert.Equal(14, cpu.Tacts);
    }

    [Fact]
    public void Op_0xA5_LDWS_sets_Z_flag_when_D_wraps_to_0()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0xa5 // LDWS
        ]);
        m.Cpu.HL = 0x1000;
        m.Cpu.DE = 0xff01; // D=0xFF — will wrap to 0 on increment
        m.Cpu.F = 0x00;    // C clear — set: $FF + 1 carries out (no PreserveC, t80n_mcode.vhd ~2140)
        m.Memory[m.Cpu.HL] = 0x55;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        Assert.True(cpu.IsZFlagSet());
        Assert.False(cpu.IsNFlagSet());
        Assert.True(cpu.IsCFlagSet());
        Assert.Equal(0x0001, cpu.DE); // D wrapped to 0x00
        Assert.Equal(14, cpu.Tacts);
    }

    [Fact]
    public void Op_0xA5_LDWS_sets_PV_flag_when_D_overflows_0x7F()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0xa5 // LDWS
        ]);
        m.Cpu.HL = 0x1000;
        m.Cpu.DE = 0x7f00; // D=0x7F — overflow to 0x80 sets PV
        m.Cpu.F = 0x01;    // C set — cleared: no carry out of $7F + 1
        m.Memory[m.Cpu.HL] = 0x55;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        Assert.True(cpu.IsPvFlagSet());
        Assert.True(cpu.IsSFlagSet()); // 0x80 has bit 7 set
        Assert.False(cpu.IsNFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.Equal(0x8000, cpu.DE);
        Assert.Equal(14, cpu.Tacts);
    }

    [Fact]
    public void Op_0xAC_LDDX_ext_not_allowed()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0xAC, // LDDX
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
    public void Op_0xAC_LDDX_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0xac // LDDX
        ]);
        m.Cpu.BC = 0x0010;
        m.Cpu.HL = 0x1000;
        m.Cpu.DE = 0x1001;
        m.Memory[m.Cpu.HL] = 0xa5;
        m.Memory[m.Cpu.DE] = 0x11;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("BC, DE, HL");
        m.ShouldKeepMemory("1001");

        Assert.Equal(0xa5, m.Memory[0x1001]);
        Assert.Equal(0x000f, cpu.BC);
        Assert.Equal(0x0fff, cpu.HL);
        Assert.Equal(0x1002, cpu.DE);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(16, cpu.Tacts);
    }

    [Fact]
    public void Op_0xAC_LDDX_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction, true);
        m.InitCode([
          0xed,
      0xac // LDDX
        ]);
        m.Cpu.A &= 0xa5;
        m.Cpu.BC = 0x0010;
        m.Cpu.HL = 0x1000;
        m.Cpu.DE = 0x1001;
        m.Memory[m.Cpu.HL] = 0xa5;
        m.Memory[m.Cpu.DE] = 0x11;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("BC, DE, HL");
        m.ShouldKeepMemory("1001");

        Assert.Equal(0x11, m.Memory[0x1001]);
        Assert.Equal(0x000f, cpu.BC);
        Assert.Equal(0x0fff, cpu.HL);
        Assert.Equal(0x1002, cpu.DE);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(16, cpu.Tacts);
    }

    [Fact]
    public void Op_0xB4_LDIRX_ext_not_allowed()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0xB4, // LDIRX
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
    public void Op_0xB4_LDIRX_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd, true);
        m.InitCode([
          0xed,
      0xb4 // LDIRX
        ]);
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
        m.ShouldKeepRegisters("BC, DE, HL");
        m.ShouldKeepMemory("1000-1002");

        Assert.Equal(0xa5, m.Memory[0x1000]);
        Assert.Equal(0xa6, m.Memory[0x1001]);
        Assert.Equal(0xa7, m.Memory[0x1002]);
        Assert.Equal(0x0000, cpu.BC);
        Assert.Equal(0x1004, cpu.HL);
        Assert.Equal(0x1003, cpu.DE);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(58, cpu.Tacts);
    }

    [Fact]
    public void Op_0xB4_LDIRX_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd, true);
        m.InitCode([
          0xed,
      0xb4 // LDIRX
        ]);
        m.Cpu.A = 0xa6;
        m.Cpu.BC = 0x0003;
        m.Cpu.HL = 0x1001;
        m.Cpu.DE = 0x2000;
        m.Memory[m.Cpu.DE] = 0x11;
        m.Memory[m.Cpu.DE + 1] = 0x12;
        m.Memory[m.Cpu.DE + 2] = 0x13;
        m.Memory[m.Cpu.HL] = 0xa5;
        m.Memory[m.Cpu.HL + 1] = 0xa6;
        m.Memory[m.Cpu.HL + 2] = 0xa7;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("BC, DE, HL");
        m.ShouldKeepMemory("2000-2002");

        Assert.Equal(0xa5, m.Memory[0x2000]);
        Assert.Equal(0x12, m.Memory[0x2001]);
        Assert.Equal(0xa7, m.Memory[0x2002]);
        Assert.Equal(0x0000, cpu.BC);
        Assert.Equal(0x1004, cpu.HL);
        Assert.Equal(0x2003, cpu.DE);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(58, cpu.Tacts);
    }

    [Fact]
    public void Op_0xB7_LDPIRX_ext_not_allowed()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0xB7, // LDPIRX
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
    public void Op_0xB7_LPIRX_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd, true);
        m.InitCode([
          0xed,
      0xb7 // LPIRX
        ]);
        m.Cpu.BC = 0x0003;
        m.Cpu.HL = 0x1000;
        m.Cpu.DE = 0x2000;
        m.Memory[m.Cpu.HL] = 0xa5;
        m.Memory[m.Cpu.HL + 1] = 0xa6;
        m.Memory[m.Cpu.HL + 2] = 0xa7;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("BC, DE, HL");
        m.ShouldKeepMemory("2000-2002");

        Assert.Equal(0xa5, m.Memory[0x1000]);
        Assert.Equal(0xa6, m.Memory[0x1001]);
        Assert.Equal(0xa7, m.Memory[0x1002]);
        Assert.Equal(0x0000, cpu.BC);
        Assert.Equal(0x1000, cpu.HL);
        Assert.Equal(0x2003, cpu.DE);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(58, cpu.Tacts);
    }

    [Fact]
    public void Op_0xB7_LPIRX_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd, true);
        m.InitCode([
          0xed,
      0xb7 // LPIRX
        ]);
        m.Cpu.A = 0xa6;
        m.Cpu.BC = 0x0003;
        m.Cpu.HL = 0x1000;
        m.Cpu.DE = 0x2000;
        m.Memory[m.Cpu.HL] = 0xa5;
        m.Memory[m.Cpu.HL + 1] = 0xa6;
        m.Memory[m.Cpu.HL + 2] = 0xa7;
        m.Memory[m.Cpu.DE] = 0x11;
        m.Memory[m.Cpu.DE + 1] = 0x12;
        m.Memory[m.Cpu.DE + 2] = 0x13;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("BC, DE, HL");
        m.ShouldKeepMemory("2000-2002");

        Assert.Equal(0xa5, m.Memory[0x1000]);
        Assert.Equal(0xa6, m.Memory[0x1001]);
        Assert.Equal(0xa7, m.Memory[0x1002]);
        Assert.Equal(0x0000, cpu.BC);
        Assert.Equal(0x1000, cpu.HL);
        Assert.Equal(0x2003, cpu.DE);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(58, cpu.Tacts);
    }

    [Fact]
    public void Op_0xBC_LDDRX_ext_not_allowed()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0xBC, // LDDRX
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
    public void Op_0xBC_LDDRX_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd, true);
        m.InitCode([
          0xed,
      0xbc // LDDRX
        ]);
        m.Cpu.BC = 0x0003;
        m.Cpu.HL = 0x1001;
        m.Cpu.DE = 0x2000;
        m.Memory[m.Cpu.HL] = 0xa5;
        m.Memory[m.Cpu.HL - 1] = 0xa6;
        m.Memory[m.Cpu.HL - 2] = 0xa7;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("BC, DE, HL");
        m.ShouldKeepMemory("2000-2002");

        Assert.Equal(0xa5, m.Memory[0x2000]);
        Assert.Equal(0xa6, m.Memory[0x2001]);
        Assert.Equal(0xa7, m.Memory[0x2002]);
        Assert.Equal(0x0000, cpu.BC);
        Assert.Equal(0x0ffe, cpu.HL);
        Assert.Equal(0x2003, cpu.DE);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(58, cpu.Tacts);
    }

    [Fact]
    public void Op_0xBC_LDDRX_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd, true);
        m.InitCode([
          0xed,
      0xbc // LDDRX
        ]);
        m.Cpu.A = 0xa6;
        m.Cpu.BC = 0x0003;
        m.Cpu.HL = 0x1001;
        m.Cpu.DE = 0x2000;
        m.Memory[m.Cpu.HL] = 0xa5;
        m.Memory[m.Cpu.HL - 1] = 0xa6;
        m.Memory[m.Cpu.HL - 2] = 0xa7;
        m.Memory[m.Cpu.DE] = 0x11;
        m.Memory[m.Cpu.DE + 1] = 0x12;
        m.Memory[m.Cpu.DE + 2] = 0x13;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("BC, DE, HL");
        m.ShouldKeepMemory("2000-2002");

        Assert.Equal(0xa5, m.Memory[0x2000]);
        Assert.Equal(0x12, m.Memory[0x2001]);
        Assert.Equal(0xa7, m.Memory[0x2002]);
        Assert.Equal(0x0000, cpu.BC);
        Assert.Equal(0x0ffe, cpu.HL);
        Assert.Equal(0x2003, cpu.DE);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(58, cpu.Tacts);
    }
}

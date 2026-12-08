// Ported from the current Klive IDE's test/wasm/z80/standard-ops-f0.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 standard ops f0-ff
public class StandardOpsF0Tests
{
    [Fact]
    public void Op_0xF0_RET_P_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x32, // LD A,32H
      0xcd,
      0x06,
      0x00, // CALL 0006H
      0x76, // HALT
      0x87, // ADD A
      0xf0, // RET P
      0x3e,
      0x24, // LD A,24H
      0xc9 // RET
        ]);
        m.Cpu.SP = 0;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory("fffe-ffff");
        Assert.Equal(0x64, cpu.A);

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(43, cpu.Tacts);
    }

    [Fact]
    public void Op_0xF0_RET_P_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0xc0, // LD A,C0H
      0xcd,
      0x06,
      0x00, // CALL 0006H
      0x76, // HALT
      0x87, // ADD A
      0xf0, // RET P
      0x3e,
      0x24, // LD A,24H
      0xc9 // RET
        ]);
        m.Cpu.SP = 0;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory("fffe-ffff");
        Assert.Equal(0x24, cpu.A);

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(54, cpu.Tacts);
    }

    [Fact]
    public void Op_0xF1_POP_AF()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x01,
      0x52,
      0x23, // LD BC,2352H
      0xc5, // PUSH BC
      0xf1 // POP AF
        ]);
        m.Cpu.SP = 0;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF, BC");
        m.ShouldKeepMemory("fffe-ffff");
        Assert.Equal(0x2352, cpu.AF);

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(31, cpu.Tacts);
    }

    [Fact]
    public void Op_0xF2_JP_P_nn_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x32, // LD A,32H
      0x87, // ADD A
      0xf2,
      0x07,
      0x00, // JP P,0007H
      0x76, // HALT
      0x3e,
      0xaa, // LD A,AAH
      0x76 // HALT
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();
        Assert.Equal(0xaa, cpu.A);

        Assert.Equal(0x0009, cpu.PC);
        Assert.Equal(32, cpu.Tacts);
    }

    [Fact]
    public void Op_0xF2_JP_P_nn_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0xc0, // LD A,C0H
      0x87, // ADD A
      0xf2,
      0x07,
      0x00, // JP P,0007H
      0x76, // HALT
      0x3e,
      0xaa, // LD A,AAH
      0x76 // HALT
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();
        Assert.Equal(0x80, cpu.A);

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(25, cpu.Tacts);
    }

    [Fact]
    public void Op_0xF3_DI()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xf3 // DI
        ]);
        m.Cpu.Iff1 = true;
        m.Cpu.Iff2 = true;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters();
        m.ShouldKeepMemory();

        Assert.False(cpu.Iff1);
        Assert.False(cpu.Iff2);

        Assert.Equal(0x0001, cpu.PC);
        Assert.Equal(4, cpu.Tacts);
    }

    [Fact]
    public void Op_0xF4_CALL_P_nn_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x32, // LD A,32H
      0x87, // ADD A
      0xf4,
      0x07,
      0x00, // CALL P,0007H
      0x76, // HALT
      0x3e,
      0x24, // LD A,24H
      0xc9 // RET
        ]);
        m.Cpu.SP = 0;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory("fffe-ffff");
        Assert.Equal(0x24, cpu.A);

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(49, cpu.Tacts);
    }

    [Fact]
    public void Op_0xF4_CALL_P_nn_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0xc0, // LD A,C0H
      0x87, // ADD A
      0xf4,
      0x07,
      0x00, // CALL P,0007H
      0x76, // HALT
      0x3e,
      0x24, // LD A,24H
      0xc9 // RET
        ]);
        m.Cpu.SP = 0;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory("fffe-ffff");
        Assert.Equal(0x80, cpu.A);

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(25, cpu.Tacts);
    }

    [Fact]
    public void Op_0xF4_CALL_P_nn_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xf4, // CALL P,0010H
      0x10,
      0x00
        ]);
        m.Cpu.SP = 0;
        m.Cpu.F = 0x00;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("SP");
        m.ShouldKeepMemory("fffe-ffff");
        Assert.Equal(0x0010, cpu.PC);
        Assert.Single(m.StepOutStack);
        Assert.Equal(0x0003, m.StepOutStack[0]);
    }

    [Fact]
    public void Op_0xF5_PUSH_AF()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xf5, // PUSH AF
      0xc1 // POP BC
        ]);
        m.Cpu.SP = 0;
        m.Cpu.AF = 0x3456;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL, BC");
        m.ShouldKeepMemory("fffe-ffff");
        Assert.Equal(0x3456, cpu.BC);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(21, cpu.Tacts);
    }

    [Fact]
    public void Op_0xF6_OR_A_N()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0xf6,
      0x23 // OR 23H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();
        Assert.Equal(0x33, cpu.A);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(14, cpu.Tacts);
    }

    [Fact]
    public void Op_0xF7_RST_30()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0xf7 // RST 30H
        ]);
        m.Cpu.SP = 0;

        // --- Act
        m.Run();
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("SP");
        m.ShouldKeepMemory("fffe-ffff");
        Assert.Equal(0x12, cpu.A);
        Assert.Equal(0xfffe, cpu.SP);
        Assert.Equal(0x03, m.Memory[0xfffe]);
        Assert.Equal(0x00, m.Memory[0xffff]);

        Assert.Equal(0x0030, cpu.PC);
        Assert.Equal(18, cpu.Tacts);

        Assert.Single(m.StepOutStack);
        Assert.Equal(0x0003, m.StepOutStack[0]);
    }

    [Fact]
    public void Op_0xF9_LD_SP_HL()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x21,
      0x00,
      0x10, // LD HL,1000H
      0xf9 // LD SP,HL
        ]);
        m.Cpu.SP = 0;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("SP, HL");
        m.ShouldKeepMemory();
        Assert.Equal(0x1000, cpu.SP);

        Assert.Equal(0x004, cpu.PC);
        Assert.Equal(16, cpu.Tacts);
    }

    [Fact]
    public void Op_0xF8_RET_M_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0xc0, // LD A,C0H
      0xcd,
      0x06,
      0x00, // CALL 0006H
      0x76, // HALT
      0x87, // ADD A
      0xf8, // RET M
      0x3e,
      0x24, // LD A,24H
      0xc9 // RET
        ]);
        m.Cpu.SP = 0;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory("fffe-ffff");
        Assert.Equal(0x80, cpu.A);

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(43, cpu.Tacts);
    }

    [Fact]
    public void Op_0xF8_RET_M_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x32, // LD A,32H
      0xcd,
      0x06,
      0x00, // CALL 0006H
      0x76, // HALT
      0x87, // ADD A
      0xf8, // RET M
      0x3e,
      0x24, // LD A,24H
      0xc9 // RET
        ]);
        m.Cpu.SP = 0;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory("fffe-ffff");
        Assert.Equal(0x24, cpu.A);

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(54, cpu.Tacts);
    }

    [Fact]
    public void Op_0xFA_JP_M_nn_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0xc0, // LD A,C0H
      0x87, // ADD A
      0xfa,
      0x07,
      0x00, // JP M,0007H
      0x76, // HALT
      0x3e,
      0xaa, // LD A,AAH
      0x76 // HALT
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();
        Assert.Equal(0xaa, cpu.A);

        Assert.Equal(0x0009, cpu.PC);
        Assert.Equal(32, cpu.Tacts);
    }

    [Fact]
    public void Op_0xFA_JP_M_nn_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x32, // LD A,32H
      0x87, // ADD A
      0xfa,
      0x07,
      0x00, // JP M,0007H
      0x76, // HALT
      0x3e,
      0xaa, // LD A,AAH
      0x76 // HALT
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();
        Assert.Equal(0x64, cpu.A);

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(25, cpu.Tacts);
    }

    [Fact]
    public void Op_0xFB_EI()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xfb // EI
        ]);
        m.Cpu.Iff1 = false;
        m.Cpu.Iff2 = false;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters();
        m.ShouldKeepMemory();

        Assert.True(cpu.Iff1);
        Assert.True(cpu.Iff2);

        Assert.Equal(0x0001, cpu.PC);
        Assert.Equal(4, cpu.Tacts);
    }

    [Fact]
    public void Op_0xFC_CALL_M_nn_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0xc0, // LD A,C0H
      0x87, // ADD A
      0xfc,
      0x07,
      0x00, // CALL M,0007H
      0x76, // HALT
      0x3e,
      0x24, // LD A,24H
      0xc9 // RET
        ]);
        m.Cpu.SP = 0;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory("fffe-ffff");
        Assert.Equal(0x24, cpu.A);

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(49, cpu.Tacts);
    }

    [Fact]
    public void Op_0xFC_CALL_M_nn_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x32, // LD A,32H
      0x87, // ADD A
      0xfc,
      0x07,
      0x00, // CALL M,0007H
      0x76, // HALT
      0x3e,
      0x24, // LD A,24H
      0xc9 // RET
        ]);
        m.Cpu.SP = 0;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory("fffe-ffff");
        Assert.Equal(0x64, cpu.A);

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(25, cpu.Tacts);
    }

    [Fact]
    public void Op_0xFC_CALL_M_nn_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xfc, // CALL M,0010H
      0x10,
      0x00
        ]);
        m.Cpu.SP = 0;
        m.Cpu.F = 0xff;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("SP");
        m.ShouldKeepMemory("fffe-ffff");
        Assert.Equal(0x0010, cpu.PC);
        Assert.Single(m.StepOutStack);
        Assert.Equal(0x0003, m.StepOutStack[0]);
    }

    [Fact]
    public void Op_0xFE_CP_A_N()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xfe,
      0x24 // CP 24H
        ]);
        m.Cpu.A = 0x36;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(7, cpu.Tacts);
    }

    [Fact]
    public void Op_0xFF_RST_38()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0xff // RST 38H
        ]);
        m.Cpu.SP = 0;

        // --- Act
        m.Run();
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("SP");
        m.ShouldKeepMemory("fffe-ffff");
        Assert.Equal(0x12, cpu.A);
        Assert.Equal(0xfffe, cpu.SP);
        Assert.Equal(0x03, m.Memory[0xfffe]);
        Assert.Equal(0x00, m.Memory[0xffff]);

        Assert.Equal(0x0038, cpu.PC);
        Assert.Equal(18, cpu.Tacts);

        Assert.Single(m.StepOutStack);
        Assert.Equal(0x0003, m.StepOutStack[0]);
    }
}

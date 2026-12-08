// Ported from the current Klive IDE's test/wasm/z80/standard-ops-d0.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 standard ops d0-df
public class StandardOpsD0Tests
{
    [Fact]
    public void Op_0xD0_RET_NC_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x16, // LD A,16H
      0xcd,
      0x06,
      0x00, // CALL 0006H
      0x76, // HALT
      0xa7, // AND A
      0xd0, // RET NC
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
        Assert.Equal(0x16, cpu.A);

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(43, cpu.Tacts);
    }

    [Fact]
    public void Op_0xD0_RET_NC_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x16, // LD A,16H
      0xcd,
      0x06,
      0x00, // CALL 0006H
      0x76, // HALT
      0x37, // SCF
      0xd0, // RET NC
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
    public void Op_0xD1_POP_DE()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x21,
      0x52,
      0x23, // LD HL,2352H
      0xe5, // PUSH HL
      0xd1 // POP DE
        ]);
        m.Cpu.SP = 0;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL, DE");
        m.ShouldKeepMemory("fffe-ffff");
        Assert.Equal(0x2352, cpu.DE);

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(31, cpu.Tacts);
    }

    [Fact]
    public void Op_0xD2_JP_NC_nn_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x16, // LD A,16H
      0xa7, // AND A
      0xd2,
      0x07,
      0x00, // JP NC,0007H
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
    public void Op_0xD2_JP_NC_nn_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x16, // LD A,16H
      0x37, // SCF
      0xd2,
      0x07,
      0x00, // JP NC,0007H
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
        Assert.Equal(0x16, cpu.A);

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(25, cpu.Tacts);
    }

    [Fact]
    public void Op_0xD3_OUT_n_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x16, // LD A,16H
      0xd3,
      0x28 // OUT (N),A
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();

        Assert.Single(m.IoAccessLog);
        Assert.Equal(0x1628, m.IoAccessLog[0].Address);
        Assert.Equal(0x16, m.IoAccessLog[0].Value);
        Assert.True(m.IoAccessLog[0].IsOutput);

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0xD4_CALL_NC_nn_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x16, // LD A,16H
      0xa7, // AND A
      0xd4,
      0x07,
      0x00, // CALL NC,0007H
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
    public void Op_0xD4_CALL_NC_nn_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x16, // LD A,16H
      0x37, // SCF
      0xd4,
      0x07,
      0x00, // CALL NC,0007H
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
        Assert.Equal(0x16, cpu.A);

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(25, cpu.Tacts);
    }

    [Fact]
    public void Op_0xD4_CALL_NC_nn_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xd4, // CALL NC,0007H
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
    public void Op_0xD5_PUSH_DE()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x11,
      0x52,
      0x23, // LD DE,2352H
      0xd5, // PUSH DE
      0xe1 // POP HL
        ]);
        m.Cpu.SP = 0;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL, DE");
        m.ShouldKeepMemory("fffe-ffff");
        Assert.Equal(0x2352, cpu.HL);

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(31, cpu.Tacts);
    }

    [Fact]
    public void Op_0xD6_SUB_A_N()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x36, // LD A,36H
      0xd6,
      0x24 // SUB 24H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();
        Assert.Equal(0x12, cpu.A);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(14, cpu.Tacts);
    }

    [Fact]
    public void Op_0xD7_RST_10()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0xd7 // RST 10H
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

        Assert.Equal(0x0010, cpu.PC);
        Assert.Equal(18, cpu.Tacts);

        Assert.Single(m.StepOutStack);
        Assert.Equal(0x0003, m.StepOutStack[0]);
    }

    [Fact]
    public void Op_0xD8_RET_C_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x16, // LD A,16H
      0xcd,
      0x06,
      0x00, // CALL 0006H
      0x76, // HALT
      0x37, // SCF
      0xd8, // RET C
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
        Assert.Equal(0x16, cpu.A);

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(43, cpu.Tacts);
    }

    [Fact]
    public void Op_0xD8_RET_C_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x16, // LD A,16H
      0xcd,
      0x06,
      0x00, // CALL 0006H
      0x76, // HALT
      0xb7, // OR A
      0xd8, // RET C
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
    public void Op_0xD9_EXX()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0xd9 // EXX
        ]);
        m.Cpu.BC = 0xabcd;
        m.Cpu.BCAlt = 0x2345;
        m.Cpu.DE = 0xbcde;
        m.Cpu.DEAlt = 0x3456;
        m.Cpu.HL = 0xcdef;
        m.Cpu.HLAlt = 0x4567;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepMemory();

        Assert.Equal(0x2345, cpu.BC);
        Assert.Equal(0xabcd, cpu.BCAlt);
        Assert.Equal(0x3456, cpu.DE);
        Assert.Equal(0xbcde, cpu.DEAlt);
        Assert.Equal(0x4567, cpu.HL);
        Assert.Equal(0xcdef, cpu.HLAlt);

        Assert.Equal(0x0001, cpu.PC);
        Assert.Equal(4, cpu.Tacts);
    }

    [Fact]
    public void Op_0xDA_JP_C_nn_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x16, // LD A,16H
      0x37, // SCF
      0xda,
      0x07,
      0x00, // JP C,0007H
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
    public void Op_0xDA_JP_C_nn_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x16, // LD A,16H
      0xb7, // OR A
      0xda,
      0x07,
      0x00, // JP C,0007H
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
        Assert.Equal(0x16, cpu.A);

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(25, cpu.Tacts);
    }

    [Fact]
    public void Op_0xDB_IN_A_n()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x16, // LD A,16H
      0xdb,
      0x34 // IN A,(34H)
        ]);
        m.IoInputSequence.Add(0xd5);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();
        Assert.Equal(0xd5, cpu.A);

        Assert.Single(m.IoAccessLog);
        Assert.Equal(0x1634, m.IoAccessLog[0].Address);
        Assert.Equal(0xd5, m.IoAccessLog[0].Value);
        Assert.False(m.IoAccessLog[0].IsOutput);

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0xDC_CALL_C_nn_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x16, // LD A,16H
      0x37, // SCF
      0xdc,
      0x07,
      0x00, // CALL C,0007H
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
    public void Op_0xDC_CALL_C_nn_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x16, // LD A,16H
      0xb7, // OR A
      0xdc,
      0x07,
      0x00, // CALL C,0007H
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
        Assert.Equal(0x16, cpu.A);

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(25, cpu.Tacts);
    }

    [Fact]
    public void Op_0xDC_CALL_C_nn_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xdc, // CALL C,0007H
      0x10,
      0x00
        ]);
        m.Cpu.SP = 0;
        m.Cpu.F = 0x01;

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
    public void Op_0xDE_SBC_A_N()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x36, // LD A,36H
      0x37, // SCF
      0xde,
      0x24 // SBC 24H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();
        Assert.Equal(0x11, cpu.A);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0xDF_RST_18()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0xdf // RST 18H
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

        Assert.Equal(0x0018, cpu.PC);
        Assert.Equal(18, cpu.Tacts);

        Assert.Single(m.StepOutStack);
        Assert.Equal(0x0003, m.StepOutStack[0]);
    }
}

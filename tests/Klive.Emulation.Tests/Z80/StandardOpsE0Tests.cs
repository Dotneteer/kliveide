// Ported from the current Klive IDE's test/wasm/z80/standard-ops-e0.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 standard ops e0-ef
public class StandardOpsE0Tests
{
    [Fact]
    public void Op_0xE0_RET_PO_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x2a, // LD A,2AH
      0xcd,
      0x06,
      0x00, // CALL 0006H
      0x76, // HALT
      0x87, // ADD A
      0xe0, // RET PO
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
        Assert.Equal(0x54, cpu.A);

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(43, cpu.Tacts);
    }

    [Fact]
    public void Op_0xE0_RET_PO_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x88, // LD A,88H
      0xcd,
      0x06,
      0x00, // CALL 0006H
      0x76, // HALT
      0x87, // ADD A
      0xe0, // RET PO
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
    public void Op_0xE1_POP_HL()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x01,
      0x52,
      0x23, // LD BC,2352H
      0xc5, // PUSH BC
      0xe1 // POP HL
        ]);
        m.Cpu.SP = 0;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL, BC");
        m.ShouldKeepMemory("fffe-ffff");
        Assert.Equal(0x2352, cpu.HL);

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(31, cpu.Tacts);
    }

    [Fact]
    public void Op_0xE2_JP_PO_nn_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x2a, // LD A,2AH
      0x87, // ADD A
      0xe2,
      0x07,
      0x00, // JP PO,0007H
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
    public void Op_0xE2_JP_PO_nn_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x88, // LD A,88H
      0x87, // ADD A
      0xe2,
      0x07,
      0x00, // JP PO,0007H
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
        Assert.Equal(0x10, cpu.A);

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(25, cpu.Tacts);
    }

    [Fact]
    public void Op_0xE3_EX_SP_HL()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x31,
      0x00,
      0x10, // LD SP, 1000H
      0x21,
      0x34,
      0x12, // LD HL, 1234H
      0xe3 // EX (SP),HL
        ]);
        m.Cpu.SP = 0;
        m.Memory[0x1000] = 0x78;
        m.Memory[0x1001] = 0x56;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("SP, HL");
        m.ShouldKeepMemory("1000-1001");
        Assert.Equal(0x5678, cpu.HL);

        Assert.Equal(0x0007, cpu.PC);
        Assert.Equal(39, cpu.Tacts);
    }

    [Fact]
    public void Op_0xE4_CALL_PO_nn_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x2a, // LD A,2AH
      0x87, // ADD A
      0xe4,
      0x07,
      0x00, // CALL PO,0007H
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
    public void Op_0xE4_CALL_PO_nn_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x88, // LD A,88H
      0x87, // ADD A
      0xe4,
      0x07,
      0x00, // CALL PO,0007H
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
        Assert.Equal(0x10, cpu.A);

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(25, cpu.Tacts);
    }

    [Fact]
    public void Op_0xE4_CALL_PO_nn_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xe4, // CALL PO,0010H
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
    public void Op_0xE5_PUSH_HL()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x21,
      0x52,
      0x23, // LD HL,2352H
      0xe5, // PUSH HL
      0xc1 // POP BC
        ]);
        m.Cpu.SP = 0;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL, BC");
        m.ShouldKeepMemory("fffe-ffff");
        Assert.Equal(0x2352, cpu.BC);

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(31, cpu.Tacts);
    }

    [Fact]
    public void Op_0xE6_AND_A_N()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0xe6,
      0x23 // AND 23H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();
        Assert.Equal(0x02, cpu.A);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.True(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(14, cpu.Tacts);
    }

    [Fact]
    public void Op_0xE7_RST_20()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0xe7 // RST 20H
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

        Assert.Equal(0x0020, cpu.PC);
        Assert.Equal(18, cpu.Tacts);

        Assert.Single(m.StepOutStack);
        Assert.Equal(0x0003, m.StepOutStack[0]);
    }

    [Fact]
    public void Op_0xE8_RET_PE_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x88, // LD A,88H
      0xcd,
      0x06,
      0x00, // CALL 0006H
      0x76, // HALT
      0x87, // ADD A
      0xe8, // RET PE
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
        Assert.Equal(0x10, cpu.A);

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(43, cpu.Tacts);
    }

    [Fact]
    public void Op_0xE9_JP_HL()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x21,
      0x00,
      0x10, // LD HL, 1000H
      0xe9 // JP (HL)
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL");
        m.ShouldKeepMemory();

        Assert.Equal(0x1000, cpu.PC);
        Assert.Equal(14, cpu.Tacts);
    }

    [Fact]
    public void Op_0xE8_RET_PE_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x2a, // LD A,2AH
      0xcd,
      0x06,
      0x00, // CALL 0006H
      0x76, // HALT
      0x87, // ADD A
      0xe8, // RET PE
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
    public void Op_0xEA_JP_PE_nn_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x88, // LD A,88H
      0x87, // ADD A
      0xea,
      0x07,
      0x00, // JP PE,0007H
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
    public void Op_0xEA_JP_PE_nn_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x2a, // LD A,2AH
      0x87, // ADD A
      0xea,
      0x07,
      0x00, // JP PE,0007H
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
        Assert.Equal(0x54, cpu.A);

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(25, cpu.Tacts);
    }

    [Fact]
    public void Op_0xEB_EX_DE_HL()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x21,
      0x34,
      0x12, // LD HL,1234H
      0x11,
      0x78,
      0x56, // LD DE,5678H
      0xeb // EX DE,HL
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("DE, HL");
        m.ShouldKeepMemory();
        Assert.Equal(0x1234, cpu.DE);
        Assert.Equal(0x5678, cpu.HL);

        Assert.Equal(0x0007, cpu.PC);
        Assert.Equal(24, cpu.Tacts);
    }

    [Fact]
    public void Op_0xEC_CALL_PE_nn_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x88, // LD A,88H
      0x87, // ADD A
      0xec,
      0x07,
      0x00, // CALL PE,0007H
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
    public void Op_0xEC_CALL_PE_nn_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x2a, // LD A,2AH
      0x87, // ADD A
      0xec,
      0x07,
      0x00, // CALL PE,0007H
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
        Assert.Equal(0x54, cpu.A);

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(25, cpu.Tacts);
    }

    [Fact]
    public void Op_0xEC_CALL_PE_nn_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcc, // CALL Z,0002H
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
    public void Op_0xEE_XOR_A_N()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0xee,
      0x23 // XOR 23H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();
        Assert.Equal(0x31, cpu.A);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(14, cpu.Tacts);
    }

    [Fact]
    public void Op_0xEF_RST_28()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0xef // RST 28H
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

        Assert.Equal(0x0028, cpu.PC);
        Assert.Equal(18, cpu.Tacts);

        Assert.Single(m.StepOutStack);
        Assert.Equal(0x0003, m.StepOutStack[0]);
    }
}

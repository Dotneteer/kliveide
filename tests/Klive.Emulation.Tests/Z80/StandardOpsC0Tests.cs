// Ported from the current Klive IDE's test/wasm/z80/standard-ops-c0.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 standard ops c0-cf
public class StandardOpsC0Tests
{
    [Fact]
    public void Op_0xC0_RET_NZ_1()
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
      0xc0, // RET NZ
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
    public void Op_0xC0_RET_NZ_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x00, // LD A,00H
      0xcd,
      0x06,
      0x00, // CALL 0006H
      0x76, // HALT
      0xb7, // OR A
      0xc0, // RET NZ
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
    public void Op_0xC1_POP_BC()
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
    public void Op_0xC2_JP_NZ_nn_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x16, // LD A,16H
      0xb7, // OR A
      0xc2,
      0x07,
      0x00, // JP NZ,0007H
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
    public void Op_0xC2_JP_NZ_nn_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x00, // LD A,00H
      0xb7, // OR A
      0xc2,
      0x07,
      0x00, // JP NZ,0007H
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
        Assert.Equal(0x00, cpu.A);

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(25, cpu.Tacts);
    }

    [Fact]
    public void Op_0xC3_JP_nn()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x16, // LD A,16H
      0xc3,
      0x06,
      0x00, // JP 0006H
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

        Assert.Equal(0x0008, cpu.PC);
        Assert.Equal(28, cpu.Tacts);
    }

    [Fact]
    public void Op_0xC4_CALL_NZ_nn_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x16, // LD A,16H
      0xb7, // OR A
      0xc4,
      0x07,
      0x00, // CALL NZ,0007H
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
    public void Op_0xC4_CALL_NZ_nn_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x00, // LD A,00H
      0xb7, // OR A
      0xc4,
      0x07,
      0x00, // CALL NZ,0007H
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
        Assert.Equal(0x00, cpu.A);

        Assert.Equal(0x0006, cpu.PC);
        Assert.Equal(25, cpu.Tacts);
    }

    [Fact]
    public void Op_0xC4_CALL_NZ_nn_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xc4, // CALL NZ,0002H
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
    public void Op_0xC5_PUSH_BC()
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
    public void Op_0xC6_ADD_A_N()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0xc6,
      0x24 // ADD,24H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();
        Assert.Equal(0x36, cpu.A);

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
    public void Op_0xC7_RST_00_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0xc7 // RST 0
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

        Assert.Equal(0x0000, cpu.PC);
        Assert.Equal(18, cpu.Tacts);

        Assert.Single(m.StepOutStack);
        Assert.Equal(0x0003, m.StepOutStack[0]);
    }

    [Fact]
    public void Op_0xC8_RET_Z_1()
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
      0xaf, // XOR A
      0xc8, // RET Z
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
        Assert.Equal(0x00, cpu.A);

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(43, cpu.Tacts);
    }

    [Fact]
    public void Op_0xC8_RET_Z_2()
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
      0xc8, // RET Z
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
    public void Op_0xC9_RET()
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
      0xc9 // RET
        ]);
        m.Cpu.SP = 0;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory("fffe-ffff");

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(38, cpu.Tacts);
    }

    [Fact]
    public void Op_0xCA_JP_Z_nn_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x16, // LD A,16H
      0xaf, // XOR A
      0xca,
      0x07,
      0x00, // JP Z,0007H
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
    public void Op_0xCA_JP_Z_nn_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x16, // LD A,16H
      0xb7, // OR A
      0xca,
      0x07,
      0x00, // JP Z,0007H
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
    public void Op_0xCC_CALL_Z_nn_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x16, // LD A,16H
      0xaf, // XOR A
      0xcc,
      0x07,
      0x00, // CALL Z,0007H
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
    public void Op_0xCC_CALL_Z_nn_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x16, // LD A,16H
      0xb7, // OR A
      0xcc,
      0x07,
      0x00, // CALL Z,0007H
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
    public void Op_0xCC_CALL_Z_nn_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xcc, // CALL Z,0002H
      0x10,
      0x00
        ]);
        m.Cpu.SP = 0;
        m.Cpu.F = 0x40;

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
    public void Op_0xCD_CALL_nn()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilHalt);
        m.InitCode([
          0x3e,
      0x16, // LD A,16H
      0xb7, // OR A
      0xcd,
      0x07,
      0x00, // CALL Z,0007H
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

        Assert.Single(m.StepOutStack);
        Assert.Equal(0x0006, m.StepOutStack[0]);
    }

    [Fact]
    public void Op_0xCE_ADC_A_N()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0x37, // SCF
      0xce,
      0x24 // ADC,24H
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();
        Assert.Equal(0x37, cpu.A);

        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0xCF_RST_08()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0x3e,
      0x12, // LD A,12H
      0xcf // RST 8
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

        Assert.Equal(0x0008, cpu.PC);
        Assert.Equal(18, cpu.Tacts);

        Assert.Single(m.StepOutStack);
        Assert.Equal(0x0003, m.StepOutStack[0]);
    }
}

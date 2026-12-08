// Ported from the current Klive IDE's test/wasm/z80/ext-ops-70.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 extended ops 70-7f
public class ExtOps70Tests
{
    [Fact]
    public void Op_0x70_IN_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x70 // IN (C)
        ]);
        m.IoInputSequence.Add(0xd5);
        m.Cpu.BC = 0x1234;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("F");
        m.ShouldKeepMemory();

        Assert.Single(m.IoAccessLog);
        Assert.Equal(0x1234, m.IoAccessLog[0].Address);
        Assert.Equal(0xd5, m.IoAccessLog[0].Value);
        Assert.False(m.IoAccessLog[0].IsOutput);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(12, cpu.Tacts);
    }

    [Fact]
    public void Op_0x71_OUT_C_0()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x71 // OUT (C),0
        ]);
        m.IoInputSequence.Add(0xd5);
        m.Cpu.BC = 0x1234;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters();
        m.ShouldKeepMemory();

        Assert.Single(m.IoAccessLog);
        Assert.Equal(0x1234, m.IoAccessLog[0].Address);
        Assert.Equal(0x00, m.IoAccessLog[0].Value);
        Assert.True(m.IoAccessLog[0].IsOutput);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(12, cpu.Tacts);
    }

    [Fact]
    public void Op_0x72_SBC_HL_SP()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x72 // SBC HL,SP
        ]);
        m.Cpu.F |= 0x01;
        m.Cpu.HL = 0x3456;
        m.Cpu.SP = 0x1234;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL, F");
        m.ShouldKeepMemory();

        Assert.Equal(0x2221, cpu.HL);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x73_LD_nn_SP()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x73,
      0x00,
      0x10 // LD (1000H),SP
        ]);
        m.Cpu.SP = 0x1234;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters();
        m.ShouldKeepMemory("1000-1001");

        Assert.Equal(0x34, m.Memory[0x1000]);
        Assert.Equal(0x12, m.Memory[0x1001]);

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(20, cpu.Tacts);
    }

    [Fact]
    public void Op_0x74_NEG()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x74 // NEG
        ]);
        m.Cpu.A = 0x03;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();

        Assert.Equal(0xfd, cpu.A);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x75_RETN()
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
      0xed,
      0x75 // RETN
        ]);
        m.Cpu.Iff1 = false;
        m.Cpu.SP = 0x0000;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory("fffe-ffff");

        Assert.Equal(m.Cpu.Iff2, m.Cpu.Iff1);

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(42, cpu.Tacts);
    }

    [Fact]
    public void Op_0x76_IM_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x76 // IM 1
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters();
        m.ShouldKeepMemory();

        Assert.Equal(1, m.Cpu.InterruptMode);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x78_IN_A_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x78 // IN A,(C)
        ]);
        m.IoInputSequence.Add(0xd5);
        m.Cpu.BC = 0x1234;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();

        Assert.Equal(0xd5, cpu.A);
        Assert.Single(m.IoAccessLog);
        Assert.Equal(0x1234, m.IoAccessLog[0].Address);
        Assert.Equal(0xd5, m.IoAccessLog[0].Value);
        Assert.False(m.IoAccessLog[0].IsOutput);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(12, cpu.Tacts);
    }

    [Fact]
    public void Op_0x79_OUT_C_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x79 // OUT (C),A
        ]);
        m.IoInputSequence.Add(0xd5);
        m.Cpu.BC = 0x1234;
        m.Cpu.A = 0x3c;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters();
        m.ShouldKeepMemory();

        Assert.Single(m.IoAccessLog);
        Assert.Equal(0x1234, m.IoAccessLog[0].Address);
        Assert.Equal(0x3c, m.IoAccessLog[0].Value);
        Assert.True(m.IoAccessLog[0].IsOutput);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(12, cpu.Tacts);
    }

    [Fact]
    public void Op_0x7A_ADC_HL_SP()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x7a // ADC HL,SP
        ]);
        m.Cpu.F |= 0x01;
        m.Cpu.HL = 0x1111;
        m.Cpu.SP = 0x1234;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL, F");
        m.ShouldKeepMemory();

        Assert.Equal(0x2346, cpu.HL);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x7B_LD_SP_nn()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x7b,
      0x00,
      0x10 // LD SP,(1000H)
        ]);
        m.Memory[0x1000] = 0x34;
        m.Memory[0x1001] = 0x12;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("SP");
        m.ShouldKeepMemory();

        Assert.Equal(0x1234, cpu.SP);

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(20, cpu.Tacts);
    }

    [Fact]
    public void Op_0x7C_NEG()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x7c // NEG
        ]);
        m.Cpu.A = 0x03;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();

        Assert.Equal(0xfd, cpu.A);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x7D_RETN()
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
      0xed,
      0x7d // RETN
        ]);
        m.Cpu.Iff1 = false;
        m.Cpu.SP = 0x0000;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory("fffe-ffff");

        Assert.Equal(m.Cpu.Iff2, m.Cpu.Iff1);

        Assert.Equal(0x0005, cpu.PC);
        Assert.Equal(42, cpu.Tacts);
    }

    [Fact]
    public void Op_0x7E_IM_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x7e // IM 2
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters();
        m.ShouldKeepMemory();

        Assert.Equal(2, m.Cpu.InterruptMode);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }
}

// Ported from the current Klive IDE's test/wasm/z80/ext-ops-50.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 extended ops 50-5f
public class ExtOps50Tests
{
    [Fact]
    public void Op_0x50_IN_D_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x50 // IN D,(C)
        ]);
        m.IoInputSequence.Add(0xd5);
        m.Cpu.BC = 0x1234;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("D, F");
        m.ShouldKeepMemory();

        Assert.Equal(0xd5, cpu.D);
        Assert.Single(m.IoAccessLog);
        Assert.Equal(0x1234, m.IoAccessLog[0].Address);
        Assert.Equal(0xd5, m.IoAccessLog[0].Value);
        Assert.False(m.IoAccessLog[0].IsOutput);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(12, cpu.Tacts);
    }

    [Fact]
    public void Op_0x51_OUT_C_D()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x51 // OUT (C),D
        ]);
        m.IoInputSequence.Add(0xd5);
        m.Cpu.BC = 0x1234;
        m.Cpu.DE = 0x3c3c;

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
    public void Op_0x52_SBC_HL_DE()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x52 // SBC HL,DE
        ]);
        m.Cpu.F |= 0x01;
        m.Cpu.HL = 0x3456;
        m.Cpu.DE = 0x1234;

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
    public void Op_0x53_LD_nn_DE()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x53,
      0x00,
      0x10 // LD (1000H),DE
        ]);
        m.Cpu.DE = 0x1234;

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
    public void Op_0x54_NEG()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x54 // NEG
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
    public void Op_0x55_RETN()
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
      0x55 // RETN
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
    public void Op_0x56_IM_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x56 // IM 1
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
    public void Op_0x57_LD_A_I_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x57 // LD A,I
        ]);
        m.Cpu.I = 0xd5;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();

        Assert.Equal(0xd5, m.Cpu.A);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(9, cpu.Tacts);
    }

    [Fact]
    public void Op_0x57_LD_A_I_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x57 // LD A,I
        ]);
        m.Cpu.I = 0xd5;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();

        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0xd5, m.Cpu.A);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(9, cpu.Tacts);
    }

    [Fact]
    public void Op_0x57_LD_A_I_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x57 // LD A,I
        ]);
        m.Cpu.I = 0xd5;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();

        Assert.True(cpu.IsSFlagSet());

        Assert.Equal(0xd5, m.Cpu.A);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(9, cpu.Tacts);
    }

    [Fact]
    public void Op_0x57_LD_A_I_4()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x57 // LD A,I
        ]);
        m.Cpu.I = 0x25;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();

        Assert.False(cpu.IsSFlagSet());

        Assert.Equal(0x25, m.Cpu.A);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(9, cpu.Tacts);
    }

    [Fact]
    public void Op_0x57_LD_A_I_5()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x57 // LD A,I
        ]);
        m.Cpu.I = 0x00;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();

        Assert.True(cpu.IsZFlagSet());

        Assert.Equal(0x00, m.Cpu.A);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(9, cpu.Tacts);
    }

    [Fact]
    public void Op_0x57_LD_A_I_6()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x57 // LD A,I
        ]);
        m.Cpu.I = 0x25;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();

        Assert.False(cpu.IsZFlagSet());

        Assert.Equal(0x25, m.Cpu.A);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(9, cpu.Tacts);
    }

    [Fact]
    public void Op_0x57_LD_A_I_7()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x57 // LD A,I
        ]);
        m.Cpu.I = 0x25;
        m.Cpu.Iff2 = false;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();

        Assert.False(cpu.IsPvFlagSet());

        Assert.Equal(0x25, m.Cpu.A);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(9, cpu.Tacts);
    }

    [Fact]
    public void Op_0x57_LD_A_I_8()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x57 // LD A,I
        ]);
        m.Cpu.I = 0x25;
        m.Cpu.Iff2 = true;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();

        Assert.True(cpu.IsPvFlagSet());

        Assert.Equal(0x25, m.Cpu.A);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(9, cpu.Tacts);
    }

    [Fact]
    public void Op_0x57_LD_A_I_9()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x57 // LD A,I
        ]);
        m.Cpu.I = 0x25;
        m.Cpu.F |= 0x01;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();

        Assert.True(cpu.IsCFlagSet());

        Assert.Equal(0x25, m.Cpu.A);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(9, cpu.Tacts);
    }

    [Fact]
    public void Op_0x57_LD_A_I_10()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x57 // LD A,I
        ]);
        m.Cpu.I = 0x25;
        m.Cpu.F &= 0xfe;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();

        Assert.False(cpu.IsCFlagSet());

        Assert.Equal(0x25, m.Cpu.A);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(9, cpu.Tacts);
    }

    [Fact]
    public void Op_0x58_IN_E_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x58 // IN E,(C)
        ]);
        m.IoInputSequence.Add(0xd5);
        m.Cpu.BC = 0x1234;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("E, F");
        m.ShouldKeepMemory();

        Assert.Equal(0xd5, cpu.E);
        Assert.Single(m.IoAccessLog);
        Assert.Equal(0x1234, m.IoAccessLog[0].Address);
        Assert.Equal(0xd5, m.IoAccessLog[0].Value);
        Assert.False(m.IoAccessLog[0].IsOutput);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(12, cpu.Tacts);
    }

    [Fact]
    public void Op_0x59_OUT_C_E()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x59 // OUT (C),E
        ]);
        m.IoInputSequence.Add(0xd5);
        m.Cpu.BC = 0x1234;
        m.Cpu.DE = 0x3c3c;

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
    public void Op_0x5A_ADC_HL_DE()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x5a // ADC HL,DE
        ]);
        m.Cpu.F |= 0x01;
        m.Cpu.HL = 0x1111;
        m.Cpu.DE = 0x1234;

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
    public void Op_0x5B_LD_DE_nn()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x5b,
      0x00,
      0x10 // LD DE,(1000H)
        ]);
        m.Memory[0x1000] = 0x34;
        m.Memory[0x1001] = 0x12;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("DE");
        m.ShouldKeepMemory();

        Assert.Equal(0x1234, cpu.DE);

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(20, cpu.Tacts);
    }

    [Fact]
    public void Op_0x5C_NEG()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x5c // NEG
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
    public void Op_0x5D_RETN()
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
      0x5d // RETN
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
    public void Op_0x5E_IM_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x5e // IM 2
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

    [Fact]
    public void Op_0x5F_LD_A_R_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x5f // LD A,R
        ]);
        m.Cpu.R = 0xd5;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();

        Assert.Equal(0xd7, m.Cpu.A);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(9, cpu.Tacts);
    }

    [Fact]
    public void Op_0x5F_LD_A_R_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x5f // LD A,R
        ]);
        m.Cpu.R = 0xd3;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();

        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0xd5, m.Cpu.A);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(9, cpu.Tacts);
    }

    [Fact]
    public void Op_0x5F_LD_A_R_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x5f // LD A,R
        ]);
        m.Cpu.R = 0xd3;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();

        Assert.True(cpu.IsSFlagSet());

        Assert.Equal(0xd5, m.Cpu.A);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(9, cpu.Tacts);
    }

    [Fact]
    public void Op_0x5F_LD_A_R_4()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x5f // LD A,R
        ]);
        m.Cpu.R = 0x23;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();

        Assert.False(cpu.IsSFlagSet());

        Assert.Equal(0x25, m.Cpu.A);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(9, cpu.Tacts);
    }

    [Fact]
    public void Op_0x5F_LD_A_R_5()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x5f // LD A,R
        ]);
        m.Cpu.R = 0x7e;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();

        Assert.True(cpu.IsZFlagSet());

        Assert.Equal(0x00, m.Cpu.A);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(9, cpu.Tacts);
    }

    [Fact]
    public void Op_0x5F_LD_A_R_6()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x5f // LD A,R
        ]);
        m.Cpu.R = 0x23;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();

        Assert.False(cpu.IsZFlagSet());

        Assert.Equal(0x25, m.Cpu.A);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(9, cpu.Tacts);
    }

    [Fact]
    public void Op_0x5F_LD_A_R_7()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x5f // LD A,R
        ]);
        m.Cpu.R = 0x23;
        m.Cpu.Iff2 = false;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();

        Assert.False(cpu.IsPvFlagSet());

        Assert.Equal(0x25, m.Cpu.A);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(9, cpu.Tacts);
    }

    [Fact]
    public void Op_0x5F_LD_A_R_8()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x5f // LD A,R
        ]);
        m.Cpu.R = 0x23;
        m.Cpu.Iff2 = true;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();

        Assert.True(cpu.IsPvFlagSet());

        Assert.Equal(0x25, m.Cpu.A);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(9, cpu.Tacts);
    }

    [Fact]
    public void Op_0x5F_LD_A_R_9()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x5f // LD A,R
        ]);
        m.Cpu.R = 0x23;
        m.Cpu.F |= 0x01;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();

        Assert.True(cpu.IsCFlagSet());

        Assert.Equal(0x25, m.Cpu.A);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(9, cpu.Tacts);
    }

    [Fact]
    public void Op_0x5F_LD_A_R_10()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x5f // LD A,R
        ]);
        m.Cpu.R = 0x23;
        m.Cpu.F &= 0xfe;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory();

        Assert.False(cpu.IsCFlagSet());

        Assert.Equal(0x25, m.Cpu.A);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(9, cpu.Tacts);
    }
}

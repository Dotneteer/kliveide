// Ported from the current Klive IDE's test/wasm/z80/ext-ops-40.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 extended ops 40-4f
public class ExtOps40Tests
{
    [Fact]
    public void Op_0x40_IN_B_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x40 // IN B,(C)
        ]);
        m.IoInputSequence.Add(0xd5);
        m.Cpu.BC = 0x1234;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("B, F");
        m.ShouldKeepMemory();

        Assert.Equal(0xd5, cpu.B);
        Assert.Single(m.IoAccessLog);
        Assert.Equal(0x1234, m.IoAccessLog[0].Address);
        Assert.Equal(0xd5, m.IoAccessLog[0].Value);
        Assert.False(m.IoAccessLog[0].IsOutput);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(12, cpu.Tacts);
    }

    [Fact]
    public void Op_0x41_OUT_C_B()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x41 // OUT (C),B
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
        Assert.Equal(0x12, m.IoAccessLog[0].Value);
        Assert.True(m.IoAccessLog[0].IsOutput);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(12, cpu.Tacts);
    }

    [Fact]
    public void Op_0x42_SBC_HL_BC_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x42 // SBC HL,BC
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.HL = 0x3456;
        m.Cpu.BC = 0x1234;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL, F");
        m.ShouldKeepMemory();

        Assert.Equal(0x2222, cpu.HL);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x42_SBC_HL_BC_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x42 // SBC HL,BC
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.HL = 0x1234;
        m.Cpu.BC = 0x1234;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL, F");
        m.ShouldKeepMemory();

        Assert.Equal(0x0000, cpu.HL);
        Assert.False(cpu.IsSFlagSet());
        Assert.True(cpu.IsZFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x42_SBC_HL_BC_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x42 // SBC HL,BC
        ]);
        m.Cpu.F |= 0x01;
        m.Cpu.HL = 0x3456;
        m.Cpu.BC = 0x1234;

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
    public void Op_0x43_LD_nn_BC()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x43,
      0x00,
      0x10 // LD (1000H),BC
        ]);
        m.Cpu.BC = 0x1234;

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
    public void Op_0x44_NEG()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x44 // NEG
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
    public void Op_0x45_RETN_1()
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
      0x45 // RETN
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
    public void Op_0x45_RETN_2()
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
      0x45 // RETN
        ]);
        m.Cpu.Iff1 = true;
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
    public void Op_0x46_IM_0()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x46 // IM 0
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters();
        m.ShouldKeepMemory();

        Assert.Equal(0, m.Cpu.InterruptMode);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x47_LD_I_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x47 // LD I,A
        ]);
        m.Cpu.A = 0xa5;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters();
        m.ShouldKeepMemory();

        Assert.Equal(0xa5, m.Cpu.I);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(9, cpu.Tacts);
    }

    [Fact]
    public void Op_0x48_IN_C_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x48 // IN C,(C)
        ]);
        m.IoInputSequence.Add(0xd5);
        m.Cpu.BC = 0x1234;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("C, F");
        m.ShouldKeepMemory();

        Assert.Equal(0xd5, cpu.C);
        Assert.Single(m.IoAccessLog);
        Assert.Equal(0x1234, m.IoAccessLog[0].Address);
        Assert.Equal(0xd5, m.IoAccessLog[0].Value);
        Assert.False(m.IoAccessLog[0].IsOutput);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(12, cpu.Tacts);
    }

    [Fact]
    public void Op_0x49_OUT_C_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x49 // OUT (C),C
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
        Assert.Equal(0x34, m.IoAccessLog[0].Value);
        Assert.True(m.IoAccessLog[0].IsOutput);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(12, cpu.Tacts);
    }

    [Fact]
    public void Op_0x4A_ADC_HL_BC_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x4a // ADC HL,BC
        ]);
        m.Cpu.F |= 0x01;
        m.Cpu.HL = 0x1111;
        m.Cpu.BC = 0x1234;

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
    public void Op_0x4A_ADC_HL_BC_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x4a // ADC HL,BC
        ]);
        m.Cpu.F |= 0x01;
        m.Cpu.HL = 0x1111;
        m.Cpu.BC = 0xf234;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL, F");
        m.ShouldKeepMemory();

        Assert.Equal(0x0346, cpu.HL);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.True(cpu.IsCFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x4A_ADC_HL_BC_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x4a // ADC HL,BC
        ]);
        m.Cpu.F |= 0x01;
        m.Cpu.HL = 0x1111;
        m.Cpu.BC = 0x7234;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL, F");
        m.ShouldKeepMemory();

        Assert.Equal(0x8346, cpu.HL);
        Assert.True(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsCFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x4A_ADC_HL_BC_4()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x4a // ADC HL,BC
        ]);
        m.Cpu.F |= 0x01;
        m.Cpu.HL = 0x0001;
        m.Cpu.BC = 0xfffe;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL, F");
        m.ShouldKeepMemory();

        Assert.Equal(0x0000, cpu.HL);
        Assert.False(cpu.IsSFlagSet());
        Assert.True(cpu.IsZFlagSet());
        Assert.True(cpu.IsHFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.True(cpu.IsCFlagSet());
        Assert.False(cpu.IsNFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x4B_LD_BC_nn()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x4b,
      0x00,
      0x10 // LD BC,(1000H)
        ]);
        m.Memory[0x1000] = 0x34;
        m.Memory[0x1001] = 0x12;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("BC");
        m.ShouldKeepMemory();

        Assert.Equal(0x1234, cpu.BC);

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(20, cpu.Tacts);
    }

    [Fact]
    public void Op_0x4C_NEG()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x4c // NEG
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
    public void Op_0x4D_RETN()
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
      0x4d // RETN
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
    public void Op_0x4E_IM_0()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x4e // IM 0
        ]);

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters();
        m.ShouldKeepMemory();

        Assert.Equal(0, m.Cpu.InterruptMode);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(8, cpu.Tacts);
    }

    [Fact]
    public void Op_0x4F_LD_R_A()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x4f // LD R,A
        ]);
        m.Cpu.A = 0xa5;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters();
        m.ShouldKeepMemory();

        Assert.Equal(0xa5, m.Cpu.R);
        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(9, cpu.Tacts);
    }
}

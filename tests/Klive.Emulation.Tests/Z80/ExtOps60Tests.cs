// Ported from the current Klive IDE's test/wasm/z80/ext-ops-60.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 extended ops 60-6f
public class ExtOps60Tests
{
    [Fact]
    public void Op_0x60_IN_H_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x60 // IN H,(C)
        ]);
        m.IoInputSequence.Add(0xd5);
        m.Cpu.BC = 0x1234;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("H, F");
        m.ShouldKeepMemory();

        Assert.Equal(0xd5, cpu.H);
        Assert.Single(m.IoAccessLog);
        Assert.Equal(0x1234, m.IoAccessLog[0].Address);
        Assert.Equal(0xd5, m.IoAccessLog[0].Value);
        Assert.False(m.IoAccessLog[0].IsOutput);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(12, cpu.Tacts);
    }

    [Fact]
    public void Op_0x61_OUT_C_H()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x61 // OUT (C),H
        ]);
        m.IoInputSequence.Add(0xd5);
        m.Cpu.BC = 0x1234;
        m.Cpu.HL = 0x3c3c;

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
    public void Op_0x62_SBC_HL_HL()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x62 // SBC HL,HL
        ]);
        m.Cpu.F |= 0x01;
        m.Cpu.HL = 0x3456;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL, F");
        m.ShouldKeepMemory();

        Assert.Equal(0xffff, cpu.HL);
        Assert.True(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.True(cpu.IsCFlagSet());
        Assert.True(cpu.IsNFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(15, cpu.Tacts);
    }

    [Fact]
    public void Op_0x63_LD_nn_HL()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x63,
      0x00,
      0x10 // LD (1000H),HL
        ]);
        m.Cpu.HL = 0x1234;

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
    public void Op_0x64_NEG()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x64 // NEG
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
    public void Op_0x65_RETN()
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
      0x65 // RETN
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
    public void Op_0x66_IM_0()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x66 // IM 0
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
    public void Op_0x67_RRD_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x67 // RRD
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.HL = 0x1000;
        m.Memory[0x1000] = 0x56;
        m.Cpu.A = 0x34;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory("1000");

        Assert.Equal(0x36, cpu.A);
        Assert.Equal(0x45, m.Memory[0x1000]);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0x67_RRD_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x67 // RRD
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.HL = 0x1000;
        m.Memory[0x1000] = 0x56;
        m.Cpu.A = 0xa4;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory("1000");

        Assert.Equal(0xa6, cpu.A);
        Assert.Equal(0x45, m.Memory[0x1000]);
        Assert.True(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0x67_RRD_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x67 // RRD
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.HL = 0x1000;
        m.Memory[0x1000] = 0x50;
        m.Cpu.A = 0x04;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory("1000");

        Assert.Equal(0x00, cpu.A);
        Assert.Equal(0x45, m.Memory[0x1000]);
        Assert.False(cpu.IsSFlagSet());
        Assert.True(cpu.IsZFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0x67_RRD_4()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x67 // RRD
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.HL = 0x1000;
        m.Memory[0x1000] = 0x50;
        m.Cpu.A = 0x14;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory("1000");

        Assert.Equal(0x10, cpu.A);
        Assert.Equal(0x45, m.Memory[0x1000]);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0x68_IN_L_C()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x68 // IN L,(C)
        ]);
        m.IoInputSequence.Add(0xd5);
        m.Cpu.BC = 0x1234;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("L, F");
        m.ShouldKeepMemory();

        Assert.Equal(0xd5, cpu.L);
        Assert.Single(m.IoAccessLog);
        Assert.Equal(0x1234, m.IoAccessLog[0].Address);
        Assert.Equal(0xd5, m.IoAccessLog[0].Value);
        Assert.False(m.IoAccessLog[0].IsOutput);

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(12, cpu.Tacts);
    }

    [Fact]
    public void Op_0x69_OUT_C_L()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x69 // OUT (C),L
        ]);
        m.IoInputSequence.Add(0xd5);
        m.Cpu.BC = 0x1234;
        m.Cpu.HL = 0x3c3c;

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
    public void Op_0x6A_ADC_HL_HL()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x6a // ADC HL,HL
        ]);
        m.Cpu.F |= 0x01;
        m.Cpu.HL = 0x1111;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("HL, F");
        m.ShouldKeepMemory();

        Assert.Equal(0x2223, cpu.HL);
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
    public void Op_0x6B_LD_HL_nn()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x6b,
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

        Assert.Equal(0x0004, cpu.PC);
        Assert.Equal(20, cpu.Tacts);
    }

    [Fact]
    public void Op_0x6C_NEG()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x6c // NEG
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
    public void Op_0x6D_RETN()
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
      0x6d // RETN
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
    public void Op_0x6E_IM_0()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x6e // IM 0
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
    public void Op_0x6F_RLD_1()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x6f // RLD
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.HL = 0x1000;
        m.Memory[0x1000] = 0x56;
        m.Cpu.A = 0x34;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory("1000");

        Assert.Equal(0x35, cpu.A);
        Assert.Equal(0x64, m.Memory[0x1000]);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0x6F_RLD_2()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x6f // RLD
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.HL = 0x1000;
        m.Memory[0x1000] = 0x56;
        m.Cpu.A = 0xa4;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory("1000");

        Assert.Equal(0xa5, cpu.A);
        Assert.Equal(0x64, m.Memory[0x1000]);
        Assert.True(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0x6F_RLD_3()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x6f // RLD
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.HL = 0x1000;
        m.Memory[0x1000] = 0x06;
        m.Cpu.A = 0x04;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory("1000");

        Assert.Equal(0x00, cpu.A);
        Assert.Equal(0x64, m.Memory[0x1000]);
        Assert.False(cpu.IsSFlagSet());
        Assert.True(cpu.IsZFlagSet());
        Assert.True(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }

    [Fact]
    public void Op_0x6F_RLD_4()
    {
        // --- Arrange
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([
          0xed,
      0x6f // RLD
        ]);
        m.Cpu.F &= 0xfe;
        m.Cpu.HL = 0x1000;
        m.Memory[0x1000] = 0x06;
        m.Cpu.A = 0x14;

        // --- Act
        m.Run();

        // --- Assert
        var cpu = m.Cpu;
        m.ShouldKeepRegisters("AF");
        m.ShouldKeepMemory("1000");

        Assert.Equal(0x10, cpu.A);
        Assert.Equal(0x64, m.Memory[0x1000]);
        Assert.False(cpu.IsSFlagSet());
        Assert.False(cpu.IsZFlagSet());
        Assert.False(cpu.IsPvFlagSet());
        Assert.False(cpu.IsHFlagSet());
        Assert.False(cpu.IsNFlagSet());
        Assert.False(cpu.IsCFlagSet());

        Assert.Equal(0x0002, cpu.PC);
        Assert.Equal(18, cpu.Tacts);
    }
}

// Ported from the current Klive IDE's test/wasm/z80/bit-ops-bit.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 bit ops 40-7f
public class BitOpsBitTests
{
    [Fact]
    public void BIT_n_B_1()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0x40 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // BIT N,B
            ]);

            m.Cpu.F &= 0xfe;
            m.Cpu.B = unchecked((byte)(~(0x01 << n)));

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("F");
            m.ShouldKeepMemory();

            Assert.False(m.Cpu.IsSFlagSet());
            Assert.True(m.Cpu.IsZFlagSet());
            Assert.False(m.Cpu.IsCFlagSet());
            Assert.True(m.Cpu.IsPvFlagSet());
            Assert.True(m.Cpu.IsHFlagSet());
            Assert.False(m.Cpu.IsNFlagSet());

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void BIT_n_B_2()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0x40 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // BIT N,B
            ]);

            m.Cpu.F &= 0xfe;
            m.Cpu.B = unchecked((byte)(0x01 << n));

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("F");
            m.ShouldKeepMemory();

            Assert.Equal(n == 0x07, m.Cpu.IsSFlagSet());
            Assert.False(m.Cpu.IsZFlagSet());
            Assert.False(m.Cpu.IsCFlagSet());
            Assert.False(m.Cpu.IsPvFlagSet());
            Assert.True(m.Cpu.IsHFlagSet());
            Assert.False(m.Cpu.IsNFlagSet());

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void BIT_n_C_1()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0x41 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // BIT N,C
            ]);

            m.Cpu.F &= 0xfe;
            m.Cpu.C = unchecked((byte)(~(0x01 << n)));

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("F");
            m.ShouldKeepMemory();

            Assert.False(m.Cpu.IsSFlagSet());
            Assert.True(m.Cpu.IsZFlagSet());
            Assert.False(m.Cpu.IsCFlagSet());
            Assert.True(m.Cpu.IsPvFlagSet());
            Assert.True(m.Cpu.IsHFlagSet());
            Assert.False(m.Cpu.IsNFlagSet());

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void BIT_n_C_2()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0x41 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // BIT N,C
            ]);

            m.Cpu.F &= 0xfe;
            m.Cpu.C = unchecked((byte)(0x01 << n));

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("F");
            m.ShouldKeepMemory();

            Assert.Equal(n == 0x07, m.Cpu.IsSFlagSet());
            Assert.False(m.Cpu.IsZFlagSet());
            Assert.False(m.Cpu.IsCFlagSet());
            Assert.False(m.Cpu.IsPvFlagSet());
            Assert.True(m.Cpu.IsHFlagSet());
            Assert.False(m.Cpu.IsNFlagSet());

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void BIT_n_D_1()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0x42 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // BIT N,D
            ]);

            m.Cpu.F &= 0xfe;
            m.Cpu.D = unchecked((byte)(~(0x01 << n)));

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("F");
            m.ShouldKeepMemory();

            Assert.False(m.Cpu.IsSFlagSet());
            Assert.True(m.Cpu.IsZFlagSet());
            Assert.False(m.Cpu.IsCFlagSet());
            Assert.True(m.Cpu.IsPvFlagSet());
            Assert.True(m.Cpu.IsHFlagSet());
            Assert.False(m.Cpu.IsNFlagSet());

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void BIT_n_D_2()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0x42 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // BIT N,D
            ]);

            m.Cpu.F &= 0xfe;
            m.Cpu.D = unchecked((byte)(0x01 << n));

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("F");
            m.ShouldKeepMemory();

            Assert.Equal(n == 0x07, m.Cpu.IsSFlagSet());
            Assert.False(m.Cpu.IsZFlagSet());
            Assert.False(m.Cpu.IsCFlagSet());
            Assert.False(m.Cpu.IsPvFlagSet());
            Assert.True(m.Cpu.IsHFlagSet());
            Assert.False(m.Cpu.IsNFlagSet());

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void BIT_n_E_1()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0x43 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // BIT N,E
            ]);

            m.Cpu.F &= 0xfe;
            m.Cpu.E = unchecked((byte)(~(0x01 << n)));

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("F");
            m.ShouldKeepMemory();

            Assert.False(m.Cpu.IsSFlagSet());
            Assert.True(m.Cpu.IsZFlagSet());
            Assert.False(m.Cpu.IsCFlagSet());
            Assert.True(m.Cpu.IsPvFlagSet());
            Assert.True(m.Cpu.IsHFlagSet());
            Assert.False(m.Cpu.IsNFlagSet());

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void BIT_n_E_2()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0x43 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // BIT N,E
            ]);

            m.Cpu.F &= 0xfe;
            m.Cpu.E = unchecked((byte)(0x01 << n));

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("F");
            m.ShouldKeepMemory();

            Assert.Equal(n == 0x07, m.Cpu.IsSFlagSet());
            Assert.False(m.Cpu.IsZFlagSet());
            Assert.False(m.Cpu.IsCFlagSet());
            Assert.False(m.Cpu.IsPvFlagSet());
            Assert.True(m.Cpu.IsHFlagSet());
            Assert.False(m.Cpu.IsNFlagSet());

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void BIT_n_H_1()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0x44 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // BIT N,H
            ]);

            m.Cpu.F &= 0xfe;
            m.Cpu.H = unchecked((byte)(~(0x01 << n)));

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("F");
            m.ShouldKeepMemory();

            Assert.False(m.Cpu.IsSFlagSet());
            Assert.True(m.Cpu.IsZFlagSet());
            Assert.False(m.Cpu.IsCFlagSet());
            Assert.True(m.Cpu.IsPvFlagSet());
            Assert.True(m.Cpu.IsHFlagSet());
            Assert.False(m.Cpu.IsNFlagSet());

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void BIT_n_H_2()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0x44 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // BIT N,H
            ]);

            m.Cpu.F &= 0xfe;
            m.Cpu.H = unchecked((byte)(0x01 << n));

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("F");
            m.ShouldKeepMemory();

            Assert.Equal(n == 0x07, m.Cpu.IsSFlagSet());
            Assert.False(m.Cpu.IsZFlagSet());
            Assert.False(m.Cpu.IsCFlagSet());
            Assert.False(m.Cpu.IsPvFlagSet());
            Assert.True(m.Cpu.IsHFlagSet());
            Assert.False(m.Cpu.IsNFlagSet());

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void BIT_n_L_1()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0x45 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // BIT N,L
            ]);

            m.Cpu.F &= 0xfe;
            m.Cpu.L = unchecked((byte)(~(0x01 << n)));

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("F");
            m.ShouldKeepMemory();

            Assert.False(m.Cpu.IsSFlagSet());
            Assert.True(m.Cpu.IsZFlagSet());
            Assert.False(m.Cpu.IsCFlagSet());
            Assert.True(m.Cpu.IsPvFlagSet());
            Assert.True(m.Cpu.IsHFlagSet());
            Assert.False(m.Cpu.IsNFlagSet());

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void BIT_n_L_2()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0x45 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // BIT N,L
            ]);

            m.Cpu.F &= 0xfe;
            m.Cpu.L = unchecked((byte)(0x01 << n));

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("F");
            m.ShouldKeepMemory();

            Assert.Equal(n == 0x07, m.Cpu.IsSFlagSet());
            Assert.False(m.Cpu.IsZFlagSet());
            Assert.False(m.Cpu.IsCFlagSet());
            Assert.False(m.Cpu.IsPvFlagSet());
            Assert.True(m.Cpu.IsHFlagSet());
            Assert.False(m.Cpu.IsNFlagSet());

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void BIT_n_HL_1()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0x46 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // BIT N,(HL)
            ]);

            m.Cpu.F &= 0xfe;
            m.Cpu.HL = 0x1000;
            m.Memory[m.Cpu.HL] = unchecked((byte)(~(0x01 << n)));

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("F");
            m.ShouldKeepMemory();

            Assert.False(m.Cpu.IsSFlagSet());
            Assert.True(m.Cpu.IsZFlagSet());
            Assert.False(m.Cpu.IsCFlagSet());
            Assert.True(m.Cpu.IsPvFlagSet());
            Assert.True(m.Cpu.IsHFlagSet());
            Assert.False(m.Cpu.IsNFlagSet());

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(12, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void BIT_n_HL_2()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0x46 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // BIT N,(HL)
            ]);

            m.Cpu.F &= 0xfe;
            m.Cpu.HL = 0x1000;
            m.Memory[m.Cpu.HL] = unchecked((byte)(0x01 << n));

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("F");
            m.ShouldKeepMemory();

            Assert.Equal(n == 0x07, m.Cpu.IsSFlagSet());
            Assert.False(m.Cpu.IsZFlagSet());
            Assert.False(m.Cpu.IsCFlagSet());
            Assert.False(m.Cpu.IsPvFlagSet());
            Assert.True(m.Cpu.IsHFlagSet());
            Assert.False(m.Cpu.IsNFlagSet());

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(12, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void BIT_n_A_1()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0x47 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // BIT N,A
            ]);

            m.Cpu.F &= 0xfe;
            m.Cpu.A = unchecked((byte)(~(0x01 << n)));

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("F");
            m.ShouldKeepMemory();

            Assert.False(m.Cpu.IsSFlagSet());
            Assert.True(m.Cpu.IsZFlagSet());
            Assert.False(m.Cpu.IsCFlagSet());
            Assert.True(m.Cpu.IsPvFlagSet());
            Assert.True(m.Cpu.IsHFlagSet());
            Assert.False(m.Cpu.IsNFlagSet());

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void BIT_n_A_2()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0x47 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // BIT N,A
            ]);

            m.Cpu.F &= 0xfe;
            m.Cpu.A = unchecked((byte)(0x01 << n));

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("F");
            m.ShouldKeepMemory();

            Assert.Equal(n == 0x07, m.Cpu.IsSFlagSet());
            Assert.False(m.Cpu.IsZFlagSet());
            Assert.False(m.Cpu.IsCFlagSet());
            Assert.False(m.Cpu.IsPvFlagSet());
            Assert.True(m.Cpu.IsHFlagSet());
            Assert.False(m.Cpu.IsNFlagSet());

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }
}

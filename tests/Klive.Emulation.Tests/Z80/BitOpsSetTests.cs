// Ported from the current Klive IDE's test/wasm/z80/bit-ops-set.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 set ops c0-ff
public class BitOpsSetTests
{
    [Fact]
    public void SET_n_B_1()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0xc0 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // SET N,B
            ]);

            m.Cpu.B = 0x00;

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("B");
            m.ShouldKeepMemory();

            Assert.Equal(1 << n, m.Cpu.B);

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void SET_n_B_2()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0xc0 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // SET N,B
            ]);

            m.Cpu.B = 0x55;

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("B");
            m.ShouldKeepMemory();

            Assert.Equal(0x55 | (1 << n), m.Cpu.B);

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void SET_n_C_1()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0xc1 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // SET N,C
            ]);

            m.Cpu.C = 0x00;

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("C");
            m.ShouldKeepMemory();

            Assert.Equal(1 << n, m.Cpu.C);

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void SET_n_C_2()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0xc1 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // SET N,C
            ]);

            m.Cpu.C = 0x55;

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("C");
            m.ShouldKeepMemory();

            Assert.Equal(0x55 | (1 << n), m.Cpu.C);

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void SET_n_D_1()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0xc2 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // SET N,D
            ]);

            m.Cpu.D = 0x00;

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("D");
            m.ShouldKeepMemory();

            Assert.Equal(1 << n, m.Cpu.D);

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void SET_n_D_2()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0xc2 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // SET N,D
            ]);

            m.Cpu.D = 0x55;

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("D");
            m.ShouldKeepMemory();

            Assert.Equal(0x55 | (1 << n), m.Cpu.D);

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void SET_n_E_1()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0xc3 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // SET N,E
            ]);

            m.Cpu.E = 0x00;

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("E");
            m.ShouldKeepMemory();

            Assert.Equal(1 << n, m.Cpu.E);

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void SET_n_E_2()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0xc3 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // SET N,E
            ]);

            m.Cpu.E = 0x55;

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("E");
            m.ShouldKeepMemory();

            Assert.Equal(0x55 | (1 << n), m.Cpu.E);

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void SET_n_H_1()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0xc4 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // SET N,H
            ]);

            m.Cpu.H = 0x00;

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("H");
            m.ShouldKeepMemory();

            Assert.Equal(1 << n, m.Cpu.H);

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void SET_n_H_2()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0xc4 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // SET N,H
            ]);

            m.Cpu.H = 0x55;

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("H");
            m.ShouldKeepMemory();

            Assert.Equal(0x55 | (1 << n), m.Cpu.H);

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void SET_n_L_1()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0xc5 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // SET N,L
            ]);

            m.Cpu.B = 0x00;

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("L");
            m.ShouldKeepMemory();

            Assert.Equal(1 << n, m.Cpu.L);

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void SET_n_L_2()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0xc5 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // SET N,L
            ]);

            m.Cpu.L = 0x55;

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("L");
            m.ShouldKeepMemory();

            Assert.Equal(0x55 | (1 << n), m.Cpu.L);

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void SET_n_HL_1()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0xc6 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // SET N,B
            ]);
            m.Cpu.HL = 0x1000;
            m.Memory[m.Cpu.HL] = 0x00;

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters();
            m.ShouldKeepMemory("1000");

            Assert.Equal(1 << n, m.Memory[m.Cpu.HL]);

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(15, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void SET_n_HL_2()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0xc6 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // SET N,B
            ]);
            m.Cpu.HL = 0x1000;
            m.Memory[m.Cpu.HL] = 0x55;

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters();
            m.ShouldKeepMemory("1000");

            Assert.Equal(0x55 | (1 << n), m.Memory[m.Cpu.HL]);

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(15, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void SET_n_A_1()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0xc7 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // SET N,A
            ]);

            m.Cpu.A = 0x00;

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("A");
            m.ShouldKeepMemory();

            Assert.Equal(1 << n, m.Cpu.A);

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void SET_n_A_2()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0xc7 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // SET N,A
            ]);

            m.Cpu.A = 0x55;

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("A");
            m.ShouldKeepMemory();

            Assert.Equal(0x55 | (1 << n), m.Cpu.A);

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }
}

// Ported from the current Klive IDE's test/wasm/z80/bit-ops-res.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 reset ops 80-bf
public class BitOpsResTests
{
    [Fact]
    public void RES_n_B_1()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0x80 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // RES N,B
            ]);

            m.Cpu.B = 0xff;

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("B");
            m.ShouldKeepMemory();

            Assert.Equal(0xff & ~(1 << n), m.Cpu.B);

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void RES_n_B_2()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0x80 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // RES N,B
            ]);

            m.Cpu.B = 0xaa;

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("B");
            m.ShouldKeepMemory();

            Assert.Equal(0xaa & ~(1 << n), m.Cpu.B);

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void RES_n_C_1()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0x81 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // RES N,C
            ]);

            m.Cpu.C = 0xff;

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("C");
            m.ShouldKeepMemory();

            Assert.Equal(0xff & ~(1 << n), m.Cpu.C);

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void RES_n_C_2()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0x81 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // RES N,C
            ]);

            m.Cpu.C = 0xaa;

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("C");
            m.ShouldKeepMemory();

            Assert.Equal(0xaa & ~(1 << n), m.Cpu.C);

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void RES_n_D_1()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0x82 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // RES N,D
            ]);

            m.Cpu.D = 0xff;

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("D");
            m.ShouldKeepMemory();

            Assert.Equal(0xff & ~(1 << n), m.Cpu.D);

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void RES_n_D_2()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0x82 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // RES N,D
            ]);

            m.Cpu.D = 0xaa;

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("D");
            m.ShouldKeepMemory();

            Assert.Equal(0xaa & ~(1 << n), m.Cpu.D);

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void RES_n_E_1()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0x83 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // RES N,E
            ]);

            m.Cpu.E = 0xff;

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("E");
            m.ShouldKeepMemory();

            Assert.Equal(0xff & ~(1 << n), m.Cpu.E);

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void RES_n_E_2()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0x83 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // RES N,E
            ]);

            m.Cpu.E = 0xaa;

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("E");
            m.ShouldKeepMemory();

            Assert.Equal(0xaa & ~(1 << n), m.Cpu.E);

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void RES_n_H_1()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0x84 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // RES N,H
            ]);

            m.Cpu.H = 0xff;

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("H");
            m.ShouldKeepMemory();

            Assert.Equal(0xff & ~(1 << n), m.Cpu.H);

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void RES_n_H_2()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0x84 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // RES N,H
            ]);

            m.Cpu.H = 0xaa;

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("H");
            m.ShouldKeepMemory();

            Assert.Equal(0xaa & ~(1 << n), m.Cpu.H);

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void RES_n_L_1()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0x85 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // RES N,L
            ]);

            m.Cpu.L = 0xff;

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("L");
            m.ShouldKeepMemory();

            Assert.Equal(0xff & ~(1 << n), m.Cpu.L);

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void RES_n_L_2()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0x85 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // RES N,L
            ]);

            m.Cpu.L = 0xaa;

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("L");
            m.ShouldKeepMemory();

            Assert.Equal(0xaa & ~(1 << n), m.Cpu.L);

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void RES_n_HL_1()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0x86 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // RES N,(HL)
            ]);

            m.Cpu.HL = 0x1000;
            m.Memory[m.Cpu.HL] = 0xff;

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters();
            m.ShouldKeepMemory("1000");

            Assert.Equal(0xff & ~(1 << n), m.Memory[m.Cpu.HL]);

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(15, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void RES_n_HL_2()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0x86 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // RES N,(HL)
            ]);

            m.Cpu.HL = 0x1000;
            m.Memory[m.Cpu.HL] = 0xaa;

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters();
            m.ShouldKeepMemory("1000");

            Assert.Equal(0xaa & ~(1 << n), m.Memory[m.Cpu.HL]);

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(15, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void RES_n_A_1()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0x87 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // RES N,A
            ]);

            m.Cpu.A = 0xff;

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("A");
            m.ShouldKeepMemory();

            Assert.Equal(0xff & ~(1 << n), m.Cpu.A);

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }

    [Fact]
    public void RES_n_A_2()
    {
        for (var n = 0; n < 8; n++)
        {
            // --- Arrange
            var m = new Z80TestMachine(RunMode.OneInstruction);
            var opcn = unchecked((byte)(0x87 | (n << 3)));

            m.InitCode([
              0xcb,
        opcn // RES N,A
            ]);

            m.Cpu.A = 0xaa;

            // --- Act
            m.Run();

            // --- Assert
            m.ShouldKeepRegisters("A");
            m.ShouldKeepMemory();

            Assert.Equal(0xaa & ~(1 << n), m.Cpu.A);

            Assert.Equal(0x0002, m.Cpu.PC);
            Assert.Equal(8, m.Cpu.Tacts);
        }
    }
}

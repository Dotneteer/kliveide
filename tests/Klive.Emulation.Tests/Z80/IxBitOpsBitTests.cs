// Ported from the current Klive IDE's test/wasm/z80/ix-bit-ops-bit.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Xunit;

namespace Klive.Emulation.Tests.Z80;

// Z80 IX BIT ops 40-ff
public class IxBitOpsBitTests
{
    [Fact]
    public void BIT_N_IX_d()
    {
        // --- Arrange
        const int OFFS = 0x54;
        for (var n = 0; n < 8; n++)
        {
            for (var repeat = 0; repeat < 8; repeat++)
            {
                // --- Arrange
                var m = new Z80TestMachine(RunMode.OneInstruction);
                var opcn = unchecked((byte)(0x40 | (n << 3) | repeat));

                m.InitCode([
                  0xdd,
          0xcb,
          OFFS,
          opcn // BIT N,(IX+54H)
                ]);

                m.Cpu.F &= 0xfe;
                m.Cpu.IX = 0x1000;
                m.Memory[m.Cpu.IX + OFFS] = unchecked((byte)(~(0x01 << n)));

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

                Assert.Equal(0x0004, m.Cpu.PC);
                Assert.Equal(20, m.Cpu.Tacts);
            }
        }
    }

    [Fact]
    public void RES_N_IX_d()
    {
        // --- Arrange
        const int OFFS = 0x54;
        for (var n = 0; n < 8; n++)
        {
            for (var repeat = 0; repeat < 8; repeat++)
            {
                // --- Arrange
                var m = new Z80TestMachine(RunMode.OneInstruction);
                var opcn = unchecked((byte)(0x80 | (n << 3) | repeat));

                m.InitCode([
                  0xdd,
          0xcb,
          OFFS,
          opcn // RES N,(IX+54H)
                ]);

                m.Cpu.F &= 0xfe;
                m.Cpu.IX = 0x1000;
                m.Memory[m.Cpu.IX + OFFS] = 0xff;

                // --- Act
                m.Run();

                // --- Assert
                m.ShouldKeepMemory("1054");

                Assert.Equal(0xff & ~(1 << n), m.Memory[m.Cpu.IX + OFFS]);

                Assert.Equal(0x0004, m.Cpu.PC);
                Assert.Equal(23, m.Cpu.Tacts);
            }
        }
    }

    [Fact]
    public void SET_N_IX_d()
    {
        // --- Arrange
        const int OFFS = 0x54;
        for (var n = 0; n < 8; n++)
        {
            for (var repeat = 0; repeat < 8; repeat++)
            {
                // --- Arrange
                var m = new Z80TestMachine(RunMode.OneInstruction);
                var opcn = unchecked((byte)(0xc0 | (n << 3) | repeat));

                m.InitCode([
                  0xdd,
          0xcb,
          OFFS,
          opcn // RES N,(IX+54H)
                ]);

                m.Cpu.F &= 0xfe;
                m.Cpu.IX = 0x1000;
                m.Memory[m.Cpu.IX + OFFS] = 0x00;

                // --- Act
                m.Run();

                // --- Assert
                m.ShouldKeepMemory("1054");

                Assert.Equal(1 << n, m.Memory[m.Cpu.IX + OFFS]);

                Assert.Equal(0x0004, m.Cpu.PC);
                Assert.Equal(23, m.Cpu.Tacts);
            }
        }
    }
}

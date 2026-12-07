// Ported from the current Klive IDE's test/wasm/z80/r-register.test.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q1).

using Xunit;

namespace Klive.Emulation.Tests.Z80;

/*
 * R counts every M1 cycle. The byte after a CB, ED, DD or FD prefix is fetched by a second M1, so a
 * prefixed instruction adds 2 to R; the displacement and opcode bytes of DDCB/FDCB are plain reads
 * and add nothing. Bit 7 of R never changes by counting.
 *
 * The Sinclair ZX81 relies on this: its ROM sets R with `LD R,A` so that the R register's count
 * raises the line-end interrupt (`WAIT-INT`, $0041), and hi-res drivers count R across arbitrary
 * code. The counting moves no tact (each case pins its instruction's T-states too).
 */
// Z80 R register counting
public class RRegisterTests
{
    public static TheoryData<byte[], int, int> RCountingCases => new()
  {
    { [0x00], 0x01, 4 }, // NOP
    { [0xcb, 0x00], 0x02, 8 }, // RLC B (CB 00)
    { [0xed, 0x44], 0x02, 8 }, // NEG (ED 44)
    { [0xdd, 0x21, 0x34, 0x12], 0x02, 14 }, // LD IX,nn (DD 21)
    { [0xfd, 0x21, 0x34, 0x12], 0x02, 14 }, // LD IY,nn (FD 21)
    { [0xdd, 0xcb, 0x05, 0x06], 0x02, 23 }, // RLC (IX+d) (DD CB d 06)
    { [0xfd, 0xcb, 0x05, 0x46], 0x02, 20 }, // BIT 0,(IY+d) (FD CB d 46)
  };

    [Theory]
    [MemberData(nameof(RCountingCases))]
    public void Instruction_adds_to_R(byte[] code, int r, int tacts)
    {
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode(code);
        m.Cpu.R = 0x00;

        m.Run();

        Assert.Equal(r, m.Cpu.R);
        Assert.Equal(tacts, m.Cpu.Tacts);
    }

    [Fact]
    public void Counting_keeps_bit_7_of_R_and_wraps_the_low_seven_bits()
    {
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([0xcb, 0x00]);
        m.Cpu.R = 0xff;

        m.Run();

        Assert.Equal(0x81, m.Cpu.R);
    }

    [Fact]
    public void LD_A_R_reads_R_after_both_M1_cycles()
    {
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([0xed, 0x5f]);
        m.Cpu.R = 0x10;

        m.Run();

        Assert.Equal(0x12, m.Cpu.A);
        Assert.Equal(0x12, m.Cpu.R);
    }

    [Fact]
    public void LD_R_A_writes_R_after_both_M1_cycles()
    {
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([0xed, 0x4f]);
        m.Cpu.A = 0x80;
        m.Cpu.R = 0x10;

        m.Run();

        Assert.Equal(0x80, m.Cpu.R);
    }
}

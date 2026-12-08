using Klive.Emulation.Z80;
using Xunit;

namespace Klive.Emulation.Tests.Z80;

/// <summary>
/// The CPU's per-instruction data-access log (<c>z80AccessLogPtr</c>): data reads and writes only,
/// never opcode, displacement or operand fetches. The current Klive IDE leaves its memoryOp tests
/// out for that reason (test/wasm/z80/unsupported-tests.md), so these stand in for them.
/// </summary>
public class AccessLogTests
{
    [Fact]
    public void An_instruction_without_data_access_logs_nothing()
    {
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([0x3e, 0x42]); // LD A,42H

        m.Run();

        Assert.True(m.Cpu.AccessLog.IsEmpty);
    }

    [Fact]
    public void A_16_bit_load_logs_its_two_data_reads()
    {
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([0x2a, 0x55, 0xaa]); // LD HL,(AA55H)
        m.Memory[0xaa55] = 0x12;
        m.Memory[0xaa56] = 0x34;

        m.Run();

        Assert.Equal([0x0012aa55u, 0x0034aa56u], m.Cpu.AccessLog.ToArray());
    }

    [Fact]
    public void A_write_carries_the_write_bit()
    {
        var m = new Z80TestMachine(RunMode.UntilEnd);
        m.InitCode([0x3e, 0x94, 0x32, 0x00, 0x10]); // LD A,94H; LD (1000H),A

        m.Run();

        Assert.Equal([Z80Core.AccessLogWrite | 0x00941000u], m.Cpu.AccessLog.ToArray());
    }

    [Fact]
    public void An_indexed_instruction_logs_its_data_but_not_its_displacement()
    {
        var m = new Z80TestMachine(RunMode.OneInstruction);
        m.InitCode([0xdd, 0x34, 0x02]); // INC (IX+2)
        m.Cpu.IX = 0x1000;
        m.Memory[0x1002] = 0x7f;

        m.Run();

        Assert.Equal([0x007f1002u, Z80Core.AccessLogWrite | 0x00801002u], m.Cpu.AccessLog.ToArray());
    }
}

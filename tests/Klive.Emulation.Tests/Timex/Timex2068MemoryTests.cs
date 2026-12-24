// Ported from the current Klive IDE's test/timex-hw/2068-memory.test.ts, commit 9189b86a72 (ZX Spectrum
// clones plan, Q2): the 2068s' chunk map, their cartridge and their port decoding. The machines boot the
// 48K's ROM; the EXROM comes from the tests.

using Klive.Emulation.Machines.Timex;
using Klive.Emulation.Machines.ZxSpectrum48;
using Klive.Emulation.Media;
using Xunit;
using static Klive.Emulation.Tests.Timex.TimexTestHelpers;

namespace Klive.Emulation.Tests.Timex;

public class Timex2068MemoryTests
{
    /* Chunk 4 is ROM, $A4 and its number; chunk 5 is RAM without contents */
    private static readonly DckBank _cartridge = Dock([0, 0, 0, 0, 2, 1, 0, 0], _ => [0xa4, 4, .. new byte[0x1ffe]]);

    private static TimexMachine Ts2068()
    {
        var machine = Booted(TimexModel.Ts2068);
        machine.Cpu.Iff1 = false;
        return machine;
    }

    private static byte[] Filled(int value) => [.. Enumerable.Repeat((byte)value, 0x2000)];

    private static TimexChunkSource[] Sources(TimexMachine machine) => [.. Enumerable.Range(0, 8).Select(machine.GetChunkSource)];

    [Fact]
    public void A_reset_maps_every_chunk_to_HOME()
    {
        var machine = Ts2068();
        machine.WritePort(0x00f4, 0xff);
        machine.WritePort(0x00ff, 0x80);

        machine.Reset();

        Assert.Equal(0, machine.ReadPort(0x00f4));
        Assert.All(Sources(machine), source => Assert.Equal(TimexChunkSource.Home, source));
    }

    [Fact]
    public void Port_F4_maps_chunks_of_the_cartridge()
    {
        var machine = Ts2068();
        machine.InsertCartridge(_cartridge);
        machine.WriteMemory(0x8000, 0x11);
        machine.WriteMemory(0xa000, 0x22);
        machine.WriteMemory(0xc000, 0x33);

        machine.WritePort(0x00f4, 0x70);
        Assert.Equal(0x70, machine.ReadPort(0x00f4));
        Assert.Equal(4, machine.ReadMemory(0x8001));
        AssertChunks(0xa4, 0x00, 0xff);

        // Its ROM ignores writes, its RAM keeps them, and so does nothing where it has no chunk.
        machine.WriteMemory(0x8000, 0x55);
        machine.WriteMemory(0xa000, 0x66);
        machine.WriteMemory(0xc000, 0x77);
        AssertChunks(0xa4, 0x66, 0xff);

        machine.WritePort(0x00f4, 0x00);
        AssertChunks(0x11, 0x22, 0x33);

        void AssertChunks(byte chunk4, byte chunk5, byte chunk6) =>
            Assert.Equal([chunk4, chunk5, chunk6], [machine.ReadMemory(0x8000), machine.ReadMemory(0xa000), machine.ReadMemory(0xc000)]);
    }

    [Fact]
    public void Every_chunk_switches_alone()
    {
        var machine = Ts2068();
        machine.InsertCartridge(Dock([3, 3, 3, 3, 3, 3, 3, 3], chunk => Filled(0xd0 + chunk)));

        for (var chunk = 0; chunk < 8; chunk++)
        {
            machine.WritePort(0x00f4, (byte)(1 << chunk));
            Assert.Equal(Enumerable.Range(0, 8).Select(c => c == chunk ? TimexChunkSource.Dock : TimexChunkSource.Home), Sources(machine));
            Assert.Equal(0xd0 + chunk, machine.ReadMemory((chunk * 0x2000) + 0x123));
        }
    }

    [Fact]
    public void Port_FF_bit_7_maps_the_EXROM_which_answers_in_every_chunk()
    {
        var machine = Ts2068();
        machine.UploadRom([.. ZxSpectrum48Machine.LoadRom(), .. Enumerable.Range(0, 0x2000).Select(i => (byte)i)]);

        // Still the DOCK, which is empty.
        machine.WritePort(0x00f4, 0x81);
        Assert.Equal(0xff, machine.ReadMemory(0x0005));

        machine.WritePort(0x00ff, 0x80);
        Assert.Equal(TimexChunkSource.Exrom, machine.GetChunkSource(0));
        Assert.Equal(TimexChunkSource.Exrom, machine.GetChunkSource(7));
        Assert.Equal(0x05, machine.ReadMemory(0x0005));
        machine.WriteMemory(0xe005, 0x99);
        Assert.Equal(0x05, machine.ReadMemory(0xe005));

        machine.WritePort(0x00ff, 0x00);
        machine.WritePort(0x00f4, 0x00);
        Assert.Equal(TimexChunkSource.Home, machine.GetChunkSource(0));
    }

    [Fact]
    public void Without_an_EXROM_its_bank_reads_FF()
    {
        var machine = Ts2068();
        machine.WritePort(0x00ff, 0x80);
        machine.WritePort(0x00f4, 0x01);

        Assert.Equal(0xff, machine.ReadMemory(0x0000));
        Assert.Equal(TimexChunkSource.Nothing, machine.GetChunkSource(0));
    }

    [Fact]
    public void The_display_is_HOMEs_whatever_the_CPU_sees_there()
    {
        var machine = Ts2068();
        machine.InsertCartridge(Dock([0, 0, 1, 0, 0, 0, 0, 0], Filled));
        machine.WriteMemory(DisplayFileAddress(0, 0), 0xff);
        machine.WriteMemory(0x5800, 0x38 | 0x02);

        machine.WritePort(0x00f4, 0x04);
        machine.WriteMemory(DisplayFileAddress(0, 0), 0x00);
        machine.WriteMemory(0x5800, 0x07);
        machine.RenderInstantScreen();

        Assert.Equal(0xff, machine.ReadScreenMemory(0));
        Assert.Equal([Color(2)], machine.Colors(0, 15, 0, 0));
    }

    [Theory]
    [InlineData(0x00, true)]
    [InlineData(0x04, false)]
    public void The_SCLD_stops_the_CPU_only_while_HOME_is_at_the_display(byte portF4, bool contended)
    {
        // di; ld hl,$4000; ld bc,3000; loop: ld a,(hl); inc hl; dec bc; ld a,b; or c; jr nz,loop
        byte[] code = [0xf3, 0x21, 0x00, 0x40, 0x01, 0xb8, 0x0b, 0x7e, 0x23, 0x0b, 0x78, 0xb1, 0x20, 0xf9];
        var machine = Ts2068();
        machine.InsertCartridge(Dock([0, 0, 1, 0, 0, 0, 0, 0], Filled));
        for (var i = 0; i < code.Length; i++)
        {
            machine.WriteMemory(0x8000 + i, code[i]);
        }
        machine.WritePort(0x00f4, portF4);
        machine.Cpu.PC = 0x8000;
        machine.Cpu.Halted = false;
        var before = machine.TotalContentionDelaySinceStart;

        while (machine.Cpu.PC != 0x8000 + code.Length)
        {
            machine.ExecuteInstruction();
        }

        // Its addresses stay below $5000, in chunk 2.
        Assert.Equal(contended, machine.TotalContentionDelaySinceStart > before);
    }

    [Fact]
    public void An_ejected_cartridge_leaves_nothing()
    {
        var machine = Ts2068();
        machine.InsertCartridge(_cartridge);
        machine.WritePort(0x00f4, 0x10);
        Assert.Equal(0xa4, machine.ReadMemory(0x8000));

        machine.InsertCartridge(null);

        Assert.Equal(0xff, machine.ReadMemory(0x8000));
        Assert.Null(machine.Cartridge);
    }

    [Fact]
    public void A_hard_reset_keeps_the_cartridge_and_clears_its_RAM()
    {
        var machine = Ts2068();
        machine.InsertCartridge(_cartridge);
        machine.WritePort(0x00f4, 0x30);
        machine.WriteMemory(0xa000, 0x66);

        machine.Reset();
        machine.WritePort(0x00f4, 0x30);
        Assert.Equal(0x66, machine.ReadMemory(0xa000));

        machine.HardReset();
        machine.WritePort(0x00f4, 0x30);
        Assert.Equal(0xa4, machine.ReadMemory(0x8000));
        Assert.Equal(0x00, machine.ReadMemory(0xa000));
    }

    [Fact]
    public void Only_the_DOCKs_bank_is_a_cartridge()
    {
        var exrom = Assert.Single(DckFile.Read(DckBytes(DckFile.ExromBank, [2, 0, 0, 0, 0, 0, 0, 0], Filled)));

        Assert.Throws<ArgumentException>(() => new TimexMachine(TimexModel.Tc2068).InsertCartridge(exrom));
    }

    [Fact]
    public void The_2068s_answer_port_FE_only_at_the_full_low_byte()
    {
        var machine = Ts2068();
        machine.WritePort(0x00fe, 0x02);

        machine.WritePort(0x00f4, 0x05);
        machine.WritePort(0x00f4, 0x00);
        machine.WritePort(0x00f6, 0x05);
        machine.WritePort(0x007e, 0x05);

        Assert.Equal(2, machine.BorderColor);
    }

    [Fact]
    public void The_TC2048_keeps_the_48Ks_decoding_and_has_no_chunk_map()
    {
        var machine = Booted();
        machine.InsertCartridge(_cartridge);
        machine.WritePort(0x007e, 0x03);
        Assert.Equal(3, machine.BorderColor);

        machine.WritePort(0x00f4, 0xff);
        machine.WritePort(0x00ff, 0x80);

        Assert.Equal(0, machine.PortF4);
        Assert.All(Sources(machine), source => Assert.Equal(TimexChunkSource.Home, source));
    }

    [Fact]
    public void A_frame_of_paging_allocates_nothing()
    {
        // loop: inc a; and $6f; out ($f4),a; rrca; out ($ff),a; rlca; ld (hl),a; inc l; jr loop
        byte[] code = [0x3c, 0xe6, 0x6f, 0xd3, 0xf4, 0x0f, 0xd3, 0xff, 0x07, 0x77, 0x2c, 0x18, 0xf3];
        var machine = Ts2068();
        machine.InsertCartridge(_cartridge);
        for (var i = 0; i < code.Length; i++)
        {
            machine.WriteMemory(0x8000 + 0x6000 + i, code[i]);
        }
        machine.Cpu.PC = 0xe000;
        machine.Cpu.HL = 0xa000;
        machine.Cpu.Halted = false;
        machine.RunFrames(50);

        Allocations.AssertNone(() => machine.RunFrames(32));

        Assert.InRange(machine.Cpu.PC, 0xe000, 0xe00d);
    }
}

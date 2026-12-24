// Ported from the current Klive IDE's test/sp128-hw/scorpion/scorpion.test.ts, commit 9189b86a72 (ZX
// Spectrum clones plan, N2, R1, R2): the Scorpion ZS-256's timing, its sixteen banks, $1FFD, its own ROM
// and its TR-DOS. Its programmer's guide says how the ports decode. The IDE's partitions, flows and
// snapshots are not here yet; PentagonTests measures the contention and the floating bus.

using Klive.Emulation.Machines.ZxSpectrum128;
using Klive.Emulation.Media;
using Xunit;

namespace Klive.Emulation.Tests.ZxSpectrum128;

public class ScorpionTests
{
    private const uint InkBlack = 0xff000000u;
    private const uint PaperWhite = 0xffaaaaaau;
    private const int LoadBytes = 0x056c;

    [Fact]
    public void Runs_a_frame_of_the_48Ks_raster_at_the_Pentagons_clock()
    {
        var machine = Create();

        Assert.Equal((69888, 3500000), (machine.TactsInFrame, machine.BaseClockFrequency));
        Assert.Equal((312, 224), (machine.RasterLines, machine.ScreenLineTime));
        Assert.Equal((32, 0), (machine.InterruptTacts, machine.UlaFetchDelay));
        Assert.Equal((352, 287), (machine.ScreenWidth, machine.ScreenHeight));
        Assert.All(Enumerable.Range(0, machine.TactsInFrame), tact => Assert.Equal(0, machine.GetContentionValue(tact)));
    }

    // The interrupt is 14,336 T before the first paper pixel; its byte is fetched 2 T earlier.
    [Theory]
    [InlineData(14333, true)]
    [InlineData(14334, false)]
    public void A_write_shows_until_the_first_paper_byte_is_fetched(int frameTact, bool shows)
    {
        var machine = Create();
        machine.WriteRamBank(5, 0x1800, 0x38);
        machine.ExecuteFrame();
        machine.ExecuteInstruction();
        machine.SetTacts(machine.NextFrameStartTact + frameTact);

        machine.WriteMemory(0x4000, 0xff);
        machine.ExecuteFrame();

        Assert.Equal(shows ? InkBlack : PaperWhite, machine.PixelBuffer[(48 * machine.ScreenWidth) + 48]);
    }

    [Fact]
    public void The_128Ks_ROMs_boot_to_the_128_menu()
    {
        var machine = new ZxSpectrum128Machine(ZxSpectrum128Model.ScorpionZs256);
        for (var frame = 0; frame < 150; frame++)
        {
            machine.ExecuteFrame();
        }

        Assert.False(machine.UsesScorpionRom);
        Assert.Contains("Tape Loader", string.Join('\n', Enumerable.Range(0, 24).Select(machine.ReadScreenLine)), StringComparison.Ordinal);
    }

    // ------------------------------------------------------------------------------------------
    // The paging

    [Fact]
    public void Port_1FFD_bit_4_and_7FFD_page_each_of_the_sixteen_banks_at_C000()
    {
        var machine = Create();
        Assert.Equal(16, machine.RamBanks);
        for (var bank = 0; bank < 16; bank++)
        {
            machine.WriteRamBank(bank, 0x123, (byte)(0xa0 + bank));
        }

        for (var bank = 0; bank < 16; bank++)
        {
            machine.WritePort(0x1ffd, (byte)((bank & 0x08) << 1));
            machine.WritePort(0x7ffd, (byte)(bank & 0x07));

            Assert.Equal(bank, machine.SelectedBank);
            Assert.Equal(0xa0 + bank, machine.ReadMemory(0xc123));
        }
    }

    [Fact]
    public void Port_1FFD_bit_0_puts_the_writable_RAM_bank_0_at_0000_over_every_ROM()
    {
        var machine = Create();
        machine.WriteRamBank(0, 0x0010, 0x77);
        machine.WriteMemory(0x0010, 0x12);
        Assert.Equal(0x77, machine.ReadRamBank(0, 0x0010));

        machine.WritePort(0x1ffd, 0x03);
        Assert.Equal(0x77, machine.ReadMemory(0x0010));
        machine.WriteMemory(0x0011, 0x88);
        Assert.Equal(0x88, machine.ReadRamBank(0, 0x0011));

        // Bank 0 is at $C000 too: both are one bank.
        machine.WriteMemory(0xc012, 0x99);
        Assert.Equal(0x99, machine.ReadMemory(0x0012));

        machine.WritePort(0x1ffd, 0x00);
        Assert.Equal(0x00, machine.ReadMemory(0x0010));
    }

    [Fact]
    public void Port_1FFD_bit_1_puts_the_service_ROM_at_0000_and_FF_without_one()
    {
        var machine = Create();
        machine.WritePort(0x1ffd, 0x02);
        machine.WriteMemory(0x0000, 0x12);
        Assert.Equal((0xff, 0xff), (machine.ReadMemory(0x0000), machine.ReadRomBank(2, 0)));

        machine.SetScorpionRom(ScorpionRom());
        machine.HardReset();
        machine.WritePort(0x1ffd, 0x02);
        Assert.Equal((0x5e, 0x5e), (machine.ReadMemory(0x1234), machine.ReadRomBank(2, 0x1234)));

        // Taken away, it is gone with the next power-on.
        machine.SetScorpionRom([]);
        machine.HardReset();
        machine.WritePort(0x1ffd, 0x02);
        Assert.Equal(0xff, machine.ReadMemory(0x1234));
    }

    [Fact]
    public void Its_ports_decode_more_lines_than_the_128Ks()
    {
        var machine = Create();
        machine.WritePort(0x7ffd, 0x01);
        machine.WritePort(0x7ff9, 0x02); // A2 low: not its $7FFD
        machine.WritePort(0x3ffd, 0x03); // A14 low, A12 high: its $1FFD
        Assert.Equal((1, 3), (machine.SelectedBank, machine.Port1ffd));

        // The 128K decodes $7FF9 as $7FFD, and has no $1FFD.
        var sp128 = Sp128TestHelpers.Create();
        sp128.WritePort(0x7ff9, 0x02);
        sp128.WritePort(0x1ffd, 0x11);
        Assert.Equal((2, 0), (sp128.SelectedBank, sp128.Port1ffd));
        Assert.Equal((8, 0xff), (sp128.RamBanks, sp128.ReadRamBank(8, 0)));
    }

    [Fact]
    public void Port_7FFD_bit_5_locks_7FFD_and_not_1FFD_until_a_reset()
    {
        var machine = Create();
        machine.WritePort(0x7ffd, 0x22);
        machine.WritePort(0x7ffd, 0x05);
        Assert.Equal(2, machine.SelectedBank);
        machine.WritePort(0x1ffd, 0x11);
        Assert.Equal(10, machine.SelectedBank);

        machine.Reset();

        Assert.Equal((0, 0, true), (machine.SelectedBank, machine.Port1ffd, machine.PagingEnabled));
        machine.WriteMemory(0x0000, 0x55);
        Assert.Equal(0x00, machine.ReadMemory(0x0000));
    }

    // ------------------------------------------------------------------------------------------
    // The ROMs

    [Fact]
    public void Boots_its_own_ROM_from_the_next_hard_reset_and_leaves_the_128Ks_whole()
    {
        var machine = Create();
        machine.SetScorpionRom(ScorpionRom());
        Assert.False(machine.UsesScorpionRom);

        machine.HardReset();
        Assert.True(machine.UsesScorpionRom);
        Assert.Equal(0x01, machine.ReadMemory(0x0000));
        machine.WritePort(0x7ffd, 0x10);
        Assert.Equal(0x02, machine.ReadMemory(0x0000));

        machine.HardReset(ZxSpectrum128Model.Sinclair128);
        Assert.False(machine.UsesScorpionRom);
        Assert.Equal((0x00, 0xff), (machine.ReadMemory(0x0000), machine.ReadRomBank(2, 0)));
        Assert.Throws<ArgumentException>(() => machine.SetScorpionRom(new byte[0x4000]));
    }

    [Fact]
    public void TR_DOS_from_its_own_ROM_pages_in_unless_RAM_or_the_service_ROM_is_at_0000()
    {
        var machine = Create();
        Assert.False(machine.HasBeta128);
        machine.SetScorpionRom(ScorpionRom(Beta128TestRom.Build()));
        machine.HardReset();
        Assert.True(machine.HasBeta128);
        Assert.Equal((2, DiskSystem.TrDos), (machine.DriveCount, machine.DiskSystem));

        machine.WritePort(0x7ffd, 0x10);
        Fetch(machine, 0x3d00);
        Assert.True(machine.TrdosPaged);
        Assert.Equal(machine.ReadRomBank(3, 0x3d00), machine.ReadMemory(0x3d00));
        Fetch(machine, 0x8000);
        Assert.False(machine.TrdosPaged);

        foreach (var value in new byte[] { 0x01, 0x02 })
        {
            machine.WritePort(0x1ffd, value);
            Fetch(machine, 0x3d00);
            Assert.False(machine.TrdosPaged);
        }
    }

    [Fact]
    public void Without_its_own_ROM_TR_DOS_is_the_Pentagons()
    {
        var machine = Create();
        machine.SetTrdosRom(Beta128TestRom.Build());
        machine.HardReset();

        Assert.True(machine.HasBeta128);
        machine.WritePort(0x7ffd, 0x10);
        Fetch(machine, 0x3d00);
        Assert.True(machine.TrdosPaged);
    }

    // The tape traps stand in for 48 BASIC's routines, so only a ROM that has them byte for byte gets them.
    [Theory]
    [InlineData(false, false, 0x00, 1)]
    [InlineData(true, false, 0x00, 0)]
    [InlineData(true, true, 0x00, 1)]
    [InlineData(false, false, 0x01, 0)]
    [InlineData(false, false, 0x02, 0)]
    public void The_tape_traps_need_48_BASICs_tape_routines_at_0000(bool ownRom, bool sameRoutines, byte port1ffd, int loads)
    {
        var machine = new ZxSpectrum128Machine(ZxSpectrum128Model.ScorpionZs256);
        if (ownRom)
        {
            var rom = ScorpionRom();
            for (var offset = 0x04c2; sameRoutines && offset < 0x0605; offset++)
            {
                rom[0x4000 + offset] = machine.ReadRomBank(1, offset);
            }
            machine.SetScorpionRom(rom);
            machine.HardReset();
        }
        machine.InsertTape([new TapeDataBlock { Data = [0x00, 0x03, 0x41, 0x42] }]);
        machine.WritePort(0x7ffd, 0x10);
        machine.WritePort(0x1ffd, port1ffd);

        Fetch(machine, LoadBytes);

        Assert.Equal(loads, machine.TapeLoadStartCount);
    }

    private static ZxSpectrum128Machine Create() => Sp128TestHelpers.Create(model: ZxSpectrum128Model.ScorpionZs256);

    /* A ROM with a marker in each 16K page: 1 the 128K editor's, 2 48 BASIC's, $5E the service monitor's */
    private static byte[] ScorpionRom(byte[]? trdos = null)
    {
        var rom = new byte[ZxSpectrum128Machine.ScorpionRomSize];
        rom.AsSpan(0x0000, 0x4000).Fill(0x01);
        rom.AsSpan(0x4000, 0x4000).Fill(0x02);
        rom.AsSpan(0x8000, 0x4000).Fill(0x5e);
        trdos?.CopyTo(rom, 0xc000);
        return rom;
    }

    private static void Fetch(ZxSpectrum128Machine machine, int address)
    {
        machine.Cpu.PC = (ushort)address;
        machine.ExecuteInstruction();
    }
}

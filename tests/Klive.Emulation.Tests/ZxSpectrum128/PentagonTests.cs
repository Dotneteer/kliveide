// Ported from the current Klive IDE's test/sp128-hw/pentagon-timing.test.ts, commit 9189b86a72 (ZX
// Spectrum clones plan, Q1): the Pentagon 128's timing beside the 128K's, whose known results prove
// each measurement. The measurements run on the Scorpion too; its own tests are ScorpionTests. The IDE's flows (code injection) are not here yet.

using Klive.Emulation.Machines.ZxSpectrum128;
using Xunit;

namespace Klive.Emulation.Tests.ZxSpectrum128;

public class PentagonTests
{
    private const uint InkBlack = 0xff000000u;
    private const uint PaperWhite = 0xffaaaaaau;
    private const uint BorderRed = 0xff0000aau;

    /* The picture's border above and left of the paper, in pixels */
    private const int PaperTop = 48;
    private const int PaperLeft = 48;

    [Fact]
    public void Runs_a_frame_of_the_Pentagons_timing()
    {
        var machine = Create(ZxSpectrum128Model.Pentagon128);

        Assert.Equal(71680, machine.TactsInFrame);
        Assert.Equal(3500000, machine.BaseClockFrequency);
        Assert.Equal(320, machine.RasterLines);
        Assert.Equal(224, machine.ScreenLineTime);
        Assert.Equal(36, machine.InterruptTacts);
        Assert.Equal(0, machine.UlaFetchDelay);
        // The picture is as large as the 128K's.
        Assert.Equal((352, 287), (machine.ScreenWidth, machine.ScreenHeight));

        for (var frame = 0; frame < 10; frame++)
        {
            machine.ExecuteFrame();
        }
        Assert.Equal(10 * 71680, machine.NextFrameStartTact);
        Assert.Equal(10, machine.InterruptsRaised);
    }

    [Theory]
    [InlineData(ZxSpectrum128Model.Sinclair128)]
    [InlineData(ZxSpectrum128Model.Pentagon128)]
    [InlineData(ZxSpectrum128Model.ScorpionZs256)]
    public void Memory_is_contended_only_on_the_128K(ZxSpectrum128Model model)
    {
        var machine = Create(model);
        foreach (var (address, bank) in new[]
            { (0x8000, 0), (0xc000, 0), (0xc000, 4), (0x4000, 0), (0x6000, 0), (0xc000, 1), (0xc000, 7) })
        {
            machine.WritePort(0x7ffd, (byte)(0x10 | bank));
            // DI; LD HL,addr; LD C,16; o: LD B,0; l: LD A,(HL); LD (HL),A; DJNZ l; DEC C; JR NZ,o
            var tacts = Measure(machine,
                [0xf3, 0x21, (byte)address, (byte)(address >> 8), 0x0e, 16, 0x06, 0x00, 0x7e, 0x77, 0x10, 0xfc, 0x0d, 0x20, 0xf7]);

            var contended = model == ZxSpectrum128Model.Sinclair128 && (address is 0x4000 or 0x6000 || (bank & 1) != 0);
            // The loop's own time, over a frame long, so it meets the display.
            AssertTacts(110_896, contended, tacts, $"${address:X4}, bank {bank}");
        }
    }

    [Theory]
    [InlineData(ZxSpectrum128Model.Sinclair128)]
    [InlineData(ZxSpectrum128Model.Pentagon128)]
    [InlineData(ZxSpectrum128Model.ScorpionZs256)]
    public void Ports_are_contended_only_on_the_128K(ZxSpectrum128Model model)
    {
        var machine = Create(model);
        const int BaseTacts = 4 + 10 + 7 + (16 * (7 + (256 * 16) + (255 * 12) + 7 + 4)) + (15 * 12) + 7;
        foreach (var (port, operation) in new[] { (0x40fe, 0x79), (0x00fe, 0x78), (0x7ffd, 0x78), (0x80ff, 0x78) })
        {
            // DI; LD BC,port; LD E,16; o: LD D,0; l: OUT (C),A or IN A,(C); DEC D; JR NZ,l; DEC E; JR NZ,o
            var tacts = Measure(machine,
                [0xf3, 0x01, (byte)port, (byte)(port >> 8), 0x1e, 16, 0x16, 0x00, 0xed, (byte)operation, 0x15, 0x20, 0xfb, 0x1d, 0x20, 0xf6]);

            AssertTacts(BaseTacts, model == ZxSpectrum128Model.Sinclair128 && port != 0x80ff, tacts, $"port ${port:X4}");
        }
    }

    [Theory]
    [InlineData(ZxSpectrum128Model.Sinclair128, true)]
    [InlineData(ZxSpectrum128Model.Pentagon128, false)]
    [InlineData(ZxSpectrum128Model.ScorpionZs256, true)]
    public void An_unattached_port_reads_the_floating_bus_except_on_the_Pentagon(ZxSpectrum128Model model, bool floatingBus)
    {
        var machine = Create(model);
        for (var offset = 0; offset < 0x1b00; offset++)
        {
            machine.WriteRamBank(5, offset, 0x55);
        }

        var seen = new HashSet<byte>();
        for (var tact = 0; tact < machine.TactsInFrame; tact++)
        {
            machine.SetTacts(machine.NextFrameStartTact + tact);
            seen.Add(machine.ReadPort(0x40ff));
        }

        Assert.Equal(floatingBus ? new byte[] { 0x55, 0xff } : [0xff], seen.Order());
    }

    [Theory]
    [InlineData(0, true)]
    [InlineData(35, true)]
    [InlineData(36, false)]
    public void The_INT_line_is_active_for_the_frames_first_36_tacts(int frameTact, bool active)
    {
        var machine = Sp128TestHelpers.Create(Sp128TestHelpers.TestRom(0xf3), model: ZxSpectrum128Model.Pentagon128);
        machine.ExecuteInstruction();

        machine.SetTacts(machine.NextFrameStartTact + frameTact);
        machine.ExecuteInstruction();

        Assert.Equal(active, machine.InterruptLineActive);
    }

    // The interrupt is 17,982 T before the first paper pixel; its byte is fetched 2 T earlier.
    [Theory]
    [InlineData(17979, true)]
    [InlineData(17980, false)]
    public void A_write_shows_until_the_first_paper_byte_is_fetched(int frameTact, bool shows)
    {
        var machine = Create(ZxSpectrum128Model.Pentagon128);
        machine.WriteRamBank(5, 0x1800, 0x38);
        MoveIntoFrame(machine, frameTact);

        machine.WriteMemory(0x4000, 0xff);
        machine.ExecuteFrame();

        var pixel = machine.PixelBuffer[(PaperTop * machine.ScreenWidth) + PaperLeft];
        Assert.Equal(shows ? InkBlack : PaperWhite, pixel);
    }

    // A row's left border is drawn at the end of the line before it; the Pentagon's raster starts
    // 62 T after its interrupt, so the picture's first pixels are at 62 + 31 x 224 + 200.
    [Theory]
    [InlineData(0, 0, 7206)]
    [InlineData(1, 0, 7206 + 224)]
    [InlineData(10, 100, 62 + (42 * 224) + 26)]
    public void A_border_change_lands_on_the_pixel_drawn_next(int row, int column, int drawnAt)
    {
        var machine = Create(ZxSpectrum128Model.Pentagon128);
        machine.WritePort(0xfe, 0x00);
        MoveIntoFrame(machine, drawnAt - 1);

        machine.WritePort(0xfe, 0x02);
        machine.ExecuteFrame();

        var pixels = machine.PixelBuffer[..(machine.ScreenWidth * PaperTop)];
        Assert.Equal((row * machine.ScreenWidth) + column, pixels.IndexOf(BorderRed));
    }

    [Fact]
    public void Late_timing_and_snow_change_nothing()
    {
        var plain = Create(ZxSpectrum128Model.Pentagon128);
        var late = Create(ZxSpectrum128Model.Pentagon128);
        late.LateTiming = true;
        late.SnowEffect = true;

        for (var tact = 0; tact < plain.TactsInFrame; tact++)
        {
            Assert.Equal(plain.GetRenderingPhase(tact), late.GetRenderingPhase(tact));
            Assert.Equal(0, late.GetContentionValue(tact));
        }
    }

    [Fact]
    public void Pages_as_the_128K_does()
    {
        var machine = Create(ZxSpectrum128Model.Pentagon128);

        machine.WritePort(0x7ffd, 0x1b);
        Assert.Equal((3, 1, true, true), (machine.SelectedBank, machine.SelectedRom, machine.UseShadowScreen, machine.PagingEnabled));
        machine.WritePort(0x7ffd, 0x27);
        Assert.Equal((7, 0, false, false), (machine.SelectedBank, machine.SelectedRom, machine.UseShadowScreen, machine.PagingEnabled));
        machine.WritePort(0x7ffd, 0x01);
        Assert.Equal(7, machine.SelectedBank);
    }

    [Fact]
    public void A_hard_reset_changes_the_model_and_keeps_it_until_the_next_one()
    {
        var machine = Create(ZxSpectrum128Model.Sinclair128);

        machine.HardReset(ZxSpectrum128Model.Pentagon128);
        machine.HardReset();
        machine.Reset();
        Assert.Equal(ZxSpectrum128Model.Pentagon128, machine.Model);
        Assert.Equal(71680, machine.TactsInFrame);

        machine.HardReset(ZxSpectrum128Model.Sinclair128);
        Assert.Equal((70908, 3546900, 35), (machine.TactsInFrame, machine.BaseClockFrequency, machine.InterruptTacts));
        Assert.Equal(6, machine.GetContentionValue(14361));
    }

    [Fact]
    public void The_128Ks_ROMs_boot_to_the_128_menu()
    {
        var machine = new ZxSpectrum128Machine(ZxSpectrum128Model.Pentagon128);
        for (var frame = 0; frame < 150; frame++)
        {
            machine.ExecuteFrame();
        }

        var screen = string.Join('\n', Enumerable.Range(0, 24).Select(machine.ReadScreenLine));
        foreach (var item in new[] { "Tape Loader", "128 BASIC", "Calculator", "48 BASIC" })
        {
            Assert.Contains(item, screen, StringComparison.Ordinal);
        }
    }

    private static ZxSpectrum128Machine Create(ZxSpectrum128Model model) => Sp128TestHelpers.Create(model: model);

    /* Begins a frame and moves its beam to a tact: before a frame begins, a change has no place in it */
    private static void MoveIntoFrame(ZxSpectrum128Machine machine, int frameTact)
    {
        machine.ExecuteFrame();
        machine.ExecuteInstruction();
        machine.SetTacts(machine.NextFrameStartTact + frameTact);
    }

    /* Runs `code` from $8000 (bank 2, never contended) to a JR $ after it, and returns the tacts it took */
    private static long Measure(ZxSpectrum128Machine machine, byte[] code)
    {
        machine.InitCode([.. code, 0x18, 0xfe], 0x8000);
        machine.Cpu.PC = 0x8000;
        var start = machine.Tacts;
        while (machine.Cpu.PC != 0x8000 + code.Length)
        {
            machine.ExecuteInstruction();
            Assert.True(machine.Tacts - start < 1_000_000, "The code does not end.");
        }
        return machine.Tacts - start;
    }

    private static void AssertTacts(long uncontended, bool contended, long actual, string what)
    {
        if (contended)
        {
            Assert.True(actual > uncontended, $"{what} is not contended: {actual} T.");
        }
        else
        {
            Assert.True(actual == uncontended, $"{what}: {actual} T, not {uncontended}.");
        }
    }
}

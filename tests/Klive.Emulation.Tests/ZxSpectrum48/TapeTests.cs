using Klive.Emulation.Media;
using Klive.Emulation.Spectrum;
using Klive.Emulation.Tests.Media;
using Klive.Emulation.Tests.SpectrumKit;
using Xunit;

namespace Klive.Emulation.Tests.ZxSpectrum48;

/// <summary>The tape device on the 48K: loading fast and in real time, and SAVE (ZX Spectrum 48K plan, T1-T3).</summary>
public class TapeTests
{
    /* What Border Time shows once it runs */
    private const string BorderTimeRuns = "14112 + 224 = 14336";

    [Fact]
    public void A_fast_load_reads_the_tape_at_once()
    {
        var s = new KitSession();
        s.LoadTape(TapeFileTests.BorderTime);

        s.RunFrames(300);

        Assert.True(s.Machine.TapeAtEnd);
        Assert.Equal(4, s.Machine.TapeBlockIndex);
        Assert.Equal(4, s.Machine.TapeLoadStartCount);
        Assert.Contains(BorderTimeRuns, s.ScreenText(), StringComparison.Ordinal);
    }

    [Fact]
    public void A_real_time_load_plays_the_tape_through_the_EAR_bit()
    {
        var s = new KitSession();
        s.LoadTape(TapeFileTests.BorderTime, slow: true);

        s.RunFrames(300);
        Assert.False(s.Machine.TapeAtEnd);
        Assert.InRange(s.Machine.TapeBlockIndex, 0, 1);
        var frames = RunUntil(s, () => s.Machine.TapeAtEnd, 1500);
        s.RunFrames(300);

        // Two headers of 8,063 pilot pulses, two data blocks, their bits and pauses: about 20 seconds.
        Assert.InRange(frames, 700, 1200);
        Assert.Contains(BorderTimeRuns, s.ScreenText(), StringComparison.Ordinal);
    }

    [Fact]
    public void TZX_pulse_blocks_load_in_real_time_as_the_ROMs_blocks_do()
    {
        // Each ROM block as a pure tone (12h) of an odd pilot, a pulse sequence (13h) of the syncs,
        // and a turbo block (11h) with no pilot and no syncs: the edges a standard block makes. Not a
        // pure data block (14h): it has no terminating pulse, and the player (the C core's, and so
        // the port's) drops to low for a single instruction after its last bit, which the ROM misses.
        var builder = new TzxBuilder();
        foreach (var block in TapeFile.Read(TapeFileTests.KitFile(TapeFileTests.BorderTime)).Blocks)
        {
            builder
                .PureTone(TapeDataBlock.PilotPulse, block.Data[0] < 0x80 ? 8063 : 3223)
                .PulseSequence(TapeDataBlock.Sync1Pulse, TapeDataBlock.Sync2Pulse)
                .Turbo(block.Data, pilot: 0, sync1: 0, sync2: 0, TapeDataBlock.Bit0Pulse, TapeDataBlock.Bit1Pulse, pilotTone: 0, lastBits: 8, pause: 1000);
        }
        var s = new KitSession();
        s.BootToBasic();
        s.Machine.FastLoad = false;
        s.Machine.InsertTape(TapeFile.Read(builder.Build()).Blocks);
        s.TypeKeys([[SpectrumKey.J], [SpectrumKey.SShift, SpectrumKey.P], [SpectrumKey.SShift, SpectrumKey.P], [SpectrumKey.Enter]], hold: 5, gap: 10);

        RunUntil(s, () => s.Machine.TapeAtEnd, 1500);
        s.RunFrames(300);

        Assert.Contains(BorderTimeRuns, s.ScreenText(), StringComparison.Ordinal);
    }

    [Fact]
    public void Rewind_starts_the_tape_again_and_eject_empties_the_deck()
    {
        var s = new KitSession();
        s.LoadTape(TapeFileTests.BorderTime);
        s.RunFrames(300);
        Assert.True(s.Machine.TapeAtEnd);

        s.Machine.RewindTape();
        Assert.False(s.Machine.TapeAtEnd);
        Assert.Equal(0, s.Machine.TapeBlockIndex);

        s.Machine.EjectTape();
        Assert.Empty(s.Machine.TapeBlocks);
        Assert.True(s.Machine.TapeAtEnd);
    }

    [Fact]
    public void A_SAVE_is_captured_block_by_block_and_loads_back()
    {
        var s = new KitSession();
        s.BootToBasic();
        // A one-line program, so the SAVE has something to write: 10 PRINT 7.
        s.TypeKeys([[SpectrumKey.N1], [SpectrumKey.N0], [SpectrumKey.P], [SpectrumKey.N7], [SpectrumKey.Enter]]);
        // SAVE "abc": S is SAVE in K mode; Symbol Shift and P is the quote.
        s.TypeKeys(
            [[SpectrumKey.S], [SpectrumKey.SShift, SpectrumKey.P], [SpectrumKey.A], [SpectrumKey.B], [SpectrumKey.C],
             [SpectrumKey.SShift, SpectrumKey.P], [SpectrumKey.Enter]],
            hold: 5,
            gap: 10);
        s.RunFrames(50);
        Assert.Contains("Start tape, then press any key", s.ScreenText(), StringComparison.Ordinal);
        s.Press(SpectrumKey.Enter);

        RunUntil(s, () => s.Machine.TapeSavedRevision == 2, 800);

        var blocks = s.Machine.TapeSavedBlocks;
        Assert.Equal(2, blocks.Count);
        Assert.Equal(19, blocks[0].Length);
        Assert.Equal(0, blocks[0][0]);
        Assert.Equal(0xff, blocks[1][0]);
        var (name, contents) = SavedTape.ToTzx(blocks);
        Assert.Equal("abc.tzx", name);

        // The saved TZX loads into another machine, and its program lists.
        var loader = new KitSession();
        loader.BootToBasic();
        loader.Machine.InsertTape(TapeFile.Read(contents).Blocks);
        loader.TypeKeys([[SpectrumKey.J], [SpectrumKey.SShift, SpectrumKey.P], [SpectrumKey.SShift, SpectrumKey.P], [SpectrumKey.Enter]], hold: 5, gap: 10);
        loader.RunFrames(100);
        Assert.Contains("Program: abc", loader.ScreenText(), StringComparison.Ordinal);
        Assert.Equal(s.Spectrum48.Memory[0x5ccb..0x5cd5].ToArray(), loader.Spectrum48.Memory[0x5ccb..0x5cd5].ToArray());
    }

    /*
     * ZX Spectrum 128K plan, T2: the ROM's 50-frame wait between the header and the data is longer
     * than 3,500,000 T-states at 2x; it does not end the SAVE, and the header stays.
     */
    [Fact]
    public void A_SAVE_at_2x_keeps_its_header()
    {
        var s = new KitSession();
        s.Spectrum48.TargetClockMultiplier = 2;
        s.BootToBasic();
        s.TypeKeys([[SpectrumKey.N1], [SpectrumKey.N0], [SpectrumKey.P], [SpectrumKey.N7], [SpectrumKey.Enter]]);
        s.TypeKeys(
            [[SpectrumKey.S], [SpectrumKey.SShift, SpectrumKey.P], [SpectrumKey.A], [SpectrumKey.SShift, SpectrumKey.P], [SpectrumKey.Enter]],
            hold: 5,
            gap: 10);
        s.RunFrames(50);
        s.Press(SpectrumKey.Enter);

        RunUntil(s, () => s.Machine.TapeSavedRevision == 2, 800);

        Assert.Equal([19, 15], s.Machine.TapeSavedBlocks.Select(b => b.Length));
    }

    /* Runs frames until the condition holds; returns how many it took */
    private static int RunUntil(KitSession s, Func<bool> condition, int maxFrames)
    {
        for (var frame = 0; frame < maxFrames; frame++)
        {
            if (condition())
            {
                return frame;
            }
            s.RunFrames();
        }
        Assert.Fail($"The condition did not hold within {maxFrames} frames.");
        return maxFrames;
    }
}

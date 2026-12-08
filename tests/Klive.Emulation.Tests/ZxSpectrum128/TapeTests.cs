using Klive.Emulation.Media;
using Klive.Emulation.Spectrum;
using Klive.Emulation.Tests.Media;
using Klive.Emulation.Tests.SpectrumKit;
using Xunit;

namespace Klive.Emulation.Tests.ZxSpectrum128;

/// <summary>
/// The tape device on the 128K (ZX Spectrum 128K plan, T1, T2): a load through the start-up menu's
/// Tape Loader, fast and in real time, and a SAVE from 128 BASIC.
/// </summary>
public class TapeTests
{
    /* What Border Time shows once it runs */
    private const string BorderTimeRuns = "14112 + 224 = 14336";

    [Fact]
    public void A_fast_load_through_the_Tape_Loader_reads_the_tape_at_once()
    {
        var s = KitSession.Sp128();
        s.LoadTape(TapeFileTests.BorderTime);

        s.RunFrames(300);

        // The trap loads while the Tape Loader has ROM 1, the 48 BASIC, paged in (T1).
        Assert.True(s.Machine.TapeAtEnd);
        Assert.Equal(4, s.Machine.TapeLoadStartCount);
        Assert.Contains(BorderTimeRuns, s.ScreenText(), StringComparison.Ordinal);
    }

    [Fact]
    public void A_real_time_load_through_the_Tape_Loader_plays_the_tape_through_the_EAR_bit()
    {
        var s = KitSession.Sp128();
        s.LoadTape(TapeFileTests.BorderTime, slow: true);

        s.RunFrames(300);
        Assert.False(s.Machine.TapeAtEnd);
        var frames = RunUntil(s, () => s.Machine.TapeAtEnd, 1500);
        s.RunFrames(300);

        Assert.InRange(frames, 700, 1200);
        Assert.Contains(BorderTimeRuns, s.ScreenText(), StringComparison.Ordinal);
    }

    [Fact]
    public void A_SAVE_from_128_BASIC_is_captured_and_loads_back_through_the_Tape_Loader()
    {
        var s = KitSession.Sp128();
        s.RunFrames(100);
        // The menu's second item: down, then ENTER.
        s.Press(SpectrumKey.CShift, SpectrumKey.N6);
        s.Press(SpectrumKey.Enter);
        s.RunFrames(50);
        // 128 BASIC takes its keywords letter by letter; it lists the line before it takes more keys.
        Type(s, "10 PRINT 7\n");
        s.RunFrames(50);
        Type(s, "SAVE \"abc\"\n");
        s.RunFrames(50);
        Assert.Contains("Start tape, then press any key", s.ScreenText(), StringComparison.Ordinal);
        s.Press(SpectrumKey.Enter);

        // T2: the ROM waits 50 frames between the header and the data, which is more than the C
        // core's 3,500,000 T-states on the 128K; the header must stay in the same SAVE.
        RunUntil(s, () => s.Machine.TapeSavedRevision == 2, 800);

        var blocks = s.Machine.TapeSavedBlocks;
        Assert.Equal(2, blocks.Count);
        Assert.Equal(19, blocks[0].Length);
        Assert.Equal((0, 0xff), (blocks[0][0], blocks[1][0]));
        var (name, contents) = SavedTape.ToTzx(blocks);
        Assert.Equal("abc.tzx", name);

        // The saved TZX loads into another 128K, at its PROG.
        var loader = KitSession.Sp128();
        loader.Machine.FastLoad = true;
        var tape = Path.Combine(KitSession.OutputFolder, "sp128-save-abc.tzx");
        Directory.CreateDirectory(KitSession.OutputFolder);
        File.WriteAllBytes(tape, contents);
        loader.LoadTape(tape);
        loader.RunFrames(150);
        var program = blocks[1][1..^1];
        var prog = loader.Peek(0x5c53) | (loader.Peek(0x5c54) << 8);
        Assert.Equal(program, Enumerable.Range(prog, program.Length).Select(a => loader.Peek(a)).ToArray());
    }

    /* Types text into 128 BASIC: letters, digits, space, the quote and ENTER (\n) */
    private static void Type(KitSession s, string text)
    {
        foreach (var c in text)
        {
            SpectrumKey[] chord = c switch
            {
                '\n' => [SpectrumKey.Enter],
                ' ' => [SpectrumKey.Space],
                '"' => [SpectrumKey.SShift, SpectrumKey.P],
                >= '0' and <= '9' => [Enum.Parse<SpectrumKey>($"N{c}")],
                _ => [Enum.Parse<SpectrumKey>(char.ToUpperInvariant(c).ToString())],
            };
            s.TypeKeys([chord], hold: 3, gap: 3);
        }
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

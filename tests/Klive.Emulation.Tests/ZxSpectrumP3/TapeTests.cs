using Klive.Emulation.Machines.ZxSpectrumP3;
using Klive.Emulation.Media;
using Klive.Emulation.Spectrum;
using Klive.Emulation.Tests.Media;
using Klive.Emulation.Tests.SpectrumKit;
using Xunit;

namespace Klive.Emulation.Tests.ZxSpectrumP3;

/// <summary>
/// The tape device on the +2A/+3 (ZX Spectrum +2A/+3 plan, T1, T2): a load through the start-up
/// menu's Loader, fast and in real time, and a SAVE from +3 BASIC.
/// </summary>
public class TapeTests(ITestOutputHelper output)
{
    /* What Border Time shows once it runs */
    private const string BorderTimeRuns = "14112 + 224 = 14336";

    public static TheoryData<ZxSpectrumP3RomSet, int> Machines
    {
        get
        {
            var machines = new TheoryData<ZxSpectrumP3RomSet, int>();
            foreach (var romSet in Enum.GetValues<ZxSpectrumP3RomSet>())
            {
                machines.Add(romSet, 0);
                machines.Add(romSet, 1);
            }
            return machines;
        }
    }

    /* With an empty drive the Loader looks for a disk first, and then takes the tape */
    [Theory]
    [MemberData(nameof(Machines))]
    public void A_fast_load_through_the_Loader_reads_the_tape_at_once(ZxSpectrumP3RomSet romSet, int drives)
    {
        var s = KitSession.P3(new ZxSpectrumP3Model(romSet, drives));
        s.LoadTape(TapeFileTests.BorderTime);

        s.RunFrames(500);

        // The trap loads while the Loader has ROM 3, the 48 BASIC, paged in (T1).
        Assert.True(s.Machine.TapeAtEnd, s.ScreenText());
        Assert.Equal(4, s.Machine.TapeLoadStartCount);
        Assert.Contains(BorderTimeRuns, s.ScreenText(), StringComparison.Ordinal);
    }

    [Fact]
    public void A_real_time_load_through_the_Loader_plays_the_tape_through_the_EAR_bit()
    {
        var s = Plus2A();
        s.LoadTape(TapeFileTests.BorderTime, slow: true);

        s.RunFrames(300);
        Assert.False(s.Machine.TapeAtEnd);
        var frames = RunUntil(s, () => s.Machine.TapeAtEnd, 1500);
        s.RunFrames(300);

        Assert.InRange(frames, 700, 1200);
        Assert.Contains(BorderTimeRuns, s.ScreenText(), StringComparison.Ordinal);
    }

    [Theory]
    [InlineData(ZxSpectrumP3RomSet.Amstrad41, 1)]
    [InlineData(ZxSpectrumP3RomSet.Amstrad41, 8)]
    [InlineData(ZxSpectrumP3RomSet.Amstrad40, 1)]
    [InlineData(ZxSpectrumP3RomSet.Amstrad41Spanish, 1)]
    [InlineData(ZxSpectrumP3RomSet.Plus3E, 1)]
    public void A_SAVE_from_plus3_BASIC_is_captured_and_loads_back_through_the_Loader(ZxSpectrumP3RomSet romSet, int multiplier)
    {
        var s = KitSession.P3(new ZxSpectrumP3Model(romSet, 0));
        StartSave(s, multiplier);

        output.WriteLine(s.ScreenText());
        // T2: the ROM waits 50 frames between the header and the data: one SAVE has both.
        RunUntil(s, () => s.Machine.TapeSavedRevision == 2, 800);

        var blocks = s.Machine.TapeSavedBlocks;
        Assert.Equal(2, blocks.Count);
        Assert.Equal(19, blocks[0].Length);
        Assert.Equal((0, 0xff), (blocks[0][0], blocks[1][0]));
        var (name, contents) = SavedTape.ToTzx(blocks);
        Assert.Equal("abc.tzx", name);

        // The saved TZX loads into another +2A, at its PROG.
        var tape = Path.Combine(KitSession.OutputFolder, $"spp3-save-abc-{romSet}-{multiplier}.tzx");
        Directory.CreateDirectory(KitSession.OutputFolder);
        File.WriteAllBytes(tape, contents);
        var loader = Plus2A();
        loader.LoadTape(tape);
        loader.RunFrames(150);
        var program = blocks[1][1..^1];
        var prog = loader.Peek(0x5c53) | (loader.Peek(0x5c54) << 8);
        Assert.Equal(program, Enumerable.Range(prog, program.Length).Select(a => loader.Peek(a)).ToArray());
    }

    /* The ROM leaves a BREAK by the way a finished block takes: half a block is no block */
    [Fact]
    public void BREAK_in_the_middle_of_a_SAVE_keeps_no_block()
    {
        var s = Plus2A();
        StartSave(s, multiplier: 1);
        // The header's pilot takes 246 frames from the key, and its 19 bytes 5; Press took 15.
        s.RunFrames(233);

        s.Press(SpectrumKey.CShift, SpectrumKey.Space).RunFrames(200);

        Assert.Equal(0, s.Machine.TapeSavedRevision);
        Assert.Contains("BREAK", s.ScreenText(), StringComparison.Ordinal);
    }

    /* From the menu: +3 BASIC, a program and SAVE "abc" to the tape, up to the key the ROM waits for */
    private static void StartSave(KitSession s, int multiplier)
    {
        s.BootToMenuP3().RunFrames(5);
        s.SpectrumP3.TargetClockMultiplier = multiplier;
        // The menu's second item: down, then ENTER.
        s.Press(SpectrumKey.CShift, SpectrumKey.N6).Press(SpectrumKey.Enter).RunFrames(50);
        s.TypeText("10 print 7").Press(SpectrumKey.Enter).RunFrames(50);
        if (s.SpectrumP3.Model.RomSet == ZxSpectrumP3RomSet.Plus3E)
        {
            // The +2E saves to its RAM disk, M:, until it is told to use the tape.
            s.TypeText("save \"t:\"").Press(SpectrumKey.Enter).RunFrames(50).Press(SpectrumKey.Enter).RunFrames(60);
        }
        s.TypeText("save \"abc\"").Press(SpectrumKey.Enter).RunFrames(50);
        s.Press(SpectrumKey.Enter);
    }

    private static KitSession Plus2A() => KitSession.P3(new ZxSpectrumP3Model(ZxSpectrumP3RomSet.Amstrad41, 0));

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
        Assert.Fail($"The condition did not hold within {maxFrames} frames:\n{s.ScreenText()}");
        return maxFrames;
    }
}

using Klive.Emulation.Media;
using Klive.Emulation.Tests.SpectrumKit;
using Xunit;

namespace Klive.Emulation.Tests.Media;

/// <summary>The TAP and TZX readers and the saved tape's writer (ZX Spectrum 48K plan, T1, T3).</summary>
public class TapeFileTests
{
    internal const string BorderTime = "border-time/Border Time (2011-08-20)(Bobrowski, Jan)[!].tap";

    internal static byte[] KitFile(string file) => File.ReadAllBytes(Path.Combine(KitSession.KitFolder, file));

    [Fact]
    public void A_TAP_files_blocks_are_its_ROM_blocks_with_the_ROMs_timing()
    {
        var tape = TapeFile.Read(KitFile(BorderTime));

        Assert.Equal(TapeFormat.Tap, tape.Format);
        Assert.Null(tape.Version);
        Assert.Equal([19, 390, 19, 259], tape.Blocks.Select(b => b.Data.Length));
        Assert.Equal([0, 255, 0, 255], tape.Blocks.Select(b => (int)b.Data[0]));
        var header = tape.Blocks[0];
        Assert.Equal(1000, header.PauseAfter);
        Assert.Equal(TapeDataBlock.PilotPulse, header.PilotPulseLength);
        Assert.Equal(0, header.PilotPulseCount);
        Assert.Null(header.Pulses);
    }

    [Fact]
    public void Every_kit_tape_reads()
    {
        var files = Directory.GetFiles(KitSession.KitFolder, "*.tap", SearchOption.AllDirectories);
        Assert.NotEmpty(files);
        foreach (var file in files)
        {
            Assert.NotEmpty(TapeFile.Read(File.ReadAllBytes(file)).Blocks);
        }
    }

    [Fact]
    public void A_truncated_TAP_file_says_which_block_runs_past_its_end()
    {
        var bytes = KitFile(BorderTime)[..30];

        var error = Assert.Throws<TapeFormatException>(() => TapeFile.Read(bytes));

        Assert.Equal("The file is not a TZX file, and as a TAP file its block 2 runs past the end of the file", error.Message);
    }

    [Fact]
    public void A_TZX_files_played_blocks_become_tape_blocks()
    {
        var tzx = new TzxBuilder()
            .Standard([0x00, 1, 2], pause: 500)
            .Turbo([0xff, 3], pilot: 2000, sync1: 600, sync2: 700, zero: 800, one: 1600, pilotTone: 4000, lastBits: 6, pause: 300)
            .PureTone(2168, 3223)
            .PulseSequence(667, 735)
            .PureData([0xff, 4, 5], zero: 855, one: 1710, lastBits: 8, pause: 1000)
            .DirectRecording([0b1110_0011, 0b0000_0000], tactsPerSample: 79, lastBits: 4, pause: 20)
            .Pause(2000)
            .Build();

        var tape = TapeFile.Read(tzx);

        Assert.Equal(TapeFormat.Tzx, tape.Format);
        Assert.Equal("1.20", tape.Version);
        Assert.Equal(7, tape.Blocks.Count);

        var standard = tape.Blocks[0];
        Assert.Equal([0, 1, 2], standard.Data);
        // The current reader keeps the default pause for a standard block, not the block's.
        Assert.Equal(1000, standard.PauseAfter);

        var turbo = tape.Blocks[1];
        Assert.Equal((2000, 600, 700, 800, 1600), (turbo.PilotPulseLength, turbo.Sync1PulseLength, turbo.Sync2PulseLength, turbo.ZeroBitPulseLength, turbo.OneBitPulseLength));
        Assert.Equal((4000, 6, 300, TapeDataBlock.TermSyncPulse), (turbo.PilotPulseCount, turbo.LastByteUsedBits, turbo.PauseAfter, turbo.EndSyncPulseLength));

        Assert.Equal([new TapePulses(2168, 3223)], tape.Blocks[2].Pulses!);
        Assert.Equal(0, tape.Blocks[2].PauseAfter);
        Assert.Equal([new TapePulses(667, 1), new TapePulses(735, 1)], tape.Blocks[3].Pulses!);

        var pure = tape.Blocks[4];
        Assert.Equal((0, 0, 0, 0, 0), (pure.PilotPulseLength, pure.PilotPulseCount, pure.Sync1PulseLength, pure.Sync2PulseLength, pure.EndSyncPulseLength));
        Assert.Equal((855, 1710), (pure.ZeroBitPulseLength, pure.OneBitPulseLength));

        // 111 000 11, then 0000 of the last byte's four bits: runs of 3, 3, 2 and 4 samples.
        Assert.Equal(
            [new TapePulses(3 * 79, 1), new TapePulses(3 * 79, 1), new TapePulses(2 * 79, 1), new TapePulses(4 * 79, 1)],
            tape.Blocks[5].Pulses!);
        Assert.Equal(20, tape.Blocks[5].PauseAfter);

        var pause = tape.Blocks[6];
        Assert.Empty(pause.Data);
        Assert.Equal((2000, 0, 0), (pause.PauseAfter, pause.PilotPulseLength, pause.LastByteUsedBits));
    }

    [Fact]
    public void A_TZX_files_other_blocks_are_read_past()
    {
        var tzx = new TzxBuilder()
            .Raw(0x30, [3, (byte)'a', (byte)'b', (byte)'c'])
            .Raw(0x21, [2, (byte)'g', (byte)'1'])
            .Standard([0xff, 9])
            .Raw(0x22, [])
            .Raw(0x32, [5, 0, 1, 0, 2, (byte)'x', (byte)'y'])
            .Raw(0x24, [2, 0])
            .Raw(0x25, [])
            .Raw(0x5a, [(byte)'X', (byte)'T', (byte)'a', (byte)'p', (byte)'e', (byte)'!', 0x1a, 1, 20])
            .Build();

        var tape = TapeFile.Read(tzx);

        Assert.Equal(TapeFormat.Tzx, tape.Format);
        Assert.Equal([0xff, 9], Assert.Single(tape.Blocks).Data);
    }

    [Fact]
    public void A_TZX_with_an_unknown_block_is_not_a_tape()
    {
        var tzx = new TzxBuilder().Standard([0xff, 9]).Raw(0x7f, []).Build();

        Assert.False(TapeFile.TryReadTzx(tzx, out _, out _, out var error));
        Assert.Equal("Unknown TZX block type: 127", error);
        Assert.Throws<TapeFormatException>(() => TapeFile.Read(tzx));
    }

    [Fact]
    public void A_saved_tape_is_a_TZX_named_after_its_header()
    {
        var header = new byte[19];
        header[1] = 3;
        "  abc     "u8.CopyTo(header.AsSpan(2));
        byte[] data = [0xff, 1, 2, 3, 0xff];

        var (name, contents) = SavedTape.ToTzx([header, data]);

        Assert.Equal("abc.tzx", name);
        var tape = TapeFile.Read(contents);
        Assert.Equal(TapeFormat.Tzx, tape.Format);
        Assert.Equal([header, data], tape.Blocks.Select(b => b.Data));
    }

    [Fact]
    public void A_saved_tape_with_no_header_is_named_export()
    {
        Assert.Equal("export.tzx", SavedTape.ToTzx([[0xff, 1]]).Name);
    }
}

/// <summary>Writes TZX files for the tests.</summary>
internal sealed class TzxBuilder
{
    private readonly List<byte> _bytes = [.. "ZXTape!"u8, 0x1a, 1, 20];

    public TzxBuilder Raw(byte id, byte[] body)
    {
        _bytes.Add(id);
        _bytes.AddRange(body);
        return this;
    }

    public TzxBuilder Standard(byte[] data, int pause = 1000) =>
        Raw(0x10, [.. Word(pause), .. Word(data.Length), .. data]);

    public TzxBuilder Turbo(byte[] data, int pilot, int sync1, int sync2, int zero, int one, int pilotTone, byte lastBits, int pause) =>
        Raw(0x11, [.. Word(pilot), .. Word(sync1), .. Word(sync2), .. Word(zero), .. Word(one), .. Word(pilotTone), lastBits, .. Word(pause), .. Length24(data.Length), .. data]);

    public TzxBuilder PureTone(int length, int count) => Raw(0x12, [.. Word(length), .. Word(count)]);

    public TzxBuilder PulseSequence(params int[] lengths) => Raw(0x13, [(byte)lengths.Length, .. lengths.SelectMany(Word)]);

    public TzxBuilder PureData(byte[] data, int zero, int one, byte lastBits, int pause) =>
        Raw(0x14, [.. Word(zero), .. Word(one), lastBits, .. Word(pause), .. Length24(data.Length), .. data]);

    public TzxBuilder DirectRecording(byte[] data, int tactsPerSample, byte lastBits, int pause) =>
        Raw(0x15, [.. Word(tactsPerSample), .. Word(pause), lastBits, .. Length24(data.Length), .. data]);

    public TzxBuilder Pause(int milliseconds) => Raw(0x20, Word(milliseconds));

    public byte[] Build() => [.. _bytes];

    private static byte[] Word(int value) => [(byte)value, (byte)(value >> 8)];

    private static byte[] Length24(int value) => [(byte)value, (byte)(value >> 8), (byte)(value >> 16)];
}

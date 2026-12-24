// Ported from the current Klive IDE's test/timex/dck-file.test.ts, commit 9189b86a72 (ZX Spectrum clones
// plan, Q2).

using Klive.Emulation.Media;
using Xunit;
using static Klive.Emulation.Tests.Timex.TimexTestHelpers;

namespace Klive.Emulation.Tests.Media;

public class DckFileTests
{
    private static byte[] Filled(int value) => [.. Enumerable.Repeat((byte)value, 0x2000)];

    [Fact]
    public void A_bank_has_its_chunks_types_and_contents()
    {
        var dock = Assert.Single(DckFile.Read(DckBytes(DckFile.DockBank, [2, 0, 1, 3, 0, 0, 0, 0], chunk => Filled(0xaa + chunk))));

        Assert.Equal(DckFile.DockBank, dock.Bank);
        Assert.Equal(
            [DckChunk.Image, DckChunk.Empty, DckChunk.Ram, DckChunk.Ram | DckChunk.Image, DckChunk.Empty, DckChunk.Empty, DckChunk.Empty, DckChunk.Empty],
            dock.ChunkTypes);
        Assert.Equal(Filled(0xaa), dock.Chunks[0]);
        Assert.Null(dock.Chunks[1]);
        Assert.Null(dock.Chunks[2]);
        Assert.Equal(Filled(0xad), dock.Chunks[3]);
    }

    [Fact]
    public void A_file_can_have_several_banks()
    {
        byte[] file =
        [
            .. DckBytes(DckFile.DockBank, [2, 0, 0, 0, 0, 0, 0, 1], _ => Filled(1)),
            .. DckBytes(DckFile.ExromBank, [3, 0, 0, 0, 0, 0, 0, 0], _ => Filled(2)),
        ];

        var banks = DckFile.Read(file);

        Assert.Equal([DckFile.DockBank, DckFile.ExromBank], banks.Select(b => b.Bank));
        Assert.Equal(DckChunk.Ram, banks[0].ChunkTypes[7]);
        Assert.Equal(Filled(2), banks[1].Chunks[0]);
    }

    [Fact]
    public void A_file_that_ends_early_or_is_empty_is_refused()
    {
        Assert.Contains("header", Refused([0, 2, 0]), StringComparison.Ordinal);
        Assert.Contains("chunk 0", Refused([0, 2, 0, 0, 0, 0, 0, 0, 0, 1, 2]), StringComparison.Ordinal);
        Assert.Contains("empty", Refused([]), StringComparison.Ordinal);

        static string Refused(byte[] file) => Assert.Throws<DckFormatException>(() => DckFile.Read(file)).Message;
    }
}

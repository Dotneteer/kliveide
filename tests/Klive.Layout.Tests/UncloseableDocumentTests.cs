using Xunit;

namespace Klive.Layout.Tests;

/// <summary>A document that cannot be closed, as the emulator (UI shell plan, step 20).</summary>
public class UncloseableDocumentTests
{
    private static Document Doc(string id) => new(id, id, "·");

    // EM1
    [Fact]
    public async Task Closing_commands_leave_it_open_and_close_the_others()
    {
        var area = new DocumentArea();
        var region = area.ActiveRegion;
        var emulator = area.Open(new Document("emulator", "Emulator", "▣") { CanClose = false });
        var a = area.Open(Doc("a"));
        var b = area.Open(Doc("b"));

        region.Close(emulator);
        Assert.False(await region.RequestCloseAsync(emulator));
        Assert.Equal([emulator, a, b], region.Documents);

        Assert.True(await region.CloseOthersAsync(a));
        Assert.Equal([emulator, a], region.Documents);

        Assert.True(await region.CloseAllAsync());
        Assert.Equal([emulator], region.Documents);
        Assert.Same(emulator, region.Active);
    }

    // C2, EM1
    [Fact]
    public void It_moves_like_any_other_document_and_keeps_its_new_region()
    {
        var area = new DocumentArea();
        var emulator = area.Open(new Document("emulator", "Emulator", "▣") { CanClose = false });
        var a = area.Open(Doc("a"));

        var right = area.Split(emulator, SplitSide.Right)!;
        Assert.Equal([emulator], right.Documents);
        Assert.Equal([a], area.RegionOf(a)!.Documents);

        area.Move(emulator, area.RegionOf(a)!);
        Assert.Single(area.Regions);
        Assert.Equal([a, emulator], area.ActiveRegion.Documents);
    }
}

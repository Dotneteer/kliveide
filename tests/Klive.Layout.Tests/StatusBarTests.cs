using Xunit;

namespace Klive.Layout.Tests;

/// <summary>The status bar's model (UI shell plan, step 19).</summary>
public class StatusBarTests
{
    // B2
    [Fact]
    public void The_right_side_shows_the_active_documents_items()
    {
        var area = new DocumentArea();
        var bar = new StatusBarModel(area);
        bar.Add(new StatusBarItem("machine", "Machine State", "Machine: stopped"));
        var position = new StatusBarItem("position", "Line and Column", "Ln 1, Col 1");
        var file = area.Open(new Document("file", "file", "¶") { StatusItems = [position] });
        var changes = 0;
        bar.Changed += (_, _) => changes++;

        Assert.Equal(["machine"], bar.Left.Select(i => i.Id));
        Assert.Equal([position], bar.Right);

        var other = area.Open(new Document("other", "other", "·"));
        Assert.Empty(bar.Right);
        Assert.True(changes > 0);

        area.ActiveRegion.Select(file);
        Assert.Equal([position], bar.Right);

        area.ActiveRegion.Close(file);
        Assert.Same(other, area.ActiveDocument);
        Assert.Empty(bar.Right);
        Assert.Throws<ArgumentException>(() => bar.Add(new StatusBarItem("machine", "Again")));
    }

    // B2
    [Fact]
    public void The_right_ends_items_follow_the_active_documents_and_a_bar_needs_no_documents()
    {
        var area = new DocumentArea();
        var bar = new StatusBarModel(area);
        var type = new StatusBarItem("type", "Machine Type");
        bar.AddRight(type);
        Assert.Equal([type], bar.Right);
        var position = new StatusBarItem("position", "Line and Column");
        area.Open(new Document("file", "file", "¶") { StatusItems = [position] });
        Assert.Equal([position, type], bar.Right);
        Assert.Throws<ArgumentException>(() => bar.Add(new StatusBarItem("type", "Again")));

        var alone = new StatusBarModel();
        alone.AddRight(type);
        Assert.Empty(alone.Left);
        Assert.Equal([type], alone.Right);
    }

    // B2
    [Fact]
    public void Hiding_is_kept_by_id_also_for_an_item_not_on_the_bar()
    {
        var area = new DocumentArea();
        var bar = new StatusBarModel(area);
        var machine = new StatusBarItem("machine", "Machine State");
        bar.Add(machine);
        var saved = 0;
        bar.HiddenChanged += (_, _) => saved++;

        bar.Toggle(machine);
        Assert.True(bar.IsHidden(machine));
        bar.SetHidden(machine, hidden: true);
        Assert.Equal(1, saved);

        // A document's item hidden while the document is closed: its next view is hidden too.
        bar.SetHiddenIds(["position", "machine"]);
        Assert.Equal(["machine", "position"], bar.HiddenIds);
        Assert.True(bar.IsHidden(new StatusBarItem("position", "Line and Column")));
        Assert.Equal(1, saved);

        bar.Toggle(machine);
        Assert.False(bar.IsHidden(machine));
        Assert.Equal(["position"], bar.HiddenIds);
        Assert.Equal(2, saved);
    }

    [Fact]
    public void An_item_tells_when_its_text_changes()
    {
        var item = new StatusBarItem("machine", "Machine State", "Machine: stopped");
        var changes = 0;
        item.Changed += (_, _) => changes++;

        item.Text = "Machine: running";
        item.Text = "Machine: running";

        Assert.Equal(1, changes);
        Assert.Throws<ArgumentException>(() => new StatusBarItem(" ", "Nothing"));
    }
}

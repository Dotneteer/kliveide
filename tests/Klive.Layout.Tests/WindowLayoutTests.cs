using Xunit;

namespace Klive.Layout.Tests;

public class WindowLayoutTests
{
    private const double ActivityBar = 48;

    /// <summary>A layout with the side bars 256 wide and the panel 200 high, the secondary side bar hidden.</summary>
    private static WindowLayout Layout(double width = 1280, double height = 700)
    {
        var layout = new WindowLayout(1280, 700, ActivityBar);
        layout.Drag(LayoutPart.SecondarySideBar, 256);
        layout.SetVisible(LayoutPart.SecondarySideBar, false);
        layout.Drag(LayoutPart.PrimarySideBar, 256);
        layout.Drag(LayoutPart.Panel, 200);
        layout.Resize(width, height);
        return layout;
    }

    [Fact]
    public void The_default_layout_shows_the_primary_side_bar_on_the_left_and_the_panel_below()
    {
        var layout = new WindowLayout(1280, 700, ActivityBar);

        // The current Klive IDE's starting sizes: a quarter of the width, a third of the height.
        Assert.Equal(
            [
                new(ColumnKind.ActivityBar, 48),
                new(ColumnKind.PrimarySideBar, 320),
                new(ColumnKind.Middle, 1280 - 48 - 320),
            ],
            layout.Columns);
        Assert.Equal([new(RowKind.MainContent, 469), new(RowKind.Panel, 231)], layout.Rows);
        Assert.False(layout.IsVisible(LayoutPart.SecondarySideBar));
        Assert.Equal(Side.Right, layout.SecondarySide);
    }

    // L3
    [Fact]
    public void Moving_the_primary_side_bar_right_moves_the_activity_bar_with_it_and_the_secondary_side_bar_left()
    {
        var layout = Layout();
        layout.SetVisible(LayoutPart.SecondarySideBar, true);

        layout.PrimarySide = Side.Right;

        Assert.Equal(Side.Right, layout.ActivityBarSide);
        Assert.Equal(Side.Left, layout.SecondarySide);
        Assert.Equal(
            [ColumnKind.SecondarySideBar, ColumnKind.Middle, ColumnKind.PrimarySideBar, ColumnKind.ActivityBar],
            layout.Columns.Select(c => c.Kind));
    }

    // L5
    [Fact]
    public void The_side_bars_and_the_panel_stop_at_their_minimum_and_at_what_the_main_content_area_needs()
    {
        var layout = Layout();
        layout.SetVisible(LayoutPart.SecondarySideBar, true);

        layout.Drag(LayoutPart.PrimarySideBar, 100);
        layout.Drag(LayoutPart.Panel, 100);

        Assert.Equal(128, layout.SizeOf(LayoutPart.PrimarySideBar));
        Assert.Equal(128, layout.SizeOf(LayoutPart.Panel));

        layout.Drag(LayoutPart.PrimarySideBar, 5000);
        layout.Drag(LayoutPart.Panel, 5000);

        Assert.Equal(128, layout.MainContentWidth);
        Assert.Equal(1280 - 48 - 256 - 128, layout.SizeOf(LayoutPart.PrimarySideBar));
        Assert.Equal(128, layout.MainContentHeight);
    }

    // L5
    [Fact]
    public void Every_part_at_its_minimum_fits_the_minimum_window()
    {
        // The minimum window, 1024 × 768, less a toolbar and a status bar three times their base height.
        var layout = Layout(1024, 768 - 186);
        layout.SetVisible(LayoutPart.SecondarySideBar, true);

        Assert.True(48 + 128 + 128 + 128 <= layout.Width);
        Assert.True(128 + 128 <= layout.Height);
        Assert.Equal(layout.Width, layout.Columns.Sum(c => c.Width));
        Assert.Equal(layout.Height, layout.Rows.Sum(r => r.Height));
    }

    // L6
    [Theory]
    [InlineData(LayoutPart.PrimarySideBar)]
    [InlineData(LayoutPart.SecondarySideBar)]
    [InlineData(LayoutPart.Panel)]
    public void Dragging_below_half_the_minimum_snaps_closed_and_dragging_back_out_opens_at_the_minimum(LayoutPart part)
    {
        var layout = Layout();
        layout.SetVisible(part, true);

        layout.Drag(part, 70);
        Assert.True(layout.IsVisible(part));
        Assert.Equal(128, layout.SizeOf(part));

        layout.Drag(part, 63);
        Assert.False(layout.IsVisible(part));

        layout.Drag(part, 64);
        Assert.True(layout.IsVisible(part));
        Assert.Equal(128, layout.SizeOf(part));
    }

    // L6, L8
    [Fact]
    public void A_hidden_part_keeps_its_size_and_shows_again_at_it()
    {
        var layout = Layout();
        layout.Drag(LayoutPart.PrimarySideBar, 300);

        layout.Toggle(LayoutPart.PrimarySideBar);
        Assert.False(layout.IsVisible(LayoutPart.PrimarySideBar));
        Assert.Equal(1280 - 48, layout.MainContentWidth);

        layout.Toggle(LayoutPart.PrimarySideBar);
        Assert.True(layout.IsVisible(LayoutPart.PrimarySideBar));
        Assert.Equal(300, layout.SizeOf(LayoutPart.PrimarySideBar));
    }

    // L7
    [Fact]
    public void A_shrinking_window_takes_space_from_the_main_content_area_first()
    {
        var layout = Layout();

        layout.Resize(800, 500);

        Assert.Equal(256, layout.SizeOf(LayoutPart.PrimarySideBar));
        Assert.Equal(800 - 48 - 256, layout.MainContentWidth);
        Assert.Equal(200, layout.SizeOf(LayoutPart.Panel));
        Assert.Equal(300, layout.MainContentHeight);
    }

    // L7
    [Fact]
    public void Past_the_main_content_minimum_the_side_bars_shrink_in_proportion_down_to_their_own_minimum()
    {
        var layout = Layout();
        layout.SetVisible(LayoutPart.SecondarySideBar, true);
        layout.Drag(LayoutPart.SecondarySideBar, 192);

        // The side bars have 128 and 64 above their minimum; the window takes 96 more than the main
        // content area can give.
        layout.Resize(48 + 256 + 192 + 128 - 96, 700);

        Assert.Equal(128, layout.MainContentWidth);
        Assert.Equal(256 - 64, layout.SizeOf(LayoutPart.PrimarySideBar), precision: 9);
        Assert.Equal(192 - 32, layout.SizeOf(LayoutPart.SecondarySideBar), precision: 9);

        layout.Resize(100, 700);

        Assert.Equal(128, layout.SizeOf(LayoutPart.PrimarySideBar));
        Assert.Equal(128, layout.SizeOf(LayoutPart.SecondarySideBar));
    }

    // L7
    [Fact]
    public void Past_the_main_content_minimum_the_panel_shrinks_down_to_its_own_minimum()
    {
        var layout = Layout();

        layout.Resize(1280, 300);
        Assert.Equal(128, layout.MainContentHeight);
        Assert.Equal(172, layout.PanelHeight);

        layout.Resize(1280, 200);
        Assert.Equal(128, layout.PanelHeight);
    }

    // L7
    [Fact]
    public void A_growing_window_gives_the_extra_space_to_the_main_content_area()
    {
        var layout = Layout(800, 500);

        layout.Resize(1600, 900);

        Assert.Equal(256, layout.SizeOf(LayoutPart.PrimarySideBar));
        Assert.Equal(200, layout.PanelHeight);
        Assert.Equal(1600 - 48 - 256, layout.MainContentWidth);
        Assert.Equal(700, layout.MainContentHeight);
    }

    // L7
    [Fact]
    public void Showing_a_side_bar_that_does_not_fit_shrinks_the_side_bars()
    {
        var layout = Layout(1024, 600);
        layout.Drag(LayoutPart.PrimarySideBar, 600);

        layout.SetVisible(LayoutPart.SecondarySideBar, true);

        Assert.Equal(128, layout.MainContentWidth, precision: 9);
        Assert.Equal(layout.Width, layout.Columns.Sum(c => c.Width), precision: 9);
    }

    // L9
    [Fact]
    public void A_maximized_panel_fills_the_middle_column_and_restores_to_its_height()
    {
        var layout = Layout();
        layout.Drag(LayoutPart.Panel, 250);

        layout.MaximizePanel();
        Assert.True(layout.IsPanelMaximized);
        Assert.Equal([new(RowKind.Panel, 700)], layout.Rows);

        layout.RestorePanel();
        Assert.Equal([new(RowKind.MainContent, 450), new(RowKind.Panel, 250)], layout.Rows);
    }

    // L9
    [Fact]
    public void Maximizing_shows_a_hidden_panel_and_dragging_its_splitter_restores_it()
    {
        var layout = Layout();
        layout.SetVisible(LayoutPart.Panel, false);

        layout.TogglePanelMaximized();
        Assert.True(layout.IsVisible(LayoutPart.Panel));
        Assert.True(layout.IsPanelMaximized);

        layout.Drag(LayoutPart.Panel, 300);
        Assert.False(layout.IsPanelMaximized);
        Assert.Equal(400, layout.MainContentHeight);
    }

    // L9
    [Fact]
    public void The_panel_can_sit_above_the_main_content_area()
    {
        var layout = Layout();

        layout.PanelPosition = PanelPosition.Above;

        Assert.Equal([RowKind.Panel, RowKind.MainContent], layout.Rows.Select(r => r.Kind));
    }

    [Fact]
    public void A_hidden_panel_leaves_the_middle_column_to_the_main_content_area()
    {
        var layout = Layout();

        layout.Toggle(LayoutPart.Panel);

        Assert.Equal([new(RowKind.MainContent, 700)], layout.Rows);
    }

    [Fact]
    public void Every_change_tells_the_views()
    {
        var layout = Layout();
        var changes = 0;
        layout.Changed += (_, _) => changes++;

        layout.Toggle(LayoutPart.Panel);
        layout.Drag(LayoutPart.PrimarySideBar, 300);
        layout.Resize(1100, 700);
        layout.PrimarySide = Side.Right;
        layout.PanelPosition = PanelPosition.Above;
        layout.ActivityBarWidth = 72;
        layout.MaximizePanel();

        Assert.Equal(7, changes);
    }

    [Fact]
    public void A_wider_activity_bar_takes_its_space_from_the_main_content_area()
    {
        var layout = Layout();

        layout.ActivityBarWidth = 144;

        Assert.Equal(1280 - 144 - 256, layout.MainContentWidth);
    }

    // L7
    [Fact]
    public void Shrinking_side_bars_keep_whole_pixels()
    {
        var layout = Layout();
        layout.SetVisible(LayoutPart.SecondarySideBar, true);
        layout.Drag(LayoutPart.PrimarySideBar, 333);

        layout.Resize(48 + 333 + 256 + 128 - 77, 700);

        Assert.Equal(128, layout.MainContentWidth);
        Assert.Equal(Math.Round(layout.SizeOf(LayoutPart.PrimarySideBar)), layout.SizeOf(LayoutPart.PrimarySideBar));
        Assert.Equal(Math.Round(layout.SizeOf(LayoutPart.SecondarySideBar)), layout.SizeOf(LayoutPart.SecondarySideBar));
    }
}

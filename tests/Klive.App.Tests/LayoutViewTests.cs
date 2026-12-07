using Avalonia;
using Avalonia.Controls;
using Avalonia.Headless;
using Avalonia.Headless.XUnit;
using Avalonia.Input;
using Avalonia.Threading;
using Klive.Layout;
using Klive.Layout.Views;
using Klive.Shell.Commands;
using Klive.Shell.Menus;
using Xunit;

namespace Klive.App.Tests;

/// <summary>The layout in the main window (UI shell plan, step 10): splitters, the View commands, resizing.</summary>
public class LayoutViewTests
{
    private static App App => (App)Application.Current!;

    private static MainWindow Open(MenuBarKind menuBar = MenuBarKind.MacOSNative)
    {
        App.MenuBar = menuBar;
        var window = App.CreateMainWindow();
        window.Show();
        window.UpdateLayout();
        return window;
    }

    /// <summary>Resizes a shown window: the headless platform applies the size from the dispatcher.</summary>
    private static void Resize(MainWindow window, double width, double height)
    {
        window.Width = width;
        window.Height = height;
        Dispatcher.UIThread.RunJobs();
        window.UpdateLayout();
    }

    private static LayoutHost Host(MainWindow window) => window.GetControl<LayoutHost>("Layout");

    private static Control Content(MainWindow window, LayoutPart part) => part switch
    {
        LayoutPart.PrimarySideBar => Host(window).PrimarySideBar!,
        LayoutPart.SecondarySideBar => Host(window).SecondarySideBar!,
        _ => Host(window).PanelContent!,
    };

    /// <summary>The middle of a splitter, in the window's coordinates.</summary>
    private static Point SplitterPoint(MainWindow window, LayoutPart part)
    {
        var splitter = Host(window).SplitterOf(part);
        return splitter.TranslatePoint(new Point(splitter.Bounds.Width / 2, splitter.Bounds.Height / 2), window)!.Value;
    }

    private static void Drag(MainWindow window, Point from, params Vector[] moves)
    {
        window.MouseDown(from, MouseButton.Left);
        foreach (var move in moves)
        {
            window.MouseMove(from + move);
            window.UpdateLayout();
        }

        window.MouseUp(from + moves[^1], MouseButton.Left);
        window.UpdateLayout();
    }

    [AvaloniaFact]
    public void The_parts_sit_where_the_model_says()
    {
        var window = Open();
        var host = Host(window);
        var layout = window.WindowLayout;

        Assert.Equal(host.Bounds.Size, new Size(layout.Width, layout.Height));
        Assert.Equal(new Rect(0, 0, 48, layout.Height), host.ActivityBar!.Bounds);
        Assert.Equal(new Rect(48, 0, layout.SizeOf(LayoutPart.PrimarySideBar), layout.Height), host.PrimarySideBar!.Bounds);
        Assert.False(host.SecondarySideBar!.IsVisible);
        var middleLeft = 48 + layout.SizeOf(LayoutPart.PrimarySideBar);
        Assert.Equal(new Rect(middleLeft, 0, layout.MainContentWidth, layout.MainContentHeight), host.MainContent!.Bounds);
        Assert.Equal(
            new Rect(middleLeft, layout.MainContentHeight, layout.MainContentWidth, layout.PanelHeight),
            host.PanelContent!.Bounds);
    }

    // L4, L6
    [AvaloniaFact]
    public void Dragging_the_side_bar_splitter_resizes_it_and_past_half_the_minimum_snaps_it_closed()
    {
        var window = Open();
        var layout = window.WindowLayout;
        var start = layout.SizeOf(LayoutPart.PrimarySideBar);

        Drag(window, SplitterPoint(window, LayoutPart.PrimarySideBar), new Vector(30, 0), new Vector(50, 0));
        Assert.Equal(start + 50, layout.SizeOf(LayoutPart.PrimarySideBar));
        Assert.Equal(start + 50, Content(window, LayoutPart.PrimarySideBar).Bounds.Width);

        // Down to 70 pixels it stops at the minimum; at 60 it snaps closed; back at 64 it opens at
        // the minimum, all in one drag.
        var size = layout.SizeOf(LayoutPart.PrimarySideBar);
        var point = SplitterPoint(window, LayoutPart.PrimarySideBar);
        window.MouseDown(point, MouseButton.Left);
        window.MouseMove(point - new Vector(size - 70, 0));
        window.UpdateLayout();
        Assert.Equal(128, Content(window, LayoutPart.PrimarySideBar).Bounds.Width);
        window.MouseMove(point - new Vector(size - 60, 0));
        window.UpdateLayout();
        Assert.False(Content(window, LayoutPart.PrimarySideBar).IsVisible);
        Assert.True(Host(window).SplitterOf(LayoutPart.PrimarySideBar).IsVisible);
        window.MouseMove(point - new Vector(size - 64, 0));
        window.UpdateLayout();
        Assert.True(Content(window, LayoutPart.PrimarySideBar).IsVisible);
        Assert.Equal(128, Content(window, LayoutPart.PrimarySideBar).Bounds.Width);
        window.MouseMove(point - new Vector(size - 10, 0));
        window.MouseUp(point - new Vector(size - 10, 0), MouseButton.Left);
        window.UpdateLayout();

        Assert.False(Content(window, LayoutPart.PrimarySideBar).IsVisible);
        Assert.False(Host(window).SplitterOf(LayoutPart.PrimarySideBar).IsVisible);
        Assert.False(App.Commands[CommandIds.TogglePrimarySideBar].IsChecked);
    }

    // L4, L6
    [AvaloniaFact]
    public void Dragging_the_panel_splitter_up_makes_the_panel_higher()
    {
        var window = Open();
        var layout = window.WindowLayout;
        var start = layout.PanelHeight;

        Drag(window, SplitterPoint(window, LayoutPart.Panel), new Vector(0, -40));

        Assert.Equal(start + 40, layout.PanelHeight);
        Assert.Equal(start + 40, Content(window, LayoutPart.Panel).Bounds.Height);
    }

    // L3: the secondary side bar on the left grows when its splitter goes right.
    [AvaloniaFact]
    public void A_splitter_drags_the_right_way_when_the_side_bars_swap_sides()
    {
        var window = Open();
        var layout = window.WindowLayout;
        layout.SetVisible(LayoutPart.SecondarySideBar, true);
        layout.PrimarySide = Side.Right;
        window.UpdateLayout();
        var primary = layout.SizeOf(LayoutPart.PrimarySideBar);
        var secondary = layout.SizeOf(LayoutPart.SecondarySideBar);

        Drag(window, SplitterPoint(window, LayoutPart.SecondarySideBar), new Vector(20, 0));
        Drag(window, SplitterPoint(window, LayoutPart.PrimarySideBar), new Vector(-30, 0));

        Assert.Equal(secondary + 20, layout.SizeOf(LayoutPart.SecondarySideBar));
        Assert.Equal(primary + 30, layout.SizeOf(LayoutPart.PrimarySideBar));
        Assert.Equal(0, Content(window, LayoutPart.SecondarySideBar).Bounds.X);
        Assert.Equal(window.Bounds.Width - 48, Host(window).ActivityBar!.Bounds.X);
    }

    // L8
    [AvaloniaTheory]
    [InlineData(CommandIds.TogglePrimarySideBar, LayoutPart.PrimarySideBar, true)]
    [InlineData(CommandIds.ToggleSecondarySideBar, LayoutPart.SecondarySideBar, false)]
    [InlineData(CommandIds.TogglePanel, LayoutPart.Panel, true)]
    public void The_View_commands_show_and_hide_each_part(string id, LayoutPart part, bool shownAtFirst)
    {
        var window = Open(MenuBarKind.InWindow);
        var item = MenuItem(window, App.Commands[id].Name);
        Assert.Equal(shownAtFirst, Content(window, part).IsVisible);
        Assert.Equal(shownAtFirst, item.IsChecked);

        App.Commands.Run(id);
        window.UpdateLayout();

        Assert.Equal(!shownAtFirst, Content(window, part).IsVisible);
        Assert.Equal(!shownAtFirst, item.IsChecked);
        Assert.Equal(window.WindowLayout.Width, Host(window).Bounds.Width);

        App.Commands.Run(id);
        Assert.Equal(shownAtFirst, Content(window, part).IsVisible);
    }

    // L8
    [AvaloniaFact]
    public void The_View_commands_show_and_hide_the_toolbar_and_the_status_bar()
    {
        var window = Open(MenuBarKind.InWindow);
        var height = Host(window).Bounds.Height;

        App.Commands.Run(CommandIds.ToggleToolbar);
        App.Commands.Run(CommandIds.ToggleStatusBar);
        window.UpdateLayout();

        Assert.False(window.GetControl<Border>("Toolbar").IsVisible);
        Assert.False(window.GetControl<Border>("StatusBar").IsVisible);
        Assert.False(MenuItem(window, "Toolbar").IsChecked);
        Assert.True(Host(window).Bounds.Height > height);
    }

    // L8: the shortcuts reach the commands.
    [AvaloniaFact]
    public void The_side_bar_and_panel_shortcuts_toggle_them()
    {
        var window = Open();
        var command = OperatingSystem.IsMacOS() ? RawInputModifiers.Meta : RawInputModifiers.Control;

        window.KeyPressQwerty(PhysicalKey.J, command);
        window.KeyPressQwerty(PhysicalKey.B, command | RawInputModifiers.Alt);

        Assert.False(window.WindowLayout.IsVisible(LayoutPart.Panel));
        Assert.True(window.WindowLayout.IsVisible(LayoutPart.SecondarySideBar));
    }

    // L9
    [AvaloniaFact]
    public void The_panel_maximizes_restores_and_moves_above_the_main_content_area()
    {
        var window = Open();
        var host = Host(window);
        var maximize = window.GetControl<Button>("PanelMaximizeButton");
        var position = window.GetControl<Button>("PanelPositionButton");
        Assert.Equal("Maximize Panel", ToolTip.GetTip(maximize));

        maximize.Command!.Execute(null);
        window.UpdateLayout();
        Assert.False(host.MainContent!.IsVisible);
        Assert.Equal(host.Bounds.Height, host.PanelContent!.Bounds.Height);
        Assert.Equal("Restore Panel", ToolTip.GetTip(maximize));

        maximize.Command.Execute(null);
        position.Command!.Execute(null);
        window.UpdateLayout();
        Assert.True(host.MainContent.IsVisible);
        Assert.Equal(0, host.PanelContent.Bounds.Y);
        Assert.Equal(host.PanelContent.Bounds.Bottom, host.MainContent.Bounds.Y);
        Assert.Equal("Move Panel Below", ToolTip.GetTip(position));
    }

    // L7
    [AvaloniaFact]
    public void A_shrinking_window_takes_space_from_the_main_content_area_first()
    {
        var window = Open();
        var layout = window.WindowLayout;
        layout.SetVisible(LayoutPart.SecondarySideBar, true);
        window.UpdateLayout();
        var primary = layout.SizeOf(LayoutPart.PrimarySideBar);
        var secondary = layout.SizeOf(LayoutPart.SecondarySideBar);
        var panel = layout.PanelHeight;

        Resize(window, 1100, 800);
        Assert.Equal(primary, layout.SizeOf(LayoutPart.PrimarySideBar));
        Assert.Equal(secondary, layout.SizeOf(LayoutPart.SecondarySideBar));
        Assert.Equal(1100 - 48 - primary - secondary, Host(window).MainContent!.Bounds.Width);

        // At 1024 the main content area is at its minimum and the side bars give up the rest.
        layout.Drag(LayoutPart.PrimarySideBar, 560);
        Resize(window, 1024, 800);
        Assert.Equal(128, Host(window).MainContent!.Bounds.Width, precision: 6);
        Assert.True(layout.SizeOf(LayoutPart.PrimarySideBar) < 560);
        Assert.Equal(panel, layout.PanelHeight);
    }

    // L7
    [AvaloniaFact]
    public void A_growing_window_gives_the_extra_space_to_the_main_content_area()
    {
        var window = Open();
        var layout = window.WindowLayout;
        var primary = layout.SizeOf(LayoutPart.PrimarySideBar);
        var panel = layout.PanelHeight;
        var main = Host(window).MainContent!.Bounds;

        Resize(window, 1480, 900);

        Assert.Equal(primary, layout.SizeOf(LayoutPart.PrimarySideBar));
        Assert.Equal(panel, layout.PanelHeight);
        Assert.Equal(main.Width + 200, Host(window).MainContent!.Bounds.Width);
        Assert.Equal(main.Height + 100, Host(window).MainContent!.Bounds.Height);
    }

    private static MenuItem MenuItem(MainWindow window, string header) =>
        window.MenuBar!.Items.OfType<MenuItem>()
            .SelectMany(m => m.Items.OfType<MenuItem>())
            .First(i => (string?)i.Header == header);
}

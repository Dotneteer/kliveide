using Avalonia;
using Avalonia.Controls;
using Avalonia.Headless.XUnit;
using Klive.Layout.Views;
using Klive.Theming;
using Xunit;

namespace Klive.App.Tests;

public class MainWindowTests
{
    [AvaloniaFact]
    public void The_main_window_opens_with_its_title()
    {
        var window = new MainWindow();
        window.Show();

        Assert.True(window.IsVisible);
        Assert.Equal("Klive IDE", window.Title);
    }

    [AvaloniaFact]
    public void The_main_window_cannot_be_smaller_than_1024_by_768()
    {
        var window = new MainWindow { Width = 800, Height = 600 };
        window.Show();

        Assert.Equal(1024, window.MinWidth);
        Assert.Equal(768, window.MinHeight);
        Assert.Equal(new Size(1024, 768), window.ClientSize);
    }

    [AvaloniaFact]
    public void The_toolbar_is_on_top_and_the_status_bar_at_the_bottom_with_their_token_heights()
    {
        var window = new MainWindow();
        window.Show();
        var toolbar = window.GetControl<Border>("Toolbar");
        var statusBar = window.GetControl<Border>("StatusBar");
        var middle = window.GetControl<Panel>("Middle");

        Assert.Equal(new Rect(0, 0, 1280, (double)Dimensions.All[TokenKeys.StripToolbar]), toolbar.Bounds);
        var statusHeight = (double)Dimensions.All[TokenKeys.StripStatusBar];
        Assert.Equal(new Rect(0, 800 - statusHeight, 1280, statusHeight), statusBar.Bounds);
        // The middle takes everything between them.
        Assert.Equal(toolbar.Bounds.Bottom, middle.Bounds.Top);
        Assert.Equal(statusBar.Bounds.Top, middle.Bounds.Bottom);
    }

    [AvaloniaFact]
    public void The_status_bar_has_a_left_and_a_right_side()
    {
        var window = new MainWindow();
        window.Show();
        var bar = window.GetControl<StatusBarView>("StatusBarView");
        var (left, right) = (bar.LeftSide, bar.RightSide);

        var leftEdge = left.TranslatePoint(default, window)!.Value.X;
        var rightEdge = right.TranslatePoint(new Point(right.Bounds.Width, 0), window)!.Value.X;
        var inset = ((Thickness)Dimensions.All[TokenKeys.InsetStrip]).Left;
        Assert.Equal(inset, leftEdge);
        Assert.Equal(1280 - inset, rightEdge);
    }
}

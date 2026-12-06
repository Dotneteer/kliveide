using Avalonia.Headless.XUnit;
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
        var window = new MainWindow();

        Assert.Equal(1024, window.MinWidth);
        Assert.Equal(768, window.MinHeight);
    }
}

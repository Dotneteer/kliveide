using Avalonia.Headless;
using Avalonia.Headless.XUnit;
using Avalonia.Threading;
using Xunit;

namespace Klive.App.Tests;

public class SmokeTestTests
{
    [Theory]
    [InlineData(new[] { "--smoke-test" }, true)]
    [InlineData(new[] { "file.kliveproj", "--smoke-test" }, true)]
    [InlineData(new string[0], false)]
    [InlineData(new[] { "--smoke" }, false)]
    [InlineData(new[] { "--SMOKE-TEST" }, false)]
    public void The_switch_is_recognized(string[] args, bool expected) =>
        Assert.Equal(expected, SmokeTest.IsRequested(args));

    [Fact]
    public void No_arguments_means_no_smoke_test() => Assert.False(SmokeTest.IsRequested(null));

    [AvaloniaFact]
    public void It_exits_with_0_after_the_window_drew_a_frame()
    {
        var window = new MainWindow();
        var exitCodes = new List<int>();
        SmokeTest.Watch(window, exitCodes.Add, TimeSpan.FromMinutes(1));

        window.Show();
        Assert.Empty(exitCodes);

        // Two frames: the first callback asks for the second, which proves the first was drawn.
        for (var i = 0; i < 3; i++)
        {
            AvaloniaHeadlessPlatform.ForceRenderTimerTick();
            Dispatcher.UIThread.RunJobs();
        }

        Assert.Equal([0], exitCodes);
    }

    [AvaloniaFact]
    public void It_exits_with_1_when_no_frame_is_drawn_in_time()
    {
        var window = new MainWindow();
        var exitCodes = new List<int>();
        SmokeTest.Watch(window, exitCodes.Add, TimeSpan.FromMilliseconds(1));

        // The window never opens, so no frame is drawn; the timer fires once the time is up.
        Thread.Sleep(50);
        Dispatcher.UIThread.RunJobs();

        Assert.Equal([1], exitCodes);
    }
}

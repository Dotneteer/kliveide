using Avalonia.Headless;
using Avalonia.Headless.XUnit;
using Avalonia.Threading;
using Klive.Layout;
using Klive.Shell.Fakes;
using Klive.Shell.Machines;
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

    // Step 28
    [AvaloniaFact]
    public void The_tour_shows_every_fake_document_and_pane_one_a_frame_and_then_exits_with_0()
    {
        var window = new MainWindow();
        var done = new List<string>();
        var steps = window.TourSteps().Select(s => (s.Name, (Action)(() => { s.Show(); done.Add(s.Name); }))).ToList();
        var exitCodes = new List<int>();
        SmokeTest.Watch(window, exitCodes.Add, TimeSpan.FromMinutes(1), steps);
        window.Show();

        for (var i = 0; i < (4 * steps.Count) + 10 && exitCodes.Count == 0; i++)
        {
            AvaloniaHeadlessPlatform.ForceRenderTimerTick();
            Dispatcher.UIThread.RunJobs();
        }

        Assert.Equal(string.Join(",", steps.Select(s => s.Name)), string.Join(",", done));
        Assert.Equal([0], exitCodes);
        var open = window.Documents.Regions.SelectMany(r => r.Documents).Select(d => d.Name).ToList();
        Assert.Equal(["Emulator", "Welcome", "Memory", "Disassembly", .. FakeDocuments.Files], open);
        Assert.Equal(window.Activities.Activities.Select(a => a.Name), steps.Select(s => s.Name).Intersect(window.Activities.Activities.Select(a => a.Name)));
        Assert.All(window.Arrangement.All, pane => Assert.True(pane.IsExpanded || window.Panel.Tabs.Any(t => t.Panes.Contains(pane)), pane.Name));
        Assert.Contains("Secondary Side Bar", steps.Select(s => s.Name));
        Assert.Equal(MachineModels.SpP3Models[^1], MachineModels.ModelOf(window.Machine.Machine));
        Assert.Equal(window.Panel.Tabs.Select(t => t.Name), steps.TakeLast(window.Panel.Tabs.Count).Select(s => s.Name));
        Assert.True(window.WindowLayout.IsVisible(LayoutPart.SecondarySideBar));
        Assert.True(window.WindowLayout.IsVisible(LayoutPart.Panel));
    }

    // Step 28
    [AvaloniaFact]
    public void A_tour_step_that_throws_exits_with_1()
    {
        var window = new MainWindow();
        var exitCodes = new List<int>();
        SmokeTest.Watch(window, exitCodes.Add, TimeSpan.FromMinutes(1), [("Broken", () => throw new InvalidOperationException("broken"))]);
        window.Show();

        for (var i = 0; i < 6 && exitCodes.Count == 0; i++)
        {
            AvaloniaHeadlessPlatform.ForceRenderTimerTick();
            Dispatcher.UIThread.RunJobs();
        }

        Assert.Equal([1], exitCodes);
    }
}

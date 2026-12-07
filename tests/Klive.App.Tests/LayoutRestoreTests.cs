using Avalonia;
using Avalonia.Headless.XUnit;
using Avalonia.Threading;
using Klive.Layout;
using Klive.Shell.Menus;
using Klive.Shell.Settings;
using Xunit;

namespace Klive.App.Tests;

/// <summary>Saving the layout when the IDE closes and restoring it when it starts (UI shell plan, step 26: S1, S2).</summary>
public sealed class LayoutRestoreTests : IDisposable
{
    private readonly DirectoryInfo _folder = Directory.CreateTempSubdirectory("klive-layout-");

    private static App App => (App)Application.Current!;

    private string FilePath => Path.Combine(_folder.FullName, SettingsStore.FileName);

    public void Dispose() => _folder.Delete(recursive: true);

    private static void Isolated(Action test)
    {
        var settings = App.Settings;
        var store = App.Store;
        try
        {
            test();
        }
        finally
        {
            App.Store = store;
            App.Apply(settings);
        }
    }

    // A start of the IDE: the settings read from the file, and the main window made from them.
    private MainWindow Start()
    {
        App.Store = new SettingsStore(FilePath);
        App.Apply(App.Store.Load().Settings);
        App.MenuBar = MenuBarKind.MacOSNative;
        var window = App.CreateMainWindow();
        window.Show();
        Settle(window);
        return window;
    }

    private static void Settle(MainWindow window)
    {
        for (var i = 0; i < 2; i++)
        {
            Dispatcher.UIThread.RunJobs();
            window.UpdateLayout();
        }
    }

    private static List<PopOutWindow> PopOutsOf(MainWindow window) =>
        [.. App.PopOutWindows.Where(w => w.Windows == window.DocumentWindows)];

    private static string Regions(DocumentArea area) => string.Join(" | ", area.Regions.Select(r =>
        $"{r.Weight}:{string.Join(",", r.Documents.Select(d => $"{d.Id}{(d.IsTemporary ? "~" : "")}{(d == r.Active ? "*" : "")}"))}{(r == area.ActiveRegion ? " active" : "")}"));

    // S1, S2
    [AvaloniaFact]
    public void A_complex_layout_comes_back_after_a_restart() => Isolated(() =>
    {
        var window = Start();
        var fakes = window.FakeDocuments;
        var memory = fakes.OpenMemory();
        fakes.OpenFile("main.kz80.asm", temporary: true);
        var disassembly = fakes.OpenDisassembly();
        window.Documents.Split(memory, SplitSide.Right);
        window.DocumentWindows.PopOut(disassembly);
        window.DocumentWindows.Activate(window.Documents);
        window.DocumentWindows.PopOut(window.Emulator.Document);
        window.WindowLayout.SetVisible(LayoutPart.Panel, false);
        window.WindowLayout.SetVisible(LayoutPart.SecondarySideBar, true);
        window.WindowLayout.PanelPosition = PanelPosition.Above;
        var hidden = window.Arrangement.All[1];
        window.Arrangement.Hide(hidden);
        var popOutPlace = new PixelPoint(220, 160);
        PopOutsOf(window).Single().Position = popOutPlace;
        Settle(window);
        var regions = Regions(window.Documents);
        var panes = window.Arrangement.Save();

        // Closing the main window saves the layout, the pop-out windows' too.
        window.Close();
        var saved = new SettingsStore(FilePath).Load().Settings;
        Assert.NotNull(saved.Layout);
        Assert.NotNull(saved.Documents?.EmulatorWindow);
        Assert.Equal(popOutPlace.X, Assert.Single(saved.Documents!.PopOuts).Window!.X);

        var restarted = Start();
        Assert.Equal(regions, Regions(restarted.Documents));
        var popOut = Assert.Single(PopOutsOf(restarted));
        Assert.True(popOut.IsVisible);
        Assert.Equal(popOutPlace, popOut.Position);
        Assert.Equal(["disassembly"], popOut.Area.ActiveRegion.Documents.Select(d => d.Id));
        Assert.Same(restarted.Emulator.Document, restarted.DocumentWindows.Alone);
        Assert.True(App.EmulatorWindow!.IsVisible);
        Assert.False(restarted.WindowLayout.IsVisible(LayoutPart.Panel));
        Assert.True(restarted.WindowLayout.IsVisible(LayoutPart.SecondarySideBar));
        Assert.Equal(PanelPosition.Above, restarted.WindowLayout.PanelPosition);
        Assert.True(restarted.Arrangement.IsHidden(restarted.Arrangement.All[1]));
        Assert.Equal(
            System.Text.Json.JsonSerializer.Serialize(panes.Activities.Select(a => a.Id)),
            System.Text.Json.JsonSerializer.Serialize(restarted.Arrangement.Save().Activities.Select(a => a.Id)));

        // Closing it again saves the same layout.
        restarted.Close();
        Assert.Equal(saved, new SettingsStore(FilePath).Load().Settings);
        App.EmulatorWindow?.Close();
    });

    // S1
    [AvaloniaTheory]
    [InlineData("""{ "version": 0, "parts": { "panel": { "size": 100, "isVisible": false } } }""")]
    [InlineData("""{ "version": 1, "parts": 12 }""")]
    public void A_file_from_an_older_layout_version_or_a_broken_one_starts_with_the_default_layout(string part) => Isolated(() =>
    {
        File.WriteAllText(FilePath, $$"""{ "theme": "dark", "layout": {{part}}, "documents": {{part}} }""");

        var window = Start();

        Assert.True(window.WindowLayout.IsVisible(LayoutPart.Panel));
        Assert.Equal(["emulator", "welcome"], window.Documents.ActiveRegion.Documents.Select(d => d.Id));
        Assert.Empty(PopOutsOf(window));
        window.Close();
    });
}

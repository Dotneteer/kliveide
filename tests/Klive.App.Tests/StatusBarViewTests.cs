using Avalonia;
using Avalonia.Controls;
using Avalonia.Headless;
using Avalonia.Headless.XUnit;
using Avalonia.Threading;
using Avalonia.VisualTree;
using Klive.Layout;
using Klive.Layout.Views;
using Klive.Shell.Documents;
using Klive.Shell.Menus;
using Klive.Shell.Settings;
using Xunit;

namespace Klive.App.Tests;

/// <summary>The status bar (UI shell plan, step 19).</summary>
public sealed class StatusBarViewTests : IDisposable
{
    private readonly DirectoryInfo _folder = Directory.CreateTempSubdirectory("klive-status-");

    private const string MachineType = "ZX Spectrum 48K (3.500 MHz)";

    private static App App => (App)Application.Current!;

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

    private static MainWindow Open()
    {
        App.MenuBar = MenuBarKind.MacOSNative;
        var window = App.CreateMainWindow();
        window.Show();
        window.UpdateLayout();
        return window;
    }

    private static StatusBarView Bar(MainWindow window) => window.GetControl<StatusBarView>("StatusBarView");

    private static string[] Texts(StackPanel side) => [.. side.GetVisualDescendants().OfType<TextBlock>().Select(t => t.Text ?? "")];

    // B2
    [AvaloniaFact]
    public async Task The_right_side_follows_the_active_document()
    {
        var window = Open();
        var bar = Bar(window);
        Assert.Equal(["00.000 / 00.000", "0"], Texts(bar.LeftSide));
        Assert.Equal([MachineType], Texts(bar.RightSide));

        var path = Path.Combine(_folder.FullName, "main.kz80.asm");
        await File.WriteAllTextAsync(path, "ld a,1\nret\n");
        var file = await window.CodeFiles.OpenAsync(path);
        window.UpdateLayout();
        Assert.Equal(["Ln 1, Col 1", MachineType], Texts(bar.RightSide));

        // The caret moves: the item follows.
        var editor = (FakeCodeEditor)file.Content!;
        editor.TextBox.Focus();
        editor.TextBox.CaretIndex = "ld a,1\nre".Length;
        Assert.Equal(["Ln 2, Col 3", MachineType], Texts(bar.RightSide));
        window.KeyTextInput("x");
        Dispatcher.UIThread.RunJobs();
        Assert.Equal(["Ln 2, Col 4", MachineType], Texts(bar.RightSide));

        // Another document: none of its own. Back to the file: its line and column again.
        var welcome = window.FakeDocuments.OpenWelcome();
        Assert.Equal([MachineType], Texts(bar.RightSide));
        window.Documents.ActiveRegion.Select(file);
        Assert.Equal(["Ln 2, Col 4", MachineType], Texts(bar.RightSide));

        // A second view in another region has its own caret, and so its own item.
        var second = window.Documents.Split(file, SplitSide.Right)!.Active!;
        window.UpdateLayout();
        Assert.NotSame(file, second);
        Assert.Equal(["Ln 1, Col 1", MachineType], Texts(bar.RightSide));
        window.Documents.Activate(window.Documents.RegionOf(file)!);
        Assert.Equal(["Ln 2, Col 4", MachineType], Texts(bar.RightSide));
        Assert.Contains(welcome, window.Documents.Regions[0].Documents);
    }

    [Theory]
    [InlineData("", 0, 1, 1)]
    [InlineData("abc", 3, 1, 4)]
    [InlineData("ab\ncd", 3, 2, 1)]
    [InlineData("ab\r\ncd\n", 6, 2, 3)]
    [InlineData("ab\ncd\n", 6, 3, 1)]
    [InlineData("ab", 9, 1, 3)]
    public void Line_and_column_count_from_one(string text, int caret, int line, int column) =>
        Assert.Equal((line, column), FakeCodeEditor.LineAndColumn(text, caret));

    // B2
    [AvaloniaFact]
    public void The_context_menu_hides_and_shows_items_and_hidden_items_stay_hidden_after_a_restart() => Isolated(() =>
    {
        var file = Path.Combine(_folder.FullName, SettingsStore.FileName);
        App.Store = new SettingsStore(file);
        App.Apply(App.Settings with { HiddenStatusBarItems = [] });
        var window = Open();
        var bar = Bar(window);

        var items = bar.MenuItems().OfType<MenuItem>().ToList();
        Assert.Equal(["Frame Time (Last / Average, ms)", "Frame Count", "Machine Type"], items.Select(i => i.Header));
        Assert.All(items, i => Assert.True(i.IsChecked));

        items[0].Command!.Execute(null);
        Assert.Equal(["0"], Texts(bar.LeftSide));
        Assert.False(bar.MenuItems().OfType<MenuItem>().First().IsChecked);
        Assert.Equal([window.Emulator.FrameTimeItem.Id], new SettingsStore(file).Load().Settings.HiddenStatusBarItems);
        window.Close();

        // A restart: the settings are read again and the main window made anew.
        App.Apply(new SettingsStore(file).Load().Settings);
        var restarted = Open();
        var restartedBar = Bar(restarted);
        Assert.Equal(["0"], Texts(restartedBar.LeftSide));

        restartedBar.MenuItems().OfType<MenuItem>().First().Command!.Execute(null);
        Assert.Equal(["00.000 / 00.000", "0"], Texts(restartedBar.LeftSide));
        Assert.Empty(new SettingsStore(file).Load().Settings.HiddenStatusBarItems);
    });

    // B2
    [AvaloniaFact]
    public async Task A_document_item_hidden_from_the_menu_stays_hidden_for_other_views() => await IsolatedAsync(async () =>
    {
        App.Store = null;
        App.Apply(App.Settings with { HiddenStatusBarItems = [] });
        var window = Open();
        var bar = Bar(window);
        var path = Path.Combine(_folder.FullName, "screen.kz80.asm");
        await File.WriteAllTextAsync(path, "nop\n");
        await window.CodeFiles.OpenAsync(path);

        var items = bar.MenuItems();
        Assert.IsType<Separator>(items[2]);
        ((MenuItem)items[3]).Command!.Execute(null);
        Assert.Equal([MachineType], Texts(bar.RightSide));
        Assert.Equal([FakeCodeEditor.PositionItemId], App.Settings.HiddenStatusBarItems);

        var other = Path.Combine(_folder.FullName, "build.ksx");
        await File.WriteAllTextAsync(other, "");
        await window.CodeFiles.OpenAsync(other);
        Assert.Equal([MachineType], Texts(bar.RightSide));
        Assert.Equal("Line and Column", ((MenuItem)bar.MenuItems()[3]).Header);
    });

    private static async Task IsolatedAsync(Func<Task> test)
    {
        var settings = App.Settings;
        var store = App.Store;
        try
        {
            await test();
        }
        finally
        {
            App.Store = store;
            App.Apply(settings);
        }
    }
}

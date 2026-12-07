using Avalonia;
using Avalonia.Controls;
using Avalonia.Headless.XUnit;
using Avalonia.Interactivity;
using Avalonia.Threading;
using Klive.Layout;
using Klive.Layout.Views;
using Klive.Shell.Commands;
using Klive.Shell.Menus;
using Xunit;

namespace Klive.App.Tests;

/// <summary>Pop-out windows (UI shell plan, step 23): W1-W4, B4 and C8's Pop Out.</summary>
public class PopOutTests
{
    private static App App => (App)Application.Current!;

    private static MainWindow Open()
    {
        App.MenuBar = MenuBarKind.MacOSNative;
        var window = App.CreateMainWindow();
        window.Show();
        Settle();
        return window;
    }

    private static void Settle()
    {
        for (var i = 0; i < 2; i++)
        {
            Dispatcher.UIThread.RunJobs();
        }
    }

    // The pop-out windows of this main window: the app keeps those of earlier tests' windows too.
    private static List<PopOutWindow> PopOutsOf(MainWindow window) =>
        [.. App.PopOutWindows.Where(w => w.Windows == window.DocumentWindows)];

    private static MenuItem TabItem(DocumentArea area, Document document, string header) =>
        RegionView.TabMenuItems(area, document).OfType<MenuItem>().Single(i => (string?)i.Header == header);

    private static void Choose(MenuItem item)
    {
        Assert.True(item.IsEnabled);
        item.RaiseEvent(new RoutedEventArgs(MenuItem.ClickEvent));
        Settle();
    }

    // W1, W3, B4
    [AvaloniaFact]
    public void Pop_Out_opens_a_window_with_the_document_and_Move_to_Main_Window_brings_it_back()
    {
        var window = Open();
        var memory = window.FakeDocuments.OpenMemory();
        Settle();

        Choose(TabItem(window.Documents, memory, "Pop Out"));
        var popOut = Assert.Single(PopOutsOf(window));
        Assert.True(popOut.IsVisible);
        Assert.Equal("Memory", popOut.Title);
        Assert.DoesNotContain(memory, window.Documents.ActiveRegion.Documents);
        popOut.UpdateLayout();
        var view = popOut.DocumentAreaView.ViewOf(popOut.Area.ActiveRegion);
        Assert.NotNull(view.TabOf(memory));
        Assert.Same(memory.Content, view.Body.Content);
        // B4: no menu, but the menu's shortcuts.
        Assert.Equal(window.KeyBindings.Count, popOut.KeyBindings.Count);
        Assert.NotEmpty(popOut.KeyBindings);

        // Its tab's menu offers Move to Main Window; the window closes as its last document leaves.
        Choose(TabItem(popOut.Area, memory, "Move to Main Window"));
        Assert.Empty(PopOutsOf(window));
        Assert.False(popOut.IsVisible);
        Assert.Contains(memory, window.Documents.ActiveRegion.Documents);
        Assert.Same(memory, window.Documents.ActiveDocument);
        window.UpdateLayout();
        Assert.Same(memory.Content, window.DocumentAreaView.ViewOf(window.Documents.ActiveRegion).Body.Content);
    }

    // W2
    [AvaloniaFact]
    public void Pop_Out_is_disabled_while_sixteen_pop_out_windows_are_open()
    {
        var window = Open();
        for (var i = 0; i < DocumentWindows.MaximumPopOuts; i++)
        {
            var document = window.Documents.Open(new Document($"extra{i}", $"Extra {i}", "·"));
            Choose(TabItem(window.Documents, document, "Pop Out"));
        }

        Assert.Equal(DocumentWindows.MaximumPopOuts, PopOutsOf(window).Count);
        var memory = window.FakeDocuments.OpenMemory();
        Assert.False(TabItem(window.Documents, memory, "Pop Out").IsEnabled);

        // Closing one makes room again: closing a window closes its documents (W3).
        var first = PopOutsOf(window)[0];
        first.Close();
        Settle();
        Assert.False(first.IsVisible);
        Assert.Equal(DocumentWindows.MaximumPopOuts - 1, PopOutsOf(window).Count);
        Assert.True(TabItem(window.Documents, memory, "Pop Out").IsEnabled);

        foreach (var popOut in PopOutsOf(window))
        {
            popOut.Close();
        }

        Settle();
        Assert.Empty(PopOutsOf(window));
    }

    // W4, C6
    [AvaloniaFact]
    public void The_active_pop_out_window_goes_full_screen_and_its_documents_take_the_commands()
    {
        var window = Open();
        var memory = window.FakeDocuments.OpenMemory();
        Choose(TabItem(window.Documents, memory, "Pop Out"));
        var popOut = Assert.Single(PopOutsOf(window));
        Assert.Same(popOut, App.ActiveWindow);
        Assert.Same(memory, window.DocumentWindows.ActiveDocument);

        App.Commands[CommandIds.ToggleFullScreen].Run();
        Assert.Equal(WindowState.FullScreen, popOut.WindowState);
        Assert.NotEqual(WindowState.FullScreen, window.WindowState);
        App.Commands[CommandIds.ToggleFullScreen].Run();
        Assert.NotEqual(WindowState.FullScreen, popOut.WindowState);

        // The main window active again: it is the one the commands act on.
        window.DocumentWindows.Activate(window.Documents);
        Assert.Same(window, App.ActiveWindow);
        popOut.Close();
        Settle();
    }
}

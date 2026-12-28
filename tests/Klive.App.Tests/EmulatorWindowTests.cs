using Avalonia;
using Avalonia.Controls;
using Avalonia.Headless;
using Avalonia.Headless.XUnit;
using Avalonia.Input;
using Avalonia.Interactivity;
using Avalonia.Threading;
using Avalonia.VisualTree;
using Klive.Layout;
using Klive.Layout.Views;
using Klive.Shell.Commands;
using Klive.Shell.Menus;
using Xunit;

namespace Klive.App.Tests;

/// <summary>The emulator's own window (UI shell plan, step 25): EM2, EM3, EM5-EM8.</summary>
public class EmulatorWindowTests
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

    // Pops the emulator out from its tab's menu.
    private static EmulatorWindow PopOut(MainWindow window)
    {
        var emulator = window.Emulator.Document;
        var item = RegionView.TabMenuItems(window.Documents, emulator).OfType<MenuItem>().Single(i => (string?)i.Header == "Pop Out");
        Assert.True(item.IsEnabled);
        item.RaiseEvent(new RoutedEventArgs(MenuItem.ClickEvent));
        Settle();
        var popOut = App.EmulatorWindow;
        Assert.NotNull(popOut);
        Assert.Same(window.Emulator, popOut.Emulator);
        popOut.UpdateLayout();
        return popOut;
    }

    // EM2, EM3, EM5, EM6, EM8
    [AvaloniaFact]
    public void The_emulator_pops_out_alone_with_its_toolbar_takes_the_focus_and_goes_back_to_its_place_when_closed()
    {
        var window = Open();
        var emulator = window.Emulator.Document;
        var region = window.Documents.ActiveRegion;
        var place = region.Documents.ToList().IndexOf(emulator);
        var popOut = PopOut(window);

        // EM3: only the emulator; EM5: the machine's controls; EM8: the focus.
        Assert.True(popOut.IsVisible);
        Assert.Same(window.Emulator, popOut.Stage.Content);
        Assert.DoesNotContain(emulator, window.Documents.AllRegions.SelectMany(r => r.Documents));
        Assert.Equal(
            window.MachineControls.Children.OfType<Button>().Select(b => b.Command),
            popOut.MachineControls.Children.OfType<Button>().Select(b => b.Command));
        Assert.True(window.Emulator.IsKeyboardFocusWithin);
        Assert.Same(popOut, App.ActiveWindow);
        popOut.KeyPressQwerty(PhysicalKey.Q, RawInputModifiers.None);
        Assert.Equal(Key.Q, window.Emulator.LastKey);

        // EM6: never smaller than 720 × 480.
        Assert.Equal(720, popOut.MinWidth);
        Assert.Equal(480, popOut.MinHeight);
        popOut.Width = 400;
        popOut.Height = 300;
        Settle();
        popOut.UpdateLayout();
        Assert.True(popOut.Bounds.Width >= 720 && popOut.Bounds.Height >= 480, $"{popOut.Bounds.Size}");

        // EM9: asked to the front, its window comes, and no tab opens.
        window.FocusEmulator();
        Settle();
        Assert.Same(popOut, App.ActiveWindow);
        Assert.DoesNotContain(emulator, window.Documents.AllRegions.SelectMany(r => r.Documents));

        // EM2: closing the window puts the emulator back at its place.
        popOut.Close();
        Settle();
        Assert.False(popOut.IsVisible);
        Assert.Null(App.EmulatorWindow);
        Assert.Equal(place, region.Documents.ToList().IndexOf(emulator));
        Assert.Same(emulator, window.Documents.ActiveDocument);
        window.UpdateLayout();
        Assert.Same(window.Emulator, window.DocumentAreaView.ViewOf(region).Body.Content);
    }

    // EM11, B2
    [AvaloniaFact]
    public void Only_the_popped_out_emulator_has_a_status_bar_with_the_main_windows_machine_information()
    {
        static string[] Texts(Panel side) =>
            [.. side.GetVisualDescendants().OfType<TextBlock>().Select(t => t.Text ?? "")];

        var hidden = App.Settings.HiddenStatusBarItems;
        var window = Open();
        var emulator = window.Emulator;
        Assert.False(emulator.StatusInformation.IsVisible);

        var popOut = PopOut(window);
        Assert.True(emulator.StatusInformation.IsVisible);
        var own = Assert.IsType<StatusBarView>(emulator.StatusInformation.Child);
        var main = window.StatusBarView;
        Assert.Equal(["00.000 / 00.000", "0"], Texts(main.LeftSide));
        Assert.Equal(["ZX Spectrum 48K (3.500 MHz)"], Texts(main.RightSide));
        Assert.Equal(Texts(main.LeftSide), Texts(own.LeftSide));
        Assert.Equal(Texts(main.RightSide), Texts(own.RightSide));
        // The machine's type is at the right end of the window.
        var right = own.RightSide.TranslatePoint(new Point(own.RightSide.Bounds.Width, 0), popOut)!.Value.X;
        Assert.InRange(right, popOut.ClientSize.Width - 20, popOut.ClientSize.Width);

        // An item hidden in one window is hidden in both, whichever window hides it.
        ((MenuItem)own.MenuItems()[1]).Command!.Execute(null);
        Assert.Equal(["00.000 / 00.000"], Texts(main.LeftSide));
        Assert.Equal(["00.000 / 00.000"], Texts(own.LeftSide));
        Assert.Equal([emulator.FrameCountItem.Id], App.Settings.HiddenStatusBarItems);
        ((MenuItem)main.MenuItems()[1]).Command!.Execute(null);
        Assert.Equal(["00.000 / 00.000", "0"], Texts(own.LeftSide));
        Assert.Equal(hidden, App.Settings.HiddenStatusBarItems);

        popOut.Close();
        Settle();
        Assert.False(emulator.StatusInformation.IsVisible);
    }

    // EM2, C7
    [AvaloniaFact]
    public void The_emulator_goes_back_into_the_active_region_when_the_region_it_came_from_is_gone()
    {
        var window = Open();
        var emulator = window.Emulator.Document;
        var welcome = window.Documents.ActiveRegion.Documents.Single(d => d != emulator);
        window.Documents.Split(welcome, SplitSide.Right);
        Assert.Equal(2, window.Documents.Regions.Count);
        var right = window.Documents.ActiveRegion;

        var popOut = PopOut(window);
        Assert.Equal([right], window.Documents.Regions);

        popOut.Close();
        Settle();
        Assert.Equal([welcome, emulator], right.Documents);
        Assert.Same(emulator, window.Documents.ActiveDocument);
    }

    // EM7
    [AvaloniaFact]
    public void In_full_screen_only_the_picture_shows_the_toolbar_slides_in_at_the_top_edge_and_Esc_leaves()
    {
        var window = Open();
        var popOut = PopOut(window);
        var emulator = window.Emulator;
        Assert.True(emulator.Keyboard.IsVisible);
        Assert.True(emulator.StatusInformation.IsVisible);

        App.Commands[CommandIds.ToggleFullScreen].Run();
        Settle();
        popOut.UpdateLayout();
        Assert.Equal(WindowState.FullScreen, popOut.WindowState);
        Assert.NotEqual(WindowState.FullScreen, window.WindowState);
        Assert.True(emulator.PictureOnly);
        Assert.False(emulator.Keyboard.IsVisible);
        Assert.False(emulator.StatusInformation.IsVisible);
        Assert.False(popOut.IsToolbarShown);
        Assert.Equal(0, Grid.GetRow(popOut.Stage));

        popOut.MouseMove(new Point(popOut.Bounds.Width / 2, 0));
        Assert.True(popOut.IsToolbarShown);
        popOut.MouseMove(new Point(popOut.Bounds.Width / 2, popOut.Bounds.Height / 2));
        Assert.False(popOut.IsToolbarShown);

        popOut.KeyPressQwerty(PhysicalKey.Escape, RawInputModifiers.None);
        Settle();
        Assert.NotEqual(WindowState.FullScreen, popOut.WindowState);
        Assert.False(emulator.PictureOnly);
        Assert.True(emulator.Keyboard.IsVisible);
        Assert.True(popOut.IsToolbarShown);
        popOut.Close();
        Settle();
    }
}

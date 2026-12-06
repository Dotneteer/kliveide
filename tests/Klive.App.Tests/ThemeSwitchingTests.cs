using Avalonia;
using Avalonia.Controls;
using Avalonia.Headless.XUnit;
using Avalonia.Media;
using Avalonia.Styling;
using Klive.Shell.Commands;
using Klive.Shell.Menus;
using Klive.Shell.Settings;
using Klive.Theming;
using Xunit;

namespace Klive.App.Tests;

public class ThemeSwitchingTests
{
    private static App App => (App)Application.Current!;

    /// <summary>Runs <paramref name="test"/> and puts the app's settings and store back afterwards.</summary>
    private static void Isolated(Action test)
    {
        var settings = App.Settings;
        var store = App.Store;
        var menuBar = App.MenuBar;
        try
        {
            test();
        }
        finally
        {
            App.Store = store;
            App.MenuBar = menuBar;
            App.Apply(settings);
        }
    }

    private static Color BrushColor(IBrush? brush) => Assert.IsAssignableFrom<ISolidColorBrush>(brush).Color;

    [AvaloniaFact]
    public void Switching_the_theme_changes_the_brushes_at_once_and_renames_the_command() => Isolated(() =>
    {
        App.MenuBar = MenuBarKind.InWindow;
        var window = App.CreateMainWindow();
        window.Show();
        var command = App.Commands[CommandIds.ToggleTheme];
        var view = window.MenuBar!.Items.OfType<MenuItem>().Single(i => (string?)i.Header == "View");
        view.Open();
        var item = view.Items.OfType<MenuItem>().Single(i => i.Command == command);
        Assert.Equal("Switch to Light Theme", command.Name);
        Assert.Equal("Switch to Light Theme", item.Header);

        command.Run();

        Assert.Equal(ThemeVariant.Light, App.RequestedThemeVariant);
        Assert.Equal(Theme.Light, App.Settings.Theme);
        Assert.Equal(Palette.Neutral.Chrome.Light, BrushColor(window.GetControl<Border>("Toolbar").Background));
        Assert.Equal("Switch to Dark Theme", item.Header);

        command.Run();

        Assert.Equal(ThemeVariant.Dark, App.RequestedThemeVariant);
        Assert.Equal(Palette.Neutral.Chrome.Dark, BrushColor(window.GetControl<Border>("Toolbar").Background));
        Assert.Equal("Switch to Light Theme", item.Header);
    });

    [AvaloniaFact]
    public void Switching_the_accent_swaps_its_dictionary_and_an_accent_brush_follows() => Isolated(() =>
    {
        var swatch = new Border();
        swatch[!Border.BackgroundProperty] = swatch.GetResourceObservable(TokenKeys.AccentSolid).ToBinding();
        var window = new Window { Content = swatch };
        window.Show();
        Assert.Equal(Palette.AccentOf(AccentId.SinclairBlue).Solid.Dark, BrushColor(swatch.Background));

        App.ChangeSettings(App.Settings with { Accent = AccentId.SpectrumMagenta });

        Assert.Equal(AccentId.SpectrumMagenta, KliveTheme.CurrentAccent(App.Resources));
        Assert.Equal(Palette.AccentOf(AccentId.SpectrumMagenta).Solid.Dark, BrushColor(swatch.Background));
        Assert.True(App.TryGetResource("SystemAccentColor", ThemeVariant.Dark, out var fluent));
        Assert.Equal(Palette.AccentOf(AccentId.SpectrumMagenta).Solid.Dark, fluent);
    });

    [AvaloniaFact]
    public void A_switch_is_saved() => Isolated(() =>
    {
        var folder = Directory.CreateTempSubdirectory("klive-theme-");
        try
        {
            var file = Path.Combine(folder.FullName, SettingsStore.FileName);
            App.Store = new SettingsStore(file);

            App.ToggleTheme();
            App.ChangeSettings(App.Settings with { Accent = AccentId.Ultraviolet });

            Assert.Equal(
                new UserSettings { Theme = Theme.Light, Accent = AccentId.Ultraviolet },
                new SettingsStore(file).Load().Settings);
        }
        finally
        {
            folder.Delete(recursive: true);
        }
    });
}

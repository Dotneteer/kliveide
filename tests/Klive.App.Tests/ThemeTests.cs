using Avalonia;
using Avalonia.Headless.XUnit;
using Avalonia.Media;
using Avalonia.Styling;
using Klive.Shell.Settings;
using Klive.Theming;
using Xunit;

namespace Klive.App.Tests;

public class ThemeTests
{
    [AvaloniaFact]
    public void The_app_starts_dark_with_Sinclair_Blue()
    {
        var app = Application.Current!;

        Assert.Equal(ThemeVariant.Dark, app.RequestedThemeVariant);
        Assert.Equal(AccentId.SinclairBlue, KliveTheme.CurrentAccent(app.Resources));
    }

    [AvaloniaFact]
    public void The_main_window_draws_with_the_tokens_and_follows_the_theme()
    {
        var window = new MainWindow();
        window.Show();
        Assert.Equal(Color.Parse("#141517"), Assert.IsAssignableFrom<ISolidColorBrush>(window.Background).Color);

        window.RequestedThemeVariant = ThemeVariant.Light;

        Assert.Equal(Colors.White, Assert.IsAssignableFrom<ISolidColorBrush>(window.Background).Color);
        Assert.Equal(Color.Parse("#1b1d21"), Assert.IsAssignableFrom<ISolidColorBrush>(window.Foreground).Color);
    }

    [AvaloniaFact]
    public void The_settings_choose_the_theme_and_the_accent()
    {
        var app = (App)Application.Current!;
        try
        {
            app.Apply(new UserSettings { Theme = Theme.Light, Accent = AccentId.Ember });

            Assert.Equal(ThemeVariant.Light, app.RequestedThemeVariant);
            Assert.Equal(AccentId.Ember, KliveTheme.CurrentAccent(app.Resources));
        }
        finally
        {
            app.Apply(new UserSettings());
        }
    }
}

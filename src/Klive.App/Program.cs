using Avalonia;
using Klive.Shell.Menus;
using Klive.Shell.Settings;
using Klive.Theming;
using Velopack;

namespace Klive.App;

internal static class Program
{
    [STAThread]
    public static int Main(string[] args)
    {
        // Velopack's install, update and uninstall hooks run here and may exit the process. It
        // must come first, before any window opens.
        VelopackApp.Build().Run();

        // The settings come first: the menu bar setting must reach the platform before it starts.
        var store = SettingsStore.ForUser();
        var load = store.Load();
        return BuildAvaloniaApp(() => new App(store, load))
            .With(new MacOSPlatformOptions
            {
                DisableNativeMenus = App.MenuBarFor(load.Settings) == MenuBarKind.InWindow,
            })
            .StartWithClassicDesktopLifetime(args);
    }

    /// <summary>The app with the default settings, for Avalonia's designer and tools.</summary>
    public static AppBuilder BuildAvaloniaApp() => BuildAvaloniaApp(() => new App());

    /// <summary>
    /// Configures the app for the desktop. The tests configure the same <see cref="App"/> for the
    /// headless platform instead.
    /// </summary>
    private static AppBuilder BuildAvaloniaApp(Func<App> createApp) =>
        AppBuilder.Configure(createApp)
            .UsePlatformDetect()
            .WithKliveFonts()
            .LogToTrace();
}

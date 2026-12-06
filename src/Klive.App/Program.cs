using Avalonia;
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
        return BuildAvaloniaApp().StartWithClassicDesktopLifetime(args);
    }

    /// <summary>
    /// Configures the app for the desktop. The tests configure the same <see cref="App"/> for the
    /// headless platform instead.
    /// </summary>
    public static AppBuilder BuildAvaloniaApp() =>
        AppBuilder.Configure<App>()
            .UsePlatformDetect()
            .WithKliveFonts()
            .LogToTrace();
}

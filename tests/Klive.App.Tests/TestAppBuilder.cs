using Avalonia;
using Avalonia.Headless;
using Klive.App.Tests;
using Klive.Theming;

[assembly: AvaloniaTestApplication(typeof(TestAppBuilder))]

namespace Klive.App.Tests;

/// <summary>
/// The real <see cref="App"/> on the headless platform, with the bundled font, so text measures
/// the same on every machine (build plan, U4), and silent sound. Skia draws real pixels for rendered-frame tests.
/// </summary>
public static class TestAppBuilder
{
    public static AppBuilder BuildAvaloniaApp()
    {
        // SDL's dummy audio driver takes the samples in real time and plays nothing (A1).
        MainWindow.AudioDriver = "dummy";
        return AppBuilder.Configure<App>()
            .UseSkia()
            .WithKliveFonts()
            .UseHeadless(new AvaloniaHeadlessPlatformOptions { UseHeadlessDrawing = false });
    }
}

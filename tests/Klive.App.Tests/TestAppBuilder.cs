using Avalonia;
using Avalonia.Headless;
using Klive.App.Tests;
using Klive.Theming;

[assembly: AvaloniaTestApplication(typeof(TestAppBuilder))]

namespace Klive.App.Tests;

/// <summary>
/// The real <see cref="App"/> on the headless platform, with the bundled font, so text measures
/// the same on every machine (build plan, U4). Skia draws real pixels for rendered-frame tests.
/// </summary>
public static class TestAppBuilder
{
    public static AppBuilder BuildAvaloniaApp() =>
        AppBuilder.Configure<App>()
            .UseSkia()
            .WithKliveFonts()
            .UseHeadless(new AvaloniaHeadlessPlatformOptions { UseHeadlessDrawing = false });
}

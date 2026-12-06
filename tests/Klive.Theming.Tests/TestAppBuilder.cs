using Avalonia;
using Avalonia.Headless;
using Klive.Theming.Tests;

[assembly: AvaloniaTestApplication(typeof(TestAppBuilder))]

namespace Klive.Theming.Tests;

/// <summary>A bare application on the headless platform, with Skia and the bundled fonts.</summary>
public static class TestAppBuilder
{
    public static AppBuilder BuildAvaloniaApp() =>
        AppBuilder.Configure<Application>()
            .UseSkia()
            .WithKliveFonts()
            .UseHeadless(new AvaloniaHeadlessPlatformOptions { UseHeadlessDrawing = false });
}

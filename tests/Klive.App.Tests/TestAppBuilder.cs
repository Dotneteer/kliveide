using Avalonia;
using Avalonia.Headless;
using Klive.App.Tests;
using Klive.Theming;

[assembly: AvaloniaTestApplication(typeof(TestAppBuilder))]

namespace Klive.App.Tests;

/// <summary>
/// The real <see cref="App"/> on the headless platform, with the bundled font, so text measures
/// the same on every machine (build plan, U4), silent sound, and saved files in a temporary folder. Skia draws real pixels for rendered-frame tests.
/// </summary>
public static class TestAppBuilder
{
    public static AppBuilder BuildAvaloniaApp()
    {
        // SDL's dummy audio driver takes the samples in real time and plays nothing (A1).
        MainWindow.AudioDriver = "dummy";
        // A SAVE in a test never writes to the user's ~/Klive/SavedFiles (T3).
        MainWindow.SavedFilesFolder = Path.Combine(Path.GetTempPath(), "klive-tests-saved-files");
        return AppBuilder.Configure<App>()
            .UseSkia()
            .WithKliveFonts()
            .UseHeadless(new AvaloniaHeadlessPlatformOptions { UseHeadlessDrawing = false });
    }
}

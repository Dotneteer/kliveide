using Avalonia;
using Avalonia.Controls.ApplicationLifetimes;
using Avalonia.Markup.Xaml;

namespace Klive.App;

public partial class App : Application
{
    public override void Initialize() => AvaloniaXamlLoader.Load(this);

    public override void OnFrameworkInitializationCompleted()
    {
        // The headless test platform has no desktop lifetime: the tests open their own windows.
        if (ApplicationLifetime is IClassicDesktopStyleApplicationLifetime desktop)
        {
            var window = new MainWindow();
            desktop.MainWindow = window;
            if (SmokeTest.IsRequested(desktop.Args))
            {
                SmokeTest.Watch(window, exitCode => desktop.Shutdown(exitCode), SmokeTest.Timeout);
            }
        }

        base.OnFrameworkInitializationCompleted();
    }
}

using Avalonia;
using Avalonia.Controls.ApplicationLifetimes;
using Avalonia.Markup.Xaml;
using Klive.Theming;

namespace Klive.App;

public partial class App : Application
{
    public override void Initialize()
    {
        AvaloniaXamlLoader.Load(this);
        // The design tokens (UI shell plan, V1-V7). The accent becomes a user setting in step 4.
        KliveTheme.Install(Resources, AccentId.SinclairBlue);
    }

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

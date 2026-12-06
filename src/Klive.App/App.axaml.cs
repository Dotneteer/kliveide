using System.Diagnostics;
using Avalonia;
using Avalonia.Controls.ApplicationLifetimes;
using Avalonia.Markup.Xaml;
using Avalonia.Styling;
using Klive.Shell.Commands;
using Klive.Shell.Settings;
using Klive.Theming;

namespace Klive.App;

public partial class App : Application
{
    private readonly SettingsStore? _store;
    private MainWindow? _mainWindow;

    /// <summary>An app with the default settings and no settings file: the tests' app.</summary>
    public App()
    {
    }

    /// <summary>An app that reads its settings from <paramref name="store"/>.</summary>
    public App(SettingsStore store) => _store = store;

    /// <summary>The user's settings, as read at startup.</summary>
    public UserSettings Settings { get; private set; } = new();

    /// <summary>The IDE's commands, with the shortcuts of this platform.</summary>
    public CommandRegistry Commands { get; } = new(Shortcuts.ForThisPlatform());

    public override void Initialize()
    {
        AvaloniaXamlLoader.Load(this);
        // The design tokens (UI shell plan, V1-V7), then the user's theme and accent.
        KliveTheme.Install(Resources, AccentId.SinclairBlue);
        if (_store is not null)
        {
            var load = _store.Load();
            foreach (var problem in load.Problems)
            {
                Trace.WriteLine($"Settings ({_store.Path}): {problem}");
            }

            Settings = load.Settings;
        }

        Apply(Settings);
        RegisterCommands();
    }

    private void RegisterCommands() =>
        Commands.Register(new Command(
            CommandIds.ToggleFullScreen, "Toggle Full Screen",
            () => _mainWindow?.ToggleFullScreen(),
            () => _mainWindow is not null));

    /// <summary>Creates the main window, which the commands act on, and binds their shortcuts to it.</summary>
    internal MainWindow CreateMainWindow()
    {
        _mainWindow = new MainWindow();
        Commands.BindShortcuts(_mainWindow);
        foreach (var command in Commands.All)
        {
            command.NotifyCanRunChanged();
        }

        return _mainWindow;
    }

    /// <summary>Shows the app with <paramref name="settings"/>' theme and accent.</summary>
    internal void Apply(UserSettings settings)
    {
        Settings = settings;
        RequestedThemeVariant = settings.Theme == Theme.Light ? ThemeVariant.Light : ThemeVariant.Dark;
        KliveTheme.SetAccent(Resources, settings.Accent);
    }

    public override void OnFrameworkInitializationCompleted()
    {
        // The headless test platform has no desktop lifetime: the tests open their own windows.
        if (ApplicationLifetime is IClassicDesktopStyleApplicationLifetime desktop)
        {
            var window = CreateMainWindow();
            desktop.MainWindow = window;
            if (SmokeTest.IsRequested(desktop.Args))
            {
                SmokeTest.Watch(window, exitCode => desktop.Shutdown(exitCode), SmokeTest.Timeout);
            }
        }

        base.OnFrameworkInitializationCompleted();
    }
}

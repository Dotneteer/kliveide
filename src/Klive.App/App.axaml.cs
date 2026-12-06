using System.Diagnostics;
using Avalonia;
using Avalonia.Controls.ApplicationLifetimes;
using Avalonia.Markup.Xaml;
using Avalonia.Styling;
using Klive.Shell.Commands;
using Klive.Shell.Menus;
using Klive.Shell.Settings;
using Klive.Theming;

namespace Klive.App;

public partial class App : Application
{
    /// <summary>The web site Help › Klive IDE Home Page opens, as in the current Klive IDE.</summary>
    public static readonly Uri HomePage = new("https://dotneteer.github.io/kliveide");

    private readonly SettingsStore? _store;
    private readonly SettingsLoad? _load;
    private MainWindow? _mainWindow;

    /// <summary>An app with the default settings and no settings file: the tests' app.</summary>
    public App()
    {
    }

    /// <summary>An app with the settings <paramref name="load"/> read from <paramref name="store"/>, where it saves them.</summary>
    public App(SettingsStore store, SettingsLoad load)
    {
        _store = store;
        _load = load;
    }

    /// <summary>The user's settings.</summary>
    public UserSettings Settings { get; private set; } = new();

    /// <summary>The IDE's commands, with the shortcuts of this platform.</summary>
    public CommandRegistry Commands { get; } = new(Shortcuts.ForThisPlatform());

    /// <summary>
    /// Where the menus are: fixed at startup, because Avalonia reads macOS's
    /// <c>DisableNativeMenus</c> only then (UI shell plan, B3).
    /// </summary>
    internal MenuBarKind MenuBar { get; set; }

    /// <summary>Whether the app runs on macOS with the system's menu bar.</summary>
    public static MenuBarKind MenuBarFor(UserSettings settings) =>
        OperatingSystem.IsMacOS() && settings.MacMenuBar == MacMenuBar.Native ? MenuBarKind.MacOSNative : MenuBarKind.InWindow;

    public override void Initialize()
    {
        AvaloniaXamlLoader.Load(this);
        // The design tokens (UI shell plan, V1-V7), then the user's theme and accent.
        KliveTheme.Install(Resources, AccentId.SinclairBlue);
        if (_load is not null)
        {
            foreach (var problem in _load.Problems)
            {
                Trace.WriteLine($"Settings ({_store!.Path}): {problem}");
            }

            Settings = _load.Settings;
        }

        MenuBar = MenuBarFor(Settings);
        Apply(Settings);
        RegisterCommands();
        if (MenuBar == MenuBarKind.MacOSNative)
        {
            MenuBars.SetNativeApplicationMenu(MenuStructure.Build(Commands, MenuBar), this);
        }
    }

    /// <summary>Shows the app with <paramref name="settings"/>' theme and accent.</summary>
    internal void Apply(UserSettings settings)
    {
        Settings = settings;
        RequestedThemeVariant = settings.Theme == Theme.Light ? ThemeVariant.Light : ThemeVariant.Dark;
        KliveTheme.SetAccent(Resources, settings.Accent);
    }

    private void RegisterCommands()
    {
        bool HasWindow() => _mainWindow is not null;
        Commands.Register(new Command(CommandIds.About, "About Klive IDE", () => _ = ShowAboutAsync(), HasWindow));
        Commands.Register(new Command(CommandIds.Settings, "Settings...", () => _ = ShowSettingsAsync(), HasWindow));
        Commands.Register(new Command(
            CommandIds.Quit, OperatingSystem.IsMacOS() ? "Quit Klive IDE" : "Exit",
            () => (ApplicationLifetime as IClassicDesktopStyleApplicationLifetime)?.Shutdown(),
            () => ApplicationLifetime is IClassicDesktopStyleApplicationLifetime));
        Commands.Register(new Command(
            CommandIds.ToggleFullScreen, "Toggle Full Screen", () => _mainWindow?.ToggleFullScreen(), HasWindow));
        Commands.Register(new Command(
            CommandIds.HomePage, "Klive IDE Home Page", () => _ = _mainWindow?.Launcher.LaunchUriAsync(HomePage), HasWindow));
    }

    /// <summary>
    /// Creates the main window, which the commands act on, gives it the menus, and binds the
    /// commands' shortcuts to it.
    /// </summary>
    internal MainWindow CreateMainWindow()
    {
        _mainWindow = new MainWindow();
        var menus = MenuStructure.Build(Commands, MenuBar);
        if (MenuBar == MenuBarKind.MacOSNative)
        {
            MenuBars.SetNativeWindowMenus(menus, _mainWindow);
        }
        else
        {
            _mainWindow.ShowMenuBar(MenuBars.CreateInWindow(menus));
        }

        Commands.BindShortcuts(_mainWindow);
        foreach (var command in Commands.All)
        {
            command.NotifyCanRunChanged();
        }

        return _mainWindow;
    }

    private async Task ShowAboutAsync() => await new AboutWindow().ShowDialog(_mainWindow!);

    private async Task ShowSettingsAsync()
    {
        var edited = await new SettingsWindow(Settings, showMenuBar: OperatingSystem.IsMacOS())
            .ShowDialog<UserSettings?>(_mainWindow!);
        if (edited is null)
        {
            return;
        }

        Apply(edited);
        _store?.Save(edited);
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

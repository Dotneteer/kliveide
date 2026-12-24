using System.Diagnostics;
using System.Globalization;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.ApplicationLifetimes;
using Avalonia.Markup.Xaml;
using Avalonia.Styling;
using Avalonia.Threading;
using Klive.Layout;
using Klive.Shell.Audio;
using Klive.Shell.Commands;
using Klive.Shell.Documents;
using Klive.Shell.Icons;
using Klive.Shell.Machines;
using Klive.Shell.Menus;
using Klive.Shell.Settings;
using Klive.Theming;

namespace Klive.App;

public partial class App : Application
{
    /// <summary>The web site Help › Klive IDE Home Page opens, as in the current Klive IDE.</summary>
    public static readonly Uri HomePage = new("https://dotneteer.github.io/kliveide");

    private readonly SettingsLoad? _load;
    private MainWindow? _mainWindow;
    private readonly Dictionary<DocumentArea, PopOutWindow> _popOuts = [];

    /// <summary>The open pop-out windows (W1), in the order they opened.</summary>
    internal IReadOnlyList<PopOutWindow> PopOutWindows => [.. _popOuts.Values];

    /// <summary>The window that was active last: the main window or a pop-out window.</summary>
    internal Window? ActiveWindow =>
        _emulatorInFront && EmulatorWindow is { } emulator ? emulator
        : _mainWindow is { } main && _popOuts.TryGetValue(main.DocumentWindows.ActiveArea, out var popOut) ? popOut : _mainWindow;

    /// <summary>The emulator's own window, while the emulator is popped out (EM2); <see langword="null"/> otherwise.</summary>
    internal EmulatorWindow? EmulatorWindow { get; private set; }

    // Whether the emulator's window was the one active last.
    private bool _emulatorInFront;

    /// <summary>An app with the default settings and no settings file: the tests' app.</summary>
    public App()
    {
    }

    /// <summary>An app with the settings <paramref name="load"/> read from <paramref name="store"/>, where it saves them.</summary>
    public App(SettingsStore store, SettingsLoad load)
    {
        Store = store;
        _load = load;
    }

    /// <summary>Where the settings are saved; <see langword="null"/> in the tests, unless one sets it.</summary>
    internal SettingsStore? Store { get; set; }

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
        AppIcons.Install();
        // The design tokens (UI shell plan, V1-V7), then the user's theme and accent.
        KliveTheme.Install(Resources, AccentId.SinclairBlue);
        if (_load is not null)
        {
            foreach (var problem in _load.Problems)
            {
                Trace.WriteLine($"Settings ({Store!.Path}): {problem}");
            }

            Settings = _load.Settings;
        }

        MenuBar = MenuBarFor(Settings);
        Apply(Settings);
        RegisterCommands();
        if (MenuBar == MenuBarKind.MacOSNative)
        {
            MenuBars.SetNativeApplicationMenu(MenuStructure.Build(Commands, MenuBar, MachineName, FloppyDisks, Cartridge), this);
        }
    }

    /// <summary>Shows the app with <paramref name="settings"/>' theme and accent, at once.</summary>
    internal void Apply(UserSettings settings)
    {
        Settings = settings;
        RequestedThemeVariant = settings.Theme == Theme.Light ? ThemeVariant.Light : ThemeVariant.Dark;
        KliveTheme.SetAccent(Resources, settings.Accent);
        KliveTheme.SetZoom(Resources, settings.ZoomPercent / 100.0);
        foreach (var id in new[] { CommandIds.ZoomReset, CommandIds.ZoomIn, CommandIds.ZoomOut })
        {
            Commands.Find(id)?.NotifyCanRunChanged();
        }

        foreach (var id in ThemeAndZoomChoiceIds().Concat(_machineSettingCommands))
        {
            Commands.Find(id)?.NotifyCheckedChanged();
        }

        ApplyMachineSettings();
    }

    // The ids of View › Theme's and View › Zoom's checked items.
    private static IEnumerable<string> ThemeAndZoomChoiceIds() =>
        Enum.GetValues<Theme>()
            .SelectMany(theme => Palette.Accents.Select(accent => CommandIds.ThemeWithAccent(theme, accent.Id)))
            .Concat(UserSettings.ZoomLevels.Select(CommandIds.ZoomLevel))
            .Concat(Enum.GetValues<ScreenScaling>().Select(CommandIds.EmulatorScreen));

    /// <summary>View › Zoom: applies and saves a new zoom.</summary>
    internal void Zoom(int percent) => ChangeSettings(Settings with { ZoomPercent = percent });

    /// <summary>Applies <paramref name="settings"/> and saves them, when the app has a settings file.</summary>
    internal void ChangeSettings(UserSettings settings)
    {
        Apply(settings);
        Store?.Save(settings);
    }

    /// <summary>View › Theme (V2): a theme and an accent, applied and saved.</summary>
    internal void ChooseTheme(Theme theme, AccentId accent) =>
        ChangeSettings(Settings with { Theme = theme, Accent = accent });

    private void RegisterCommands()
    {
        bool HasWindow() => _mainWindow is not null;
        Commands.Register(new Command(CommandIds.About, "About Klive IDE", () => _ = ShowAboutAsync(), HasWindow));
        Commands.Register(new Command(CommandIds.Settings, "Settings...", () => _ = ShowSettingsAsync(), HasWindow));
        Commands.Register(new Command(
            CommandIds.Quit, OperatingSystem.IsMacOS() ? "Quit Klive IDE" : "Exit",
            () => (ApplicationLifetime as IClassicDesktopStyleApplicationLifetime)?.Shutdown(),
            () => ApplicationLifetime is IClassicDesktopStyleApplicationLifetime));
        RegisterLayoutCommands(HasWindow);
        Commands.Register(new Command(
            CommandIds.ToggleFullScreen, "Toggle Full Screen", () => ToggleFullScreen(), HasWindow));
        RegisterThemeCommands();
        Commands.Register(new Command(
            CommandIds.ZoomReset, "Actual Size", () => Zoom(UserSettings.ActualSizePercent),
            () => Settings.ZoomPercent != UserSettings.ActualSizePercent));
        Commands.Register(new Command(
            CommandIds.ZoomIn, "Zoom In", () => Zoom(UserSettings.ZoomedIn(Settings.ZoomPercent)),
            () => Settings.ZoomPercent < UserSettings.MaxZoomPercent));
        Commands.Register(new Command(
            CommandIds.ZoomOut, "Zoom Out", () => Zoom(UserSettings.ZoomedOut(Settings.ZoomPercent)),
            () => Settings.ZoomPercent > UserSettings.MinZoomPercent));
        foreach (var percent in UserSettings.ZoomLevels)
        {
            Commands.Register(new Command(CommandIds.ZoomLevel(percent), $"{percent}%", () => Zoom(percent))
            {
                IsCheckedWhen = () => Settings.ZoomPercent == percent,
            });
        }

        // View › Emulator Screen: how the emulator's picture is scaled into its space.
        foreach (var scaling in Enum.GetValues<ScreenScaling>())
        {
            Commands.Register(new Command(
                CommandIds.EmulatorScreen(scaling), ScreenScalingRule.Name(scaling),
                () => ChangeSettings(Settings with { EmulatorScreen = scaling }))
            {
                IsCheckedWhen = () => Settings.EmulatorScreen == scaling,
            });
        }

        Commands.Register(new Command(
            CommandIds.HomePage, "Klive IDE Home Page", () => _ = _mainWindow?.Launcher.LaunchUriAsync(HomePage), HasWindow));
    }

    /// <summary>View › Theme (V2): every theme with every accent, the current pair checked.</summary>
    private void RegisterThemeCommands()
    {
        foreach (var theme in Enum.GetValues<Theme>())
        {
            foreach (var accent in Palette.Accents)
            {
                Commands.Register(new Command(
                    CommandIds.ThemeWithAccent(theme, accent.Id), $"{theme}: {accent.Label}", () => ChooseTheme(theme, accent.Id))
                {
                    IsCheckedWhen = () => Settings.Theme == theme && Settings.Accent == accent.Id,
                });
            }
        }
    }

    /// <summary>View › Toolbar, Status Bar, the side bars and the panel (L8), and the panel's commands (L9).</summary>
    private void RegisterLayoutCommands(Func<bool> hasWindow)
    {
        Toggle(CommandIds.ToggleToolbar, "Toolbar", w => w.IsToolbarVisible, w => w.IsToolbarVisible = !w.IsToolbarVisible);
        Toggle(CommandIds.ToggleStatusBar, "Status Bar", w => w.IsStatusBarVisible, w => w.IsStatusBarVisible = !w.IsStatusBarVisible);
        TogglePart(CommandIds.TogglePrimarySideBar, "Primary Side Bar", LayoutPart.PrimarySideBar);
        TogglePart(CommandIds.ToggleSecondarySideBar, "Secondary Side Bar", LayoutPart.SecondarySideBar);
        TogglePart(CommandIds.TogglePanel, "Panel", LayoutPart.Panel);
        Commands.Register(new Command(
            CommandIds.TogglePanelMaximized, PanelMaximizedName(maximized: false),
            () => _mainWindow!.WindowLayout.TogglePanelMaximized(), hasWindow));
        Commands.Register(new Command(
            CommandIds.TogglePanelPosition, PanelPositionName(PanelPosition.Below),
            () => _mainWindow!.WindowLayout.PanelPosition =
                _mainWindow.WindowLayout.PanelPosition == PanelPosition.Below ? PanelPosition.Above : PanelPosition.Below,
            hasWindow));
        RegisterFileCommands(hasWindow);
        RegisterMachineCommands();
        Commands.Register(new Command(CommandIds.ResetLayout, "Reset Layout", () => _mainWindow!.Arrangement.Reset(), hasWindow));

        void TogglePart(string id, string name, LayoutPart part) =>
            Toggle(id, name, w => w.WindowLayout.IsVisible(part), w => w.WindowLayout.Toggle(part));

        void Toggle(string id, string name, Func<MainWindow, bool> isShown, Action<MainWindow> toggle) =>
            Commands.Register(new Command(id, name, () =>
            {
                toggle(_mainWindow!);
                UpdateLayoutCommands();
            }, hasWindow)
            {
                IsCheckedWhen = () => _mainWindow is { } window && isShown(window),
            });
    }

    /// <summary>Open File..., Save, Undo and Redo, on the fake code editor's files (step 15).</summary>
    private void RegisterFileCommands(Func<bool> hasWindow)
    {
        Commands.Register(new Command(CommandIds.OpenFile, "Open File...", () => _ = _mainWindow!.OpenFileAsync(), hasWindow));
        Commands.Register(new Command(
            CommandIds.Save, "Save", () => _ = _mainWindow!.CodeFiles.SaveAsync(ActiveDocument!), () => ActiveFile is not null));
        Commands.Register(new Command(
            CommandIds.Undo, "Undo", () => _mainWindow!.CodeFiles.Undo(ActiveDocument), () => ActiveFile?.Buffer.CanUndo == true));
        Commands.Register(new Command(
            CommandIds.Redo, "Redo", () => _mainWindow!.CodeFiles.Redo(ActiveDocument), () => ActiveFile?.Buffer.CanRedo == true));
    }

    /// <summary>
    /// The machine's controls on the toolbar (EM4), acting on the machine's controller (ZX Spectrum
    /// 48K plan, R2). The Step commands stay disabled until the debugging plan.
    /// </summary>
    private void RegisterMachineCommands()
    {
        Machine(CommandIds.MachineRun, RunName(debug: false), IconIds.Run, m => m.CanStart || m.IsPaused, m => Run(m, debug: false), focus: true);
        Machine(CommandIds.MachineDebug, RunName(debug: true), IconIds.RunDebug, m => m.CanStart || m.IsPaused, m => Run(m, debug: true), focus: true);
        Machine(CommandIds.MachinePause, "Pause", IconIds.Pause, m => m.CanPause, m => m.Pause());
        Machine(CommandIds.MachineStop, "Stop", IconIds.Stop, m => m.CanStopOrRestart, m => m.Stop());
        Machine(CommandIds.MachineRestart, "Restart", IconIds.Restart, m => m.CanStopOrRestart, m => m.Restart(), focus: true);
        Machine(CommandIds.StepInto, "Step Into", IconIds.StepInto, _ => MachineController.CanStep, _ => { });
        Machine(CommandIds.StepOver, "Step Over", IconIds.StepOver, _ => MachineController.CanStep, _ => { });
        Machine(CommandIds.StepOut, "Step Out", IconIds.StepOut, _ => MachineController.CanStep, _ => { });

        // T4: the tape commands of the Machine menu.
        Commands.Register(new Command(
            CommandIds.SelectTapeFile, "Select Tape File...", () => _ = _mainWindow!.SelectTapeFileAsync(),
            () => _mainWindow?.Machine.HasTapeDeck == true));
        Commands.Register(new Command(
            CommandIds.LoadAndRunTape, "Load and Run", () => _mainWindow!.Machine.LoadAndRunTape(),
            () => _mainWindow?.Machine is { CanLoadAndRunTape: true, TapeName: not null }));
        Commands.Register(new Command(
            CommandIds.RewindTape, "Rewind Tape", () => _mainWindow!.Machine.RewindTape(), () => _mainWindow?.Machine.TapeName is not null)
        { Icon = IconIds.RewindTape });

        // The emulator's keyboard, on the toolbar as in the current Klive IDE.
        Commands.Register(new Command(
            CommandIds.ToggleEmulatorKeyboard, "Show/Hide Keyboard",
            () => _mainWindow!.Emulator.KeyboardShown = !_mainWindow.Emulator.KeyboardShown, HasMachine)
        {
            Icon = IconIds.Keyboard,
            IsCheckedWhen = () => _mainWindow?.Emulator.KeyboardShown == true,
        });
        Commands.Register(new Command(
            CommandIds.EjectTape, "Eject Tape", () => _mainWindow!.Machine.EjectTape(), () => _mainWindow?.Machine.TapeName is not null));

        // The floppy drives (ZX Spectrum +2A/+3 plan, U3).
        Commands.Register(new Command(
            CommandIds.CreateDiskFile, "Create Disk File...", () => _ = _mainWindow!.CreateDiskFileAsync(), () => HasDrive(0)));
        Commands.Register(new Command(
            CommandIds.BootDisk, "Boot Disk in Drive A", () => _mainWindow!.Machine.BootDisk(),
            () => _mainWindow?.Machine.CanBootDisk == true && DiskIn(0) is not null));
        for (var i = 0; i < MachineController.MaxDrives; i++)
        {
            var drive = i;
            var letter = (char)('A' + drive);
            Commands.Register(new Command(
                CommandIds.InsertDisk(drive), InsertDiskName(drive), () => _ = _mainWindow!.SelectDiskFileAsync(drive), () => HasDrive(drive)));
            Commands.Register(new Command(
                CommandIds.EjectDisk(drive), $"Eject Disk from Drive {letter}", () => _mainWindow!.EjectDisk(drive), () => DiskIn(drive) is not null));
            // An SCL takes no changes (ZX Spectrum clones plan, U2).
            Commands.Register(new Command(
                CommandIds.SaveDiskAsTrd(drive), $"Save Disk in Drive {letter} as TRD...",
                () => _ = _mainWindow!.SaveDiskAsTrdAsync(drive), () => DiskIn(drive)?.SavesChanges == false));
            Commands.Register(new Command(
                CommandIds.WriteProtectDisk(drive), $"Write Protect Drive {letter}",
                () => _mainWindow!.Machine.SetDiskWriteProtected(drive, !DiskIn(drive)!.WriteProtected), () => DiskIn(drive) is not null)
            {
                IsCheckedWhen = () => DiskIn(drive)?.WriteProtected == true,
            });
        }

        // The Timex 2068s' cartridge (ZX Spectrum clones plan, U3).
        Commands.Register(new Command(
            CommandIds.InsertCartridge, InsertCartridgeName, () => _ = _mainWindow!.SelectCartridgeFileAsync(),
            () => _mainWindow?.Machine.HasCartridgePort == true));
        Commands.Register(new Command(
            CommandIds.EjectCartridge, "Eject Cartridge", () => _mainWindow!.EjectCartridge(),
            () => _mainWindow?.Machine.CartridgeName is not null));

        // U1, U2: the machine's settings, user settings that reach the machine as they change.
        foreach (var model in MachineModels.All)
        {
            Setting(CommandIds.MachineModel(model.Id), model.Name,
                s => s with { MachineModel = model.Id }, s => s.MachineModel == model.Id);
        }

        foreach (var multiplier in UserSettings.ClockMultipliers)
        {
            Setting(CommandIds.ClockMultiplier(multiplier),
                multiplier == 1 ? "Normal" : string.Create(CultureInfo.InvariantCulture, $"{multiplier}x"),
                s => s with { ClockMultiplier = multiplier }, s => s.ClockMultiplier == multiplier);
        }

        foreach (var (name, level) in SoundLevels.All)
        {
            Setting(CommandIds.SoundLevel(name), name, s => s with { SoundLevel = level }, s => s.SoundLevel.Equals(level));
        }

        Setting(CommandIds.FastLoad, "Fast Load", s => s with { FastLoad = !s.FastLoad }, s => s.FastLoad, IconIds.FastLoad);
        // The +2A/+3 has neither (ZX Spectrum +2A/+3 plan, U2); the settings keep their values.
        Setting(CommandIds.SnowEffect, "Snow Effect", s => s with { SnowEffect = !s.SnowEffect }, s => s.SnowEffect,
            canRun: HasUlaOptions);
        Setting(CommandIds.LateUlaTiming, "Late ULA Timing", s => s with { LateUlaTiming = !s.LateUlaTiming }, s => s.LateUlaTiming,
            canRun: HasUlaOptions);

        void Setting(string id, string name, Func<UserSettings, UserSettings> change, Func<UserSettings, bool> isChecked, string? icon = null,
            Func<bool>? canRun = null)
        {
            _machineSettingCommands.Add(id);
            Commands.Register(new Command(id, name, () => ChangeSettings(change(Settings)), canRun ?? HasMachine)
            {
                Icon = icon,
                IsCheckedWhen = () => isChecked(Settings),
            });
        }

        bool HasMachine() => _mainWindow is not null;

        bool HasDrive(int drive) => drive < _mainWindow?.Machine.DriveCount;

        bool HasUlaOptions() => HasMachine() && MachineModels.Of(Settings.MachineModel).HasUlaOptions;

        static void Run(MachineController machine, bool debug)
        {
            if (machine.IsPaused)
            {
                machine.Continue(debug);
            }
            else
            {
                machine.Start(debug);
            }
        }

        // EM9: Run, Debug, Continue and Restart give the emulator the focus.
        void Machine(string id, string name, string icon, Func<MachineController, bool> canRun, Action<MachineController> run, bool focus = false) =>
            Commands.Register(new Command(id, name, () =>
            {
                run(_mainWindow!.Machine);
                if (focus)
                {
                    _mainWindow.FocusEmulator();
                }
            }, () => _mainWindow is { } window && canRun(window.Machine))
            { Icon = icon });
    }

    private string RunName(bool debug) => (debug, _mainWindow?.Machine.IsPaused == true) switch
    {
        (false, false) => "Run Machine",
        (false, true) => "Continue",
        (true, false) => "Debug Machine",
        (true, true) => "Continue Debugging",
    };

    private static readonly string[] _machineCommands =
    [
        CommandIds.MachineRun, CommandIds.MachineDebug, CommandIds.MachinePause, CommandIds.MachineStop,
        CommandIds.MachineRestart, CommandIds.StepInto, CommandIds.StepOver, CommandIds.StepOut,
    ];

    /// <summary>
    /// The toolbar's buttons, in the current Klive IDE's groups: the machine's controls, the
    /// keyboard, then the tape's Fast Load and Rewind; <see langword="null"/> divides two groups.
    /// </summary>
    private IEnumerable<Command?> ToolbarCommands() =>
    [
        .. _machineCommands.Select(id => Commands[id]),
        null,
        Commands[CommandIds.ToggleEmulatorKeyboard],
        null,
        Commands[CommandIds.FastLoad],
        Commands[CommandIds.RewindTape],
    ];

    private MachineDisk? DiskIn(int drive) => _mainWindow?.Machine.DiskIn(drive);

    private string InsertDiskName(int drive) => DiskIn(drive) is null
        ? $"Insert Disk into Drive {(char)('A' + drive)}..."
        : $"Change Disk in Drive {(char)('A' + drive)}...";

    /// <summary>Gives Machine › Floppy Disks the drives' state: what can run, Insert's name and the check marks.</summary>
    private void UpdateDiskCommands()
    {
        FloppyDisks.IsEnabled = _mainWindow?.Machine.DriveCount > 0;
        Commands[CommandIds.CreateDiskFile].NotifyCanRunChanged();
        Commands[CommandIds.BootDisk].NotifyCanRunChanged();
        for (var drive = 0; drive < MachineController.MaxDrives; drive++)
        {
            Commands[CommandIds.InsertDisk(drive)].Rename(InsertDiskName(drive));
            Commands[CommandIds.InsertDisk(drive)].NotifyCanRunChanged();
            Commands[CommandIds.EjectDisk(drive)].NotifyCanRunChanged();
            Commands[CommandIds.SaveDiskAsTrd(drive)].NotifyCanRunChanged();
            Commands[CommandIds.WriteProtectDisk(drive)].NotifyCanRunChanged();
            Commands[CommandIds.WriteProtectDisk(drive)].NotifyCheckedChanged();
        }
    }

    private string InsertCartridgeName =>
        _mainWindow?.Machine.CartridgeName is null ? "Insert Cartridge..." : "Change Cartridge...";

    /// <summary>Gives Machine › Cartridge the port's state: whether it opens, what can run and Insert's name.</summary>
    private void UpdateCartridgeCommands()
    {
        Cartridge.IsEnabled = _mainWindow?.Machine.HasCartridgePort == true;
        Commands[CommandIds.InsertCartridge].Rename(InsertCartridgeName);
        Commands[CommandIds.InsertCartridge].NotifyCanRunChanged();
        Commands[CommandIds.EjectCartridge].NotifyCanRunChanged();
    }

    private static readonly string[] _tapeCommands =
        [CommandIds.SelectTapeFile, CommandIds.LoadAndRunTape, CommandIds.RewindTape, CommandIds.EjectTape];

    /* The Machine menu's settings: their check marks follow the settings */
    private readonly List<string> _machineSettingCommands = [];

    /* The user's own ROMs, as last read */
    private UserRoms _roms = new();

    /* The settings the main window's machine has, so a change applies only what differs */
    private UserSettings? _machineSettings;

    /// <summary>The machine's name, which names its own submenu in the Machine menu (ZX Spectrum 128K plan, U2).</summary>
    internal MenuLabel MachineName { get; } = new(MachineModels.Sp48Pal.MachineName);

    /// <summary>Whether Machine › Floppy Disks opens: only for a machine with drives (ZX Spectrum +2A/+3 plan, U3).</summary>
    internal MenuLabel FloppyDisks { get; } = new(MenuStructure.FloppyDisks) { IsEnabled = false };

    /// <summary>Whether Machine › Cartridge opens: only for a machine with a port for one (ZX Spectrum clones plan, U3).</summary>
    internal MenuLabel Cartridge { get; } = new(MenuStructure.Cartridge) { IsEnabled = false };

    /// <summary>Gives the main window's machine the machine settings (U1, U2) that changed since it got them last.</summary>
    private void ApplyMachineSettings()
    {
        if (_mainWindow is not { } window)
        {
            return;
        }

        var model = MachineModels.Of(Settings.MachineModel);
        // Read again for another model too: the user may have put the file right (ZX Spectrum clones plan, R1).
        if (_machineSettings is null || !UserRoms.SameFiles(_machineSettings, Settings)
            || _machineSettings.MachineModel != Settings.MachineModel)
        {
            _roms = UserRoms.Read(Settings);
        }
        MachineSettings.Apply(window.Machine, _machineSettings, Settings, _roms);
        var (note, isError) = _roms.NoteOf(model);
        window.Emulator.SetRomNote(note, isError);
        window.Emulator.MachineName = model.Name;
        MachineName.Text = model.MachineName;
        MachineName.IsEnabled = model.HasUlaOptions;
        Commands[CommandIds.SnowEffect].NotifyCanRunChanged();
        Commands[CommandIds.LateUlaTiming].NotifyCanRunChanged();
        window.Emulator.Picture.Scaling = Settings.EmulatorScreen;
        window.Emulator.KeyboardShown = Settings.ShowKeyboard;
        _machineSettings = Settings;
    }

    /// <summary>Gives the machine's controls the machine's state: whether each can run, and Run's and Debug's names.</summary>
    private void UpdateMachineCommands()
    {
        foreach (var id in _machineCommands.Concat(_tapeCommands))
        {
            Commands[id].NotifyCanRunChanged();
        }

        Commands[CommandIds.MachineRun].Rename(RunName(debug: false));
        Commands[CommandIds.MachineDebug].Rename(RunName(debug: true));
    }

    // W4: the active window fills the screen, a pop-out window too.
    private void ToggleFullScreen()
    {
        if (ActiveWindow is { } window)
        {
            FullScreen.Toggle(window);
        }
    }

    // C6: Save, Undo and Redo act on the active window's active document.
    private Document? ActiveDocument => _mainWindow?.DocumentWindows.ActiveDocument;

    private CodeFile? ActiveFile => _mainWindow?.CodeFiles.FileOf(ActiveDocument);

    /// <summary>Tells the menus whether Save, Undo and Redo can run now.</summary>
    private void UpdateFileCommands()
    {
        foreach (var id in new[] { CommandIds.Save, CommandIds.Undo, CommandIds.Redo })
        {
            Commands[id].NotifyCanRunChanged();
        }
    }

    private static string PanelMaximizedName(bool maximized) => maximized ? "Restore Panel" : "Maximize Panel";

    private static string PanelPositionName(PanelPosition position) =>
        position == PanelPosition.Below ? "Move Panel Above" : "Move Panel Below";

    /// <summary>Gives the layout commands the main window's state: check marks and names.</summary>
    private void UpdateLayoutCommands()
    {
        foreach (var id in new[]
        {
            CommandIds.ToggleToolbar, CommandIds.ToggleStatusBar, CommandIds.TogglePrimarySideBar,
            CommandIds.ToggleSecondarySideBar, CommandIds.TogglePanel,
        })
        {
            Commands[id].NotifyCheckedChanged();
        }

        if (_mainWindow?.WindowLayout is { } layout)
        {
            Commands[CommandIds.TogglePanelMaximized].Rename(
                PanelMaximizedName(layout.IsPanelMaximized && layout.IsVisible(LayoutPart.Panel)));
            Commands[CommandIds.TogglePanelPosition].Rename(PanelPositionName(layout.PanelPosition));
        }
    }

    /// <summary>
    /// Creates the main window, which the commands act on, gives it the menus, and binds the
    /// commands' shortcuts to it.
    /// </summary>
    internal MainWindow CreateMainWindow()
    {
        // S1: the layout saved when the IDE closed last, the main window's place too.
        _mainWindow = new MainWindow(Settings.Layout);
        WindowPlaces.Apply(_mainWindow, Settings.Layout?.MainWindow);
        WindowPlaces.Track(_mainWindow);
        _mainWindow.Closing += (_, e) =>
        {
            if (!e.Cancel)
            {
                SaveLayout();
            }
        };
        _mainWindow.BindPanelCommands(Commands[CommandIds.TogglePanelPosition], Commands[CommandIds.TogglePanelMaximized]);
        // A splitter drag can hide a part; the menus' check marks follow.
        _mainWindow.WindowLayout.Changed += (_, _) => UpdateLayoutCommands();
        _mainWindow.Documents.Changed += (_, _) => UpdateFileCommands();
        _mainWindow.Documents.DocumentsChanged += (_, _) => UpdateFileCommands();
        _mainWindow.CodeFiles.Changed += (_, _) => UpdateFileCommands();
        WatchPopOuts(_mainWindow);
        _mainWindow.BindToolbar(ToolbarCommands());
        // The keyboard's visibility is a user setting: the toolbar's button and the document's command save it.
        var emulator = _mainWindow.Emulator;
        emulator.KeyboardShownChanged += (_, _) =>
        {
            Commands[CommandIds.ToggleEmulatorKeyboard].NotifyCheckedChanged();
            if (emulator.KeyboardShown != Settings.ShowKeyboard)
            {
                ChangeSettings(Settings with { ShowKeyboard = emulator.KeyboardShown });
            }
        };
        _mainWindow.Machine.StateChanged += (_, _) => UpdateMachineCommands();
        _mainWindow.Machine.TapeChanged += (_, _) => UpdateMachineCommands();
        _mainWindow.Machine.DisksChanged += (_, _) => UpdateDiskCommands();
        _mainWindow.Machine.CartridgeChanged += (_, _) => UpdateCartridgeCommands();
        _machineSettings = null;
        ApplyMachineSettings();
        // B2: the hidden status bar items are user settings, saved when one is hidden or shown.
        var statusBar = _mainWindow.StatusBarModel;
        statusBar.SetHiddenIds(Settings.HiddenStatusBarItems);
        statusBar.HiddenChanged += (_, _) =>
            ChangeSettings(Settings with { HiddenStatusBarItems = [.. statusBar.HiddenIds] });
        var menus = MenuStructure.Build(Commands, MenuBar, MachineName, FloppyDisks, Cartridge);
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

        UpdateLayoutCommands();
        UpdateMachineCommands();
        UpdateDiskCommands();
        UpdateCartridgeCommands();

        // The pop-out windows show once the main window does, each where it was.
        var main = _mainWindow;
        main.OpenDocuments(Settings.Documents, (area, place) => _places[area] = place);
        if (Settings.Documents?.EmulatorWindow is { } emulatorPlace && main.DocumentWindows.Alone is null)
        {
            _emulatorPlace = emulatorPlace;
            main.DocumentWindows.PopOut(main.Emulator.Document);
        }

        return main;
    }

    /// <summary>Shows a window for each pop-out area, closes it when the area goes, and brings windows to the front (W1-W3).</summary>
    private void WatchPopOuts(MainWindow main)
    {
        var windows = main.DocumentWindows;
        main.Activated += (_, _) =>
        {
            _emulatorInFront = false;
            windows.Activate(windows.Main);
        };
        windows.Changed += (_, _) => UpdateFileCommands();
        windows.PoppedOut += (_, area) =>
        {
            _emulatorInFront = false;
            ShowPopOut(main, area);
        };
        windows.PoppedOutAlone += (_, _) => ShowEmulatorWindow(main);
        windows.AloneClosed += (_, _) =>
        {
            EmulatorWindow?.LetGo();
            EmulatorWindow = null;
            _emulatorInFront = false;
        };
        windows.AloneBroughtToFront += (_, _) =>
        {
            _emulatorInFront = true;
            EmulatorWindow?.Activate();
        };
        windows.Closed += (_, area) =>
        {
            if (_popOuts.Remove(area, out var window))
            {
                window.CloseGone();
            }
        };
        windows.BroughtToFront += (_, area) =>
            ((Window?)(_popOuts.TryGetValue(area, out var window) ? window : main))?.Activate();
    }

    /// <summary>
    /// Saves the layout (S1): the main window's and the pop-out windows' places, the side bars,
    /// the panel, the panes and the documents, into the settings file. The main window closing
    /// saves it.
    /// </summary>
    internal void SaveLayout()
    {
        if (_mainWindow is not { } main)
        {
            return;
        }

        // Only the file learns the layout: the app's settings keep the one it started with, so a
        // main window made later, as the tests make them, starts from the same.
        var settings = Settings with
        {
            Layout = main.SaveLayout(WindowPlaces.Of(main)),
            Documents = main.DocumentWindows.Save(
                area => _popOuts.TryGetValue(area, out var window) ? WindowPlaces.Of(window) : null,
                EmulatorWindow is { } emulator ? WindowPlaces.Of(emulator) : null),
        };
        Store?.Save(settings);
    }

    // The saved places of the pop-out windows coming back (S1), until they show.
    private readonly Dictionary<DocumentArea, SavedWindow?> _places = [];

    // The saved place of the emulator's window coming back (S1), until it shows.
    private SavedWindow? _emulatorPlace;

    // How far apart, in pixels, the pop-out windows open from the main window's corner.
    private const int PopOutOffset = 32;

    // Runs show once the main window is shown: at start, the pop-out windows coming back wait for it.
    private static void WhenShown(MainWindow main, Action show)
    {
        if (main.IsVisible)
        {
            show();
            return;
        }

        main.Opened += Opened;

        void Opened(object? sender, EventArgs e)
        {
            main.Opened -= Opened;
            show();
        }
    }

    private void ShowPopOut(MainWindow main, DocumentArea area)
    {
        var window = new PopOutWindow(main.DocumentWindows, area);
        if (_places.Remove(area, out var place) && place is not null)
        {
            WindowPlaces.Apply(window, place);
        }
        else
        {
            // Each new window a little lower and to the right of the main window's corner.
            var offset = PopOutOffset * (_popOuts.Count + 1);
            window.WindowStartupLocation = WindowStartupLocation.Manual;
            window.Position = new PixelPoint(main.Position.X + offset, main.Position.Y + offset);
        }

        WindowPlaces.Track(window);
        _popOuts[area] = window;
        window.Activated += (_, _) => _emulatorInFront = false;
        area.Changed += (_, _) => UpdateFileCommands();
        area.DocumentsChanged += (_, _) => UpdateFileCommands();
        BindMenus(window);
        WhenShown(main, window.Show);
    }

    // B4: a window with no menu of its own, where the menu's shortcuts work too; on macOS the
    // global menu bar stays the same whichever window is in front.
    private void BindMenus(Window window)
    {
        Commands.BindShortcuts(window);
        if (MenuBar == MenuBarKind.MacOSNative)
        {
            MenuBars.SetNativeWindowMenus(MenuStructure.Build(Commands, MenuBar, MachineName, FloppyDisks, Cartridge), window);
        }
    }

    // EM2, EM5, EM8: the emulator's own window, with the machine's controls, takes the focus.
    private void ShowEmulatorWindow(MainWindow main)
    {
        var window = new EmulatorWindow(main.DocumentWindows, main.Emulator);
        MachineToolbar.Fill(window.MachineControls, ToolbarCommands());
        if (_emulatorPlace is { } place)
        {
            _emulatorPlace = null;
            WindowPlaces.Apply(window, place);
        }
        else
        {
            window.WindowStartupLocation = WindowStartupLocation.Manual;
            window.Position = new PixelPoint(main.Position.X + PopOutOffset, main.Position.Y + PopOutOffset);
        }

        WindowPlaces.Track(window);
        window.Activated += (_, _) => _emulatorInFront = true;
        BindMenus(window);
        EmulatorWindow = window;
        _emulatorInFront = true;
        WhenShown(main, () =>
        {
            window.Show();
            window.Activate();
            // After the first layout pass, when the emulator is in the window.
            Dispatcher.UIThread.Post(() => main.Emulator.Focus(), DispatcherPriority.Loaded);
        });
    }

    private async Task ShowAboutAsync() => await new AboutWindow().ShowDialog(_mainWindow!);

    private async Task ShowSettingsAsync()
    {
        var edited = await new SettingsWindow(Settings)
            .ShowDialog<UserSettings?>(_mainWindow!);
        if (edited is null)
        {
            return;
        }

        ChangeSettings(edited);
    }

    public override void OnFrameworkInitializationCompleted()
    {
        // The headless test platform has no desktop lifetime: the tests open their own windows.
        if (ApplicationLifetime is IClassicDesktopStyleApplicationLifetime desktop)
        {
            var smokeTest = SmokeTest.IsRequested(desktop.Args);
            if (smokeTest)
            {
                // The smoke test starts from the default layout and leaves the settings file alone.
                Apply(Settings with { Layout = null, Documents = null });
                Store = null;
            }

            var window = CreateMainWindow();
            desktop.MainWindow = window;
            // The IDE quits with its main window, closing the pop-out windows (W1).
            desktop.ShutdownMode = ShutdownMode.OnMainWindowClose;
            if (smokeTest)
            {
                SmokeTest.Watch(window, exitCode => desktop.Shutdown(exitCode), SmokeTest.Timeout, window.TourSteps());
            }
        }

        base.OnFrameworkInitializationCompleted();
    }
}

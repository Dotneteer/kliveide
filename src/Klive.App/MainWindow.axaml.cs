using Avalonia.Controls;
using Avalonia.Platform.Storage;
using Avalonia.Threading;
using Klive.Layout;
using Klive.Shell.Commands;
using Klive.Shell.Documents;
using Klive.Shell.Fakes;

namespace Klive.App;

/// <summary>The IDE's main window. The UI shell plan fills it step by step.</summary>
public partial class MainWindow : Window
{
    private readonly DispatcherTimer _clock;
    private WindowState _stateBeforeFullScreen = WindowState.Normal;

    public MainWindow()
    {
        InitializeComponent();
        Documents = new DocumentArea();
        FakeDocuments = new FakeDocuments(Documents);
        CodeFiles = new CodeFiles(Documents, AskToSave);
        DocumentAreaView.Area = Documents;
        Activities = new ActivityBarModel(WindowLayout);
        FakePanes.AddActivities(Activities, FakeDocuments);
        ActivityBarView.Model = Activities;
        PrimarySideBarView.Activities = Activities;
        var secondary = FakePanes.SecondaryGroup();
        SecondarySideBarView.Group = secondary;
        Panel = new PanelModel();
        FakePanes.AddPanelTabs(Panel);
        PanelView.Model = Panel;
        Arrangement = new PaneArrangement(Activities, secondary, Panel);
        ActivityBarView.Arrangement = Arrangement;
        PrimarySideBarView.Arrangement = Arrangement;
        SecondarySideBarView.Arrangement = Arrangement;
        PanelView.Arrangement = Arrangement;
        // M4: panes and activity icons are dragged in the layout.
        Layout.Arrangement = Arrangement;
        Machine = new FakeMachine();
        Emulator = new FakeEmulator(Machine);
        // The fake machine completes a frame every 20 milliseconds while it runs.
        _clock = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(FakeMachine.FrameMilliseconds) };
        _clock.Tick += (_, _) => Machine.Tick();
        Machine.StateChanged += (_, _) => _clock.IsEnabled = Machine.State == FakeMachineState.Running;
        StatusBarModel = new StatusBarModel(Documents);
        FakeStatusItems.AddTo(StatusBarModel, Machine);
        StatusBarView.Model = StatusBarModel;
        // EM1: the emulator is always open, the first tab; Welcome is in front at start.
        Documents.Open(Emulator.Document);
        FakeDocuments.OpenWelcome();
    }

    /// <summary>The main content area's regions and documents (C1, C6).</summary>
    internal DocumentArea Documents { get; }

    /// <summary>The fake machine the toolbar's controls act on (step 20).</summary>
    internal FakeMachine Machine { get; }

    /// <summary>The fake emulator, whose document is always open (EM1).</summary>
    internal FakeEmulator Emulator { get; }

    /// <summary>
    /// Brings the emulator's tab to the front, in its region, which becomes active (C3), and gives
    /// the emulator the keyboard focus (EM9).
    /// </summary>
    internal void FocusEmulator()
    {
        Documents.Open(Emulator.Document);
        // After the next layout pass, when the emulator is in the window.
        Dispatcher.UIThread.Post(() => Emulator.Focus(), DispatcherPriority.Loaded);
    }

    /// <summary>
    /// Puts the machine's controls on the toolbar (EM4): a button for each command, showing a
    /// symbol for it until the icon set arrives, with the command's name as the tooltip.
    /// </summary>
    internal void BindToolbar(IEnumerable<Command> commands)
    {
        foreach (var command in commands)
        {
            var button = new Button { Classes = { "toolbarButton" }, Command = command, Content = ToolbarSymbol(command.Id) };
            ToolTip.SetTip(button, command.Name);
            command.NameChanged += (_, _) =>
            {
                ToolTip.SetTip(button, command.Name);
                button.Content = ToolbarSymbol(command.Id);
            };
            MachineControls.Children.Add(button);
        }

        string ToolbarSymbol(string id) => id switch
        {
            CommandIds.MachineRun => "▶",
            CommandIds.MachineDebug => "▷",
            CommandIds.MachinePause => "‖",
            CommandIds.MachineStop => "■",
            CommandIds.MachineRestart => "↻",
            CommandIds.StepInto => "↓",
            CommandIds.StepOver => "↷",
            CommandIds.StepOut => "↑",
            _ => "·",
        };
    }

    /// <summary>The status bar's items, and which are hidden (B2).</summary>
    internal StatusBarModel StatusBarModel { get; }

    /// <summary>The files open in the fake code editor (step 15).</summary>
    internal CodeFiles CodeFiles { get; }

    /// <summary>
    /// Asks what to do with a file's unsaved changes before it closes; the tests replace it.
    /// </summary>
    internal Func<string, Task<SaveChoice>>? AskToSaveOverride { get; set; }

    /// <summary>File › Open File...: picks files and opens them in the fake code editor.</summary>
    internal async Task OpenFileAsync()
    {
        var files = await StorageProvider.OpenFilePickerAsync(new FilePickerOpenOptions { Title = "Open File", AllowMultiple = true });
        foreach (var file in files)
        {
            if (file.TryGetLocalPath() is { } path)
            {
                await CodeFiles.OpenAsync(path);
            }
        }
    }

    private Task<SaveChoice> AskToSave(string fileName) =>
        AskToSaveOverride is { } ask ? ask(fileName) : new SaveChangesWindow(fileName).ShowDialog<SaveChoice>(this);

    /// <summary>The fake documents, until the real ones come.</summary>
    internal FakeDocuments FakeDocuments { get; }

    /// <summary>Where every pane is: hiding, showing and Reset Layout (P5, P6).</summary>
    internal PaneArrangement Arrangement { get; }

    /// <summary>The panel's tabs, and the one it shows (P3).</summary>
    internal PanelModel Panel { get; }

    /// <summary>The activities of the activity bar, and the one the primary side bar shows (P2).</summary>
    internal ActivityBarModel Activities { get; }

    /// <summary>The in-window menu bar, or <see langword="null"/> when macOS shows the menus.</summary>
    internal Menu? MenuBar { get; private set; }

    /// <summary>Shows <paramref name="menuBar"/> at the top of the window, above the toolbar (B3).</summary>
    internal void ShowMenuBar(Menu menuBar)
    {
        // The name is for the style in the AXAML; code finds the bar through MenuBar.
        menuBar.Name = "MenuBar";
        MenuBar = menuBar;
        DockPanel.SetDock(menuBar, Dock.Top);
        Frame.Children.Insert(0, menuBar);
    }

    /// <summary>The layout of the side bars, the main content area and the panel (L1-L9).</summary>
    internal WindowLayout WindowLayout => Layout.Layout;

    /// <summary>Whether the toolbar is shown (View › Toolbar).</summary>
    internal bool IsToolbarVisible
    {
        get => Toolbar.IsVisible;
        set => Toolbar.IsVisible = value;
    }

    /// <summary>Whether the status bar is shown (View › Status Bar).</summary>
    internal bool IsStatusBarVisible
    {
        get => StatusBar.IsVisible;
        set => StatusBar.IsVisible = value;
    }

    /// <summary>
    /// Gives the panel's buttons their commands: each shows a symbol for what its command will do,
    /// with the command's name as the tooltip, until the icon set arrives.
    /// </summary>
    internal void BindPanelCommands(Command position, Command maximize)
    {
        Bind(PanelPositionButton, position);
        Bind(PanelMaximizeButton, maximize);

        static void Bind(Button button, Command command)
        {
            button.Command = command;
            Show();
            command.NameChanged += (_, _) => Show();

            void Show()
            {
                ToolTip.SetTip(button, command.Name);
                button.Content = command.Name switch
                {
                    "Maximize Panel" => "▲",
                    "Restore Panel" => "▼",
                    "Move Panel Above" => "↑",
                    _ => "↓",
                };
            }
        }
    }

    /// <summary>Fills the screen, or goes back to the state the window had before.</summary>
    internal void ToggleFullScreen()
    {
        if (WindowState == WindowState.FullScreen)
        {
            WindowState = _stateBeforeFullScreen;
        }
        else
        {
            _stateBeforeFullScreen = WindowState;
            WindowState = WindowState.FullScreen;
        }
    }
}

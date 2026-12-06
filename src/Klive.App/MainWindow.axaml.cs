using Avalonia.Controls;

namespace Klive.App;

/// <summary>The IDE's main window. The UI shell plan fills it step by step.</summary>
public partial class MainWindow : Window
{
    private WindowState _stateBeforeFullScreen = WindowState.Normal;

    public MainWindow() => InitializeComponent();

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

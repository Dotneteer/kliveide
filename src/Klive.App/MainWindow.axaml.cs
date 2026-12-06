using Avalonia.Controls;

namespace Klive.App;

/// <summary>The IDE's main window. The UI shell plan fills it step by step.</summary>
public partial class MainWindow : Window
{
    private WindowState _stateBeforeFullScreen = WindowState.Normal;

    public MainWindow() => InitializeComponent();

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

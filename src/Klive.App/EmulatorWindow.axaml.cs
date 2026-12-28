using Avalonia;
using Avalonia.Animation;
using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Interactivity;
using Avalonia.Media.Transformation;
using Klive.Emulation.Machines.ZxSpectrum48;
using Klive.Layout;
using Klive.Shell.Machines;
using Klive.Theming;

namespace Klive.App;

/// <summary>
/// The emulator's own window (UI shell plan, EM2, EM3, EM5-EM7): the emulator alone, with a toolbar
/// of the machine's controls and no menu, never smaller than 720 × 480. In full screen only the
/// machine's picture shows (<see cref="Emulator.PictureOnly"/>); the toolbar slides in over it
/// while the mouse is within the toolbar's height of the top edge, and Esc leaves full screen. Closing the window puts the
/// emulator back among the main window's tabs (<see cref="DocumentWindows.PutBack"/>).
/// </summary>
public partial class EmulatorWindow : Window
{
    private bool _closing;
    private bool _toolbarShown = true;

    /// <summary>For the AXAML previewer only.</summary>
    public EmulatorWindow()
        : this(new DocumentWindows(new DocumentArea()), new Emulator(new MachineController(new ZxSpectrum48Machine(), _ => { })))
    {
    }

    /// <summary>The window of <paramref name="emulator"/>, popped out alone from <paramref name="windows"/>.</summary>
    public EmulatorWindow(DocumentWindows windows, Emulator emulator)
    {
        ArgumentNullException.ThrowIfNull(windows);
        ArgumentNullException.ThrowIfNull(emulator);
        InitializeComponent();
        Windows = windows;
        Emulator = emulator;
        Stage.Content = emulator;
        emulator.InOwnWindow = true;
        AddHandler(PointerMovedEvent, (_, e) => FollowPointer(e.GetPosition(this)), RoutingStrategies.Tunnel, handledEventsToo: true);
        // EM7: Esc leaves full screen before the machine gets it.
        AddHandler(KeyDownEvent, (_, e) =>
        {
            if (e.Key == Key.Escape && WindowState == WindowState.FullScreen)
            {
                ToggleFullScreen();
                e.Handled = true;
            }
        }, RoutingStrategies.Tunnel);
    }

    /// <summary>Every window's documents.</summary>
    internal DocumentWindows Windows { get; }

    /// <summary>The emulator it shows.</summary>
    internal Emulator Emulator { get; }

    /// <summary>Whether the toolbar shows: always, except in full screen while the mouse is away from the top edge.</summary>
    internal bool IsToolbarShown => _toolbarShown;

    /// <summary>Fills the screen, or goes back to the state the window had before (EM7).</summary>
    internal void ToggleFullScreen() => FullScreen.Toggle(this);

    /// <summary>Lets go of the emulator, which goes back among the tabs, and closes, if not closing already.</summary>
    internal void LetGo()
    {
        Emulator.PictureOnly = false;
        Emulator.InOwnWindow = false;
        Stage.Content = null;
        if (!_closing)
        {
            _closing = true;
            Close();
        }
    }

    /// <inheritdoc/>
    protected override void OnClosing(WindowClosingEventArgs e)
    {
        base.OnClosing(e);
        if (_closing || e.Cancel || e.CloseReason == WindowCloseReason.ApplicationShutdown)
        {
            return;
        }

        // EM2: the emulator cannot be closed (EM1): it goes back.
        _closing = true;
        Windows.PutBack();
    }

    /// <inheritdoc/>
    protected override void OnPropertyChanged(AvaloniaPropertyChangedEventArgs change)
    {
        base.OnPropertyChanged(change);
        if (change.Property == WindowStateProperty)
        {
            var full = WindowState == WindowState.FullScreen;
            Emulator.PictureOnly = full;
            // The picture takes the toolbar's row too; the toolbar lies over it.
            Grid.SetRow(Stage, full ? 0 : 1);
            Grid.SetRowSpan(Stage, full ? 2 : 1);
            if (Toolbar.Transitions is null && this.TryFindResource(TokenKeys.DurationBase, out var duration) && duration is TimeSpan time)
            {
                Toolbar.Transitions = [new TransformOperationsTransition { Property = RenderTransformProperty, Duration = time }];
            }

            ShowToolbar(!full);
        }
    }

    // EM7: in full screen the toolbar slides in near the top edge and away once the mouse leaves
    // its height. Not only at the very edge: macOS's menu bar takes the mouse there.
    private void FollowPointer(Point point)
    {
        if (WindowState == WindowState.FullScreen && point.Y <= Toolbar.Bounds.Height != _toolbarShown)
        {
            ShowToolbar(!_toolbarShown);
        }
    }

    private void ShowToolbar(bool show)
    {
        _toolbarShown = show;
        Toolbar.RenderTransform = show
            ? TransformOperations.Identity
            : TransformOperations.Parse($"translateY({-Toolbar.Bounds.Height}px)");
        Toolbar.IsHitTestVisible = show;
    }
}

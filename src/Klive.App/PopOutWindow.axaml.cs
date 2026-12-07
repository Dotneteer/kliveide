using Avalonia.Controls;
using Klive.Layout;

namespace Klive.App;

/// <summary>
/// A pop-out window (UI shell plan, W1): a document area of its own, with regions and tab rows,
/// and no menu; the tab rows show the documents' commands (B4). Its title is the active
/// document's name. Closing it closes its documents, asking about unsaved ones first (W3).
/// </summary>
public partial class PopOutWindow : Window
{
    private bool _closing;

    /// <summary>For the AXAML previewer only.</summary>
    public PopOutWindow()
        : this(new DocumentWindows(new DocumentArea()), new DocumentArea())
    {
    }

    /// <summary>A window showing <paramref name="area"/>, one of <paramref name="windows"/>' pop-out areas.</summary>
    public PopOutWindow(DocumentWindows windows, DocumentArea area)
    {
        ArgumentNullException.ThrowIfNull(windows);
        ArgumentNullException.ThrowIfNull(area);
        InitializeComponent();
        Windows = windows;
        Area = area;
        DocumentAreaView.Area = area;
        area.DocumentsChanged += (_, _) => UpdateTitle();
        area.Changed += (_, _) => UpdateTitle();
        UpdateTitle();
        Activated += (_, _) => windows.Activate(area);
    }

    /// <summary>Every window's documents.</summary>
    internal DocumentWindows Windows { get; }

    /// <summary>The documents this window shows.</summary>
    internal DocumentArea Area { get; }

    /// <summary>Closes the window without asking: its area is gone.</summary>
    internal void CloseGone()
    {
        _closing = true;
        Close();
    }

    /// <inheritdoc/>
    protected override void OnClosing(WindowClosingEventArgs e)
    {
        base.OnClosing(e);
        // The app quitting closes every window at once, its documents too, as it does the main window's.
        if (_closing || e.CloseReason == WindowCloseReason.ApplicationShutdown)
        {
            return;
        }

        // W3: the documents close first, asking about unsaved ones; the area going closes the window.
        e.Cancel = true;
        _ = Windows.CloseAsync(Area);
    }

    /// <summary>Fills the screen, or goes back to the state the window had before (W4).</summary>
    internal void ToggleFullScreen() => FullScreen.Toggle(this);

    private void UpdateTitle() => Title = Area.ActiveDocument?.Name ?? "Klive IDE";
}

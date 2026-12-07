using System.Text.Json.Serialization;

namespace Klive.Layout;

// The layout as the settings save it (UI shell plan, S1, S2): plain records, so the settings file
// can be written and read without the models. Each part carries a version; a part of another
// version is not used, and the default layout stands instead.

/// <summary>A window's place on the screen and its size; whether it was maximized.</summary>
public sealed record SavedWindow
{
    /// <summary>The left edge, in screen pixels.</summary>
    public int X { get; init; }

    /// <summary>The top edge, in screen pixels.</summary>
    public int Y { get; init; }

    /// <summary>The width, in device-independent pixels.</summary>
    public double Width { get; init; }

    /// <summary>The height, in device-independent pixels.</summary>
    public double Height { get; init; }

    /// <summary>Whether the window was maximized; it comes back maximized, with the size it had before.</summary>
    public bool IsMaximized { get; init; }
}

/// <summary>A side bar's or the panel's size and whether it shows (L2-L8).</summary>
public sealed record SavedPart
{
    /// <summary>Its width, or the panel's height, in pixels.</summary>
    public double Size { get; init; }

    /// <summary>Whether it shows.</summary>
    public bool IsVisible { get; init; }
}

/// <summary>The side bars and the panel (<see cref="WindowLayout"/>).</summary>
public sealed record SavedLayoutParts
{
    /// <summary>The primary side bar.</summary>
    public SavedPart PrimarySideBar { get; init; } = new();

    /// <summary>The secondary side bar.</summary>
    public SavedPart SecondarySideBar { get; init; } = new();

    /// <summary>The panel.</summary>
    public SavedPart Panel { get; init; } = new();

    /// <summary>Whether the panel is above the main content area or below it (L9).</summary>
    public PanelPosition PanelPosition { get; init; } = PanelPosition.Below;

    /// <summary>The primary side bar's side, with the activity bar (L3).</summary>
    public Side PrimarySide { get; init; } = Side.Left;

    /// <summary>Whether the panel is maximized (L9).</summary>
    public bool IsPanelMaximized { get; init; }
}

/// <summary>A pane in its place: its id, whether it is expanded, and its share of the place.</summary>
public sealed record SavedPane
{
    /// <summary>The pane's id.</summary>
    public string Id { get; init; } = "";

    /// <summary>Whether it is expanded; a side bar's pane can be collapsed (P4).</summary>
    public bool IsExpanded { get; init; } = true;

    /// <summary>Its share of the place, against the other panes'.</summary>
    public double Weight { get; init; } = 1;
}

/// <summary>An activity of the activity bar and its panes (P2); one made from a pane keeps its name and icon (M7).</summary>
public sealed record SavedActivity
{
    /// <summary>The activity's id.</summary>
    public string Id { get; init; } = "";

    /// <summary>Its name.</summary>
    public string Name { get; init; } = "";

    /// <summary>Its icon.</summary>
    public string Icon { get; init; } = "";

    /// <summary>Its panes, top to bottom.</summary>
    public IReadOnlyList<SavedPane> Panes { get; init; } = [];
}

/// <summary>A panel tab and its panes (P3); one made from a pane has no name of its own (M7).</summary>
public sealed record SavedPanelTab
{
    /// <summary>The tab's id.</summary>
    public string Id { get; init; } = "";

    /// <summary>Its own name; <see langword="null"/> for one named after its first pane.</summary>
    public string? Name { get; init; }

    /// <summary>Its panes, left to right.</summary>
    public IReadOnlyList<SavedPane> Panes { get; init; } = [];
}

/// <summary>
/// Where every pane is (<see cref="PaneArrangement"/>): the activities in the bar's order, the
/// secondary side bar's panes and the panel's tabs; a pane in none of them is hidden.
/// </summary>
public sealed record SavedPanes
{
    /// <summary>The activities, in the bar's order.</summary>
    public IReadOnlyList<SavedActivity> Activities { get; init; } = [];

    /// <summary>The id of the activity the primary side bar shows.</summary>
    public string? SelectedActivity { get; init; }

    /// <summary>The secondary side bar's panes.</summary>
    public IReadOnlyList<SavedPane> SecondaryPanes { get; init; } = [];

    /// <summary>The panel's tabs, in the tab row's order.</summary>
    public IReadOnlyList<SavedPanelTab> PanelTabs { get; init; } = [];

    /// <summary>The id of the tab the panel shows.</summary>
    public string? SelectedPanelTab { get; init; }
}

/// <summary>
/// The part of the layout that is the same for every project (S2): the main window, the side bars
/// and the panel, and where every pane is.
/// </summary>
public sealed record SavedShell
{
    /// <summary>The version of this part's format.</summary>
    public const int CurrentVersion = 1;

    /// <summary>The version the part was written in; another version than <see cref="CurrentVersion"/> is not used.</summary>
    [JsonRequired]
    public int Version { get; init; } = CurrentVersion;

    /// <summary>The main window's place and size.</summary>
    public SavedWindow? MainWindow { get; init; }

    /// <summary>The side bars and the panel.</summary>
    public SavedLayoutParts Parts { get; init; } = new();

    /// <summary>Where every pane is.</summary>
    public SavedPanes Panes { get; init; } = new();
}

/// <summary>An open document: its id, whether its tab is temporary (C5), and its own state, such as a code editor's caret.</summary>
public sealed record SavedDocument
{
    /// <summary>The document's id.</summary>
    public string Id { get; init; } = "";

    /// <summary>Whether its tab is temporary (C5).</summary>
    public bool IsTemporary { get; init; }

    /// <summary>What the document keeps of itself (<see cref="Document.SaveState"/>); <see langword="null"/> for nothing.</summary>
    public string? State { get; init; }
}

/// <summary>
/// A node of a document area's tree (C1): a split, with <see cref="Children"/> side by side or
/// above each other, or a region, with its <see cref="Documents"/>.
/// </summary>
public sealed record SavedRegionNode
{
    /// <summary>Its share of its split, against its siblings'.</summary>
    public double Weight { get; init; } = 1;

    /// <summary>For a split: whether its children are side by side.</summary>
    public bool IsRow { get; init; }

    /// <summary>For a split: its children; <see langword="null"/> for a region.</summary>
    public IReadOnlyList<SavedRegionNode>? Children { get; init; }

    /// <summary>For a region: its documents, in the tab row's order.</summary>
    public IReadOnlyList<SavedDocument> Documents { get; init; } = [];

    /// <summary>For a region: the id of its active document.</summary>
    public string? Active { get; init; }

    /// <summary>For a region: whether it is the area's active region (C6).</summary>
    public bool IsActiveRegion { get; init; }
}

/// <summary>A pop-out window (W1): its place and size, and its regions.</summary>
public sealed record SavedPopOut
{
    /// <summary>The window's place and size.</summary>
    public SavedWindow? Window { get; init; }

    /// <summary>Its regions.</summary>
    public SavedRegionNode Root { get; init; } = new();
}

/// <summary>
/// The part of the layout that names the project's files (S2): the main window's regions and
/// documents, the pop-out windows with theirs, and the emulator's own window, if it was out.
/// </summary>
public sealed record SavedDocuments
{
    /// <summary>The version of this part's format.</summary>
    public const int CurrentVersion = 1;

    /// <summary>The version the part was written in; another version than <see cref="CurrentVersion"/> is not used.</summary>
    [JsonRequired]
    public int Version { get; init; } = CurrentVersion;

    /// <summary>The main window's regions.</summary>
    public SavedRegionNode Main { get; init; } = new();

    /// <summary>The pop-out windows, in the order they opened.</summary>
    public IReadOnlyList<SavedPopOut> PopOuts { get; init; } = [];

    /// <summary>The emulator's own window, when the emulator was popped out (EM2); <see langword="null"/> otherwise.</summary>
    public SavedWindow? EmulatorWindow { get; init; }
}

namespace Klive.Layout;

/// <summary>A side of the window.</summary>
public enum Side
{
    /// <summary>The left side.</summary>
    Left,

    /// <summary>The right side.</summary>
    Right,
}

/// <summary>Where the panel sits in the middle column (rule L9).</summary>
public enum PanelPosition
{
    /// <summary>Below the main content area, the default.</summary>
    Below,

    /// <summary>Above the main content area.</summary>
    Above,
}

/// <summary>The parts of the layout that can be shown, hidden and resized with a splitter (L6, L8).</summary>
public enum LayoutPart
{
    /// <summary>The side bar the activity bar selects for, on the left by default.</summary>
    PrimarySideBar,

    /// <summary>The other side bar, on the right and hidden by default.</summary>
    SecondarySideBar,

    /// <summary>The panel in the middle column, below the main content area by default.</summary>
    Panel,
}

/// <summary>A column of the window, between the toolbar and the status bar (rules L1-L3).</summary>
public enum ColumnKind
{
    /// <summary>The activity bar, on the outer edge next to the primary side bar.</summary>
    ActivityBar,

    /// <summary>The primary side bar.</summary>
    PrimarySideBar,

    /// <summary>The middle column: the main content area and the panel.</summary>
    Middle,

    /// <summary>The secondary side bar.</summary>
    SecondarySideBar,
}

/// <summary>A row of the middle column.</summary>
public enum RowKind
{
    /// <summary>The main content area, with the documents.</summary>
    MainContent,

    /// <summary>The panel.</summary>
    Panel,
}

/// <summary>A shown column and its width.</summary>
/// <param name="Kind">Which column.</param>
/// <param name="Width">Its width in logical pixels.</param>
public readonly record struct LayoutColumn(ColumnKind Kind, double Width);

/// <summary>A shown row of the middle column and its height.</summary>
/// <param name="Kind">Which row.</param>
/// <param name="Height">Its height in logical pixels.</param>
public readonly record struct LayoutRow(RowKind Kind, double Height);

/// <summary>The minimum sizes of rule L5, in logical pixels.</summary>
/// <param name="SideBarWidth">The narrowest a shown side bar gets.</param>
/// <param name="PanelHeight">The lowest a shown panel gets.</param>
/// <param name="MainContentWidth">The narrowest the main content area gets.</param>
/// <param name="MainContentHeight">The lowest the main content area gets, unless the panel is maximized.</param>
public sealed record LayoutMinimums(
    double SideBarWidth = 128,
    double PanelHeight = 128,
    double MainContentWidth = 128,
    double MainContentHeight = 128)
{
    /// <summary>The minimums of rule L5.</summary>
    public static LayoutMinimums Default { get; } = new();
}

namespace Klive.Layout;

/// <summary>Where a dragged pane is dropped (rule M4's pane rows).</summary>
public abstract record PaneDrop;

/// <summary>
/// Into a side bar's panes, before the pane at <paramref name="Index"/> (or after the last): the
/// selected activity's group or the secondary side bar's. Its own group reorders it; the other
/// side bar's moves it there.
/// </summary>
/// <param name="Group">The panes it joins.</param>
/// <param name="Index">Where it goes among them, counted before it leaves its place.</param>
public sealed record DropInGroup(PaneGroup Group, int Index) : PaneDrop;

/// <summary>Onto the activity bar's empty space: a new activity holding only the pane (M7).</summary>
public sealed record DropOnActivityBar : PaneDrop;

/// <summary>Onto an activity's icon: the pane joins that activity, at its end.</summary>
/// <param name="Activity">The activity.</param>
public sealed record DropOnActivity(Activity Activity) : PaneDrop;

/// <summary>Onto the panel's tab row, before the tab at <paramref name="Index"/>: a new panel tab holding only the pane (M7).</summary>
/// <param name="Index">Where the new tab goes, counted before the pane leaves its place.</param>
public sealed record DropOnPanelTabRow(int Index) : PaneDrop;

/// <summary>
/// Into a panel tab, before the pane at <paramref name="Index"/> (or after the last): its own tab
/// reorders it; another one takes it beside its panes.
/// </summary>
/// <param name="Tab">The tab.</param>
/// <param name="Index">Where it goes among the tab's panes, counted before it leaves its place.</param>
public sealed record DropInPanelTab(PanelTab Tab, int Index) : PaneDrop;

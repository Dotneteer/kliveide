namespace Klive.Layout;

/// <summary>
/// Where every pane is (rules P5, P6): in an activity, in the secondary side bar, in a panel tab,
/// or hidden. It records the built-in arrangement when it is created. Hiding takes a pane out of
/// its place, and an activity or panel tab left empty disappears (M8); showing puts a pane back
/// where it started; <see cref="Reset"/> puts every pane back and shows them all.
/// </summary>
public sealed class PaneArrangement
{
    private readonly List<Activity> _activities;
    private readonly Dictionary<Activity, (Pane Pane, bool IsExpanded)[]> _activityPanes;
    private readonly (Pane Pane, bool IsExpanded)[] _secondaryPanes;
    private readonly List<PanelTab> _tabs;
    private readonly Dictionary<PanelTab, Pane[]> _tabPanes;

    /// <summary>Records the built-in arrangement of the panes in these places.</summary>
    public PaneArrangement(ActivityBarModel activities, PaneGroup secondary, PanelModel panel)
    {
        ArgumentNullException.ThrowIfNull(activities);
        ArgumentNullException.ThrowIfNull(secondary);
        ArgumentNullException.ThrowIfNull(panel);
        Activities = activities;
        Secondary = secondary;
        Panel = panel;
        _activities = [.. activities.Activities];
        _activityPanes = _activities.ToDictionary(a => a, a => a.Panes.Panes.Select(p => (p, p.IsExpanded)).ToArray());
        _secondaryPanes = [.. secondary.Panes.Select(p => (p, p.IsExpanded))];
        _tabs = [.. panel.Tabs];
        _tabPanes = _tabs.ToDictionary(t => t, t => t.Panes.ToArray());
        All =
        [
            .. _activityPanes.Values.SelectMany(panes => panes.Select(p => p.Pane)),
            .. _secondaryPanes.Select(p => p.Pane),
            .. _tabPanes.Values.SelectMany(panes => panes),
        ];
    }

    /// <summary>Raised after a pane was hidden or shown, or the layout reset.</summary>
    public event EventHandler? Changed;

    /// <summary>The activity bar.</summary>
    public ActivityBarModel Activities { get; }

    /// <summary>The secondary side bar's panes.</summary>
    public PaneGroup Secondary { get; }

    /// <summary>The panel.</summary>
    public PanelModel Panel { get; }

    /// <summary>Every built-in pane, in the built-in order: the activities', the secondary side bar's, the panel's.</summary>
    public IReadOnlyList<Pane> All { get; }

    /// <summary>
    /// Where <paramref name="pane"/> is now: its <see cref="Activity"/>, the secondary side bar's
    /// <see cref="PaneGroup"/> or its <see cref="PanelTab"/>; <see langword="null"/> when hidden.
    /// </summary>
    public object? PlaceOf(Pane pane) =>
        (object?)Activities.Activities.FirstOrDefault(a => a.Panes.Panes.Contains(pane))
        ?? (Secondary.Panes.Contains(pane) ? (object)Secondary : null)
        ?? Panel.Tabs.FirstOrDefault(t => t.Panes.Contains(pane));

    /// <summary>Whether <paramref name="pane"/> is hidden.</summary>
    public bool IsHidden(Pane pane) => PlaceOf(pane) is null;

    /// <summary>The name of the place <paramref name="pane"/> starts in, for menus.</summary>
    public string HomeNameOf(Pane pane) =>
        _activityPanes.FirstOrDefault(e => e.Value.Any(p => p.Pane == pane)).Key?.Name
        ?? (_secondaryPanes.Any(p => p.Pane == pane) ? "Secondary Side Bar" : "Panel");

    /// <summary>Hides <paramref name="pane"/> (P5). An activity or panel tab left empty disappears (M8).</summary>
    public void Hide(Pane pane)
    {
        switch (PlaceOf(pane))
        {
            case Activity activity:
                activity.Panes.Remove(pane);
                if (activity.Panes.Panes.Count == 0)
                {
                    Activities.Remove(activity);
                }

                break;
            case PaneGroup group:
                group.Remove(pane);
                break;
            case PanelTab tab:
                if (!tab.Remove(pane))
                {
                    // Its last pane: the tab goes, and keeps the pane for when it comes back.
                    Panel.Remove(tab);
                }

                break;
            default:
                return;
        }

        Changed?.Invoke(this, EventArgs.Empty);
    }

    /// <summary>
    /// Shows a hidden built-in <paramref name="pane"/> where it started (P5), bringing its activity
    /// or panel tab back if it had gone.
    /// </summary>
    public void Show(Pane pane)
    {
        if (!IsHidden(pane) || !All.Contains(pane))
        {
            return;
        }

        if (_activityPanes.FirstOrDefault(e => e.Value.Any(p => p.Pane == pane)).Key is { } activity)
        {
            if (!Activities.Activities.Contains(activity))
            {
                activity.Panes.SetPanes([]);
                Activities.Insert(IndexAmong(_activities, activity, Activities.Activities), activity);
            }

            activity.Panes.Insert(IndexAmong(_activityPanes[activity].Select(p => p.Pane).ToList(), pane, activity.Panes.Panes), pane);
        }
        else if (_secondaryPanes.Any(p => p.Pane == pane))
        {
            Secondary.Insert(IndexAmong(_secondaryPanes.Select(p => p.Pane).ToList(), pane, Secondary.Panes), pane);
        }
        else
        {
            var tab = _tabPanes.First(e => e.Value.Contains(pane)).Key;
            if (!Panel.Tabs.Contains(tab))
            {
                tab.SetPanes([pane]);
                Panel.Insert(IndexAmong(_tabs, tab, Panel.Tabs), tab);
            }
            else
            {
                tab.Insert(IndexAmong(_tabPanes[tab].ToList(), pane, tab.Panes), pane);
            }
        }

        Changed?.Invoke(this, EventArgs.Empty);
    }

    /// <summary>Hides a shown pane, and shows a hidden one.</summary>
    public void Toggle(Pane pane)
    {
        if (IsHidden(pane))
        {
            Show(pane);
        }
        else
        {
            Hide(pane);
        }
    }

    /// <summary>
    /// Reset Layout (P5): every built-in pane back where it started, shown and expanded as it was;
    /// every built-in activity and panel tab back in its place.
    /// </summary>
    public void Reset()
    {
        foreach (var (activity, panes) in _activityPanes)
        {
            activity.Panes.SetPanes(panes);
        }

        Activities.SetActivities(_activities);
        Secondary.SetPanes(_secondaryPanes);
        foreach (var (tab, panes) in _tabPanes)
        {
            tab.SetPanes(panes);
        }

        Panel.SetTabs(_tabs);
        Changed?.Invoke(this, EventArgs.Empty);
    }

    /// <summary>
    /// Where <paramref name="item"/> goes among <paramref name="present"/>: after the items that
    /// come before it in the built-in <paramref name="order"/> and are present.
    /// </summary>
    private static int IndexAmong<T>(IReadOnlyList<T> order, T item, IReadOnlyList<T> present) =>
        order.TakeWhile(each => !EqualityComparer<T>.Default.Equals(each, item)).Count(present.Contains);
}

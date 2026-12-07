namespace Klive.Layout;

/// <summary>
/// Where every pane is (rules P5, P6): in an activity, in the secondary side bar, in a panel tab,
/// or hidden. It records the built-in arrangement when it is created. Hiding takes a pane out of
/// its place; a built-in activity or panel tab left empty stays, and a pane can be dropped back
/// into it, while one made from a pane disappears (M8); showing puts a pane back
/// where it started; <see cref="Reset"/> puts every pane back and shows them all. A dragged pane
/// moves with <see cref="Drop"/> (M4), within the limits of M6.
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

    /// <summary>
    /// Hides <paramref name="pane"/> (P5). A made activity or panel tab left empty disappears; a
    /// built-in one stays (M8).
    /// </summary>
    public void Hide(Pane pane)
    {
        if (PlaceOf(pane) is not { } place)
        {
            return;
        }

        TakeOut(pane, place);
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
    /// Whether <paramref name="pane"/> can be dropped at <paramref name="drop"/> (M4, M6): it is
    /// shown, the target has room for it, and the move changes something. A pane alone in an
    /// activity or panel tab made from a pane cannot make a new one; a lone pane cannot reorder.
    /// </summary>
    public bool CanDrop(Pane pane, PaneDrop drop)
    {
        ArgumentNullException.ThrowIfNull(pane);
        ArgumentNullException.ThrowIfNull(drop);
        var place = PlaceOf(pane);
        if (place is null)
        {
            return false;
        }

        var alone = place switch
        {
            Activity activity => activity.Panes.Panes.Count == 1,
            PaneGroup group => group.Panes.Count == 1,
            PanelTab tab => tab.Panes.Count == 1,
            _ => false,
        };
        return drop switch
        {
            DropInGroup into when GroupsOnShow().Contains(into.Group) =>
                GroupOf(place) == into.Group ? !alone : !into.Group.IsFull,
            // A made activity would go and come back as it was; a built-in one stays, empty.
            DropOnActivityBar => !(place is Activity made && alone && !IsBuiltIn(made)),
            DropOnActivity onto => Activities.Activities.Contains(onto.Activity) && onto.Activity != place && !onto.Activity.Panes.IsFull,
            DropOnPanelTabRow => !(place is PanelTab made && alone && !IsBuiltIn(made)),
            DropInPanelTab into when Panel.Tabs.Contains(into.Tab) => into.Tab == place ? !alone : !into.Tab.IsFull,
            _ => false,
        };
    }

    /// <summary>
    /// Moves <paramref name="pane"/> to <paramref name="drop"/>, if <see cref="CanDrop"/> allows
    /// (M4). A made activity or panel tab it leaves empty disappears; a built-in one stays (M8); one it makes takes its name
    /// and icon (M7). The activity or panel tab it lands in is shown. Its commands go with it (K2).
    /// </summary>
    /// <returns>Whether it moved.</returns>
    public bool Drop(Pane pane, PaneDrop drop)
    {
        if (!CanDrop(pane, drop))
        {
            return false;
        }

        // Indexes count the pane where it is, so they shift once it has left a place before them.
        var from = PlaceOf(pane);
        var index = drop switch
        {
            DropInGroup into when GroupOf(from) == into.Group => Shifted(into.Group.Panes.ToList().IndexOf(pane), into.Index),
            DropInPanelTab into when into.Tab == from => Shifted(into.Tab.Panes.ToList().IndexOf(pane), into.Index),
            DropInGroup into => into.Index,
            DropInPanelTab into => into.Index,
            DropOnPanelTabRow row => row.Index,
            _ => 0,
        };
        TakeOut(pane, from!);
        pane.Weight = 1;
        switch (drop)
        {
            case DropInGroup into:
                into.Group.Insert(index, pane);
                break;
            case DropOnActivityBar:
                var made = new Activity(FreeId(pane.Id, Activities.Activities.Select(a => a.Id)), pane.Name, pane.Icon);
                made.Panes.Add(pane);
                Activities.Insert(Activities.Activities.Count, made);
                Activities.Show(made);
                break;
            case DropOnActivity onto:
                onto.Activity.Panes.Add(pane);
                Activities.Show(onto.Activity);
                break;
            case DropOnPanelTabRow:
                var tab = new PanelTab(FreeId(pane.Id, Panel.Tabs.Select(t => t.Id)), null, [pane]);
                Panel.Insert(index, tab);
                Panel.Select(tab);
                break;
            case DropInPanelTab into:
                into.Tab.Insert(index, pane);
                Panel.Select(into.Tab);
                break;
            default:
                break;
        }

        Changed?.Invoke(this, EventArgs.Empty);
        return true;

        static int Shifted(int at, int index) => at >= 0 && index > at ? index - 1 : index;
    }

    // The groups a pane can be dropped into: the shown activity's, and the secondary side bar's.
    private IEnumerable<PaneGroup> GroupsOnShow() =>
        [.. Activities.Activities.Select(a => a.Panes), Secondary];

    private static PaneGroup? GroupOf(object? place) => place switch
    {
        Activity activity => activity.Panes,
        PaneGroup group => group,
        _ => null,
    };

    /// <summary>
    /// Whether <paramref name="activity"/> is one of the activities the arrangement started with:
    /// it stays on the bar when its last pane leaves (M8).
    /// </summary>
    public bool IsBuiltIn(Activity activity) => _activities.Contains(activity);

    /// <summary>
    /// Whether <paramref name="tab"/> is one of the panel tabs the arrangement started with: it
    /// stays in the panel when its last pane leaves (M8).
    /// </summary>
    public bool IsBuiltIn(PanelTab tab) => _tabs.Contains(tab);

    // Takes the pane out of its place: a made activity or panel tab left empty goes, a built-in
    // one stays (M8).
    private void TakeOut(Pane pane, object place)
    {
        switch (place)
        {
            case Activity activity:
                activity.Panes.Remove(pane);
                if (activity.Panes.Panes.Count == 0 && !IsBuiltIn(activity))
                {
                    Activities.Remove(activity);
                }

                break;
            case PaneGroup group:
                group.Remove(pane);
                break;
            case PanelTab tab when IsBuiltIn(tab):
                tab.Empty(pane);
                break;
            case PanelTab tab when !tab.Remove(pane):
                // The last pane of a made tab: the tab goes.
                Panel.Remove(tab);
                break;
            default:
                break;
        }
    }

    // An id not taken yet, made from the pane's.
    private static string FreeId(string id, IEnumerable<string> taken)
    {
        var used = taken.ToHashSet();
        var free = $"{id}.moved";
        for (var n = 2; used.Contains(free); n++)
        {
            free = $"{id}.moved{n}";
        }

        return free;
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

    /// <summary>Where every pane is, as the settings save it (S1).</summary>
    public SavedPanes Save() => new()
    {
        Activities = [.. Activities.Activities.Select(a => new SavedActivity { Id = a.Id, Name = a.Name, Icon = a.Icon, Panes = Save(a.Panes.Panes) })],
        SelectedActivity = Activities.Selected?.Id,
        SecondaryPanes = Save(Secondary.Panes),
        PanelTabs = [.. Panel.Tabs.Select(t => new SavedPanelTab { Id = t.Id, Name = t.OwnName, Panes = Save(t.Panes) })],
        SelectedPanelTab = Panel.Selected?.Id,
    };

    /// <summary>
    /// Puts every pane where <paramref name="saved"/> says (S1): activities and panel tabs made
    /// from a pane come back with their names and icons, a built-in one the saved layout leaves out
    /// comes back empty at the end (M8), and a pane it names nowhere is hidden. A saved layout
    /// that names a pane the IDE does not have, names one twice, or breaks rule M6 changes nothing.
    /// </summary>
    /// <returns>Whether the layout was restored.</returns>
    public bool Restore(SavedPanes saved)
    {
        ArgumentNullException.ThrowIfNull(saved);
        var panes = All.ToDictionary(p => p.Id);
        var used = new HashSet<Pane>();
        var activities = new List<(Activity Activity, List<(Pane Pane, SavedPane Saved)> Panes)>();
        foreach (var each in saved.Activities)
        {
            var activity = _activities.FirstOrDefault(a => a.Id == each.Id)
                ?? (string.IsNullOrWhiteSpace(each.Id) || each.Panes.Count == 0 ? null : new Activity(each.Id, each.Name, each.Icon));
            if (activity is null || activities.Any(a => a.Activity.Id == each.Id)
                || Resolve(each.Panes, PaneGroup.MaxPanes) is not { } resolved)
            {
                return false;
            }

            activities.Add((activity, resolved));
        }

        if (Resolve(saved.SecondaryPanes, PaneGroup.MaxPanes) is not { } secondary)
        {
            return false;
        }

        var tabs = new List<(PanelTab Tab, List<(Pane Pane, SavedPane Saved)> Panes)>();
        foreach (var each in saved.PanelTabs)
        {
            var builtIn = _tabs.FirstOrDefault(t => t.Id == each.Id);
            if (tabs.Any(t => t.Tab.Id == each.Id) || Resolve(each.Panes, PanelTab.MaxPanes) is not { } resolved
                || (builtIn is null && (string.IsNullOrWhiteSpace(each.Id) || resolved.Count == 0)))
            {
                return false;
            }

            tabs.Add((builtIn ?? new PanelTab(each.Id, each.Name, resolved.Select(r => r.Pane)), resolved));
        }

        // M8: the built-in activities and tabs always stay; one left out comes back empty.
        activities.AddRange(_activities.Where(a => activities.All(r => r.Activity != a)).Select(a => (a, new List<(Pane, SavedPane)>())));
        tabs.AddRange(_tabs.Where(t => tabs.All(r => r.Tab != t)).Select(t => (t, new List<(Pane, SavedPane)>())));

        foreach (var (activity, list) in activities)
        {
            activity.Panes.SetPanes(list.Select(r => (r.Pane, r.Saved.IsExpanded)));
            Weigh(list);
        }

        Activities.SetActivities(activities.Select(a => a.Activity));
        if (Activities.Activities.FirstOrDefault(a => a.Id == saved.SelectedActivity) is { } selected)
        {
            Activities.Select(selected);
        }

        Secondary.SetPanes(secondary.Select(r => (r.Pane, r.Saved.IsExpanded)));
        Weigh(secondary);
        foreach (var (tab, list) in tabs)
        {
            tab.SetPanes(list.Select(r => r.Pane));
            Weigh(list);
        }

        Panel.SetTabs(tabs.Select(t => t.Tab));
        if (Panel.Tabs.FirstOrDefault(t => t.Id == saved.SelectedPanelTab) is { } tabShown)
        {
            Panel.Select(tabShown);
        }

        Changed?.Invoke(this, EventArgs.Empty);
        return true;

        // The panes of a place: known, each in one place only, at most max of them.
        List<(Pane Pane, SavedPane Saved)>? Resolve(IReadOnlyList<SavedPane> list, int max)
        {
            if (list.Count > max)
            {
                return null;
            }

            var result = new List<(Pane, SavedPane)>();
            foreach (var each in list)
            {
                if (!panes.TryGetValue(each.Id, out var pane) || !used.Add(pane))
                {
                    return null;
                }

                result.Add((pane, each));
            }

            return result;
        }

        static void Weigh(List<(Pane Pane, SavedPane Saved)> list)
        {
            foreach (var (pane, each) in list)
            {
                pane.Weight = double.IsFinite(each.Weight) && each.Weight > 0 ? each.Weight : 1;
            }
        }
    }

    private static List<SavedPane> Save(IEnumerable<Pane> panes) =>
        [.. panes.Select(p => new SavedPane { Id = p.Id, IsExpanded = p.IsExpanded, Weight = p.Weight })];

    /// <summary>
    /// Where <paramref name="item"/> goes among <paramref name="present"/>: after the items that
    /// come before it in the built-in <paramref name="order"/> and are present.
    /// </summary>
    private static int IndexAmong<T>(IReadOnlyList<T> order, T item, IReadOnlyList<T> present) =>
        order.TakeWhile(each => !EqualityComparer<T>.Default.Equals(each, item)).Count(present.Contains);
}

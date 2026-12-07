namespace Klive.Layout;

/// <summary>A named group of panes with an icon on the activity bar (rule P2).</summary>
/// <param name="id">The activity's unique id.</param>
/// <param name="name">Its name: the side bar's title and the icon's tooltip.</param>
/// <param name="icon">Its icon's name.</param>
public sealed class Activity(string id, string name, string icon)
{
    private int? _badge;

    /// <summary>Raised when the badge changes.</summary>
    public event EventHandler? Changed;

    /// <summary>The activity's unique id.</summary>
    public string Id { get; } = !string.IsNullOrWhiteSpace(id) ? id : throw new ArgumentException("An activity needs an id.", nameof(id));

    /// <summary>Its name: the side bar's title and the icon's tooltip.</summary>
    public string Name { get; } = name;

    /// <summary>Its icon's name.</summary>
    public string Icon { get; } = icon;

    /// <summary>Its panes, at most eight (M6).</summary>
    public PaneGroup Panes { get; } = new();

    /// <summary>The number on its icon, such as the number of breakpoints; none when <see langword="null"/>.</summary>
    public int? Badge
    {
        get => _badge;
        set
        {
            if (_badge != value)
            {
                _badge = value;
                Changed?.Invoke(this, EventArgs.Empty);
            }
        }
    }
}

/// <summary>
/// The activities of the activity bar and the one the primary side bar shows (rules P2, L8).
/// </summary>
/// <param name="layout">The layout whose primary side bar shows the selected activity.</param>
public sealed class ActivityBarModel(WindowLayout layout)
{
    private readonly List<Activity> _activities = [];

    /// <summary>Raised when an activity was added or another one selected.</summary>
    public event EventHandler? Changed;

    /// <summary>The layout whose primary side bar shows the selected activity.</summary>
    public WindowLayout Layout { get; } = layout;

    /// <summary>The activities, in the activity bar's order.</summary>
    public IReadOnlyList<Activity> Activities => _activities;

    /// <summary>The activity the primary side bar shows; the first one until another is selected.</summary>
    public Activity? Selected { get; private set; }

    /// <summary>Adds an activity at the end of the bar.</summary>
    public void Add(Activity activity)
    {
        ArgumentNullException.ThrowIfNull(activity);
        if (_activities.Any(a => a.Id == activity.Id))
        {
            throw new ArgumentException($"An activity with the id {activity.Id} is already on the bar.", nameof(activity));
        }

        _activities.Add(activity);
        Selected ??= activity;
        Changed?.Invoke(this, EventArgs.Empty);
    }

    /// <summary>
    /// What clicking an activity's icon does (P2, L8): shows that activity in the primary side bar,
    /// showing the side bar if needed. Clicking the icon of the activity already shown hides the
    /// side bar instead.
    /// </summary>
    public void Click(Activity activity)
    {
        if (!_activities.Contains(activity))
        {
            throw new ArgumentException("The activity is not on the bar.", nameof(activity));
        }

        if (activity == Selected && Layout.IsVisible(LayoutPart.PrimarySideBar))
        {
            Layout.SetVisible(LayoutPart.PrimarySideBar, false);
        }
        else
        {
            Selected = activity;
            Layout.SetVisible(LayoutPart.PrimarySideBar, true);
        }

        Changed?.Invoke(this, EventArgs.Empty);
    }

    /// <summary>
    /// Moves <paramref name="activity"/>'s icon before the icon at <paramref name="index"/>, counted
    /// before it moves, or after the last (P2).
    /// </summary>
    /// <returns>Whether the bar holds the activity, so it moved.</returns>
    public bool Reorder(Activity activity, int index)
    {
        var from = _activities.IndexOf(activity);
        if (from < 0)
        {
            return false;
        }

        index = Math.Clamp(index, 0, _activities.Count);
        _activities.RemoveAt(from);
        _activities.Insert(index > from ? index - 1 : index, activity);
        Changed?.Invoke(this, EventArgs.Empty);
        return true;
    }

    /// <summary>Makes <paramref name="activity"/> the one the primary side bar shows, without showing the side bar.</summary>
    internal void Select(Activity activity)
    {
        Selected = activity;
        Changed?.Invoke(this, EventArgs.Empty);
    }

    /// <summary>Shows <paramref name="activity"/> in the primary side bar, showing the side bar if needed.</summary>
    internal void Show(Activity activity)
    {
        Selected = activity;
        Layout.SetVisible(LayoutPart.PrimarySideBar, true);
        Changed?.Invoke(this, EventArgs.Empty);
    }

    /// <summary>
    /// Takes <paramref name="activity"/> off the bar (M8). When it was selected, the first
    /// activity left is selected.
    /// </summary>
    internal void Remove(Activity activity)
    {
        if (_activities.Remove(activity))
        {
            if (Selected == activity)
            {
                Selected = _activities.FirstOrDefault();
            }

            Changed?.Invoke(this, EventArgs.Empty);
        }
    }

    /// <summary>Puts <paramref name="activity"/> back at <paramref name="index"/>.</summary>
    internal void Insert(int index, Activity activity)
    {
        _activities.Insert(Math.Clamp(index, 0, _activities.Count), activity);
        Selected ??= activity;
        Changed?.Invoke(this, EventArgs.Empty);
    }

    /// <summary>Replaces the activities; the selected one stays if it is among them (Reset Layout).</summary>
    internal void SetActivities(IEnumerable<Activity> activities)
    {
        _activities.Clear();
        _activities.AddRange(activities);
        if (Selected is null || !_activities.Contains(Selected))
        {
            Selected = _activities.FirstOrDefault();
        }

        Changed?.Invoke(this, EventArgs.Empty);
    }
}

namespace Klive.Layout;

/// <summary>Where a pane goes in a panel tab, side by side.</summary>
/// <param name="Pane">The pane.</param>
/// <param name="Left">Its left edge.</param>
/// <param name="Width">Its width.</param>
public readonly record struct PanelPaneSlot(Pane Pane, double Left, double Width);

/// <summary>
/// A tab of the panel, holding one to three panes side by side (rules P3, M6). A tab with one pane
/// shows no pane header: the tab is named after it and its commands go to the tab row (P4, K4). A
/// built-in tab whose panes all moved away stays empty (M8).
/// </summary>
public sealed class PanelTab
{
    /// <summary>The most panes a panel tab holds (M6).</summary>
    public const int MaxPanes = 3;

    private readonly List<Pane> _panes;

    /// <summary>Creates a tab with one to three panes.</summary>
    /// <param name="id">The tab's unique id.</param>
    /// <param name="name">The tab's name; when <see langword="null"/>, the first pane's.</param>
    /// <param name="panes">Its panes, from left to right.</param>
    /// <param name="minimumPaneWidth">The narrowest a pane gets by dragging a splitter.</param>
    public PanelTab(string id, string? name, IEnumerable<Pane> panes, double minimumPaneWidth = 128)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(id);
        ArgumentNullException.ThrowIfNull(panes);
        _panes = [.. panes.Distinct()];
        if (_panes.Count is < 1 or > MaxPanes)
        {
            throw new ArgumentException($"A panel tab holds one to {MaxPanes} panes.", nameof(panes));
        }

        Id = id;
        OwnName = name;
        Name = name ?? _panes[0].Name;
        MinimumPaneWidth = minimumPaneWidth;
    }

    /// <summary>Raised after a pane was added or removed, or the panes resized.</summary>
    public event EventHandler? Changed;

    /// <summary>The tab's unique id.</summary>
    public string Id { get; }

    /// <summary>
    /// The tab's name: its own, or the name of the pane it was made with, which it keeps when
    /// other panes join it (M7).
    /// </summary>
    public string Name { get; }

    /// <summary>The name the tab was given, if any.</summary>
    public string? OwnName { get; }

    /// <summary>The narrowest a pane gets by dragging a splitter.</summary>
    public double MinimumPaneWidth { get; }

    /// <summary>The panes from left to right.</summary>
    public IReadOnlyList<Pane> Panes => _panes;

    /// <summary>Whether the tab holds one pane, so the pane has no header and the tab row shows its commands (P4, K4).</summary>
    public bool IsSinglePane => _panes.Count == 1;

    /// <summary>Whether the tab holds three panes and takes no more.</summary>
    public bool IsFull => _panes.Count >= MaxPanes;

    /// <summary>The commands the tab row shows for the tab: the single pane's, or none (K4).</summary>
    public IReadOnlyList<PaneCommand> TabRowCommands => IsSinglePane ? _panes[0].Commands : [];

    /// <summary>Adds <paramref name="pane"/> at the right, unless the tab is full or holds it already.</summary>
    /// <returns>Whether it was added.</returns>
    public bool Add(Pane pane)
    {
        ArgumentNullException.ThrowIfNull(pane);
        if (IsFull || _panes.Contains(pane))
        {
            return false;
        }

        _panes.Add(pane);
        Changed?.Invoke(this, EventArgs.Empty);
        return true;
    }

    /// <summary>
    /// Takes <paramref name="pane"/> out of the tab, unless it is the last one: a tab holds at
    /// least one pane.
    /// </summary>
    /// <returns>Whether it was taken out.</returns>
    public bool Remove(Pane pane)
    {
        if (_panes.Count == 1 || !_panes.Remove(pane))
        {
            return false;
        }

        Changed?.Invoke(this, EventArgs.Empty);
        return true;
    }

    /// <summary>Takes <paramref name="pane"/> out of the tab, even the last one: a built-in tab stays empty (M8).</summary>
    internal void Empty(Pane pane)
    {
        if (_panes.Remove(pane))
        {
            Changed?.Invoke(this, EventArgs.Empty);
        }
    }

    /// <summary>Where each pane goes in a tab <paramref name="width"/> wide, in whole pixels, each by its share.</summary>
    public IReadOnlyList<PanelPaneSlot> Arrange(double width)
    {
        var weights = _panes.Sum(p => p.Weight);
        var slots = new List<PanelPaneSlot>();
        var left = 0.0;
        foreach (var pane in _panes)
        {
            var paneWidth = pane == _panes[^1] ? Math.Max(0, width - left) : Math.Round(width * pane.Weight / weights);
            slots.Add(new PanelPaneSlot(pane, left, paneWidth));
            left += paneWidth;
        }

        return slots;
    }

    /// <summary>
    /// Moves the splitter right of <paramref name="pane"/> by <paramref name="distance"/> (right is
    /// positive), in a tab laid out as <paramref name="slots"/>: one neighbor grows and the other
    /// shrinks, neither below <see cref="MinimumPaneWidth"/>.
    /// </summary>
    public void MoveSplitterAfter(Pane pane, double distance, IReadOnlyList<PanelPaneSlot> slots)
    {
        var index = _panes.IndexOf(pane);
        if (index < 0 || index == _panes.Count - 1)
        {
            throw new ArgumentException("No splitter sits right of the pane.", nameof(pane));
        }

        var widths = slots.ToDictionary(s => s.Pane, s => s.Width);
        var next = _panes[index + 1];
        var moved = Math.Clamp(
            distance,
            Math.Min(0, MinimumPaneWidth - widths[pane]),
            Math.Max(0, widths[next] - MinimumPaneWidth));
        widths[pane] += moved;
        widths[next] -= moved;
        foreach (var each in _panes)
        {
            each.Weight = Math.Max(1, widths[each]);
        }

        Changed?.Invoke(this, EventArgs.Empty);
    }

    /// <summary>Puts <paramref name="pane"/> at <paramref name="index"/>; for bringing a hidden pane back.</summary>
    internal void Insert(int index, Pane pane)
    {
        _panes.Insert(Math.Clamp(index, 0, _panes.Count), pane);
        Changed?.Invoke(this, EventArgs.Empty);
    }

    /// <summary>Replaces the panes, each with an even share; for Reset Layout and for a tab coming back.</summary>
    internal void SetPanes(IEnumerable<Pane> panes)
    {
        _panes.Clear();
        foreach (var pane in panes)
        {
            pane.Weight = 1;
            _panes.Add(pane);
        }

        Changed?.Invoke(this, EventArgs.Empty);
    }
}

/// <summary>The panel's tabs and the one it shows (rule P3).</summary>
public sealed class PanelModel
{
    private readonly List<PanelTab> _tabs = [];

    /// <summary>Raised when a tab was added or another one selected.</summary>
    public event EventHandler? Changed;

    /// <summary>The tabs, in the tab row's order.</summary>
    public IReadOnlyList<PanelTab> Tabs => _tabs;

    /// <summary>The tab the panel shows; the first one until another is selected.</summary>
    public PanelTab? Selected { get; private set; }

    /// <summary>Adds a tab at the end of the tab row.</summary>
    public void Add(PanelTab tab)
    {
        ArgumentNullException.ThrowIfNull(tab);
        if (_tabs.Any(t => t.Id == tab.Id))
        {
            throw new ArgumentException($"A panel tab with the id {tab.Id} is already in the panel.", nameof(tab));
        }

        _tabs.Add(tab);
        Selected ??= tab;
        Changed?.Invoke(this, EventArgs.Empty);
    }

    /// <summary>Shows <paramref name="tab"/>.</summary>
    public void Select(PanelTab tab)
    {
        if (!_tabs.Contains(tab))
        {
            throw new ArgumentException("The tab is not in the panel.", nameof(tab));
        }

        Selected = tab;
        Changed?.Invoke(this, EventArgs.Empty);
    }

    /// <summary>
    /// Moves <paramref name="tab"/> before the tab at <paramref name="index"/>, counted before it
    /// moves, or after the last.
    /// </summary>
    /// <returns>Whether the panel holds the tab, so it moved.</returns>
    public bool Reorder(PanelTab tab, int index)
    {
        var from = _tabs.IndexOf(tab);
        if (from < 0)
        {
            return false;
        }

        index = Math.Clamp(index, 0, _tabs.Count);
        _tabs.RemoveAt(from);
        _tabs.Insert(index > from ? index - 1 : index, tab);
        Changed?.Invoke(this, EventArgs.Empty);
        return true;
    }

    /// <summary>
    /// Takes <paramref name="tab"/> out of the panel (M8). When it was selected, the first tab left
    /// is selected.
    /// </summary>
    internal void Remove(PanelTab tab)
    {
        if (_tabs.Remove(tab))
        {
            if (Selected == tab)
            {
                Selected = _tabs.FirstOrDefault();
            }

            Changed?.Invoke(this, EventArgs.Empty);
        }
    }

    /// <summary>Puts <paramref name="tab"/> back at <paramref name="index"/>.</summary>
    internal void Insert(int index, PanelTab tab)
    {
        _tabs.Insert(Math.Clamp(index, 0, _tabs.Count), tab);
        Selected ??= tab;
        Changed?.Invoke(this, EventArgs.Empty);
    }

    /// <summary>Replaces the tabs; the selected one stays if it is among them (Reset Layout).</summary>
    internal void SetTabs(IEnumerable<PanelTab> tabs)
    {
        _tabs.Clear();
        _tabs.AddRange(tabs);
        if (Selected is null || !_tabs.Contains(Selected))
        {
            Selected = _tabs.FirstOrDefault();
        }

        Changed?.Invoke(this, EventArgs.Empty);
    }
}

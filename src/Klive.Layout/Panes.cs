using System.Windows.Input;

namespace Klive.Layout;

/// <summary>A command of a pane (rule K1): shown as an icon in its header, with its name as the tooltip.</summary>
/// <param name="Name">The name, the icon's tooltip.</param>
/// <param name="Icon">The icon's name.</param>
/// <param name="Command">What it does.</param>
public sealed record PaneCommand(string Name, string Icon, ICommand Command);

/// <summary>
/// An item of a side bar, such as Breakpoints or Watch (rule P1). Its content is whatever the view
/// shows below its header; the layout keeps it and never looks inside.
/// </summary>
public sealed class Pane
{
    /// <summary>Creates a pane.</summary>
    /// <param name="id">The pane's unique id.</param>
    /// <param name="name">The name in its header.</param>
    /// <param name="content">What the view shows below the header.</param>
    /// <param name="commands">Its commands, shown in its header (K3).</param>
    /// <param name="isExpanded">Whether it starts expanded.</param>
    /// <param name="icon">
    /// Its icon's name, for an activity made from it (M7); by default the first letters of its
    /// first two words, or of its one word.
    /// </param>
    public Pane(string id, string name, object? content = null, IReadOnlyList<PaneCommand>? commands = null, bool isExpanded = true, string? icon = null)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(id);
        Id = id;
        Name = name;
        Icon = icon ?? DefaultIcon(name);
        Content = content;
        Commands = commands ?? [];
        IsExpanded = isExpanded;
    }

    /// <summary>The pane's unique id.</summary>
    public string Id { get; }

    /// <summary>The name in its header.</summary>
    public string Name { get; }

    /// <summary>What the view shows below the header.</summary>
    public object? Content { get; }

    /// <summary>Its icon's name: an activity made from it takes it (M7).</summary>
    public string Icon { get; }

    /// <summary>Its commands, shown in its header.</summary>
    public IReadOnlyList<PaneCommand> Commands { get; }

    /// <summary>Whether the pane shows its content, or only its header.</summary>
    public bool IsExpanded { get; internal set; }

    /// <summary>Its share of the height the expanded panes share.</summary>
    internal double Weight { get; set; } = 1;

    private static string DefaultIcon(string name)
    {
        var words = name.Split(' ', StringSplitOptions.RemoveEmptyEntries).Where(w => char.IsLetterOrDigit(w[0])).ToArray();
        return words.Length switch
        {
            0 => "·",
            1 => words[0].Length > 1 ? $"{char.ToUpperInvariant(words[0][0])}{words[0][1]}" : words[0].ToUpperInvariant(),
            _ => $"{char.ToUpperInvariant(words[0][0])}{char.ToUpperInvariant(words[1][0])}",
        };
    }
}

/// <summary>Where a pane goes in its group.</summary>
/// <param name="Pane">The pane.</param>
/// <param name="Top">The top of its header.</param>
/// <param name="BodyHeight">The height below its header: zero when collapsed.</param>
public readonly record struct PaneSlot(Pane Pane, double Top, double BodyHeight);

/// <summary>
/// The panes of an activity or of the secondary side bar, stacked from top to bottom (rule P1).
/// A collapsed pane shows only its header; the expanded ones share the rest of the height, with
/// splitters between neighbors. It holds at most eight panes (M6).
/// </summary>
public sealed class PaneGroup
{
    /// <summary>The most panes a group holds (M6).</summary>
    public const int MaxPanes = 8;

    private readonly List<Pane> _panes = [];

    /// <summary>Creates an empty group.</summary>
    /// <param name="minimumBodyHeight">The lowest an expanded pane's content gets by dragging a splitter.</param>
    public PaneGroup(double minimumBodyHeight = 64)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(minimumBodyHeight);
        MinimumBodyHeight = minimumBodyHeight;
    }

    /// <summary>Raised after a pane was added, removed, expanded, collapsed or resized.</summary>
    public event EventHandler? Changed;

    /// <summary>The lowest an expanded pane's content gets by dragging a splitter.</summary>
    public double MinimumBodyHeight { get; }

    /// <summary>The panes from top to bottom.</summary>
    public IReadOnlyList<Pane> Panes => _panes;

    /// <summary>Whether the group holds <see cref="MaxPanes"/> panes and takes no more.</summary>
    public bool IsFull => _panes.Count >= MaxPanes;

    /// <summary>Adds <paramref name="pane"/> at the bottom, unless the group is full or holds it already.</summary>
    /// <returns>Whether it was added.</returns>
    public bool Add(Pane pane)
    {
        ArgumentNullException.ThrowIfNull(pane);
        if (IsFull || _panes.Contains(pane))
        {
            return false;
        }

        _panes.Add(pane);
        OnChanged();
        return true;
    }

    /// <summary>Takes <paramref name="pane"/> out of the group.</summary>
    /// <returns>Whether the group held it.</returns>
    public bool Remove(Pane pane)
    {
        if (!_panes.Remove(pane))
        {
            return false;
        }

        OnChanged();
        return true;
    }

    /// <summary>Expands or collapses <paramref name="pane"/> (P1).</summary>
    public void SetExpanded(Pane pane, bool expanded)
    {
        if (!_panes.Contains(pane))
        {
            throw new ArgumentException("The pane is not in this group.", nameof(pane));
        }

        pane.IsExpanded = expanded;
        OnChanged();
    }

    /// <summary>Collapses an expanded pane, and expands a collapsed one.</summary>
    public void ToggleExpanded(Pane pane) => SetExpanded(pane, !pane.IsExpanded);

    /// <summary>
    /// Where each pane goes in a group <paramref name="height"/> high, with headers
    /// <paramref name="headerHeight"/> high: the expanded panes share what the headers leave, each
    /// by its share.
    /// </summary>
    public IReadOnlyList<PaneSlot> Arrange(double height, double headerHeight)
    {
        var bodies = Math.Max(0, height - (_panes.Count * headerHeight));
        var weights = _panes.Where(p => p.IsExpanded).Sum(p => p.Weight);
        var slots = new List<PaneSlot>();
        var top = 0.0;
        foreach (var pane in _panes)
        {
            var body = pane.IsExpanded && weights > 0 ? Math.Round(bodies * pane.Weight / weights) : 0;
            slots.Add(new PaneSlot(pane, top, body));
            top += headerHeight + body;
        }

        // Rounding may leave a pixel over or short: the last expanded pane takes it.
        if (slots.FindLastIndex(s => s.Pane.IsExpanded) is var last and >= 0)
        {
            var rest = bodies - slots.Sum(s => s.BodyHeight);
            slots[last] = slots[last] with { BodyHeight = slots[last].BodyHeight + rest };
            for (var i = last + 1; i < slots.Count; i++)
            {
                slots[i] = slots[i] with { Top = slots[i].Top + rest };
            }
        }

        return slots;
    }

    /// <summary>
    /// Whether a splitter sits below <paramref name="pane"/>: it is expanded and so is the pane
    /// right below it.
    /// </summary>
    public bool HasSplitterBelow(Pane pane)
    {
        var index = _panes.IndexOf(pane);
        return index >= 0 && index < _panes.Count - 1 && pane.IsExpanded && _panes[index + 1].IsExpanded;
    }

    /// <summary>
    /// Moves the splitter below <paramref name="pane"/> by <paramref name="distance"/> (down is
    /// positive), in a group laid out as <paramref name="slots"/>: the pane above grows and the one
    /// below shrinks, or the other way round, neither below <see cref="MinimumBodyHeight"/>.
    /// </summary>
    public void MoveSplitterBelow(Pane pane, double distance, IReadOnlyList<PaneSlot> slots)
    {
        if (!HasSplitterBelow(pane))
        {
            throw new ArgumentException("No splitter sits below the pane.", nameof(pane));
        }

        var bodies = slots.ToDictionary(s => s.Pane, s => s.BodyHeight);
        var below = _panes[_panes.IndexOf(pane) + 1];
        var above = bodies[pane];
        var under = bodies[below];
        var moved = Math.Clamp(
            distance,
            Math.Min(0, MinimumBodyHeight - above),
            Math.Max(0, under - MinimumBodyHeight));
        bodies[pane] = above + moved;
        bodies[below] = under - moved;

        // The shares become the heights, so the other panes keep theirs.
        foreach (var expanded in _panes.Where(p => p.IsExpanded))
        {
            expanded.Weight = Math.Max(1, bodies[expanded]);
        }

        OnChanged();
    }

    /// <summary>Puts <paramref name="pane"/> at <paramref name="index"/>; for bringing a hidden pane back.</summary>
    internal void Insert(int index, Pane pane)
    {
        _panes.Insert(Math.Clamp(index, 0, _panes.Count), pane);
        OnChanged();
    }

    /// <summary>Replaces the panes, each with its expanded state and an even share; for Reset Layout.</summary>
    internal void SetPanes(IEnumerable<(Pane Pane, bool IsExpanded)> panes)
    {
        _panes.Clear();
        foreach (var (pane, isExpanded) in panes)
        {
            pane.IsExpanded = isExpanded;
            pane.Weight = 1;
            _panes.Add(pane);
        }

        OnChanged();
    }

    private void OnChanged() => Changed?.Invoke(this, EventArgs.Empty);
}

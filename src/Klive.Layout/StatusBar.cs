namespace Klive.Layout;

/// <summary>An item of the status bar (rule B2): a line of text the IDE or a document keeps up to date.</summary>
/// <param name="id">The item's unique id, which the hidden items are saved by.</param>
/// <param name="name">Its name in the status bar's context menu.</param>
/// <param name="text">The text it shows.</param>
public sealed class StatusBarItem(string id, string name, string text = "")
{
    private string _text = text;

    /// <summary>Raised when the text changed.</summary>
    public event EventHandler? Changed;

    /// <summary>The item's unique id, which the hidden items are saved by.</summary>
    public string Id { get; } = !string.IsNullOrWhiteSpace(id) ? id : throw new ArgumentException("A status bar item needs an id.", nameof(id));

    /// <summary>Its name in the status bar's context menu.</summary>
    public string Name { get; } = name;

    /// <summary>The id of the icon before the text (<c>LayoutIcons</c>), or <see langword="null"/> for none.</summary>
    public string? Icon { get; init; }

    /// <summary>The text it shows.</summary>
    public string Text
    {
        get => _text;
        set
        {
            if (value != _text)
            {
                _text = value;
                Changed?.Invoke(this, EventArgs.Empty);
            }
        }
    }
}

/// <summary>
/// The status bar (rule B2). The left side shows items about the whole IDE, such as the machine's
/// frames; the right side shows the active document's items, such as a code editor's line and
/// column, and follows the active document. After them, at the right end, come the items about the
/// whole IDE that belong there, such as the machine's type. A bar without documents, such as the
/// emulator window's, has only its own items. Its context menu hides and shows each item; a hidden
/// item stays hidden by its id, also while it is not on the bar.
/// </summary>
public sealed class StatusBarModel
{
    private readonly List<StatusBarItem> _left = [];
    private readonly List<StatusBarItem> _rightEnd = [];
    private readonly SortedSet<string> _hidden = new(StringComparer.Ordinal);

    /// <summary>Creates a status bar without documents.</summary>
    public StatusBarModel()
    {
    }

    /// <summary>Creates the status bar of <paramref name="area"/>'s documents.</summary>
    public StatusBarModel(DocumentArea area)
    {
        ArgumentNullException.ThrowIfNull(area);
        Area = area;
        Area.Changed += (_, _) => Changed?.Invoke(this, EventArgs.Empty);
        Area.DocumentsChanged += (_, _) => Changed?.Invoke(this, EventArgs.Empty);
    }

    /// <summary>Raised when the items on the bar or their visibility may have changed; not for an item's text.</summary>
    public event EventHandler? Changed;

    /// <summary>Raised when an item was hidden or shown, so the hidden items can be saved.</summary>
    public event EventHandler? HiddenChanged;

    /// <summary>The documents whose active one gives the right side's items; <see langword="null"/> for a bar without documents.</summary>
    public DocumentArea? Area { get; }

    /// <summary>The items about the whole IDE, from left to right.</summary>
    public IReadOnlyList<StatusBarItem> Left => _left;

    /// <summary>The active document's items, then the right end's, from left to right.</summary>
    public IReadOnlyList<StatusBarItem> Right => [.. Area?.ActiveDocument?.StatusItems ?? [], .. _rightEnd];

    /// <summary>The ids of the hidden items, in order.</summary>
    public IReadOnlyCollection<string> HiddenIds => _hidden;

    /// <summary>Adds an item about the whole IDE at the left side's end.</summary>
    public void Add(StatusBarItem item) => Add(item, _left);

    /// <summary>Adds an item about the whole IDE at the right end, after the active document's items.</summary>
    public void AddRight(StatusBarItem item) => Add(item, _rightEnd);

    private void Add(StatusBarItem item, List<StatusBarItem> side)
    {
        ArgumentNullException.ThrowIfNull(item);
        if (_left.Concat(_rightEnd).Any(i => i.Id == item.Id))
        {
            throw new ArgumentException($"A status bar item with the id {item.Id} is already on the bar.", nameof(item));
        }

        side.Add(item);
        Changed?.Invoke(this, EventArgs.Empty);
    }

    /// <summary>Whether <paramref name="item"/> is hidden.</summary>
    public bool IsHidden(StatusBarItem item) => _hidden.Contains(item.Id);

    /// <summary>Hides or shows <paramref name="item"/>.</summary>
    public void SetHidden(StatusBarItem item, bool hidden)
    {
        ArgumentNullException.ThrowIfNull(item);
        if (hidden ? _hidden.Add(item.Id) : _hidden.Remove(item.Id))
        {
            Changed?.Invoke(this, EventArgs.Empty);
            HiddenChanged?.Invoke(this, EventArgs.Empty);
        }
    }

    /// <summary>Hides a shown item, and shows a hidden one.</summary>
    public void Toggle(StatusBarItem item) => SetHidden(item, !IsHidden(item));

    /// <summary>Hides the items of <paramref name="ids"/> and shows every other; for loading the settings.</summary>
    public void SetHiddenIds(IEnumerable<string> ids)
    {
        ArgumentNullException.ThrowIfNull(ids);
        var next = new SortedSet<string>(ids, StringComparer.Ordinal);
        if (!next.SetEquals(_hidden))
        {
            _hidden.Clear();
            _hidden.UnionWith(next);
            Changed?.Invoke(this, EventArgs.Empty);
        }
    }
}

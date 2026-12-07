namespace Klive.Layout;

/// <summary>
/// A document of the main content area (rules C4, C5, K1): an id, a name, an icon for its kind,
/// its content (any object; the views show it, the model never looks inside), its commands, and
/// whether it has unsaved changes or is a temporary tab.
/// </summary>
public sealed class Document
{
    private bool _isUnsaved;

    /// <summary>Creates a document.</summary>
    public Document(string id, string name, string icon, object? content = null, IReadOnlyList<PaneCommand>? commands = null)
    {
        ArgumentException.ThrowIfNullOrEmpty(id);
        ArgumentException.ThrowIfNullOrEmpty(name);
        Id = id;
        Name = name;
        Icon = icon;
        Content = content;
        Commands = commands ?? [];
    }

    /// <summary>Raised when the unsaved or temporary state changed.</summary>
    public event EventHandler? Changed;

    /// <summary>The document's id; a region holds one document of an id (C10).</summary>
    public string Id { get; }

    /// <summary>The name its tab shows.</summary>
    public string Name { get; }

    /// <summary>The icon of its kind, for its tab (C4).</summary>
    public string Icon { get; }

    /// <summary>What the region shows while the document is active.</summary>
    public object? Content { get; }

    /// <summary>The commands the tab row shows while the document is active (K1, K4).</summary>
    public IReadOnlyList<PaneCommand> Commands { get; }

    /// <summary>
    /// Whether the document can be closed. The emulator cannot (EM1): its tab has no close
    /// button, and Close Others and Close All leave it open. It still moves like any other.
    /// </summary>
    public bool CanClose { get; init; } = true;

    /// <summary>The items the status bar's right side shows while the document is active (B2).</summary>
    public IReadOnlyList<StatusBarItem> StatusItems { get; init; } = [];

    /// <summary>
    /// Whether the document has unsaved changes (C4). Changing a temporary document makes it
    /// permanent (C5).
    /// </summary>
    public bool IsUnsaved
    {
        get => _isUnsaved;
        set
        {
            if (value == _isUnsaved)
            {
                return;
            }

            _isUnsaved = value;
            if (value)
            {
                IsTemporary = false;
            }

            Changed?.Invoke(this, EventArgs.Empty);
        }
    }

    /// <summary>
    /// Whether the document is in a temporary tab (C5): opened with a single click, and replaced
    /// by the next single-click opening.
    /// </summary>
    public bool IsTemporary { get; private set; }

    /// <summary>
    /// Asked before the document closes from its tab, for example about unsaved changes; it
    /// answers whether to close. <see langword="null"/> closes at once.
    /// </summary>
    public Func<Task<bool>>? ConfirmClose { get; set; }

    /// <summary>
    /// Makes another view of the same thing, for a split (C9): a code editor's second view of its
    /// file. Only a document that has it may be shown in two regions (C10); any other moves.
    /// </summary>
    public Func<Document>? CreateView { get; set; }

    /// <summary>
    /// What the document keeps of itself when the layout is saved (S1), such as a code editor's
    /// caret and scroll position; <see langword="null"/> keeps nothing.
    /// </summary>
    public Func<string?>? SaveState { get; set; }

    /// <summary>Takes back what <see cref="SaveState"/> kept, when the layout is restored (S1).</summary>
    public Action<string>? RestoreState { get; set; }

    internal void SetTemporary(bool value)
    {
        if (value != IsTemporary)
        {
            IsTemporary = value;
            Changed?.Invoke(this, EventArgs.Empty);
        }
    }
}

/// <summary>
/// A region of the main content area (rule C1): its documents as tabs, and the active one, which
/// the region shows.
/// </summary>
public sealed class Region : RegionNode
{
    private readonly List<Document> _documents = [];

    // The documents in the order they were last active, the latest first: closing the active one
    // activates the one active before it.
    private readonly List<Document> _recent = [];

    /// <summary>Raised when a document was opened, closed, selected or changed.</summary>
    public event EventHandler? Changed;

    /// <summary>The documents, in the tab row's order.</summary>
    public IReadOnlyList<Document> Documents => _documents;

    /// <summary>The document the region shows.</summary>
    public Document? Active { get; private set; }

    /// <summary>
    /// Opens <paramref name="document"/> here and makes it active. A temporary opening takes the
    /// place of the temporary tab, if there is one (C5); any other opening goes to the end. A
    /// document already here is only made active, and made permanent unless the opening is
    /// temporary.
    /// </summary>
    internal void Open(Document document, bool temporary, int? index = null)
    {
        if (_documents.Contains(document))
        {
            if (!temporary)
            {
                document.SetTemporary(false);
            }
        }
        else if (temporary && _documents.FirstOrDefault(d => d.IsTemporary) is { } replaced)
        {
            _documents[_documents.IndexOf(replaced)] = document;
            Forget(replaced);
            document.SetTemporary(true);
        }
        else
        {
            _documents.Insert(Math.Clamp(index ?? _documents.Count, 0, _documents.Count), document);
            document.SetTemporary(temporary);
        }

        document.Changed -= OnDocumentChanged;
        document.Changed += OnDocumentChanged;
        Activate(document);
    }

    /// <summary>Shows <paramref name="document"/>.</summary>
    public void Select(Document document)
    {
        if (!_documents.Contains(document))
        {
            throw new ArgumentException("The document is not in the region.", nameof(document));
        }

        Activate(document);
    }

    /// <summary>
    /// Moves <paramref name="document"/>'s tab to <paramref name="index"/> of the tab row (M4): the
    /// place before the tab now at that index, or the end.
    /// </summary>
    public void Reorder(Document document, int index)
    {
        var from = _documents.IndexOf(document);
        if (from < 0)
        {
            throw new ArgumentException("The document is not in the region.", nameof(document));
        }

        var to = Math.Clamp(index, 0, _documents.Count);
        to = to > from ? to - 1 : to;
        if (to != from)
        {
            _documents.RemoveAt(from);
            _documents.Insert(to, document);
            Changed?.Invoke(this, EventArgs.Empty);
        }
    }

    /// <summary>Makes a temporary tab permanent (C5): double-clicking it does this.</summary>
    public void MakePermanent(Document document)
    {
        if (_documents.Contains(document))
        {
            document.SetTemporary(false);
        }
    }

    /// <summary>
    /// Closes <paramref name="document"/>, unless it cannot be closed (EM1). When it was active,
    /// the document active before it becomes active.
    /// </summary>
    public void Close(Document document)
    {
        ArgumentNullException.ThrowIfNull(document);
        if (document.CanClose)
        {
            Remove(document);
        }
    }

    /// <summary>Takes <paramref name="document"/> out of the region, closing or moving it.</summary>
    internal void Remove(Document document)
    {
        if (!_documents.Remove(document))
        {
            return;
        }

        Forget(document);
        document.SetTemporary(false);
        if (Active == document)
        {
            Active = _recent.FirstOrDefault();
        }

        Changed?.Invoke(this, EventArgs.Empty);
    }

    /// <summary>
    /// Closes <paramref name="document"/> as its tab's close button does: after asking
    /// <see cref="Document.ConfirmClose"/>, if set.
    /// </summary>
    /// <returns>Whether the document closed.</returns>
    public async Task<bool> RequestCloseAsync(Document document)
    {
        ArgumentNullException.ThrowIfNull(document);
        if (!document.CanClose || !_documents.Contains(document) || (document.ConfirmClose is { } confirm && !await confirm()))
        {
            return false;
        }

        Close(document);
        return true;
    }

    /// <summary>Close Others (C8): closes every document but <paramref name="document"/>, asking each.</summary>
    /// <returns>Whether all of them closed; an answer that keeps one open stops the rest.</returns>
    public Task<bool> CloseOthersAsync(Document document) =>
        CloseEachAsync(_documents.Where(d => d != document).ToList());

    /// <summary>Close to the Right (C8): closes the documents after <paramref name="document"/>, asking each.</summary>
    /// <returns>Whether all of them closed; an answer that keeps one open stops the rest.</returns>
    public Task<bool> CloseToTheRightAsync(Document document) =>
        CloseEachAsync(_documents.Skip(_documents.IndexOf(document) + 1).ToList());

    /// <summary>Close All (C8): closes every document of the region, asking each.</summary>
    /// <returns>Whether all of them closed; an answer that keeps one open stops the rest.</returns>
    public Task<bool> CloseAllAsync() => CloseEachAsync(_documents.ToList());

    private async Task<bool> CloseEachAsync(IReadOnlyList<Document> documents)
    {
        // A document that cannot be closed stays, and does not stop the others (EM1).
        foreach (var document in documents.Where(d => d.CanClose))
        {
            if (!await RequestCloseAsync(document).ConfigureAwait(true))
            {
                return false;
            }
        }

        return true;
    }

    private void Activate(Document document)
    {
        _recent.Remove(document);
        _recent.Insert(0, document);
        Active = document;
        Changed?.Invoke(this, EventArgs.Empty);
    }

    private void Forget(Document document)
    {
        document.Changed -= OnDocumentChanged;
        _recent.Remove(document);
    }

    private void OnDocumentChanged(object? sender, EventArgs e) => Changed?.Invoke(this, EventArgs.Empty);

    internal override int Crossed(bool vertical, Region? extra, bool extraVertical, Region? gone = null) =>
        this == gone ? 0 : this == extra && vertical == extraVertical ? 2 : 1;
}

/// <summary>
/// The main content area's documents (rules C1, C6, C7): a tree of regions, and the active one,
/// which openings go into. A region can be split to any side as long as no straight line across
/// the area crosses more than three regions; a region whose last document closes disappears, and
/// its neighbors take its space, but the last region stays.
/// </summary>
public sealed class DocumentArea
{
    /// <summary>The most regions a straight line across the area may cross (C1).</summary>
    public const int MaximumAcross = 3;

    // The regions in the order they were last active, the latest first.
    private readonly List<Region> _recent = [];
    private Region _activeRegion;

    /// <summary>Creates the area with one empty region, which is active.</summary>
    /// <param name="minimumRegionSize">The smallest width or height a splitter leaves a region, in pixels.</param>
    public DocumentArea(double minimumRegionSize = 128)
    {
        MinimumRegionSize = minimumRegionSize;
        _activeRegion = Watch(new Region());
        _recent.Add(_activeRegion);
        Root = _activeRegion;
    }

    /// <summary>Raised when the regions or the active one changed.</summary>
    public event EventHandler? Changed;

    /// <summary>Raised when any region's documents changed: opened, closed, selected or changed.</summary>
    public event EventHandler? DocumentsChanged;

    /// <summary>The tree of regions; a single region until one is split.</summary>
    public RegionNode Root { get; private set; }

    /// <summary>The smallest width or height a splitter leaves a region, in pixels.</summary>
    public double MinimumRegionSize { get; }

    /// <summary>The regions, left to right and top to bottom in the tree.</summary>
    public IReadOnlyList<Region> Regions => [.. Leaves(Root)];

    /// <summary>The region that last had the focus (C6); openings go into it.</summary>
    public Region ActiveRegion => _activeRegion;

    /// <summary>The active region's active document, which commands such as Save act on (C6).</summary>
    public Document? ActiveDocument => ActiveRegion.Active;

    /// <summary>
    /// Opens <paramref name="document"/>, temporary for a single-click opening (C5). A document
    /// with the same id that is already open is brought to the front in its region, which becomes
    /// active (C10), even in another window (<see cref="Windows"/>); anything else goes into the
    /// active region (C6).
    /// </summary>
    /// <returns>The document shown: <paramref name="document"/>, or the one already open.</returns>
    public Document Open(Document document, bool temporary = false)
    {
        ArgumentNullException.ThrowIfNull(document);
        if ((BringToFront(document.Id, temporary) ?? Windows?.BringToFrontElsewhere(this, document.Id, temporary)) is { } open)
        {
            return open;
        }

        ActiveRegion.Open(document, temporary);
        return document;
    }

    /// <summary>
    /// The windows this area shares documents with (W1): the main window's area and the pop-out
    /// windows' areas; <see langword="null"/> for an area on its own.
    /// </summary>
    public DocumentWindows? Windows { get; internal set; }

    /// <summary>The regions of every window's area (<see cref="Windows"/>), or this area's alone.</summary>
    public IReadOnlyList<Region> AllRegions => Windows is { } windows ? [.. windows.Areas.SelectMany(a => a.Regions)] : Regions;

    /// <summary>
    /// Brings the document of <paramref name="id"/> to the front in its region of this area, which
    /// becomes active; <see langword="null"/> when none is open here.
    /// </summary>
    internal Document? BringToFront(string id, bool temporary)
    {
        foreach (var region in Regions)
        {
            if (region.Documents.FirstOrDefault(d => d.Id == id) is { } open)
            {
                region.Open(open, temporary);
                Activate(region);
                return open;
            }
        }

        return null;
    }

    /// <summary>Takes <paramref name="document"/> out of its region here, which disappears if emptied (C7).</summary>
    internal void Take(Document document) => RegionOf(document)?.Remove(document);

    /// <summary>Opens <paramref name="document"/> in the active region, permanent, without looking for it elsewhere.</summary>
    internal void Receive(Document document) => ActiveRegion.Open(document, temporary: false);

    /// <summary>The regions and their documents as the settings save them (S1).</summary>
    public SavedRegionNode Save() => Save(Root);

    private SavedRegionNode Save(RegionNode node) => node switch
    {
        RegionSplit split => new() { Weight = split.Weight, IsRow = split.IsRow, Children = [.. split.Children.Select(Save)] },
        Region region => new()
        {
            Weight = region.Weight,
            Documents = [.. region.Documents.Select(d => new SavedDocument { Id = d.Id, IsTemporary = d.IsTemporary, State = d.SaveState?.Invoke() })],
            Active = region.Active?.Id,
            IsActiveRegion = region == ActiveRegion,
        },
        _ => new(),
    };

    /// <summary>
    /// Brings back saved regions (S1) into an area that holds nothing yet; <paramref name="open"/>
    /// makes each saved document, or gives <see langword="null"/> for one that cannot come back,
    /// such as a file that is gone. A region left with no document is left out, and a split
    /// left with one part gives way to it.
    /// </summary>
    /// <returns>
    /// Whether any region came back within rule C1; when not, the area stays as it was.
    /// </returns>
    internal bool Restore(SavedRegionNode saved, Func<SavedDocument, Document?> open)
    {
        if (Regions.Any(r => r.Documents.Count > 0) || Build(saved, depth: 0) is not { } root)
        {
            return false;
        }

        root.Parent = null;
        if (root.Crossed(vertical: true, null, false) > MaximumAcross || root.Crossed(vertical: false, null, false) > MaximumAcross)
        {
            return false;
        }

        Root = root;
        var regions = Regions;
        _activeRegion = _marked is { } marked && regions.Contains(marked) ? marked : regions[0];
        _marked = null;
        _recent.Clear();
        _recent.Add(_activeRegion);
        Changed?.Invoke(this, EventArgs.Empty);
        return true;

        RegionNode? Build(SavedRegionNode node, int depth)
        {
            if (depth > 2 * MaximumAcross)
            {
                return null;
            }

            var weight = double.IsFinite(node.Weight) && node.Weight > 0 ? node.Weight : 1;
            if (node.Children is { } children)
            {
                var parts = children.Select(c => Build(c, depth + 1)).OfType<RegionNode>().ToList();
                if (parts.Count <= 1)
                {
                    if (parts.Count == 1)
                    {
                        parts[0].Weight = weight;
                    }

                    return parts.FirstOrDefault();
                }

                var split = new RegionSplit(node.IsRow) { Weight = weight };
                for (var i = 0; i < parts.Count; i++)
                {
                    split.Insert(i, parts[i]);
                }

                return split;
            }

            var region = Watch(new Region());
            region.Weight = weight;
            foreach (var each in node.Documents)
            {
                if (region.Documents.All(d => d.Id != each.Id) && open(each) is { } document)
                {
                    region.Open(document, each.IsTemporary);
                    if (each.State is { } state)
                    {
                        document.RestoreState?.Invoke(state);
                    }
                }
            }

            if (region.Documents.Count == 0)
            {
                return null;
            }

            if (region.Documents.FirstOrDefault(d => d.Id == node.Active) is { } active)
            {
                region.Select(active);
            }

            if (node.IsActiveRegion)
            {
                _marked ??= region;
            }

            return region;
        }
    }

    // The region a restore found marked active.
    private Region? _marked;

    /// <summary>
    /// Puts <paramref name="document"/> back into <paramref name="region"/> at
    /// <paramref name="index"/>, permanent, when the region is still here, or else into the
    /// active region; the region becomes active (EM2).
    /// </summary>
    internal void Return(Document document, Region? region, int index)
    {
        var target = region is not null && Regions.Contains(region) ? region : ActiveRegion;
        Activate(target);
        target.Open(document, temporary: false, target == region ? Math.Min(index, target.Documents.Count) : null);
    }

    /// <summary>
    /// Whether a document from another window's area can land on <paramref name="drop"/> here
    /// (M4, W1): onto a tab row or a region's middle, or onto an edge where a new region keeps
    /// rule C1.
    /// </summary>
    internal bool CanTakeIn(DocumentDrop drop) =>
        Regions.Contains(drop.Region) && (drop is not DropOnEdge edge || CanSplit(drop.Region, edge.Side, gone: null));

    /// <summary>
    /// Puts <paramref name="document"/>, taken out of another window's area, on
    /// <paramref name="drop"/> here, permanent; its region becomes active. When this area already
    /// shows another view of it (C9), that one comes to the front instead.
    /// </summary>
    internal void TakeIn(Document document, DocumentDrop drop)
    {
        if (BringToFront(document.Id, temporary: false) is not null)
        {
            return;
        }

        var target = drop is DropOnEdge edge ? AddBeside(edge.Region, edge.Side) : drop.Region;
        Activate(target);
        target.Open(document, temporary: false, drop is DropOnTabRow row ? row.Index : null);
        if (drop is DropOnEdge)
        {
            Changed?.Invoke(this, EventArgs.Empty);
        }
    }

    /// <summary>Makes <paramref name="region"/> the active one (C6): it got the focus.</summary>
    public void Activate(Region region)
    {
        if (!Regions.Contains(region))
        {
            throw new ArgumentException("The region is not in the area.", nameof(region));
        }

        _recent.Remove(region);
        _recent.Insert(0, region);
        if (region != _activeRegion)
        {
            _activeRegion = region;
            Changed?.Invoke(this, EventArgs.Empty);
        }
    }

    /// <summary>The region <paramref name="document"/> is open in, if any.</summary>
    public Region? RegionOf(Document document) => Regions.FirstOrDefault(r => r.Documents.Contains(document));

    /// <summary>
    /// Whether <paramref name="region"/> can be split to <paramref name="side"/>: afterwards no
    /// straight line across the area crosses more than <see cref="MaximumAcross"/> regions (C1).
    /// </summary>
    public bool CanSplit(Region region, SplitSide side) => CanSplit(region, side, gone: null);

    private bool CanSplit(Region region, SplitSide side, Region? gone)
    {
        ArgumentNullException.ThrowIfNull(region);
        var vertical = side is SplitSide.Up or SplitSide.Down;
        return Regions.Contains(region)
            && Root.Crossed(vertical: true, region, vertical, gone) <= MaximumAcross
            && Root.Crossed(vertical: false, region, vertical, gone) <= MaximumAcross;
    }

    /// <summary>
    /// Whether <paramref name="document"/> can go into a new region on <paramref name="side"/> of
    /// its own: the split keeps rule C1, and the document can show a second view (C9) or its
    /// region keeps other documents.
    /// </summary>
    public bool CanSplit(Document document, SplitSide side) =>
        RegionOf(document) is { } region
        && (document.CreateView is not null || region.Documents.Count > 1)
        && CanSplit(region, side);

    /// <summary>
    /// Split Left, Right, Up or Down (C8): a new region on <paramref name="side"/> of
    /// <paramref name="document"/>'s region, which becomes the active one, showing the document.
    /// A document with <see cref="Document.CreateView"/> stays and the new region shows a second
    /// view of it (C9); any other moves (C10). The new region and its neighbor share the neighbor's
    /// space.
    /// </summary>
    /// <returns>The new region.</returns>
    public Region Split(Document document, SplitSide side)
    {
        ArgumentNullException.ThrowIfNull(document);
        if (!CanSplit(document, side))
        {
            throw new InvalidOperationException("The document cannot be split to that side.");
        }

        var region = RegionOf(document)!;
        var created = AddBeside(region, side);
        if (document.CreateView is { } createView)
        {
            region.MakePermanent(document);
            created.Open(createView(), temporary: false);
        }
        else
        {
            var temporary = document.IsTemporary;
            region.Remove(document);
            created.Open(document, temporary);
        }

        Activate(created);
        Changed?.Invoke(this, EventArgs.Empty);
        return created;
    }

    /// <summary>
    /// Whether dropping <paramref name="document"/> on <paramref name="drop"/> moves it (M4): onto
    /// its own tab row to reorder, onto another region's tab row or middle, or onto a region's edge
    /// for a new region there within rule C1. Its own region's middle does nothing.
    /// </summary>
    public bool CanDrop(Document document, DocumentDrop drop)
    {
        ArgumentNullException.ThrowIfNull(document);
        ArgumentNullException.ThrowIfNull(drop);
        if (RegionOf(document) is not { } source || !Regions.Contains(drop.Region))
        {
            return false;
        }

        var own = source == drop.Region;
        return drop switch
        {
            DropOnTabRow => !own || source.Documents.Count > 1,
            DropOnRegion => !own,
            // Onto its own region's edge: Split (M1). Onto another's: its region may empty and go.
            DropOnEdge edge => own
                ? CanSplit(document, edge.Side)
                : CanSplit(drop.Region, edge.Side, source.Documents.Count == 1 ? source : null),
            _ => false,
        };
    }

    /// <summary>
    /// Drops <paramref name="document"/> on <paramref name="drop"/>, if <see cref="CanDrop"/>
    /// allows. A document moved into another region becomes permanent and its region active; a
    /// region left empty disappears (C7).
    /// </summary>
    /// <returns>Whether it moved.</returns>
    public bool Drop(Document document, DocumentDrop drop)
    {
        if (!CanDrop(document, drop))
        {
            return false;
        }

        var source = RegionOf(document)!;
        switch (drop)
        {
            case DropOnTabRow row when row.Region == source:
                source.Reorder(document, row.Index);
                break;
            case DropOnTabRow row:
                Move(document, row.Region, row.Index);
                break;
            case DropOnRegion middle:
                Move(document, middle.Region);
                break;
            case DropOnEdge edge when edge.Region == source:
                Split(document, edge.Side);
                break;
            case DropOnEdge edge:
                var created = AddBeside(edge.Region, edge.Side);
                // Active first: if the source empties, it goes and this one stays active.
                Activate(created);
                source.Remove(document);
                created.Open(document, temporary: false);
                Changed?.Invoke(this, EventArgs.Empty);
                break;
        }

        return true;
    }

    /// <summary>A new, empty region on <paramref name="side"/> of <paramref name="region"/>, sharing its space.</summary>
    private Region AddBeside(Region region, SplitSide side)
    {
        var created = Watch(new Region());
        var isRow = side is SplitSide.Left or SplitSide.Right;
        var before = side is SplitSide.Left or SplitSide.Up;
        if (region.Parent is { } parent && parent.IsRow == isRow)
        {
            created.Weight = region.Weight / 2;
            region.Weight /= 2;
            parent.Insert(parent.IndexOf(region) + (before ? 0 : 1), created);
        }
        else
        {
            var split = new RegionSplit(isRow) { Weight = region.Weight };
            Replace(region, split);
            region.Weight = 1;
            created.Weight = 1;
            split.Insert(0, before ? created : region);
            split.Insert(1, before ? region : created);
        }

        return created;
    }

    /// <summary>
    /// The region before (<paramref name="offset"/> -1) or after (+1) <paramref name="region"/>,
    /// left to right and top to bottom; <see langword="null"/> past the ends.
    /// </summary>
    public Region? RegionNextTo(Region region, int offset)
    {
        var regions = Regions.ToList();
        var index = regions.IndexOf(region) + offset;
        return regions.Contains(region) && index >= 0 && index < regions.Count ? regions[index] : null;
    }

    /// <summary>
    /// Move to Previous or Next Region (C8): takes <paramref name="document"/> out of its region
    /// and into <paramref name="target"/>, which becomes active; the document becomes permanent.
    /// When <paramref name="target"/> already shows another view of it (C9), the moved view closes
    /// and that one comes to the front. A region left empty disappears (C7).
    /// </summary>
    public void Move(Document document, Region target) => Move(document, target, index: null);

    private void Move(Document document, Region target, int? index)
    {
        ArgumentNullException.ThrowIfNull(document);
        ArgumentNullException.ThrowIfNull(target);
        var source = RegionOf(document) ?? throw new ArgumentException("The document is not open.", nameof(document));
        if (source == target || !Regions.Contains(target))
        {
            return;
        }

        var shown = target.Documents.FirstOrDefault(d => d.Id == document.Id);
        // Activate first: if the source empties, the target is the region active before it.
        Activate(target);
        source.Remove(document);
        target.Open(shown ?? document, temporary: false, shown is null ? index : null);
    }

    /// <summary>
    /// Where each region and each edge between regions goes in an area of
    /// <paramref name="width"/> × <paramref name="height"/> pixels, in whole pixels.
    /// </summary>
    public (IReadOnlyList<RegionSlot> Regions, IReadOnlyList<RegionEdge> Edges) Arrange(double width, double height)
    {
        var regions = new List<RegionSlot>();
        var edges = new List<RegionEdge>();
        Place(Root, 0, 0, Math.Round(width), Math.Round(height));
        return (regions, edges);

        void Place(RegionNode node, double left, double top, double w, double h)
        {
            if (node is Region region)
            {
                regions.Add(new RegionSlot(region, left, top, w, h));
                return;
            }

            var split = (RegionSplit)node;
            var size = split.IsRow ? w : h;
            split.LastSize = size;
            var total = split.Children.Sum(c => c.Weight);
            var start = 0.0;
            var used = 0.0;
            for (var i = 0; i < split.Children.Count; i++)
            {
                used += split.Children[i].Weight;
                // Whole pixels: each edge is rounded, so the sizes add up to the split's.
                var end = i == split.Children.Count - 1 ? size : Math.Round(size * used / total);
                if (split.IsRow)
                {
                    Place(split.Children[i], left + start, top, end - start, h);
                }
                else
                {
                    Place(split.Children[i], left, top + start, w, end - start);
                }

                if (i < split.Children.Count - 1)
                {
                    edges.Add(split.IsRow
                        ? new RegionEdge(split, i, left + end, top, h)
                        : new RegionEdge(split, i, left, top + end, w));
                }

                start = end;
            }
        }
    }

    /// <summary>
    /// Moves the edge after child <paramref name="index"/> of <paramref name="split"/> by
    /// <paramref name="distance"/> pixels (right or down is positive), trading size between the two
    /// children; neither goes below <see cref="MinimumRegionSize"/> for each region it holds
    /// across. Call <see cref="Arrange"/> first, so the split's size is known.
    /// </summary>
    public void MoveEdge(RegionSplit split, int index, double distance)
    {
        ArgumentNullException.ThrowIfNull(split);
        if (split.LastSize <= 0 || index < 0 || index >= split.Children.Count - 1)
        {
            return;
        }

        var a = split.Children[index];
        var b = split.Children[index + 1];
        var perPixel = split.Children.Sum(c => c.Weight) / split.LastSize;
        var pair = a.Weight + b.Weight;
        var minimumA = MinimumRegionSize * a.Crossed(!split.IsRow, null, false) * perPixel;
        var minimumB = MinimumRegionSize * b.Crossed(!split.IsRow, null, false) * perPixel;
        if (minimumA + minimumB > pair)
        {
            return;
        }

        var weight = Math.Clamp(a.Weight + (distance * perPixel), minimumA, pair - minimumB);
        a.Weight = weight;
        b.Weight = pair - weight;
    }

    private Region Watch(Region region)
    {
        region.Changed += (_, _) =>
        {
            DocumentsChanged?.Invoke(this, EventArgs.Empty);
            if (region.Documents.Count == 0)
            {
                Remove(region);
            }
        };
        return region;
    }

    /// <summary>
    /// Takes an empty region out of the tree (C7): its siblings take its space in proportion to
    /// theirs, and a split left with one child gives way to it. The last region stays.
    /// </summary>
    private void Remove(Region region)
    {
        if (region.Parent is not { } parent)
        {
            return;
        }

        var index = parent.IndexOf(region);
        parent.RemoveAt(index);
        var rest = parent.Children.Sum(c => c.Weight);
        foreach (var child in parent.Children)
        {
            child.Weight *= (rest + region.Weight) / rest;
        }

        if (parent.Children.Count == 1)
        {
            var only = parent.Children[0];
            parent.RemoveAt(0);
            only.Weight = parent.Weight;
            if (only is RegionSplit inner && parent.Parent is { } grand && grand.IsRow == inner.IsRow)
            {
                // A row in a row (or a column in a column) joins it.
                var at = grand.IndexOf(parent);
                grand.RemoveAt(at);
                var innerTotal = inner.Children.Sum(c => c.Weight);
                foreach (var child in inner.Children.ToList())
                {
                    child.Weight = child.Weight / innerTotal * parent.Weight;
                    grand.Insert(at++, child);
                }
            }
            else
            {
                Replace(parent, only);
            }
        }

        _recent.Remove(region);
        if (_activeRegion == region)
        {
            _activeRegion = _recent.FirstOrDefault() ?? Regions[0];
            _recent.Remove(_activeRegion);
            _recent.Insert(0, _activeRegion);
        }

        Changed?.Invoke(this, EventArgs.Empty);
    }

    private void Replace(RegionNode old, RegionNode node)
    {
        if (old.Parent is { } parent)
        {
            var index = parent.IndexOf(old);
            parent.RemoveAt(index);
            parent.Insert(index, node);
        }
        else
        {
            node.Parent = null;
            Root = node;
        }

        old.Parent = null;
    }

    private static IEnumerable<Region> Leaves(RegionNode node) => node switch
    {
        Region region => [region],
        RegionSplit split => split.Children.SelectMany(Leaves),
        _ => [],
    };
}

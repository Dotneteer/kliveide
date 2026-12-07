namespace Klive.Layout;

/// <summary>
/// The main window's documents and the pop-out windows' (rules W1-W3): each window has a
/// <see cref="DocumentArea"/> of its own, with regions and tab rows. A document pops out into a
/// new window and moves back with Move to Main Window; a pop-out window closes when its last
/// document leaves it, and closing it closes its documents, asking about unsaved ones first. At
/// most <see cref="MaximumPopOuts"/> pop-out windows are open at once. A document that cannot be
/// closed, the emulator, pops out alone into a window of its own with no regions
/// (<see cref="Alone"/>, EM2, EM3), and goes back when that window closes.
/// </summary>
public sealed class DocumentWindows
{
    /// <summary>The most pop-out windows open at once (W2).</summary>
    public const int MaximumPopOuts = 16;

    private readonly List<DocumentArea> _popOuts = [];

    // Every area, in the order their windows were last active, the latest first.
    private readonly List<DocumentArea> _recent = [];

    // Where the document popped out alone came from, to go back to (EM2).
    private Region? _cameFrom;
    private int _cameFromIndex;

    /// <summary>The windows of <paramref name="main"/>, the main window's area, with no pop-out window yet.</summary>
    public DocumentWindows(DocumentArea main)
    {
        ArgumentNullException.ThrowIfNull(main);
        Main = main;
        main.Windows = this;
        ActiveArea = main;
        _recent.Add(main);
    }

    /// <summary>Raised when a document popped out: the argument is the new window's area, which the app shows.</summary>
    public event EventHandler<DocumentArea>? PoppedOut;

    /// <summary>Raised when a pop-out window's area is gone: its window closes.</summary>
    public event EventHandler<DocumentArea>? Closed;

    /// <summary>
    /// Raised when an area's document was brought to the front by an opening or a move: the app
    /// activates its window.
    /// </summary>
    public event EventHandler<DocumentArea>? BroughtToFront;

    /// <summary>Raised when a document popped out alone (EM2): the app shows its window.</summary>
    public event EventHandler<Document>? PoppedOutAlone;

    /// <summary>
    /// Raised when the document popped out alone goes back, before it is put into a region: its
    /// window lets go of it and closes.
    /// </summary>
    public event EventHandler<Document>? AloneClosed;

    /// <summary>Raised when the document popped out alone was asked to the front: the app activates its window (C3).</summary>
    public event EventHandler<Document>? AloneBroughtToFront;

    /// <summary>Raised when the pop-out windows or the active area changed.</summary>
    public event EventHandler? Changed;

    /// <summary>The main window's area.</summary>
    public DocumentArea Main { get; }

    /// <summary>The pop-out windows' areas, in the order they opened.</summary>
    public IReadOnlyList<DocumentArea> PopOuts => _popOuts;

    /// <summary>Every window's area: the main window's first.</summary>
    public IReadOnlyList<DocumentArea> Areas => [Main, .. _popOuts];

    /// <summary>The area of the window that was active last; commands such as Save act on its active document (C6).</summary>
    public DocumentArea ActiveArea { get; private set; }

    /// <summary>Every area, in the order their windows were last active: the latest first.</summary>
    public IReadOnlyList<DocumentArea> ByRecency => _recent;

    /// <summary>The active area's active document.</summary>
    public Document? ActiveDocument => ActiveArea.ActiveDocument;

    /// <summary>The document in a window of its own (EM2, EM3), the emulator; <see langword="null"/> while none is.</summary>
    public Document? Alone { get; private set; }

    /// <summary>The pop-out windows open: the areas' and the one of the document popped out alone (W2).</summary>
    public int PopOutCount => _popOuts.Count + (Alone is null ? 0 : 1);

    /// <summary>The area <paramref name="document"/> is open in, if any.</summary>
    public DocumentArea? AreaOf(Document document) => Areas.FirstOrDefault(a => a.RegionOf(document) is not null);

    /// <summary>Whether <paramref name="area"/> is a pop-out window's.</summary>
    public bool IsPopOut(DocumentArea area) => _popOuts.Contains(area);

    /// <summary>
    /// Whether <paramref name="document"/> can pop out (W1, W2): it is open, fewer than
    /// <see cref="MaximumPopOuts"/> pop-out windows are open, and it is not alone in a pop-out
    /// window already. A document that cannot be closed, the emulator, pops out alone (EM2).
    /// </summary>
    public bool CanPopOut(Document document)
    {
        ArgumentNullException.ThrowIfNull(document);
        return PopOutCount < MaximumPopOuts && AreaOf(document) is { } area
            && !(IsPopOut(area) && area.Regions.Sum(r => r.Documents.Count) == 1);
    }

    /// <summary>
    /// Pop Out (C8, W1): takes <paramref name="document"/> out of its region, which disappears if
    /// emptied (C7), into a new window's area, which becomes the active one. A document that
    /// cannot be closed, the emulator, pops out alone instead, into a window with no regions
    /// (EM2, EM3): it is then <see cref="Alone"/>.
    /// </summary>
    /// <returns>The new area; <see langword="null"/> when <see cref="CanPopOut"/> says no or the document popped out alone.</returns>
    public DocumentArea? PopOut(Document document)
    {
        if (!CanPopOut(document))
        {
            return null;
        }

        if (!document.CanClose)
        {
            PopOutAlone(document);
            return null;
        }

        AreaOf(document)!.Take(document);
        var area = NewPopOut();
        area.Receive(document);
        Add(area);
        return area;
    }

    private DocumentArea NewPopOut()
    {
        var area = new DocumentArea(Main.MinimumRegionSize) { Windows = this };
        // A pop-out window whose last document leaves goes away.
        area.DocumentsChanged += (_, _) =>
        {
            if (IsPopOut(area) && area.Regions.All(r => r.Documents.Count == 0))
            {
                Remove(area);
            }
        };
        return area;
    }

    private void Add(DocumentArea popOut)
    {
        _popOuts.Add(popOut);
        ActiveArea = popOut;
        _recent.Insert(0, popOut);
        PoppedOut?.Invoke(this, popOut);
        Changed?.Invoke(this, EventArgs.Empty);
    }

    /// <summary>
    /// Every window's regions and documents as the settings save them (S1);
    /// <paramref name="windowOf"/> gives a pop-out window's place and size, and
    /// <paramref name="aloneWindow"/> the window of the document popped out alone, if there is one.
    /// </summary>
    public SavedDocuments Save(Func<DocumentArea, SavedWindow?> windowOf, SavedWindow? aloneWindow)
    {
        ArgumentNullException.ThrowIfNull(windowOf);
        return new()
        {
            Main = Main.Save(),
            PopOuts = [.. _popOuts.Select(area => new SavedPopOut { Window = windowOf(area), Root = area.Save() })],
            EmulatorWindow = Alone is null ? null : aloneWindow ?? new SavedWindow(),
        };
    }

    /// <summary>
    /// Brings back the saved windows (S1) while the main window's area holds nothing and no
    /// pop-out window is open: the main window's regions, then each pop-out window's, which the
    /// app shows as <see cref="PoppedOut"/> says. <paramref name="open"/> makes the document of an
    /// id, or gives <see langword="null"/> for one that cannot come back; an id saved more than
    /// once comes back as a second view (C9), or not at all if the document has none. A document
    /// that cannot be closed goes into no pop-out window (EM3). The main window's area becomes the
    /// active one. Where the document popped out alone goes is the app's to say.
    /// <paramref name="placed"/>, if given, learns each pop-out window's saved place before
    /// <see cref="PoppedOut"/> is raised for it.
    /// </summary>
    /// <returns>
    /// Whether the main window's regions came back; when not, nothing did, and the caller opens
    /// the default documents.
    /// </returns>
    public bool Restore(SavedDocuments saved, Func<string, Document?> open, Action<DocumentArea, SavedWindow?>? placed = null)
    {
        ArgumentNullException.ThrowIfNull(saved);
        ArgumentNullException.ThrowIfNull(open);
        if (_popOuts.Count > 0 || Alone is not null)
        {
            return false;
        }

        var made = new Dictionary<string, Document>();
        if (!Main.Restore(saved.Main, each => Make(each, inPopOut: false)))
        {
            return false;
        }

        foreach (var popOut in saved.PopOuts.Take(MaximumPopOuts - (saved.EmulatorWindow is null ? 0 : 1)))
        {
            var area = NewPopOut();
            if (area.Restore(popOut.Root, each => Make(each, inPopOut: true)))
            {
                placed?.Invoke(area, popOut.Window);
                Add(area);
            }
        }

        Activate(Main);
        return true;

        Document? Make(SavedDocument each, bool inPopOut)
        {
            if (made.TryGetValue(each.Id, out var first))
            {
                return inPopOut && !first.CanClose ? null : first.CreateView?.Invoke();
            }

            if (open(each.Id) is not { } document || (inPopOut && !document.CanClose) || AreaOf(document) is not null)
            {
                return null;
            }

            made[each.Id] = document;
            return document;
        }
    }

    // EM2: out of its region, which goes if emptied (C7), into a window of its own; its region and
    // place are kept to go back to.
    private void PopOutAlone(Document document)
    {
        var area = AreaOf(document)!;
        _cameFrom = area.RegionOf(document);
        _cameFromIndex = _cameFrom!.Documents.ToList().IndexOf(document);
        area.Take(document);
        Alone = document;
        PoppedOutAlone?.Invoke(this, document);
        Changed?.Invoke(this, EventArgs.Empty);
    }

    /// <summary>
    /// Closing the window of the document popped out alone puts it back (EM2), since it cannot be
    /// closed (EM1): into the main window's region it came from, at its place, or into the active
    /// region if that one is gone. The region becomes active and the main window comes to the front.
    /// </summary>
    public void PutBack()
    {
        if (Alone is not { } document)
        {
            return;
        }

        Alone = null;
        AloneClosed?.Invoke(this, document);
        Main.Return(document, _cameFrom, _cameFromIndex);
        _cameFrom = null;
        Activate(Main);
        BroughtToFront?.Invoke(this, Main);
        Changed?.Invoke(this, EventArgs.Empty);
    }

    /// <summary>Whether <paramref name="document"/> is in a pop-out window, so it can move to the main window (W3).</summary>
    public bool CanMoveToMain(Document document) => AreaOf(document) is { } area && IsPopOut(area);

    /// <summary>
    /// Move to Main Window (W3): takes <paramref name="document"/> out of its pop-out window into
    /// the main window's active region, permanent, and brings the main window to the front. When
    /// the main window already shows another view of it (C9), the moved view closes and that one
    /// comes to the front.
    /// </summary>
    public void MoveToMain(Document document)
    {
        if (!CanMoveToMain(document))
        {
            return;
        }

        AreaOf(document)!.Take(document);
        if (Main.BringToFront(document.Id, temporary: false) is null)
        {
            Main.Receive(document);
        }

        Activate(Main);
        BroughtToFront?.Invoke(this, Main);
    }

    /// <summary>
    /// Whether <paramref name="document"/> can be dropped on <paramref name="drop"/> in
    /// <paramref name="target"/>'s window (M4, M5): within its own window as
    /// <see cref="DocumentArea.CanDrop"/> says; into another window's tab row, region or region's
    /// edge (W1), within rule C1. The emulator goes into no pop-out window: it gets one of its own
    /// (EM3).
    /// </summary>
    public bool CanDrop(Document document, DocumentArea target, DocumentDrop drop)
    {
        ArgumentNullException.ThrowIfNull(document);
        ArgumentNullException.ThrowIfNull(target);
        ArgumentNullException.ThrowIfNull(drop);
        if (AreaOf(document) is not { } source || !Areas.Contains(target))
        {
            return false;
        }

        return source == target
            ? target.CanDrop(document, drop)
            : (target == Main || document.CanClose) && target.CanTakeIn(drop);
    }

    /// <summary>
    /// Drops <paramref name="document"/> on <paramref name="drop"/> in <paramref name="target"/>'s
    /// window, if <see cref="CanDrop"/> allows. Into another window, it leaves its own, which goes
    /// if it was a pop-out window's last document, and the target window comes to the front.
    /// </summary>
    /// <returns>Whether it moved.</returns>
    public bool Drop(Document document, DocumentArea target, DocumentDrop drop)
    {
        if (!CanDrop(document, target, drop))
        {
            return false;
        }

        var source = AreaOf(document)!;
        if (source == target)
        {
            return target.Drop(document, drop);
        }

        source.Take(document);
        target.TakeIn(document, drop);
        Activate(target);
        BroughtToFront?.Invoke(this, target);
        return true;
    }

    /// <summary>
    /// Closing a pop-out window (W3) closes its documents, asking about each as its tab's close
    /// button does; an answer that keeps one open keeps the window open.
    /// </summary>
    /// <returns>Whether the window's documents all closed, so it is gone.</returns>
    public async Task<bool> CloseAsync(DocumentArea popOut)
    {
        ArgumentNullException.ThrowIfNull(popOut);
        foreach (var region in popOut.Regions.ToList())
        {
            if (IsPopOut(popOut) && !await region.CloseAllAsync().ConfigureAwait(true))
            {
                return false;
            }
        }

        return !IsPopOut(popOut);
    }

    /// <summary>Makes <paramref name="area"/>'s window the active one, as when it gets the focus.</summary>
    public void Activate(DocumentArea area)
    {
        ArgumentNullException.ThrowIfNull(area);
        if (area != ActiveArea && Areas.Contains(area))
        {
            ActiveArea = area;
            _recent.Remove(area);
            _recent.Insert(0, area);
            Changed?.Invoke(this, EventArgs.Empty);
        }
    }

    /// <summary>
    /// Brings the document of <paramref name="id"/> to the front in another area than
    /// <paramref name="asking"/>, whose window comes to the front (C10).
    /// </summary>
    internal Document? BringToFrontElsewhere(DocumentArea asking, string id, bool temporary)
    {
        if (Alone is { } alone && alone.Id == id)
        {
            AloneBroughtToFront?.Invoke(this, alone);
            return alone;
        }

        foreach (var area in Areas.Where(a => a != asking))
        {
            if (area.BringToFront(id, temporary) is { } open)
            {
                Activate(area);
                BroughtToFront?.Invoke(this, area);
                return open;
            }
        }

        return null;
    }

    private void Remove(DocumentArea area)
    {
        _popOuts.Remove(area);
        _recent.Remove(area);
        if (ActiveArea == area)
        {
            ActiveArea = _recent[0];
        }

        Closed?.Invoke(this, area);
        Changed?.Invoke(this, EventArgs.Empty);
    }
}

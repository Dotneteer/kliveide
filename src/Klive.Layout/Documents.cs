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
public sealed class Region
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
    internal void Open(Document document, bool temporary)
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
            _documents.Add(document);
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

    /// <summary>Makes a temporary tab permanent (C5): double-clicking it does this.</summary>
    public void MakePermanent(Document document)
    {
        if (_documents.Contains(document))
        {
            document.SetTemporary(false);
        }
    }

    /// <summary>
    /// Closes <paramref name="document"/>. When it was active, the document active before it
    /// becomes active.
    /// </summary>
    public void Close(Document document)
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
        if (!_documents.Contains(document) || (document.ConfirmClose is { } confirm && !await confirm()))
        {
            return false;
        }

        Close(document);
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
}

/// <summary>
/// The main content area's documents (rules C1, C6): its regions and the active one, which
/// openings go into.
/// </summary>
public sealed class DocumentArea
{
    private readonly List<Region> _regions = [];

    /// <summary>Creates the area with one empty region, which is active.</summary>
    public DocumentArea()
    {
        ActiveRegion = new Region();
        Add(ActiveRegion);
    }

    /// <summary>Raised when a region was added or another one activated.</summary>
    public event EventHandler? Changed;

    /// <summary>Raised when any region's documents changed: opened, closed, selected or changed.</summary>
    public event EventHandler? DocumentsChanged;

    /// <summary>The regions.</summary>
    public IReadOnlyList<Region> Regions => _regions;

    /// <summary>The region that last had the focus (C6); openings go into it.</summary>
    public Region ActiveRegion { get; private set; }

    /// <summary>The active region's active document, which commands such as Save act on (C6).</summary>
    public Document? ActiveDocument => ActiveRegion.Active;

    /// <summary>
    /// Opens <paramref name="document"/>, temporary for a single-click opening (C5). A document
    /// with the same id that is already open is brought to the front in its region, which becomes
    /// active (C10); anything else goes into the active region (C6).
    /// </summary>
    /// <returns>The document shown: <paramref name="document"/>, or the one already open.</returns>
    public Document Open(Document document, bool temporary = false)
    {
        ArgumentNullException.ThrowIfNull(document);
        foreach (var region in _regions)
        {
            if (region.Documents.FirstOrDefault(d => d.Id == document.Id) is { } open)
            {
                region.Open(open, temporary);
                Activate(region);
                return open;
            }
        }

        ActiveRegion.Open(document, temporary);
        return document;
    }

    /// <summary>Makes <paramref name="region"/> the active one (C6): it got the focus.</summary>
    public void Activate(Region region)
    {
        if (!_regions.Contains(region))
        {
            throw new ArgumentException("The region is not in the area.", nameof(region));
        }

        if (region != ActiveRegion)
        {
            ActiveRegion = region;
            Changed?.Invoke(this, EventArgs.Empty);
        }
    }

    /// <summary>Adds an empty region; splitting (step 16) replaces it.</summary>
    internal Region AddRegion()
    {
        var region = new Region();
        Add(region);
        Changed?.Invoke(this, EventArgs.Empty);
        return region;
    }

    private void Add(Region region)
    {
        _regions.Add(region);
        region.Changed += (_, _) => DocumentsChanged?.Invoke(this, EventArgs.Empty);
    }
}

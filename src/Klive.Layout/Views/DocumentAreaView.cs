using Avalonia;
using Avalonia.Controls;
using Avalonia.Threading;

namespace Klive.Layout.Views;

/// <summary>
/// The main content area (rules C1, C6, C7): a <see cref="RegionView"/> for each region of a
/// <see cref="DocumentArea"/>, where the area's arrangement puts it, the active one with the
/// <c>active</c> class, and a <see cref="LayoutSplitter"/> over each edge between regions.
/// Dragging a tab moves its document (M4): the place it would land shows a
/// <see cref="DropHighlight"/>, and a place that refuses it shows none (M5).
/// </summary>
public sealed class DocumentAreaView : Control
{
    /// <summary>The documents to show.</summary>
    public static readonly StyledProperty<DocumentArea?> AreaProperty =
        AvaloniaProperty.Register<DocumentAreaView, DocumentArea?>(nameof(Area));

    /// <summary>The thickness of the splitters on the edges between regions.</summary>
    public static readonly StyledProperty<double> SplitterThicknessProperty =
        AvaloniaProperty.Register<DocumentAreaView, double>(nameof(SplitterThickness), 4);

    /// <summary>How far the mouse moves with a tab pressed before the tab is dragged, in pixels.</summary>
    public const double DragThreshold = 4;

    /// <summary>The share of a region's width or height, from an edge, that drops onto that edge.</summary>
    public const double EdgeShare = 0.25;

    /// <summary>
    /// How far a tab row scrolls at each <see cref="AutoScrollInterval"/> while a dragged tab is
    /// held near one of its ends, in pixels.
    /// </summary>
    public const double AutoScrollStep = 8;

    /// <summary>How often a tab row scrolls while a dragged tab is held near one of its ends.</summary>
    public static readonly TimeSpan AutoScrollInterval = TimeSpan.FromMilliseconds(20);

    private readonly Dictionary<Region, RegionView> _views = [];
    private readonly List<LayoutSplitter> _splitters = [];
    private Document? _pressed;
    private Point _pressedAt;
    private Point _draggedAt;
    private Rect _highlightRect;
    private readonly DispatcherTimer _autoScroll;

    static DocumentAreaView() => AffectsMeasure<DocumentAreaView>(SplitterThicknessProperty);

    /// <summary>Creates the view, with its drop highlight hidden.</summary>
    public DocumentAreaView()
    {
        DropHighlight = new Border { Classes = { "dropHighlight" }, IsHitTestVisible = false, IsVisible = false, ZIndex = 2 };
        VisualChildren.Add(DropHighlight);
        LogicalChildren.Add(DropHighlight);
        _autoScroll = new DispatcherTimer { Interval = AutoScrollInterval };
        _autoScroll.Tick += (_, _) => AutoScroll();
    }

    /// <summary>
    /// Where a dragged tab would land (M5): a region's middle or half of it toward an edge, or, on
    /// a tab row, a bar where the tab would go (the <c>insert</c> class). Hidden when the place
    /// refuses the document.
    /// </summary>
    public Border DropHighlight { get; }

    /// <summary>The document whose tab is being dragged; <see langword="null"/> when none is.</summary>
    public Document? DraggedDocument { get; private set; }

    /// <summary>The documents to show.</summary>
    public DocumentArea? Area
    {
        get => GetValue(AreaProperty);
        set => SetValue(AreaProperty, value);
    }

    /// <summary>The thickness of the splitters on the edges between regions.</summary>
    public double SplitterThickness
    {
        get => GetValue(SplitterThicknessProperty);
        set => SetValue(SplitterThicknessProperty, value);
    }

    /// <summary>The splitters, one for each edge between regions, in the arrangement's order.</summary>
    public IReadOnlyList<LayoutSplitter> Splitters => _splitters;

    /// <summary>The view of <paramref name="region"/>.</summary>
    public RegionView ViewOf(Region region) => _views[region];

    /// <summary>
    /// Where a tab dropped at <paramref name="point"/> (in this view's coordinates) goes: onto a
    /// tab row before the tab whose middle is right of it, onto a region's edge within
    /// <see cref="EdgeShare"/> of it, or onto its middle; <see langword="null"/> outside every
    /// region.
    /// </summary>
    public DocumentDrop? DropAt(Point point)
    {
        if (_views.Values.FirstOrDefault(v => v.Bounds.Contains(point)) is not { } view)
        {
            return null;
        }

        var region = view.Region;
        if (BoundsIn(view.TabRow).Contains(point))
        {
            var index = region.Documents.Count(d => BoundsIn(view.TabOf(d)).Center.X < point.X);
            return new DropOnTabRow(region, index);
        }

        var body = BoundsIn(view.Body);
        var shares = new (SplitSide Side, double Share)[]
        {
            (SplitSide.Left, (point.X - body.Left) / body.Width),
            (SplitSide.Right, (body.Right - point.X) / body.Width),
            (SplitSide.Up, (point.Y - body.Top) / body.Height),
            (SplitSide.Down, (body.Bottom - point.Y) / body.Height),
        };
        var nearest = shares.MinBy(s => s.Share);
        return nearest.Share < EdgeShare ? new DropOnEdge(region, nearest.Side) : new DropOnRegion(region);
    }

    /// <summary>A tab was pressed: a drag of <paramref name="document"/> may start from <paramref name="point"/>.</summary>
    internal void PressTab(Document document, Point point)
    {
        _pressed = document;
        _pressedAt = point;
    }

    /// <summary>The mouse moved with a tab pressed: past the threshold the drag starts, and the highlight follows.</summary>
    internal void MoveTab(Point point)
    {
        if (_pressed is null || Area is not { } area)
        {
            return;
        }

        if (DraggedDocument is null)
        {
            if (Math.Abs(point.X - _pressedAt.X) < DragThreshold && Math.Abs(point.Y - _pressedAt.Y) < DragThreshold)
            {
                return;
            }

            DraggedDocument = _pressed;
            _autoScroll.Start();
        }

        _draggedAt = point;
        Follow(area);
    }

    /// <summary>
    /// Held near either end of a tab row whose tabs do not all fit, a dragged tab scrolls the row
    /// one <see cref="AutoScrollStep"/> that way, so every place in it can be reached; the
    /// highlight follows. The ends are as wide as the row is high.
    /// </summary>
    /// <returns>Whether the row scrolled.</returns>
    internal bool AutoScroll()
    {
        if (DraggedDocument is null || Area is not { } area
            || _views.Values.FirstOrDefault(v => BoundsIn(v.TabRow).Contains(_draggedAt)) is not { } view)
        {
            return false;
        }

        var scroller = view.TabScroller;
        var tabs = BoundsIn(scroller);
        var step = _draggedAt.X < tabs.Left + tabs.Height ? -AutoScrollStep
            : _draggedAt.X > tabs.Right - tabs.Height ? AutoScrollStep
            : 0;
        var offset = Math.Clamp(scroller.Offset.X + step, 0, Math.Max(0, scroller.Extent.Width - scroller.Viewport.Width));
        if (offset == scroller.Offset.X)
        {
            return false;
        }

        scroller.Offset = scroller.Offset.WithX(offset);
        // The tabs move now, so the highlight is placed by where they are.
        scroller.UpdateLayout();
        Follow(area);
        return true;
    }

    private void Follow(DocumentArea area) =>
        ShowHighlight(DraggedDocument is { } dragged && DropAt(_draggedAt) is { } drop && area.CanDrop(dragged, drop) ? drop : null);

    /// <summary>The tab was let go: a drag drops its document where the highlight is.</summary>
    /// <returns>Whether a drag ended, so the press is not a click.</returns>
    internal bool ReleaseTab(Point point)
    {
        var dragged = DraggedDocument;
        EndDrag();
        if (dragged is null || Area is not { } area)
        {
            return false;
        }

        if (DropAt(point) is { } drop)
        {
            area.Drop(dragged, drop);
        }

        return true;
    }

    /// <summary>Ends a drag without dropping, as when the mouse capture is lost.</summary>
    internal void EndDrag()
    {
        _pressed = null;
        DraggedDocument = null;
        _autoScroll.Stop();
        ShowHighlight(null);
    }

    private void ShowHighlight(DocumentDrop? drop)
    {
        DropHighlight.IsVisible = drop is not null;
        DropHighlight.Classes.Set("insert", drop is DropOnTabRow);
        if (drop is null)
        {
            return;
        }

        var view = _views[drop.Region];
        var body = BoundsIn(view.Body);
        _highlightRect = drop switch
        {
            DropOnTabRow row => InsertBar(view, row.Index),
            DropOnEdge { Side: SplitSide.Left } => body.WithWidth(body.Width / 2),
            DropOnEdge { Side: SplitSide.Right } => new Rect(body.Center.X, body.Top, body.Width / 2, body.Height),
            DropOnEdge { Side: SplitSide.Up } => body.WithHeight(body.Height / 2),
            DropOnEdge { Side: SplitSide.Down } => new Rect(body.Left, body.Center.Y, body.Width, body.Height / 2),
            _ => body,
        };
        InvalidateArrange();
    }

    // A bar as thick as a splitter where the tab would go: before the tab at the index, or after the last.
    private Rect InsertBar(RegionView view, int index)
    {
        var row = BoundsIn(view.TabRow);
        // Kept where the tabs show: a place scrolled out of sight is marked at the end it is past.
        var shown = BoundsIn(view.TabScroller);
        var documents = view.Region.Documents;
        var x = index < documents.Count
            ? BoundsIn(view.TabOf(documents[index])).Left
            : documents.Count > 0 ? BoundsIn(view.TabOf(documents[^1])).Right : row.Left;
        var left = Math.Clamp(x - (SplitterThickness / 2), shown.Left, Math.Max(shown.Left, shown.Right - SplitterThickness));
        return new Rect(left, row.Top, SplitterThickness, row.Height);
    }

    private Rect BoundsIn(Visual visual) =>
        visual.TranslatePoint(default, this) is { } topLeft ? new Rect(topLeft, visual.Bounds.Size) : default;

    /// <inheritdoc/>
    protected override void OnPropertyChanged(AvaloniaPropertyChangedEventArgs change)
    {
        base.OnPropertyChanged(change);
        if (change.Property == AreaProperty)
        {
            if (change.OldValue is DocumentArea old)
            {
                old.Changed -= OnChanged;
            }

            if (change.NewValue is DocumentArea area)
            {
                area.Changed += OnChanged;
            }

            foreach (var view in _views.Values)
            {
                Remove(view);
            }

            _views.Clear();
            Sync();
        }
    }

    /// <inheritdoc/>
    protected override Size MeasureOverride(Size availableSize)
    {
        var size = new Size(
            double.IsInfinity(availableSize.Width) ? 0 : availableSize.Width,
            double.IsInfinity(availableSize.Height) ? 0 : availableSize.Height);
        if (Area is { } area)
        {
            var (regions, edges) = area.Arrange(size.Width, size.Height);
            foreach (var slot in regions)
            {
                _views[slot.Region].Measure(new Size(slot.Width, slot.Height));
            }

            Measure(edges);
        }

        DropHighlight.Measure(size);
        return size;
    }

    /// <inheritdoc/>
    protected override Size ArrangeOverride(Size finalSize)
    {
        if (Area is not { } area)
        {
            return finalSize;
        }

        DropHighlight.Arrange(_highlightRect);
        var (regions, edges) = area.Arrange(finalSize.Width, finalSize.Height);
        foreach (var slot in regions)
        {
            _views[slot.Region].Arrange(new Rect(slot.Left, slot.Top, slot.Width, slot.Height));
        }

        var half = SplitterThickness / 2;
        for (var i = 0; i < edges.Count && i < _splitters.Count; i++)
        {
            var edge = edges[i];
            _splitters[i].Arrange(edge.IsHorizontal
                ? new Rect(edge.Left, edge.Top - half, edge.Length, SplitterThickness)
                : new Rect(edge.Left - half, edge.Top, SplitterThickness, edge.Length));
        }

        return finalSize;
    }

    private void OnChanged(object? sender, EventArgs e) => Sync();

    private void Sync()
    {
        if (Area is not { } area)
        {
            return;
        }

        var regions = area.Regions;
        foreach (var gone in _views.Keys.Except(regions).ToList())
        {
            Remove(_views[gone]);
            _views.Remove(gone);
        }

        foreach (var region in regions.Where(r => !_views.ContainsKey(r)))
        {
            var view = new RegionView(region, area, this);
            _views[region] = view;
            VisualChildren.Add(view);
            LogicalChildren.Add(view);
        }

        foreach (var (region, view) in _views)
        {
            view.SetActive(region == area.ActiveRegion);
        }

        CreateSplitters(area);
        InvalidateMeasure();
    }

    /// <summary>
    /// A splitter for each edge between regions. The edges follow the tree's shape, not its size,
    /// so they change only with the tree, never while a splitter is dragged.
    /// </summary>
    private void CreateSplitters(DocumentArea area)
    {
        foreach (var old in _splitters)
        {
            Remove(old);
        }

        _splitters.Clear();
        foreach (var edge in area.Arrange(Math.Max(1, Bounds.Width), Math.Max(1, Bounds.Height)).Edges)
        {
            double before = 0;
            var splitter = new LayoutSplitter(
                isHorizontal: edge.IsHorizontal,
                () => before = 0,
                moved =>
                {
                    area.MoveEdge(edge.Split, edge.Index, moved - before);
                    before = moved;
                    InvalidateMeasure();
                },
                () => { })
            { ZIndex = 1 };
            _splitters.Add(splitter);
            VisualChildren.Add(splitter);
            LogicalChildren.Add(splitter);
        }
    }

    private void Measure(IReadOnlyList<RegionEdge> edges)
    {
        for (var i = 0; i < edges.Count && i < _splitters.Count; i++)
        {
            _splitters[i].Measure(edges[i].IsHorizontal
                ? new Size(edges[i].Length, SplitterThickness)
                : new Size(SplitterThickness, edges[i].Length));
        }
    }

    private void Remove(Control control)
    {
        VisualChildren.Remove(control);
        LogicalChildren.Remove(control);
    }
}

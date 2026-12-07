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

    private readonly Dictionary<Region, RegionView> _views = [];
    private readonly List<LayoutSplitter> _splitters = [];
    private Document? _pressed;
    private Point _pressedAt;
    private Point _draggedAt;
    private Rect _highlightRect;
    private readonly DispatcherTimer _autoScroll;

    // The view the dragged tab is over, this one or another window's (W1), and where, in its coordinates.
    private DocumentAreaView? _target;
    private Point _targetAt;

    // The views in a window: a tab dragged out of its window may land in another one's.
    private static readonly List<DocumentAreaView> _attached = [];

    static DocumentAreaView() => AffectsMeasure<DocumentAreaView>(SplitterThicknessProperty);

    /// <summary>Creates the view, with its drop highlight hidden.</summary>
    public DocumentAreaView()
    {
        DropHighlight = new Border { Classes = { "dropHighlight" }, IsHitTestVisible = false, IsVisible = false, ZIndex = 2 };
        VisualChildren.Add(DropHighlight);
        LogicalChildren.Add(DropHighlight);
        _autoScroll = new DispatcherTimer { Interval = TabStrip.AutoScrollInterval };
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
        Follow();
    }

    /// <summary>
    /// Held near either end of a tab row whose tabs do not all fit, a dragged tab scrolls the row
    /// one <see cref="TabStrip.AutoScrollStep"/> that way, so every place in it can be reached; the
    /// highlight follows. The ends are as wide as the row is high.
    /// </summary>
    /// <returns>Whether the row scrolled.</returns>
    internal bool AutoScroll()
    {
        if (DraggedDocument is null || _target is not { } target
            || target._views.Values.FirstOrDefault(v => target.BoundsIn(v.TabRow).Contains(_targetAt)) is not { } view)
        {
            return false;
        }

        var strip = view.TabStrip;
        if (target.TranslatePoint(_targetAt, strip) is not { } at || !strip.StepTowards(at.X))
        {
            return false;
        }

        Follow();
        return true;
    }

    // The highlight goes to the view under the dragged tab, where the document would land.
    private void Follow()
    {
        var (view, at) = TargetAt(_draggedAt);
        if (_target is { } old && old != view)
        {
            old.ShowHighlight(null);
        }

        _target = view;
        _targetAt = at;
        view.ShowHighlight(DraggedDocument is { } dragged && view.DropAt(at) is { } drop && CanDrop(dragged, view, drop) ? drop : null);
    }

    private bool CanDrop(Document document, DocumentAreaView view, DocumentDrop drop) =>
        Area?.Windows is { } windows && view.Area is { } target
            ? windows.CanDrop(document, target, drop)
            : Area?.CanDrop(document, drop) == true;

    /// <summary>
    /// The view under <paramref name="point"/> (in this view's coordinates) and the point in its
    /// coordinates. Of several windows (W1), a pop-out window is taken to be above the main
    /// window, and of the pop-out windows the one active last above the others: Avalonia does not
    /// tell which window is in front.
    /// </summary>
    private (DocumentAreaView View, Point At) TargetAt(Point point)
    {
        if (Area?.Windows is not { } windows || TopLevel.GetTopLevel(this) is null)
        {
            return (this, point);
        }

        var screen = this.PointToScreen(point);
        foreach (var area in windows.ByRecency.Where(windows.IsPopOut).Append(windows.Main))
        {
            if (_attached.FirstOrDefault(v => v.Area == area && v.IsEffectivelyVisible
                    && TopLevel.GetTopLevel(v) is not Window { WindowState: WindowState.Minimized }) is { } view
                && view.PointToClient(screen) is var at && new Rect(view.Bounds.Size).Contains(at))
            {
                return (view, at);
            }
        }

        return (this, point);
    }

    /// <summary>The tab was let go: a drag drops its document where the highlight is.</summary>
    /// <returns>Whether a drag ended, so the press is not a click.</returns>
    internal bool ReleaseTab(Point point)
    {
        var dragged = DraggedDocument;
        var (view, at) = dragged is null ? (this, point) : TargetAt(point);
        EndDrag();
        if (dragged is null || Area is not { } area)
        {
            return false;
        }

        if (view.DropAt(at) is { } drop)
        {
            if (area.Windows is { } windows && view.Area is { } target)
            {
                windows.Drop(dragged, target, drop);
            }
            else
            {
                area.Drop(dragged, drop);
            }
        }

        return true;
    }

    /// <summary>Ends a drag without dropping, as when the mouse capture is lost.</summary>
    internal void EndDrag()
    {
        _pressed = null;
        DraggedDocument = null;
        _autoScroll.Stop();
        _target?.ShowHighlight(null);
        _target = null;
        ShowHighlight(null);
    }

    /// <inheritdoc/>
    protected override void OnAttachedToVisualTree(VisualTreeAttachmentEventArgs e)
    {
        base.OnAttachedToVisualTree(e);
        _attached.Add(this);
    }

    /// <inheritdoc/>
    protected override void OnDetachedFromVisualTree(VisualTreeAttachmentEventArgs e)
    {
        base.OnDetachedFromVisualTree(e);
        _attached.Remove(this);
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

using Avalonia;
using Avalonia.Controls;

namespace Klive.Layout.Views;

/// <summary>
/// The main content area (rules C1, C6, C7): a <see cref="RegionView"/> for each region of a
/// <see cref="DocumentArea"/>, where the area's arrangement puts it, the active one with the
/// <c>active</c> class, and a <see cref="LayoutSplitter"/> over each edge between regions.
/// </summary>
public sealed class DocumentAreaView : Control
{
    /// <summary>The documents to show.</summary>
    public static readonly StyledProperty<DocumentArea?> AreaProperty =
        AvaloniaProperty.Register<DocumentAreaView, DocumentArea?>(nameof(Area));

    /// <summary>The thickness of the splitters on the edges between regions.</summary>
    public static readonly StyledProperty<double> SplitterThicknessProperty =
        AvaloniaProperty.Register<DocumentAreaView, double>(nameof(SplitterThickness), 4);

    private readonly Dictionary<Region, RegionView> _views = [];
    private readonly List<LayoutSplitter> _splitters = [];

    static DocumentAreaView() => AffectsMeasure<DocumentAreaView>(SplitterThicknessProperty);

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

        return size;
    }

    /// <inheritdoc/>
    protected override Size ArrangeOverride(Size finalSize)
    {
        if (Area is not { } area)
        {
            return finalSize;
        }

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
            var view = new RegionView(region, area);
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

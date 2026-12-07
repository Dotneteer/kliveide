using Avalonia;
using Avalonia.Controls;
using Avalonia.Threading;
using Avalonia.VisualTree;

namespace Klive.Layout.Views;

/// <summary>
/// Draws a <see cref="WindowLayout"/>: it places the activity bar, the side bars, the main content
/// area and the panel where the model says, with a splitter on the inner edge of each side bar and
/// of the panel (rules L1-L4). The model follows the host's size (L7), and what the model shows and
/// hides, the host shows and hides (L8, L9). Panes and activity icons are dragged here (M4, P2):
/// the place a pane would land shows <see cref="DropHighlight"/>, and a place that refuses it shows
/// none (M5).
/// </summary>
public sealed partial class LayoutHost : Control
{
    /// <summary>The activity bar's content.</summary>
    public static readonly StyledProperty<Control?> ActivityBarProperty =
        AvaloniaProperty.Register<LayoutHost, Control?>(nameof(ActivityBar));

    /// <summary>The primary side bar's content.</summary>
    public static readonly StyledProperty<Control?> PrimarySideBarProperty =
        AvaloniaProperty.Register<LayoutHost, Control?>(nameof(PrimarySideBar));

    /// <summary>The secondary side bar's content.</summary>
    public static readonly StyledProperty<Control?> SecondarySideBarProperty =
        AvaloniaProperty.Register<LayoutHost, Control?>(nameof(SecondarySideBar));

    /// <summary>The main content area's content.</summary>
    public static readonly StyledProperty<Control?> MainContentProperty =
        AvaloniaProperty.Register<LayoutHost, Control?>(nameof(MainContent));

    /// <summary>The panel's content.</summary>
    public static readonly StyledProperty<Control?> PanelContentProperty =
        AvaloniaProperty.Register<LayoutHost, Control?>(nameof(PanelContent));

    /// <summary>The activity bar's width; a view gives it from a size token, so it follows the zoom.</summary>
    public static readonly StyledProperty<double> ActivityBarWidthProperty =
        AvaloniaProperty.Register<LayoutHost, double>(nameof(ActivityBarWidth), 48);

    /// <summary>How wide a splitter is to grab, across its edge.</summary>
    public static readonly StyledProperty<double> SplitterThicknessProperty =
        AvaloniaProperty.Register<LayoutHost, double>(nameof(SplitterThickness), 4);

    private readonly Dictionary<LayoutPart, LayoutSplitter> _splitters;
    private bool _resizing;
    private double _dragStartSize;
    private object? _pressed;
    private Point _pressedAt;
    private Point _draggedAt;
    private Rect _highlightRect;
    private readonly DispatcherTimer _autoScroll = new() { Interval = TabStrip.AutoScrollInterval };

    static LayoutHost() => AffectsMeasure<LayoutHost>(SplitterThicknessProperty);

    /// <summary>Creates a host over the default layout of a 1280 × 720 space; its first measure gives the real size.</summary>
    public LayoutHost()
    {
        Layout = new WindowLayout(1280, 720, ActivityBarWidth);
        _autoScroll.Tick += (_, _) => AutoScroll();
        Layout.Changed += (_, _) =>
        {
            if (!_resizing)
            {
                Sync();
            }
        };
        _splitters = Enum.GetValues<LayoutPart>().ToDictionary(part => part, part => new LayoutSplitter(
            part == LayoutPart.Panel,
            () => _dragStartSize = ShownSizeOf(part),
            moved => DragTo(part, _dragStartSize + (GrowsTowardsPositive(part) ? moved : -moved)),
            EndSplitterDrag));
        foreach (var splitter in _splitters.Values)
        {
            // Over the parts whose edge they sit on.
            splitter.ZIndex = 1;
            VisualChildren.Add(splitter);
            LogicalChildren.Add(splitter);
        }

        DropHighlight = new Border { Classes = { "dropHighlight" }, IsHitTestVisible = false, IsVisible = false, ZIndex = 2 };
        VisualChildren.Add(DropHighlight);
        LogicalChildren.Add(DropHighlight);
        Sync();
    }

    /// <summary>Where every pane is: dragged panes move in it (M4).</summary>
    public PaneArrangement? Arrangement { get; set; }

    /// <summary>
    /// Where a dragged pane or activity icon would land (M5): an activity's icon, the activity
    /// bar's empty space, or a bar where it would go (the <c>insert</c> class). Hidden when the
    /// place refuses it.
    /// </summary>
    public Border DropHighlight { get; }

    /// <summary>
    /// The <see cref="Pane"/>, <see cref="Activity"/> or <see cref="PanelTab"/> being dragged;
    /// <see langword="null"/> when none is.
    /// </summary>
    public object? DraggedItem { get; private set; }

    /// <summary>
    /// Where a pane dropped at <paramref name="point"/> (in this host's coordinates) goes, with the
    /// highlight's place and whether it is a bar: the activity bar, a side bar or the panel under
    /// the point; <see langword="null"/> elsewhere, such as over the main content area (M3).
    /// </summary>
    public (PaneDrop Drop, Rect Highlight, bool IsBar)? PaneDropAt(Point point)
    {
        foreach (var target in DropTargets())
        {
            if (BoundsIn(target) is not { } bounds || !bounds.Contains(point))
            {
                continue;
            }

            var local = point - bounds.Position;
            var found = target switch
            {
                ActivityBarView bar => bar.PaneDropAt(local),
                SideBarView side => side.PaneDropAt(local, SplitterThickness),
                PanelView panel => panel.PaneDropAt(local, SplitterThickness),
                _ => null,
            };
            if (found is { } drop)
            {
                return (drop.Drop, drop.Highlight.Translate(bounds.Position), drop.IsBar);
            }
        }

        return null;
    }

    /// <summary>A pane or an activity icon was pressed: a drag of <paramref name="item"/> may start from <paramref name="point"/>.</summary>
    internal void Press(object item, Point point)
    {
        _pressed = item;
        _pressedAt = point;
    }

    /// <summary>The mouse moved with an item pressed: past the threshold the drag starts, and the highlight follows.</summary>
    internal void Move(Point point)
    {
        if (_pressed is null)
        {
            return;
        }

        if (DraggedItem is null)
        {
            if (Math.Abs(point.X - _pressedAt.X) < DocumentAreaView.DragThreshold && Math.Abs(point.Y - _pressedAt.Y) < DocumentAreaView.DragThreshold)
            {
                return;
            }

            DraggedItem = _pressed;
            _autoScroll.Start();
        }

        _draggedAt = point;
        ShowHighlight(Target(point));
    }

    /// <summary>
    /// Held near either end of the panel's tab row whose tabs do not all fit, a dragged pane or
    /// panel tab scrolls the row one <see cref="TabStrip.AutoScrollStep"/> that way, so every place
    /// in it can be reached; the highlight follows (C4).
    /// </summary>
    /// <returns>Whether the row scrolled.</returns>
    internal bool AutoScroll()
    {
        if (DraggedItem is not (Pane or PanelTab) || PanelOf() is not { } panel || BoundsIn(panel) is not { } bounds
            || !panel.AutoScrollTabs(_draggedAt - bounds.Position))
        {
            return false;
        }

        ShowHighlight(Target(_draggedAt));
        return true;
    }

    /// <summary>The item was let go: a drag drops it where the highlight is.</summary>
    /// <returns>Whether a drag ended, so the press is not a click.</returns>
    internal bool Release(Point point)
    {
        var dragged = DraggedItem;
        var target = dragged is null ? null : Target(point);
        EndDrag();
        if (dragged is null)
        {
            return false;
        }

        switch (target?.Drop)
        {
            case PaneDrop drop when dragged is Pane pane:
                Arrangement?.Drop(pane, drop);
                break;
            case int index when dragged is Activity activity:
                ActivityBarOf()?.Model?.Reorder(activity, index);
                break;
            case int index when dragged is PanelTab tab:
                PanelOf()?.Model?.Reorder(tab, index);
                break;
            case PaneDrop drop when dragged is PanelTab { IsSinglePane: true } tab:
                Arrangement?.Drop(tab.Panes[0], drop);
                break;
            default:
                break;
        }

        return true;
    }

    /// <summary>Ends a drag without dropping, as when the mouse capture is lost.</summary>
    internal void EndDrag()
    {
        _autoScroll.Stop();
        _pressed = null;
        DraggedItem = null;
        ShowHighlight(null);
    }

    // Where the dragged item would land and its highlight: a pane drop that the arrangement
    // accepts, or for an activity icon, an index on the activity bar.
    private (object Drop, Rect Highlight, bool IsBar)? Target(Point point)
    {
        switch (DraggedItem)
        {
            case Pane pane when PaneDropAt(point) is { } found && Arrangement?.CanDrop(pane, found.Drop) == true:
                return found;
            case Activity when ActivityBarOf() is { } bar && BoundsIn(bar) is { } bounds && bounds.Contains(point):
                var (index, highlight) = bar.ActivityIndexAt(point - bounds.Position, SplitterThickness);
                return (index, highlight.Translate(bounds.Position), true);
            // A panel tab: along the tab row it reorders; elsewhere a single-pane tab moves its pane.
            case PanelTab when PanelOf() is { } panel && BoundsIn(panel) is { } bounds
                && panel.TabIndexAt(point - bounds.Position, SplitterThickness) is { } at:
                return (at.Index, at.Highlight.Translate(bounds.Position), true);
            case PanelTab { IsSinglePane: true } tab when PaneDropAt(point) is { } found && Arrangement?.CanDrop(tab.Panes[0], found.Drop) == true:
                return found;
            default:
                return null;
        }
    }

    private ActivityBarView? ActivityBarOf() => DropTargets().OfType<ActivityBarView>().FirstOrDefault();

    private PanelView? PanelOf() => DropTargets().OfType<PanelView>().FirstOrDefault();

    // The views panes drop into: the activity bar's, the side bars' and the panel's, where shown.
    private IEnumerable<Control> DropTargets() =>
        new[] { ActivityBar, PrimarySideBar, SecondarySideBar, PanelContent }
            .OfType<Control>()
            .Where(c => c.IsEffectivelyVisible)
            .Select(c => c is ActivityBarView or SideBarView or PanelView
                ? c
                : c.GetVisualDescendants().FirstOrDefault(d => d is ActivityBarView or SideBarView or PanelView) as Control)
            .OfType<Control>();

    private void ShowHighlight((object Drop, Rect Highlight, bool IsBar)? target)
    {
        DropHighlight.IsVisible = target is not null;
        DropHighlight.Classes.Set("insert", target?.IsBar == true);
        if (target is { } shown)
        {
            _highlightRect = shown.Highlight;
            InvalidateArrange();
        }
    }

    private Rect? BoundsIn(Visual visual) =>
        visual.TranslatePoint(default, this) is { } topLeft ? new Rect(topLeft, visual.Bounds.Size) : null;

    /// <summary>The model the host draws. Changing it changes the view.</summary>
    public WindowLayout Layout { get; }

    /// <summary>The activity bar's content.</summary>
    public Control? ActivityBar
    {
        get => GetValue(ActivityBarProperty);
        set => SetValue(ActivityBarProperty, value);
    }

    /// <summary>The primary side bar's content.</summary>
    public Control? PrimarySideBar
    {
        get => GetValue(PrimarySideBarProperty);
        set => SetValue(PrimarySideBarProperty, value);
    }

    /// <summary>The secondary side bar's content.</summary>
    public Control? SecondarySideBar
    {
        get => GetValue(SecondarySideBarProperty);
        set => SetValue(SecondarySideBarProperty, value);
    }

    /// <summary>The main content area's content.</summary>
    public Control? MainContent
    {
        get => GetValue(MainContentProperty);
        set => SetValue(MainContentProperty, value);
    }

    /// <summary>The panel's content.</summary>
    public Control? PanelContent
    {
        get => GetValue(PanelContentProperty);
        set => SetValue(PanelContentProperty, value);
    }

    /// <summary>The activity bar's width.</summary>
    public double ActivityBarWidth
    {
        get => GetValue(ActivityBarWidthProperty);
        set => SetValue(ActivityBarWidthProperty, value);
    }

    /// <summary>How wide a splitter is to grab, across its edge.</summary>
    public double SplitterThickness
    {
        get => GetValue(SplitterThicknessProperty);
        set => SetValue(SplitterThicknessProperty, value);
    }

    /// <summary>The splitter of <paramref name="part"/>.</summary>
    public LayoutSplitter SplitterOf(LayoutPart part) => _splitters[part];

    /// <inheritdoc/>
    protected override void OnPropertyChanged(AvaloniaPropertyChangedEventArgs change)
    {
        base.OnPropertyChanged(change);
        if (change.Property == ActivityBarWidthProperty)
        {
            Layout.ActivityBarWidth = change.GetNewValue<double>();
        }

        else if (change.Property.PropertyType == typeof(Control) && change.Property.OwnerType == typeof(LayoutHost))
        {
            if (change.OldValue is Control old)
            {
                VisualChildren.Remove(old);
                LogicalChildren.Remove(old);
            }

            if (change.NewValue is Control content)
            {
                VisualChildren.Add(content);
                LogicalChildren.Add(content);
            }

            Sync();
        }
    }

    /// <inheritdoc/>
    protected override Size MeasureOverride(Size availableSize)
    {
        var size = new Size(
            double.IsFinite(availableSize.Width) ? availableSize.Width : Layout.Width,
            double.IsFinite(availableSize.Height) ? availableSize.Height : Layout.Height);
        Fit(size);
        foreach (var (control, rect) in Places())
        {
            control.Measure(rect.Size);
        }

        DropHighlight.Measure(size);
        return size;
    }

    /// <inheritdoc/>
    protected override Size ArrangeOverride(Size finalSize)
    {
        Fit(finalSize);
        foreach (var (control, rect) in Places())
        {
            control.Arrange(rect);
        }

        DropHighlight.Arrange(_highlightRect);
        return finalSize;
    }

    /// <summary>A part's size as shown now: zero while hidden, the whole height while maximized.</summary>
    internal double ShownSizeOf(LayoutPart part) =>
        !Layout.IsVisible(part) ? 0
        : part == LayoutPart.Panel ? Layout.PanelHeight
        : Layout.SizeOf(part);

    /// <summary>Whether dragging the splitter of <paramref name="part"/> right or down makes the part bigger.</summary>
    internal bool GrowsTowardsPositive(LayoutPart part) => part switch
    {
        LayoutPart.PrimarySideBar => Layout.PrimarySide == Side.Left,
        LayoutPart.SecondarySideBar => Layout.SecondarySide == Side.Left,
        _ => Layout.PanelPosition == PanelPosition.Above,
    };

    /// <summary>Shows what the model shows, and lays it out again.</summary>
    internal void Sync()
    {
        // A part sliding closed stays until its slide ends (L6a).
        Show(PrimarySideBar, LayoutPart.PrimarySideBar);
        Show(SecondarySideBar, LayoutPart.SecondarySideBar);
        Show(PanelContent, LayoutPart.Panel);
        SetVisible(MainContent, Layout.Rows.Any(r => r.Kind == RowKind.MainContent));
        if (ActivityBarOf() is { } activityBar)
        {
            activityBar.MarkerFade = MarkerFade();
        }

        foreach (var (part, splitter) in _splitters)
        {
            // A splitter being dragged stays, so dragging back out opens its hidden part again.
            splitter.IsVisible = Layout.IsVisible(part) || splitter.IsDragging;
            if (!splitter.IsDragging && _draggedPart != part)
            {
                splitter.CursorType = TwoWayCursor(part);
            }
        }

        InvalidateMeasure();

        void Show(Control? content, LayoutPart part)
        {
            SetVisible(content, Layout.IsVisible(part) || IsSliding(part));
            if (content is not null)
            {
                content.Opacity = OpacityOf(part);
            }
        }

        static void SetVisible(Control? control, bool visible)
        {
            if (control is not null)
            {
                control.IsVisible = visible;
            }
        }
    }

    private void Fit(Size size)
    {
        if (size.Width == Layout.Width && size.Height == Layout.Height)
        {
            return;
        }

        // The layout pass is running: the model's change needs no new one.
        _resizing = true;
        try
        {
            Layout.Resize(size.Width, size.Height);
        }
        finally
        {
            _resizing = false;
        }
    }

    /// <summary>Where each content and splitter goes, from the model and the slides (L6a).</summary>
    private IEnumerable<(Control Control, Rect Rect)> Places()
    {
        var height = Layout.Height;
        var x = 0.0;
        var middle = default(Rect);
        foreach (var column in DisplayedColumns())
        {
            var rect = new Rect(x, 0, column.Width, height);
            x += column.Width;
            switch (column.Kind)
            {
                case ColumnKind.ActivityBar when ActivityBar is { } activityBar:
                    yield return (activityBar, rect);
                    break;
                case ColumnKind.PrimarySideBar when PrimarySideBar is { } primary:
                    yield return Placed(LayoutPart.PrimarySideBar, primary, rect);
                    break;
                case ColumnKind.SecondarySideBar when SecondarySideBar is { } secondary:
                    yield return Placed(LayoutPart.SecondarySideBar, secondary, rect);
                    break;
                case ColumnKind.Middle:
                    middle = rect;
                    break;
                default:
                    break;
            }
        }

        var y = 0.0;
        var panelEdge = 0.0;
        foreach (var row in DisplayedRows())
        {
            var rect = new Rect(middle.X, y, middle.Width, row.Height);
            y += row.Height;
            if (row.Kind == RowKind.MainContent && MainContent is { } main)
            {
                yield return (main, rect);
            }
            else if (row.Kind == RowKind.Panel)
            {
                panelEdge = Layout.PanelPosition == PanelPosition.Below ? rect.Top : rect.Bottom;
                if (PanelContent is { } panel)
                {
                    yield return Placed(LayoutPart.Panel, panel, rect);
                }
            }
        }

        // Each splitter sits on the edge between its part and the middle column, also while its
        // part is hidden and being dragged back out.
        var half = SplitterThickness / 2;
        foreach (var part in new[] { LayoutPart.PrimarySideBar, LayoutPart.SecondarySideBar })
        {
            var side = part == LayoutPart.PrimarySideBar ? Layout.PrimarySide : Layout.SecondarySide;
            var edge = side == Side.Left ? middle.Left : middle.Right;
            yield return (_splitters[part], new Rect(edge - half, 0, SplitterThickness, height));
        }

        if (!DisplayedRows().Any(r => r.Kind == RowKind.Panel))
        {
            panelEdge = Layout.PanelPosition == PanelPosition.Below ? height : 0;
        }

        yield return (_splitters[LayoutPart.Panel], new Rect(middle.X, panelEdge - half, middle.Width, SplitterThickness));
    }
}

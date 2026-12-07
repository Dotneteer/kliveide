using Avalonia;
using Avalonia.Controls;

namespace Klive.Layout.Views;

/// <summary>
/// Draws a <see cref="PaneGroup"/> (rule P1): each pane's header, the content of the expanded
/// ones below their headers, and a splitter between neighboring expanded panes. A pane's content
/// lives in the model, so it keeps its state while another group is shown.
/// </summary>
public sealed class PaneGroupView : Control
{
    /// <summary>The group to draw.</summary>
    public static readonly StyledProperty<PaneGroup?> GroupProperty =
        AvaloniaProperty.Register<PaneGroupView, PaneGroup?>(nameof(Group));

    /// <summary>A header's height; a view gives it from a size token, so it follows the zoom.</summary>
    public static readonly StyledProperty<double> HeaderHeightProperty =
        AvaloniaProperty.Register<PaneGroupView, double>(nameof(HeaderHeight), 22);

    /// <summary>How wide a splitter is to grab, across its edge.</summary>
    public static readonly StyledProperty<double> SplitterThicknessProperty =
        AvaloniaProperty.Register<PaneGroupView, double>(nameof(SplitterThickness), 4);

    private readonly Dictionary<Pane, (PaneHeader Header, ContentControl Body, LayoutSplitter Splitter)> _views = [];
    private IReadOnlyList<PaneSlot> _slots = [];
    private PaneArrangement? _arrangement;

    static PaneGroupView() => AffectsMeasure<PaneGroupView>(HeaderHeightProperty, SplitterThicknessProperty);

    /// <summary>Creates the view, with its hint for an empty group hidden.</summary>
    public PaneGroupView()
    {
        VisualChildren.Add(EmptyHint);
        LogicalChildren.Add(EmptyHint);
    }

    /// <summary>
    /// The text an empty group shows (the <c>emptyHint</c> class): a built-in activity whose panes
    /// all moved away stays, and takes them back by dragging (M8).
    /// </summary>
    public TextBlock EmptyHint { get; } = new()
    {
        Text = "Drag a pane here.",
        Classes = { "emptyHint", "placeholder" },
        TextWrapping = Avalonia.Media.TextWrapping.Wrap,
        IsVisible = false,
    };

    /// <summary>The group to draw.</summary>
    public PaneGroup? Group
    {
        get => GetValue(GroupProperty);
        set => SetValue(GroupProperty, value);
    }

    /// <summary>A header's height.</summary>
    public double HeaderHeight
    {
        get => GetValue(HeaderHeightProperty);
        set => SetValue(HeaderHeightProperty, value);
    }

    /// <summary>How wide a splitter is to grab, across its edge.</summary>
    public double SplitterThickness
    {
        get => GetValue(SplitterThicknessProperty);
        set => SetValue(SplitterThicknessProperty, value);
    }

    /// <summary>Where every pane is; when set, each header gets the menu for hiding panes (P5).</summary>
    public PaneArrangement? Arrangement
    {
        get => _arrangement;
        set
        {
            _arrangement = value;
            Sync();
        }
    }

    /// <summary>Where each pane went in the last layout pass.</summary>
    internal IReadOnlyList<PaneSlot> Slots => _slots;

    /// <summary>The header of <paramref name="pane"/>.</summary>
    public PaneHeader HeaderOf(Pane pane) => _views[pane].Header;

    /// <summary>The control that shows the content of <paramref name="pane"/>.</summary>
    public Control BodyOf(Pane pane) => _views[pane].Body;

    /// <summary>The splitter below <paramref name="pane"/>; shown only when one sits there.</summary>
    public LayoutSplitter SplitterBelow(Pane pane) => _views[pane].Splitter;

    /// <inheritdoc/>
    protected override void OnPropertyChanged(AvaloniaPropertyChangedEventArgs change)
    {
        base.OnPropertyChanged(change);
        if (change.Property == GroupProperty)
        {
            if (change.OldValue is PaneGroup old)
            {
                old.Changed -= OnGroupChanged;
            }

            if (change.NewValue is PaneGroup group)
            {
                group.Changed += OnGroupChanged;
            }

            Sync();
        }
    }

    /// <inheritdoc/>
    protected override Size MeasureOverride(Size availableSize)
    {
        var height = double.IsFinite(availableSize.Height) ? availableSize.Height : 0;
        var width = double.IsFinite(availableSize.Width) ? availableSize.Width : 0;
        _slots = Group?.Arrange(height, HeaderHeight) ?? [];
        EmptyHint.Measure(new Size(width, height));
        foreach (var slot in _slots)
        {
            var (header, body, splitter) = _views[slot.Pane];
            header.Measure(new Size(width, HeaderHeight));
            body.Measure(new Size(width, slot.BodyHeight));
            splitter.Measure(new Size(width, SplitterThickness));
        }

        return new Size(width, height);
    }

    /// <inheritdoc/>
    protected override Size ArrangeOverride(Size finalSize)
    {
        _slots = Group?.Arrange(finalSize.Height, HeaderHeight) ?? [];
        EmptyHint.Arrange(new Rect(0, 0, finalSize.Width, EmptyHint.DesiredSize.Height));
        foreach (var slot in _slots)
        {
            var (header, body, splitter) = _views[slot.Pane];
            header.Arrange(new Rect(0, slot.Top, finalSize.Width, HeaderHeight));
            var bodyTop = slot.Top + HeaderHeight;
            body.Arrange(new Rect(0, bodyTop, finalSize.Width, slot.BodyHeight));
            splitter.Arrange(new Rect(0, bodyTop + slot.BodyHeight - (SplitterThickness / 2), finalSize.Width, SplitterThickness));
        }

        return finalSize;
    }

    private void OnGroupChanged(object? sender, EventArgs e) => Sync();

    /// <summary>Makes views for new panes, drops the views of panes gone, and shows each pane's state.</summary>
    private void Sync()
    {
        var panes = Group?.Panes ?? [];
        EmptyHint.IsVisible = Group is not null && panes.Count == 0;
        foreach (var gone in _views.Keys.Except(panes).ToList())
        {
            var (header, body, splitter) = _views[gone];
            // Let go of the content first: it lives in the model, and the next view that shows
            // the pane can take it only once it has no parent.
            body.Content = null;
            foreach (Control control in new Control[] { header, body, splitter })
            {
                VisualChildren.Remove(control);
                LogicalChildren.Remove(control);
            }

            _views.Remove(gone);
        }

        foreach (var pane in panes)
        {
            if (!_views.TryGetValue(pane, out var views))
            {
                var group = Group!;
                double above = 0;
                views = (
                    new PaneHeader(group, pane),
                    new ContentControl { Content = pane.Content, Classes = { "paneBody" } },
                    new LayoutSplitter(
                        isHorizontal: true,
                        () => above = 0,
                        moved =>
                        {
                            // Each move goes from where the last one left the splitter.
                            group.MoveSplitterBelow(pane, moved - above, _slots);
                            above = moved;
                        },
                        () => { })
                    { ZIndex = 1 });
                _views[pane] = views;
                // M4: a header can be dragged to move its pane.
                PaneDrag.Attach(views.Header, () => pane);
                foreach (Control control in new Control[] { views.Header, views.Body, views.Splitter })
                {
                    VisualChildren.Add(control);
                    LogicalChildren.Add(control);
                }
            }

            views.Header.Update();
            if (_arrangement is not null && views.Header.ContextMenu is null)
            {
                PaneMenus.Attach(views.Header, _arrangement, pane);
            }

            views.Body.IsVisible = pane.IsExpanded;
            views.Splitter.IsVisible = Group!.HasSplitterBelow(pane) || views.Splitter.IsDragging;
        }

        InvalidateMeasure();
    }
}

using Avalonia;
using Avalonia.Controls;
using Avalonia.Layout;

namespace Klive.Layout.Views;

/// <summary>
/// Draws a <see cref="PanelTab"/> (rules P3, P4): its panes side by side with splitters between
/// them. In a tab with several panes each pane has a header with its name and its commands, always
/// shown; a single pane has no header, because the tab row shows its name and commands.
/// </summary>
public sealed class PanelTabView : Control
{
    /// <summary>A pane header's height; a view gives it from a size token.</summary>
    public static readonly StyledProperty<double> HeaderHeightProperty =
        AvaloniaProperty.Register<PanelTabView, double>(nameof(HeaderHeight), 22);

    /// <summary>How wide a splitter is to grab, across its edge.</summary>
    public static readonly StyledProperty<double> SplitterThicknessProperty =
        AvaloniaProperty.Register<PanelTabView, double>(nameof(SplitterThickness), 4);

    private readonly Dictionary<Pane, (Border Header, ContentControl Body, LayoutSplitter Splitter)> _views = [];
    private IReadOnlyList<PanelPaneSlot> _slots = [];
    private PaneArrangement? _arrangement;

    static PanelTabView() => AffectsMeasure<PanelTabView>(HeaderHeightProperty, SplitterThicknessProperty);

    /// <summary>Creates the view of <paramref name="tab"/>.</summary>
    public PanelTabView(PanelTab tab)
    {
        ArgumentNullException.ThrowIfNull(tab);
        Tab = tab;
        tab.Changed += OnTabChanged;
        VisualChildren.Add(EmptyHint);
        LogicalChildren.Add(EmptyHint);
        Sync();
    }

    /// <summary>
    /// The text an empty tab shows (the <c>emptyHint</c> class): a built-in tab whose panes all
    /// moved away stays, and takes them back by dragging (M8).
    /// </summary>
    public TextBlock EmptyHint { get; } = new()
    {
        Text = "Drag a pane here.",
        Classes = { "emptyHint", "placeholder" },
        TextWrapping = Avalonia.Media.TextWrapping.Wrap,
        IsVisible = false,
    };

    /// <summary>Where every pane is; when set, each pane header gets the menu for hiding panes (P5).</summary>
    public PaneArrangement? Arrangement
    {
        get => _arrangement;
        set
        {
            _arrangement = value;
            Sync();
        }
    }

    /// <summary>The tab drawn.</summary>
    public PanelTab Tab { get; }

    /// <summary>A pane header's height.</summary>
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

    /// <summary>Where each pane went in the last layout pass.</summary>
    internal IReadOnlyList<PanelPaneSlot> Slots => _slots;

    /// <summary>The header of <paramref name="pane"/>; shown only in a tab with several panes.</summary>
    public Border HeaderOf(Pane pane) => _views[pane].Header;

    /// <summary>The control that shows the content of <paramref name="pane"/>.</summary>
    public ContentControl BodyOf(Pane pane) => _views[pane].Body;

    /// <summary>The splitter right of <paramref name="pane"/>; shown for every pane but the last.</summary>
    public LayoutSplitter SplitterAfter(Pane pane) => _views[pane].Splitter;

    /// <inheritdoc/>
    protected override Size MeasureOverride(Size availableSize)
    {
        var width = double.IsFinite(availableSize.Width) ? availableSize.Width : 0;
        var height = double.IsFinite(availableSize.Height) ? availableSize.Height : 0;
        var header = Tab.IsSinglePane ? 0 : HeaderHeight;
        _slots = Tab.Arrange(width);
        EmptyHint.Measure(new Size(width, height));
        foreach (var slot in _slots)
        {
            var views = _views[slot.Pane];
            views.Header.Measure(new Size(slot.Width, header));
            views.Body.Measure(new Size(slot.Width, Math.Max(0, height - header)));
            views.Splitter.Measure(new Size(SplitterThickness, height));
        }

        return new Size(width, height);
    }

    /// <inheritdoc/>
    protected override Size ArrangeOverride(Size finalSize)
    {
        var header = Tab.IsSinglePane ? 0 : HeaderHeight;
        _slots = Tab.Arrange(finalSize.Width);
        EmptyHint.Arrange(new Rect(0, 0, finalSize.Width, EmptyHint.DesiredSize.Height));
        foreach (var slot in _slots)
        {
            var views = _views[slot.Pane];
            views.Header.Arrange(new Rect(slot.Left, 0, slot.Width, header));
            views.Body.Arrange(new Rect(slot.Left, header, slot.Width, Math.Max(0, finalSize.Height - header)));
            views.Splitter.Arrange(new Rect(
                slot.Left + slot.Width - (SplitterThickness / 2), 0, SplitterThickness, finalSize.Height));
        }

        return finalSize;
    }

    /// <summary>
    /// Lets go of the tab and its panes' content, when the panel drops the view: the content lives
    /// in the model, and the next view that shows it can take it only once it has no parent.
    /// </summary>
    internal void Release()
    {
        Tab.Changed -= OnTabChanged;
        foreach (var (_, body, _) in _views.Values)
        {
            body.Content = null;
        }
    }

    private void OnTabChanged(object? sender, EventArgs e) => Sync();

    private void Sync()
    {
        EmptyHint.IsVisible = Tab.Panes.Count == 0;
        foreach (var gone in _views.Keys.Except(Tab.Panes).ToList())
        {
            var (header, body, splitter) = _views[gone];
            // Let go of the content first, so another view can show it.
            body.Content = null;
            foreach (var control in new Control[] { header, body, splitter })
            {
                VisualChildren.Remove(control);
                LogicalChildren.Remove(control);
            }

            _views.Remove(gone);
        }

        foreach (var pane in Tab.Panes)
        {
            if (!_views.TryGetValue(pane, out var views))
            {
                double before = 0;
                views = (
                    Header(pane),
                    new ContentControl { Content = pane.Content, Classes = { "paneBody" } },
                    new LayoutSplitter(
                        isHorizontal: false,
                        () => before = 0,
                        moved =>
                        {
                            Tab.MoveSplitterAfter(pane, moved - before, _slots);
                            before = moved;
                        },
                        () => { })
                    { ZIndex = 1 });
                _views[pane] = views;
                // M4: a header can be dragged to move its pane.
                PaneDrag.Attach(views.Header, () => pane);
                foreach (var control in new Control[] { views.Header, views.Body, views.Splitter })
                {
                    VisualChildren.Add(control);
                    LogicalChildren.Add(control);
                }
            }

            views.Header.IsVisible = !Tab.IsSinglePane;
            if (_arrangement is not null && views.Header.ContextMenu is null)
            {
                PaneMenus.Attach(views.Header, _arrangement, pane);
            }

            views.Splitter.IsVisible = pane != Tab.Panes[^1];
        }

        InvalidateMeasure();
    }

    /// <summary>A panel pane's header: its name, and its commands at the right, always shown (P4).</summary>
    private static Border Header(Pane pane)
    {
        var commands = new StackPanel { Orientation = Orientation.Horizontal };
        foreach (var command in pane.Commands)
        {
            commands.Children.Add(CommandButtons.Create(command));
        }

        DockPanel.SetDock(commands, Dock.Right);
        return new Border
        {
            Classes = { "panelPaneHeader" },
            // The whole header takes the mouse, for dragging.
            Background = Avalonia.Media.Brushes.Transparent,
            Child = new DockPanel
            {
                Children =
                {
                    commands,
                    new TextBlock { Text = pane.Name, Classes = { "name" }, VerticalAlignment = VerticalAlignment.Center },
                },
            },
        };
    }
}

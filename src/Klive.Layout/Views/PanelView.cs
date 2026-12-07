using Avalonia;
using Avalonia.Controls;
using Avalonia.Layout;

namespace Klive.Layout.Views;

/// <summary>
/// The panel (rules P3, K4): a tab row above the selected tab's panes. The tab row shows a button
/// for each tab, then, at its right end, the selected tab's single-pane commands and the
/// <see cref="TabRowEnd"/> control, such as the panel's own commands. Each tab keeps its view while
/// another one is shown, so its panes keep their state.
/// </summary>
public sealed class PanelView : DockPanel
{
    /// <summary>The tabs to show.</summary>
    public static readonly StyledProperty<PanelModel?> ModelProperty =
        AvaloniaProperty.Register<PanelView, PanelModel?>(nameof(Model));

    /// <summary>A control at the tab row's right end, after the tab's commands.</summary>
    public static readonly StyledProperty<Control?> TabRowEndProperty =
        AvaloniaProperty.Register<PanelView, Control?>(nameof(TabRowEnd));

    private readonly StackPanel _tabs = new() { Orientation = Orientation.Horizontal };
    private readonly StackPanel _commands = new() { Orientation = Orientation.Horizontal, VerticalAlignment = VerticalAlignment.Center };
    private readonly ContentControl _end = new() { VerticalAlignment = VerticalAlignment.Center };
    private readonly Panel _body = new();
    private readonly Dictionary<PanelTab, (Button Button, PanelTabView View)> _views = [];
    private readonly Border _row;
    private readonly TabStrip _strip;
    private PaneArrangement? _arrangement;

    /// <summary>
    /// Creates an empty panel: a tab row with the <c>tabRow</c> class above the panes; its right
    /// end, a <c>StackPanel</c> with the <c>tabRowEnd</c> class, holds the tab's commands and then
    /// <see cref="TabRowEnd"/>.
    /// </summary>
    public PanelView()
    {
        // The class lets the app space the tab's commands apart from the panel's own.
        var end = new StackPanel { Orientation = Orientation.Horizontal, Classes = { "tabRowEnd" }, Children = { _commands, _end } };
        SetDock(end, Avalonia.Controls.Dock.Right);
        // The tabs scroll when they do not fit, as a region's do (C4).
        _strip = new TabStrip(_tabs);
        var row = new Border
        {
            Classes = { "tabRow" },
            Child = new DockPanel { Children = { end, _strip } },
            Background = Avalonia.Media.Brushes.Transparent,
        };
        _row = row;
        SetDock(row, Avalonia.Controls.Dock.Top);
        Children.Add(row);
        Children.Add(_body);
    }

    /// <summary>The tabs to show.</summary>
    public PanelModel? Model
    {
        get => GetValue(ModelProperty);
        set => SetValue(ModelProperty, value);
    }

    /// <summary>A control at the tab row's right end, after the tab's commands.</summary>
    public Control? TabRowEnd
    {
        get => GetValue(TabRowEndProperty);
        set => SetValue(TabRowEndProperty, value);
    }

    /// <summary>
    /// Where every pane is; when set, the tab row lists every pane in its context menu, a
    /// single-pane tab's button offers to hide its pane, and so do the pane headers (P5).
    /// </summary>
    public PaneArrangement? Arrangement
    {
        get => _arrangement;
        set
        {
            _arrangement = value;
            if (value is not null)
            {
                PaneMenus.Attach(_row, value);
            }

            Sync();
        }
    }

    /// <summary>The tab row; its context menu lists every pane.</summary>
    public Border TabRow => _row;

    /// <summary>The scrolling part of the tab row: its tabs scroll when they do not fit (C4).</summary>
    public TabStrip TabStrip => _strip;

    /// <summary>The scroller of the tabs that do not fit.</summary>
    public ScrollViewer TabScroller => _strip.Scroller;

    /// <summary>
    /// The scroll bar of the tabs (the <c>tabScrollBar</c> class): visible only while they do not
    /// fit, and shown by the style while the mouse is over the tab row.
    /// </summary>
    public Avalonia.Controls.Primitives.ScrollBar TabScrollBar => _strip.ScrollBar;

    /// <summary>The tab row's buttons for the selected tab's commands (K4).</summary>
    public IReadOnlyList<Button> TabRowCommandButtons => [.. _commands.Children.OfType<Button>()];

    /// <summary>The button of <paramref name="tab"/> in the tab row.</summary>
    public Button ButtonOf(PanelTab tab) => _views[tab].Button;

    /// <summary>The view of <paramref name="tab"/>'s panes.</summary>
    public PanelTabView ViewOf(PanelTab tab) => _views[tab].View;

    /// <summary>
    /// Where a pane dropped at <paramref name="point"/> (in this panel's coordinates) goes: onto
    /// the tab row, a new tab before the tab whose middle is right of it; into the shown tab,
    /// before the pane whose middle is right of it. With a bar <paramref name="thickness"/> thick
    /// where it would go (M4, M5).
    /// </summary>
    internal (PaneDrop Drop, Rect Highlight, bool IsBar)? PaneDropAt(Point point, double thickness)
    {
        if (Model is not { } model)
        {
            return null;
        }

        if (TabIndexAt(point, thickness) is { } onRow)
        {
            return (new DropOnPanelTabRow(onRow.Index), onRow.Highlight, true);
        }

        if (model.Selected is { } tab && _views[tab].View is var view && BoundsIn(view) is var body && body.Contains(point))
        {
            var slots = view.Slots;
            if (slots.Count == 0)
            {
                // An empty tab takes the pane as a whole (M8).
                return (new DropInPanelTab(tab, 0), body, false);
            }

            var index = slots.Count(s => body.Left + s.Left + (s.Width / 2) < point.X);
            var at = index < slots.Count ? slots[index].Left : slots[^1].Left + slots[^1].Width;
            var left = body.Left + Math.Clamp(at - (thickness / 2), 0, Math.Max(0, body.Width - thickness));
            return (new DropInPanelTab(tab, index), new Rect(left, body.Top, thickness, body.Height), true);
        }

        return null;
    }

    /// <summary>
    /// Where a tab goes for <paramref name="point"/> (in this panel's coordinates) on the tab row:
    /// before the tab whose middle is right of it, or after the last; with a bar
    /// <paramref name="thickness"/> thick where it would go, kept within the tabs shown.
    /// <see langword="null"/> off the tab row.
    /// </summary>
    internal (int Index, Rect Highlight)? TabIndexAt(Point point, double thickness)
    {
        var row = _row.Bounds;
        if (Model is not { } model || !row.Contains(point))
        {
            return null;
        }

        var buttons = model.Tabs.Select(t => BoundsIn(_views[t].Button)).ToList();
        var index = buttons.Count(b => b.Center.X < point.X);
        var shown = BoundsIn(_strip);
        var x = index < buttons.Count ? buttons[index].Left : buttons.Count > 0 ? buttons[^1].Right : shown.Left;
        var left = Math.Clamp(x - (thickness / 2), shown.Left, Math.Max(shown.Left, shown.Right - thickness));
        return (index, new Rect(left, row.Top, thickness, row.Height));
    }

    private Rect BoundsIn(Visual visual) =>
        visual.TranslatePoint(default, this) is { } topLeft ? new Rect(topLeft, visual.Bounds.Size) : default;

    /// <inheritdoc/>
    protected override void OnPropertyChanged(AvaloniaPropertyChangedEventArgs change)
    {
        base.OnPropertyChanged(change);
        if (change.Property == ModelProperty)
        {
            if (change.OldValue is PanelModel old)
            {
                old.Changed -= OnChanged;
            }

            if (change.NewValue is PanelModel model)
            {
                model.Changed += OnChanged;
            }

            Sync();
        }
        else if (change.Property == TabRowEndProperty)
        {
            _end.Content = change.NewValue;
        }
    }

    private void OnChanged(object? sender, EventArgs e) => Sync();

    private void Sync()
    {
        var tabs = Model?.Tabs ?? [];
        // A tab gone loses its button and view, which lets go of its panes (M8).
        foreach (var gone in _views.Keys.Except(tabs).ToList())
        {
            var (_, view) = _views[gone];
            gone.Changed -= OnChanged;
            view.Release();
            _body.Children.Remove(view);
            _views.Remove(gone);
        }

        foreach (var tab in tabs.Where(t => !_views.ContainsKey(t)))
        {
            var button = new Button { Content = tab.Name, Classes = { "panelTab" } };
            button.Click += (_, _) => Model?.Select(tab);
            // Along the tab row a dragged tab reorders the tabs; elsewhere a single-pane tab stands
            // for its pane (P4), so dragging it there moves the pane (M4).
            PaneDrag.Attach(button, () => tab);
            var view = new PanelTabView(tab);
            tab.Changed += OnChanged;
            _views[tab] = (button, view);
            _body.Children.Add(view);
        }

        _tabs.Children.Clear();
        foreach (var tab in tabs)
        {
            _tabs.Children.Add(_views[tab].Button);
        }

        var selected = Model?.Selected;
        foreach (var (tab, (button, view)) in _views)
        {
            view.Arrangement ??= _arrangement;
            if (_arrangement is not null)
            {
                // A single-pane tab stands for its pane (P4), so its menu hides that pane.
                PaneMenus.Attach(button, _arrangement, tab.IsSinglePane ? tab.Panes[0] : null);
            }

            button.Content = tab.Name;
            button.Classes.Set("selected", tab == selected);
            view.IsVisible = tab == selected;
        }

        // The selected tab's single pane's commands, at the tab row's right end (K4).
        _commands.Children.Clear();
        foreach (var command in selected?.TabRowCommands ?? [])
        {
            _commands.Children.Add(CommandButtons.Create(command));
        }

        if (selected is not null)
        {
            _strip.Reveal(_views[selected].Button);
        }
    }

    /// <summary>
    /// One step of a drag held at <paramref name="point"/> (in this panel's coordinates) near
    /// either end of the tab row: its tabs scroll that way (C4).
    /// </summary>
    /// <returns>Whether they scrolled.</returns>
    internal bool AutoScrollTabs(Point point) =>
        _row.Bounds.Contains(point) && this.TranslatePoint(point, _strip) is { } at && _strip.StepTowards(at.X);
}

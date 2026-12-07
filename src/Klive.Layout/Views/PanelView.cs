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
        var row = new Border
        {
            Classes = { "tabRow" },
            Child = new DockPanel { Children = { end, _tabs } },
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

    /// <summary>The tab row's buttons for the selected tab's commands (K4).</summary>
    public IReadOnlyList<Button> TabRowCommandButtons => [.. _commands.Children.OfType<Button>()];

    /// <summary>The button of <paramref name="tab"/> in the tab row.</summary>
    public Button ButtonOf(PanelTab tab) => _views[tab].Button;

    /// <summary>The view of <paramref name="tab"/>'s panes.</summary>
    public PanelTabView ViewOf(PanelTab tab) => _views[tab].View;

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
    }
}

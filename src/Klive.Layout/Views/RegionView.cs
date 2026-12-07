using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.Primitives;
using Avalonia.Interactivity;
using Avalonia.Layout;

namespace Klive.Layout.Views;

/// <summary>
/// A region of the main content area (rules C4, C5, C6, K4): a tab row above the active document.
/// Each tab (the <c>documentTab</c> class) shows the document's icon, its name, a marker for
/// unsaved changes and a close button; a temporary tab has the <c>temporary</c> class, the active
/// one <c>selected</c>. The tabs scroll when they do not fit, with the mouse wheel or a thin
/// <see cref="TabScrollBar"/> shown while the mouse is over the row; at the row's right end are the active
/// document's commands and a button (the <c>documentList</c> class) whose menu lists every document
/// of the region. The view has the <c>active</c> class while its region is the active one.
/// </summary>
public sealed class RegionView : DockPanel
{
    private readonly StackPanel _tabs = new() { Orientation = Orientation.Horizontal };
    private readonly ScrollViewer _scroller;
    private readonly ScrollBar _bar;
    private readonly StackPanel _commands = new() { Orientation = Orientation.Horizontal, VerticalAlignment = VerticalAlignment.Center };
    private readonly Button _list;
    private readonly ContentControl _body = new() { Classes = { "documentBody" } };
    private readonly Dictionary<Document, Tab> _tabViews = [];

    private readonly DocumentAreaView? _host;
    private bool _revealActive;

    /// <summary>
    /// Shows <paramref name="region"/>; <paramref name="area"/>, if given, learns when it gets the
    /// focus (C6). Its tabs can be dragged in <paramref name="host"/>, if given (M4).
    /// </summary>
    public RegionView(Region region, DocumentArea? area = null, DocumentAreaView? host = null)
    {
        ArgumentNullException.ThrowIfNull(region);
        Region = region;
        Area = area;
        _host = host;
        _scroller = new ScrollViewer
        {
            Content = _tabs,
            HorizontalScrollBarVisibility = ScrollBarVisibility.Hidden,
            VerticalScrollBarVisibility = ScrollBarVisibility.Disabled,
        };
        _list = new Button { Content = "⌄", Classes = { "paneCommand", "documentList" } };
        ToolTip.SetTip(_list, "Open Documents");
        var menu = new MenuFlyout();
        menu.Opening += (_, _) => menu.ItemsSource = ListItems();
        _list.Flyout = menu;

        // C4: a thin scroll bar over the tabs' bottom, there only while they do not fit; the style
        // shows it while the mouse is over the row. Only its thumb takes the mouse.
        _bar = new ScrollBar
        {
            Orientation = Orientation.Horizontal,
            Visibility = ScrollBarVisibility.Auto,
            AllowAutoHide = false,
            VerticalAlignment = VerticalAlignment.Bottom,
            Classes = { "tabScrollBar" },
        };
        _scroller.ScrollChanged += (_, _) => UpdateBar();
        _scroller.PropertyChanged += (_, e) =>
        {
            if (e.Property == ScrollViewer.ExtentProperty || e.Property == ScrollViewer.ViewportProperty)
            {
                UpdateBar();
            }
        };
        _bar.ValueChanged += (_, e) =>
        {
            if (e.NewValue != _scroller.Offset.X)
            {
                _scroller.Offset = _scroller.Offset.WithX(e.NewValue);
            }
        };
        // C4: the mouse wheel scrolls the tabs sideways, whichever way it turns.
        _scroller.AddHandler(PointerWheelChangedEvent, (_, e) => e.Handled = ScrollTabsByWheel(e.Delta), RoutingStrategies.Tunnel);

        var end = new StackPanel { Orientation = Orientation.Horizontal, Classes = { "tabRowEnd" }, Children = { _commands, _list } };
        SetDock(end, Avalonia.Controls.Dock.Right);
        TabRow = new Border
        {
            Classes = { "tabRow", "documentTabRow" },
            Child = new DockPanel { Children = { end, new Panel { Children = { _scroller, _bar } } } },
        };
        SetDock(TabRow, Avalonia.Controls.Dock.Top);
        Children.Add(TabRow);
        Children.Add(_body);

        // Any press inside the region makes it the active one, even one a control handles (C6).
        AddHandler(PointerPressedEvent, (_, _) => Area?.Activate(Region), RoutingStrategies.Tunnel, handledEventsToo: true);
        AddHandler(GotFocusEvent, (_, _) => Area?.Activate(Region), handledEventsToo: true);
        // After a layout pass the tabs have their places: the active one can be shown whole (C4).
        _scroller.LayoutUpdated += (_, _) => RevealActive();
        region.Changed += (_, _) => Sync();
        Sync();
    }

    /// <summary>The region shown.</summary>
    public Region Region { get; }

    /// <summary>The area the region is in, told when the region gets the focus.</summary>
    public DocumentArea? Area { get; }

    /// <summary>The tab row.</summary>
    public Border TabRow { get; }

    /// <summary>The scroller of the tabs that do not fit (C4).</summary>
    public ScrollViewer TabScroller => _scroller;

    /// <summary>
    /// The scroll bar of the tabs (the <c>tabScrollBar</c> class): visible only while they do not
    /// fit, and shown by the style while the mouse is over the tab row (C4).
    /// </summary>
    public ScrollBar TabScrollBar => _bar;

    /// <summary>How far one step of the mouse wheel scrolls the tabs, in pixels: Avalonia's own step.</summary>
    public const double WheelStep = 50;

    /// <summary>The button whose menu lists every document of the region (C4).</summary>
    public Button DocumentListButton => _list;

    /// <summary>The tab row's buttons for the active document's commands (K4).</summary>
    public IReadOnlyList<Button> TabRowCommandButtons => [.. _commands.Children.OfType<Button>()];

    /// <summary>What the region shows: the active document's content.</summary>
    public ContentControl Body => _body;

    /// <summary>The tab of <paramref name="document"/>.</summary>
    public Button TabOf(Document document) => _tabViews[document].Button;

    /// <summary>The unsaved marker on <paramref name="document"/>'s tab.</summary>
    public TextBlock UnsavedMarkerOf(Document document) => _tabViews[document].Unsaved;

    /// <summary>The close button on <paramref name="document"/>'s tab.</summary>
    public Button CloseButtonOf(Document document) => _tabViews[document].Close;

    /// <summary>The items of the document list's menu now: every document, the active one checked.</summary>
    public IReadOnlyList<MenuItem> ListItems() =>
    [
        .. Region.Documents.Select(document =>
        {
            var item = new MenuItem
            {
                Header = document.Name,
                ToggleType = MenuItemToggleType.Radio,
                IsChecked = document == Region.Active,
            };
            item.Click += (_, _) => Region.Select(document);
            return item;
        }),
    ];

    /// <summary>
    /// The items of a tab's context menu now (C8): Close, Close Others, Close to the Right and
    /// Close All, which ask about unsaved changes as the close button does; Split Left, Right, Up
    /// and Down, enabled while <see cref="DocumentArea.CanSplit(Document, SplitSide)"/> allows;
    /// Move Tab Left and Right in the tab row; Move to Previous Region and Move to Next Region,
    /// enabled where there is one. They are the moves of dragging the tab (M1).
    /// </summary>
    public static IReadOnlyList<Control> TabMenuItems(DocumentArea area, Document document)
    {
        ArgumentNullException.ThrowIfNull(area);
        ArgumentNullException.ThrowIfNull(document);
        if (area.RegionOf(document) is not { } region)
        {
            return [];
        }

        var documents = region.Documents;
        var index = documents.ToList().IndexOf(document);
        var previous = area.RegionNextTo(region, -1);
        var next = area.RegionNextTo(region, +1);
        return
        [
            Item("Close", document.CanClose, () => _ = region.RequestCloseAsync(document)),
            Item("Close Others", documents.Any(d => d != document && d.CanClose), () => _ = region.CloseOthersAsync(document)),
            Item(
                "Close to the Right", documents.Skip(index + 1).Any(d => d.CanClose),
                () => _ = region.CloseToTheRightAsync(document)),
            Item("Close All", documents.Any(d => d.CanClose), () => _ = region.CloseAllAsync()),
            new Separator(),
            .. new[] { (SplitSide.Left, "Split Left"), (SplitSide.Right, "Split Right"), (SplitSide.Up, "Split Up"), (SplitSide.Down, "Split Down") }
                .Select(entry => Item(entry.Item2, area.CanSplit(document, entry.Item1), () => area.Split(document, entry.Item1))),
            new Separator(),
            Item("Move Tab Left", index > 0, () => region.Reorder(document, index - 1)),
            Item("Move Tab Right", index < documents.Count - 1, () => region.Reorder(document, index + 2)),
            Item("Move to Previous Region", previous is not null, () => area.Move(document, previous!)),
            Item("Move to Next Region", next is not null, () => area.Move(document, next!)),
        ];

        static MenuItem Item(string header, bool isEnabled, Action run)
        {
            var item = new MenuItem { Header = header, IsEnabled = isEnabled };
            item.Click += (_, _) => run();
            return item;
        }
    }

    /// <summary>Whether the region is the active one (C6); the app marks it.</summary>
    internal void SetActive(bool isActive) => Classes.Set("active", isActive);

    private void Sync()
    {
        var documents = Region.Documents;
        foreach (var gone in _tabViews.Keys.Except(documents).ToList())
        {
            _tabViews.Remove(gone);
        }

        _tabs.Children.Clear();
        foreach (var document in documents)
        {
            if (!_tabViews.TryGetValue(document, out var tab))
            {
                tab = CreateTab(document);
                _tabViews[document] = tab;
            }

            tab.Button.Classes.Set("selected", document == Region.Active);
            tab.Button.Classes.Set("temporary", document.IsTemporary);
            tab.Unsaved.IsVisible = document.IsUnsaved;
            _tabs.Children.Add(tab.Button);
        }

        // The content stays in the model: the body shows the active document's.
        _body.Content = Region.Active?.Content;
        _commands.Children.Clear();
        foreach (var command in Region.Active?.Commands ?? [])
        {
            _commands.Children.Add(CommandButtons.Create(command));
        }

        _revealActive = Region.Active is not null;
        _scroller.InvalidateArrange();
    }

    private void UpdateBar()
    {
        _bar.Maximum = Math.Max(0, _scroller.Extent.Width - _scroller.Viewport.Width);
        _bar.ViewportSize = _scroller.Viewport.Width;
        _bar.Value = _scroller.Offset.X;
    }

    // The larger of the wheel's two directions scrolls, so a plain wheel and a trackpad both work.
    private bool ScrollTabsByWheel(Vector delta)
    {
        var step = Math.Abs(delta.X) > Math.Abs(delta.Y) ? delta.X : delta.Y;
        var most = Math.Max(0, _scroller.Extent.Width - _scroller.Viewport.Width);
        if (step == 0 || most == 0)
        {
            return false;
        }

        _scroller.Offset = _scroller.Offset.WithX(Math.Clamp(_scroller.Offset.X - (step * WheelStep), 0, most));
        return true;
    }

    /// <summary>
    /// Scrolls the tabs so the active one is shown whole, the least it takes: a tab cut at the
    /// left comes to the left end, one cut at the right to the right end (C4).
    /// </summary>
    private void RevealActive()
    {
        var viewport = _scroller.Viewport.Width;
        if (!_revealActive || viewport <= 0 || Region.Active is not { } active || !_tabViews.TryGetValue(active, out var tab))
        {
            return;
        }

        _revealActive = false;
        var bounds = tab.Button.Bounds;
        var offset = _scroller.Offset.X;
        if (bounds.Left < offset)
        {
            offset = bounds.Left;
        }
        else if (bounds.Right > offset + viewport)
        {
            // A tab wider than the row shows its start.
            offset = Math.Min(bounds.Left, bounds.Right - viewport);
        }

        if (offset != _scroller.Offset.X)
        {
            _scroller.Offset = _scroller.Offset.WithX(offset);
        }
    }

    private Tab CreateTab(Document document)
    {
        var icon = new TextBlock { Text = document.Icon, Classes = { "icon" }, VerticalAlignment = VerticalAlignment.Center };
        var name = new TextBlock { Text = document.Name, Classes = { "name" }, VerticalAlignment = VerticalAlignment.Center };
        var unsaved = new TextBlock { Text = "●", Classes = { "unsaved" }, VerticalAlignment = VerticalAlignment.Center };
        ToolTip.SetTip(unsaved, "Unsaved changes");
        // EM1: a document that cannot be closed has no close button.
        var close = new Button { Content = "×", Classes = { "paneCommand", "closeTab" }, IsVisible = document.CanClose };
        ToolTip.SetTip(close, "Close");
        close.Click += (_, e) =>
        {
            e.Handled = true;
            _ = Region.RequestCloseAsync(document);
        };
        var button = new Button
        {
            Classes = { "documentTab" },
            Content = new StackPanel { Orientation = Orientation.Horizontal, Children = { icon, name, unsaved, close } },
        };
        button.Click += (_, _) =>
        {
            if (Region.Documents.Contains(document))
            {
                Region.Select(document);
            }
        };
        if (_host is { } host)
        {
            // M4: a press may start a drag. The button handles the press, so listen to handled ones too.
            button.AddHandler(PointerPressedEvent, (_, e) =>
            {
                if (e.GetCurrentPoint(host).Properties.IsLeftButtonPressed)
                {
                    host.PressTab(document, e.GetPosition(host));
                }
            }, RoutingStrategies.Tunnel, handledEventsToo: true);
            button.AddHandler(PointerMovedEvent, (_, e) => host.MoveTab(e.GetPosition(host)), handledEventsToo: true);
            // Tunnel: a drag that ends here is not a click.
            button.AddHandler(PointerReleasedEvent, (_, e) => e.Handled |= host.ReleaseTab(e.GetPosition(host)), RoutingStrategies.Tunnel, handledEventsToo: true);
            button.AddHandler(PointerCaptureLostEvent, (_, _) => host.EndDrag());
        }
        if (Area is { } area)
        {
            var menu = new ContextMenu();
            menu.Opening += (_, _) => menu.ItemsSource = TabMenuItems(area, document);
            button.ContextMenu = menu;
        }

        // Double-clicking a temporary tab makes it permanent (C5).
        button.DoubleTapped += (_, _) => Region.MakePermanent(document);
        return new Tab(button, unsaved, close);
    }

    private sealed record Tab(Button Button, TextBlock Unsaved, Button Close);
}

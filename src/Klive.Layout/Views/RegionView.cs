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
    private readonly TabStrip _strip;
    private readonly StackPanel _commands = new() { Orientation = Orientation.Horizontal, VerticalAlignment = VerticalAlignment.Center };
    private readonly Button _list;
    private readonly ContentControl _body = new() { Classes = { "documentBody" } };
    private readonly Dictionary<Document, Tab> _tabViews = [];

    private readonly DocumentAreaView? _host;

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
        _strip = new TabStrip(_tabs);
        _list = new Button { Content = LayoutIcons.Create(LayoutIcons.DocumentList), Classes = { "paneCommand", "documentList" } };
        ToolTip.SetTip(_list, "Open Documents");
        var menu = new MenuFlyout();
        menu.Opening += (_, _) => menu.ItemsSource = ListItems();
        _list.Flyout = menu;

        var end = new StackPanel { Orientation = Orientation.Horizontal, Classes = { "tabRowEnd" }, Children = { _commands, _list } };
        SetDock(end, Avalonia.Controls.Dock.Right);
        TabRow = new Border
        {
            Classes = { "tabRow", "documentTabRow" },
            Child = new DockPanel { Children = { end, _strip } },
        };
        SetDock(TabRow, Avalonia.Controls.Dock.Top);
        Children.Add(TabRow);
        Children.Add(_body);

        // Any press inside the region makes it the active one, even one a control handles (C6).
        AddHandler(PointerPressedEvent, (_, _) => Area?.Activate(Region), RoutingStrategies.Tunnel, handledEventsToo: true);
        AddHandler(GotFocusEvent, (_, _) => Area?.Activate(Region), handledEventsToo: true);
        region.Changed += (_, _) => Sync();
        Sync();
    }

    /// <summary>The region shown.</summary>
    public Region Region { get; }

    /// <summary>The area the region is in, told when the region gets the focus.</summary>
    public DocumentArea? Area { get; }

    /// <summary>The tab row.</summary>
    public Border TabRow { get; }

    /// <summary>The scrolling part of the tab row (C4).</summary>
    public TabStrip TabStrip => _strip;

    /// <summary>The scroller of the tabs that do not fit (C4).</summary>
    public ScrollViewer TabScroller => _strip.Scroller;

    /// <summary>
    /// The scroll bar of the tabs (the <c>tabScrollBar</c> class): visible only while they do not
    /// fit, and shown by the style while the mouse is over the tab row (C4).
    /// </summary>
    public ScrollBar TabScrollBar => _strip.ScrollBar;

    /// <summary>The button whose menu lists every document of the region (C4).</summary>
    public Button DocumentListButton => _list;

    /// <summary>The tab row's buttons for the active document's commands (K4).</summary>
    public IReadOnlyList<Button> TabRowCommandButtons => [.. _commands.Children.OfType<Button>()];

    /// <summary>What the region shows: the active document's content.</summary>
    public ContentControl Body => _body;

    /// <summary>The tab of <paramref name="document"/>.</summary>
    public Button TabOf(Document document) => _tabViews[document].Button;

    /// <summary>The unsaved marker on <paramref name="document"/>'s tab.</summary>
    public Control UnsavedMarkerOf(Document document) => _tabViews[document].Unsaved;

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
    /// enabled where there is one. They are the moves of dragging the tab (M1). When the area is one
    /// of several windows' (<see cref="DocumentArea.Windows"/>), Pop Out, enabled while
    /// <see cref="DocumentWindows.CanPopOut"/> allows, and in a pop-out window Move to Main Window
    /// (W1, W3).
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
            .. WindowItems(),
        ];

        IEnumerable<Control> WindowItems()
        {
            if (area.Windows is not { } windows)
            {
                yield break;
            }

            yield return new Separator();
            yield return Item("Pop Out", windows.CanPopOut(document), () => windows.PopOut(document));
            if (windows.IsPopOut(area))
            {
                yield return Item("Move to Main Window", windows.CanMoveToMain(document), () => windows.MoveToMain(document));
            }
        }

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

        if (Region.Active is { } active)
        {
            _strip.Reveal(_tabViews[active].Button);
        }
    }

    private Tab CreateTab(Document document)
    {
        var icon = LayoutIcons.Create(document.Icon);
        icon.VerticalAlignment = VerticalAlignment.Center;
        var name = new TextBlock { Text = document.Name, Classes = { "name" }, VerticalAlignment = VerticalAlignment.Center };
        var unsaved = LayoutIcons.Create(LayoutIcons.Unsaved);
        unsaved.Classes.Add("unsaved");
        unsaved.VerticalAlignment = VerticalAlignment.Center;
        ToolTip.SetTip(unsaved, "Unsaved changes");
        // EM1: a document that cannot be closed has no close button.
        var close = new Button { Content = LayoutIcons.Create(LayoutIcons.Close), Classes = { "paneCommand", "closeTab" }, IsVisible = document.CanClose };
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

    private sealed record Tab(Button Button, Control Unsaved, Button Close);
}

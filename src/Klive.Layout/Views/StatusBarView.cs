using System.Windows.Input;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Layout;

namespace Klive.Layout.Views;

/// <summary>
/// The status bar (rule B2): the items about the whole IDE on the left, the active document's on
/// the right, followed by the right end's, each a <c>statusItem</c> text. An item with an icon is
/// a <c>statusItem</c> panel with the icon before the text, and its name as the tooltip. Hidden items are left out. The context menu lists
/// every item on the bar, checked while it is shown; clicking one hides or shows it.
/// </summary>
public sealed class StatusBarView : Grid
{
    /// <summary>The status bar to show.</summary>
    public static readonly StyledProperty<StatusBarModel?> ModelProperty =
        AvaloniaProperty.Register<StatusBarView, StatusBarModel?>(nameof(Model));

    private readonly List<(StatusBarItem Item, EventHandler Handler)> _watched = [];

    /// <summary>Creates an empty bar: its whole area takes the mouse, for its context menu.</summary>
    public StatusBarView()
    {
        Background = Avalonia.Media.Brushes.Transparent;
        ColumnDefinitions = new ColumnDefinitions("*,Auto");
        LeftSide = new StackPanel { Classes = { "statusSide" }, Orientation = Orientation.Horizontal };
        RightSide = new StackPanel { Classes = { "statusSide" }, Orientation = Orientation.Horizontal };
        SetColumn(RightSide, 1);
        Children.Add(LeftSide);
        Children.Add(RightSide);
        var menu = new ContextMenu();
        menu.Opening += (_, _) => menu.ItemsSource = MenuItems();
        ContextMenu = menu;
    }

    /// <summary>The status bar to show.</summary>
    public StatusBarModel? Model
    {
        get => GetValue(ModelProperty);
        set => SetValue(ModelProperty, value);
    }

    /// <summary>The left side's items.</summary>
    public StackPanel LeftSide { get; }

    /// <summary>The right side's items.</summary>
    public StackPanel RightSide { get; }

    /// <summary>The context menu's items now: every item on the bar, left then right, checked while shown.</summary>
    public IReadOnlyList<Control> MenuItems()
    {
        if (Model is not { } model)
        {
            return [];
        }

        var items = new List<Control>();
        foreach (var side in new[] { model.Left, model.Right })
        {
            if (side.Count > 0 && items.Count > 0)
            {
                items.Add(new Separator());
            }

            items.AddRange(side.Select(item => new MenuItem
            {
                Header = item.Name,
                ToggleType = MenuItemToggleType.CheckBox,
                IsChecked = !model.IsHidden(item),
                Command = new ActionCommand(() => model.Toggle(item)),
            }));
        }

        return items;
    }

    /// <inheritdoc/>
    protected override void OnPropertyChanged(AvaloniaPropertyChangedEventArgs change)
    {
        base.OnPropertyChanged(change);
        if (change.Property == ModelProperty)
        {
            if (change.OldValue is StatusBarModel old)
            {
                old.Changed -= OnModelChanged;
            }

            if (change.NewValue is StatusBarModel model)
            {
                model.Changed += OnModelChanged;
            }

            Sync();
        }
    }

    private void OnModelChanged(object? sender, EventArgs e) => Sync();

    private void Sync()
    {
        foreach (var (item, handler) in _watched)
        {
            item.Changed -= handler;
        }

        _watched.Clear();
        Fill(LeftSide, Model?.Left ?? []);
        Fill(RightSide, Model?.Right ?? []);
    }

    private void Fill(StackPanel side, IReadOnlyList<StatusBarItem> items)
    {
        side.Children.Clear();
        foreach (var item in items.Where(i => !Model!.IsHidden(i)))
        {
            var text = new TextBlock { Classes = { "statusItem" }, Text = item.Text, Tag = item.Id };
            EventHandler handler = (_, _) => text.Text = item.Text;
            item.Changed += handler;
            _watched.Add((item, handler));
            side.Children.Add(item.Icon is { } icon ? WithIcon(item, icon, text) : text);
        }
    }

    private static StackPanel WithIcon(StatusBarItem item, string icon, TextBlock text)
    {
        var panel = new StackPanel
        {
            Classes = { "statusItem" },
            Orientation = Orientation.Horizontal,
            // The tooltip shows over the gap between the icon and the text too.
            Background = Avalonia.Media.Brushes.Transparent,
            Children = { LayoutIcons.Create(icon), text },
        };
        ToolTip.SetTip(panel, item.Name);
        return panel;
    }

    private sealed class ActionCommand(Action run) : ICommand
    {
        public event EventHandler? CanExecuteChanged { add { } remove { } }

        public bool CanExecute(object? parameter) => true;

        public void Execute(object? parameter) => run();
    }
}

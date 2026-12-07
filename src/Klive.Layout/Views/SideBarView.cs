using Avalonia;
using Avalonia.Controls;

namespace Klive.Layout.Views;

/// <summary>
/// A side bar: a title row and the panes of a group below it (rule P1). The primary side bar
/// follows the activity bar: it shows the selected activity's name and panes (P2). The secondary
/// side bar shows a fixed group.
/// </summary>
public sealed class SideBarView : DockPanel
{
    /// <summary>The activities, for the primary side bar; <see langword="null"/> for a fixed group.</summary>
    public static readonly StyledProperty<ActivityBarModel?> ActivitiesProperty =
        AvaloniaProperty.Register<SideBarView, ActivityBarModel?>(nameof(Activities));

    /// <summary>The title, for a side bar with a fixed group.</summary>
    public static readonly StyledProperty<string?> TitleProperty =
        AvaloniaProperty.Register<SideBarView, string?>(nameof(Title));

    /// <summary>The fixed group, for the secondary side bar.</summary>
    public static readonly StyledProperty<PaneGroup?> GroupProperty =
        AvaloniaProperty.Register<SideBarView, PaneGroup?>(nameof(Group));

    private readonly Border _titleRow;
    private readonly TextBlock _title = new() { VerticalAlignment = Avalonia.Layout.VerticalAlignment.Center };

    /// <summary>Creates an empty side bar: a title row with the <c>sideBarTitle</c> class above the panes.</summary>
    public SideBarView()
    {
        var titleRow = new Border { Classes = { "sideBarTitle" }, Child = _title, Background = Avalonia.Media.Brushes.Transparent };
        _titleRow = titleRow;
        SetDock(titleRow, Avalonia.Controls.Dock.Top);
        Children.Add(titleRow);
        Children.Add(Panes);
    }

    /// <summary>Where every pane is; when set, the title row and the headers get the menus for hiding panes (P5).</summary>
    public PaneArrangement? Arrangement
    {
        get => Panes.Arrangement;
        set
        {
            Panes.Arrangement = value;
            if (value is not null)
            {
                PaneMenus.Attach(_titleRow, value);
            }
        }
    }

    /// <summary>The title row; its context menu lists every pane.</summary>
    public Border TitleRow => _titleRow;

    /// <summary>The panes' view.</summary>
    public PaneGroupView Panes { get; } = new();

    /// <summary>The activities, for the primary side bar.</summary>
    public ActivityBarModel? Activities
    {
        get => GetValue(ActivitiesProperty);
        set => SetValue(ActivitiesProperty, value);
    }

    /// <summary>The title, for a side bar with a fixed group.</summary>
    public string? Title
    {
        get => GetValue(TitleProperty);
        set => SetValue(TitleProperty, value);
    }

    /// <summary>The fixed group, for the secondary side bar.</summary>
    public PaneGroup? Group
    {
        get => GetValue(GroupProperty);
        set => SetValue(GroupProperty, value);
    }

    /// <summary>
    /// Where a pane dropped at <paramref name="point"/> (in this side bar's coordinates) goes:
    /// among the panes shown, before the one whose middle is below it, or after the last; with a
    /// bar <paramref name="thickness"/> thick where it would go (M4, M5).
    /// </summary>
    internal (PaneDrop Drop, Rect Highlight, bool IsBar)? PaneDropAt(Point point, double thickness)
    {
        if (Panes.Group is not { } group)
        {
            return null;
        }

        var panes = Panes.Bounds;
        var slots = Panes.Slots;
        if (slots.Count == 0)
        {
            // An empty side bar takes the pane as a whole (M8).
            return (new DropInGroup(group, 0), panes, false);
        }

        var y = point.Y - panes.Top;
        var index = slots.Count(s => s.Top + ((Panes.HeaderHeight + s.BodyHeight) / 2) < y);
        var at = index < slots.Count ? slots[index].Top : slots[^1].Top + Panes.HeaderHeight + slots[^1].BodyHeight;
        var top = panes.Top + Math.Clamp(at - (thickness / 2), 0, Math.Max(0, panes.Height - thickness));
        return (new DropInGroup(group, index), new Rect(panes.Left, top, panes.Width, thickness), true);
    }

    /// <inheritdoc/>
    protected override void OnPropertyChanged(AvaloniaPropertyChangedEventArgs change)
    {
        base.OnPropertyChanged(change);
        if (change.Property == ActivitiesProperty)
        {
            if (change.OldValue is ActivityBarModel old)
            {
                old.Changed -= OnActivitiesChanged;
            }

            if (change.NewValue is ActivityBarModel model)
            {
                model.Changed += OnActivitiesChanged;
            }

            Sync();
        }
        else if (change.Property == TitleProperty || change.Property == GroupProperty)
        {
            Sync();
        }
    }

    private void OnActivitiesChanged(object? sender, EventArgs e) => Sync();

    private void Sync()
    {
        if (Activities is { } activities)
        {
            _title.Text = activities.Selected?.Name;
            Panes.Group = activities.Selected?.Panes;
        }
        else
        {
            _title.Text = Title;
            Panes.Group = Group;
        }
    }
}

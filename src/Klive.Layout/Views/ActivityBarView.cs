using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.Presenters;
using Avalonia.Controls.Primitives;
using Avalonia.Layout;
using Avalonia.Media;
using Avalonia.Media.Immutable;

namespace Klive.Layout.Views;

/// <summary>
/// The activity bar (rule P2): a button for each activity, from the top. Clicking one shows its
/// activity in the primary side bar, or hides the side bar when that activity is already shown
/// (L8). The selected activity's button has the <c>selected</c> class while the side bar shows it,
/// and every button the <c>right</c> class while the bar is on the right; an activity's badge
/// shows on its button.
/// </summary>
public sealed class ActivityBarView : StackPanel
{
    /// <summary>The activities to show.</summary>
    public static readonly StyledProperty<ActivityBarModel?> ModelProperty =
        AvaloniaProperty.Register<ActivityBarView, ActivityBarModel?>(nameof(Model));

    private readonly Dictionary<Activity, (Button Button, Border Badge, TextBlock BadgeText)> _buttons = [];
    private PaneArrangement? _arrangement;

    /// <summary>The activities to show.</summary>
    public ActivityBarModel? Model
    {
        get => GetValue(ModelProperty);
        set => SetValue(ModelProperty, value);
    }

    /// <summary>Creates an empty bar: its whole height takes the mouse, for its context menu.</summary>
    public ActivityBarView() => Background = Avalonia.Media.Brushes.Transparent;

    /// <summary>Where every pane is; when set, the bar's context menu lists every pane (P5).</summary>
    public PaneArrangement? Arrangement
    {
        get => _arrangement;
        set
        {
            _arrangement = value;
            if (value is not null)
            {
                PaneMenus.Attach(this, value);
            }
        }
    }

    /// <summary>The button of <paramref name="activity"/>.</summary>
    public Button ButtonOf(Activity activity) => _buttons[activity].Button;

    /// <summary>The badge of <paramref name="activity"/>; shown while it has one.</summary>
    public Border BadgeOf(Activity activity) => _buttons[activity].Badge;

    /// <summary>
    /// Where a pane dropped at <paramref name="point"/> (in this bar's coordinates) goes: onto the
    /// activity whose icon is under it, or onto the empty space below the icons; with the
    /// highlight's place, the icon or the empty space (M4, M5).
    /// </summary>
    internal (PaneDrop Drop, Rect Highlight, bool IsBar)? PaneDropAt(Point point)
    {
        if (Model is not { } model)
        {
            return null;
        }

        foreach (var activity in model.Activities)
        {
            var button = _buttons[activity].Button;
            if (button.Bounds.Contains(point))
            {
                return (new DropOnActivity(activity), button.Bounds, false);
            }
        }

        var bottom = model.Activities.Select(a => _buttons[a].Button.Bounds.Bottom).DefaultIfEmpty(0).Max();
        return point.Y >= bottom ? (new DropOnActivityBar(), new Rect(0, bottom, Bounds.Width, Math.Max(0, Bounds.Height - bottom)), false) : null;
    }

    /// <summary>
    /// Where a dragged activity icon goes for <paramref name="point"/> (in this bar's
    /// coordinates): before the icon whose middle is below it, or after the last; with a bar
    /// <paramref name="thickness"/> thick where it would go (P2).
    /// </summary>
    internal (int Index, Rect Highlight) ActivityIndexAt(Point point, double thickness)
    {
        var buttons = (Model?.Activities ?? []).Select(a => _buttons[a].Button).ToList();
        var index = buttons.Count(b => b.Bounds.Center.Y < point.Y);
        var y = index < buttons.Count ? buttons[index].Bounds.Top : buttons.Count > 0 ? buttons[^1].Bounds.Bottom : 0;
        var top = Math.Clamp(y - (thickness / 2), 0, Math.Max(0, Bounds.Height - thickness));
        return (index, new Rect(0, top, Bounds.Width, thickness));
    }

    /// <inheritdoc/>
    protected override void OnPropertyChanged(AvaloniaPropertyChangedEventArgs change)
    {
        base.OnPropertyChanged(change);
        if (change.Property == ModelProperty)
        {
            if (change.OldValue is ActivityBarModel old)
            {
                old.Changed -= OnChanged;
                old.Layout.Changed -= OnChanged;
            }

            if (change.NewValue is ActivityBarModel model)
            {
                model.Changed += OnChanged;
                model.Layout.Changed += OnChanged;
            }

            Sync();
        }
    }

    private void OnChanged(object? sender, EventArgs e) => Sync();

    private void Sync()
    {
        var activities = Model?.Activities ?? [];
        foreach (var activity in activities.Where(a => !_buttons.ContainsKey(a)))
        {
            var badgeText = new TextBlock();
            var badge = new Border
            {
                Classes = { "badge" },
                Child = badgeText,
                HorizontalAlignment = HorizontalAlignment.Right,
                VerticalAlignment = VerticalAlignment.Bottom,
            };
            var button = new Button
            {
                Classes = { "activity" },
                Content = new Panel
                {
                    Children = { LayoutIcons.Create(activity.Icon), badge },
                },
            };
            ToolTip.SetTip(button, activity.Name);
            button.Click += (_, _) => Model?.Click(activity);
            // P2: an icon can be dragged to reorder the activities.
            PaneDrag.Attach(button, () => activity);
            activity.Changed += OnChanged;
            _buttons[activity] = (button, badge, badgeText);
        }

        // The buttons of the activities on the bar, in its order; an activity gone loses its button (M8).
        foreach (var gone in _buttons.Keys.Except(activities).ToList())
        {
            gone.Changed -= OnChanged;
            _buttons.Remove(gone);
        }

        Children.Clear();
        foreach (var activity in activities)
        {
            Children.Add(_buttons[activity].Button);
        }

        foreach (var (activity, (button, badge, badgeText)) in _buttons)
        {
            // The selected activity's marker goes on the window's edge (L3).
            button.Classes.Set("right", Model?.Layout.ActivityBarSide == Side.Right);
            badge.IsVisible = activity.Badge is not null;
            badgeText.Text = activity.Badge?.ToString(System.Globalization.CultureInfo.CurrentCulture);
        }

        ApplyMarker();
    }

    /// <summary>
    /// How strongly the selected activity's marker is drawn while the primary side bar fades or
    /// slides (L6a), from 0 to 1; <see langword="null"/> draws it as the side bar's visibility says.
    /// The <see cref="LayoutHost"/> sets it, so the marker fades with the side bar.
    /// </summary>
    internal double? MarkerFade
    {
        get;
        set
        {
            if (field != value)
            {
                field = value;
                ApplyMarker();
            }
        }
    }

    /// <summary>
    /// Gives the selected activity's button the <c>selected</c> class while the side bar shows it,
    /// or while it slides with some of its marker left, and fades the marker's border by
    /// <see cref="MarkerFade"/>.
    /// </summary>
    private void ApplyMarker()
    {
        foreach (var (activity, (button, _, _)) in _buttons)
        {
            var fade = MarkerFade;
            var shown = Model is { } model && model.Selected == activity
                && (model.Layout.IsVisible(LayoutPart.PrimarySideBar) || fade > 0);
            button.Classes.Set("selected", shown);
            Fade(button, shown ? fade : null);
        }
    }

    // The styles give the button and its content presenter the marker's brush; a fade draws them
    // at a part of their opacity.
    private static void Fade(Button button, double? fade)
    {
        var presenter = button.Presenter;
        button.ClearValue(TemplatedControl.BorderBrushProperty);
        presenter?.ClearValue(ContentPresenter.BorderBrushProperty);
        if (fade is not { } opacity || opacity >= 1)
        {
            return;
        }

        if (button.BorderBrush is ISolidColorBrush own)
        {
            button.BorderBrush = new ImmutableSolidColorBrush(own.Color, own.Opacity * opacity);
        }

        if (presenter?.BorderBrush is ISolidColorBrush presented)
        {
            presenter.BorderBrush = new ImmutableSolidColorBrush(presented.Color, presented.Opacity * opacity);
        }
    }
}

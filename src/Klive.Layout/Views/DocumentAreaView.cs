using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.Primitives;

namespace Klive.Layout.Views;

/// <summary>
/// The main content area (rules C1, C6): a <see cref="RegionView"/> for each region of a
/// <see cref="DocumentArea"/>, the active one with the <c>active</c> class. Until splitting
/// (step 16) lays regions out, they sit side by side in equal widths.
/// </summary>
public sealed class DocumentAreaView : ContentControl
{
    /// <summary>The documents to show.</summary>
    public static readonly StyledProperty<DocumentArea?> AreaProperty =
        AvaloniaProperty.Register<DocumentAreaView, DocumentArea?>(nameof(Area));

    private readonly UniformGrid _regions = new() { Rows = 1 };
    private readonly Dictionary<Region, RegionView> _views = [];

    /// <summary>Creates an empty view.</summary>
    public DocumentAreaView() => Content = _regions;

    /// <summary>The documents to show.</summary>
    public DocumentArea? Area
    {
        get => GetValue(AreaProperty);
        set => SetValue(AreaProperty, value);
    }

    /// <summary>The view of <paramref name="region"/>.</summary>
    public RegionView ViewOf(Region region) => _views[region];

    /// <inheritdoc/>
    protected override void OnPropertyChanged(AvaloniaPropertyChangedEventArgs change)
    {
        base.OnPropertyChanged(change);
        if (change.Property == AreaProperty)
        {
            if (change.OldValue is DocumentArea old)
            {
                old.Changed -= OnChanged;
            }

            if (change.NewValue is DocumentArea area)
            {
                area.Changed += OnChanged;
            }

            _views.Clear();
            _regions.Children.Clear();
            Sync();
        }
    }

    private void OnChanged(object? sender, EventArgs e) => Sync();

    private void Sync()
    {
        if (Area is not { } area)
        {
            return;
        }

        foreach (var region in area.Regions.Where(r => !_views.ContainsKey(r)))
        {
            var view = new RegionView(region, area);
            _views[region] = view;
            _regions.Children.Add(view);
        }

        foreach (var (region, view) in _views)
        {
            view.SetActive(region == area.ActiveRegion);
        }
    }
}
